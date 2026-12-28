package br.com.cuidarmais.app;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.Set;
import org.json.JSONObject;

/** Confere os dados com o app fechado: a cada 15 minutos (o menor tempo que o Android aceita). */
public class Busca extends JobService {
    private static final int JOB = 7001;

    static void agendar(Context c) {
        JobScheduler s = c.getSystemService(JobScheduler.class);
        if (Widgets.ids(c).isEmpty()) {
            s.cancel(JOB);
            return;
        }
        if (s.getPendingJob(JOB) != null) return;
        s.schedule(
                new JobInfo.Builder(JOB, new ComponentName(c, Busca.class))
                        .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                        .setPeriodic(15 * 60000L)
                        .build());
    }

    @Override
    public boolean onStartJob(JobParameters p) {
        agora(this, () -> jobFinished(p, false));
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters p) {
        return false;
    }

    /** Busca em segundo plano e redesenha os widgets. */
    static void agora(Context ctx, Runnable fim) {
        Context c = ctx.getApplicationContext();
        new Thread(
                        () -> {
                            try {
                                buscar(c);
                                Widgets.desenhar(c);
                            } catch (Exception e) {
                                android.util.Log.w("CuidarWidgets", "Não buscou", e);
                            } finally {
                                if (fim != null) fim.run();
                            }
                        })
                .start();
    }

    private static synchronized void buscar(Context c) throws Exception {
        JSONObject o = Cofre.ler(c);
        String chave = o.optString("chave");
        if (chave.isEmpty()) return;
        Set<String> donos = new HashSet<>();
        for (int id : Widgets.ids(c)) {
            JSONObject d = Cofre.dono(o, id);
            if (d != null) donos.add(d.getString("owner"));
        }
        for (String owner : donos) {
            String r;
            try {
                r = chamar(o, "widget_feed", new JSONObject().put("_k", chave).put("_owner", owner));
            } catch (java.io.IOException e) {
                continue; // sem internet: fica o que já tinha, com a hora em que foi conferido
            }
            JSONObject novo = new JSONObject().put("em", System.currentTimeMillis());
            // null = a chave não vale mais ou tiraram o acesso: apaga o que estava guardado.
            if (!r.trim().equals("null")) novo.put("dados", new JSONObject(r));
            Cofre.mudar(
                    c,
                    x -> {
                        // Saiu da conta durante a busca: não grava nada.
                        if (x.optString("chave").equals(chave)) Cofre.filho(x, "buscas").put(owner, novo);
                    });
        }
    }

    static String chamar(JSONObject o, String funcao, JSONObject corpo) throws Exception {
        HttpURLConnection h =
                (HttpURLConnection)
                        new URL(o.getString("url") + "/rest/v1/rpc/" + funcao).openConnection();
        try {
            h.setConnectTimeout(8000);
            h.setReadTimeout(12000);
            h.setRequestMethod("POST");
            h.setDoOutput(true);
            h.setRequestProperty("apikey", o.getString("key"));
            h.setRequestProperty("Content-Type", "application/json");
            h.getOutputStream().write(corpo.toString().getBytes(StandardCharsets.UTF_8));
            if (h.getResponseCode() / 100 != 2)
                throw new java.io.IOException("HTTP " + h.getResponseCode());
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            try (InputStream i = h.getInputStream()) {
                for (int n; (n = i.read(buf)) > 0; ) b.write(buf, 0, n);
            }
            return b.toString("UTF-8");
        } finally {
            h.disconnect();
        }
    }
}

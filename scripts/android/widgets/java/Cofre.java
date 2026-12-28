package br.com.cuidarmais.app;

import android.content.Context;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * O que os widgets guardam neste celular: a chave de leitura, as pessoas e a última busca.
 * Fica na área do app que não vai para o backup do Google e some ao tocar em "Sair".
 */
final class Cofre {
    private Cofre() {}

    private static File arquivo(Context c) {
        return new File(c.getNoBackupFilesDir(), "widgets.json");
    }

    static synchronized JSONObject ler(Context c) {
        try {
            return new JSONObject(
                    new String(Files.readAllBytes(arquivo(c).toPath()), StandardCharsets.UTF_8));
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    interface Mudanca {
        void em(JSONObject o) throws JSONException;
    }

    /** Lê, muda e grava de uma vez, para a busca e o app não apagarem um ao outro. */
    static synchronized void mudar(Context c, Mudanca m) {
        JSONObject o = ler(c);
        try {
            m.em(o);
            File novo = new File(c.getNoBackupFilesDir(), "widgets.tmp");
            try (FileOutputStream f = new FileOutputStream(novo)) {
                f.write(o.toString().getBytes(StandardCharsets.UTF_8));
            }
            if (!novo.renameTo(arquivo(c))) novo.delete();
        } catch (Exception e) {
            android.util.Log.w("CuidarWidgets", "Não gravou", e);
        }
    }

    static synchronized void apagar(Context c) {
        arquivo(c).delete();
    }

    static JSONObject filho(JSONObject o, String k) throws JSONException {
        JSONObject f = o.optJSONObject(k);
        if (f == null) o.put(k, f = new JSONObject());
        return f;
    }

    /** De quem é um widget: { owner, pessoa } ou null se ainda não escolheu. */
    static JSONObject dono(JSONObject o, int id) {
        JSONObject d = o.optJSONObject("donos");
        return d == null ? null : d.optJSONObject(String.valueOf(id));
    }

    static void escolher(Context c, int id, String owner, String pessoa) {
        mudar(
                c,
                o ->
                        filho(o, "donos")
                                .put(
                                        String.valueOf(id),
                                        new JSONObject().put("owner", owner).put("pessoa", pessoa)));
    }
}

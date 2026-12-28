package br.com.cuidarmais.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONObject;

/** Os cinco widgets do Cuidar+. O que aparece vem de Regras; aqui só desenha e liga os toques. */
public abstract class Widgets extends AppWidgetProvider {
    static final String CONFERIR = "br.com.cuidarmais.CONFERIR";

    public static class Remedios extends Widgets {}

    public static class Familia extends Widgets {}

    public static class Proximas extends Widgets {}

    public static class Anotar extends Widgets {}

    public static class Semana extends Widgets {}

    static final Class<?>[] TODOS = {
        Remedios.class, Familia.class, Proximas.class, Anotar.class, Semana.class
    };

    static String tipo(Class<?> k) {
        return k.getSimpleName().toLowerCase(java.util.Locale.ROOT);
    }

    static String tipoDe(Context c, int id) {
        for (Class<?> k : TODOS)
            for (int x : AppWidgetManager.getInstance(c).getAppWidgetIds(new ComponentName(c, k)))
                if (x == id) return tipo(k);
        return null;
    }

    static List<Integer> ids(Context c) {
        List<Integer> out = new ArrayList<>();
        for (Class<?> k : TODOS)
            for (int x : AppWidgetManager.getInstance(c).getAppWidgetIds(new ComponentName(c, k)))
                out.add(x);
        return out;
    }

    @Override
    public void onReceive(Context c, Intent i) {
        super.onReceive(c, i);
        if (CONFERIR.equals(i.getAction())) buscar(c);
    }

    /** Também chamado ao ligar o celular: refaz o agendamento. */
    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        desenhar(c);
        Busca.agendar(c);
        buscar(c);
    }

    private void buscar(Context c) {
        BroadcastReceiver.PendingResult r = goAsync();
        Busca.agora(
                c,
                () -> {
                    if (r != null) r.finish();
                });
    }

    @Override
    public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle o) {
        desenhar(c);
    }

    @Override
    public void onDeleted(Context c, int[] ids) {
        Cofre.mudar(
                c,
                o -> {
                    for (int id : ids) Cofre.filho(o, "donos").remove(String.valueOf(id));
                });
        Busca.agendar(c);
    }

    static void desenhar(Context c) {
        JSONObject o = Cofre.ler(c);
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        for (int id : ids(c)) {
            try {
                m.updateAppWidget(id, um(c, o, id, tipoDe(c, id), m.getAppWidgetOptions(id)));
            } catch (Exception e) {
                android.util.Log.e("CuidarWidgets", "Não desenhou", e);
            }
        }
    }

    // ---------- Desenho ----------

    private static int cor(Context c, String nome) {
        return c.getColor(res(c, "color", "w_" + nome));
    }

    @SuppressWarnings("DiscouragedApi")
    private static int res(Context c, String tipo, String nome) {
        // O pacote dos recursos (o app de teste usa outro applicationId).
        return c.getResources()
                .getIdentifier(nome, tipo, c.getPackageName());
    }

    private static PendingIntent abrir(Context c, int id, int n, String vai, String owner, String pessoa) {
        Intent i =
                new Intent(c, MainActivity.class)
                        .setAction("br.com.cuidarmais.WIDGET")
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        .putExtra("vai", vai)
                        .putExtra("owner", owner)
                        .putExtra("pessoa", pessoa);
        return PendingIntent.getActivity(
                c,
                id * 100 + n,
                i,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static RemoteViews aviso(Context c, int id, String titulo, String texto, PendingIntent p) {
        RemoteViews r = new RemoteViews(c.getPackageName(), R.layout.w_quadro);
        r.setTextViewText(R.id.w_nome, titulo);
        r.setViewVisibility(R.id.w_sub, View.GONE);
        r.setViewVisibility(R.id.w_faixa, View.VISIBLE);
        r.setTextViewText(R.id.w_faixa, texto);
        r.removeAllViews(R.id.w_linhas);
        r.setOnClickPendingIntent(android.R.id.background, p);
        return r;
    }

    private static RemoteViews um(Context c, JSONObject o, int id, String tipo, Bundle op)
            throws Exception {
        JSONObject dono = Cofre.dono(o, id);
        JSONObject contas = o.optJSONObject("contas");
        if (contas == null || contas.length() == 0)
            return aviso(c, id, "Cuidar+", "Toque e entre na sua conta", abrir(c, id, 0, "dia", "", ""));
        JSONObject conta = dono == null ? null : contas.optJSONObject(dono.getString("owner"));
        boolean existe = false;
        if (conta != null) {
            org.json.JSONArray ps = conta.getJSONArray("pessoas");
            for (int i = 0; i < ps.length(); i++)
                existe |= ps.getJSONObject(i).getString("id").equals(dono.getString("pessoa"));
        }
        if (!existe) {
            Intent e =
                    new Intent(c, EscolherPessoa.class)
                            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                            .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id);
            return aviso(
                    c,
                    id,
                    "Cuidar+",
                    "Toque para escolher a pessoa",
                    PendingIntent.getActivity(
                            c,
                            id * 100 + 99,
                            e,
                            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        }
        String owner = dono.getString("owner");
        JSONObject busca =
                o.optJSONObject("buscas") == null ? null : o.getJSONObject("buscas").optJSONObject(owner);
        if (busca != null && !busca.has("dados") && !tipo.equals("anotar"))
            return aviso(
                    c, id, "Cuidar+", "Abra o Cuidar+ para ligar de novo", abrir(c, id, 0, "dia", "", ""));
        JSONObject cfg =
                new JSONObject()
                        .put("tipo", tipo)
                        .put("pessoa", dono.getString("pessoa"))
                        .put("pessoas", conta.getJSONArray("pessoas"))
                        .put("acts", o.optJSONObject("acts"));
        LocalDateTime visto =
                busca == null
                        ? null
                        : LocalDateTime.ofInstant(
                                Instant.ofEpochMilli(busca.getLong("em")), ZoneId.systemDefault());
        Regras.Vista v =
                Regras.montar(
                        cfg,
                        busca == null ? null : busca.getJSONObject("dados"),
                        visto,
                        LocalDateTime.now());
        return desenhar(c, v, id, owner, op);
    }

    private static RemoteViews desenhar(Context c, Regras.Vista v, int id, String owner, Bundle op) {
        String pkg = c.getPackageName();
        // Quanto cabe: em pé vale a altura maior; deitado, a menor.
        boolean emPe =
                c.getResources().getConfiguration().orientation
                        != android.content.res.Configuration.ORIENTATION_LANDSCAPE;
        int alto =
                op.getInt(
                        emPe
                                ? AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT
                                : AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT,
                        130);
        if (alto <= 0) alto = 130;
        float letra = Math.max(1f, c.getResources().getConfiguration().fontScale);
        float sobra = alto - 20 - 44 * letra;

        RemoteViews r = new RemoteViews(pkg, R.layout.w_quadro);
        r.setTextViewText(R.id.w_nome, v.titulo);
        r.setTextViewText(R.id.w_sub, v.sub);
        r.setInt(R.id.w_icone, "setBackgroundResource", res(c, "drawable", "w_bola_" + v.cor));
        r.setImageViewResource(R.id.w_icone, res(c, "drawable", "w_ic_" + v.icone));
        int n = 0;
        r.setOnClickPendingIntent(
                android.R.id.background, abrir(c, id, n++, v.vai, owner, v.pessoa));
        if (v.acaoTexto != null) {
            r.setViewVisibility(R.id.w_acao, View.VISIBLE);
            r.setTextViewText(R.id.w_acao, v.acaoTexto);
            r.setOnClickPendingIntent(R.id.w_acao, abrir(c, id, n++, v.acaoVai, owner, v.pessoa));
        }
        if (v.botoes.isEmpty()) {
            r.setViewVisibility(R.id.w_atualizar, View.VISIBLE);
            r.setOnClickPendingIntent(
                    R.id.w_atualizar,
                    PendingIntent.getBroadcast(
                            c,
                            1,
                            new Intent(c, Remedios.class).setAction(CONFERIR),
                            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        }
        if (v.faixa != null) {
            r.setViewVisibility(R.id.w_faixa, View.VISIBLE);
            r.setTextViewText(R.id.w_faixa, v.faixa.texto);
            r.setTextColor(R.id.w_faixa, cor(c, v.faixa.tom));
            r.setInt(R.id.w_faixa, "setBackgroundResource", res(c, "drawable", "w_claro_" + v.faixa.tom));
            sobra -= 36 * letra;
        }
        sobra -= 4;
        r.removeAllViews(R.id.w_linhas);

        if (!v.botoes.isEmpty()) {
            int filas = sobra >= 110 * letra && v.botoes.size() > 3 ? 2 : 1;
            int largo = op.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 250);
            // Uma fila só: cabem mais botões quando o widget é largo.
            int por = filas == 2 ? 3 : Math.min(v.botoes.size(), largo / letra >= 400 ? 6 : 3);
            for (int f = 0; f < filas; f++) {
                RemoteViews fila = new RemoteViews(pkg, R.layout.w_fila);
                for (Regras.Linha b :
                        v.botoes.subList(
                                Math.min(f * por, v.botoes.size()),
                                Math.min((f + 1) * por, v.botoes.size()))) {
                    RemoteViews x = new RemoteViews(pkg, R.layout.w_botao);
                    x.setInt(R.id.w_b_fundo, "setBackgroundResource", res(c, "drawable", "w_claro_" + b.tom));
                    x.setImageViewResource(R.id.w_b_icone, res(c, "drawable", "w_ic_" + b.icone));
                    x.setInt(R.id.w_b_icone, "setColorFilter", cor(c, b.tom));
                    x.setTextViewText(R.id.w_b_texto, b.titulo);
                    x.setOnClickPendingIntent(R.id.w_botao, abrir(c, id, n++, b.vai, owner, b.pessoa));
                    fila.addView(R.id.w_fila, x);
                }
                r.addView(R.id.w_linhas, fila);
            }
            return r;
        }
        if (!v.dias.isEmpty() && sobra >= 68 * letra) {
            RemoteViews s = new RemoteViews(pkg, R.layout.w_semana);
            for (Regras.Dia d : v.dias) {
                String tom =
                        d.previstas == 0 ? "neutro" : d.tomou == d.previstas ? "ok" : "aviso";
                RemoteViews x = new RemoteViews(pkg, R.layout.w_dia);
                x.setTextViewText(R.id.w_d_nome, d.nome);
                x.setImageViewResource(
                        R.id.w_d_icone,
                        res(
                                c,
                                "drawable",
                                "w_ic_" + (d.previstas == 0 ? "vazio" : tom.equals("ok") ? "ok" : "alerta")));
                x.setInt(R.id.w_d_icone, "setColorFilter", cor(c, tom));
                x.setTextViewText(
                        R.id.w_d_conta, d.previstas == 0 ? "–" : d.tomou + "/" + d.previstas);
                s.addView(R.id.w_fila, x);
            }
            r.addView(R.id.w_linhas, s);
            sobra -= 74 * letra;
        }
        int cabem = Math.max(0, (int) (sobra / (46 * letra)));
        for (Regras.Linha l : v.linhas.subList(0, Math.min(cabem, v.linhas.size()))) {
            RemoteViews x = new RemoteViews(pkg, R.layout.w_linha);
            x.setImageViewResource(R.id.w_l_icone, res(c, "drawable", "w_ic_" + l.icone));
            x.setInt(R.id.w_l_icone, "setColorFilter", cor(c, l.tom));
            x.setTextViewText(R.id.w_l_titulo, l.titulo);
            x.setTextViewText(R.id.w_l_texto, l.texto);
            x.setOnClickPendingIntent(R.id.w_linha, abrir(c, id, n++, l.vai, owner, l.pessoa));
            r.addView(R.id.w_linhas, x);
        }
        return r;
    }
}

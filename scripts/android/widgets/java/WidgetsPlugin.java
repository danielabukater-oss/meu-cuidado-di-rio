package br.com.cuidarmais.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Iterator;
import org.json.JSONObject;

/** Ponte entre o Cuidar+ (src/lib/widgets.ts) e os widgets. */
@CapacitorPlugin(name = "CuidarWidgets")
public class WidgetsPlugin extends Plugin {
    private JSObject pedido;
    private long pedidoEm;

    @Override
    public void load() {
        receber(getActivity().getIntent());
    }

    @Override
    protected void handleOnNewIntent(Intent i) {
        super.handleOnNewIntent(i);
        receber(i);
        if (pedido != null) notifyListeners("abrir", new JSObject());
    }

    /** Toque num widget. Reabrir pela lista de apps recentes não repete o toque antigo. */
    private void receber(Intent i) {
        if (i == null
                || !"br.com.cuidarmais.WIDGET".equals(i.getAction())
                || (i.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        pedido = new JSObject();
        for (String k : new String[] {"vai", "owner", "pessoa"}) pedido.put(k, i.getStringExtra(k));
        pedidoEm = System.currentTimeMillis();
    }

    /** Entrega o toque uma vez só. Depois de 10 minutos (ex.: parou no login) não vale mais. */
    @PluginMethod
    public void take(PluginCall call) {
        JSObject p = pedido;
        pedido = null;
        call.resolve(
                p == null || System.currentTimeMillis() - pedidoEm > 600000 ? new JSObject() : p);
    }

    @PluginMethod
    public void status(PluginCall call) {
        JSONObject o = Cofre.ler(getContext());
        // Cadastros em que a última busca foi recusada (chave vencida ou sem acesso).
        JSArray negados = new JSArray();
        JSONObject b = o.optJSONObject("buscas");
        for (Iterator<String> k = b == null ? null : b.keys(); k != null && k.hasNext(); ) {
            String owner = k.next();
            if (!b.optJSONObject(owner).has("dados")) negados.put(owner);
        }
        call.resolve(
                new JSObject()
                        .put("me", o.optString("me"))
                        .put("temChave", !o.optString("chave").isEmpty())
                        .put("negados", negados));
    }

    /** Conta, pessoas e chave de leitura. Outra conta neste celular começa do zero. */
    @PluginMethod
    public void setup(PluginCall call) {
        JSObject d = call.getData();
        Context c = getContext();
        Cofre.mudar(
                c,
                o -> {
                    String me = d.getString("me", "");
                    if (!me.equals(o.optString("me"))) {
                        o.remove("contas");
                        o.remove("buscas");
                        o.remove("donos");
                        o.remove("chave");
                    }
                    for (String k : new String[] {"me", "url", "key", "acts"}) o.put(k, d.get(k));
                    if (!d.optString("chave").isEmpty()) {
                        o.put("chave", d.optString("chave"));
                        o.remove("buscas");
                    }
                    Cofre.filho(o, "contas")
                            .put(
                                    d.getString("owner"),
                                    new JSONObject()
                                            .put("nome", d.getString("nome"))
                                            .put("pessoas", d.getJSONArray("pessoas")));
                });
        Widgets.desenhar(c);
        Busca.agendar(c);
        Busca.agora(c, null);
        call.resolve();
    }

    /** Anotou algo no app: os widgets conferem na hora. */
    @PluginMethod
    public void refresh(PluginCall call) {
        if (!Widgets.ids(getContext()).isEmpty()) Busca.agora(getContext(), null);
        call.resolve();
    }

    /** Saiu da conta: devolve a chave e apaga tudo deste celular. */
    @PluginMethod
    public void clear(PluginCall call) {
        Context c = getContext();
        JSONObject o = Cofre.ler(c);
        Cofre.apagar(c);
        Widgets.desenhar(c);
        new Thread(
                        () -> {
                            try {
                                if (!o.optString("chave").isEmpty())
                                    Busca.chamar(
                                            o, "widget_key_drop", new JSONObject().put("_k", o.getString("chave")));
                            } catch (Exception e) {
                                android.util.Log.w("CuidarWidgets", "Chave não devolvida");
                            }
                        })
                .start();
        call.resolve();
    }

    /** Pede ao celular para colocar o widget na tela inicial, já com a pessoa escolhida. */
    @PluginMethod
    public void pin(PluginCall call) {
        Context c = getContext();
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        Class<?> k = null;
        for (Class<?> x : Widgets.TODOS) if (Widgets.tipo(x).equals(call.getString("tipo"))) k = x;
        if (k == null || !m.isRequestPinAppWidgetSupported()) {
            call.resolve(new JSObject().put("ok", false));
            return;
        }
        Intent i =
                new Intent(c, Colocado.class)
                        .putExtra("owner", call.getString("owner"))
                        .putExtra("pessoa", call.getString("pessoa"));
        // MUTABLE: é o Android que põe o número do widget criado. O destino é só esta classe.
        int f = PendingIntent.FLAG_UPDATE_CURRENT;
        if (android.os.Build.VERSION.SDK_INT >= 31) f |= PendingIntent.FLAG_MUTABLE;
        boolean ok =
                m.requestPinAppWidget(
                        new ComponentName(c, k), null, PendingIntent.getBroadcast(c, 2, i, f));
        call.resolve(new JSObject().put("ok", ok));
    }

    /** O widget pedido por pin() foi colocado: guarda de quem ele é. */
    public static class Colocado extends BroadcastReceiver {
        @Override
        public void onReceive(Context c, Intent i) {
            int id = i.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, 0);
            if (id == 0 || i.getStringExtra("owner") == null) return;
            Cofre.escolher(c, id, i.getStringExtra("owner"), i.getStringExtra("pessoa"));
            Widgets.desenhar(c);
            Busca.agendar(c);
            PendingResult r = goAsync();
            Busca.agora(c, r::finish);
        }
    }
}

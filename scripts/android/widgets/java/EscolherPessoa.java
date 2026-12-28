package br.com.cuidarmais.app;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.Intent;
import android.graphics.Typeface;
import android.os.Bundle;
import android.view.Gravity;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/** "De quem é este widget?" — abre ao colocar o widget e ao segurar nele para mudar. */
public class EscolherPessoa extends Activity {
    private int id;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        id =
                getIntent()
                        .getIntExtra(
                                AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        setResult(RESULT_CANCELED, new Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id));
        String tipo = Widgets.tipoDe(this, id);
        if (tipo == null) {
            finish();
            return;
        }
        JSONObject contas = Cofre.ler(this).optJSONObject("contas");
        List<String[]> opcoes = new ArrayList<>();
        try {
            boolean varias = contas != null && contas.length() > 1;
            for (Iterator<String> k = contas == null ? null : contas.keys(); k != null && k.hasNext(); ) {
                String owner = k.next();
                JSONObject conta = contas.getJSONObject(owner);
                JSONArray ps = conta.getJSONArray("pessoas");
                if (tipo.equals("familia")) {
                    opcoes.add(
                            new String[] {owner, ps.getJSONObject(0).getString("id"), conta.getString("nome")});
                    continue;
                }
                for (int i = 0; i < ps.length(); i++) {
                    JSONObject p = ps.getJSONObject(i);
                    String nome = p.getString("name");
                    if (varias) nome += " (cadastro de " + conta.getString("nome") + ")";
                    opcoes.add(new String[] {owner, p.getString("id"), nome});
                }
            }
        } catch (Exception e) {
            android.util.Log.w("CuidarWidgets", "Lista de pessoas", e);
        }
        if (opcoes.size() == 1) {
            escolher(opcoes.get(0));
            return;
        }
        LinearLayout l = new LinearLayout(this);
        l.setOrientation(LinearLayout.VERTICAL);
        int d = Math.round(getResources().getDisplayMetrics().density);
        l.setPadding(20 * d, 24 * d, 20 * d, 24 * d);
        TextView t = new TextView(this);
        t.setText(
                opcoes.isEmpty()
                        ? "Abra o Cuidar+ e entre na sua conta. Depois coloque o widget de novo."
                        : tipo.equals("familia") ? "De qual família é este widget?" : "De quem é este widget?");
        t.setTextSize(24);
        t.setTypeface(Typeface.DEFAULT_BOLD);
        t.setTextColor(getColor(R.color.w_texto));
        l.addView(t);
        for (String[] o : opcoes) l.addView(botao(o[2], d, () -> escolher(o)));
        if (opcoes.isEmpty())
            l.addView(
                    botao(
                            "Abrir o Cuidar+",
                            d,
                            () -> {
                                startActivity(new Intent(this, MainActivity.class));
                                finish();
                            }));
        ScrollView s = new ScrollView(this);
        s.setFitsSystemWindows(true);
        s.setBackgroundColor(getColor(R.color.w_fundo));
        s.addView(l);
        setContentView(s);
    }

    private Button botao(String texto, int d, Runnable aoTocar) {
        Button b = new Button(this);
        b.setText(texto);
        b.setAllCaps(false);
        b.setTextSize(20);
        b.setGravity(Gravity.CENTER);
        b.setTextColor(getColor(R.color.w_texto));
        b.setBackgroundResource(R.drawable.w_claro_neutro);
        b.setMinHeight(64 * d);
        LinearLayout.LayoutParams p =
                new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        p.topMargin = 12 * d;
        b.setLayoutParams(p);
        b.setOnClickListener(v -> aoTocar.run());
        return b;
    }

    private void escolher(String[] o) {
        Cofre.escolher(this, id, o[0], o[1]);
        Widgets.desenhar(this);
        Busca.agendar(this);
        Busca.agora(this, null);
        setResult(RESULT_OK, new Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id));
        finish();
    }
}

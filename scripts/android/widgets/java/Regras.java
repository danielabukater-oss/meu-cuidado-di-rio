package br.com.cuidarmais.app;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * O que cada widget mostra. As mesmas regras de src/widgets/regras.js (iPhone): mudou aqui, mude lá.
 * "Ninguém anotou" nunca vira "não tomou", e com dado velho o widget não afirma que falta remédio.
 */
final class Regras {
    private Regras() {}

    static final class Faixa {
        final String tom;
        final String texto;

        Faixa(String tom, String texto) {
            this.tom = tom;
            this.texto = texto;
        }
    }

    static final class Linha {
        String icone;
        String tom;
        String titulo;
        String texto;
        String vai;
        String pessoa;
        LocalDateTime ordem;

        Linha(String icone, String tom, String titulo, String texto, String vai, String pessoa) {
            this.icone = icone;
            this.tom = tom;
            this.titulo = titulo;
            this.texto = texto;
            this.vai = vai;
            this.pessoa = pessoa;
        }
    }

    static final class Dia {
        String nome;
        int tomou;
        int previstas;
    }

    static final class Vista {
        String titulo = "";
        String sub = "";
        String icone = "familia";
        String cor = "neutro";
        String vai = "dia";
        String pessoa = "";
        Faixa faixa;
        /** Botão no topo: texto e tela que abre. */
        String acaoTexto;
        String acaoVai;
        final List<Linha> linhas = new ArrayList<>();
        final List<Linha> botoes = new ArrayList<>();
        final List<Dia> dias = new ArrayList<>();
    }

    private static final class Grupo {
        String hora;
        String s;
        final List<String> nomes = new ArrayList<>();
    }

    private static final String[] SEMANA = {"dom", "seg", "ter", "qua", "qui", "sex", "sáb"};
    private static final String[] MES = "jan fev mar abr mai jun jul ago set out nov dez".split(" ");
    /** Do mais urgente para o mais tranquilo. */
    private static final List<String> ORDEM =
            Arrays.asList("falta", "agora", "conferir", "depois", "nao", "tomou");
    /** Depois de 1 hora sem conferir, não afirma mais que falta. */
    private static final long VALE_MIN = 60;
    /** 30 minutos para anotar, como o aviso à família no app. */
    private static final long TOLERA_MIN = 30;

    private static int semanaDe(LocalDate d) {
        return d.getDayOfWeek().getValue() % 7;
    }

    static String horaCurta(String t) {
        String mi = t.substring(3, 5);
        return Integer.parseInt(t.substring(0, 2)) + "h" + (mi.equals("00") ? "" : mi);
    }

    static String horaDe(LocalDateTime d) {
        return d.getHour() + "h" + (d.getMinute() == 0 ? "" : String.format("%02d", d.getMinute()));
    }

    static String diaTexto(LocalDate d, LocalDate hoje) {
        long n = ChronoUnit.DAYS.between(hoje, d);
        if (n == 0) return "hoje";
        if (n == 1) return "amanhã";
        if (n == -1) return "ontem";
        if (n < 0) return "há " + -n + " dias";
        return SEMANA[semanaDe(d)] + ", " + d.getDayOfMonth() + " " + MES[d.getMonthValue() - 1];
    }

    private static String maiuscula(String s) {
        return s.isEmpty() ? s : s.substring(0, 1).toUpperCase() + s.substring(1);
    }

    private static String txt(JSONObject o, String k) {
        return o.isNull(k) ? "" : o.optString(k, "");
    }

    private static LocalDateTime local(String iso) {
        return OffsetDateTime.parse(iso).atZoneSameInstant(ZoneId.systemDefault()).toLocalDateTime();
    }

    private static List<JSONObject> lista(JSONObject o, String k) throws JSONException {
        List<JSONObject> out = new ArrayList<>();
        JSONArray a = o.optJSONArray(k);
        for (int i = 0; a != null && i < a.length(); i++) out.add(a.getJSONObject(i));
        return out;
    }

    private static List<String> textos(JSONArray a) throws JSONException {
        List<String> out = new ArrayList<>();
        for (int i = 0; a != null && i < a.length(); i++) out.add(a.getString(i));
        return out;
    }

    private static List<String> horarios(JSONObject m, LocalDate d) throws JSONException {
        String dia = d.toString();
        JSONObject f = m.optJSONObject("freq");
        String tipo = f == null ? "daily" : f.optString("type", "daily");
        List<String> out = new ArrayList<>();
        if (!m.optBoolean("on") || dia.compareTo(txt(m, "from")) < 0) return out;
        if (!txt(m, "to").isEmpty() && dia.compareTo(txt(m, "to")) > 0) return out;
        if (tipo.equals("as_needed")) return out;
        if (tipo.equals("weekdays")) {
            JSONArray dias = f.optJSONArray("days");
            boolean tem = false;
            for (int i = 0; dias != null && i < dias.length(); i++)
                tem |= dias.getInt(i) == semanaDe(d);
            if (!tem) return out;
        }
        if (tipo.equals("interval")) {
            String[] hm = f.optString("firstTime", "0:00").split(":");
            int passo = (int) Math.max(1, Math.round(f.optDouble("everyHours", 24)));
            int mi = hm.length > 1 ? Integer.parseInt(hm[1]) : 0;
            for (int h = Integer.parseInt(hm[0]); h < 24; h += passo)
                out.add(String.format("%02d:%02d", h, mi));
            return out;
        }
        for (String t : textos(m.optJSONArray("times"))) if (!out.contains(t)) out.add(t);
        Collections.sort(out);
        return out;
    }

    private static String situacao(
            String log, LocalDateTime prevista, LocalDateTime visto, LocalDateTime agora) {
        if ("taken".equals(log)) return "tomou";
        if ("skipped".equals(log)) return "nao";
        if (prevista.isAfter(agora)) return "depois";
        if (visto.isBefore(prevista) || velho(visto, agora)) return "conferir";
        return ChronoUnit.MINUTES.between(prevista, agora) < TOLERA_MIN ? "agora" : "falta";
    }

    private static boolean velho(LocalDateTime visto, LocalDateTime agora) {
        return ChronoUnit.SECONDS.between(visto, agora) > VALE_MIN * 60;
    }

    private static List<Grupo> grupos(
            JSONObject dados, String pessoa, LocalDateTime visto, LocalDateTime agora)
            throws JSONException {
        LocalDate dia = agora.toLocalDate();
        Map<String, String> logs = new HashMap<>();
        for (JSONObject d : lista(dados, "doses"))
            logs.put(d.getString("m") + "|" + d.getString("at"), d.getString("s"));
        TreeMap<String, List<String[]>> por = new TreeMap<>();
        for (JSONObject m : lista(dados, "meds")) {
            if (!txt(m, "p").equals(pessoa)) continue;
            for (String t : horarios(m, dia)) {
                String s =
                        situacao(
                                logs.get(m.getString("id") + "|" + dia + "T" + t),
                                LocalDateTime.of(dia, LocalTime.parse(t)),
                                visto,
                                agora);
                por.computeIfAbsent(t, x -> new ArrayList<>()).add(new String[] {txt(m, "name"), s});
            }
        }
        java.text.Collator ordem = java.text.Collator.getInstance(new java.util.Locale("pt", "BR"));
        List<Grupo> out = new ArrayList<>();
        for (Map.Entry<String, List<String[]>> e : por.entrySet()) {
            Grupo g = new Grupo();
            g.hora = e.getKey();
            for (String o : ORDEM)
                for (String[] i : e.getValue()) if (g.s == null && i[1].equals(o)) g.s = o;
            for (String[] i : e.getValue()) if (i[1].equals(g.s)) g.nomes.add(i[0]);
            Collections.sort(g.nomes, ordem);
            out.add(g);
        }
        return out;
    }

    private static List<String> horasDe(List<Grupo> gs, String s) {
        List<String> out = new ArrayList<>();
        for (Grupo g : gs) if (g.s.equals(s)) out.add(horaCurta(g.hora));
        return out;
    }

    private static String listar(List<String> l) {
        if (l.size() < 2) return String.join("", l);
        return String.join(", ", l.subList(0, l.size() - 1)) + " e " + l.get(l.size() - 1);
    }

    private static Faixa resumo(List<Grupo> gs) {
        List<String> falta = horasDe(gs, "falta");
        List<String> agora = horasDe(gs, "agora");
        List<String> conferir = horasDe(gs, "conferir");
        List<String> nao = horasDe(gs, "nao");
        List<String> depois = horasDe(gs, "depois");
        if (gs.isEmpty()) return new Faixa("neutro", "Nenhum remédio hoje");
        if (!falta.isEmpty()) return new Faixa("alerta", "Sem anotação: " + listar(falta));
        if (!agora.isEmpty()) return new Faixa("aviso", "Hora do remédio: " + listar(agora));
        if (!conferir.isEmpty())
            return new Faixa("neutro", "Não consegui conferir: " + listar(conferir));
        if (!nao.isEmpty()) return new Faixa("aviso", "Marcou que não tomou: " + listar(nao));
        if (depois.size() == gs.size()) return new Faixa("ok", "Próximo remédio: " + depois.get(0));
        if (!depois.isEmpty()) return new Faixa("ok", "Em dia · próximo: " + depois.get(0));
        return new Faixa("ok", "Tomou tudo hoje");
    }

    private static String[] cara(String s) {
        switch (s) {
            case "tomou":
                return new String[] {"ok", "ok", "Tomou"};
            case "nao":
                return new String[] {"nao", "aviso", "Marcou que não tomou"};
            case "falta":
                return new String[] {"alerta", "alerta", "Sem anotação"};
            case "agora":
                return new String[] {"remedios", "aviso", "Hora de tomar"};
            case "conferir":
                return new String[] {"atualizar", "neutro", "Não consegui conferir"};
            default:
                return new String[] {"depois", "neutro", "Mais tarde"};
        }
    }

    private static List<Linha> proximas(
            JSONObject dados, String pessoa, List<String> partes, JSONObject acts, LocalDateTime agora)
            throws JSONException {
        List<Linha> out = new ArrayList<>();
        for (JSONObject x : lista(dados, "next")) {
            String k = x.getString("k");
            boolean con = k.equals("consulta");
            boolean vac = k.equals("vacina");
            String parte = con ? "consultas" : vac ? "vacinas" : "atividades";
            if (!txt(x, "p").equals(pessoa) || !partes.contains(parte)) continue;
            String at = x.getString("at");
            String time = txt(x, "time");
            boolean diaTodo = at.length() == 10;
            LocalDateTime d =
                    diaTodo
                            ? LocalDateTime.of(
                                    LocalDate.parse(at), LocalTime.parse(time.isEmpty() ? "23:59" : time))
                            : local(at);
            if (d.isBefore(agora)) continue;
            String hora =
                    diaTodo ? (time.isEmpty() ? "" : " às " + horaCurta(time)) : " às " + horaDe(d);
            String t = txt(x, "title");
            String nome =
                    con ? (t.isEmpty() ? "Consulta" : t) : vac ? "Vacina " + t : acts.optString(t, maiuscula(t));
            String mais = txt(x, "more");
            Linha l =
                    new Linha(
                            k,
                            con ? "consultas" : vac ? "vacinas" : "exercicio",
                            maiuscula(diaTexto(d.toLocalDate(), agora.toLocalDate()) + hora),
                            mais.isEmpty() ? nome : nome + " · " + mais,
                            con ? "consultas" : vac ? "vacinas" : "exercicios",
                            pessoa);
            l.ordem = d;
            out.add(l);
        }
        Collections.sort(out, (a, b) -> a.ordem.compareTo(b.ordem));
        return out;
    }

    private static String num(double n) {
        double r = Math.round(n * 10) / 10.0;
        return (r == Math.rint(r) ? String.valueOf((long) r) : String.valueOf(r)).replace('.', ',');
    }

    private static String medida(JSONObject v) throws JSONException {
        String n = num(v.getDouble("v"));
        switch (v.getString("k")) {
            case "pressao":
                return "Pressão " + n + (v.isNull("v2") ? "" : "/" + num(v.getDouble("v2")));
            case "glicemia":
                return "Glicemia " + n + " mg/dL";
            case "temperatura":
                return "Temperatura " + n + " °C";
            case "saturacao":
                return "Saturação " + n + "%";
            case "peso":
                return "Peso " + n + " kg";
            default:
                return null;
        }
    }

    private static List<Dia> semana(JSONObject dados, String pessoa, LocalDateTime agora)
            throws JSONException {
        List<JSONObject> meds = new ArrayList<>();
        Set<String> comHora = new HashSet<>();
        for (JSONObject m : lista(dados, "meds")) {
            if (!txt(m, "p").equals(pessoa)) continue;
            meds.add(m);
            JSONObject f = m.optJSONObject("freq");
            if (f == null || !f.optString("type").equals("as_needed")) comHora.add(m.getString("id"));
        }
        List<Dia> out = new ArrayList<>();
        for (int i = 6; i >= 0; i--) {
            LocalDate d = agora.toLocalDate().minusDays(i);
            Map<String, String> doses = new LinkedHashMap<>();
            for (JSONObject m : meds)
                for (String t : horarios(m, d)) doses.put(m.getString("id") + "|" + d + "T" + t, "");
            for (JSONObject l : lista(dados, "doses")) {
                String at = l.getString("at");
                String s = l.getString("s");
                if (at.startsWith(d.toString()) && comHora.contains(l.getString("m")) && !s.equals("snoozed"))
                    doses.put(l.getString("m") + "|" + at, s);
            }
            Dia x = new Dia();
            x.nome = i == 0 ? "Hoje" : maiuscula(SEMANA[semanaDe(d)]);
            for (String s : doses.values()) {
                if (s.equals("taken")) x.tomou++;
                if (i > 0 || s.equals("taken") || s.equals("skipped")) x.previstas++;
            }
            out.add(x);
        }
        return out;
    }

    /**
     * c = { tipo, pessoa, pessoas: [{ id, name, mods }], acts }; dados = resposta de widget_feed
     * (null = ainda não buscou).
     */
    static Vista montar(JSONObject c, JSONObject dados, LocalDateTime visto, LocalDateTime agora)
            throws JSONException {
        List<JSONObject> pessoas = lista(c, "pessoas");
        JSONObject quem = pessoas.get(0);
        for (JSONObject p : pessoas) if (txt(p, "id").equals(txt(c, "pessoa"))) quem = p;
        JSONObject acts = c.optJSONObject("acts");
        if (acts == null) acts = new JSONObject();
        String tipo = c.getString("tipo");
        String id = txt(quem, "id");
        List<String> mods = textos(quem.optJSONArray("mods"));
        Vista v = new Vista();
        v.titulo = txt(quem, "name");
        v.pessoa = id;
        if (tipo.equals("anotar")) {
            v.sub = "Toque para anotar";
            v.icone = "mais";
            String[][] todos = {
                {"como", "sentir", "como", "Sintoma", "sentir"},
                {"como", "medir", "como", "Medição", "medir"},
                {"consultas", "consulta", "consultas", "Consulta", "consulta"},
                {"remedios", "remedios", "remedios", "Remédio", "remedios"},
                {"atividades", "exercicio", "exercicio", "Exercício", "exercicio"},
                {"vacinas", "vacina", "vacinas", "Vacina", "vacina"},
            };
            for (String[] b : todos)
                if (mods.contains(b[0])) v.botoes.add(new Linha(b[1], b[2], b[3], "", b[4], id));
            return v;
        }
        if (dados == null) {
            v.faixa = new Faixa("neutro", "Ainda não consegui buscar");
            v.sub = "Confira a internet";
            return v;
        }
        LocalDate hoje = agora.toLocalDate();
        String dia = visto.toLocalDate().equals(hoje) ? "" : diaTexto(visto.toLocalDate(), hoje) + " às ";
        v.sub = (velho(visto, agora) ? "Sem conferir desde " : "Conferido às ") + dia + horaDe(visto);

        if (tipo.equals("familia")) {
            v.titulo = "Família";
            List<Linha> calmas = new ArrayList<>();
            for (JSONObject p : pessoas) {
                String pid = txt(p, "id");
                List<String> pm = textos(p.optJSONArray("mods"));
                boolean usa = false;
                if (pm.contains("remedios"))
                    for (JSONObject m : lista(dados, "meds"))
                        usa |= m.optBoolean("on") && txt(m, "p").equals(pid);
                List<Linha> px = proximas(dados, pid, pm, acts, agora);
                Linha l;
                if (usa) {
                    Faixa r = resumo(grupos(dados, pid, visto, agora));
                    String ic =
                            r.tom.equals("ok") || r.tom.equals("alerta")
                                    ? r.tom
                                    : r.tom.equals("aviso") ? "remedios" : "vazio";
                    l = new Linha(ic, r.tom, txt(p, "name"), r.texto, "remedios", pid);
                } else if (!px.isEmpty()) {
                    Linha x = px.get(0);
                    l = new Linha(x.icone, x.tom, txt(p, "name"), x.titulo + " · " + x.texto, x.vai, pid);
                } else {
                    l = new Linha("vazio", "neutro", txt(p, "name"), "Nada marcado", "dia", pid);
                }
                (l.tom.equals("alerta") ? v.linhas : calmas).add(l);
            }
            v.linhas.addAll(calmas);
            return v;
        }
        if (tipo.equals("proximas")) {
            v.icone = "consulta";
            v.cor = "consultas";
            v.vai = "consultas";
            v.linhas.addAll(proximas(dados, id, mods, acts, agora));
            if (v.linhas.isEmpty()) v.faixa = new Faixa("neutro", "Nada marcado");
            if (mods.contains("consultas")) {
                v.acaoTexto = "Marcar";
                v.acaoVai = "consulta";
            }
            return v;
        }
        if (tipo.equals("semana")) {
            v.icone = "semana";
            v.vai = "relatorio";
            v.dias.addAll(semana(dados, id, agora));
            int t = 0;
            int p = 0;
            for (Dia d : v.dias) {
                t += d.tomou;
                p += d.previstas;
            }
            v.faixa =
                    new Faixa("neutro", p > 0 ? "7 dias: tomou " + t + " de " + p : "Sem remédios em 7 dias");
            if (p == 0) v.dias.clear();
            if (mods.contains("como")) {
                for (JSONObject f : lista(dados, "feel")) {
                    if (!txt(f, "p").equals(id)) continue;
                    LocalDateTime em = local(f.getString("at"));
                    String quando = diaTexto(em.toLocalDate(), hoje) + " às " + horaDe(em);
                    v.linhas.add(
                            new Linha("sentir", "como", txt(f, "title"), "Último registro " + quando, "sentir", id));
                    break;
                }
                List<Linha> med = new ArrayList<>();
                for (JSONObject x : lista(dados, "vitals")) {
                    if (!txt(x, "p").equals(id) || medida(x) == null) continue;
                    LocalDateTime em = local(x.getString("at"));
                    Linha l =
                            new Linha(
                                    "medir",
                                    "como",
                                    medida(x),
                                    "Medida " + diaTexto(em.toLocalDate(), hoje),
                                    "medir",
                                    id);
                    l.ordem = em;
                    med.add(l);
                }
                Collections.sort(med, (a, b) -> b.ordem.compareTo(a.ordem));
                v.linhas.addAll(med);
            }
            return v;
        }
        // Remédios de hoje: o que falta primeiro, depois os próximos e por fim os respondidos.
        List<Grupo> gs = grupos(dados, id, visto, agora);
        v.icone = "remedios";
        v.cor = "remedios";
        v.vai = "remedios";
        v.faixa = resumo(gs);
        List<Linha> depois = new ArrayList<>();
        List<Linha> feitas = new ArrayList<>();
        for (Grupo g : gs) {
            String[] k = cara(g.s);
            Linha l =
                    new Linha(
                            k[0],
                            k[1],
                            horaCurta(g.hora) + " · " + k[2],
                            String.join(", ", g.nomes),
                            "remedios",
                            id);
            if (ORDEM.indexOf(g.s) <= 2) v.linhas.add(l);
            else if (g.s.equals("depois")) depois.add(l);
            else feitas.add(0, l);
        }
        v.linhas.addAll(depois);
        v.linhas.addAll(feitas);
        return v;
    }
}

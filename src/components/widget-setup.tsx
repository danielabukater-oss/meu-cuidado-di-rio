import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, Copy, LayoutGrid } from "lucide-react";
import { BigButton, ErrorBox, Loading, Success, bigBtn } from "@/components/big-ui";
import { useWidgetPessoas } from "@/components/widget-link";
import { myId } from "@/lib/db";
import { logEvent } from "@/lib/logger";
import { activePersonId } from "@/lib/person";
import { textoIphone } from "@/lib/widget-iphone";
import {
  CuidarWidgets,
  WIDGETS,
  bancoTemWidgets,
  chaveIphone,
  temWidgets,
  type WidgetTipo,
} from "@/lib/widgets";

const SCRIPTABLE = "https://apps.apple.com/br/app/scriptable/id1405459188";
const ehIphone = () =>
  typeof navigator !== "undefined" &&
  (/iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1));
/** App Android (novo) ou iPhone. No navegador do Android e no computador não há como pôr widget. */
export function useWidgetsAqui(): boolean {
  const aqui = temWidgets() || ehIphone();
  const q = useQuery({
    queryKey: ["banco-widgets"],
    queryFn: bancoTemWidgets,
    enabled: aqui,
    staleTime: 600_000,
  });
  return aqui && q.data === true;
}

/** O iPhone só deixa copiar durante o toque: por isso o texto vai como promessa. */
async function copiar(texto: Promise<string>) {
  if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
    const blob = texto.then((t) => new Blob([t], { type: "text/plain" }));
    await navigator.clipboard.write([new ClipboardItem({ "text/plain": blob })]);
  } else await navigator.clipboard.writeText(await texto);
}

const chip = (on: boolean) =>
  `press flex min-h-14 items-center justify-center gap-1 break-words rounded-xl border-2 px-2 text-lg font-bold leading-tight ${on ? "border-primary bg-primary text-primary-foreground" : "bg-card"}`;

/** Perfil → Aplicativo e conta → Widgets: escolhe a pessoa e o widget. */
export function WidgetSetup() {
  const cad = useWidgetPessoas();
  const me = useQuery({ queryKey: ["minha-conta"], queryFn: myId }).data;
  const [pessoa, setPessoa] = useState(() => activePersonId() ?? "");
  const [tipo, setTipo] = useState<WidgetTipo>("remedios");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  if (!cad || !me) return <Loading />;
  const android = temWidgets();
  const quem = cad.pessoas.find((p) => p.id === pessoa) ?? cad.pessoas[0]!;

  const pronto = async () => {
    setBusy(true);
    setMsg(null);
    try {
      if (android) {
        const r = await CuidarWidgets.pin({ tipo, owner: cad.owner, pessoa: quem.id });
        if (!r.ok)
          setMsg({
            ok: false,
            t: "Segure o dedo na tela inicial do celular, toque em Widgets e procure Cuidar+.",
          });
      } else {
        await copiar(
          chaveIphone(me, cad.owner).then((chave) =>
            textoIphone({ tipo, owner: cad.owner, pessoa: quem.id, pessoas: cad.pessoas, chave }),
          ),
        );
        setMsg({ ok: true, t: "Copiado! Agora siga os passos abaixo." });
      }
      void logEvent("info", "Ação: pediu widget", { extra: { tipo } });
    } catch {
      setMsg({ ok: false, t: "Não deu certo. Confira a internet e tente de novo." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <fieldset className="space-y-2">
        <legend className="text-lg font-bold">Qual widget?</legend>
        <div className="space-y-2">
          {WIDGETS.map((w) => (
            <button
              key={w.tipo}
              type="button"
              aria-pressed={w.tipo === tipo}
              onClick={() => {
                setTipo(w.tipo);
                setMsg(null);
              }}
              className={`press flex min-h-14 w-full items-center gap-2 rounded-xl border-2 px-3 py-1.5 text-left leading-tight ${w.tipo === tipo ? "border-primary bg-primary text-primary-foreground" : "bg-card"}`}
            >
              <span className="min-w-0 flex-1">
                <span className="block text-lg font-bold">{w.nome}</span>
                <span className="block text-base">{w.diz}</span>
              </span>
              {w.tipo === tipo ? <Check className="size-6 shrink-0" aria-hidden /> : null}
            </button>
          ))}
        </div>
      </fieldset>
      {tipo !== "familia" && cad.pessoas.length > 1 ? (
        <fieldset className="space-y-2">
          <legend className="text-lg font-bold">De quem?</legend>
          <div className="grid grid-cols-2 gap-2 letrao:grid-cols-1">
            {cad.pessoas.map((p) => (
              <button
                key={p.id || "eu"}
                type="button"
                aria-pressed={p === quem}
                onClick={() => {
                  setPessoa(p.id);
                  setMsg(null);
                }}
                className={chip(p === quem)}
              >
                {p === quem ? <Check className="size-5 shrink-0" aria-hidden /> : null}
                {p.name}
              </button>
            ))}
          </div>
        </fieldset>
      ) : null}
      <BigButton loading={busy} onClick={() => void pronto()}>
        {android ? <LayoutGrid aria-hidden /> : <Copy aria-hidden />}
        {android ? "Pôr na tela inicial" : "Copiar widget"}
      </BigButton>
      {msg ? msg.ok ? <Success>{msg.t}</Success> : <ErrorBox>{msg.t}</ErrorBox> : null}
      {!android ? (
        <>
          <ol className="list-decimal space-y-2 pl-6 text-lg leading-snug">
            <li>Instale o Scriptable, grátis, da App Store.</li>
            <li>No Scriptable, toque em + e cole. Toque em Concluído (Done).</li>
            <li>
              Segure o dedo na tela inicial do iPhone, toque em + e escolha Scriptable, no tamanho
              médio ou grande.
            </li>
            <li>
              Segure no widget, toque em Editar Widget e, em Script, escolha o que você colou.
            </li>
          </ol>
          <a href={SCRIPTABLE} target="_blank" rel="noreferrer" className={bigBtn("outline")}>
            Abrir o Scriptable na App Store
          </a>
          <p className="text-base text-muted-foreground">
            O texto copiado dá acesso de leitura a este cadastro. Não mande para outras pessoas.
          </p>
        </>
      ) : null}
      <p className="text-base text-muted-foreground">
        O widget confere sozinho, mas o celular pode demorar uns minutos. Quem vê a sua tela vê o
        widget. Ele para quando você sai da conta.
      </p>
    </div>
  );
}

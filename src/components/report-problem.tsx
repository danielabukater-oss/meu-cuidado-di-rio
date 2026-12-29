import { useState } from "react";
import { MessageCircleWarning, X } from "lucide-react";
import { BigButton, ErrorBox, Success } from "@/components/big-ui";
import { logEvent } from "@/lib/logger";

const options = ["Não consigo entrar", "Botão não funciona", "Remédio não apareceu", "Outro"];

export function ReportProblem() {
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "ok" | "err">("idle");

  const close = () => {
    setOpen(false);
    setChoice(null);
    setText("");
    setState("idle");
  };
  const send = async () => {
    if (!choice) return;
    setState("sending");
    const ok = await logEvent("user_report", `Relato: ${choice}`, {
      extra: { opcao: choice, texto: text.slice(0, 500) },
    });
    setState(ok ? "ok" : "err");
  };

  if (!open)
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="press flex min-h-12 w-full items-center justify-center gap-2 text-base font-bold underline"
      >
        <MessageCircleWarning className="size-6 shrink-0" aria-hidden /> Algo deu errado? Avise aqui
      </button>
    );

  return (
    <section
      aria-label="Avisar um problema"
      className="space-y-4 rounded-2xl border-2 border-primary bg-card p-4"
    >
      <h2 className="text-2xl font-bold">O que aconteceu?</h2>
      {state === "ok" ? (
        <>
          <Success>Obrigado! Recebemos o seu aviso.</Success>
          <BigButton onClick={close}>Fechar</BigButton>
        </>
      ) : (
        <>
          <div className="grid gap-3" role="radiogroup">
            {options.map((o) => (
              <button
                key={o}
                role="radio"
                aria-checked={choice === o}
                onClick={() => setChoice(choice === o ? null : o)}
                className={`min-h-14 rounded-2xl border-2 px-4 text-left text-lg font-bold ${choice === o ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card"}`}
              >
                {o}
              </button>
            ))}
          </div>
          <label htmlFor="rp-text" className="block text-lg font-bold">
            Quer contar mais? (não é preciso)
          </label>
          <textarea
            id="rp-text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={3}
            maxLength={500}
            className="w-full rounded-xl border-2 border-input bg-card p-3 text-lg"
          />
          <p className="text-base text-muted-foreground">Não escreva informações de saúde aqui.</p>
          {state === "err" ? <ErrorBox>Não conseguimos enviar. Tente de novo.</ErrorBox> : null}
          <BigButton onClick={() => void send()} disabled={!choice} loading={state === "sending"}>
            Enviar aviso
          </BigButton>
          <BigButton variant="outline" onClick={close}>
            <X aria-hidden /> Cancelar
          </BigButton>
        </>
      )}
    </section>
  );
}

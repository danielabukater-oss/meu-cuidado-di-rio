import { useRef, useState } from "react";
import { Camera, Image as ImageIcon } from "lucide-react";
import { BigButton, ErrorBox, Success } from "@/components/big-ui";
import { logEvent } from "@/lib/logger";
import type { BoxInfo } from "@/lib/med-box";
import { readMedBox } from "@/lib/photo-reader";

/** Foto da caixinha → preenche o cadastro. A foto é lida aqui no celular e não é guardada. */
export function MedPhoto({ onRead }: { onRead: (i: BoxInfo) => void }) {
  const cam = useRef<HTMLInputElement>(null);
  const gal = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<{ msg: string; pct?: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [got, setGot] = useState<BoxInfo | null>(null);

  const read = async (input: HTMLInputElement) => {
    const f = input.files?.[0];
    if (!f) return;
    setErr(null);
    setGot(null);
    setBusy({ msg: "Começando…", pct: 0 });
    try {
      const i = await readMedBox(f, (msg, pct) =>
        setBusy({ msg, ...(pct != null ? { pct } : {}) }),
      );
      void logEvent("info", "Ação: caixa de remédio lida", {
        extra: { campos: String(Object.keys(i).length) },
      });
      if (!Object.keys(i).length)
        setErr(
          "Não consegui ler a caixa. Chegue mais perto, com boa luz e a frente da caixa reta. Ou preencha abaixo.",
        );
      else {
        setGot(i);
        onRead(i);
      }
    } catch {
      setErr("Não consegui ler a foto. Confira a internet e tente de novo, ou preencha abaixo.");
    } finally {
      setBusy(null);
      input.value = ""; // solta a foto
    }
  };

  const missing = got
    ? [!got.name ? "o nome" : "", !got.dosage ? "a dose" : ""].filter(Boolean).join(" e ")
    : "";
  return (
    <section aria-label="Foto da caixa" className="mb-4 space-y-2" aria-live="polite">
      <input
        ref={cam}
        aria-label="Foto da caixa do remédio"
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => void read(e.currentTarget)}
      />
      <input
        ref={gal}
        aria-label="Foto da galeria"
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => void read(e.currentTarget)}
      />
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
        <BigButton
          type="button"
          variant="secondary"
          className="min-h-16 text-xl"
          disabled={!!busy}
          onClick={() => cam.current?.click()}
        >
          <Camera aria-hidden /> {got ? "Tirar outra foto" : "Foto da caixinha"}
        </BigButton>
        <button
          type="button"
          aria-label="Escolher foto da galeria"
          disabled={!!busy}
          onClick={() => gal.current?.click()}
          className="press flex min-h-16 min-w-16 flex-col px-1 items-center justify-center rounded-2xl border-2 bg-card text-sm font-bold"
        >
          <ImageIcon className="size-7" aria-hidden /> Galeria
        </button>
      </div>
      {busy ? (
        <div className="space-y-2 rounded-2xl border-2 p-4">
          <p className="text-xl font-bold">{busy.msg}</p>
          <progress className="h-4 w-full" max={100} value={busy.pct ?? 0} />
        </div>
      ) : null}
      {err ? <ErrorBox>{err}</ErrorBox> : null}
      {got ? (
        <Success>
          Li na caixa:{" "}
          {[
            got.name,
            got.ingredient && got.ingredient !== got.name ? got.ingredient : "",
            got.dosage,
            got.stock ? `${got.stock} na caixa` : "",
          ]
            .filter(Boolean)
            .join(" · ")}
          .{" "}
          {got.unsure
            ? `A dose (${got.dosage}) não ficou nítida na foto: confira bem.`
            : "Confira com a caixa."}{" "}
          {missing ? `Faltou ${missing}: preencha abaixo.` : "Agora diga quando tomar."}
        </Success>
      ) : (
        <p className="text-base text-muted-foreground">Preenche sozinho, sem guardar a foto.</p>
      )}
    </section>
  );
}

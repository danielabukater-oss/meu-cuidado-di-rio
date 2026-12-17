import { useState } from "react";
import { Trash2, X } from "lucide-react";
import { BigButton, ErrorBox } from "@/components/big-ui";

/**
 * "Apagar" com confirmação na própria tela (botões grandes, sem a janelinha do navegador).
 * Usado nos históricos para apagar qualquer lançamento.
 */
export function DeleteButton({
  what = "este lançamento",
  note,
  onDelete,
  className = "",
}: {
  /** Ex.: "este lançamento", "esta consulta". */
  what?: string;
  /** Aviso extra na confirmação (ex.: o que acontece com o estoque). */
  note?: string | undefined;
  onDelete: () => Promise<unknown>;
  className?: string;
}) {
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fail, setFail] = useState(false);

  if (!ask)
    return (
      <BigButton
        type="button"
        variant="outline"
        className={className}
        onClick={() => {
          setFail(false);
          setAsk(true);
        }}
      >
        <Trash2 aria-hidden /> Apagar
      </BigButton>
    );

  return (
    <div role="alertdialog" aria-label="Confirmar apagar" className={`space-y-2 ${className}`}>
      <p className="text-lg font-bold">Apagar {what}?</p>
      {note ? <p className="text-base">{note}</p> : null}
      {fail ? <ErrorBox>Não consegui apagar. Confira a internet e tente de novo.</ErrorBox> : null}
      <div className="grid grid-cols-2 gap-2">
        <BigButton
          type="button"
          variant="danger"
          loading={busy}
          onClick={async () => {
            setBusy(true);
            setFail(false);
            try {
              await onDelete();
              setAsk(false);
            } catch {
              setFail(true);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Trash2 aria-hidden /> Apagar
        </BigButton>
        <BigButton type="button" variant="outline" disabled={busy} onClick={() => setAsk(false)}>
          <X aria-hidden /> Cancelar
        </BigButton>
      </div>
    </div>
  );
}

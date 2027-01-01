import { Suspense, lazy, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Loader2, Share2, X } from "lucide-react";
import { navItem, type ReportType } from "@/lib/nav";

// Carrega só no toque: o gerador de PDF não pesa nas telas.
const ShareReport = lazy(() =>
  import("@/components/share-report").then((m) => ({ default: m.ShareReport })),
);

/** Botão no canto direito do topo: compartilha o relatório da parte que está aberta. */
export function ShareButton({ type }: { type: ReportType }) {
  const [open, setOpen] = useState(false);
  const part = navItem(type).label;
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger
        aria-label={`Enviar: compartilhar ${part}`}
        className="press flex size-14 shrink-0 flex-col items-center justify-center rounded-2xl border-2 bg-card text-sm font-bold leading-tight"
      >
        <Share2 className="size-6" aria-hidden />
        Enviar
      </Dialog.Trigger>
      {/* Sem Portal: a raiz desenha o <body>, e portal nele trava os toques nos testes. */}
      <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60" />
      <Dialog.Content
        aria-describedby={undefined}
        className={`mod-${navItem(type).mod} fixed inset-x-0 top-0 z-50 mx-auto max-h-dvh w-full max-w-xl space-y-3 overflow-y-auto rounded-b-3xl border-b-4 mod-edge bg-background p-4 pt-[calc(1rem+env(safe-area-inset-top))]`}
      >
        <div className="flex items-center justify-between gap-3">
          <Dialog.Title className="min-w-0 text-2xl font-bold leading-tight">
            Compartilhar {part}
          </Dialog.Title>
          <Dialog.Close className="press flex size-14 shrink-0 flex-col items-center justify-center rounded-2xl border-2 bg-card text-sm font-bold leading-tight">
            <X className="size-6" aria-hidden />
            Fechar
          </Dialog.Close>
        </div>
        <Suspense
          fallback={<Loader2 className="mx-auto size-8 animate-spin" aria-label="Carregando" />}
        >
          <ShareReport type={type} />
        </Suspense>
      </Dialog.Content>
    </Dialog.Root>
  );
}

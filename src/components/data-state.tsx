import type { ReactNode } from "react";
import { Hourglass } from "lucide-react";
import { ErrorBox, Loading } from "@/components/big-ui";
import { isMissing } from "@/lib/db";

/** Mostra carregando / "em ativação" / erro / conteúdo, de forma simples para o idoso. */
export function DataState({
  q,
  children,
}: {
  q: { isLoading: boolean; error: unknown };
  children: ReactNode;
}) {
  if (q.isLoading) return <Loading />;
  if (q.error) {
    if (isMissing(q.error))
      return (
        <div className="space-y-3 rounded-2xl border-2 p-5 text-center">
          <Hourglass className="mx-auto size-12 text-primary" aria-hidden />
          <p className="text-2xl font-bold">Quase pronto</p>
          <p className="text-xl">Esta parte está sendo ativada. Em breve ela funciona sozinha.</p>
        </div>
      );
    return <ErrorBox>Não consegui carregar. Verifique a internet e tente de novo.</ErrorBox>;
  }
  return <>{children}</>;
}

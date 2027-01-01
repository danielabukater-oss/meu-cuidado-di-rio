import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { scopeText, shareScope, useShareScope } from "@/lib/share-scope";

const today = "2027-01-01";

describe("Enviar: o mesmo que está selecionado no Histórico", () => {
  it("usa o período e os filtros da tela; ao sair dela volta ao padrão do Histórico", () => {
    const hist = renderHook(() =>
      useShareScope({
        type: "remedios",
        from: "2026-12-18",
        to: today,
        filters: ["Losartana"],
        medIds: ["m1"],
      }),
    );
    const s = shareScope("remedios", today);
    expect(s.medIds).toEqual(["m1"]);
    expect(scopeText(s, today)).toBe("Últimos 15 dias (18/12 a 01/01) · Losartana");
    // Seleção de uma parte nunca vale para outra.
    expect(shareScope("como", today)).toEqual({ type: "como", from: "2026-12-03", to: today });
    hist.unmount();
    expect(shareScope("remedios", today).from).toBe("2026-12-26");
    expect(shareScope("remedios", today, 30).from).toBe("2026-12-03");
    expect(scopeText(shareScope("consultas", today), today)).toBe("Tudo até hoje");
  });
});

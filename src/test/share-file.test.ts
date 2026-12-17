import { afterEach, describe, expect, it, vi } from "vitest";
import { sharePending, shareToWhatsApp } from "@/lib/share-file";

const bytes = new Uint8Array([37, 80, 68, 70]);
const nav = navigator as unknown as Record<string, unknown>;

afterEach(() => {
  delete nav["share"];
  delete nav["canShare"];
  vi.restoreAllMocks();
});

describe("Relatório pelo WhatsApp", () => {
  it("manda só o PDF (sem texto junto, senão o WhatsApp larga o anexo)", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    nav["share"] = share;
    nav["canShare"] = () => true;
    expect(await shareToWhatsApp(bytes, "r.pdf", "application/pdf", "resumo")).toBe("shared");
    const arg = share.mock.calls[0]![0] as ShareData;
    expect(arg.files?.[0]?.name).toBe("r.pdf");
    expect(arg.text).toBeUndefined();
  });

  it("se o celular pedir outro toque, guarda o PDF e envia no segundo toque", async () => {
    const err = Object.assign(new Error("x"), { name: "NotAllowedError" });
    const share = vi.fn().mockRejectedValueOnce(err).mockResolvedValueOnce(undefined);
    nav["share"] = share;
    nav["canShare"] = () => true;
    expect(await shareToWhatsApp(bytes, "r.pdf", "application/pdf", "resumo")).toBe("tap");
    expect(await sharePending()).toBe("shared");
    expect(share).toHaveBeenCalledTimes(2);
    expect(await sharePending()).toBe("none");
  });

  it("cancelar não abre nada", async () => {
    nav["share"] = vi.fn().mockRejectedValue(Object.assign(new Error("x"), { name: "AbortError" }));
    nav["canShare"] = () => true;
    expect(await shareToWhatsApp(bytes, "r.pdf", "application/pdf", "resumo")).toBe("cancelled");
  });
});

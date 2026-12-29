import { describe, expect, it } from "vitest";
import { APK_URL, installKind, inviteText } from "@/lib/install-page";

describe("página Instalar", () => {
  it("mostra o caminho certo para cada aparelho, também dentro do WhatsApp", () => {
    expect(installKind("android", "Mozilla/5.0 (Linux; Android 14)")).toBe("android");
    expect(installKind("inapp", "Linux; Android 14; wv) WhatsApp")).toBe("android");
    expect(installKind("inapp", "iPhone; CPU iPhone OS 18 Instagram")).toBe("iphone");
    expect(installKind("ios", "Macintosh")).toBe("iphone");
    expect(installKind("desktop", "Windows NT 10.0")).toBe("computador");
  });
  it("o convite leva à página do Cuidar+, e o botão ao app mais novo", () => {
    expect(inviteText()).toMatch(/\/instalar$/);
    expect(APK_URL).toMatch(/releases\/latest\/download\/cuidar-mais\.apk$/);
  });
});

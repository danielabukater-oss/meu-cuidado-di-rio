import { describe, expect, it } from "vitest";
import { versionLabel } from "@/lib/version";
import { isNetworkNoise } from "@/lib/logger";

describe("versão e ruído de rede", () => {
  it("mostra a versão como data e hora", () => {
    expect(versionLabel("2026.12.12.1530")).toBe("12/12/2026 15:30");
    expect(versionLabel("dev")).toBe("dev");
  });
  it("ignora falha de atualização do service worker", () => {
    expect(
      isNetworkNoise(
        "Failed to update a ServiceWorker for scope ('https://x/') with script ('https://x/sw.js'): An unknown error occurred when fetching the script.",
      ),
    ).toBe(true);
    expect(isNetworkNoise("Cannot read properties of undefined")).toBe(false);
  });
});

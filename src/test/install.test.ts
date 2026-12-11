import { describe, it, expect } from "vitest";
import { detectPlatform } from "@/lib/install";

describe("instalação", () => {
  it("reconhece cada situação", () => {
    expect(detectPlatform("Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile", false, false)).toBe(
      "android",
    );
    expect(
      detectPlatform("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Safari/604.1", false, false),
    ).toBe("ios");
    expect(detectPlatform("Mozilla/5.0 (iPhone) CriOS/120 Mobile", false, false)).toBe(
      "ios-other-browser",
    );
    expect(detectPlatform("Mozilla/5.0 (Linux; Android 14; wv) WhatsApp/2.24", false, false)).toBe(
      "inapp",
    );
    expect(detectPlatform("Mozilla/5.0 (iPhone) Instagram 300", false, false)).toBe("inapp");
    expect(detectPlatform("qualquer", true, false)).toBe("installed");
  });
});

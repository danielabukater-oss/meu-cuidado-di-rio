import { describe, it, expect, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { greeting } from "@/lib/profile";

describe("saudação", () => {
  it("bom dia de manhã", () => expect(greeting(new Date(2026, 0, 1, 9))).toBe("Bom dia"));
  it("boa tarde à tarde", () => expect(greeting(new Date(2026, 0, 1, 14))).toBe("Boa tarde"));
  it("boa noite à noite", () => expect(greeting(new Date(2026, 0, 1, 21))).toBe("Boa noite"));
});

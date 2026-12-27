import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it } from "vitest";
import { clearSaved, restoreSaved, saveNow } from "@/lib/query-cache";
import { setSharedAccount } from "@/lib/shared-account";

const login = (id: string) =>
  localStorage.setItem("sb-x-auth-token", JSON.stringify({ user: { id } }));
const appts = ["appointments", { order: "starts_at" }, "0:"];
const make = () => {
  const qc = new QueryClient();
  qc.setQueryData(appts, [{ id: "1" }]);
  qc.setQueryData(["medications", {}, "0:"], [{ id: "m" }]);
  qc.setQueryData(["dose_logs", {}, "0:"], [{ id: "d" }]);
  qc.setQueryData(["health_profiles", {}, "0:"], [{ id: "h" }]);
  return qc;
};
const open = (now?: number) => {
  const qc = new QueryClient();
  restoreSaved(qc, now);
  return qc;
};

describe("guardado no celular", () => {
  beforeEach(() => {
    localStorage.clear();
    login("eu");
  });
  it("consultas voltam na hora; remédio, dose e ficha nunca ficam guardados", () => {
    saveNow(make(), "eu:eu");
    const qc = open();
    expect(qc.getQueryData(appts)).toEqual([{ id: "1" }]);
    for (const t of ["medications", "dose_logs", "health_profiles"])
      expect(qc.getQueryData([t, {}, "0:"])).toBeUndefined();
  });
  it("outra conta neste celular não vê e o guardado é apagado", () => {
    saveNow(make(), "eu:eu");
    login("outra");
    expect(open().getQueryData(appts)).toBeUndefined();
    expect(localStorage.getItem("cuidar-guardado-v1")).toBeNull();
  });
  it("trocar para o cadastro de outra família não mistura", () => {
    saveNow(make(), "eu:eu");
    setSharedAccount({ me: "eu", owner: "daniel", name: "Daniel" });
    expect(open().getQueryData(appts)).toBeUndefined();
    saveNow(make(), "eu:eu"); // gravação atrasada, depois da troca
    expect(localStorage.getItem("cuidar-guardado-v1")).toBeNull();
  });
  it("some ao sair e depois de 7 dias", () => {
    saveNow(make(), "eu:eu");
    expect(open(Date.now() + 8 * 86400000).getQueryData(appts)).toBeUndefined();
    saveNow(make(), "eu:eu");
    clearSaved();
    expect(open().getQueryData(appts)).toBeUndefined();
  });
});

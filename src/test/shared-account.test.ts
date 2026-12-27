import { afterEach, describe, expect, it } from "vitest";
import {
  captureInvite,
  cleanCode,
  clearInvite,
  ownerFor,
  pendingInvite,
  setSharedAccount,
  sharedAccount,
} from "@/lib/shared-account";

afterEach(() => localStorage.clear());

describe("cuidar junto", () => {
  it("sem convite aceito, tudo é da própria conta", () => {
    expect(ownerFor("medications", "eu")).toBe("eu");
  });
  it("cadastro compartilhado aberto: lê e grava no de quem convidou, menos o SOS", () => {
    setSharedAccount({ me: "ana", owner: "daniel", name: "Daniel" });
    expect(ownerFor("medications", "ana")).toBe("daniel");
    expect(ownerFor("symptom_logs", "ana")).toBe("daniel");
    expect(ownerFor("emergency_contacts", "ana")).toBe("ana");
  });
  it("outra conta no mesmo celular não herda o acesso", () => {
    setSharedAccount({ me: "ana", owner: "daniel", name: "Daniel" });
    expect(ownerFor("medications", "outra")).toBe("outra");
  });
  it("guardado com defeito não abre o cadastro de ninguém", () => {
    localStorage.setItem("cuidar-conta", "{x");
    expect(sharedAccount()).toBeNull();
  });
  it("código: minúscula, espaço, traço ou o link inteiro", () => {
    expect(cleanCode(" 0a1b2-c3d4e ")).toBe("0A1B2C3D4E");
    expect(cleanCode("https://x.y/entrar?convite=0A1B2C3D4E")).toBe("0A1B2C3D4E");
    expect(cleanCode("0A1B")).toBe("");
    expect(cleanCode("olá")).toBe("");
  });
  it("link do convite fica guardado até entrar", () => {
    captureInvite({ href: `${location.origin}/entrar?convite=0A1B2C3D4E` });
    expect(pendingInvite()).toBe("0A1B2C3D4E");
    clearInvite();
    expect(pendingInvite()).toBeNull();
  });
});

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VoiceWizard, type Values, type WizardStep } from "@/components/voice-wizard";
import { fillMed, normalizeDose } from "@/lib/voice-fill";
import { reviewSpeech } from "@/lib/voice-review";
import { setPendingSpeech } from "@/lib/voice-pending";

const nav = vi.fn();
vi.mock("@tanstack/react-router", () => ({ Link: () => null, useNavigate: () => nav }));

const steps: WizardStep[] = [
  {
    id: "name",
    label: "Remédio",
    words: ["nome"],
    kind: "text",
    ask: "Qual é o nome do remédio?",
    loose: true,
    parse: (t) => fillMed(t)["name"],
  },
  { id: "dosage", label: "Dose", kind: "text", ask: "Qual é a dose?", parse: normalizeDose },
  {
    id: "times",
    label: "Horários",
    words: ["horário", "hora"],
    kind: "times",
    ask: "Em quais horários?",
  },
  { id: "purpose", label: "Para que serve", kind: "text", optional: true, ask: "Para que serve?" },
];

function setup(onFinish: () => string | void = () => undefined) {
  const v: Values = {};
  const finish = vi.fn(onFinish);
  const close = vi.fn();
  render(
    <VoiceWizard
      title="Teste"
      example="losartana"
      steps={steps}
      extract={fillMed}
      onValue={(id, x) => (v[id] = x)}
      onFinish={finish}
      onClose={close}
    />,
  );
  return { v, finish, close };
}
const type = (t: string) => {
  fireEvent.change(screen.getByLabelText("Escrever a resposta"), { target: { value: t } });
  fireEvent.click(screen.getByText("OK"));
};

describe("assistente: celular sem voz (toque e teclado)", () => {
  afterEach(cleanup);
  it("uma frase completa vai direto para o resumo", async () => {
    const { v, finish } = setup();
    expect(screen.getByText(/não ouve a voz/)).toBeTruthy();
    type("losartana 50 miligramas às oito da manhã para pressão");
    expect(screen.getByText("Confira antes de salvar")).toBeTruthy();
    expect(v).toMatchObject({
      name: "Losartana",
      dosage: "50 mg",
      times: ["08:00"],
      purpose: "Pressão",
    });
    await act(async () => fireEvent.click(screen.getByText("SIM, SALVAR")));
    expect(finish).toHaveBeenCalledOnce();
  });
  it("pergunta só o que faltou", () => {
    setup();
    type("losartana às oito da manhã");
    expect(screen.getByText("Qual é a dose?")).toBeTruthy();
    type("cinquenta miligramas");
    expect(screen.getByText("Confira antes de salvar")).toBeTruthy();
    expect(screen.getByText("50 mg")).toBeTruthy();
    // opcional que faltou aparece para acrescentar, sem perguntar
    expect(screen.getByText("Para que serve")).toBeTruthy();
  });
  it("erro ao salvar continua no resumo", async () => {
    setup(() => "Sem internet.");
    type("losartana 50 miligramas às oito da manhã");
    await act(async () => fireEvent.click(screen.getByText("SIM, SALVAR")));
    expect(screen.getByText("Sem internet.")).toBeTruthy();
    expect(screen.getByText("SIM, SALVAR")).toBeTruthy();
  });
});

type R = {
  onresult: ((e: unknown) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  abort: () => void;
  stop: () => void;
};
let rec: R | undefined;
class FakeRec {
  onresult: R["onresult"] = null;
  onend: R["onend"] = null;
  start() {
    rec = this;
  }
  abort() {}
  stop() {}
}
const hear = async (t: string, wait = 5000) => {
  await act(async () => {
    vi.advanceTimersByTime(200);
  });
  await act(async () => {
    rec?.onresult?.({ results: [Object.assign([{ transcript: t }], { isFinal: true })] });
  });
  await act(async () => {
    vi.advanceTimersByTime(wait);
  });
};

describe("assistente: tudo por voz", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("SpeechRecognition", FakeRec);
    nav.mockClear();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  it("a frase dita na outra tela já chega preenchida; corrige falando e salva com sim", async () => {
    setPendingSpeech("cadastrar losartana 50 miligramas às oito da manhã");
    const { v, finish } = setup();
    expect(screen.getByText("Confira antes de salvar")).toBeTruthy();
    await hear("não, a dose é cem miligramas");
    expect(v["dosage"]).toBe("100 mg");
    await hear("acrescenta às oito da noite");
    expect(v["times"]).toEqual(["08:00", "20:00"]);
    await hear("sim, pode salvar");
    expect(finish).toHaveBeenCalledOnce();
  });
  it("fala pela metade: junta e segue", async () => {
    const { v } = setup();
    await hear("losartana cinquenta", 1000);
    rec?.onend?.();
    await hear("miligramas às nove da manhã");
    expect(v).toMatchObject({ name: "Losartana", dosage: "50 mg", times: ["09:00"] });
    expect(screen.getByText("Confira antes de salvar")).toBeTruthy();
  });
  it("cancelar não salva; socorro abre o SOS", async () => {
    const a = setup();
    await hear("losartana cinquenta miligramas às nove da manhã");
    await hear("não quero salvar");
    expect(a.finish).not.toHaveBeenCalled();
    expect(a.close).toHaveBeenCalled();
    cleanup();
    setup();
    await hear("socorro estou passando mal");
    expect(nav).toHaveBeenCalledWith({ to: "/sos" });
  });
});

describe("conferência: jeitos de responder", () => {
  const vals: Values = {
    name: "Losartana",
    dosage: "50 mg",
    times: ["08:00", "20:00"],
    purpose: "Pressão",
  };
  const r = (t: string) => reviewSpeech(t, steps, vals, fillMed);
  const cases: [string, unknown][] = [
    ["sim", { do: "save" }],
    ["isso mesmo pode salvar", { do: "save" }],
    ["tá tudo certo", { do: "save" }],
    ["não", { do: "edit" }],
    ["está errado", { do: "edit" }],
    ["cancelar", { do: "cancel" }],
    ["não salva", { do: "cancel" }],
    ["repete", { do: "read" }],
    ["muda o horário para nove da noite", { do: "set", values: { times: ["21:00"] } }],
    ["o horário é às dez", { do: "set", values: { times: ["10:00"] } }],
    ["não, é 25 miligramas", { do: "set", values: { dosage: "25 mg" } }],
    ["muda o nome para captopril", { do: "set", values: { name: "Captopril" } }],
    ["o remédio não é losartana é enalapril", { do: "set", values: { name: "Enalapril" } }],
    ["tira às oito da noite", { do: "set", values: { times: ["08:00"] } }],
    ["muda a dose", { do: "ask", id: "dosage" }],
    ["quero mudar", { do: "edit" }],
    ["blá blá", { do: "unknown" }],
  ];
  for (const [t, w] of cases) it(t, () => expect(r(t)).toEqual(w));
});

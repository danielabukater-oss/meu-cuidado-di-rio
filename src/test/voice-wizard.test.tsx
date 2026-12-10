import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { VoiceWizard, type WizardStep } from "@/components/voice-wizard";

vi.mock("@tanstack/react-router", () => ({ Link: () => null, useNavigate: () => () => undefined }));

describe("assistente guiado (por toque, celular sem voz)", () => {
  it("pergunta, preenche, confirma e salva", async () => {
    const values: Record<string, unknown> = {};
    const onFinish = vi.fn();
    const steps: WizardStep[] = [
      {
        id: "uso",
        kind: "choice",
        ask: "É de uso contínuo?",
        options: [
          { value: "continuous", label: "Uso contínuo" },
          { value: "as_needed", label: "Só quando precisar" },
        ],
      },
      { id: "obs", kind: "text", optional: true, ask: "Alguma observação?" },
      {
        id: "sint",
        kind: "multi",
        ask: "O que sente?",
        options: [
          { value: "a", label: "Dor nas costas" },
          { value: "b", label: "Tontura" },
        ],
      },
    ];
    render(
      <VoiceWizard
        title="Teste"
        steps={steps}
        onValue={(id, v) => (values[id] = v)}
        onFinish={onFinish}
        onClose={() => undefined}
      />,
    );
    expect(screen.getByText("É de uso contínuo?")).toBeTruthy();
    expect(screen.getByText(/não ouve a voz/)).toBeTruthy();
    fireEvent.click(screen.getByText("Só quando precisar"));
    expect(values["uso"]).toBe("as_needed");
    fireEvent.click(screen.getByText("SIM"));
    // passo opcional: pular
    expect(screen.getByText("Alguma observação?")).toBeTruthy();
    fireEvent.click(screen.getByText("Pular"));
    fireEvent.click(screen.getByText("Dor nas costas"));
    fireEvent.click(screen.getByText("Tontura"));
    fireEvent.click(screen.getByText(/Pronto \(2\)/));
    expect(values["sint"]).toEqual(["a", "b"]);
    expect(screen.getByText("Dor nas costas e Tontura")).toBeTruthy();
    fireEvent.click(screen.getByText("SIM"));
    fireEvent.click(screen.getByText("SALVAR"));
    expect(onFinish).toHaveBeenCalledOnce();
  });
});

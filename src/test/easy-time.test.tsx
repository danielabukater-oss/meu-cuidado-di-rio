import { describe, expect, it } from "vitest";
import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { EasyTime } from "@/components/easy-time";

function Harness() {
  const [v, setV] = useState("");
  return (
    <>
      <EasyTime value={v} onChange={setV} />
      <output data-testid="v">{v}</output>
    </>
  );
}

describe("horário fácil (botões grandes)", () => {
  it("Tarde → 14h → :30 dá 14:30", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: /tarde/i }));
    fireEvent.click(screen.getByRole("button", { name: "14 horas" }));
    expect(screen.getByTestId("v").textContent).toBe("14:00");
    fireEvent.click(screen.getByRole("button", { name: "30 minutos" }));
    expect(screen.getByTestId("v").textContent).toBe("14:30");
    expect(screen.getByText("14h30")).toBeTruthy();
  });
  it("tocar de novo desmarca os minutos e a hora", () => {
    render(<Harness />);
    const tap = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
    tap("8 horas");
    tap("30 minutos");
    tap("30 minutos");
    expect(screen.getByTestId("v").textContent).toBe("08:00");
    tap("8 horas");
    expect(screen.getByTestId("v").textContent).toBe("");
  });
  it("minutos ficam desligados até escolher a hora", () => {
    render(<Harness />);
    expect(
      (screen.getAllByRole("button", { name: "15 minutos" })[0] as HTMLButtonElement).disabled,
    ).toBe(true);
  });
});

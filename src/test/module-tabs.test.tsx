import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { ModuleTabs, ReportTabLabel, tabCls } from "@/components/module-tabs";

describe("abas fixas de cada parte", () => {
  it("mostra as abas e a aba Relatório, com a atual destacada", () => {
    render(
      <ModuleTabs label="Partes de Teste">
        <a href="#a" className={tabCls(false)}>
          Hoje
        </a>
        <a href="#r" aria-current="page" className={tabCls(true)}>
          <ReportTabLabel />
        </a>
      </ModuleTabs>,
    );
    const nav = screen.getByRole("navigation", { name: "Partes de Teste" });
    expect(nav).toBeTruthy();
    const rel = screen.getByRole("link", { name: /relatório/i });
    expect(rel.className).toContain("mod-solid");
    expect(screen.getByRole("link", { name: "Hoje" }).className).toContain("bg-card");
  });
});

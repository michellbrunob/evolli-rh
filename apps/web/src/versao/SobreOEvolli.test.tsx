/**
 * T227 — "Sobre o Evolli": versão, data e identificador da release, numa
 * janela acessível do Evolli.
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SobreOEvolli } from "./SobreOEvolli";
import { RELEASE_DO_BUNDLE } from "./release";

const RELEASE = {
  versao: "1.0.0",
  releaseId: "v1.0.0+abc1234",
  publicadaEm: "2026-12-09",
};

function valor(rotulo: string) {
  return screen.getByText(rotulo, { selector: "dt" }).parentElement!
    .querySelector("dd")!.textContent;
}

describe("SobreOEvolli", () => {
  it("mostra versão, data de publicação e identificador da release", () => {
    render(<SobreOEvolli aberto onFechar={() => {}} release={RELEASE} />);
    const janela = screen.getByRole("dialog", { name: "Sobre o Evolli" });
    expect(janela).toBeVisible();
    expect(valor("Versão")).toBe("v1.0.0");
    expect(valor("Publicada em")).toBe("09/12/2026");
    expect(valor("Identificador da release")).toBe("v1.0.0+abc1234");
    expect(
      within(janela).getByText(/informe o identificador da release/),
    ).toBeVisible();
  });

  it("o foco entra pelo título; Fechar fecha", () => {
    const onFechar = vi.fn();
    render(<SobreOEvolli aberto onFechar={onFechar} release={RELEASE} />);
    expect(
      screen.getByRole("heading", { name: "Sobre o Evolli" }),
    ).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(onFechar).toHaveBeenCalled();
  });

  it("sem release explícita, usa a do bundle (injetada no build)", () => {
    render(<SobreOEvolli aberto onFechar={() => {}} />);
    expect(valor("Versão")).toBe(`v${RELEASE_DO_BUNDLE.versao}`);
    expect(valor("Identificador da release")).toBe(
      RELEASE_DO_BUNDLE.releaseId,
    );
    expect(RELEASE_DO_BUNDLE.releaseId).toMatch(
      /^v\d+\.\d+\.\d+\+[0-9A-Za-z._-]+$/,
    );
  });

  it("fechada, não aparece", () => {
    render(
      <SobreOEvolli aberto={false} onFechar={() => {}} release={RELEASE} />,
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

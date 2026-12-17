/**
 * T261 — tela baixada sob demanda: se o arquivo dela não existe mais (saiu
 * um deploy e a pessoa ainda não atualizou), a tela explica e oferece
 * atualizar; o resto do sistema continua de pé.
 */
import { Suspense } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ProvedorDeEdicoes,
  RegistroDeEdicoes,
  useEdicaoEmAndamento,
} from "../app/edicoesPendentes";
import { ProvedorDeGuarda } from "../app/guardaDeSaida";
import { PAGINA } from "./pagina";
import { telaSobDemanda } from "./telaSobDemanda";

function Edicao() {
  useEdicaoEmAndamento("Editar colaborador", {
    pendente: true,
    salvando: false,
  });
  return null;
}

function montar(
  importar: () => Promise<{ default: (p: { nome: string }) => JSX.Element }>,
  comEdicao = false,
) {
  const Tela = telaSobDemanda(importar);
  render(
    <ProvedorDeEdicoes registro={new RegistroDeEdicoes()}>
      <ProvedorDeGuarda>
        <p>Menu do sistema</p>
        {comEdicao ? <Edicao /> : null}
        <Suspense fallback={<p>Abrindo</p>}>
          <Tela nome="Ana Sintética" />
        </Suspense>
      </ProvedorDeGuarda>
    </ProvedorDeEdicoes>,
  );
}

const ARQUIVO_SUMIU = () =>
  Promise.reject(new TypeError("Failed to fetch dynamically imported module"));

afterEach(() => vi.restoreAllMocks());

describe("telaSobDemanda", () => {
  it("arquivo no lugar: a tela abre com as propriedades", async () => {
    montar(async () => ({ default: ({ nome }) => <p>Olá, {nome}</p> }));
    expect(await screen.findByText("Olá, Ana Sintética")).toBeVisible();
  });

  it("arquivo ausente: explica, mantém o resto e só recarrega no clique", async () => {
    const recarregar = vi
      .spyOn(PAGINA, "recarregar")
      .mockImplementation(() => undefined);
    montar(ARQUIVO_SUMIU);
    expect(
      await screen.findByRole("heading", {
        name: "Atualize o Evolli para abrir esta tela",
      }),
    ).toBeVisible();
    expect(screen.getByText("Menu do sistema")).toBeVisible();
    expect(recarregar).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Atualizar agora" }));
    expect(recarregar).toHaveBeenCalledTimes(1);
  });

  it("com edição pendente, atualizar pergunta antes", async () => {
    const recarregar = vi
      .spyOn(PAGINA, "recarregar")
      .mockImplementation(() => undefined);
    montar(ARQUIVO_SUMIU, true);
    fireEvent.click(
      await screen.findByRole("button", { name: "Atualizar agora" }),
    );
    expect(recarregar).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog")).toBeVisible();
  });
});

describe("todas as telas sob demanda", () => {
  it("nenhuma usa o lazy do React direto", () => {
    const fontes = import.meta.glob<string>("../**/*.tsx", {
      query: "?raw",
      import: "default",
      eager: true,
    });
    const soltas = Object.entries(fontes)
      .filter(
        ([nome, fonte]) =>
          !nome.endsWith(".test.tsx") &&
          !nome.endsWith("/telaSobDemanda.tsx") &&
          /\blazy\(/.test(fonte),
      )
      .map(([nome]) => nome);
    expect(soltas).toEqual([]);
  });
});

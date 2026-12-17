/**
 * T266 — o custo de pessoas pela folha fechada: os blocos, sozinhos. A
 * ligação com as abas está em `DashboardScreen.test.tsx`. Só dados
 * sintéticos.
 */
import { readFileSync } from "node:fs";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type {
  CustoDaFolhaApi,
  MesDoCustoApi,
} from "../../api/indicadoresDoDashboardClient";
import {
  CustoDePessoas,
  CustoPorDepartamento,
  HorasExtrasDoAno,
  ParaOndeVai,
  emReaisCurto,
  fraseDoCusto,
  kpisDoCusto,
  topoEmReais,
} from "./CustoDePessoas";

const com = (valor: number) => ({ valor, motivo: null });
const sem = (motivo: string) => ({ valor: null, motivo });
const POUCOS = "menos de 3 pessoas na folha do mês";

const outubro: MesDoCustoApi = {
  mes: 9,
  pessoas: 4,
  total: com(10650),
  porPessoa: com(2662.5),
  partes: [
    { id: "salarios", rotulo: "Salários", valor: 9000, percentual: 85 },
    { id: "beneficios", rotulo: "Benefícios", valor: 1650, percentual: 15 },
  ],
  horasExtras: com(0),
  semFgts: true,
  semBeneficiosDaEmpresa: false,
};
const novembro: MesDoCustoApi = {
  mes: 10,
  pessoas: 3,
  total: com(12570),
  porPessoa: com(4190),
  partes: [
    { id: "salarios", rotulo: "Salários", valor: 9000, percentual: 71 },
    { id: "beneficios", rotulo: "Benefícios", valor: 2850, percentual: 23 },
    { id: "encargos", rotulo: "Encargos", valor: 720, percentual: 6 },
  ],
  horasExtras: com(300),
  semFgts: false,
  semBeneficiosDaEmpresa: false,
};
const pequeno: MesDoCustoApi = {
  mes: 11,
  pessoas: 1,
  total: sem(POUCOS),
  porPessoa: sem(POUCOS),
  partes: [],
  horasExtras: sem(POUCOS),
  semFgts: false,
  semBeneficiosDaEmpresa: false,
};
const custoDe = (
  meses: MesDoCustoApi[],
  porDepartamento: CustoDaFolhaApi["porDepartamento"] = null,
): CustoDaFolhaApi => ({ meses, porDepartamento });

/** A faixa com os valores do mês aberto (descreve o botão dele). */
const painelDe = (mes: HTMLElement) =>
  document.getElementById(mes.getAttribute("aria-describedby")!)!;
const bloco = (nome: string) => screen.getByRole("region", { name: nome });

describe("T266 — números curtos e o eixo", () => {
  it("escreve o valor curto em português", () => {
    expect(emReaisCurto(0)).toBe("0");
    expect(emReaisCurto(950)).toBe("950");
    expect(emReaisCurto(12570)).toBe("12,6 mil");
    expect(emReaisCurto(10000)).toBe("10 mil");
    expect(emReaisCurto(999_960)).toBe("1 mi");
    expect(emReaisCurto(1_250_000)).toBe("1,3 mi");
  });

  it("o topo do eixo é redondo e nunca menor que o maior mês", () => {
    expect(topoEmReais(12570)).toBe(20000);
    expect(topoEmReais(10000)).toBe(10000);
    expect(topoEmReais(300)).toBe(400);
    expect(topoEmReais(0)).toBe(1);
  });
});

describe("T266 — Custo de pessoas mês a mês", () => {
  const abrir = (custo: CustoDaFolhaApi) =>
    render(
      <CustoDePessoas
        custo={custo}
        ano={2026}
        meses={12}
        titulo="Custo de pessoas"
        subtitulo="Salários e benefícios pagos pela empresa a cada mês"
        comNumeros
      />,
    );

  it("os números são os do último mês fechado, com o mês escrito", () => {
    abrir(custoDe([outubro, novembro]));
    const b = bloco("Custo de pessoas");
    expect(b).toHaveTextContent("Custo do mês · novembroR$ 12.570");
    expect(b).toHaveTextContent("Custo por pessoa · novembroR$ 4.190");
    expect(b).toHaveTextContent("Pessoas na folha · novembro3 pessoas");
  });

  it("um botão por mês, com o valor no nome; mês sem folha diz que não fechou", () => {
    abrir(custoDe([outubro, novembro]));
    const meses = within(
      screen.getByRole("group", { name: "Custo de pessoas em 2026, por mês" }),
    ).getAllByRole("button");
    expect(meses).toHaveLength(12);
    expect(meses[10]).toHaveAccessibleName("Novembro de 2026: R$ 12.570");
    expect(meses[0]).toHaveAccessibleName("Janeiro de 2026: folha não fechada");
    expect(meses[0]!.querySelector(".dashboard__custo-parte")).toBeNull();
    expect(meses[10]!.querySelectorAll(".dashboard__custo-parte")).toHaveLength(
      3,
    );
  });

  it("o painel do mês traz as partes, o total, por pessoa e quantas pessoas", () => {
    abrir(custoDe([outubro, novembro]));
    const mes = screen.getByRole("button", { name: /^Novembro de 2026/ });
    fireEvent.focus(mes);
    const painel = painelDe(mes);
    for (const t of [
      "SaláriosR$ 9.000",
      "BenefíciosR$ 2.850",
      "EncargosR$ 720",
      "TotalR$ 12.570",
      "Por pessoaR$ 4.190",
      "Na folha3 pessoas",
    ]) {
      expect(painel).toHaveTextContent(t);
    }
    fireEvent.keyDown(document, { key: "Escape" });
    expect(mes).not.toHaveAttribute("aria-describedby");
    expect(painel).toHaveTextContent("Passe por um mês");
  });

  it("teclado: setas, Home e End andam entre os meses, com um só Tab", () => {
    abrir(custoDe([novembro]));
    const meses = screen
      .getAllByRole("button")
      .filter((x) => x.classList.contains("dashboard__coluna"));
    expect(meses.filter((m) => m.tabIndex === 0)).toHaveLength(1);
    act(() => meses[11]!.focus());
    fireEvent.keyDown(meses[11]!, { key: "ArrowLeft" });
    expect(meses[10]).toHaveFocus();
    fireEvent.keyDown(meses[10]!, { key: "Home" });
    expect(meses[0]).toHaveFocus();
    expect(painelDe(meses[0]!)).toHaveTextContent(
      "A folha deste mês não está fechada.",
    );
  });

  it("mês com 1 ou 2 pessoas: traço e o motivo, nunca o valor nem quantas são", () => {
    abrir(custoDe([outubro, pequeno]));
    const b = bloco("Custo de pessoas");
    expect(b).toHaveTextContent(`Custo do mês · ${POUCOS}—`);
    expect(b).not.toHaveTextContent("1 pessoa");
    const mes = screen.getByRole("button", { name: /^Dezembro de 2026/ });
    expect(mes).toHaveAccessibleName(`Dezembro de 2026: ${POUCOS}`);
    fireEvent.focus(mes);
    expect(painelDe(mes)).toHaveTextContent(
      "Menos de 3 pessoas na folha do mês.",
    );
  });

  it("avisa o que fica fora: INSS patronal sempre, FGTS e benefícios só quando faltam", () => {
    const { unmount } = abrir(custoDe([novembro]));
    let b = bloco("Custo de pessoas");
    expect(b).toHaveTextContent("INSS patronal, RAT e terceiros");
    expect(b).not.toHaveTextContent("FGTS não lançado");
    expect(b).not.toHaveTextContent("feche de novo");
    unmount();
    abrir(custoDe([outubro, { ...novembro, semBeneficiosDaEmpresa: true }]));
    b = bloco("Custo de pessoas");
    expect(b).toHaveTextContent("FGTS não lançado para todos em outubro.");
    expect(b).toHaveTextContent(
      "Benefícios da empresa fora de novembro: reabra a folha e feche de novo para incluir.",
    );
  });
});

describe("T266 — Para onde vai, departamentos e horas extras", () => {
  it("Para onde vai: cada parte com o valor e o percentual do último mês", () => {
    render(<ParaOndeVai custo={custoDe([outubro, novembro])} ano={2026} />);
    const itens = within(bloco("Para onde vai")).getAllByRole("listitem");
    expect(itens.map((i) => i.textContent)).toEqual([
      "SaláriosR$ 9.00071%",
      "BenefíciosR$ 2.85023%",
      "EncargosR$ 7206%",
    ]);
    expect(bloco("Para onde vai")).toHaveTextContent(
      "Composição do custo em novembro",
    );
  });

  it("Custo por departamento: o grupo pequeno vai junto, no fim", () => {
    render(
      <CustoPorDepartamento
        ano={2026}
        custo={custoDe([novembro], {
          itens: [
            {
              rotulo: "Operações",
              pessoas: 4,
              valor: 10000,
              porPessoa: 2500,
              percentual: 80,
            },
          ],
          agrupados: {
            rotulo: "Grupos pequenos",
            pessoas: 3,
            valor: 2570,
            porPessoa: 856.67,
            percentual: 20,
            grupos: 2,
          },
        })}
      />,
    );
    const itens = within(bloco("Custo por departamento")).getAllByRole(
      "listitem",
    );
    expect(itens[0]).toHaveTextContent(
      "OperaçõesR$ 10.000 · 80%4 pessoas · R$ 2.500 por pessoa",
    );
    expect(itens[1]).toHaveTextContent(
      "Grupos com menos de 3R$ 2.570 · 20%3 pessoas · R$ 857 por pessoa",
    );
  });

  it("mês pequeno: Para onde vai e departamentos dizem por quê, sem número", () => {
    const custo = custoDe([pequeno], { itens: [], agrupados: null });
    render(
      <>
        <ParaOndeVai custo={custo} ano={2026} />
        <CustoPorDepartamento custo={custo} ano={2026} />
      </>,
    );
    for (const nome of ["Para onde vai", "Custo por departamento"]) {
      expect(bloco(nome)).toHaveTextContent("menos de 3 pessoas");
      expect(bloco(nome)).not.toHaveTextContent("R$");
    }
  });

  it("Horas extras: gráfico por mês; sem nenhuma no ano, o texto diz", () => {
    const { unmount } = render(
      <HorasExtrasDoAno
        custo={custoDe([outubro, novembro])}
        ano={2026}
        meses={12}
      />,
    );
    expect(
      screen.getByRole("button", { name: "Novembro de 2026: R$ 300" }),
    ).toBeVisible();
    // Mês fechado com zero: sem coluna, nem um traço.
    const zerado = screen.getByRole("button", {
      name: "Outubro de 2026: R$ 0",
    });
    expect(zerado.querySelector(".dashboard__custo-pilha")).toBeNull();
    expect(zerado).not.toHaveTextContent("—");
    unmount();
    render(
      <HorasExtrasDoAno custo={custoDe([outubro])} ano={2026} meses={12} />,
    );
    expect(bloco("Horas extras")).toHaveTextContent(
      "Nenhuma hora extra nas folhas fechadas",
    );
    expect(screen.queryByRole("group")).toBeNull();
  });

  it("Horas extras escondidas não viram “nenhuma”", () => {
    render(
      <HorasExtrasDoAno
        custo={custoDe([{ ...outubro, horasExtras: sem(POUCOS) }])}
        ano={2026}
        meses={12}
      />,
    );
    expect(bloco("Horas extras")).not.toHaveTextContent("Nenhuma hora extra");
  });
});

describe("T266 — sem folha fechada: o estado vazio continua", () => {
  it("cada bloco aguarda a primeira folha; só o principal tem o botão", () => {
    const vazio = custoDe([]);
    render(
      <>
        <CustoDePessoas
          custo={vazio}
          ano={2026}
          meses={12}
          titulo="Custo de pessoas"
          subtitulo="Por mês"
        />
        <ParaOndeVai custo={vazio} ano={2026} />
        <CustoPorDepartamento custo={vazio} ano={2026} />
        <HorasExtrasDoAno custo={vazio} ano={2026} meses={12} />
      </>,
    );
    for (const nome of [
      "Custo de pessoas",
      "Para onde vai",
      "Custo por departamento",
      "Horas extras",
    ]) {
      expect(bloco(nome)).toHaveTextContent(
        "Aguardando a primeira folha fechada de 2026",
      );
    }
    expect(
      screen.getAllByRole("link", { name: "Abrir folha de pagamento" }),
    ).toHaveLength(1);
  });
});

describe("T266 — indicadores e a frase do resumo", () => {
  it("os três indicadores vêm do último mês fechado", () => {
    expect(kpisDoCusto(custoDe([outubro, novembro]))).toEqual({
      custo: {
        rotulo: "Custo de pessoas",
        valor: "R$ 12.570",
        nota: "folha de novembro",
      },
      porPessoa: {
        rotulo: "Custo por pessoa",
        valor: "R$ 4.190",
        nota: "folha de novembro",
      },
      horasExtras: {
        rotulo: "Horas extras",
        valor: "R$ 300",
        nota: "folha de novembro",
      },
    });
    expect(kpisDoCusto(custoDe([pequeno])).porPessoa).toEqual({
      rotulo: "Custo por pessoa",
      valor: null,
      nota: POUCOS,
    });
    expect(kpisDoCusto(custoDe([])).custo).toEqual({
      rotulo: "Custo de pessoas",
      valor: null,
      nota: "sem folha fechada no ano",
    });
  });

  it("a frase diz o custo, o por pessoa e o mês; sem folha, o que falta", () => {
    const texto = (c: CustoDaFolhaApi) =>
      fraseDoCusto(c, 2026)
        .map((t) => t.texto)
        .join("");
    expect(texto(custoDe([novembro]))).toBe(
      "Em novembro, o custo de pessoas foi de R$ 12.570: R$ 4.190 por pessoa.",
    );
    expect(texto(custoDe([pequeno]))).toBe(
      "A folha de dezembro tem menos de 3 pessoas, então o custo não aparece.",
    );
    expect(texto(custoDe([]))).toBe(
      "Ainda não há folha fechada em 2026: custo de pessoas e horas extras aparecem depois do primeiro fechamento.",
    );
  });
});

describe("T266 — CSS dos blocos de custo", () => {
  it("toda classe usada tem regra, e as partes empilhadas têm separação", () => {
    const css = readFileSync(
      "src/screens/dashboard/DashboardScreen.css",
      "utf8",
    ).replace(/\r\n/g, "\n");
    const tsx = readFileSync(
      "src/screens/dashboard/CustoDePessoas.tsx",
      "utf8",
    );
    const classes = new Set(
      [...tsx.matchAll(/dashboard__[a-z0-9-]+/g)]
        .map((m) => m[0])
        .filter((c) => !c.endsWith("-")),
    );
    expect(
      [...classes].filter((c) => !new RegExp(`\\.${c}(?![a-z0-9-])`).test(css)),
    ).toEqual([]);
    expect(css).toMatch(/\.dashboard__custo-pilha \{[^}]*gap: 2px;/);
  });
});

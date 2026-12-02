import {
  assuntoDaDecisao,
  assuntoDoAvisoAoRh,
  montarAvisoAoRh,
  montarAvisoDaDecisao,
} from "./avisos-do-portal";
import {
  emailsDoRhDaEmpresa,
  PortalAvisosService,
} from "./portal-avisos.service";
import { MARCADOR_DA_URL } from "../email/modelo-email";

describe("T224 — avisos do Portal por e-mail", () => {
  it("ao RH: assunto, empresa e link do painel, sem dado do pedido", () => {
    const e = montarAvisoAoRh("Empresa Sintética", "conta_bancaria");
    expect(assuntoDoAvisoAoRh("conta_bancaria")).toBe(
      "Novo pedido pelo Portal do colaborador",
    );
    expect(assuntoDoAvisoAoRh("ferias")).toBe(
      "Novo pedido de férias pelo Portal",
    );
    expect(e.texto).toContain("a inclusão de uma conta bancária");
    expect(e.texto).toContain(`${MARCADOR_DA_URL}/#/portal-do-colaborador`);
    expect(e.html).toContain("Empresa Sintética");
    expect(montarAvisoAoRh("X", "ferias").texto).toContain(
      "um pedido de férias ou ausência",
    );
  });

  it("à pessoa: aprovado ou recusado, com o primeiro nome e o Portal", () => {
    const ok = montarAvisoDaDecisao("Empresa", "Ana", "dependente", true);
    expect(assuntoDaDecisao(true)).toBe("Seu pedido no Portal foi aprovado");
    expect(ok.texto).toContain("Olá, Ana!");
    expect(ok.texto).toContain(
      "aprovou o seu pedido de inclusão de dependente",
    );
    expect(ok.texto).toContain(`${MARCADOR_DA_URL}/#/portal/solicitacoes`);
    const nao = montarAvisoDaDecisao(
      "Empresa",
      "Ana",
      "alteracao_dados",
      false,
    );
    expect(assuntoDaDecisao(false)).toBe("Seu pedido no Portal foi recusado");
    expect(nao.texto).toContain(
      "recusou o seu pedido de alteração dos seus dados",
    );
    expect(nao.texto).toContain("O motivo está no Portal");
  });

  it("decisão de férias: texto próprio, sem 'cadastro'", () => {
    const ok = montarAvisoDaDecisao("Empresa", "Ana", "ferias", true);
    expect(ok.texto).toContain("aprovou o seu pedido de férias ou ausência");
    expect(ok.texto).toContain("Férias e ausências");
    expect(ok.texto).not.toContain("cadastro");
  });

  it("o nome é escapado no HTML", () => {
    const e = montarAvisoDaDecisao("A&B", "<Ana>", "formacao", true);
    expect(e.html).toContain("A&amp;B");
    expect(e.html).not.toContain("<Ana>");
  });

  it("destinatários: rh e dp ativos com acesso à empresa, sem repetição", async () => {
    const findMany = jest
      .fn()
      .mockResolvedValue([
        { email: "RH@Exemplo.test" },
        { email: "rh@exemplo.test" },
        { email: "dp@exemplo.test" },
      ]);
    const emails = await emailsDoRhDaEmpresa(
      { accessUser: { findMany } } as never,
      "emp-1",
    );
    expect(emails).toEqual(["rh@exemplo.test", "dp@exemplo.test"]);
    const where = findMany.mock.calls[0][0].where;
    expect(where.role).toEqual({ in: ["rh", "dp"] });
    expect(where.status).toBe("active");
    expect(where.OR).toEqual([
      { companyId: "emp-1" },
      {
        empresasAutorizadas: { some: { empresaId: "emp-1", revogadoEm: null } },
      },
    ]);
  });

  it("falha da fila não derruba: devolve 0 / false", async () => {
    const prisma = {
      accessUser: {
        findMany: jest.fn().mockResolvedValue([{ email: "a@b.test" }]),
      },
      empresa: { findUnique: jest.fn().mockResolvedValue({ nome: "E" }) },
      contatoColaborador: {
        findMany: jest.fn().mockResolvedValue([
          {
            colaboradorId: "c1",
            emailPessoal: "p@b.test",
            colaborador: { nome: "Ana Souza" },
          },
        ]),
      },
    };
    const fila = { enfileirar: jest.fn().mockRejectedValue(new Error("x")) };
    const s = new PortalAvisosService(prisma as never, fila as never);
    await expect(s.avisarRh("emp", "dependente", "id1")).resolves.toBe(0);
    await expect(
      s.avisarPessoa("emp", "c1", "dependente", true, "id1"),
    ).resolves.toBe(false);
  });

  it("enfileira na categoria aviso, um por destinatário", async () => {
    const prisma = {
      accessUser: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ email: "a@b.test" }, { email: "c@d.test" }]),
      },
      empresa: { findUnique: jest.fn().mockResolvedValue({ nome: "E" }) },
    };
    const fila = {
      enfileirar: jest
        .fn()
        .mockResolvedValue({ id: "x", situacao: "pendente" }),
    };
    const s = new PortalAvisosService(prisma as never, fila as never);
    await expect(s.avisarRh("emp", "formacao", "id1")).resolves.toBe(2);
    expect(fila.enfileirar).toHaveBeenCalledWith(
      expect.objectContaining({
        categoria: "aviso",
        destinatario: "a@b.test",
        empresaId: "emp",
        origem: "portal_aviso_rh",
        origemId: "id1",
      }),
    );
  });
});

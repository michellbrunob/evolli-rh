/**
 * T232 — R-15: regras do serviço da ficha que não dependem do banco real.
 * Só quem escreveu corrige a anotação; o e-mail de retorno sai uma vez e só
 * para quem está em Reprovados; o roteiro recusa pergunta arquivada.
 * Prisma, fila e trilha simulados; dados sintéticos.
 */
import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { FichaDoCandidatoService } from "./ficha-do-candidato.service";
import { RecusaDoRecrutamentoException } from "./recusa-do-recrutamento";

const ID = "11111111-1111-4111-8111-111111111111";

const ctx = {
  actor: { id: "u1", role: "rh", companyId: "e1", email: "rh@exemplo.test" },
  metadata: { ip: null, userAgent: null, requestId: "r1" },
} as never;

function montar(
  prisma: Record<string, unknown>,
  avisos: Record<string, unknown> = {},
) {
  const registrar = jest.fn().mockResolvedValue(undefined);
  const p = {
    ...prisma,
    $transaction: (fn: (t: unknown) => unknown) => fn(prisma),
  };
  const s = new FichaDoCandidatoService(
    p as never,
    { registrar } as never,
    {} as never,
    avisos as never,
    {} as never,
  );
  return { s, registrar };
}

async function recusa(promessa: Promise<unknown>) {
  try {
    await promessa;
  } catch (e) {
    return e;
  }
  throw new Error("esperava recusa");
}

describe("editarAnotacao", () => {
  const anotacao = (autorId: string) => ({
    talentoAnotacao: {
      findFirst: jest.fn().mockResolvedValue({ id: ID, autorId }),
      update: jest.fn().mockResolvedValue({ id: ID, editadoEm: new Date() }),
    },
  });

  it("quem escreveu corrige e a trilha registra só o id", async () => {
    const prisma = anotacao("u1");
    const { s, registrar } = montar(prisma);
    await s.editarAnotacao(ID, { texto: "  Texto novo  " }, ctx);
    expect(prisma.talentoAnotacao.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ texto: "Texto novo" }),
      }),
    );
    expect(registrar).toHaveBeenCalledWith(
      expect.anything(),
      ctx,
      "recrutamento_anotacao_editada",
      "recrutamento_anotacao",
      ID,
      "e1",
    );
  });

  it("outra pessoa do RH não corrige (403)", async () => {
    const prisma = anotacao("u2");
    const { s } = montar(prisma);
    expect(
      await recusa(s.editarAnotacao(ID, { texto: "x" }, ctx)),
    ).toBeInstanceOf(ForbiddenException);
    expect(prisma.talentoAnotacao.update).not.toHaveBeenCalled();
  });

  it("texto vazio é recusado antes de ir ao banco", async () => {
    const prisma = anotacao("u1");
    const { s } = montar(prisma);
    const e = await recusa(s.editarAnotacao(ID, { texto: "   " }, ctx));
    expect(e).toBeInstanceOf(RecusaDoRecrutamentoException);
    expect(prisma.talentoAnotacao.findFirst).not.toHaveBeenCalled();
  });

  it("anotação de outra empresa ou de pessoa excluída: 404", async () => {
    const { s } = montar({
      talentoAnotacao: { findFirst: jest.fn().mockResolvedValue(null) },
    });
    expect(
      await recusa(s.editarAnotacao(ID, { texto: "x" }, ctx)),
    ).toBeInstanceOf(NotFoundException);
  });
});

describe("avisarReprovacao", () => {
  const candidatura = (etapa: string) => ({
    candidatura: {
      findFirst: jest.fn().mockResolvedValue({
        id: ID,
        talentoId: "t1",
        etapa,
        nome: "Pessoa",
        email: "pessoa@exemplo.test",
        vaga: { titulo: "Vaga Sintética" },
      }),
    },
  });

  it("fora de Reprovados: recusa", async () => {
    const avisar = jest.fn();
    const { s } = montar(candidatura("triagem"), {
      situacoes: jest.fn().mockResolvedValue([]),
      avisar,
    });
    const e = await recusa(s.avisarReprovacao(ID, ctx));
    expect((e as RecusaDoRecrutamentoException).codigo).toBe(
      "reprovacao_inexistente",
    );
    expect(avisar).not.toHaveBeenCalled();
  });

  it("já houve e-mail de reprovação: não sai outro", async () => {
    const avisar = jest.fn();
    const { s, registrar } = montar(candidatura("reprovados"), {
      situacoes: jest
        .fn()
        .mockResolvedValue([{ tipo: "reprovacao", situacao: "falhou" }]),
      avisar,
    });
    expect(await s.avisarReprovacao(ID, ctx)).toEqual({ avisado: false });
    expect(avisar).not.toHaveBeenCalled();
    expect(registrar).not.toHaveBeenCalled();
  });

  it("sem e-mail ainda: entra na fila e a trilha registra", async () => {
    const avisar = jest.fn().mockResolvedValue(1);
    const { s, registrar } = montar(candidatura("reprovados"), {
      situacoes: jest
        .fn()
        .mockResolvedValue([{ tipo: "confirmacao", situacao: "enviado" }]),
      avisar,
    });
    expect(await s.avisarReprovacao(ID, ctx)).toEqual({ avisado: true });
    expect(avisar).toHaveBeenCalledWith("reprovacao", "e1", "Vaga Sintética", [
      { id: ID, nome: "Pessoa", email: "pessoa@exemplo.test" },
    ]);
    expect(registrar).toHaveBeenCalledWith(
      expect.anything(),
      ctx,
      "recrutamento_reprovacao_avisada",
      "recrutamento_candidatura",
      ID,
      "e1",
    );
  });
});

describe("roteiro", () => {
  it("pergunta arquivada não recebe anotação nem edição (404)", async () => {
    const { s } = montar({
      candidaturaRoteiroPergunta: {
        findFirst: jest
          .fn()
          .mockResolvedValue({ id: ID, arquivadaEm: new Date() }),
      },
    });
    expect(
      await recusa(s.anotarPergunta(ID, { anotacao: "x" }, ctx)),
    ).toBeInstanceOf(NotFoundException);
    expect(
      await recusa(
        s.editarPergunta(
          ID,
          {
            bloco: "fit",
            pergunta: "Por quê?",
            verifica: "",
            bomSinal: [],
            alerta: [],
          },
          ctx,
        ),
      ),
    ).toBeInstanceOf(NotFoundException);
  });
});

/**
 * T231 — R-106 e R-107: exclusão em lote do banco, correção dos dados e
 * anotação no perfil do talento. Prisma e trilha simulados; dados sintéticos.
 */
import { NotFoundException } from "@nestjs/common";
import { RecusaDoRecrutamentoException } from "./recusa-do-recrutamento";
import {
  errosDaCorrecao,
  idsDoLote,
  LOTE_DA_EXCLUSAO,
  TalentosService,
} from "./talentos.service";

const ID1 = "11111111-1111-4111-8111-111111111111";
const ID2 = "22222222-2222-4222-8222-222222222222";
const CPF = "11144477735";

const ctx = {
  actor: { id: "u1", role: "rh", companyId: "e1", email: "rh@exemplo.com" },
  metadata: { ip: null, userAgent: null, requestId: "r1" },
} as never;

function montar(prisma: Record<string, unknown>) {
  const registrar = jest.fn().mockResolvedValue(undefined);
  const tx = prisma;
  const p = {
    ...prisma,
    $transaction: (fn: (t: unknown) => unknown) => fn(tx),
  };
  const s = new TalentosService(
    p as never,
    { registrar } as never,
    {} as never,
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

describe("idsDoLote e errosDaCorrecao", () => {
  it("só ids válidos, sem repetição", () => {
    expect(idsDoLote([ID1, ID1, "x", 3, ID2])).toEqual([ID1, ID2]);
    expect(idsDoLote("x")).toEqual([]);
  });

  it("não deixa apagar CPF ou telefone que já existiam (D-38)", () => {
    expect(
      errosDaCorrecao(
        { cpf: CPF, telefone: "11999990000" },
        { cpf: null, telefone: null },
      ).map((e) => e.campo),
    ).toEqual(["cpf", "telefone"]);
    expect(
      errosDaCorrecao(
        { cpf: null, telefone: null },
        { cpf: null, telefone: null },
      ),
    ).toEqual([]);
  });
});

describe("R-106 — excluir do banco em lote", () => {
  it("exige a confirmação e um lote válido", async () => {
    const { s } = montar({ talento: { updateMany: jest.fn() } });
    const semConfirmar = await recusa(
      s.excluirVarios({ talentoIds: [ID1] }, ctx),
    );
    expect((semConfirmar as RecusaDoRecrutamentoException).codigo).toBe(
      "confirmacao_necessaria",
    );
    const quantidadeErrada = await recusa(
      s.excluirVarios({ talentoIds: [ID1, ID2], confirmacao: "1" }, ctx),
    );
    expect((quantidadeErrada as RecusaDoRecrutamentoException).codigo).toBe(
      "confirmacao_necessaria",
    );
    const vazio = await recusa(
      s.excluirVarios({ talentoIds: [], confirmacao: "0" }, ctx),
    );
    expect((vazio as RecusaDoRecrutamentoException).codigo).toBe(
      "dados_invalidos",
    );
    const muitos = Array.from(
      { length: LOTE_DA_EXCLUSAO + 1 },
      (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
    );
    const grande = await recusa(
      s.excluirVarios(
        { talentoIds: muitos, confirmacao: String(muitos.length) },
        ctx,
      ),
    );
    expect((grande as RecusaDoRecrutamentoException).campos[0]?.motivo).toBe(
      "muitos",
    );
  });

  it("exclui só da empresa ativa e registra um evento por pessoa (só ids)", async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 2 });
    const { s, registrar } = montar({ talento: { updateMany } });
    await expect(
      s.excluirVarios({ talentoIds: [ID1, ID2], confirmacao: "2" }, ctx),
    ).resolves.toEqual({ excluidos: 2 });
    expect(updateMany.mock.calls[0][0].where).toEqual({
      id: { in: [ID1, ID2] },
      empresaId: "e1",
      excluidoEm: null,
    });
    expect(registrar).toHaveBeenCalledTimes(2);
    expect(registrar.mock.calls.map((c) => [c[2], c[3], c[4]])).toEqual([
      ["recrutamento_talento_excluido", "recrutamento_talento", ID1],
      ["recrutamento_talento_excluido", "recrutamento_talento", ID2],
    ]);
  });

  it("alguém de fora da empresa (ou já excluído) desfaz o lote inteiro", async () => {
    const { s, registrar } = montar({
      talento: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    });
    await expect(
      s.excluirVarios({ talentoIds: [ID1, ID2], confirmacao: "2" }, ctx),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(registrar).not.toHaveBeenCalled();
  });
});

describe("R-107 — editar dados e anotar no perfil", () => {
  const atual = {
    id: ID1,
    empresaId: "e1",
    cpf: null,
    telefone: null,
    cidade: "Curitiba",
    uf: "PR",
  };

  it("recusa e-mail que já é de outra pessoa do banco", async () => {
    const { s } = montar({
      $executeRaw: jest.fn(),
      talento: {
        findFirst: jest
          .fn()
          .mockResolvedValueOnce(atual)
          .mockResolvedValueOnce(atual)
          .mockResolvedValueOnce({ cpf: null }),
        update: jest.fn(),
      },
    });
    const e = await recusa(
      s.corrigirDados(ID1, { nome: "Ana", email: "ana@exemplo.com" }, ctx),
    );
    expect((e as RecusaDoRecrutamentoException).campos).toEqual([
      { campo: "email", motivo: "em_uso" },
    ]);
  });

  it("grava os dados, limpa CEP e bairro ao trocar a cidade e registra só o id", async () => {
    const update = jest.fn();
    const { s, registrar } = montar({
      $executeRaw: jest.fn(),
      talento: {
        findFirst: jest
          .fn()
          .mockResolvedValueOnce(atual)
          .mockResolvedValueOnce(atual)
          .mockResolvedValueOnce(null),
        update,
      },
    });
    await expect(
      s.corrigirDados(
        ID1,
        {
          nome: "Ana",
          email: "ana@exemplo.com",
          cidade: "Londrina",
          uf: "PR",
          cpf: CPF,
        },
        ctx,
      ),
    ).resolves.toEqual({ id: ID1 });
    const dados = update.mock.calls[0][0].data;
    expect(dados).toMatchObject({
      nome: "Ana",
      email: "ana@exemplo.com",
      cidade: "Londrina",
      cpf: CPF,
      cep: null,
      bairro: null,
    });
    expect(registrar.mock.calls[0].slice(2)).toEqual([
      "recrutamento_talento_dados_corrigidos",
      "recrutamento_talento",
      ID1,
      "e1",
    ]);
  });

  it("anotação sem vaga; texto vazio é recusado", async () => {
    const create = jest
      .fn()
      .mockResolvedValue({ id: "a1", criadoEm: new Date(0) });
    const { s, registrar } = montar({
      talento: { findFirst: jest.fn().mockResolvedValue({ id: ID1 }) },
      talentoAnotacao: { create },
    });
    const vazio = await recusa(s.anotar(ID1, { texto: "   " }, ctx));
    expect((vazio as RecusaDoRecrutamentoException).codigo).toBe(
      "dados_invalidos",
    );
    await s.anotar(ID1, { texto: "Boa conversa" }, ctx);
    expect(create.mock.calls[0][0].data).toMatchObject({
      talentoId: ID1,
      vagaId: null,
      texto: "Boa conversa",
      autorId: "u1",
    });
    expect(registrar.mock.calls[0][2]).toBe("recrutamento_anotacao_criada");
  });
});

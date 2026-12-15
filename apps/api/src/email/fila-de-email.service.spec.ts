import { FilaDeEmail } from "./fila-de-email.service";
import { montarEmail } from "./modelo-email";

/**
 * T226 — R-12: o pedido "único" (sem duplicar por origem) e o aviso
 * agrupado (janela de 30 min), com um banco em memória mínimo. A lista
 * permitida (D3 da T221) continua valendo nos dois.
 */

interface Linha {
  id: string;
  destinatario: string;
  assunto: string;
  html: string | null;
  texto: string | null;
  situacao: string;
  tentativas: number;
  proximaTentativaEm: Date;
  origem: string | null;
  origemId: string | null;
  criadoEm: Date;
}

function bancoEmMemoria(relogio: { agora: Date }) {
  const linhas: Linha[] = [];
  const casa = (l: Linha, w: Record<string, unknown>) =>
    Object.entries(w).every(([k, v]) => {
      const atual = (l as unknown as Record<string, unknown>)[k];
      if (v && typeof v === "object" && "gt" in v) {
        return (atual as Date).getTime() > (v.gt as Date).getTime();
      }
      return atual === v;
    });
  const emailEnvio = {
    create: jest.fn(async ({ data }: { data: Partial<Linha> }) => {
      const l: Linha = {
        id: `e${linhas.length + 1}`,
        destinatario: data.destinatario!,
        assunto: data.assunto!,
        html: data.html ?? null,
        texto: data.texto ?? null,
        situacao: data.situacao ?? "pendente",
        tentativas: 0,
        proximaTentativaEm: data.proximaTentativaEm ?? relogio.agora,
        origem: data.origem ?? null,
        origemId: data.origemId ?? null,
        criadoEm: relogio.agora,
      };
      linhas.push(l);
      return { id: l.id };
    }),
    findFirst: jest.fn(
      async ({ where }: { where: Record<string, unknown> }) =>
        [...linhas].reverse().find((l) => casa(l, where)) ?? null,
    ),
    updateMany: jest.fn(
      async ({
        where,
        data,
      }: {
        where: Record<string, unknown>;
        data: Partial<Linha>;
      }) => {
        const alvo = linhas.filter((l) => casa(l, where));
        alvo.forEach((l) => Object.assign(l, data));
        return { count: alvo.length };
      },
    ),
  };
  const travas: string[] = [];
  const prisma: Record<string, unknown> & { travas: string[] } = {
    emailEnvio,
    travas,
    $queryRaw: jest.fn(async (_t: TemplateStringsArray, chave: string) => {
      travas.push(chave);
      return [{ ok: 1 }];
    }),
    $transaction: jest.fn(
      async (fn: (tx: unknown) => unknown): Promise<unknown> => fn(prisma),
    ),
  };
  return { linhas, prisma };
}

function montar(
  lista: string[] = ["ok@example.test"],
  producao = false,
  relogio = { agora: new Date(Date.UTC(2026, 11, 3, 12, 0)) },
) {
  const banco = bancoEmMemoria(relogio);
  const configuracao = {
    efetiva: jest.fn(async () => ({
      configurado: true,
      modoTeste: !producao,
      destinosPermitidos: lista,
    })),
  };
  const fila = new FilaDeEmail(
    banco.prisma as never,
    configuracao as never,
    { enviar: jest.fn() } as never,
  );
  return { fila, ...banco, relogio };
}

const CONTEUDO = montarEmail({
  empresa: "Empresa",
  titulo: "Aviso",
  paragrafos: ["Texto."],
});

describe("T226 — fila: pedido único (R-12)", () => {
  const pedido = {
    categoria: "aviso" as const,
    destinatario: "ok@example.test",
    assunto: "Aviso",
    conteudo: CONTEUDO,
    origem: "pdi_lembrete",
    origemId: "conversa-1:2026-12-10",
  };

  it("a mesma origem para o mesmo destinatário entra uma vez só", async () => {
    const { fila, linhas } = montar();
    const a = await fila.enfileirar({ ...pedido, unico: true });
    const b = await fila.enfileirar({ ...pedido, unico: true });
    expect(b).toEqual(a);
    expect(linhas).toHaveLength(1);
  });

  it("sem `unico`, entra de novo (o comportamento da T221)", async () => {
    const { fila, linhas } = montar();
    await fila.enfileirar(pedido);
    await fila.enfileirar(pedido);
    expect(linhas).toHaveLength(2);
  });

  it("outro destinatário ou outra origem não é duplicata", async () => {
    const { fila, linhas } = montar(["@example.test"]);
    await fila.enfileirar({ ...pedido, unico: true });
    await fila.enfileirar({
      ...pedido,
      unico: true,
      destinatario: "outro@example.test",
    });
    await fila.enfileirar({ ...pedido, unico: true, origemId: "conversa-2" });
    expect(linhas).toHaveLength(3);
  });

  it("fora da lista permitida fica bloqueado, sem conteúdo", async () => {
    const { fila, linhas } = montar(["ok@example.test"]);
    const r = await fila.enfileirar({
      ...pedido,
      unico: true,
      destinatario: "fora@example.test",
    });
    expect(r?.situacao).toBe("bloqueado_teste");
    expect(linhas[0]!.html).toBeNull();
    expect(linhas[0]!.texto).toBeNull();
  });
});

describe("T226 — fila: aviso agrupado em 30 min (R-12, D8)", () => {
  const base = {
    categoria: "aviso" as const,
    destinatario: "gestor@example.test",
    origem: "reuniao_1a1_gestor",
    origemId: "gestor-1",
  };
  const minutos = (n: number) => new Date(Date.UTC(2026, 11, 3, 12, n));

  it("o primeiro evento abre a janela; o e-mail sai 30 min depois", async () => {
    const { fila, linhas } = montar(["gestor@example.test"]);
    const r = await fila.enfileirarAgrupado(
      base,
      async () => ({ assunto: "1", conteudo: CONTEUDO }),
      minutos(0),
    );
    expect(r).toMatchObject({ situacao: "pendente", agrupado: false });
    expect(linhas[0]!.proximaTentativaEm.toISOString()).toBe(
      minutos(30).toISOString(),
    );
  });

  it("eventos dentro da janela refazem o mesmo e-mail (com o início dela)", async () => {
    const t = montar(["gestor@example.test"]);
    const inicios: Date[] = [];
    const montagem = async (inicio: Date) => {
      inicios.push(inicio);
      return {
        assunto: `n=${inicios.length}`,
        conteudo: CONTEUDO,
      };
    };
    await t.fila.enfileirarAgrupado(base, montagem, minutos(0));
    const r = await t.fila.enfileirarAgrupado(base, montagem, minutos(29));
    expect(r).toMatchObject({ agrupado: true, id: t.linhas[0]!.id });
    expect(t.linhas).toHaveLength(1);
    expect(t.linhas[0]!.assunto).toBe("n=2");
    // O início da janela é o do primeiro evento (12:00), não o de agora.
    expect(inicios[1]!.toISOString()).toBe(minutos(0).toISOString());
  });

  it("T251: evento que pega a trava depois, mas aconteceu antes, recua o início da janela para ele", async () => {
    const t = montar(["gestor@example.test"]);
    const inicios: Date[] = [];
    const montagem = async (inicio: Date) => {
      inicios.push(inicio);
      return { assunto: `n=${inicios.length}`, conteudo: CONTEUDO };
    };
    const ms = (n: number) => new Date(minutos(0).getTime() + n);
    // B aconteceu em 12:00:00.000, mas A (12:00:00.050) abriu a janela.
    await t.fila.enfileirarAgrupado(base, montagem, ms(50));
    const r = await t.fila.enfileirarAgrupado(base, montagem, ms(0));
    expect(r).toMatchObject({ agrupado: true, id: t.linhas[0]!.id });
    expect(t.linhas).toHaveLength(1);
    // A contagem de B começa nele, e a janela (e o envio) também.
    expect(inicios[1]!.toISOString()).toBe(ms(0).toISOString());
    expect(t.linhas[0]!.proximaTentativaEm.toISOString()).toBe(
      minutos(30).toISOString(),
    );
    // Um terceiro, depois, conta do novo início.
    await t.fila.enfileirarAgrupado(base, montagem, minutos(5));
    expect(inicios[2]!.toISOString()).toBe(ms(0).toISOString());
  });

  it("depois da janela, o evento abre outra", async () => {
    const t = montar(["gestor@example.test"]);
    const m = async () => ({ assunto: "x", conteudo: CONTEUDO });
    await t.fila.enfileirarAgrupado(base, m, minutos(0));
    t.relogio.agora = minutos(31);
    const r = await t.fila.enfileirarAgrupado(base, m, minutos(31));
    expect(r?.agrupado).toBe(false);
    expect(t.linhas).toHaveLength(2);
    expect(t.linhas[1]!.proximaTentativaEm.toISOString()).toBe(
      minutos(61).toISOString(),
    );
  });

  it("e-mail que já começou a sair (tentativa feita) não é refeito", async () => {
    const t = montar(["gestor@example.test"]);
    const m = async () => ({ assunto: "x", conteudo: CONTEUDO });
    await t.fila.enfileirarAgrupado(base, m, minutos(0));
    t.linhas[0]!.tentativas = 1;
    await t.fila.enfileirarAgrupado(base, m, minutos(10));
    expect(t.linhas).toHaveLength(2);
  });

  it("revisão: o achar-ou-criar roda numa transação com trava por origem + id + destinatário", async () => {
    const t = montar(["gestor@example.test"]);
    await t.fila.enfileirarAgrupado(
      base,
      async () => ({ assunto: "x", conteudo: CONTEUDO }),
      minutos(0),
    );
    expect(t.prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(t.prisma.travas).toEqual([
      "email-agrupado:reuniao_1a1_gestor:gestor-1:gestor@example.test",
    ]);
  });

  it("fora da lista permitida: bloqueado, nunca pendente", async () => {
    const t = montar(["outro@example.test"]);
    const r = await t.fila.enfileirarAgrupado(
      base,
      async () => ({ assunto: "x", conteudo: CONTEUDO }),
      minutos(0),
    );
    expect(r?.situacao).toBe("bloqueado_teste");
    expect(t.linhas[0]!.html).toBeNull();
  });
});

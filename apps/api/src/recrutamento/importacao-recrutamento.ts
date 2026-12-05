/**
 * T231 — R-26 e o cadastro manual (D-36..D-39): os dados que o RH preenche
 * para cada currículo importado (ou para a pessoa cadastrada à mão) e a
 * conferência do lote — prontos, já no banco (mesmo CPF ou, sem ele, mesmo
 * e-mail) e com problema (dado inválido ou repetido no lote). Puro.
 */
import {
  conferirPessoa,
  LIMITES,
  textoLimpo,
  type ErroDoCampo,
  type ExperienciaDoCandidato,
} from "./regras-recrutamento";

/** Até 50 arquivos por vez (R-28). */
export const LIMITE_DA_IMPORTACAO = 50;

export interface DadosDaPessoaDoRh {
  nome: string;
  sobrenome: string | null;
  email: string;
  telefone: string | null;
  cpf: string | null;
  cidade: string | null;
  uf: string | null;
  cargoDesejado: string | null;
  experiencia: ExperienciaDoCandidato | null;
}

/** D-38: nome e e-mail obrigatórios; CPF e telefone, se vierem, conferidos. */
export function conferirPessoaDoRh(corpo: unknown): {
  dados: DadosDaPessoaDoRh;
  erros: ErroDoCampo[];
} {
  const c = (
    typeof corpo === "object" && corpo !== null ? corpo : {}
  ) as Record<string, unknown>;
  const erros: ErroDoCampo[] = [];
  const p = conferirPessoa(c, erros, {
    exigirCep: false,
    exigirCpfETelefone: false,
  });
  const cargo = textoLimpo(c.cargoDesejado);
  if ([...cargo].length > LIMITES.cargoDesejado) {
    erros.push({ campo: "cargoDesejado", motivo: "longo" });
  }
  return {
    dados: {
      nome: p.nome,
      sobrenome: p.sobrenome,
      email: p.email,
      telefone: p.telefone === "" ? null : p.telefone,
      cpf: p.cpf === "" ? null : p.cpf,
      cidade: p.cidade,
      uf: p.uf,
      cargoDesejado: cargo === "" ? null : cargo,
      experiencia: p.experiencia,
    },
    erros,
  };
}

export interface TalentoExistente {
  readonly id: string;
  readonly email: string;
  readonly cpf: string | null;
}

export type SituacaoNaImportacao = "pronto" | "ja_no_banco" | "com_problema";

export interface ItemConferido {
  readonly situacao: SituacaoNaImportacao;
  readonly talentoId: string | null;
  readonly erros: readonly ErroDoCampo[];
  readonly dados: DadosDaPessoaDoRh;
}

/** A conferência do lote, na ordem dos itens. */
export function classificarImportacao(
  itens: readonly unknown[],
  existentes: readonly TalentoExistente[],
): ItemConferido[] {
  const porCpf = new Map<string, string>();
  const porEmail = new Map<string, string>();
  for (const t of existentes) {
    if (t.cpf && !porCpf.has(t.cpf)) porCpf.set(t.cpf, t.id);
    const e = t.email.toLowerCase();
    if (!porEmail.has(e)) porEmail.set(e, t.id);
  }
  const cpfsDoLote = new Set<string>();
  const emailsDoLote = new Set<string>();
  return itens.map((bruto) => {
    const { dados, erros } = conferirPessoaDoRh(bruto);
    if (erros.length > 0) {
      return { situacao: "com_problema", talentoId: null, erros, dados };
    }
    const email = dados.email.toLowerCase();
    if (emailsDoLote.has(email)) {
      return {
        situacao: "com_problema",
        talentoId: null,
        erros: [{ campo: "email", motivo: "repetido" }],
        dados,
      };
    }
    if (dados.cpf && cpfsDoLote.has(dados.cpf)) {
      return {
        situacao: "com_problema",
        talentoId: null,
        erros: [{ campo: "cpf", motivo: "repetido" }],
        dados,
      };
    }
    emailsDoLote.add(email);
    if (dados.cpf) cpfsDoLote.add(dados.cpf);
    const talentoId =
      (dados.cpf ? porCpf.get(dados.cpf) : undefined) ?? porEmail.get(email);
    return talentoId
      ? { situacao: "ja_no_banco", talentoId, erros: [], dados }
      : { situacao: "pronto", talentoId: null, erros: [], dados };
  });
}

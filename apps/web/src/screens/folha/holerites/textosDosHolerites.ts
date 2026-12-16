/** T258 (entrega 7) — os textos dos holerites, num lugar só. */
import type {
  AvisoDaLeitura,
  Holerite,
  MotivoSemDono,
  TipoDeHolerite,
} from "../../../api/holeritesClient";
import type { StatusVariant } from "../../../components";
import { formatarCompetenciaPorExtenso } from "../../../format/data";
import type { SituacaoDoArquivo } from "./arquivosDoEnvio";
import {
  type FiltroDaLista,
  type LinhaDaLista,
  nomeParaArquivo,
  valoresComparados,
} from "./regrasDosHolerites";

export const TIPO_DE_HOLERITE: Readonly<
  Record<TipoDeHolerite, { readonly rotulo: string; readonly texto: string }>
> = {
  mensal: { rotulo: "Mensal", texto: "O holerite do salário do mês" },
  adiantamento: {
    rotulo: "Adiantamento",
    texto: "Vale ou quinzena paga antes do fechamento",
  },
  decimo_primeira: {
    rotulo: "13º, 1ª parcela",
    texto: "O adiantamento do 13º salário",
  },
  decimo_segunda: {
    rotulo: "13º, 2ª parcela",
    texto: "A parcela final do 13º salário",
  },
  ferias: { rotulo: "Férias", texto: "O recibo de férias" },
  plr: { rotulo: "PLR", texto: "Participação nos lucros ou resultados" },
};

/** "holerite-ana-da-silva-2026-12.pdf"; nos outros tipos, o nome do tipo. */
export const arquivoDoHolerite = (
  tipo: TipoDeHolerite,
  nome: string,
  competencia: string,
): string =>
  `${tipo === "mensal" ? "holerite" : nomeParaArquivo(TIPO_DE_HOLERITE[tipo].rotulo)}-${nomeParaArquivo(nome)}-${competencia}.pdf`;

export const FILTRO_DA_LISTA: Readonly<Record<FiltroDaLista, string>> = {
  todos: "Todos",
  atencao: "Precisam de atenção",
  nao_conferidos: "Não conferidos",
  conferidos: "Conferidos",
  no_portal: "No Portal",
  nao_abriram: "Ainda não abriram",
};

export const SITUACAO_DO_ARQUIVO: Readonly<Record<SituacaoDoArquivo, string>> =
  {
    verificando: "Verificando…",
    pronto: "Pronto",
    repetido: "Repetido",
    senha: "Protegido por senha. Digite a senha para abrir.",
    senha_incorreta: "A senha não confere. Tente de novo.",
    nao_pdf: "Não é PDF. Envie o PDF da contabilidade ou um .zip com os PDFs.",
    office:
      "Arquivo do Word, Excel ou PowerPoint. Peça o PDF para a contabilidade.",
    grande: "Passou do limite (50 MB por PDF, 300 MB por .zip).",
    ilegivel: "O PDF não abriu. Ele pode estar incompleto: baixe de novo.",
    zip_quebrado: "O .zip não abriu. Ele pode estar incompleto: baixe de novo.",
    zip_vazio: "Não há arquivos dentro do .zip.",
    zip_com_senha: "O .zip tem senha. Abra no computador e envie os PDFs.",
    sem_leitor:
      "O leitor de PDF não carregou. Confira a conexão e tente de novo.",
  };

export const MOTIVO_SEM_DONO: Readonly<
  Record<MotivoSemDono, { readonly rotulo: string; readonly texto: string }>
> = {
  listagem: {
    rotulo: "Resumo da folha",
    texto: "A página lista várias pessoas. Não é o holerite de ninguém.",
  },
  sem_texto: {
    rotulo: "Página escaneada",
    texto: "É uma imagem: o Evolli não lê o texto. Veja e ligue à pessoa.",
  },
  cpf_repetido_no_cadastro: {
    rotulo: "CPF em dois cadastros",
    texto: "Mais de uma pessoa tem esse CPF no Evolli. Escolha qual é.",
  },
  cpf_fora_da_empresa: {
    rotulo: "CPF fora do cadastro",
    texto: "Ninguém desta empresa tem o CPF que está na página.",
  },
  matricula_em_conflito: {
    rotulo: "Matrícula em conflito",
    texto: "A matrícula é de uma pessoa e o nome é de outra.",
  },
  sem_cpf: {
    rotulo: "Sem CPF nem matrícula",
    texto: "Não encontramos na página nada que identifique a pessoa.",
  },
  varias_pessoas_na_pagina: {
    rotulo: "Várias pessoas na página",
    texto:
      "Não foi possível separar com segurança. Peça um PDF com uma pessoa por página.",
  },
};

export const AVISO_DA_LEITURA: Readonly<
  Record<AvisoDaLeitura, { readonly rotulo: string; readonly texto: string }>
> = {
  outra_competencia: {
    rotulo: "Outro mês no PDF",
    texto: "O mês escrito no PDF não é o desta folha.",
  },
  outro_cnpj: {
    rotulo: "Outro CNPJ no PDF",
    texto: "O CNPJ do PDF não é o desta empresa.",
  },
  outra_filial: {
    rotulo: "CNPJ de outra filial",
    texto: "O CNPJ do PDF é de outra filial desta empresa.",
  },
  outro_tipo: {
    rotulo: "Outro tipo no PDF",
    texto: "O título do PDF é de outro tipo de holerite.",
  },
  continuacao_provavel: {
    rotulo: "Confira as páginas",
    texto:
      "Uma das páginas não tem CPF e foi tratada como continuação da anterior.",
  },
  recorte_da_pagina: {
    rotulo: "Recortado da página",
    texto:
      "A página tinha mais de uma pessoa. Veja se o recorte pegou tudo e só desta pessoa.",
  },
  identificado_pelo_nome: {
    rotulo: "Identificado pelo nome",
    texto: "A página não tem CPF nem matrícula. Confirme se é a pessoa certa.",
  },
  identificado_pela_matricula: {
    rotulo: "Confira a matrícula",
    texto: "A matrícula bate, mas o nome completo não está na página.",
  },
  pessoa_em_dois_grupos: {
    rotulo: "Veio em partes",
    texto:
      "A pessoa apareceu em mais de um lugar do envio. As páginas foram juntadas num PDF só.",
  },
  pagina_juntada: {
    rotulo: "Página juntada pelo RH",
    texto: "Uma página sem dono foi juntada a este holerite.",
  },
  totais_ilegiveis: {
    rotulo: "Líquido não lido",
    texto: "Não encontramos o líquido no PDF. Compare com a folha.",
  },
};

export const LIGADO_POR: Readonly<
  Record<"cpf" | "matricula" | "nome" | "rh", string>
> = { cpf: "CPF", matricula: "Matrícula", nome: "Nome", rh: "RH" };

export const ACESSO_AO_PORTAL = {
  no_portal: "Acessa o Portal",
  convidado: "Convite enviado",
  expirado: "Convite vencido",
  nao_convidado: "Sem convite",
  sem_email: "Sem e-mail no cadastro",
  outra_conta: "Usa outra conta do Evolli",
  indisponivel: "Sem acesso",
} as const;

export interface Selo {
  readonly tom: StatusVariant;
  readonly rotulo: string;
}

/** O selo da situação de uma pessoa na lista. */
export function seloDaLinha(l: LinhaDaLista): Selo {
  const h = l.atual;
  if (!h) {
    if (l.pelaFichaEm) return { tom: "success", rotulo: "Enviado pela ficha" };
    return l.pessoa.recebe
      ? { tom: "neutral", rotulo: "Sem holerite" }
      : { tom: "neutral", rotulo: "Não recebe holerite" };
  }
  if (h.situacao === "no_portal")
    return {
      tom: "success",
      rotulo:
        (h.versao ?? 1) > 1 ? `No Portal · versão ${h.versao}` : "No Portal",
    };
  if (h.situacao === "retirado")
    return { tom: "warning", rotulo: "Retirado do Portal" };
  if (h.situacao === "conferido")
    return {
      tom: "info",
      rotulo: l.noPortal ? "Nova versão conferida" : "Conferido",
    };
  return seloDaConferencia(l, h, l.noPortal !== null);
}

function seloDaConferencia(
  l: LinhaDaLista,
  h: Holerite,
  jaNoPortal: boolean,
): Selo {
  if (h.diferenca) {
    const difere = valoresComparados(h, l.pessoa).filter((v) => v.difere);
    return {
      tom: "danger",
      rotulo: difere.some((v) => v.id === "liquido")
        ? "Líquido diferente da folha"
        : difere.length === 1
          ? `${difere[0]!.rotulo} diferentes da folha`
          : "Valores diferentes da folha",
    };
  }
  for (const a of [
    "outra_competencia",
    "outro_cnpj",
    "outro_tipo",
    "outra_filial",
    "recorte_da_pagina",
    "continuacao_provavel",
    "pessoa_em_dois_grupos",
    "identificado_pelo_nome",
    "identificado_pela_matricula",
    "totais_ilegiveis",
  ] as const)
    if (h.leitura.avisos.includes(a))
      return {
        tom:
          a === "outra_competencia" || a === "outro_cnpj"
            ? "danger"
            : "warning",
        rotulo: AVISO_DA_LEITURA[a].rotulo,
      };
  if (jaNoPortal) return { tom: "info", rotulo: "Nova versão em conferência" };
  if (h.leitura.avisos.includes("pagina_juntada"))
    return { tom: "info", rotulo: AVISO_DA_LEITURA.pagina_juntada.rotulo };
  if (h.leitura.via === "rh") return { tom: "info", rotulo: "Ligado pelo RH" };
  if (h.origem === "individual")
    return { tom: "info", rotulo: "Enviado à parte" };
  return {
    tom: "info",
    rotulo:
      h.leitura.via === "matricula"
        ? "Identificado pela matrícula"
        : "Identificado pelo CPF",
  };
}

export const SITUACAO_DA_VERSAO: Readonly<
  Record<Holerite["situacao"], string>
> = {
  em_conferencia: "Em conferência",
  conferido: "Conferido",
  no_portal: "No Portal",
  retirado: "Retirado do Portal",
  substituido: "Substituído",
  descartado: "Removido",
};

/** "de dezembro de 2026", para os títulos. */
export const doMes = (competencia: string) =>
  `de ${formatarCompetenciaPorExtenso(competencia)}`;

/** "Páginas 1 e 2 de folha.pdf" */
export function paginasNoTexto(h: Holerite): string {
  const p = h.paginas;
  const lista =
    p.length === 1
      ? `Página ${p[0]}`
      : p.length <= 4
        ? `Páginas ${p.slice(0, -1).join(", ")} e ${p.at(-1)}`
        : `${p.length} páginas`;
  return `${lista} de ${h.arquivoOrigem}`;
}

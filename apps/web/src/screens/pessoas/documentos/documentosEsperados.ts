import type {
  CategoriaDocumentoColaborador,
  DocumentoColaboradorApi,
  DocumentoEsperadoApi,
  ExigenciaDocumento,
  GrupoDocumento,
  LadoDocumento,
  SituacaoRevisaoDocumento,
  TipoVinculo,
} from "../../../api/colaboradoresClient";

/**
 * T217 — a lista de documentos esperados pelo vínculo (vinda da API) no
 * checklist da edição e da etapa 4: grupos, pendência, documentos fora da
 * lista, revisão e a sugestão do tipo pelo nome do arquivo.
 */

export const GRUPOS: readonly {
  readonly grupo: GrupoDocumento;
  readonly titulo: string;
  readonly texto: string;
}[] = [
  {
    grupo: "lei",
    titulo: "Exigidos por lei",
    texto: "A legislação pede estes documentos para este tipo de vínculo.",
  },
  {
    grupo: "empresa",
    titulo: "Pedidos pela empresa",
    texto: "Documentos que a empresa costuma pedir.",
  },
  {
    grupo: "se_tiver",
    titulo: "Se a pessoa tiver",
    texto: "Só quando valer para a pessoa (filhos, casamento, transporte).",
  },
];

/**
 * T217 (R2-05) — no PJ, o 1º grupo reúne o que formaliza o contrato com a
 * empresa prestadora (a lei trabalhista não se aplica a ele).
 */
const GRUPO_DO_CONTRATO_PJ = {
  titulo: "Necessários para o contrato",
  texto: "O que formaliza a contratação da empresa prestadora de serviços.",
} as const;

/** Os grupos com os títulos do vínculo (no PJ, o 1º muda de nome). */
export function gruposDoVinculo(
  tipoVinculo?: TipoVinculo | null,
): typeof GRUPOS {
  return tipoVinculo === "pj"
    ? GRUPOS.map((g) =>
        g.grupo === "lei" ? { ...g, ...GRUPO_DO_CONTRATO_PJ } : g,
      )
    : GRUPOS;
}

export const ROTULO_DA_EXIGENCIA: Readonly<Record<ExigenciaDocumento, string>> =
  {
    obrigatorio: "Obrigatório",
    opcional: "Opcional",
    se_aplicar: "Se aplicar",
  };

export const ROTULO_DA_REVISAO: Readonly<
  Record<SituacaoRevisaoDocumento, string>
> = {
  aguardando_revisao: "Aguardando revisão",
  aprovado: "Revisado",
  reprovado: "Reprovado na revisão",
  correcao_pedida: "Correção pedida",
};

/** A chave do documento na lista: categoria, ou `personalizado:<id>`. */
export function chaveDoDocumento(documento: DocumentoColaboradorApi): string {
  return documento.categoria === "personalizado"
    ? `personalizado:${documento.tipoPersonalizadoId ?? ""}`
    : documento.categoria;
}

/** Resposta sem revisão (anterior à T217) conta como aprovada. */
export function situacaoDaRevisao(
  documento: DocumentoColaboradorApi,
): SituacaoRevisaoDocumento {
  return documento.revisao?.situacao ?? "aprovado";
}

/** O arquivo vale para o item: não reprovado e revisão aprovada. */
function atende(documento: DocumentoColaboradorApi): boolean {
  return (
    documento.estado !== "reprovado" &&
    situacaoDaRevisao(documento) === "aprovado"
  );
}

/**
 * T217 (R2-03) — um lado enviado dispensa o outro (basta um lado), desde que
 * não tenha sido reprovado (antivírus ou revisão) nem tenha correção pedida.
 */
export function ladoValeParaOItem(documento: DocumentoColaboradorApi): boolean {
  const revisao = situacaoDaRevisao(documento);
  return (
    documento.estado !== "reprovado" &&
    revisao !== "reprovado" &&
    revisao !== "correcao_pedida"
  );
}

export function obrigatoriosAtendidos(
  itens: readonly DocumentoEsperadoApi[],
  documentos: readonly DocumentoColaboradorApi[],
): { readonly atendidos: number; readonly total: number } {
  const comArquivo = new Set(
    documentos.filter(atende).map((d) => chaveDoDocumento(d)),
  );
  const obrigatorios = itens.filter((i) => i.exigencia === "obrigatorio");
  return {
    atendidos: obrigatorios.filter((i) => comArquivo.has(i.chave)).length,
    total: obrigatorios.length,
  };
}

/** Quantos obrigatórios ainda faltam (o ponto no menu da edição). */
export function pendenciasDaLista(
  itens: readonly DocumentoEsperadoApi[],
  documentos: readonly DocumentoColaboradorApi[],
): number {
  const { atendidos, total } = obrigatoriosAtendidos(itens, documentos);
  return total - atendidos;
}

export function itensPorGrupo(
  itens: readonly DocumentoEsperadoApi[],
  tipoVinculo?: TipoVinculo | null,
): {
  readonly grupo: GrupoDocumento;
  readonly titulo: string;
  readonly texto: string;
  readonly itens: readonly DocumentoEsperadoApi[];
}[] {
  return gruposDoVinculo(tipoVinculo)
    .map((g) => ({
      ...g,
      itens: itens.filter((i) => i.grupo === g.grupo),
    }))
    .filter((g) => g.itens.length > 0);
}

/** Outros, e o que o vínculo não pede (ou tipo arquivado): "Outros". */
export function documentosForaDaLista(
  itens: readonly DocumentoEsperadoApi[],
  documentos: readonly DocumentoColaboradorApi[],
): DocumentoColaboradorApi[] {
  const chaves = new Set(itens.map((i) => i.chave));
  return documentos.filter((d) => !chaves.has(chaveDoDocumento(d)));
}

// ------------------------------------------------------------ sugestão

/** Minúsculas, sem acento e só letras e números separados por espaço. */
function normalizar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Pistas no nome do arquivo, por categoria (sem acento, minúsculas). */
const PISTAS: Partial<
  Record<CategoriaDocumentoColaborador, readonly string[]>
> = {
  rg: ["rg", "identidade", "cnh", "documento com foto"],
  cpf: ["cpf"],
  carteira_trabalho: ["ctps", "carteira de trabalho", "carteira trabalho"],
  comprovante_endereco: [
    "comprovante de endereco",
    "comprovante endereco",
    "comprovante de residencia",
    "comprovante residencia",
    "conta de luz",
    "conta de agua",
    "endereco",
    "residencia",
  ],
  comprovante_endereco_empresa: ["endereco da empresa", "endereco empresa"],
  exame_admissional: ["aso", "admissional"],
  exame_medico: ["exame medico", "atestado de saude"],
  reservista: ["reservista"],
  comprovante_escolaridade: ["escolaridade", "diploma"],
  titulo_eleitor: ["titulo de eleitor", "titulo eleitor", "eleitor"],
  // T247 (AJ-14) — mais longa que "eleitor": ganha do título.
  quitacao_eleitoral: [
    "quitacao eleitoral",
    "certidao de quitacao",
    "quitacao",
  ],
  foto_3x4: ["foto", "3x4"],
  // T247 (AJ-14) — "certidão de nascimento" sozinha é a da própria pessoa
  // (certidão civil, obrigatória); a dos filhos precisa citar o filho.
  certidao_nascimento_filhos: [
    "nascimento dos filhos",
    "nascimento do filho",
    "nascimento da filha",
    "nascimento filhos",
    "nascimento filho",
    "nascimento filha",
  ].flatMap((p) => [p, `certidao ${p}`, `certidao de ${p}`]),
  vacinacao_filhos: ["vacinacao", "vacina"],
  declaracao_vale_transporte: ["vale transporte", "vt"],
  certidao_casamento: [
    "certidao de nascimento",
    "certidao nascimento",
    "casamento",
    "uniao estavel",
  ],
  contrato_prestacao_servicos: [
    "prestacao de servicos",
    "prestacao servicos",
    "contrato",
  ],
  cartao_cnpj: ["cartao cnpj", "cnpj"],
  contrato_social: ["contrato social", "ccmei", "mei"],
  documento_responsavel: ["responsavel"],
  certidoes_negativas: ["certidao negativa", "negativa", "cnd"],
  inscricao_municipal: ["inscricao municipal", "ccm"],
  termo_compromisso_estagio: ["termo de compromisso", "tce", "termo"],
  comprovante_matricula: ["matricula"],
  historico_escolar: ["historico"],
  certidoes: ["certidao", "certidoes"],
};

/** Palavras que sozinhas não identificam um tipo próprio. */
const PALAVRAS_VAZIAS = new Set(["de", "da", "do", "das", "dos", "e", "ou"]);

/**
 * O item da lista sugerido pelo nome do arquivo (editável antes de
 * confirmar), ou `null` sem pista. Ganha a pista mais longa; só sugere o que
 * está na lista do vínculo. R4-05 — no tipo da empresa, basta a 1ª palavra
 * significativa do nome do tipo ou a maioria das palavras (sem acento, em
 * qualquer ordem); o peso é o tamanho das palavras encontradas.
 */
export function sugerirItemPeloNome(
  nomeDoArquivo: string,
  itens: readonly DocumentoEsperadoApi[],
): DocumentoEsperadoApi | null {
  const semExtensao = nomeDoArquivo.replace(/\.[^.]+$/, "");
  const texto = ` ${normalizar(semExtensao)} `;
  const palavras = new Set(texto.trim().split(" "));
  let melhor: { item: DocumentoEsperadoApi; peso: number } | null = null;
  for (const item of itens) {
    let peso = 0;
    if (item.categoria === "personalizado") {
      const chaves = normalizar(item.rotulo)
        .split(" ")
        .filter((p) => p !== "" && !PALAVRAS_VAZIAS.has(p));
      const achadas = chaves.filter((p) => palavras.has(p));
      const primeira = chaves.length > 0 && palavras.has(chaves[0]!);
      if (primeira || achadas.length * 2 > chaves.length) {
        peso = achadas.join(" ").length;
      }
    } else {
      for (const pista of PISTAS[item.categoria] ?? []) {
        if (texto.includes(` ${pista} `)) peso = Math.max(peso, pista.length);
      }
    }
    if (peso > 0 && (!melhor || peso > melhor.peso)) {
      melhor = { item, peso };
    }
  }
  return melhor?.item ?? null;
}

/**
 * R4-05 — o lado sugerido pelo nome do arquivo, no tipo com frente e verso:
 * "verso" com a palavra "verso"; senão, "frente".
 */
export function sugerirLadoPeloNome(nomeDoArquivo: string): LadoDocumento {
  const semExtensao = nomeDoArquivo.replace(/\.[^.]+$/, "");
  return normalizar(semExtensao).split(" ").includes("verso")
    ? "verso"
    : "frente";
}

/** O rodapé do envio de vários: contagens e se dá para confirmar. */
export function resumoDoLote(
  arquivos: readonly {
    readonly chave: string | null;
    readonly erro: string | null;
  }[],
): {
  readonly arquivos: number;
  readonly semTipo: number;
  readonly comProblema: number;
  readonly pronto: boolean;
} {
  const semTipo = arquivos.filter((a) => a.chave === null).length;
  const comProblema = arquivos.filter((a) => a.erro !== null).length;
  return {
    arquivos: arquivos.length,
    semTipo,
    comProblema,
    pronto: arquivos.length > 0 && semTipo === 0 && comProblema === 0,
  };
}

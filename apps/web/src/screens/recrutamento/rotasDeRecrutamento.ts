/**
 * T229 — as rotas do Recrutamento (`#/recrutamento…`). Cada tela tem
 * endereço próprio: recarregar, voltar e avançar do navegador e copiar o
 * link funcionam. O shell trata tudo o que começa com `#/recrutamento` como
 * o módulo e entrega a rota a ele (D-24).
 *
 *   #/recrutamento[?aba=abertas|rascunhos|encerradas]      lista de vagas
 *   #/recrutamento/nova-vaga                               Nova vaga (5 etapas)
 *   #/recrutamento/vaga-publicada?vaga=<id>                divulgação
 *   #/recrutamento/vaga/<id>[?aba=candidatos|sobre|indicadores][&vista=quadro|lista]
 *       [&ordem=antigos|nome][&etapa=<etapa>][&meta=1]
 *   #/recrutamento/vaga/<id>/indicadores                   atalho da aba Indicadores
 *   #/recrutamento/vaga/<id>/editar?secao=1..5             editar por seção
 *   #/recrutamento/vaga/<id>/candidato/<candidaturaId>     ficha do candidato
 *   #/recrutamento/vaga/<id>/candidato/<candidaturaId>/contratar
 *   #/recrutamento/banco-de-talentos                       banco de talentos
 *   #/recrutamento/banco-de-talentos/<id>                  perfil do talento
 *   #/recrutamento/carreiras                               página de carreiras (T231)
 *   #/recrutamento/banco-de-talentos/importar[?vaga=<id>]  importar currículos (T231)
 */

/** Id do título de toda tela do módulo (o shell foca por ele). */
export const RECRUTAMENTO_TITULO_ID = "recrutamento-titulo";

export type AbaDaLista = "abertas" | "rascunhos" | "encerradas";
export type AbaDaVaga = "candidatos" | "sobre" | "indicadores";
export type VistaDoFunil = "quadro" | "lista";
/** R-103 — a ordem dos candidatos no funil (sem nota: o padrão é recentes). */
export type OrdemDoFunil = "recentes" | "antigos" | "nome";
/** R-115 — a etapa filtrada no funil ("Só Triagem"). */
export type EtapaDoFiltro =
  "inscritos" | "triagem" | "entrevista" | "aprovados" | "reprovados";
/**
 * T232 — a seção aberta na ficha do candidato (`?aba=`). Sem ela, a ficha
 * abre na reprovação (quem está em Reprovados) ou no roteiro.
 */
export type AbaDaFicha =
  | "reprovacao"
  | "roteiro"
  | "curriculo"
  | "pesquisas"
  | "anotacoes"
  | "documentos"
  | "dados";
export const ABAS_DA_FICHA: readonly AbaDaFicha[] = [
  "reprovacao",
  "roteiro",
  "curriculo",
  "pesquisas",
  "anotacoes",
  "documentos",
  "dados",
];

export type RotaDeRecrutamento =
  | { readonly tela: "lista"; readonly aba: AbaDaLista }
  | { readonly tela: "novaVaga" }
  | { readonly tela: "publicada"; readonly vagaId: string }
  | {
      readonly tela: "vaga";
      readonly vagaId: string;
      readonly aba: AbaDaVaga;
      readonly vista: VistaDoFunil;
      /** Fora do padrão ("recentes"), vai na URL. */
      readonly ordem?: OrdemDoFunil;
      readonly etapa?: EtapaDoFiltro;
      /** R-126 — abre a meta para fechar (aba Sobre). */
      readonly meta?: true;
    }
  | { readonly tela: "editar"; readonly vagaId: string; readonly secao: number }
  | {
      readonly tela: "candidato";
      readonly vagaId: string;
      readonly candidaturaId: string;
      /** T232 — fora do padrão, vai na URL. */
      readonly aba?: AbaDaFicha;
    }
  | {
      readonly tela: "contratar";
      readonly vagaId: string;
      readonly candidaturaId: string;
    }
  | { readonly tela: "banco" }
  | {
      readonly tela: "talento";
      readonly talentoId: string;
      /** T232 — R-25: a aba do perfil (fora do padrão "resumo", vai na URL). */
      readonly aba?: AbaDoTalento;
    }
  | { readonly tela: "carreiras" }
  | { readonly tela: "importar"; readonly vagaId: string | null };

export const ROTA_DA_LISTA_DE_VAGAS: RotaDeRecrutamento = {
  tela: "lista",
  aba: "abertas",
};
export const ROTA_DO_BANCO: RotaDeRecrutamento = { tela: "banco" };

/** T232 — R-25: as abas do perfil do talento. */
export type AbaDoTalento =
  "resumo" | "curriculo" | "vagas" | "anotacoes" | "dados";
export const ABAS_DO_TALENTO: readonly AbaDoTalento[] = [
  "resumo",
  "curriculo",
  "vagas",
  "anotacoes",
  "dados",
];

const PREFIXO = "#/recrutamento";
const PREFIXO_COM_CAMINHO = PREFIXO + "/";
const PREFIXO_COM_BUSCA = PREFIXO + "?";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ABAS: readonly AbaDaLista[] = ["abertas", "rascunhos", "encerradas"];
const ORDENS_DO_FUNIL: readonly OrdemDoFunil[] = [
  "recentes",
  "antigos",
  "nome",
];
const ETAPAS_DO_FILTRO: readonly EtapaDoFiltro[] = [
  "inscritos",
  "triagem",
  "entrevista",
  "aprovados",
  "reprovados",
];

/** A rota do fragmento, ou `null` se ele não é do módulo (ou é inválido). */
export function rotaDeRecrutamentoDoFragmento(
  fragmento: string,
): RotaDeRecrutamento | null {
  if (
    fragmento !== PREFIXO &&
    !fragmento.startsWith(PREFIXO_COM_CAMINHO) &&
    !fragmento.startsWith(PREFIXO_COM_BUSCA)
  )
    return null;
  const [caminho = "", busca = ""] = fragmento.slice(PREFIXO.length).split("?");
  const p = caminho.split("/").filter(Boolean);
  const q = new URLSearchParams(busca);
  if (p.length === 0) {
    const aba = q.get("aba") as AbaDaLista | null;
    return { tela: "lista", aba: aba && ABAS.includes(aba) ? aba : "abertas" };
  }
  if (p.length === 1 && p[0] === "nova-vaga") return { tela: "novaVaga" };
  if (p.length === 1 && p[0] === "carreiras") return { tela: "carreiras" };
  if (p.length === 1 && p[0] === "vaga-publicada") {
    const vagaId = q.get("vaga") ?? "";
    return UUID.test(vagaId) ? { tela: "publicada", vagaId } : null;
  }
  if (p[0] === "banco-de-talentos") {
    if (p.length === 1) return ROTA_DO_BANCO;
    if (p.length === 2 && p[1] === "importar") {
      const vaga = q.get("vaga") ?? "";
      return { tela: "importar", vagaId: UUID.test(vaga) ? vaga : null };
    }
    if (p.length === 2 && UUID.test(p[1]!)) {
      const aba = q.get("aba") as AbaDoTalento | null;
      return aba && aba !== "resumo" && ABAS_DO_TALENTO.includes(aba)
        ? { tela: "talento", talentoId: p[1]!, aba }
        : { tela: "talento", talentoId: p[1]! };
    }
    return null;
  }
  if (p[0] === "vaga" && p[1] && UUID.test(p[1])) {
    const vagaId = p[1];
    if (p.length === 2) {
      const ordem = q.get("ordem") as OrdemDoFunil | null;
      const etapa = q.get("etapa") as EtapaDoFiltro | null;
      return {
        tela: "vaga",
        vagaId,
        aba:
          q.get("aba") === "sobre"
            ? "sobre"
            : q.get("aba") === "indicadores"
              ? "indicadores"
              : "candidatos",
        vista: q.get("vista") === "lista" ? "lista" : "quadro",
        ...(ordem && ordem !== "recentes" && ORDENS_DO_FUNIL.includes(ordem)
          ? { ordem }
          : {}),
        ...(etapa && ETAPAS_DO_FILTRO.includes(etapa) ? { etapa } : {}),
        ...(q.get("meta") === "1" ? { meta: true as const } : {}),
      };
    }
    // R-126 — o atalho da aba Indicadores (o shell grava o endereço canônico).
    if (p.length === 3 && p[2] === "indicadores") {
      return { tela: "vaga", vagaId, aba: "indicadores", vista: "quadro" };
    }
    if (p.length === 3 && p[2] === "editar") {
      const n = Number(q.get("secao") ?? "1");
      return {
        tela: "editar",
        vagaId,
        secao: Number.isInteger(n) && n >= 1 && n <= 5 ? n : 1,
      };
    }
    if (p[2] === "candidato" && p[3] && UUID.test(p[3])) {
      if (p.length === 4) {
        const aba = q.get("aba") as AbaDaFicha | null;
        return {
          tela: "candidato",
          vagaId,
          candidaturaId: p[3],
          ...(aba && ABAS_DA_FICHA.includes(aba) ? { aba } : {}),
        };
      }
      if (p.length === 5 && p[4] === "contratar") {
        return { tela: "contratar", vagaId, candidaturaId: p[3] };
      }
    }
  }
  return null;
}

/** O fragmento canônico da rota. */
export function fragmentoDaRotaDeRecrutamento(r: RotaDeRecrutamento): string {
  switch (r.tela) {
    case "lista":
      return r.aba === "abertas" ? PREFIXO : `${PREFIXO}?aba=${r.aba}`;
    case "novaVaga":
      return `${PREFIXO}/nova-vaga`;
    case "publicada":
      return `${PREFIXO}/vaga-publicada?vaga=${r.vagaId}`;
    case "vaga": {
      const q = new URLSearchParams();
      if (r.aba !== "candidatos") q.set("aba", r.aba);
      if (r.vista !== "quadro") q.set("vista", r.vista);
      if (r.ordem && r.ordem !== "recentes") q.set("ordem", r.ordem);
      if (r.etapa) q.set("etapa", r.etapa);
      if (r.meta) q.set("meta", "1");
      const s = q.toString();
      return `${PREFIXO}/vaga/${r.vagaId}${s ? `?${s}` : ""}`;
    }
    case "editar":
      return `${PREFIXO}/vaga/${r.vagaId}/editar?secao=${r.secao}`;
    case "candidato":
      return `${PREFIXO}/vaga/${r.vagaId}/candidato/${r.candidaturaId}${r.aba ? `?aba=${r.aba}` : ""}`;
    case "contratar":
      return `${PREFIXO}/vaga/${r.vagaId}/candidato/${r.candidaturaId}/contratar`;
    case "banco":
      return `${PREFIXO}/banco-de-talentos`;
    case "talento":
      return `${PREFIXO}/banco-de-talentos/${r.talentoId}${r.aba && r.aba !== "resumo" ? `?aba=${r.aba}` : ""}`;
    case "carreiras":
      return `${PREFIXO}/carreiras`;
    case "importar":
      return `${PREFIXO}/banco-de-talentos/importar${r.vagaId ? `?vaga=${r.vagaId}` : ""}`;
  }
}

/** O destino do menu dono da rota (Vagas ou Banco de talentos). */
/** T232 — os itens do menu do módulo (Vagas, Página de carreiras, Banco). */
export type DestinoDoRecrutamento =
  "recrutamento" | "pagina-de-carreiras" | "banco-de-talentos";

export const ROTA_DAS_CARREIRAS: RotaDeRecrutamento = { tela: "carreiras" };

export function destinoDaRotaDeRecrutamento(
  r: RotaDeRecrutamento,
): DestinoDoRecrutamento {
  if (r.tela === "carreiras") return "pagina-de-carreiras";
  return r.tela === "banco" || r.tela === "talento" || r.tela === "importar"
    ? "banco-de-talentos"
    : "recrutamento";
}

export function ehDestinoDoRecrutamento(
  id: string,
): id is DestinoDoRecrutamento {
  return (
    id === "recrutamento" ||
    id === "pagina-de-carreiras" ||
    id === "banco-de-talentos"
  );
}

/** A tela que cada item do menu abre. */
export function rotaDoDestinoDoRecrutamento(
  id: DestinoDoRecrutamento,
): RotaDeRecrutamento {
  return id === "banco-de-talentos"
    ? ROTA_DO_BANCO
    : id === "pagina-de-carreiras"
      ? ROTA_DAS_CARREIRAS
      : ROTA_DA_LISTA_DE_VAGAS;
}

// ------------------------------------------------------------- públicas

export type RotaPublicaDeRecrutamento =
  | { readonly tela: "carreiras"; readonly codigo: string }
  | { readonly tela: "cadastro"; readonly codigo: string }
  | {
      readonly tela: "vaga";
      readonly codigoVaga: string;
      readonly candidatura: boolean;
    }
  /** T231 — o atalho pelo endereço escolhido (D-30). */
  | { readonly tela: "endereco"; readonly slug: string }
  /** T231 — a pesquisa enviada ao candidato (D-45). */
  | { readonly tela: "pesquisa"; readonly token: string }
  /** T232 — a página de exemplo, com empresa e vagas fictícias. */
  | { readonly tela: "exemplo" };

/** T232 — "Ver um exemplo" na criação da página de carreiras. */
export const ENDERECO_DO_EXEMPLO = "#/carreiras-exemplo";

/**
 * Páginas públicas (sem login):
 *   #/carreiras/<código>/<empresa>
 *   #/carreiras/<código>/<empresa>/banco-de-talentos
 *   #/vaga/<empresa>/<códigoDaVaga>/<título>[?candidatura=1]
 *   #/carreiras/<endereço>              atalho (o endereço tem uma letra)
 *   #/pesquisa-candidato/<código>       pesquisa enviada ao candidato
 *   #/carreiras-exemplo                 página de exemplo (dados fictícios)
 * O código decide; os textos do endereço são só legibilidade.
 */
export function rotaPublicaDeRecrutamento(
  hash: string,
): RotaPublicaDeRecrutamento | null {
  const [caminho = "", busca = ""] = hash.split("?");
  const p = caminho.replace(/^#\/?/, "").split("/").filter(Boolean);
  if (p[0] === "carreiras-exemplo")
    return p.length === 1 ? { tela: "exemplo" } : null;
  if (p[0] === "carreiras" && p[1] && /^\d{3,8}$/.test(p[1])) {
    if (p.length <= 3) return { tela: "carreiras", codigo: p[1] };
    if (p.length === 4 && p[3] === "banco-de-talentos") {
      return { tela: "cadastro", codigo: p[1] };
    }
    return null;
  }
  if (
    p[0] === "carreiras" &&
    p.length === 2 &&
    /^[a-z0-9-]{3,60}$/.test(p[1]!) &&
    /[a-z]/.test(p[1]!)
  ) {
    return { tela: "endereco", slug: p[1]! };
  }
  if (
    p[0] === "pesquisa-candidato" &&
    p.length === 2 &&
    /^[A-Za-z0-9_-]{20,64}$/.test(p[1]!)
  ) {
    return { tela: "pesquisa", token: p[1]! };
  }
  if (
    p[0] === "vaga" &&
    p.length >= 3 &&
    p.length <= 4 &&
    /^[a-z0-9]{6}$/.test(p[2]!)
  ) {
    return {
      tela: "vaga",
      codigoVaga: p[2]!,
      candidatura: new URLSearchParams(busca).get("candidatura") === "1",
    };
  }
  return null;
}

/** T231 — o atalho curto da página (o endereço escolhido). */
export function atalhoDaCarreira(slug: string): string {
  return `#/carreiras/${slug}`;
}

export function enderecoDaCarreira(codigo: string, slug: string): string {
  return `#/carreiras/${codigo}/${slug}`;
}

export function enderecoDoCadastro(codigo: string, slug: string): string {
  return `#/carreiras/${codigo}/${slug}/banco-de-talentos`;
}

export function enderecoDaVaga(
  slugEmpresa: string,
  codigoVaga: string,
  slugVaga: string,
  candidatura = false,
): string {
  return `#/vaga/${slugEmpresa}/${codigoVaga}/${slugVaga}${candidatura ? "?candidatura=1" : ""}`;
}

/** O link completo (origem + caminho + fragmento), para copiar e divulgar. */
export function linkCompleto(fragmento: string): string {
  return `${window.location.origin}${window.location.pathname}${fragmento}`;
}

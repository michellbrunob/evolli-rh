/**
 * T224 — as telas do Portal do colaborador, na ordem do menu (D5, D9).
 *
 * A rota é `#/portal/<id>`: recarregar a página volta à mesma tela. Nenhuma
 * rota leva id de pessoa — a pessoa é sempre a da sessão.
 */
import type { IconeDoEcossistema } from "../../ui/icones";
import {
  IconeAviao,
  IconeBeneficios,
  IconeCalendario,
  IconeCasa,
  IconeFaltaJustificada,
  IconeFolha,
  IconeJornada,
  IconeMediaGeral,
  IconePerfil,
  IconePesquisas,
} from "../../ui/icones";

export type TelaDoPortal =
  | "inicio"
  | "calendario"
  | "escala"
  | "dados"
  | "editar-dados"
  | "holerite"
  | "beneficios"
  | "ferias"
  | "pesquisas"
  | "desenvolvimento"
  | "solicitacoes";

export interface ItemDoMenuDoPortal {
  readonly id: Exclude<TelaDoPortal, "editar-dados">;
  readonly rotulo: string;
  /** Segunda linha na folha "Mais" do celular. */
  readonly descricao: string;
  readonly icone: IconeDoEcossistema;
}

export const MENU_DO_PORTAL: readonly ItemDoMenuDoPortal[] = [
  {
    id: "inicio",
    rotulo: "Início",
    descricao: "Pendências e aniversários",
    icone: IconeCasa,
  },
  {
    id: "calendario",
    rotulo: "Calendário",
    descricao: "Feriados e aniversários",
    icone: IconeCalendario,
  },
  {
    id: "escala",
    rotulo: "Minha escala",
    descricao: "Turnos publicados",
    icone: IconeJornada,
  },
  {
    id: "dados",
    rotulo: "Meus dados",
    descricao: "Endereço, documentos e contatos",
    icone: IconePerfil,
  },
  {
    id: "holerite",
    rotulo: "Holerite",
    descricao: "Holerites do mês",
    icone: IconeFolha,
  },
  {
    id: "beneficios",
    rotulo: "Benefícios",
    descricao: "Os seus e o desconto do mês",
    icone: IconeBeneficios,
  },
  {
    id: "ferias",
    rotulo: "Férias e ausências",
    descricao: "Pedidos, saldo e histórico",
    icone: IconeAviao,
  },
  {
    id: "pesquisas",
    rotulo: "Pesquisas",
    descricao: "As que a empresa enviou",
    icone: IconePesquisas,
  },
  {
    id: "desenvolvimento",
    rotulo: "Meu desenvolvimento",
    descricao: "PDI e reuniões 1:1",
    icone: IconeMediaGeral,
  },
  {
    id: "solicitacoes",
    rotulo: "Solicitações",
    descricao: "Tudo o que você pediu",
    icone: IconeFaltaJustificada,
  },
];

/**
 * T224 — os itens do menu da pessoa: "Minha escala" só aparece para quem tem
 * escala publicada ou padrão de escala.
 */
export function itensDoMenu(temEscala: boolean): readonly ItemDoMenuDoPortal[] {
  return temEscala
    ? MENU_DO_PORTAL
    : MENU_DO_PORTAL.filter((i) => i.id !== "escala");
}

/** Celular: os 4 atalhos da barra inferior (o quinto é "Mais"). */
export const BARRA_INFERIOR: readonly ItemDoMenuDoPortal["id"][] = [
  "inicio",
  "beneficios",
  "pesquisas",
  "holerite",
];

const TELAS = new Set<TelaDoPortal>([
  ...MENU_DO_PORTAL.map((i) => i.id),
  "editar-dados",
]);

/** `#/portal/<id>`, com consulta opcional (`?aba=` em Meus dados). */
const ROTA = /^#\/portal\/([a-z-]+)\/?(?:\?([^#]*))?$/;

/** P-26 — o detalhe de um benefício tem endereço próprio. */
const ROTA_DO_BENEFICIO = /^#\/portal\/beneficios\/([A-Za-z0-9-]{1,64})\/?$/;

/** O id do benefício aberto (`#/portal/beneficios/<id>`), ou `null`. */
export function beneficioDaRota(hash: string): string | null {
  return ROTA_DO_BENEFICIO.exec(hash)?.[1] ?? null;
}

export function rotaDoBeneficio(id: string): string {
  return `#/portal/beneficios/${encodeURIComponent(id)}`;
}

/** A tela do endereço (`#/portal/<id>`), ou `null`. */
export function telaDaRota(hash: string): TelaDoPortal | null {
  if (beneficioDaRota(hash) !== null) return "beneficios";
  const bruto = ROTA.exec(hash)?.[1];
  // O endereço do holerite é no plural (`#/portal/holerites`); o singular
  // antigo continua abrindo a mesma tela. Documentos é aba de Meus dados.
  const id =
    bruto === "holerites"
      ? "holerite"
      : bruto === "documentos"
        ? "dados"
        : bruto;
  return id && TELAS.has(id as TelaDoPortal) ? (id as TelaDoPortal) : null;
}

/** A aba pedida no endereço (`?aba=<id>`), ou `null`. */
export function abaDaRota(hash: string): string | null {
  // O endereço antigo de Documentos abre a aba em Meus dados.
  if (ROTA.exec(hash)?.[1] === "documentos") return "documentos";
  const consulta = ROTA.exec(hash)?.[2];
  if (!consulta) return null;
  const aba = new URLSearchParams(consulta).get("aba");
  return aba && /^[a-z-]+$/.test(aba) ? aba : null;
}

export function rotaDaTela(tela: TelaDoPortal): string {
  return `#/portal/${tela === "holerite" ? "holerites" : tela}`;
}

export function rotuloDaTela(tela: TelaDoPortal): string {
  if (tela === "editar-dados") return "Editar meus dados";
  return MENU_DO_PORTAL.find((i) => i.id === tela)?.rotulo ?? "Início";
}

/** O id do título (`h1`) de cada tela, para o foco e o `aria-labelledby`. */
export function tituloDaTela(tela: TelaDoPortal): string {
  return `portal-titulo-${tela}`;
}

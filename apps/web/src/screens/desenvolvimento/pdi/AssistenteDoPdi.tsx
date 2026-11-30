/**
 * T218 — assistente "Novo PDI" em 4 etapas (padrão `CadastroEmEtapas`):
 *
 *  1. Colaborador e título — pessoa (só ativos; um PDI vigente por pessoa),
 *     gestor responsável (vem do gestor direto do cadastro; trocar vale só
 *     para este PDI), foco (+ cargo-alvo para os focos que o pedem), título
 *     com sugestões e descrição com formatação.
 *  2. Competências — as categorias, os pontos e os entregáveis com peso.
 *  3. Período e conversas — duração (3, 6, 9, 12 meses ou personalizada),
 *     cadência com a agenda prévia (datas em dia útil) e a 1ª conversa; os
 *     lembretes ficam gravados, com o envio desligado até a etapa do e-mail.
 *  4. Revisão — tudo o que vai valer, com "Editar" que volta à etapa.
 *
 * O rascunho é gravado no servidor ao sair da etapa 1 (ganha id: o shell
 * troca a URL para a do rascunho, que reabre aqui). Cada etapa seguinte
 * grava ao avançar. "Ativar PDI" leva à tela de sucesso.
 */
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { IconButton } from "../../../ui";
import {
  CadastroEmEtapas,
  LinhaDoCadastro,
  SecaoDoCadastro,
  type EtapaDoCadastro,
} from "../../../components/cadastro/CadastroEmEtapas";
import { Button } from "../../../components/Button";
import { FormActions } from "../../../components/FormActions";
import type {
  CadenciaPdi,
  Dia,
  FocoPdi,
  PdiDetalhe,
  ResumoDoModelo,
} from "../../../api/pdiClient";
import { ErroDoPdi } from "../../../api/pdiClient";
import { diaCivilDeHoje } from "../../../format/data";
import { plural } from "../../../format/plural";
import {
  AvisoFlutuante,
  type ConteudoDoAviso,
} from "../../../ui/AvisoFlutuante";
import { Dialog } from "../../../ui/Dialog";
import { ListaDeEscolha } from "../../../ui/ListaDeEscolha";
import {
  IconeAviso,
  IconeCalendario,
  IconeCopiar,
  IconeEditar,
  IconeEstrela,
  IconeFormacao,
  IconeInformacao,
  IconeModelo,
  IconeRemover,
  IconeTempo,
  IconeVisto,
  IconeVoltar,
} from "../../../ui/icones";
import {
  Avatar,
  EsqueletoDoAssistente,
  SeloDoEstado,
} from "./componentesDoPdi";
import { EditorDoPlano, IconeDaCategoria } from "./EditorDoPlano";
import {
  numeracao,
  planoDoDetalhe,
  planoInicial,
  planoLocalParaEntrada,
  planoParaModelo,
  prazosPeloInicio,
  totalDeEntregaveis,
  totalDePontos,
  type CategoriaLocal,
} from "./planoLocal";
import {
  dataCompleta,
  diaDaSemanaCurto,
  diaEMes,
  duracaoDoIntervalo,
  fimPelaDuracao,
  FOCOS,
  FOCOS_COM_CARGO,
  LIMITES,
  pendenciasDaEtapaUm,
  primeiraConversaPadrao,
  primeiroNome,
  ROTULO_DA_CADENCIA,
  ROTULO_DO_FOCO,
  somarDias,
  diasEntre,
  tituloDoProximoPdi,
  type PendenciasDaEtapaUm,
} from "./regrasDoPdi";
import { CADENCIA_NA_FRASE } from "../regrasDeDesenvolvimento";
import {
  servicoDoPdiDoServidor,
  type PessoaDaLista,
  type ServicoDoPdi,
} from "./servicoDoPdi";
import { EditorDeTexto, TextoFormatado } from "./TextoFormatado";
import { EscolhaComBusca } from "./EscolhaComBusca";
import { voltarAoTopo } from "../../pesquisas/voltarAoTopo";
import "./Pdi.css";

const ETAPAS: readonly EtapaDoCadastro[] = [
  {
    titulo: "Colaborador e título",
    subtitulo: "Quem, foco e título",
    descricao: "Para quem é o PDI, quem acompanha e qual é o foco.",
  },
  {
    titulo: "Competências",
    subtitulo: "Pontos e entregáveis",
    descricao:
      "Organize o PDI em categorias. Em cada uma, os pontos que a pessoa vai desenvolver.",
  },
  {
    titulo: "Período e conversas",
    subtitulo: "Prazo, conversas e lembretes",
    descricao:
      "Quanto tempo o PDI dura e quando acontecem as conversas com o gestor.",
  },
  {
    titulo: "Revisão",
    subtitulo: "Conferir e ativar",
    descricao:
      "Confira o PDI antes de ativar. Dá para voltar a qualquer etapa.",
  },
];

const DURACOES = [3, 6, 9, 12] as const;
const SELETOR_DO_PRIMEIRO_ERRO = [
  '.cadastro-etapas__etapa:not([hidden]) [aria-invalid="true"]',
  ".cadastro-etapas__etapa:not([hidden]) [data-erro-da-etapa]",
].join(", ");
const FOCAVEIS = "input, select, textarea, button, [tabindex]";
const CADENCIAS: readonly CadenciaPdi[] = ["quinzenal", "mensal", "bimestral"];

export interface AssistenteDoPdiProps {
  /** Id do `h1` (o shell foca por ele). */
  readonly tituloId: string;
  /** Pessoa já escolhida (vem da ficha ou da galeria). */
  readonly colaboradorId?: string | undefined;
  /** Modelo escolhido na galeria: o plano e o período vêm dele. */
  readonly modeloId?: string | undefined;
  /** Rascunho a continuar. */
  readonly rascunhoId?: string | undefined;
  /**
   * Próximo PDI depois de um concluído: título, foco e pessoa vêm dele; o
   * rascunho (com os pontos não atingidos) só nasce ao avançar a etapa 1.
   */
  readonly anteriorId?: string | undefined;
  /**
   * P2-03: veio de "Do zero" (ficha ou menu): a pré-etapa aparece com a
   * opção já marcada, mesmo com a pessoa escolhida.
   */
  readonly comecar?: "zero" | undefined;
  /**
   * P2-12: cópia de outro PDI ("Duplicar para outra pessoa"): o plano vem
   * dele; a pessoa é escolhida aqui e a cópia nasce ao avançar a etapa 1.
   */
  readonly copiaDeId?: string | undefined;
  /** "Usar um modelo" na pré-etapa: abre a galeria de modelos. */
  readonly onEscolherModelo?: () => void;
  /** O rascunho ganhou id: o shell troca a URL (sem nova entrada). */
  readonly onRascunhoCriado: (pdiId: string) => void;
  readonly onAbrirPdi: (pdiId: string) => void;
  readonly onVoltar: () => void;
  readonly onCriarOutro: () => void;
  readonly onVerLista: () => void;
  readonly servico?: ServicoDoPdi;
  readonly hoje?: Dia;
}

interface DadosDoFormulario {
  colaboradorId: string;
  gestorResponsavelId: string;
  foco: FocoPdi | null;
  cargoAlvoId: string;
  titulo: string;
  descricao: string;
  duracao: number | "personalizado";
  inicio: Dia;
  fim: Dia;
  cadencia: CadenciaPdi;
  primeiraConversa: Dia;
  lembretes: { gestor: boolean; colaborador: boolean; rh: boolean };
}

function dadosIniciais(hoje: Dia, colaboradorId: string): DadosDoFormulario {
  return {
    colaboradorId,
    gestorResponsavelId: "",
    // P2-12: o foco já vem em "Crescer no cargo atual".
    foco: "crescer_no_cargo",
    cargoAlvoId: "",
    titulo: "",
    descricao: "",
    duracao: 6,
    inicio: hoje,
    fim: fimPelaDuracao(hoje, 6),
    cadencia: "mensal",
    primeiraConversa: primeiraConversaPadrao(
      hoje,
      fimPelaDuracao(hoje, 6),
      "mensal",
    ),
    lembretes: { gestor: true, colaborador: true, rh: false },
  };
}

/** A 1ª conversa gravada difere da sugerida pela cadência no período. */
export function primeiraEscolhidaAMao(d: PdiDetalhe): boolean {
  if (!d.primeiraConversa) return false;
  if (!d.inicio || !d.fim || !d.cadencia || d.fim <= d.inicio) return true;
  return (
    d.primeiraConversa !== primeiraConversaPadrao(d.inicio, d.fim, d.cadencia)
  );
}

function dadosDoDetalhe(d: PdiDetalhe, hoje: Dia): DadosDoFormulario {
  const inicio = d.inicio ?? hoje;
  const fim = d.fim ?? fimPelaDuracao(inicio, 3);
  const meses = duracaoDoIntervalo(inicio, fim);
  const exata =
    (DURACOES as readonly number[]).includes(meses) &&
    fimPelaDuracao(inicio, meses) === fim;
  return {
    colaboradorId: d.colaborador.id,
    gestorResponsavelId: d.gestorResponsavel?.id ?? "",
    foco: d.foco,
    cargoAlvoId: d.cargoAlvo?.id ?? "",
    titulo: d.titulo ?? "",
    descricao: d.descricao ?? "",
    duracao: exata ? meses : "personalizado",
    inicio,
    fim,
    cadencia: d.cadencia ?? "mensal",
    primeiraConversa:
      d.primeiraConversa ??
      primeiraConversaPadrao(inicio, fim, d.cadencia ?? "mensal"),
    lembretes: {
      gestor: d.lembretes.gestor,
      colaborador: d.lembretes.colaborador,
      rh: d.lembretes.rh,
    },
  };
}

/** Sugestões de título pelo foco e pelo cargo (textos do Evolli). */
export function sugestoesDeTitulo(
  foco: FocoPdi | null,
  cargo: string | null,
  cargoAtual: string | null = null,
): string[] {
  if (!foco) return [];
  const c = cargo?.trim();
  switch (foco) {
    case "crescer_no_cargo": {
      // P2-12: com o cargo atual da pessoa, duas sugestões com o nome dele.
      const atual = c || cargoAtual?.trim();
      return atual
        ? [`Evolução como ${atual}`, `${atual}: próximo nível`]
        : ["Crescimento no cargo atual"];
    }
    case "preparar_outro_cargo":
      return c
        ? [`Preparação para ${c}`, `Rumo a ${c}`]
        : ["Preparação para o próximo cargo"];
    case "novo_no_cargo":
      return c
        ? [`Integração como ${c}`, `Primeiros meses como ${c}`]
        : ["Integração na nova função"];
    case "sucessao":
      return c
        ? [`Sucessão para ${c}`, `Plano de sucessão · ${c}`]
        : ["Plano de sucessão"];
  }
}

const NOME_DO_CAMPO: Readonly<
  Record<string, { rotulo: string; etapa: number }>
> = {
  colaboradorId: { rotulo: "Colaborador", etapa: 0 },
  gestorResponsavelId: { rotulo: "Gestor responsável", etapa: 0 },
  titulo: { rotulo: "Título", etapa: 0 },
  foco: { rotulo: "Foco", etapa: 0 },
  cargoAlvoId: { rotulo: "Cargo", etapa: 0 },
  descricao: { rotulo: "Descrição", etapa: 0 },
  plano: { rotulo: "Competências", etapa: 1 },
  "plano.prazo": { rotulo: "Prazo dos pontos", etapa: 1 },
  inicio: { rotulo: "Início", etapa: 2 },
  fim: { rotulo: "Fim", etapa: 2 },
  cadencia: { rotulo: "Cadência das conversas", etapa: 2 },
  primeiraConversa: { rotulo: "1ª conversa", etapa: 2 },
};

const MOTIVO: Readonly<Record<string, string>> = {
  obrigatorio: "falta preencher",
  invalido: "valor inválido",
  indisponivel: "não está disponível",
  fim_antes_do_inicio: "o fim precisa ser depois do início",
  fora_do_periodo: "precisa ficar dentro do período",
  sem_pontos: "inclua pelo menos um ponto",
  sem_entregaveis: "todo ponto precisa de entregável",
  soma_diferente_de_100: "os pesos precisam somar 100%",
  nao_editavel: "não pode mais ser alterado",
  repetida: "repetida",
  limite: "acima do limite",
};

/** O erro do servidor em frases ("Título: falta preencher (etapa 1)"). */
export function mensagensDoErro(erro: unknown, nome: string): string[] {
  if (!(erro instanceof ErroDoPdi))
    return ["Não foi possível gravar. Confira a conexão e tente de novo."];
  if (erro.codigo === "pdi_ja_em_andamento")
    return [
      `${nome} já tem um PDI em andamento. Conclua ou cancele o atual antes de ativar outro.`,
    ];
  if (erro.codigo === "pdi_colaborador_inativo")
    return [`${nome} não tem vínculo ativo. Só pessoas ativas recebem PDI.`];
  if (erro.codigo === "pdi_estado_nao_permite")
    return ["Este PDI mudou de estado. Recarregue a página."];
  if (erro.status === 403) return ["Você não tem permissão para esta ação."];
  if (erro.status === 404) return ["Este PDI não foi encontrado."];
  if (erro.erros && erro.erros.length > 0) {
    const vistos = new Set<string>();
    return erro.erros
      .map((e) => {
        const base =
          e.campo.startsWith("plano.") && e.campo.endsWith(".prazo")
            ? "plano.prazo"
            : e.campo.startsWith("plano")
              ? "plano"
              : e.campo;
        const c = NOME_DO_CAMPO[base];
        const t = c
          ? `${c.rotulo}: ${MOTIVO[e.motivo] ?? "revise"} (etapa ${c.etapa + 1})`
          : `Revise o campo ${base}`;
        return t;
      })
      .filter((t) => (vistos.has(t) ? false : (vistos.add(t), true)));
  }
  return ["Não foi possível gravar. Tente de novo."];
}

export function AssistenteDoPdi({
  tituloId,
  colaboradorId: colaboradorDaRota,
  modeloId: modeloDaRota,
  rascunhoId,
  anteriorId,
  comecar,
  copiaDeId,
  onEscolherModelo,
  onRascunhoCriado,
  onAbrirPdi,
  onVoltar,
  onCriarOutro,
  onVerLista,
  servico = servicoDoPdiDoServidor,
  hoje = diaCivilDeHoje(),
}: AssistenteDoPdiProps) {
  const base = useId();
  const [carregado, setCarregado] = useState(false);
  const [falhaAoCarregar, setFalhaAoCarregar] = useState<string | null>(null);
  /**
   * P3-02: pessoas e cargos já conhecidos pelo id (da busca, do rascunho, do
   * gestor do cadastro) — a escolha aparece com o nome sem listar todos.
   */
  const [conhecidas, setConhecidas] = useState<
    Readonly<Record<string, PessoaDaLista>>
  >({});
  const conhecer = useCallback(
    (...itens: (PessoaDaLista | null | undefined)[]) =>
      setConhecidas((c) => {
        const novos = itens.filter((i): i is PessoaDaLista =>
          Boolean(i && i.id && i.nome),
        );
        if (novos.length === 0) return c;
        const r = { ...c };
        for (const i of novos)
          r[i.id] = {
            ...i,
            descricao: i.descricao ?? c[i.id]?.descricao ?? null,
          };
        return r;
      }),
    [],
  );
  /** P3-01: sem gestor, a escolha explícita de seguir sem conversas. */
  const [seguirSemConversas, setSeguirSemConversas] = useState(false);
  const [modelos, setModelos] = useState<ResumoDoModelo[]>([]);
  const [modeloId, setModeloId] = useState<string | null>(modeloDaRota ?? null);
  const [pdi, setPdi] = useState<PdiDetalhe | null>(null);
  const [dados, setDados] = useState<DadosDoFormulario>(() =>
    dadosIniciais(hoje, colaboradorDaRota ?? ""),
  );
  const [plano, setPlano] = useState<CategoriaLocal[]>(() => planoInicial());
  const [atual, setAtual] = useState(0);
  const [alcancada, setAlcancada] = useState(0);
  const [ocupado, setOcupado] = useState(false);
  const [mensagens, setMensagens] = useState<string[]>([]);
  const [tentouEtapa, setTentouEtapa] = useState<ReadonlySet<number>>(
    new Set(),
  );
  const [aviso, setAviso] = useState<ConteudoDoAviso | null>(null);
  const [vigente, setVigente] = useState<
    { id: string; titulo: string | null } | null | undefined
  >(undefined);
  const [gestorDoCadastro, setGestorDoCadastro] = useState<
    PessoaDaLista | null | undefined
  >(undefined);
  const [janela, setJanela] = useState<
    "modelos" | "excluir" | "salvarModelo" | null
  >(null);
  const [ativado, setAtivado] = useState<PdiDetalhe | null>(null);
  const [contagens, setContagens] = useState<
    Partial<Record<CadenciaPdi, number>>
  >({});
  const [agenda, setAgenda] = useState<Dia[] | null>(null);
  const [copia, setCopia] = useState<{
    id: string;
    titulo: string | null;
    colaboradorId: string;
    pontos: number;
    entregaveis: number;
  } | null>(null);
  const [anterior, setAnterior] = useState<{
    id: string;
    titulo: string | null;
    pontos: number;
  } | null>(null);
  /** Pré-etapa "Como começar" (do zero ou de modelo) no Novo PDI avulso. */
  const [comecando, setComecando] = useState(
    !rascunhoId &&
      !modeloDaRota &&
      !anteriorId &&
      !copiaDeId &&
      (!colaboradorDaRota || comecar === "zero"),
  );
  /** P2-12: o cargo atual da pessoa (sugestões e cabeçalho da revisão). */
  const [cargoAtual, setCargoAtual] = useState<string | null>(null);
  const tocouGestor = useRef(false);
  // P2-12: trocar de etapa leva ao topo (a pessoa recomeça pelo título).
  const etapaAnterior = useRef(atual);
  useEffect(() => {
    if (etapaAnterior.current !== atual) voltarAoTopo();
    etapaAnterior.current = atual;
  }, [atual]);
  /** A 1ª conversa escolhida à mão: o início e a cadência só a deslocam. */
  const tocouPrimeira = useRef(false);
  /** O rascunho já aberto aqui: a URL que passa a apontar para ele não recarrega. */
  const pdiAbertoRef = useRef<string | null>(null);
  pdiAbertoRef.current = pdi?.id ?? null;

  // ---- carga inicial ------------------------------------------------------
  useEffect(() => {
    // O rascunho acabou de nascer aqui (a URL mudou para ele): nada a recarregar.
    if (rascunhoId && pdiAbertoRef.current === rascunhoId) return undefined;
    let vivo = true;
    (async () => {
      try {
        // P3-07: só o que a etapa precisa; pessoas e cargos vêm pela busca.
        const [listaModelos, rascunho, doAnterior, origem] = await Promise.all([
          servico.listarModelosDePdi().catch(() => []),
          rascunhoId ? servico.obterPdi(rascunhoId) : Promise.resolve(null),
          anteriorId && !rascunhoId
            ? servico.obterPdi(anteriorId).catch(() => null)
            : Promise.resolve(null),
          copiaDeId && !rascunhoId
            ? servico.obterPdi(copiaDeId).catch(() => null)
            : Promise.resolve(null),
        ]);
        if (!vivo) return;
        setModelos(listaModelos);
        for (const d of [rascunho, doAnterior, origem])
          if (d) conhecer(d.gestorResponsavel, d.cargoAlvo);
        if (rascunho) conhecer(rascunho.colaborador);
        if (doAnterior) conhecer(doAnterior.colaborador);
        if (rascunho) {
          setPdi(rascunho);
          setDados(dadosDoDetalhe(rascunho, hoje));
          setPlano(planoDoDetalhe(rascunho.categorias));
          setAlcancada(1);
          tocouGestor.current = true;
          // A 1ª conversa só conta como escolhida à mão se não é a sugerida
          // pela cadência para o período gravado (P2-02).
          tocouPrimeira.current = primeiraEscolhidaAMao(rascunho);
        } else if (doAnterior && doAnterior.estado === "concluido") {
          // Próximo PDI: o que vem do anterior; o plano nasce no servidor.
          const levar = doAnterior.categorias
            .flatMap((c) => c.pontos)
            .filter(
              (p) =>
                p.resultado === "parcial" || p.resultado === "nao_atingido",
            ).length;
          setAnterior({
            id: doAnterior.id,
            titulo: doAnterior.titulo,
            pontos: levar,
          });
          setDados((d) => ({
            ...d,
            colaboradorId: doAnterior.colaborador.id,
            gestorResponsavelId: doAnterior.gestorResponsavel?.id ?? "",
            foco: doAnterior.foco,
            cargoAlvoId: doAnterior.cargoAlvo?.id ?? "",
            titulo: tituloDoProximoPdi(doAnterior.titulo),
            cadencia: doAnterior.cadencia ?? d.cadencia,
            primeiraConversa: primeiraConversaPadrao(
              d.inicio,
              d.fim,
              doAnterior.cadencia ?? d.cadencia,
            ),
            lembretes: {
              gestor: doAnterior.lembretes.gestor,
              colaborador: doAnterior.lembretes.colaborador,
              rh: doAnterior.lembretes.rh,
            },
          }));
          tocouGestor.current = true;
        } else if (origem) {
          // P2-12: a cópia leva título, foco, cargo-alvo, descrição,
          // cadência e lembretes; a pessoa e o gestor são escolhidos aqui.
          const pontosDaOrigem = origem.categorias.flatMap((c) => c.pontos);
          setCopia({
            id: origem.id,
            titulo: origem.titulo,
            colaboradorId: origem.colaborador.id,
            pontos: pontosDaOrigem.length,
            entregaveis: pontosDaOrigem.reduce(
              (t, p) => t + p.entregaveis.length,
              0,
            ),
          });
          setDados((d) => ({
            ...d,
            colaboradorId: "",
            foco: origem.foco ?? d.foco,
            cargoAlvoId: origem.cargoAlvo?.id ?? "",
            titulo: origem.titulo ?? "",
            descricao: origem.descricao ?? "",
            cadencia: origem.cadencia ?? d.cadencia,
            primeiraConversa: primeiraConversaPadrao(
              d.inicio,
              d.fim,
              origem.cadencia ?? d.cadencia,
            ),
            lembretes: {
              gestor: origem.lembretes.gestor,
              colaborador: origem.lembretes.colaborador,
              rh: origem.lembretes.rh,
            },
          }));
        }
        setCarregado(true);
      } catch (erro) {
        if (!vivo) return;
        const status = (erro as { status?: unknown } | null)?.status;
        setFalhaAoCarregar(
          status === 404 || status === 403
            ? "Este rascunho não foi encontrado ou você não tem acesso a ele."
            : "Não foi possível abrir o rascunho.",
        );
      }
    })();
    return () => {
      vivo = false;
    };
  }, [servico, rascunhoId, anteriorId, copiaDeId, hoje, conhecer]);

  const nomeDaPessoa = useCallback(
    (id: string) =>
      conhecidas[id]?.nome ??
      (pdi?.colaborador.id === id ? pdi.colaborador.nome : ""),
    [conhecidas, pdi],
  );
  const nome = nomeDaPessoa(dados.colaboradorId);
  const primeiro = nome ? primeiroNome(nome) : "A pessoa";
  const modelo = modelos.find((m) => m.id === modeloId) ?? null;
  const focoDoModelo = !pdi ? (modelo?.foco ?? null) : null;
  // PDI por modelo: o foco do modelo já vem marcado (e sugere o título).
  useEffect(() => {
    if (focoDoModelo) setDados((d) => ({ ...d, foco: focoDoModelo }));
  }, [focoDoModelo]);
  const cargoAlvo =
    (dados.cargoAlvoId ? conhecidas[dados.cargoAlvoId] : undefined) ??
    (pdi?.cargoAlvo?.id === dados.cargoAlvoId ? pdi.cargoAlvo : null);
  const gestorEscolhido = dados.gestorResponsavelId
    ? (conhecidas[dados.gestorResponsavelId] ?? null)
    : null;
  /** P3-01: sem gestor responsável não há conversas. */
  const semGestor = !dados.gestorResponsavelId;

  // ---- a pessoa escolhida: PDI vigente e gestor do cadastro ---------------
  useEffect(() => {
    const id = dados.colaboradorId;
    if (!id || !carregado) {
      setVigente(undefined);
      return;
    }
    let vivo = true;
    servico
      .pdisDoColaborador(id)
      .then((r) => {
        if (!vivo) return;
        setCargoAtual(r.colaborador.cargo?.nome ?? null);
        // Quem veio da busca já tem cargo · departamento; senão, o cargo.
        setConhecidas((c) =>
          c[r.colaborador.id]
            ? c
            : {
                ...c,
                [r.colaborador.id]: {
                  id: r.colaborador.id,
                  nome: r.colaborador.nome,
                  descricao: r.colaborador.cargo?.nome ?? null,
                },
              },
        );
        const v =
          r.atual && r.atual.id !== pdi?.id
            ? { id: r.atual.id, titulo: r.atual.titulo }
            : null;
        setVigente(v);
      })
      .catch(() => vivo && setVigente(null));
    if (!pdi) {
      servico.gestorDireto(id).then((g) => {
        if (!vivo) return;
        const valido = g && g.id !== id ? g : null;
        setGestorDoCadastro(valido);
        conhecer(valido);
        if (!tocouGestor.current) {
          setSeguirSemConversas(false);
          setDados((d) => ({
            ...d,
            gestorResponsavelId: valido ? valido.id : "",
          }));
        }
      });
    }
    return () => {
      vivo = false;
    };
  }, [dados.colaboradorId, carregado, servico, pdi, conhecer]);

  // ---- agenda prévia (etapa 3) --------------------------------------------
  useEffect(() => {
    if (atual !== 2) return;
    if (
      !dados.primeiraConversa ||
      !dados.fim ||
      dados.fim <= dados.inicio ||
      dados.primeiraConversa > dados.fim
    ) {
      setContagens({});
      setAgenda(null);
      return;
    }
    let vivo = true;
    const espera = window.setTimeout(() => {
      for (const c of CADENCIAS) {
        servico
          .agendaPrevia({
            inicio: dados.inicio,
            // A contagem de cada cadência é a da agenda sugerida; só a
            // escolhida leva a 1ª conversa marcada à mão.
            ...(c === dados.cadencia && tocouPrimeira.current
              ? { primeiraConversa: dados.primeiraConversa }
              : {}),
            fim: dados.fim,
            cadencia: c,
          })
          .then((r) => {
            if (!vivo) return;
            setContagens((x) => ({ ...x, [c]: r.total }));
            if (c === dados.cadencia) setAgenda(r.datas);
          })
          .catch(() => {
            if (vivo && c === dados.cadencia) setAgenda(null);
          });
      }
    }, 250);
    return () => {
      vivo = false;
      window.clearTimeout(espera);
    };
  }, [
    atual,
    dados.primeiraConversa,
    dados.fim,
    dados.inicio,
    dados.cadencia,
    servico,
  ]);

  // ---- validação por etapa ------------------------------------------------
  const pendenciasUm: PendenciasDaEtapaUm = pendenciasDaEtapaUm(dados);
  const pendenciasTres = useMemo(() => {
    const p: Partial<Record<"inicio" | "fim" | "primeiraConversa", string>> =
      {};
    if (!dados.inicio) p.inicio = "Informe o início.";
    if (!dados.fim) p.fim = "Informe o fim.";
    else if (dados.inicio && dados.fim <= dados.inicio)
      p.fim = "O fim precisa ser depois do início.";
    else if (dados.inicio && duracaoDoIntervalo(dados.inicio, dados.fim) > 24)
      p.fim = "O PDI dura até 24 meses.";
    // P3-01: sem gestor não há conversas para conferir.
    if (semGestor) return p;
    if (!dados.primeiraConversa)
      p.primeiraConversa = "Informe a data da 1ª conversa.";
    else if (
      dados.primeiraConversa < dados.inicio ||
      dados.primeiraConversa > dados.fim
    )
      p.primeiraConversa = "A 1ª conversa precisa ficar dentro do período.";
    return p;
  }, [dados.inicio, dados.fim, dados.primeiraConversa, semGestor]);
  const pendenciasDois =
    totalDePontos(plano) === 0
      ? "Inclua pelo menos um ponto em alguma categoria."
      : null;

  const mostrarErro = (etapa: number) => tentouEtapa.has(etapa);
  const erroUm = (campo: keyof PendenciasDaEtapaUm) =>
    mostrarErro(0) ? pendenciasUm[campo] : undefined;

  // ---- gravação ------------------------------------------------------------
  const dadosDaEtapaUm = () => ({
    titulo: dados.titulo.trim() || null,
    descricao: dados.descricao.trim() || null,
    foco: dados.foco,
    cargoAlvoId:
      dados.foco && FOCOS_COM_CARGO.includes(dados.foco)
        ? dados.cargoAlvoId || null
        : dados.cargoAlvoId || null,
    gestorResponsavelId: dados.gestorResponsavelId || null,
  });

  const dadosDaEtapaTres = () => ({
    inicio: dados.inicio,
    fim: dados.fim,
    cadencia: dados.cadencia,
    primeiraConversa: dados.primeiraConversa,
    lembretes: dados.lembretes,
  });

  /** Grava o que a etapa tem; cria o rascunho na primeira vez. */
  const gravar = async (etapa: number): Promise<PdiDetalhe | null> => {
    if (!pdi && copia) {
      // P2-12: a cópia nasce do PDI de origem (plano com pesos e prazos
      // relativos) e recebe os dados desta etapa.
      const novo = await servico.duplicarPdi(copia.id, dados.colaboradorId);
      const criado = await servico.alterarPdi(novo.id, {
        ...dadosDaEtapaUm(),
        inicio: dados.inicio,
        fim: dados.fim,
        cadencia: dados.cadencia,
        primeiraConversa: dados.primeiraConversa,
        lembretes: dados.lembretes,
      });
      setPdi(criado);
      setPlano(planoDoDetalhe(criado.categorias));
      tocouGestor.current = true;
      onRascunhoCriado(criado.id);
      return criado;
    }
    if (!pdi) {
      const criado = await servico.criarPdi({
        colaboradorId: dados.colaboradorId,
        ...(modeloId
          ? { modeloId }
          : anterior
            ? { pdiAnteriorId: anterior.id }
            : {}),
        ...dadosDaEtapaUm(),
        inicio: dados.inicio,
        ...(modeloId
          ? {}
          : {
              fim: dados.fim,
              cadencia: dados.cadencia,
              primeiraConversa: dados.primeiraConversa,
            }),
        lembretes: dados.lembretes,
      });
      setPdi(criado);
      setPlano(planoDoDetalhe(criado.categorias));
      // Do modelo: duração e cadência vêm dele; a 1ª conversa, um mês depois.
      setDados((d) => ({
        ...dadosDoDetalhe(criado, hoje),
        titulo: d.titulo,
        descricao: d.descricao,
        primeiraConversa:
          criado.primeiraConversa ??
          (criado.inicio
            ? primeiraConversaPadrao(
                criado.inicio,
                criado.fim ?? fimPelaDuracao(criado.inicio, 3),
                criado.cadencia ?? "mensal",
              )
            : d.primeiraConversa),
      }));
      tocouGestor.current = true;
      onRascunhoCriado(criado.id);
      return criado;
    }
    if (etapa === 0) {
      const r = await servico.alterarPdi(pdi.id, {
        ...dadosDaEtapaUm(),
        ...(pdi.estado === "rascunho"
          ? { colaboradorId: dados.colaboradorId }
          : {}),
      });
      setPdi(r);
      return r;
    }
    if (etapa === 1) {
      const r = await servico.gravarPlano(pdi.id, planoLocalParaEntrada(plano));
      setPdi(r);
      setPlano(planoDoDetalhe(r.categorias));
      return r;
    }
    if (etapa === 2) {
      const r = await servico.alterarPdi(pdi.id, dadosDaEtapaTres());
      setPdi(r);
      // Os prazos vindos de modelo seguem o início: recarrega o plano.
      setPlano(planoDoDetalhe(r.categorias));
      return r;
    }
    return pdi;
  };

  const etapaValida = (etapa: number) =>
    etapa === 0
      ? Object.keys(pendenciasUm).length === 0
      : etapa === 1
        ? pendenciasDois === null
        : etapa === 2
          ? Object.keys(pendenciasTres).length === 0
          : true;

  const executar = async (acao: () => Promise<void>) => {
    setOcupado(true);
    setMensagens([]);
    try {
      await acao();
    } catch (erro) {
      setMensagens(mensagensDoErro(erro, primeiro));
    } finally {
      setOcupado(false);
    }
  };

  /** Leva a pessoa ao 1º campo com erro da etapa visível (P1-04). */
  const focarPrimeiroErro = () =>
    window.setTimeout(() => {
      const alvo = document.querySelector<HTMLElement>(
        SELETOR_DO_PRIMEIRO_ERRO,
      );
      if (!alvo) return;
      const focavel = alvo.matches(FOCAVEIS)
        ? alvo
        : (alvo.querySelector<HTMLElement>(FOCAVEIS) ?? alvo);
      focavel.scrollIntoView?.({ block: "center" });
      focavel.focus();
    }, 0);

  const avancar = (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    if (ocupado) return;
    setTentouEtapa((t) => new Set(t).add(atual));
    if (!etapaValida(atual)) {
      setMensagens([]);
      focarPrimeiroErro();
      return;
    }
    if (atual === 3) {
      void executar(async () => {
        if (!pdi) return;
        const r = await servico.ativarPdi(pdi.id);
        setAtivado(r);
      });
      return;
    }
    void executar(async () => {
      await gravar(atual);
      const proxima = atual + 1;
      setAtual(proxima);
      setAlcancada((a) => Math.max(a, proxima));
    });
  };

  const irPara = (indice: number) => {
    if (ocupado) return;
    if (indice < atual) {
      setMensagens([]);
      setAtual(indice);
      return;
    }
    // Ir adiante pelas etapas grava a atual primeiro.
    setTentouEtapa((t) => new Set(t).add(atual));
    if (!etapaValida(atual)) {
      focarPrimeiroErro();
      return;
    }
    void executar(async () => {
      await gravar(atual);
      setAtual(indice);
    });
  };

  const salvarRascunho = () => {
    if (!dados.colaboradorId) {
      setTentouEtapa((t) => new Set(t).add(0));
      setMensagens(["Escolha o colaborador para salvar o rascunho."]);
      return;
    }
    void executar(async () => {
      await gravar(pdi ? atual : 0);
      setAviso({
        id: Date.now(),
        titulo: "Rascunho salvo",
        texto: "Dá para continuar depois, pelo histórico ou pela lista.",
      });
    });
  };

  const excluirRascunho = () =>
    void executar(async () => {
      if (!pdi) return;
      await servico.excluirPdi(pdi.id);
      setJanela(null);
      onVoltar();
    });

  // ---- telas ---------------------------------------------------------------
  if (falhaAoCarregar) {
    return (
      <div className="pdi-pagina-falha" role="alert">
        <h1 id={tituloId} tabIndex={-1} className="pdi-pagina-falha__titulo">
          Novo PDI
        </h1>
        <p>{falhaAoCarregar}</p>
        <Button type="button" variant="secondary" onClick={onVoltar}>
          Voltar
        </Button>
      </div>
    );
  }
  if (!carregado)
    return <EsqueletoDoAssistente rotulo="Carregando o assistente…" />;

  if (pdi && pdi.estado !== "rascunho" && !ativado) {
    return (
      <div className="pdi-pagina-falha" role="status">
        <h1 id={tituloId} tabIndex={-1} className="pdi-pagina-falha__titulo">
          Este PDI já foi ativado
        </h1>
        <p>
          O assistente vale só para rascunhos. As mudanças agora são feitas na
          página do PDI.
        </p>
        <Button
          type="button"
          variant="primary"
          onClick={() => onAbrirPdi(pdi.id)}
        >
          Abrir o PDI
        </Button>
      </div>
    );
  }

  if (ativado) {
    return (
      <TelaDeSucesso
        tituloId={tituloId}
        pdi={ativado}
        hoje={hoje}
        onAbrir={() => onAbrirPdi(ativado.id)}
        onLista={onVerLista}
        onOutro={onCriarOutro}
      />
    );
  }

  if (comecando && !pdi) {
    return (
      <ComoComecarNovoPdi
        tituloId={tituloId}
        escolhaInicial="zero"
        temModelos={modelos.length > 0}
        onDoZero={() => setComecando(false)}
        onModelo={() => {
          if (onEscolherModelo) onEscolherModelo();
          else {
            setComecando(false);
            setJanela("modelos");
          }
        }}
        onVoltar={onVoltar}
      />
    );
  }

  const ehModelo = modelo !== null && !pdi;
  const sugestoes = sugestoesDeTitulo(
    dados.foco,
    cargoAlvo?.nome ?? null,
    cargoAtual ?? pdi?.cargoAtual?.nome ?? null,
  );
  const pessoaEscolhida = dados.colaboradorId
    ? (conhecidas[dados.colaboradorId] ??
      (nome ? { id: dados.colaboradorId, nome } : null))
    : null;
  /** P3-01: o aviso de "sem gestor" com as duas saídas, até a escolha. */
  const avisoSemGestor =
    semGestor && Boolean(dados.colaboradorId) && !seguirSemConversas;
  const abrirEscolhaDoGestor = () =>
    document.getElementById(`${base}-gestor`)?.click();

  const semPontosNaEtapaDois = atual === 1 && totalDePontos(plano) === 0;
  const qtdPendencias =
    atual === 0 && mostrarErro(0)
      ? Object.keys(pendenciasUm).length
      : atual === 2 && mostrarErro(2)
        ? Object.keys(pendenciasTres).length
        : atual === 1 && mostrarErro(1) && pendenciasDois
          ? 1
          : 0;

  // ---- etapa 1 ----
  const etapaUm = (
    <>
      {copia && !pdi ? (
        <div className="pdi-faixa" role="note">
          <IconeCopiar tamanho={16} />
          <span className="pdi-faixa__texto">
            <strong>{`Cópia de “${copia.titulo?.trim() || "PDI sem título"}”`}</strong>
            <span>
              {`${plural(copia.pontos, "ponto", "pontos")} e ${plural(copia.entregaveis, "entregável", "entregáveis")} vão para a etapa 2, com os pesos. Prazos e entregas começam em branco. Escolha a pessoa que recebe a cópia.`}
            </span>
          </span>
        </div>
      ) : null}
      {ehModelo ? (
        <div className="pdi-faixa" role="note">
          <IconeModelo tamanho={16} />
          <span className="pdi-faixa__texto">
            <strong>Começando pelo modelo {modelo.nome}</strong>
            <span>
              {plural(modelo.pontos, "ponto", "pontos")} e{" "}
              {plural(modelo.entregaveis, "entregável", "entregáveis")} já
              estarão na etapa 2, e{" "}
              {plural(modelo.duracaoMeses, "mês", "meses")} com{" "}
              {CADENCIA_NA_FRASE[modelo.cadencia]} na etapa 3. Tudo pode ser
              editado.
            </span>
          </span>
          <button
            type="button"
            className="pdi-link"
            onClick={() => setJanela("modelos")}
          >
            Trocar modelo
          </button>
        </div>
      ) : !pdi && !anterior && !copia && modelos.length > 0 ? (
        <p className="pdi-plano__aviso">
          <IconeInformacao tamanho={14} />
          Começando do zero.{" "}
          <button
            type="button"
            className="pdi-link"
            onClick={() => setJanela("modelos")}
          >
            Usar um modelo
          </button>
        </p>
      ) : anterior && !pdi ? (
        <div className="pdi-faixa" role="note">
          <IconeInformacao tamanho={16} />
          <span className="pdi-faixa__texto">
            <strong>
              Próximo PDI depois de “{anterior.titulo || "PDI sem título"}”
            </strong>
            <span>
              {anterior.pontos > 0
                ? `${plural(anterior.pontos, "ponto não atingido vai", "pontos não atingidos vão")} para a etapa 2, só com os entregáveis que faltaram.`
                : "Todos os pontos do anterior foram atingidos: a etapa 2 começa em branco."}{" "}
              O rascunho só é gravado quando você avançar.
            </span>
          </span>
        </div>
      ) : pdi?.pdiAnteriorId ? (
        <p className="pdi-plano__aviso">
          <IconeInformacao tamanho={14} />
          Próximo PDI: os pontos não atingidos do anterior já estão na etapa 2,
          só com os entregáveis que faltaram.
        </p>
      ) : null}
      <SecaoDoCadastro
        titulo="Quem"
        descricao="A pessoa do PDI e quem conduz as conversas."
      >
        <LinhaDoCadastro
          rotulo="Colaborador"
          ajuda="Só colaboradores ativos."
          paraId={`${base}-colaborador`}
        >
          <EscolhaComBusca
            id={`${base}-colaborador`}
            escolhida={pessoaEscolhida}
            buscar={servico.buscarPessoasAtivas}
            comAvatar
            vazio="Escolha o colaborador"
            // A cópia vai para outra pessoa: a do PDI de origem fica de fora.
            excluir={copia && !pdi ? [copia.colaboradorId] : []}
            disabled={pdi !== null && pdi.estado !== "rascunho"}
            aria-invalid={Boolean(erroUm("colaboradorId"))}
            aria-describedby={`${base}-colaborador-ajuda`}
            onMudar={(o) => {
              tocouGestor.current = false;
              conhecer(o);
              setDados((d) => ({ ...d, colaboradorId: o?.id ?? "" }));
            }}
          />
          <p
            id={`${base}-colaborador-ajuda`}
            className={
              erroUm("colaboradorId") || vigente
                ? "cadastro-etapas__linha-erro"
                : "pdi-ajuda"
            }
          >
            {erroUm("colaboradorId") ??
              (vigente
                ? `${primeiro} já tem um PDI em andamento${vigente.titulo ? ` (${vigente.titulo})` : ""}. Só dá para ativar outro depois de concluir ou cancelar o atual.`
                : vigente === null && dados.colaboradorId
                  ? `${primeiro} não tem outro PDI em andamento.`
                  : "")}
          </p>
        </LinhaDoCadastro>
        <LinhaDoCadastro
          rotulo="Gestor responsável"
          ajuda="Quem conduz as conversas."
          paraId={`${base}-gestor`}
        >
          <EscolhaComBusca
            id={`${base}-gestor`}
            escolhida={gestorEscolhido}
            buscar={servico.buscarPessoasAtivas}
            comAvatar
            vazio={
              gestorDoCadastro === null && !pdi
                ? "Sem gestor no cadastro"
                : "Sem gestor responsável"
            }
            opcaoSemEscolha="Sem gestor responsável"
            excluir={dados.colaboradorId ? [dados.colaboradorId] : []}
            atencao={avisoSemGestor}
            aria-describedby={`${base}-gestor-ajuda`}
            onMudar={(o) => {
              tocouGestor.current = true;
              conhecer(o);
              if (o) setSeguirSemConversas(false);
              setDados((d) => ({ ...d, gestorResponsavelId: o?.id ?? "" }));
            }}
          />
          {avisoSemGestor ? (
            <div
              id={`${base}-gestor-ajuda`}
              className="pdi-sem-gestor"
              role="note"
            >
              <IconeAviso tamanho={16} />
              <span className="pdi-sem-gestor__textos">
                <strong>Ninguém vai conduzir as conversas deste PDI</strong>
                <span>
                  {gestorDoCadastro === null && !pdi
                    ? `${nome || "A pessoa"} não tem gestor no cadastro. `
                    : ""}
                  {`Sem gestor responsável, o PDI fica sem conversas e os lembretes vão só para ${primeiro} e para o RH.`}
                </span>
                <span className="pdi-sem-gestor__acoes">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={abrirEscolhaDoGestor}
                  >
                    Escolher um gestor só para este PDI
                  </Button>
                  <button
                    type="button"
                    className="pdi-link"
                    onClick={() => setSeguirSemConversas(true)}
                  >
                    Seguir sem conversas
                  </button>
                </span>
              </span>
            </div>
          ) : (
            <p id={`${base}-gestor-ajuda`} className="pdi-ajuda">
              {semGestor && dados.colaboradorId
                ? "Sem gestor: o PDI não terá conversas."
                : "Vem do gestor direto do cadastro. Se trocar aqui, vale só para este PDI."}
            </p>
          )}
        </LinhaDoCadastro>
      </SecaoDoCadastro>
      <SecaoDoCadastro
        titulo="Foco e título"
        descricao="O foco ajuda a sugerir o título."
      >
        <LinhaDoCadastro rotulo="Foco" ajuda="O que o PDI busca.">
          <div
            className="pdi-pilulas"
            role="radiogroup"
            aria-label="Foco do PDI"
            aria-invalid={erroUm("foco") ? true : undefined}
          >
            {FOCOS.map((f) => (
              <label
                key={f}
                className={
                  dados.foco === f
                    ? "pdi-pilula pdi-pilula--marcada"
                    : "pdi-pilula"
                }
              >
                <input
                  type="radio"
                  name={`${base}-foco`}
                  value={f}
                  checked={dados.foco === f}
                  onChange={() => setDados((d) => ({ ...d, foco: f }))}
                />
                {ROTULO_DO_FOCO[f]}
              </label>
            ))}
          </div>
          {erroUm("foco") ? (
            <p className="cadastro-etapas__linha-erro">{erroUm("foco")}</p>
          ) : null}
          {dados.foco && FOCOS_COM_CARGO.includes(dados.foco) ? (
            <>
              <label htmlFor={`${base}-cargo`} className="pdi-rotulo">
                Cargo-alvo
              </label>
              <EscolhaComBusca
                id={`${base}-cargo`}
                escolhida={cargoAlvo ?? null}
                buscar={servico.buscarCargosAtivos}
                vazio="Escolha o cargo"
                rotuloDaBusca="Buscar o cargo"
                aria-invalid={Boolean(erroUm("cargoAlvoId"))}
                onMudar={(o) => {
                  conhecer(o);
                  setDados((d) => ({ ...d, cargoAlvoId: o?.id ?? "" }));
                }}
              />
              {erroUm("cargoAlvoId") ? (
                <p className="cadastro-etapas__linha-erro">
                  {erroUm("cargoAlvoId")}
                </p>
              ) : null}
            </>
          ) : null}
        </LinhaDoCadastro>
        <LinhaDoCadastro
          rotulo="Título do PDI"
          ajuda="Curto e fácil de reconhecer na lista."
          paraId={`${base}-titulo`}
        >
          <input
            id={`${base}-titulo`}
            value={dados.titulo}
            maxLength={LIMITES.titulo}
            aria-invalid={erroUm("titulo") ? true : undefined}
            aria-describedby={
              erroUm("titulo") ? `${base}-titulo-erro` : undefined
            }
            onChange={(e) =>
              setDados((d) => ({ ...d, titulo: e.target.value }))
            }
          />
          {erroUm("titulo") ? (
            <p
              id={`${base}-titulo-erro`}
              className="cadastro-etapas__linha-erro"
            >
              {erroUm("titulo")}
            </p>
          ) : null}
          {sugestoes.length > 0 ? (
            <div className="pdi-sugestoes">
              <span className="pdi-ajuda">
                <IconeEstrela tamanho={12} /> Sugestões para o foco escolhido
              </span>
              <div className="pdi-sugestoes__lista">
                {sugestoes.map((s) => (
                  <button
                    key={s}
                    type="button"
                    className={
                      dados.titulo.trim() === s
                        ? "pdi-chip pdi-chip--marcado"
                        : "pdi-chip"
                    }
                    aria-pressed={dados.titulo.trim() === s}
                    onClick={() => setDados((d) => ({ ...d, titulo: s }))}
                  >
                    {dados.titulo.trim() === s ? (
                      <IconeVisto tamanho={12} />
                    ) : null}
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </LinhaDoCadastro>
        <LinhaDoCadastro
          rotulo="Descrição (opcional)"
          ajuda="O contexto e os combinados. Aparece no topo do PDI."
          paraId={`${base}-descricao`}
        >
          <EditorDeTexto
            id={`${base}-descricao`}
            rotulo="Descrição do PDI"
            valor={dados.descricao}
            maximo={LIMITES.descricao}
            linhas={5}
            onMudar={(descricao) => setDados((d) => ({ ...d, descricao }))}
          />
        </LinhaDoCadastro>
      </SecaoDoCadastro>
    </>
  );

  // ---- etapa 2 ----
  const etapaDois = (
    <>
      <EditorDoPlano
        plano={plano}
        onMudar={setPlano}
        aviso={
          pdi?.modeloOrigem ? (
            <>
              <IconeModelo tamanho={14} />
              Preenchida pelo modelo {pdi.modeloOrigem.nome}. Editar aqui não
              muda o modelo.
            </>
          ) : undefined
        }
      />
      {mostrarErro(1) && pendenciasDois ? (
        <p
          className="cadastro-etapas__linha-erro"
          role="alert"
          tabIndex={-1}
          data-erro-da-etapa
        >
          {pendenciasDois}
        </p>
      ) : null}
    </>
  );

  // ---- etapa 3 ----
  /**
   * A 1ª conversa acompanha o período e a cadência enquanto não foi
   * escolhida à mão (P2-02: a agenda é ancorada no fim).
   */
  const comPrimeira = (x: DadosDoFormulario): DadosDoFormulario =>
    tocouPrimeira.current || !x.inicio || !x.fim || x.fim <= x.inicio
      ? x
      : {
          ...x,
          primeiraConversa: primeiraConversaPadrao(x.inicio, x.fim, x.cadencia),
        };
  const mudarDuracao = (d: number | "personalizado") =>
    setDados((x) =>
      comPrimeira({
        ...x,
        duracao: d,
        ...(d === "personalizado" ? {} : { fim: fimPelaDuracao(x.inicio, d) }),
      }),
    );
  const mudarFim = (fim: Dia) => setDados((x) => comPrimeira({ ...x, fim }));
  /**
   * O início mudou: o fim (pela duração), a 1ª conversa (deslocada junto, ou
   * a sugerida pela cadência) e os prazos relativos se ajustam na hora.
   */
  const mudarInicio = (inicio: Dia) => {
    if (!inicio) {
      setDados((x) => ({ ...x, inicio }));
      return;
    }
    setDados((x) => {
      const y = {
        ...x,
        inicio,
        ...(x.duracao !== "personalizado"
          ? { fim: fimPelaDuracao(inicio, x.duracao) }
          : {}),
      };
      if (tocouPrimeira.current && x.inicio && x.primeiraConversa)
        return {
          ...y,
          primeiraConversa: somarDias(
            x.primeiraConversa,
            diasEntre(x.inicio, inicio),
          ),
        };
      return comPrimeira(y);
    });
    setPlano((p) => prazosPeloInicio(p, inicio));
  };
  const mudarCadencia = (cadencia: CadenciaPdi) =>
    setDados((x) => comPrimeira({ ...x, cadencia }));
  const erroTres = (c: keyof typeof pendenciasTres) =>
    mostrarErro(2) ? pendenciasTres[c] : undefined;
  const etapaTres = (
    <>
      <SecaoDoCadastro
        titulo="Duração"
        descricao="O início pode ser uma data passada (PDI que já está em curso)."
      >
        <div
          className="pdi-segmentos pdi-segmentos--largo"
          role="radiogroup"
          aria-label="Duração do PDI"
        >
          {[...DURACOES, "personalizado" as const].map((d) => (
            <label
              key={d}
              className={
                dados.duracao === d
                  ? "pdi-segmento pdi-segmento--marcado"
                  : "pdi-segmento"
              }
            >
              <input
                type="radio"
                name={`${base}-duracao`}
                checked={dados.duracao === d}
                onChange={() => mudarDuracao(d)}
              />
              {d === "personalizado"
                ? "Personalizado"
                : plural(d, "mês", "meses")}
            </label>
          ))}
        </div>
        <div className="pdi-periodo">
          <div className="pdi-campo-grupo">
            <label htmlFor={`${base}-inicio`} className="pdi-rotulo">
              Início
            </label>
            <input
              id={`${base}-inicio`}
              type="date"
              className="pdi-campo"
              value={dados.inicio}
              aria-invalid={erroTres("inicio") ? true : undefined}
              onChange={(e) => mudarInicio(e.target.value)}
            />
            {erroTres("inicio") ? (
              <p className="pdi-erro">{erroTres("inicio")}</p>
            ) : null}
          </div>
          <span className="pdi-periodo__seta" aria-hidden="true">
            →
          </span>
          <div className="pdi-campo-grupo">
            <label htmlFor={`${base}-fim`} className="pdi-rotulo">
              Fim previsto
            </label>
            <input
              id={`${base}-fim`}
              type="date"
              className="pdi-campo"
              value={dados.fim}
              readOnly={dados.duracao !== "personalizado"}
              aria-invalid={erroTres("fim") ? true : undefined}
              aria-describedby={`${base}-fim-ajuda`}
              onChange={(e) => mudarFim(e.target.value)}
            />
            {erroTres("fim") ? (
              <p id={`${base}-fim-ajuda`} className="pdi-erro">
                {erroTres("fim")}
              </p>
            ) : (
              <p id={`${base}-fim-ajuda`} className="pdi-ajuda">
                {dados.duracao === "personalizado"
                  ? "Escolha a data do fim (até 24 meses)."
                  : "Pela duração escolhida. Use Personalizado para outra data."}
              </p>
            )}
          </div>
        </div>
      </SecaoDoCadastro>
      <SecaoDoCadastro
        titulo="Conversas com o gestor"
        descricao="As datas caem sempre em dia útil, e a última encerra o PDI."
      >
        <div
          className="pdi-cadencias"
          role="radiogroup"
          aria-label="Cadência das conversas"
        >
          {CADENCIAS.map((c) => (
            <label
              key={c}
              className={
                dados.cadencia === c
                  ? "pdi-cadencia pdi-cadencia--marcada"
                  : "pdi-cadencia"
              }
            >
              <input
                type="radio"
                name={`${base}-cadencia`}
                checked={dados.cadencia === c}
                onChange={() => mudarCadencia(c)}
              />
              <span className="pdi-cadencia__textos">
                <span className="pdi-cadencia__nome">
                  {ROTULO_DA_CADENCIA[c]}
                </span>
                <span className="pdi-cadencia__qtd">
                  {contagens[c] !== undefined
                    ? plural(contagens[c]!, "conversa", "conversas")
                    : "—"}
                </span>
              </span>
            </label>
          ))}
          <div className="pdi-campo-grupo">
            <label htmlFor={`${base}-primeira`} className="pdi-rotulo">
              1ª conversa
            </label>
            <input
              id={`${base}-primeira`}
              type="date"
              className="pdi-campo"
              value={dados.primeiraConversa}
              aria-invalid={erroTres("primeiraConversa") ? true : undefined}
              onChange={(e) => {
                tocouPrimeira.current = true;
                setDados((x) => ({ ...x, primeiraConversa: e.target.value }));
              }}
            />
            {erroTres("primeiraConversa") ? (
              <p className="pdi-erro">{erroTres("primeiraConversa")}</p>
            ) : null}
          </div>
        </div>
        {semGestor ? (
          <p className="pdi-sem-gestor__linha" role="note">
            <IconeAviso tamanho={14} />
            <span>
              Sem gestor responsável, o PDI não tem conversas.{" "}
              <button
                type="button"
                className="pdi-link"
                onClick={() => irPara(0)}
              >
                Escolha um gestor na etapa 1
              </button>{" "}
              para ter a agenda.
            </span>
          </p>
        ) : agenda && agenda.length > 0 ? (
          <div
            className="pdi-agenda-previa"
            aria-label="Agenda prévia das conversas"
          >
            <p className="pdi-rotulo">Agenda prévia</p>
            <ol className="pdi-agenda-previa__lista">
              {agenda.map((dia, i) => (
                <li key={dia} className="pdi-agenda-previa__item">
                  <span className="pdi-agenda-previa__n">{i + 1}ª</span>
                  <span className="pdi-agenda-previa__dia">{diaEMes(dia)}</span>
                  <span className="pdi-agenda-previa__semana">
                    {diaDaSemanaCurto(dia)}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        ) : null}
      </SecaoDoCadastro>
      <SecaoDoCadastro
        titulo="Lembretes por e-mail"
        descricao="Dois dias antes de cada conversa."
      >
        <div className="pdi-lembretes">
          <span className="pdi-lembretes__interruptor">
            <button
              type="button"
              role="switch"
              aria-checked={false}
              aria-label="Lembrete por e-mail"
              aria-describedby={`${base}-lembrete-ajuda`}
              className="pdi-interruptor"
              disabled
            >
              <span className="pdi-interruptor__trilho" aria-hidden="true" />
            </button>
            <span>Enviar para</span>
          </span>
          {(["gestor", "colaborador", "rh"] as const).map((k) => (
            <label key={k} className="pdi-caixa">
              <input
                type="checkbox"
                // P3-01: sem gestor, o lembrete dele não se aplica.
                disabled={k === "gestor" && semGestor}
                checked={dados.lembretes[k] && !(k === "gestor" && semGestor)}
                onChange={(e) =>
                  setDados((x) => ({
                    ...x,
                    lembretes: { ...x.lembretes, [k]: e.target.checked },
                  }))
                }
              />
              {k === "gestor"
                ? "Gestor"
                : k === "colaborador"
                  ? primeiro
                  : "RH"}
            </label>
          ))}
        </div>
        <p id={`${base}-lembrete-ajuda`} className="pdi-ajuda">
          O lembrete automático, dois dias antes de cada conversa, chega numa
          próxima etapa do Evolli. A escolha fica gravada e já vale para o
          lembrete enviado pela lista de PDIs.
        </p>
      </SecaoDoCadastro>
    </>
  );

  // ---- etapa 4 ----
  const etapaQuatro = (
    <Revisao
      dados={dados}
      plano={plano}
      nome={nome}
      gestor={gestorEscolhido?.nome ?? null}
      cargo={cargoAlvo?.nome ?? null}
      cargoAtual={cargoAtual ?? pdi?.cargoAtual?.nome ?? null}
      agenda={semGestor ? [] : agenda}
      onEditar={(e) => irPara(e)}
    />
  );

  return (
    <>
      <CadastroEmEtapas
        className="pdi-assistente"
        tituloId={tituloId}
        titulo="Novo PDI"
        descricao="Plano de desenvolvimento individual. Fica em rascunho até você ativar."
        rotuloVoltar="Voltar"
        onVoltarDaPagina={onVoltar}
        iconeDoCabecalho={
          <span className="pdi-cabecalho-icone" aria-hidden="true">
            <IconeFormacao tamanho={20} />
          </span>
        }
        acaoDoCabecalho={
          <div className="pdi-cabecalho-acoes">
            {pdi?.acoes.includes("excluir") ? (
              <Button
                type="button"
                variant="subtle"
                disabled={ocupado}
                onClick={() => setJanela("excluir")}
              >
                <IconeRemover tamanho={16} />
                Excluir rascunho
              </Button>
            ) : null}
          </div>
        }
        // P2-12: "% · Salvar rascunho" à esquerda; Cancelar, Voltar e
        // Próxima à direita, em toda etapa. "Salvar como modelo" na revisão.
        acoesDoProgresso={
          <>
            <Button
              type="button"
              variant="subtle"
              disabled={ocupado}
              onClick={salvarRascunho}
            >
              Salvar rascunho
            </Button>
            {atual === 3 && totalDePontos(plano) > 0 ? (
              <Button
                type="button"
                variant="subtle"
                disabled={ocupado}
                onClick={() => setJanela("salvarModelo")}
              >
                <IconeModelo tamanho={16} />
                Salvar como modelo
              </Button>
            ) : null}
          </>
        }
        cancelarEmTodaEtapa
        etapas={ETAPAS}
        atual={atual}
        alcancada={alcancada}
        onIrParaEtapa={irPara}
        onSubmit={avancar}
        rotuloConcluir="Ativar PDI"
        rotuloDoProximo="Próxima etapa"
        ocupado={ocupado}
        rotuloDoFormulario="Novo PDI"
        // P3-15: sem nenhum ponto, a etapa 2 não avança (e diz por quê).
        principalDesabilitado={semPontosNaEtapaDois}
        resumoDoRodape={
          qtdPendencias > 0 ? (
            <span className="pdi-rodape-atencao" role="alert">
              <IconeAviso tamanho={14} />
              {qtdPendencias === 1
                ? "1 campo precisa de atenção"
                : `${qtdPendencias} campos precisam de atenção`}
            </span>
          ) : undefined
        }
        dicaDoRodape={
          semPontosNaEtapaDois && qtdPendencias === 0
            ? "Inclua pelo menos 1 ponto para seguir"
            : undefined
        }
        mensagem={
          mensagens.length > 0 ? (
            <div className="pdi-mensagens" role="alert">
              {mensagens.length > 0 ? (
                <ul>
                  {mensagens.map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
              ) : null}
              {vigente && mensagens.some((m) => m.includes("já tem um PDI")) ? (
                <button
                  type="button"
                  className="pdi-link"
                  onClick={() => onAbrirPdi(vigente.id)}
                >
                  Abrir o PDI em andamento
                </button>
              ) : null}
            </div>
          ) : undefined
        }
        paineis={[etapaUm, etapaDois, etapaTres, etapaQuatro]}
      />
      <EscolherModelo
        aberto={janela === "modelos"}
        modelos={modelos}
        atual={modeloId}
        onFechar={() => setJanela(null)}
        onEscolher={(id) => {
          setModeloId(id);
          setJanela(null);
        }}
      />
      <Dialog
        aberto={janela === "excluir"}
        titulo="Excluir este rascunho?"
        descricao="O rascunho e os anexos dele são apagados. Não dá para desfazer."
        onFechar={() => setJanela(null)}
        bloqueado={ocupado}
        destrutiva
        papel="alertdialog"
        rodape={
          <FormActions>
            <Button
              type="button"
              variant="secondary"
              data-acao-segura
              onClick={() => setJanela(null)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="primary"
              disabled={ocupado}
              onClick={excluirRascunho}
            >
              Excluir rascunho
            </Button>
          </FormActions>
        }
      >
        <dl
          className="pdi-resumo-janela"
          role="region"
          aria-label="Resumo do rascunho"
        >
          <div>
            <dt>PDI</dt>
            <dd>{dados.titulo.trim() || "PDI sem título"}</dd>
          </div>
          <div>
            <dt>Pessoa</dt>
            <dd>{nome || "—"}</dd>
          </div>
          <div>
            <dt>Plano</dt>
            <dd>{plural(totalDePontos(plano), "ponto", "pontos")}</dd>
          </div>
        </dl>
        <p className="pdi-ajuda">
          Só rascunhos podem ser excluídos. PDIs ativados são cancelados ou
          arquivados.
        </p>
      </Dialog>
      <SalvarComoModelo
        aberto={janela === "salvarModelo"}
        nomeSugerido={dados.titulo.trim() || "Modelo de PDI"}
        focoInicial={dados.foco}
        resumo={{
          pontos: totalDePontos(plano),
          entregaveis: plano.reduce(
            (s, c) =>
              s + c.pontos.reduce((t, p) => t + p.entregaveis.length, 0),
            0,
          ),
          meses: Math.min(
            24,
            Math.max(1, duracaoDoIntervalo(dados.inicio, dados.fim)),
          ),
          cadencia: dados.cadencia,
        }}
        onFechar={() => setJanela(null)}
        onSalvar={async ({ nome: nomeDoModelo, foco, publico }) => {
          const meses = Math.min(
            24,
            Math.max(1, duracaoDoIntervalo(dados.inicio, dados.fim)),
          );
          const criado = await servico.criarModeloDePdi({
            nome: nomeDoModelo,
            descricao: dados.descricao.trim() || null,
            tituloSugerido: dados.titulo.trim() || null,
            foco,
            publico,
            duracaoMeses: meses,
            cadencia: dados.cadencia,
            plano: planoParaModelo(plano, dados.inicio, meses),
          });
          setJanela(null);
          setAviso({
            id: Date.now(),
            titulo: "Modelo salvo",
            texto: `${criado.nome} já aparece nos modelos da empresa.`,
          });
        }}
      />
      <AvisoFlutuante aviso={aviso} onFechar={() => setAviso(null)} />
    </>
  );
}

// ---- pré-etapa: como começar ----------------------------------------------------

type ComoComecar = "zero" | "modelo";

const CAMINHOS: readonly {
  valor: ComoComecar;
  titulo: string;
  texto: string;
  marcadores: readonly string[];
}[] = [
  {
    valor: "zero",
    titulo: "Do zero",
    texto:
      "Você e o gestor montam o plano com as competências que importam para a pessoa.",
    marcadores: [
      "Categorias escolhidas por vocês",
      "Pontos e entregáveis do seu jeito",
      "Período e conversas definidos na etapa 3",
    ],
  },
  {
    valor: "modelo",
    titulo: "Usar um modelo",
    texto:
      "Parta de um plano pronto: categorias, pontos e entregáveis já vêm preenchidos e podem ser ajustados.",
    marcadores: [
      "Modelos do Evolli, prontos para usar",
      "Modelos criados pela sua empresa",
      "O PDI é uma cópia: mudar o modelo depois não o altera",
    ],
  },
];

/**
 * P2-03 — a pré-etapa "Como começar", no mesmo layout do assistente (a
 * trilha das 4 etapas à esquerda) com o selo "Antes da etapa 1": dois
 * cartões de escolha, a nota do rascunho e Cancelar / Continuar.
 */
function ComoComecarNovoPdi({
  tituloId,
  escolhaInicial,
  temModelos,
  onDoZero,
  onModelo,
  onVoltar,
}: {
  readonly tituloId: string;
  readonly escolhaInicial: ComoComecar;
  readonly temModelos: boolean;
  readonly onDoZero: () => void;
  readonly onModelo: () => void;
  readonly onVoltar: () => void;
}) {
  const base = useId();
  const titulo = useRef<HTMLHeadingElement | null>(null);
  const [escolha, setEscolha] = useState<ComoComecar>(escolhaInicial);
  useEffect(() => titulo.current?.focus(), []);
  return (
    <div className="cadastro-etapas pdi-assistente pdi-como-comecar">
      <header className="cadastro-etapas__cabecalho">
        <IconButton
          label="Voltar"
          icon={<IconeVoltar tamanho={18} />}
          className="cadastro-etapas__voltar"
          onClick={onVoltar}
        />
        <span className="pdi-cabecalho-icone" aria-hidden="true">
          <IconeFormacao tamanho={20} />
        </span>
        <div className="pdi-como-comecar__cabecalho">
          <h1
            id={tituloId}
            ref={titulo}
            tabIndex={-1}
            className="pdi-como-comecar__titulo"
          >
            Novo PDI
          </h1>
          <p className="pdi-como-comecar__texto">
            Plano de desenvolvimento individual. Fica em rascunho até você
            ativar.
          </p>
        </div>
      </header>
      <form
        className="cadastro-etapas__form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (escolha === "modelo") onModelo();
          else onDoZero();
        }}
      >
        <div className="cadastro-etapas__corpo">
          <nav
            className="cadastro-etapas__etapas"
            aria-label="Etapas do cadastro"
          >
            <p className="cadastro-etapas__etapas-rotulo" aria-hidden="true">
              Etapas
            </p>
            <ol className="cadastro-etapas__etapas-lista">
              {ETAPAS.map((e, indice) => (
                <li
                  key={e.titulo}
                  className="cadastro-etapas__etapa-item cadastro-etapas__etapa-item--pendente"
                >
                  <span className="cadastro-etapas__etapa-passo">
                    <span
                      className="cadastro-etapas__etapa-marcador"
                      aria-hidden="true"
                    >
                      {indice + 1}
                    </span>
                    <span className="cadastro-etapas__etapa-nome">
                      {e.titulo}
                      <span className="cadastro-etapas__etapa-sub">
                        {e.subtitulo}
                      </span>
                    </span>
                  </span>
                </li>
              ))}
            </ol>
          </nav>
          <div className="cadastro-etapas__conteudo">
            <section
              className="cadastro-etapas__etapa"
              aria-labelledby={`${base}-titulo`}
            >
              <header className="cadastro-etapas__etapa-cabecalho">
                <div className="cadastro-etapas__etapa-textos">
                  <h2
                    id={`${base}-titulo`}
                    className="cadastro-etapas__etapa-titulo"
                  >
                    Como você quer começar?
                  </h2>
                  <p className="cadastro-etapas__etapa-descricao">
                    Escolha o ponto de partida. Tudo pode ser ajustado nas
                    etapas seguintes.
                  </p>
                </div>
                <span className="cadastro-etapas__etapa-selo">
                  Antes da etapa 1
                </span>
              </header>
              <div
                className="pdi-comecar__opcoes"
                role="radiogroup"
                aria-labelledby={`${base}-titulo`}
              >
                {CAMINHOS.map((c) => {
                  const indisponivel = c.valor === "modelo" && !temModelos;
                  return (
                    <label
                      key={c.valor}
                      className={
                        escolha === c.valor
                          ? "pdi-opcao pdi-opcao--marcada"
                          : "pdi-opcao"
                      }
                      {...(indisponivel ? { "data-indisponivel": "" } : {})}
                    >
                      <input
                        type="radio"
                        className="pdi-opcao__radio"
                        name={`${base}-caminho`}
                        checked={escolha === c.valor}
                        disabled={indisponivel}
                        aria-describedby={`${base}-${c.valor}-texto`}
                        onChange={() => setEscolha(c.valor)}
                      />
                      <span className="pdi-opcao__icone" aria-hidden="true">
                        {c.valor === "zero" ? (
                          <IconeEditar tamanho={16} />
                        ) : (
                          <IconeModelo tamanho={16} />
                        )}
                      </span>
                      <span className="pdi-opcao__titulo">{c.titulo}</span>
                      <span
                        id={`${base}-${c.valor}-texto`}
                        className="pdi-opcao__texto"
                      >
                        {indisponivel
                          ? "Nenhum modelo disponível por enquanto."
                          : c.texto}
                      </span>
                      <ul className="pdi-opcao__marcadores">
                        {c.marcadores.map((m) => (
                          <li key={m}>
                            <IconeVisto tamanho={12} />
                            {m}
                          </li>
                        ))}
                      </ul>
                    </label>
                  );
                })}
              </div>
              <p className="pdi-comecar__nota">
                <IconeInformacao tamanho={14} />
                Nada é ativado agora: o PDI fica em rascunho até você ativar na
                última etapa.
              </p>
            </section>
          </div>
        </div>
        <div className="cadastro-etapas__rodape">
          <div className="cadastro-etapas__rodape-acoes pdi-comecar__rodape">
            <Button type="button" variant="subtle" onClick={onVoltar}>
              Cancelar
            </Button>
            <Button type="submit" variant="primary">
              Continuar
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}

// ---- salvar como modelo ---------------------------------------------------------

function SalvarComoModelo({
  aberto,
  nomeSugerido,
  focoInicial,
  resumo,
  onFechar,
  onSalvar,
}: {
  readonly aberto: boolean;
  readonly nomeSugerido: string;
  readonly focoInicial: FocoPdi | null;
  /** O quadro-resumo do que vira modelo. */
  readonly resumo: {
    readonly pontos: number;
    readonly entregaveis: number;
    readonly meses: number;
    readonly cadencia: CadenciaPdi;
  };
  readonly onFechar: () => void;
  readonly onSalvar: (m: {
    nome: string;
    foco: FocoPdi | null;
    publico: string | null;
  }) => Promise<void>;
}) {
  const base = useId();
  const [nome, setNome] = useState(nomeSugerido);
  const [foco, setFoco] = useState<FocoPdi | "">(focoInicial ?? "");
  const [publico, setPublico] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  useEffect(() => {
    if (aberto) {
      setNome(nomeSugerido);
      setFoco(focoInicial ?? "");
      setPublico("");
      setErro(null);
    }
  }, [aberto, nomeSugerido, focoInicial]);
  const salvar = async () => {
    const t = nome.trim();
    if (!t) {
      setErro("Dê um nome ao modelo.");
      document.getElementById(`${base}-nome`)?.focus();
      return;
    }
    setSalvando(true);
    setErro(null);
    try {
      await onSalvar({
        nome: t,
        foco: foco || null,
        publico: publico.trim() || null,
      });
    } catch (e) {
      setErro(
        e instanceof ErroDoPdi && e.status === 403
          ? "Só o RH e o DP criam modelos."
          : "Não foi possível salvar o modelo. Tente de novo.",
      );
    } finally {
      setSalvando(false);
    }
  };
  return (
    <Dialog
      aberto={aberto}
      titulo="Salvar como modelo"
      descricao="O plano, a duração e a cadência viram um modelo da empresa. Os prazos ficam relativos ao início (até o Nº mês). Este PDI não muda."
      onFechar={onFechar}
      bloqueado={salvando}
      rodape={
        <FormActions>
          <Button type="button" variant="secondary" onClick={onFechar}>
            Cancelar
          </Button>
          <Button
            type="button"
            variant="primary"
            disabled={salvando}
            onClick={() => void salvar()}
          >
            Salvar modelo
          </Button>
        </FormActions>
      }
    >
      <div className="pdi-salvar-modelo">
        <div className="pdi-campo-grupo">
          <label htmlFor={`${base}-nome`} className="pdi-rotulo">
            Nome do modelo
          </label>
          <input
            id={`${base}-nome`}
            className="pdi-campo"
            value={nome}
            maxLength={LIMITES.titulo}
            aria-invalid={erro ? true : undefined}
            aria-describedby={erro ? `${base}-erro` : undefined}
            onChange={(e) => setNome(e.target.value)}
          />
          {erro ? (
            <p id={`${base}-erro`} className="pdi-erro" role="alert">
              {erro}
            </p>
          ) : null}
        </div>
        <div className="pdi-salvar-modelo__linha">
          <div className="pdi-campo-grupo">
            <span id={`${base}-foco`} className="pdi-rotulo">
              Foco
            </span>
            <ListaDeEscolha
              aria-labelledby={`${base}-foco`}
              opcoes={[
                { valor: "", rotulo: "Sem foco definido" },
                ...FOCOS.map((f) => ({ valor: f, rotulo: ROTULO_DO_FOCO[f] })),
              ]}
              valor={foco}
              direcao="abaixo"
              onMudar={(v) => setFoco(v as FocoPdi | "")}
            />
          </div>
          <div className="pdi-campo-grupo">
            <label htmlFor={`${base}-publico`} className="pdi-rotulo">
              Público <span className="pdi-opcional">opcional</span>
            </label>
            <input
              id={`${base}-publico`}
              className="pdi-campo"
              value={publico}
              maxLength={200}
              placeholder="Ex.: analistas recém-promovidos"
              onChange={(e) => setPublico(e.target.value)}
            />
          </div>
        </div>
        <dl
          className="pdi-salvar-modelo__resumo"
          role="region"
          aria-label="Resumo do modelo"
        >
          <div>
            <dt>Plano</dt>
            <dd>
              {`${plural(resumo.pontos, "ponto", "pontos")} · ${plural(resumo.entregaveis, "entregável", "entregáveis")}`}
            </dd>
          </div>
          <div>
            <dt>Duração</dt>
            <dd>{plural(resumo.meses, "mês", "meses")}</dd>
          </div>
          <div>
            <dt>Conversas</dt>
            <dd>{ROTULO_DA_CADENCIA[resumo.cadencia]}</dd>
          </div>
        </dl>
      </div>
    </Dialog>
  );
}

// ---- revisão -----------------------------------------------------------------

function Revisao({
  dados,
  plano,
  nome,
  gestor,
  cargo,
  cargoAtual,
  agenda,
  onEditar,
}: {
  readonly dados: DadosDoFormulario;
  readonly plano: CategoriaLocal[];
  readonly nome: string;
  readonly gestor: string | null;
  readonly cargo: string | null;
  readonly cargoAtual: string | null;
  readonly agenda: Dia[] | null;
  readonly onEditar: (etapa: number) => void;
}) {
  const numeros = numeracao(plano);
  const comPontos = plano.filter((c) => c.pontos.length > 0);
  const meses =
    dados.inicio && dados.fim
      ? duracaoDoIntervalo(dados.inicio, dados.fim)
      : null;
  const datas = agenda ?? [];
  /** P3-01: sem gestor, sem conversas (e sem lembrete para o gestor). */
  const semConversas = gestor === null;
  const lembretes = [
    dados.lembretes.gestor && !semConversas ? "gestor" : null,
    dados.lembretes.colaborador ? primeiroNome(nome || "pessoa") : null,
    dados.lembretes.rh ? "RH" : null,
  ].filter(Boolean);
  return (
    <div className="pdi-revisao">
      <section className="pdi-revisao__cartao" aria-label="Dados do PDI">
        <header className="pdi-revisao__cabeca">
          <Avatar nome={nome || "?"} />
          <span className="pdi-revisao__textos">
            <span className="pdi-revisao__titulo">
              {dados.titulo || "PDI sem título"}
              <SeloDoEstado estado="rascunho" />
            </span>
            <span className="pdi-revisao__apoio">
              {cargoAtual ? `${nome} · ${cargoAtual}` : nome}
            </span>
          </span>
          <button
            type="button"
            className="pdi-link"
            onClick={() => onEditar(0)}
          >
            <IconeEditar tamanho={14} /> Editar
          </button>
        </header>
        <dl className="pdi-revisao__grade">
          <div>
            <dt>Gestor responsável</dt>
            <dd>
              {gestor ?? "Sem gestor"}
              {semConversas ? (
                <span className="pdi-dado__apoio">
                  o PDI fica sem conversas
                </span>
              ) : null}
            </dd>
          </div>
          <div>
            <dt>Período</dt>
            <dd>
              {dataCompleta(dados.inicio)} → {dataCompleta(dados.fim)}
              {meses ? (
                <span className="pdi-dado__apoio">
                  {plural(meses, "mês", "meses")}
                </span>
              ) : null}
            </dd>
          </div>
          <div>
            <dt>Foco</dt>
            <dd>
              {dados.foco ? ROTULO_DO_FOCO[dados.foco] : "—"}
              {cargo ? (
                <span className="pdi-dado__apoio">Cargo-alvo: {cargo}</span>
              ) : null}
            </dd>
          </div>
        </dl>
        {dados.descricao ? (
          <TextoFormatado
            texto={dados.descricao}
            className="pdi-revisao__descricao"
          />
        ) : null}
      </section>

      <section
        className="pdi-revisao__cartao"
        aria-label="Competências a desenvolver"
      >
        <header className="pdi-revisao__cabeca">
          <span className="pdi-revisao__textos">
            <span className="pdi-revisao__titulo">
              Competências a desenvolver
            </span>
            <span className="pdi-revisao__apoio">
              {plural(comPontos.length, "categoria", "categorias")} ·{" "}
              {plural(totalDePontos(plano), "ponto", "pontos")} ·{" "}
              {plural(totalDeEntregaveis(plano), "entregável", "entregáveis")}
            </span>
          </span>
          <button
            type="button"
            className="pdi-link"
            onClick={() => onEditar(1)}
          >
            <IconeEditar tamanho={14} /> Editar
          </button>
        </header>
        <div className="pdi-revisao__plano">
          {comPontos.map((c) => (
            <div key={c.chave} className="pdi-revisao__categoria">
              <p className="pdi-revisao__categoria-nome">
                <IconeDaCategoria chave={c.chavePadrao} />
                {c.nome}
                <span className="pdi-revisao__apoio">
                  {plural(c.pontos.length, "ponto", "pontos")} ·{" "}
                  {plural(
                    c.pontos.reduce((t, p) => t + p.entregaveis.length, 0),
                    "entregável",
                    "entregáveis",
                  )}
                </span>
              </p>
              {c.pontos.map((p) => (
                <div key={p.chave} className="pdi-revisao__ponto">
                  <p className="pdi-revisao__ponto-cabeca">
                    <span className="pdi-numero">{numeros.get(p.chave)}</span>
                    <span className="pdi-revisao__ponto-titulo">
                      {p.titulo}
                    </span>
                    <span className="pdi-ponto-cartao__prazo">
                      <IconeCalendario tamanho={14} />
                      {p.prazo ? `até ${dataCompleta(p.prazo)}` : "Sem prazo"}
                    </span>
                  </p>
                  <ul className="pdi-revisao__entregaveis">
                    {p.entregaveis.map((e) => (
                      <li key={e.chave}>
                        <span className="pdi-marcador" aria-hidden="true" />
                        <span>{e.titulo}</span>
                        <span className="pdi-peso">{e.peso}%</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          ))}
        </div>
      </section>

      <section className="pdi-revisao__cartao" aria-label="Acompanhamento">
        <header className="pdi-revisao__cabeca">
          <span className="pdi-revisao__textos">
            <span className="pdi-revisao__titulo">Acompanhamento</span>
            <span className="pdi-revisao__apoio">
              {gestor
                ? `Conduzido por ${gestor}, gestor responsável`
                : "Sem gestor responsável"}
            </span>
          </span>
          <button
            type="button"
            className="pdi-link"
            onClick={() => onEditar(2)}
          >
            <IconeEditar tamanho={14} /> Editar
          </button>
        </header>
        <dl className="pdi-revisao__grade">
          <div>
            <dt>Cadência</dt>
            <dd>
              {semConversas ? (
                "Sem conversas"
              ) : (
                <>
                  {ROTULO_DA_CADENCIA[dados.cadencia]}
                  {datas.length > 0
                    ? ` · ${plural(datas.length, "conversa", "conversas")}`
                    : ""}
                  <span className="pdi-dado__apoio">sempre em dia útil</span>
                </>
              )}
            </dd>
          </div>
          <div>
            <dt>Conversas</dt>
            <dd>
              {semConversas ? (
                "—"
              ) : (
                <>
                  {datas.length > 0
                    ? `${dataCompleta(datas[0]!)} → ${dataCompleta(datas[datas.length - 1]!)}`
                    : `a partir de ${dataCompleta(dados.primeiraConversa)}`}
                  <span className="pdi-dado__apoio">
                    a última encerra o PDI
                  </span>
                </>
              )}
            </dd>
          </div>
          <div>
            <dt>Lembretes por e-mail</dt>
            <dd>
              Desligados até a etapa do e-mail
              {lembretes.length > 0 ? (
                <span className="pdi-dado__apoio">
                  Gravados para: {lembretes.join(", ")}
                </span>
              ) : null}
            </dd>
          </div>
        </dl>
        <p className="pdi-revisao__nota">
          <IconeInformacao tamanho={14} />
          {semConversas
            ? "Ao ativar, o PDI passa para Em andamento, sem agenda de conversas."
            : "Ao ativar, o PDI passa para Em andamento e a agenda das conversas é criada."}
        </p>
      </section>
    </div>
  );
}

// ---- sucesso -----------------------------------------------------------------

function TelaDeSucesso({
  tituloId,
  pdi,
  hoje,
  onAbrir,
  onLista,
  onOutro,
}: {
  readonly tituloId: string;
  readonly pdi: PdiDetalhe;
  readonly hoje: Dia;
  readonly onAbrir: () => void;
  readonly onLista: () => void;
  readonly onOutro: () => void;
}) {
  const titulo = useRef<HTMLHeadingElement | null>(null);
  useEffect(() => titulo.current?.focus(), []);
  const primeiraConversa =
    pdi.conversas.find((c) => c.situacao !== "realizada") ?? pdi.conversas[0];
  const primeiroPrazo = pdi.proximaEntrega;
  /** P3-01: sem gestor responsável não há conversas nem quem as conduza. */
  const semGestor = pdi.gestorResponsavel === null;
  // Em ordem cronológica (o primeiro prazo pode vir antes da 1ª conversa).
  const datas = [
    primeiraConversa
      ? {
          chave: "conversa",
          data: primeiraConversa.data,
          icone: <IconeTempo tamanho={16} />,
          titulo: "1ª conversa",
          texto: `${pdi.gestorResponsavel?.nome ?? "O gestor"} registra o acompanhamento e confere o que foi entregue.`,
        }
      : null,
    primeiroPrazo
      ? {
          chave: "prazo",
          data: primeiroPrazo.prazo,
          icone: <IconeCalendario tamanho={16} />,
          titulo: "Primeiro prazo",
          texto:
            primeiroPrazo.prazo < hoje
              ? `“${primeiroPrazo.titulo}” já passou do prazo.`
              : `“${primeiroPrazo.titulo}” vence.`,
        }
      : null,
    pdi.fim
      ? {
          chave: "fim",
          data: pdi.fim,
          icone: <IconeEstrela tamanho={16} />,
          titulo: "Encerramento",
          texto: semGestor
            ? "Fim previsto do PDI."
            : "Última conversa e conclusão do PDI.",
        }
      : null,
  ]
    .filter((d): d is NonNullable<typeof d> => d !== null)
    .sort((x, y) => (x.data < y.data ? -1 : x.data > y.data ? 1 : 0));
  return (
    <div className="pdi-sucesso">
      <span className="pdi-sucesso__icone" aria-hidden="true">
        <IconeFormacao tamanho={28} />
      </span>
      <h1
        id={tituloId}
        ref={titulo}
        tabIndex={-1}
        className="pdi-sucesso__titulo"
      >
        PDI ativado
      </h1>
      <p className="pdi-sucesso__texto">
        “{pdi.titulo}” está em andamento para {pdi.colaborador.nome}.
      </p>
      <dl className="pdi-sucesso__resumo">
        <div className="pdi-sucesso__pessoa">
          <Avatar nome={pdi.colaborador.nome} />
          <span>
            <dt className="pdi-so-leitor">Colaborador</dt>
            <dd>{pdi.colaborador.nome}</dd>
          </span>
        </div>
        <div>
          <dt>Período</dt>
          <dd>
            {dataCompleta(pdi.inicio)} → {dataCompleta(pdi.fim)}
          </dd>
        </div>
        <div>
          <dt>Competências</dt>
          <dd>
            {plural(pdi.pontos, "ponto", "pontos")} ·{" "}
            {plural(pdi.entregaveis.total, "entregável", "entregáveis")}
          </dd>
        </div>
        <div>
          <dt>Conversas</dt>
          <dd>
            {semGestor
              ? "Sem conversas"
              : `${pdi.conversas.length}${
                  pdi.cadencia
                    ? ` · ${ROTULO_DA_CADENCIA[pdi.cadencia].toLowerCase()}`
                    : ""
                }`}
          </dd>
        </div>
      </dl>
      <p className="pdi-sucesso__aviso">
        <IconeInformacao tamanho={14} />
        {semGestor
          ? "O aviso por e-mail ao colaborador chega numa próxima etapa do Evolli. Sem gestor responsável, o PDI segue sem conversas."
          : "Os avisos por e-mail ao colaborador e ao gestor chegam numa próxima etapa do Evolli. Por enquanto, combine a primeira conversa diretamente."}
      </p>
      <section className="pdi-sucesso__datas" aria-label="Próximas datas">
        <h2 className="pdi-sucesso__subtitulo">Próximas datas</h2>
        <ul>
          {datas.map((d) => (
            <li key={d.chave}>
              <span className="pdi-sucesso__data">
                {d.chave === "fim" ? dataCompleta(d.data) : diaEMes(d.data)}
                <span>{diaDaSemanaCurto(d.data)}</span>
              </span>
              {d.icone}
              <span className="pdi-sucesso__evento">
                <strong>{d.titulo}</strong>
                <span>{d.texto}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>
      <div className="pdi-sucesso__acoes">
        <Button type="button" variant="secondary" onClick={onLista}>
          Voltar para a lista
        </Button>
        <Button type="button" variant="primary" onClick={onAbrir}>
          Abrir o PDI
        </Button>
      </div>
      <button type="button" className="pdi-link" onClick={onOutro}>
        Criar outro PDI
      </button>
    </div>
  );
}

// ---- escolher modelo ---------------------------------------------------------

export function EscolherModelo({
  aberto,
  modelos,
  atual,
  onFechar,
  onEscolher,
}: {
  readonly aberto: boolean;
  readonly modelos: readonly ResumoDoModelo[];
  readonly atual: string | null;
  readonly onFechar: () => void;
  readonly onEscolher: (id: string | null) => void;
}) {
  const [escolhido, setEscolhido] = useState<string | null>(atual);
  useEffect(() => {
    if (aberto) setEscolhido(atual);
  }, [aberto, atual]);
  const base = useId();
  return (
    <Dialog
      aberto={aberto}
      titulo="Escolher modelo"
      descricao="O modelo copia o plano, a duração e a cadência para este PDI. Mudar o modelo depois não altera o PDI."
      onFechar={onFechar}
      rodape={
        <FormActions>
          <Button type="button" variant="secondary" onClick={onFechar}>
            Cancelar
          </Button>
          <Button
            type="button"
            variant="primary"
            onClick={() => onEscolher(escolhido)}
          >
            Usar este
          </Button>
        </FormActions>
      }
    >
      <div
        className="pdi-modelos"
        role="radiogroup"
        aria-label="Modelos de PDI"
      >
        <label
          className={
            escolhido === null ? "pdi-modelo pdi-modelo--marcado" : "pdi-modelo"
          }
        >
          <input
            type="radio"
            name={`${base}-modelo`}
            checked={escolhido === null}
            onChange={() => setEscolhido(null)}
          />
          <span className="pdi-modelo__textos">
            <span className="pdi-modelo__nome">Do zero</span>
            <span className="pdi-modelo__apoio">Começa em branco</span>
          </span>
        </label>
        {modelos.map((m) => (
          <label
            key={m.id}
            className={
              escolhido === m.id
                ? "pdi-modelo pdi-modelo--marcado"
                : "pdi-modelo"
            }
          >
            <input
              type="radio"
              name={`${base}-modelo`}
              checked={escolhido === m.id}
              onChange={() => setEscolhido(m.id)}
            />
            <span className="pdi-modelo__textos">
              <span className="pdi-modelo__nome">
                {m.nome}
                <span className="pdi-modelo__origem">
                  {m.origem === "sistema" ? "Do Evolli" : "Da empresa"}
                </span>
              </span>
              <span className="pdi-modelo__apoio">
                {plural(m.duracaoMeses, "mês", "meses")} ·{" "}
                {plural(m.pontos, "ponto", "pontos")} ·{" "}
                {plural(m.entregaveis, "entregável", "entregáveis")}
              </span>
            </span>
          </label>
        ))}
      </div>
    </Dialog>
  );
}

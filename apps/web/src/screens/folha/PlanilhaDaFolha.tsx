/**
 * T258 (paridade, entrega 3) — a planilha da folha: pessoas × colunas,
 * agrupadas (ganhos, adicionais, descontos, custo da empresa) com o total de
 * cada grupo e o líquido. Edição como numa planilha: clique ou digite para
 * editar, na célula ou na barra de cima; Enter, Tab e setas confirmam e
 * abrem a próxima; Esc cancela; Delete zera; Ctrl+Z desfaz (o INSS e o IRRF
 * calculados voltam a ser calculados). Cada célula grava sozinha, com o valor
 * que a pessoa viu: se outra pessoa mudou antes, só aquela célula espera e a
 * tela pergunta o que fazer; as outras são gravadas.
 * O que ainda não foi gravado fica só nesta aba do navegador.
 */
import {
  type KeyboardEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  type CelulaDaPlanilha,
  type ClienteDaFolha,
  type CodigoDeInconsistencia,
  type ConflitoDeCelula,
  ErroDaFolha,
  type GrupoDaColuna,
  type LinhaDaPlanilha,
  type PlanilhaDaFolha as Planilha,
  type RubricaDaFolha,
} from "../../api/folhaClient";
import { useEdicaoEmAndamento } from "../../app/edicoesPendentes";
import { Button, StatusBadge } from "../../components";
import { formatarCentavos } from "../../format/moeda";
import { useSombraDaRolagem } from "./sombraDaRolagem";
import { plural } from "../../format/plural";
import {
  IconeAviso,
  IconeBuscar,
  IconeCalculadora,
  IconeFechar,
  IconeFiltrar,
  IconeMaisAcoes,
  IconePerfil,
  IconePlanilha,
  IconeRemover,
} from "../../ui/icones";
import { Esqueleto } from "../../ui/movimento";
import { GRUPOS_DA_COLUNA } from "./colunasDaFolha";
import { type ItemDoMenu, MenuDaFolha } from "./comunsDaFolha";
import { iniciais } from "./regrasDaPessoa";
import {
  type AntesDaCelula,
  type Atalho,
  type Fila,
  type PassoDeDesfazer,
  chaveDaCelula,
  comoEstava,
  confirmarEnviados,
  cpfDaBusca,
  ehEncargo,
  empilhar,
  enfileirar,
  erroDaCelula,
  type Filtros,
  SEM_FILTROS,
  filtrarLinhas,
  formatarQuantidade,
  guardarFila,
  lerFila,
  lerValorDaCelula,
  proximoEnvio,
  quantosFiltros,
  rebasear,
  semEstas,
  textoParaEditar,
  totaisDaLinha,
  valorEfetivo,
} from "./regrasDaPlanilha";
import {
  GavetaDeFiltros,
  JanelaDeAplicar,
  JanelaDeRemover,
} from "./JanelasDaPlanilha";
import { CONFERENCIA, mensagemDoErro, textoDoCalculo } from "./textosDaFolha";
import type { Avisar } from "./comunsDaFolha";

type Estado =
  | "salvo"
  | "salvando"
  | "sem_conexao"
  | "erro"
  | "recusada"
  | "conflito"
  | "travada";

/** O que o cabeçalho da folha mostra sobre a gravação. */
export interface EstadoDaPlanilha {
  readonly estado: Estado;
  readonly pendentes: number;
  /** Quando gravou por último nesta visita (ms), ou `null`. */
  readonly salvoEm: number | null;
  /** A versão da folha depois do que se gravou aqui. */
  readonly versao: number;
  readonly leitura: boolean;
}

/** A ordem dos grupos na planilha: o que soma, o que desconta, os extras. */
const ORDEM_DOS_GRUPOS: readonly GrupoDaColuna[] = [
  "ganhos",
  "descontos",
  "adicionais",
  "empresa",
];

/** Quem entra no cálculo de conferência (estágio: só IRRF). */
export const CALCULAVEIS: readonly string[] = [
  "clt",
  "aprendiz",
  "temporario",
  "part_time",
  "trainee",
  "estagio",
];

interface Selecao {
  readonly linha: string;
  readonly coluna: string;
}

const ROTULO_DO_TOTAL: Record<string, string> = {
  ganhos: "Total ganhos",
  adicionais: "Total adicionais",
  descontos: "Total descontos",
  empresa: "Custo empresa",
};

const TEXTO_DO_BLOQUEIO: Record<string, string> = {
  automatica:
    "Vem do cadastro, de Benefícios ou de Férias e ausências · ajuste na tela da pessoa",
  varios: "Mais de um lançamento · ajuste na tela da pessoa",
  coluna: "Preenchida pela integração · não se digita",
  somente_leitura: "Somente leitura",
};

function quando(iso: string): string {
  const d = new Date(iso);
  const hoje = new Date();
  const hora = d.toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });
  return d.toDateString() === hoje.toDateString()
    ? `hoje ${hora}`
    : `${d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} ${hora}`;
}

/** "Ana · Plano de saúde: o valor vem do cadastro…", para o que não gravou. */
function textoDasPresas(
  presas: readonly ConflitoDeCelula[],
  dados: Planilha | null,
): string {
  const primeira = presas[0]!;
  const nome = dados?.linhas.find(
    (l) => l.folhaPessoaId === primeira.folhaPessoaId,
  )?.nome;
  const coluna = dados?.colunas.find((c) => c.id === primeira.rubricaId)?.nome;
  const onde = [nome, coluna].filter(Boolean).join(" · ");
  const porque =
    primeira.motivo === "removido"
      ? "a pessoa saiu desta folha"
      : "a célula não aceita mais valor digitado";
  const mais =
    presas.length > 1
      ? ` (e mais ${plural(presas.length - 1, "célula", "células")})`
      : "";
  return `${onde ? `${onde}${mais}: ` : ""}${porque}. Esse valor não foi salvo.`;
}

/** O campo de digitar: com clique, Enter ou Tab, o texto vem marcado. */
function Editor({
  rotulo,
  valor,
  erro,
  marcar,
  onMudar,
  onTecla,
  onSair,
}: {
  readonly rotulo: string;
  readonly valor: string;
  readonly erro: string | null;
  readonly marcar: boolean;
  readonly onMudar: (t: string) => void;
  readonly onTecla: (e: KeyboardEvent<HTMLInputElement>) => void;
  readonly onSair: () => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    // Quem traz a célula para a vista é a grade; o foco não rola de novo.
    ref.current?.focus({ preventScroll: true });
    if (marcar) ref.current?.select();
    // Só ao abrir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <input
      ref={ref}
      className="folha__editor"
      aria-label={rotulo}
      aria-invalid={erro ? true : undefined}
      title={erro ?? undefined}
      inputMode="decimal"
      value={valor}
      onChange={(e) => onMudar(e.target.value)}
      onKeyDown={onTecla}
      onBlur={onSair}
      onClick={(e) => e.stopPropagation()}
    />
  );
}

function textoDaCelula(c: RubricaDaFolha, centavos: number): string {
  if (c.formato === "quantidade") return formatarQuantidade(centavos);
  return formatarCentavos(centavos);
}

export function PlanilhaDaFolha({
  cliente,
  folhaId,
  versao,
  atalho,
  onAtalho: setAtalho,
  codigo,
  onCodigo,
  onAbrirPessoa,
  onSalvo,
  onEstado,
  onAviso,
  onCalcular,
  onColunas,
  onIncluir,
  foraDaFolha,
}: {
  readonly cliente: ClienteDaFolha;
  readonly folhaId: string;
  /** Versão da folha na tela de cima: se passou da nossa, recarrega. */
  readonly versao: number;
  /** Atalho do filtro (a conferência também filtra por ele). */
  readonly atalho: Atalho;
  readonly onAtalho: (a: Atalho) => void;
  /** Só quem tem este item da conferência (`null`: sem esse filtro). */
  readonly codigo: CodigoDeInconsistencia | null;
  readonly onCodigo: (c: CodigoDeInconsistencia | null) => void;
  readonly onAbrirPessoa: (folhaPessoaId: string) => void;
  /** Depois de gravar (para a folha atualizar totais e conferência). */
  readonly onSalvo: () => void;
  readonly onEstado: (e: EstadoDaPlanilha) => void;
  readonly onAviso: Avisar;
  /** Calcular a folha toda (`null`: sem permissão ou fora de preparação). */
  readonly onCalcular: (() => void) | null;
  readonly onColunas: () => void;
  readonly onIncluir: () => void;
  /** Quantos ativos podem entrar e não estão na folha. */
  readonly foraDaFolha: number;
}) {
  const [dados, setDados] = useState<Planilha | null>(null);
  const [falhou, setFalhou] = useState<string | null>(null);
  const [fila, setFilaEstado] = useState<Fila>(() => lerFila(folhaId));
  const filaRef = useRef<Fila>(fila);
  const [estado, setEstado] = useState<Estado>("salvo");
  const dadosRef = useRef<Planilha | null>(null);
  dadosRef.current = dados;
  // Só a última leitura vale: a que demorou não volta a tela para trás.
  const leitura = useRef(0);
  const [enviando, setEnviando] = useState(false);
  const enviandoRef = useRef(false);
  const [conflitos, setConflitosEstado] = useState<readonly ConflitoDeCelula[]>(
    [],
  );
  const conflitosRef = useRef<readonly ConflitoDeCelula[]>([]);
  const setConflitos = useCallback((c: readonly ConflitoDeCelula[]) => {
    conflitosRef.current = c;
    setConflitosEstado(c);
  }, []);
  const [mensagem, setMensagem] = useState<string | null>(null);
  const [sel, setSel] = useState<Selecao | null>(null);
  const [editando, setEditandoTexto] = useState<string | null>(null);
  // Onde se digita: na célula ou na barra de cima.
  const [naBarra, setNaBarra] = useState(false);
  const [erroDoEditor, setErroDoEditor] = useState<string | null>(null);
  const setEditando = useCallback((t: string | null, barra = false) => {
    setEditandoTexto(t);
    setNaBarra(t !== null && barra);
    setErroDoEditor(null);
  }, []);
  // Abrir com clique, Enter ou Tab marca o texto todo; digitando, não.
  const marcarTexto = useRef(false);
  const [pilha, setPilha] = useState<readonly PassoDeDesfazer[]>([]);
  const [filtros, setFiltros] = useState<Filtros>(SEM_FILTROS);
  const [filtrando, setFiltrando] = useState(false);
  const [marcadas, setMarcadas] = useState<ReadonlySet<string>>(new Set());
  const [janela, setJanela] = useState<
    | { readonly tipo: "remover"; readonly ids: readonly string[] }
    | { readonly tipo: "aplicar"; readonly ids: readonly string[] }
    | null
  >(null);
  const [agindo, setAgindo] = useState(false);
  const [salvoEm, setSalvoEm] = useState<number | null>(null);
  const [busca, setBusca] = useState("");
  const [doCpf, setDoCpf] = useState<ReadonlySet<string> | null>(null);
  const [porPagina, setPorPagina] = useState(50);
  const [pagina, setPagina] = useState(0);
  const gradeRef = useRef<HTMLDivElement | null>(null);
  const [grade, setGrade] = useState<HTMLDivElement | null>(null);
  const guardarGrade = useCallback((no: HTMLDivElement | null) => {
    gradeRef.current = no;
    setGrade(no);
  }, []);
  useSombraDaRolagem(grade);
  const tentarDeNovo = useRef<number | null>(null);

  const setFila = useCallback(
    (f: Fila) => {
      filaRef.current = f;
      setFilaEstado(f);
      guardarFila(folhaId, f);
    },
    [folhaId],
  );

  const carregar = useCallback(async () => {
    const minha = ++leitura.current;
    try {
      const p = await cliente.planilha(folhaId);
      if (minha !== leitura.current) return;
      setFalhou(null);
      // Gravou no meio da leitura: a resposta já está velha.
      setDados((d) => (d && d.versao > p.versao ? d : p));
    } catch (e) {
      if (minha === leitura.current)
        setFalhou(mensagemDoErro(e, "Não foi possível carregar a planilha."));
    }
  }, [cliente, folhaId]);

  // CPF inteiro na busca: o servidor diz quem é (o CPF não vem na planilha).
  const cpf = cpfDaBusca(busca);
  useEffect(() => {
    setDoCpf(null);
    if (cpf === null) return undefined;
    let vivo = true;
    cliente
      .pessoasPorCpf(folhaId, cpf)
      .then((r) => {
        if (vivo) setDoCpf(new Set(r.folhaPessoaIds));
      })
      .catch(() => {
        if (vivo) setDoCpf(new Set());
      });
    return () => {
      vivo = false;
    };
  }, [cliente, folhaId, cpf]);

  // Veio da conferência: só quem tem aquele item, sem outro recorte.
  useEffect(() => {
    if (codigo === null) return;
    setBusca("");
    setFiltros(SEM_FILTROS);
    setPagina(0);
  }, [codigo]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  // Outra ação mudou a folha (incluir pessoas, mandar para conferência…).
  const versaoVista = dados?.versao;
  useEffect(() => {
    if (
      versaoVista !== undefined &&
      versao > versaoVista &&
      filaRef.current.size === 0 &&
      !enviandoRef.current
    )
      void carregar();
  }, [versao, versaoVista, carregar]);

  useEdicaoEmAndamento("Planilha da folha", {
    pendente: fila.size > 0,
    salvando: enviando,
    aviso:
      "O que falta salvar fica guardado nesta aba e é enviado quando você voltar a esta folha.",
  });

  // Sair da página com alteração não gravada pede confirmação.
  useEffect(() => {
    if (fila.size === 0) return;
    const aviso = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", aviso);
    return () => window.removeEventListener("beforeunload", aviso);
  }, [fila.size]);

  const enviar = useCallback(
    async (forcar = false) => {
      if (enviandoRef.current) return;
      const itens = proximoEnvio(filaRef.current, conflitosRef.current);
      if (itens.length === 0) {
        setEstado(conflitosRef.current.length > 0 ? "conflito" : "salvo");
        return;
      }
      if (tentarDeNovo.current !== null) {
        window.clearTimeout(tentarDeNovo.current);
        tentarDeNovo.current = null;
      }
      enviandoRef.current = true;
      setEnviando(true);
      setEstado("salvando");
      let deNovo = false;
      try {
        const r = await cliente.gravarCelulas(folhaId, {
          celulas: itens,
          ...(forcar ? { forcar: true } : {}),
        });
        const chave = (c: { folhaPessoaId: string; rubricaId: string }) =>
          chaveDaCelula(c.folhaPessoaId, c.rubricaId);
        const recusadas = new Set(r.conflitos.map(chave));
        // As que não aceitam mais valor saem da fila, com o porquê.
        const presas = r.conflitos.filter((c) => c.motivo !== "mudou");
        const esperam = r.conflitos.filter((c) => c.motivo === "mudou");
        const novos = [
          ...conflitosRef.current.filter(
            (c) => !recusadas.has(chave(c)) && filaRef.current.has(chave(c)),
          ),
          ...esperam,
        ];
        setConflitos(novos);
        setMensagem(
          presas.length > 0 ? textoDasPresas(presas, dadosRef.current) : null,
        );
        setFila(
          semEstas(
            confirmarEnviados(
              filaRef.current,
              itens.filter((i) => !recusadas.has(chave(i))),
            ),
            presas,
          ),
        );
        const vista = dadosRef.current?.versao;
        // Outra pessoa também gravou: busca a folha inteira de novo.
        const pulou =
          presas.length > 0 ||
          (r.versao !== null && vista !== undefined && r.versao > vista + 1);
        if (r.gravadas > 0) leitura.current += 1;
        setDados((d) =>
          d
            ? {
                ...d,
                versao: r.versao ?? d.versao,
                linhas: d.linhas.map(
                  (l) =>
                    r.linhas.find((n) => n.folhaPessoaId === l.folhaPessoaId) ??
                    l,
                ),
              }
            : d,
        );
        if (r.gravadas > 0) setSalvoEm(Date.now());
        onSalvo();
        if (pulou) void carregar();
        deNovo = proximoEnvio(filaRef.current, novos).length > 0;
        setEstado(novos.length > 0 ? "conflito" : "salvo");
      } catch (e) {
        if (e instanceof ErroDaFolha) {
          if (e.codigo === "folha_travada") {
            setEstado("travada");
            return;
          }
          // Recusa do que foi digitado: repetir não adianta.
          if (e.status >= 400 && e.status < 500 && e.status !== 408) {
            setMensagem(mensagemDoErro(e, "Não foi possível gravar."));
            setEstado("recusada");
            return;
          }
          setEstado("erro");
          tentarDeNovo.current = window.setTimeout(() => void enviar(), 20_000);
        } else {
          setEstado("sem_conexao");
          tentarDeNovo.current = window.setTimeout(() => void enviar(), 10_000);
        }
      } finally {
        enviandoRef.current = false;
        setEnviando(false);
      }
      if (deNovo) void enviar();
    },
    [carregar, cliente, folhaId, onSalvo, setConflitos, setFila],
  );

  // O que ficou na aba (recarregou a página) volta a ser enviado.
  useEffect(() => {
    if (dados && filaRef.current.size > 0 && estado === "salvo") void enviar();
    // Só na primeira carga.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dados === null]);

  useEffect(() => {
    const voltou = () => void enviar();
    window.addEventListener("online", voltou);
    return () => {
      window.removeEventListener("online", voltou);
      if (tentarDeNovo.current !== null)
        window.clearTimeout(tentarDeNovo.current);
    };
  }, [enviar]);

  const colunas = useMemo(
    () =>
      ORDEM_DOS_GRUPOS.flatMap((g) =>
        (dados?.colunas ?? []).filter((c) => c.grupo === g),
      ),
    [dados],
  );
  const editar = !!dados?.permissoes.editar;
  const carregada = dados !== null;
  useEffect(() => {
    if (carregada)
      onEstado({
        estado,
        pendentes: fila.size,
        salvoEm,
        versao: versaoVista ?? 0,
        leitura: !editar,
      });
  }, [carregada, editar, estado, fila.size, onEstado, salvoEm, versaoVista]);
  const linhas = useMemo(() => dados?.linhas ?? [], [dados]);
  const filtradas = useMemo(
    () => filtrarLinhas(linhas, { atalho, filtros, busca, codigo, doCpf }),
    [linhas, atalho, filtros, busca, codigo, doCpf],
  );
  const totalDePaginas = Math.max(1, Math.ceil(filtradas.length / porPagina));
  const paginaAtual = Math.min(pagina, totalDePaginas - 1);
  const daPagina = filtradas.slice(
    paginaAtual * porPagina,
    (paginaAtual + 1) * porPagina,
  );
  const grupos = ORDEM_DOS_GRUPOS.map((id) => ({
    ...GRUPOS_DA_COLUNA.find((g) => g.id === id)!,
    colunas: colunas.filter((c) => c.grupo === id),
  })).filter((g) => g.id !== "empresa" || g.colunas.length > 0);
  // Quem saiu da folha não fica marcado.
  const selecionadas = linhas.filter((l) => marcadas.has(l.folhaPessoaId));
  const idsDaPagina = daPagina.map((l) => l.folhaPessoaId);
  const marcadasNaPagina = idsDaPagina.filter((id) => marcadas.has(id)).length;
  // Andar só pelas colunas que se digitam (em leitura, por todas).
  const navegaveis = colunas.filter((c) =>
    editar ? c.editavel && !(c.sistema && c.automatica) : true,
  );

  const celula = (
    l: LinhaDaPlanilha,
    rubricaId: string,
  ): CelulaDaPlanilha | undefined => l.celulas[rubricaId];
  const valor = (l: LinhaDaPlanilha, rubricaId: string) =>
    valorEfetivo(fila, l, rubricaId);
  const totaisDe = (l: LinhaDaPlanilha) =>
    totaisDaLinha(colunas, (id) => valor(l, id));

  const totaisDaFolha = useMemo(() => {
    const porColuna: Record<string, number> = {};
    const porGrupo: Record<string, number> = {
      ganhos: 0,
      adicionais: 0,
      descontos: 0,
      empresa: 0,
    };
    let liquido = 0;
    for (const l of linhas) {
      for (const c of colunas)
        porColuna[c.id] = (porColuna[c.id] ?? 0) + valorEfetivo(fila, l, c.id);
      const t = totaisDaLinha(colunas, (id) => valorEfetivo(fila, l, id));
      for (const g of Object.keys(porGrupo))
        porGrupo[g]! += t.porGrupo[g as keyof typeof t.porGrupo];
      liquido += t.liquido;
    }
    return { porColuna, porGrupo, liquido };
  }, [linhas, colunas, fila]);

  const linhaSel = sel
    ? linhas.find((l) => l.folhaPessoaId === sel.linha)
    : undefined;
  const colunaSel = sel ? colunas.find((c) => c.id === sel.coluna) : undefined;
  const celulaSel =
    linhaSel && colunaSel ? celula(linhaSel, colunaSel.id) : undefined;

  // A célula ativa fica sempre à vista (fora das colunas fixas).
  useEffect(() => {
    gradeRef.current
      ?.querySelector(".folha__celula--ativa")
      ?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [sel]);

  // A pessoa saiu da página ou do filtro: a célula dela deixa de ser a ativa.
  const selVisivel =
    sel === null || daPagina.some((l) => l.folhaPessoaId === sel.linha);
  useEffect(() => {
    if (selVisivel) return;
    setSel(null);
    setEditando(null);
  }, [selVisivel, setEditando]);

  const [usando, setUsando] = useState(false);
  /** Troca o valor lançado pelo cálculo de conferência, a pedido. */
  async function usarCalculo(
    l: LinhaDaPlanilha,
    rubricaId: string,
    desfazendo = false,
  ) {
    if (!dados || usando) return;
    const coluna = colunas.find((c) => c.id === rubricaId);
    const passo: PassoDeDesfazer | null =
      coluna && !desfazendo
        ? {
            folhaPessoaId: l.folhaPessoaId,
            rubricaId,
            antes: valor(l, rubricaId),
            como: comoEstava(coluna, celula(l, rubricaId), undefined),
          }
        : null;
    setUsando(true);
    try {
      await cliente.calcular(folhaId, {
        versao: dados.versao,
        folhaPessoaIds: [l.folhaPessoaId],
        usar: [{ folhaPessoaId: l.folhaPessoaId, rubricaId }],
      });
      if (passo) setPilha((p) => empilhar(p, passo));
      setMensagem(
        desfazendo
          ? "O cálculo de conferência voltou."
          : "Valor trocado pelo cálculo de conferência.",
      );
      await carregar();
      onSalvo();
    } catch (e) {
      setMensagem(mensagemDoErro(e, "Não foi possível usar o cálculo."));
      void carregar();
    } finally {
      setUsando(false);
    }
  }

  const alternar = (ids: readonly string[], marcar: boolean) =>
    setMarcadas((m) => {
      const novo = new Set(m);
      for (const id of ids) {
        if (marcar) novo.add(id);
        else novo.delete(id);
      }
      return novo;
    });

  /** INSS e IRRF de conferência só destas pessoas. */
  async function recalcular(ids: readonly string[]) {
    if (!dados || agindo) return;
    setAgindo(true);
    try {
      const r = await cliente.calcular(folhaId, {
        versao: dados.versao,
        folhaPessoaIds: ids,
      });
      onAviso(textoDoCalculo(r));
      setMarcadas(new Set());
    } catch (e) {
      onAviso(mensagemDoErro(e, "Não foi possível calcular."), "erro");
    } finally {
      setAgindo(false);
      await carregar();
      onSalvo();
    }
  }

  /** Tira as pessoas desta competência, de uma vez (cada uma na trilha). */
  async function remover(ids: readonly string[]) {
    if (!dados || agindo) return;
    setAgindo(true);
    try {
      await cliente.removerPessoas(folhaId, dados.versao, ids, null);
      onAviso(
        `${plural(ids.length, "pessoa tirada", "pessoas tiradas")} desta folha`,
      );
    } catch (e) {
      onAviso(mensagemDoErro(e, "Não foi possível tirar da folha."), "erro");
    } finally {
      setAgindo(false);
      setJanela(null);
      setMarcadas(new Set());
      setSel(null);
      await carregar();
      onSalvo();
    }
  }

  /** O mesmo valor numa coluna, para quem está marcado. */
  function aplicar(ids: readonly string[], rubricaId: string, novo: number) {
    let quantas = 0;
    let f = filaRef.current;
    const coluna = colunas.find((c) => c.id === rubricaId);
    for (const l of linhas) {
      const c = celula(l, rubricaId);
      if (!ids.includes(l.folhaPessoaId) || !c?.editavel) continue;
      quantas += 1;
      f = enfileirar(
        f,
        {
          folhaPessoaId: l.folhaPessoaId,
          rubricaId,
          de: c.centavos,
          para: novo,
        },
        coluna !== undefined && ehEncargo(coluna) && c.quantos === 0,
      );
    }
    setFila(f);
    setJanela(null);
    setMarcadas(new Set());
    onAviso(`Valor aplicado para ${plural(quantas, "pessoa", "pessoas")}`);
    window.setTimeout(() => void enviar(), 0);
  }

  function focarGrade() {
    window.setTimeout(() => gradeRef.current?.focus(), 0);
  }

  function definir(
    l: LinhaDaPlanilha,
    rubricaId: string,
    novo: number,
    desfazendo: AntesDaCelula | null = null,
  ) {
    const c = celula(l, rubricaId);
    const coluna = colunas.find((x) => x.id === rubricaId);
    if (!c?.editavel || !coluna) return;
    const pendente = filaRef.current.get(
      chaveDaCelula(l.folhaPessoaId, rubricaId),
    );
    const atual = valor(l, rubricaId);
    const como = comoEstava(coluna, c, pendente);
    // Zero num INSS/IRRF vazio é um valor; o resto igual não muda nada.
    const vazio = desfazendo === "vazio";
    if (novo === atual && (vazio ? como === "vazio" : como !== "vazio")) return;
    if (!ehEncargo(coluna) && novo === atual) return;
    if (desfazendo === null) {
      const passo = {
        folhaPessoaId: l.folhaPessoaId,
        rubricaId,
        antes: atual,
        como,
      };
      setPilha((p) => empilhar(p, passo));
      const antes = totaisDe(l).liquido;
      const depois = totaisDaLinha(colunas, (id) =>
        id === rubricaId ? novo : valor(l, id),
      ).liquido;
      if (antes !== depois)
        onAviso(
          `${l.nome}: líquido passou para ${formatarCentavos(depois)}`,
          "sucesso",
          undefined,
          {
            rotulo: "Desfazer",
            onClick: () => desfazerRef.current(),
          },
        );
    }
    const visto = pendente?.de ?? c.centavos;
    setFila(
      enfileirar(
        filaRef.current,
        {
          folhaPessoaId: l.folhaPessoaId,
          rubricaId,
          de: visto,
          para: novo,
          ...(vazio ? { vazio: true } : {}),
        },
        // Voltar ao que o servidor tem tira da fila; vazio ↔ zero, não.
        ehEncargo(coluna) && (c.quantos === 0) !== vazio,
      ),
    );
    window.setTimeout(() => void enviar(), 0);
  }

  async function desfazer() {
    const passo = pilha.at(-1);
    if (!passo) return;
    const l = linhas.find((x) => x.folhaPessoaId === passo.folhaPessoaId);
    if (!l) {
      setPilha((p) => p.slice(0, -1));
      return;
    }
    if (passo.como !== "calculado") {
      setPilha((p) => p.slice(0, -1));
      definir(l, passo.rubricaId, passo.antes, passo.como);
      return;
    }
    // O calculado volta pelo cálculo, depois de tudo gravado.
    if (filaRef.current.size > 0 || enviandoRef.current) {
      setMensagem("Espere salvar para desfazer o INSS ou o IRRF.");
      return;
    }
    setPilha((p) => p.slice(0, -1));
    await usarCalculo(l, passo.rubricaId, true);
  }
  const desfazerRef = useRef<() => void>(() => undefined);
  desfazerRef.current = () => void desfazer();

  /** Grava o que se digitou; `false`: não dá, e o editor fica aberto. */
  function confirmarEdicao(aoSair = false): boolean {
    if (editando === null || !linhaSel || !colunaSel) return true;
    const erro = erroDaCelula(editando);
    if (erro !== null) {
      if (aoSair) {
        setEditando(null);
        setMensagem(
          `${linhaSel.nome} · ${colunaSel.nome}: ${erro} Nada mudou.`,
        );
        return true;
      }
      setErroDoEditor(erro);
      return false;
    }
    const abriu = textoParaEditar(valor(linhaSel, colunaSel.id));
    const texto = editando;
    setEditando(null);
    // Abriu e saiu sem mexer: nada a gravar.
    if (texto.trim() === abriu) return true;
    definir(linhaSel, colunaSel.id, lerValorDaCelula(texto)!);
    return true;
  }

  /** A célula ao lado (`null`: sem seleção). */
  function vizinha(dLinha: number, dColuna: number, quebrar = false) {
    if (!sel || daPagina.length === 0 || navegaveis.length === 0) return null;
    let i = daPagina.findIndex((l) => l.folhaPessoaId === sel.linha);
    let j = navegaveis.findIndex((c) => c.id === sel.coluna);
    if (i < 0) i = 0;
    if (j < 0) j = 0;
    j += dColuna;
    if (quebrar && j >= navegaveis.length) {
      j = 0;
      i += 1;
    } else if (quebrar && j < 0) {
      j = navegaveis.length - 1;
      i -= 1;
    }
    i = Math.max(0, Math.min(daPagina.length - 1, i + dLinha));
    j = Math.max(0, Math.min(navegaveis.length - 1, j));
    return { linha: daPagina[i]!, coluna: navegaveis[j]! };
  }

  function mover(dLinha: number, dColuna: number, quebrar = false) {
    const v = vizinha(dLinha, dColuna, quebrar);
    if (v) setSel({ linha: v.linha.folhaPessoaId, coluna: v.coluna.id });
  }

  function abrirEdicao(texto?: string) {
    if (!linhaSel || !colunaSel || !celulaSel?.editavel) return;
    marcarTexto.current = texto === undefined;
    setEditando(texto ?? textoParaEditar(valor(linhaSel, colunaSel.id)));
  }

  function teclaNaGrade(e: KeyboardEvent<HTMLDivElement>) {
    if (editando !== null) return;
    // Botões, caixas e menus da planilha têm as teclas deles.
    if (
      (e.target as HTMLElement).closest(
        'button, input, select, a, [role="menu"]',
      )
    )
      return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
      e.preventDefault();
      void desfazer();
      return;
    }
    if (!sel) return;
    const passos: Record<string, [number, number]> = {
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
    };
    if (passos[e.key]) {
      e.preventDefault();
      mover(...passos[e.key]!);
    } else if (e.key === "Tab") {
      e.preventDefault();
      mover(0, e.shiftKey ? -1 : 1, true);
    } else if (e.key === "Enter" || e.key === "F2") {
      e.preventDefault();
      abrirEdicao();
    } else if (e.key === "Escape") {
      setSel(null);
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      if (linhaSel && colunaSel) definir(linhaSel, colunaSel.id, 0);
    } else if (/^[0-9,.]$/.test(e.key) && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      abrirEdicao(e.key);
    }
  }

  function teclaNoEditor(e: KeyboardEvent<HTMLInputElement>) {
    /** Grava e já abre a célula de destino, como numa planilha. */
    const andar = (dl: number, dc: number, quebrar = false) => {
      e.preventDefault();
      const destino = vizinha(dl, dc, quebrar);
      if (!confirmarEdicao()) return;
      if (!destino) return;
      const { linha: l, coluna: c } = destino;
      const parou = l.folhaPessoaId === sel?.linha && c.id === sel.coluna;
      setSel({ linha: l.folhaPessoaId, coluna: c.id });
      if (!parou && celula(l, c.id)?.editavel) {
        marcarTexto.current = true;
        setEditando(textoParaEditar(valor(l, c.id)));
      } else focarGrade();
    };
    if (e.key === "Enter") andar(e.shiftKey ? -1 : 1, 0);
    else if (e.key === "ArrowDown") andar(1, 0);
    else if (e.key === "ArrowUp") andar(-1, 0);
    else if (e.key === "Tab") andar(0, e.shiftKey ? -1 : 1, true);
    else if (e.key === "Escape") {
      e.preventDefault();
      setEditando(null);
      focarGrade();
    }
  }

  if (falhou && !dados) {
    return (
      <div className="folha__erro" role="alert">
        <span>{falhou}</span>
        <Button variant="secondary" onClick={() => void carregar()}>
          Tentar novamente
        </Button>
      </div>
    );
  }
  if (!dados)
    return (
      <div className="folha__carregando">
        <Esqueleto rotulo="Carregando a planilha…" linhas={6} />
      </div>
    );

  const contagem = {
    todos: linhas.length,
    bloqueio: linhas.filter((l) => l.bloqueios > 0).length,
    alerta: linhas.filter((l) => l.alertas > 0).length,
    editados: linhas.filter((l) => l.editados).length,
  };
  const recortado = filtradas.length !== linhas.length;
  const nCelulas = fila.size;
  const nFiltros = quantosFiltros(filtros);
  const nomeDoRecorte = codigo
    ? ` com “${CONFERENCIA[codigo].titulo}”`
    : atalho === "alerta"
      ? " com alerta"
      : atalho === "bloqueio"
        ? " com bloqueio"
        : atalho === "editados"
          ? " editados"
          : "";

  const acoesDaLinha = (l: LinhaDaPlanilha): ItemDoMenu[] => [
    {
      id: "abrir",
      rotulo: "Abrir folha da pessoa",
      icone: <IconePerfil tamanho={18} />,
      aoEscolher: () => onAbrirPessoa(l.folhaPessoaId),
    },
    ...(editar && CALCULAVEIS.includes(l.tipoVinculo)
      ? [
          {
            id: "calcular",
            rotulo: "Recalcular INSS e IRRF",
            icone: <IconeCalculadora tamanho={18} />,
            desabilitado: nCelulas > 0,
            aoEscolher: () => void recalcular([l.folhaPessoaId]),
          },
        ]
      : []),
    ...(editar
      ? [
          {
            id: "remover",
            rotulo: "Remover da folha",
            icone: <IconeRemover tamanho={18} />,
            perigo: true,
            desabilitado: nCelulas > 0,
            aoEscolher: () =>
              setJanela({ tipo: "remover", ids: [l.folhaPessoaId] }),
          },
        ]
      : []),
  ];

  return (
    <div className="folha__planilha">
      <div className="folha__ferramentas">
        <label className="folha__busca-caixa">
          <IconeBuscar tamanho={16} />
          <input
            type="search"
            placeholder="Nome, cargo, matrícula ou CPF"
            aria-label="Buscar pessoa"
            value={busca}
            onChange={(e) => {
              setBusca(e.target.value);
              setPagina(0);
            }}
          />
        </label>
        <div className="folha__pilulas" role="group" aria-label="Mostrar">
          {(
            [
              ["todos", "Todos"],
              ["bloqueio", "Com bloqueio"],
              ["alerta", "Com alerta"],
              ["editados", "Editados"],
            ] as const
          )
            .filter(
              ([v]) =>
                (v !== "bloqueio" || contagem[v] > 0) &&
                (v !== "alerta" || dados.situacao !== "fechada"),
            )
            .map(([v, r]) => (
              <button
                key={v}
                type="button"
                className={
                  contagem[v] > 0 && v !== "todos" && v !== "editados"
                    ? `folha__pilula--${v}`
                    : undefined
                }
                aria-pressed={atalho === v && codigo === null}
                aria-label={`${r} (${contagem[v]})`}
                onClick={() => {
                  setAtalho(v);
                  onCodigo(null);
                  setPagina(0);
                }}
              >
                {r}
                <span className="folha__pilula-numero">{contagem[v]}</span>
              </button>
            ))}
        </div>
        <div className="folha__ferramentas-acoes">
          {onCalcular ? (
            <Button
              variant="secondary"
              disabled={linhas.length === 0 || nCelulas > 0}
              onClick={onCalcular}
            >
              <IconeCalculadora tamanho={16} />
              Calcular INSS/IRRF
            </Button>
          ) : null}
          <Button
            variant="secondary"
            aria-label={
              nFiltros > 0
                ? `Filtrar, ${plural(nFiltros, "filtro ativo", "filtros ativos")}`
                : "Filtrar"
            }
            onClick={() => setFiltrando(true)}
          >
            <IconeFiltrar tamanho={16} />
            Filtrar
            {nFiltros > 0 ? (
              <span className="folha__pilula-numero">{nFiltros}</span>
            ) : null}
          </Button>
          {dados.situacao === "fechada" ? null : (
            <Button variant="secondary" onClick={onColunas}>
              <IconePlanilha tamanho={16} />
              Colunas
            </Button>
          )}
        </div>
      </div>

      {codigo ? (
        <div className="folha__recorte" role="status">
          <span>
            {`Mostrando ${plural(filtradas.length, "pessoa", "pessoas")} com “${CONFERENCIA[codigo].titulo}”`}
          </span>
          <Button variant="subtle" onClick={() => onCodigo(null)}>
            Mostrar todos
          </Button>
        </div>
      ) : null}

      {falhou ? (
        <div className="folha__aviso-linha folha__aviso-fila" role="alert">
          <span>
            <strong>A planilha não foi atualizada.</strong> {falhou}
          </span>
          <Button variant="secondary" onClick={() => void carregar()}>
            Tentar novamente
          </Button>
        </div>
      ) : null}

      <AvisoDaFila
        estado={estado}
        pendentes={nCelulas}
        conflitos={conflitos}
        mensagem={mensagem}
        onTentar={() => void enviar()}
        onVerAtual={() => {
          // Só as células em conflito: o resto continua na fila.
          setFila(semEstas(filaRef.current, conflitosRef.current));
          setConflitos([]);
          setEstado("salvo");
          void carregar();
          window.setTimeout(() => void enviar(), 0);
        }}
        onGravarMeu={() => {
          setFila(rebasear(filaRef.current, conflitos));
          setConflitos([]);
          window.setTimeout(() => void enviar(), 0);
        }}
        onDescartar={() => {
          setFila(new Map());
          setConflitos([]);
          setMensagem(null);
          setEstado("salvo");
          void carregar();
        }}
      />

      <div className="folha__quadro">
        <div className="folha__formula-area">
          <div
            className={`folha__formula${linhaSel && colunaSel && celulaSel ? "" : " folha__formula--livre"}`}
          >
            <span className="folha__formula-fx" aria-hidden="true">
              fx
            </span>
            {linhaSel && colunaSel && celulaSel ? (
              <>
                <strong
                  title={`${linhaSel.nome} · ${colunaSel.nome}`}
                >{`${linhaSel.nome} · ${colunaSel.nome}`}</strong>
                {celulaSel.editavel ? (
                  <input
                    className="folha__formula-valor"
                    aria-label={`${colunaSel.nome} de ${linhaSel.nome}, na barra`}
                    aria-invalid={naBarra && erroDoEditor ? true : undefined}
                    inputMode="decimal"
                    placeholder="0,00"
                    value={
                      editando ?? textoParaEditar(valor(linhaSel, colunaSel.id))
                    }
                    onFocus={(e) => {
                      setEditando(
                        editando ??
                          textoParaEditar(valor(linhaSel, colunaSel.id)),
                        true,
                      );
                      e.target.select();
                    }}
                    onChange={(e) => setEditando(e.target.value, true)}
                    onKeyDown={teclaNoEditor}
                    onBlur={() => {
                      if (naBarra) confirmarEdicao(true);
                    }}
                  />
                ) : (
                  <span className="folha__formula-leitura">
                    {textoDaCelula(colunaSel, valor(linhaSel, colunaSel.id))}
                  </span>
                )}
                <div className="folha__formula-detalhes">
                  {erroDoEditor ? (
                    <span className="folha__erro-curto" role="alert">
                      {erroDoEditor}
                    </span>
                  ) : null}
                  {celulaSel.divergente ? (
                    <StatusBadge variant="warning">
                      Mais de 5% longe do cálculo
                    </StatusBadge>
                  ) : null}
                  {celulaSel.calculado !== undefined &&
                  celulaSel.calculado !== null ? (
                    <span>
                      {`Cálculo: ${formatarCentavos(celulaSel.calculado)}${
                        celulaSel.quantos > 0 &&
                        celulaSel.calculado !== valor(linhaSel, colunaSel.id)
                          ? ` · diferença de ${formatarCentavos(Math.abs(valor(linhaSel, colunaSel.id) - celulaSel.calculado))}`
                          : ""
                      }`}
                    </span>
                  ) : null}
                  <SeloDaOrigem coluna={colunaSel} celula={celulaSel} />
                  <span className="folha__suave">
                    {editando !== null
                      ? "Enter salva · Esc cancela · ↑↓ muda de linha"
                      : celulaSel.editavel
                        ? "Enter edita · Tab avança · Ctrl+Z desfaz"
                        : ""}
                  </span>
                </div>
                {editar &&
                celulaSel.calculado !== undefined &&
                celulaSel.calculado !== null &&
                celulaSel.quantos === 1 &&
                celulaSel.origem !== "calculo" &&
                celulaSel.calculado !== valor(linhaSel, colunaSel.id) ? (
                  <Button
                    variant="secondary"
                    disabled={fila.size > 0 || enviando || usando}
                    aria-busy={usando || undefined}
                    onClick={() => void usarCalculo(linhaSel, colunaSel.id)}
                  >
                    Usar o cálculo
                  </Button>
                ) : null}
              </>
            ) : (
              <span className="folha__suave">
                {editar
                  ? "Clique numa célula para editar. O que você digita é salvo sozinho."
                  : dados.situacao === "aberta"
                    ? "Somente leitura · seu perfil consulta a folha."
                    : "Somente leitura · a folha não está em preparação."}
              </span>
            )}
            {pilha.length > 0 && editar ? (
              <Button
                variant="subtle"
                disabled={usando}
                onClick={() => void desfazer()}
              >
                Desfazer
              </Button>
            ) : null}
          </div>
        </div>

        {linhas.length === 0 ? (
          <div className="folha__vazio">
            <strong>Esta folha ainda não tem ninguém</strong>
            <span>
              {editar
                ? "Inclua quem está ativo no mês para começar a preencher."
                : "Quando alguém for incluído, os valores aparecem aqui."}
            </span>
            {editar ? (
              <Button onClick={onIncluir}>
                {foraDaFolha > 0
                  ? `Incluir ${plural(foraDaFolha, "colaborador ativo", "colaboradores ativos")}`
                  : "Incluir colaboradores"}
              </Button>
            ) : null}
          </div>
        ) : (
          <div
            ref={guardarGrade}
            className="folha__tabela-caixa folha__grade"
            tabIndex={0}
            role="region"
            aria-label="Planilha da folha"
            onKeyDown={teclaNaGrade}
          >
            <table
              className="folha__tabela folha__tabela-planilha"
              role="grid"
              aria-label="Pessoas × colunas"
            >
              <thead>
                <tr className="folha__grupos">
                  <td className="folha__fixa-esq" colSpan={editar ? 2 : 1} />
                  {grupos.map((g) => (
                    <th
                      key={g.id}
                      scope="colgroup"
                      colSpan={g.colunas.length + 1}
                      className={`folha__grupo folha__grupo--${g.id}`}
                    >
                      <span className="folha__grupo-nome">
                        <span
                          className="folha__grupo-ponto"
                          aria-hidden="true"
                        />
                        {g.rotulo}
                        <span className="folha__grupo-colunas">
                          {plural(g.colunas.length, "coluna", "colunas")}
                        </span>
                      </span>
                    </th>
                  ))}
                  <th
                    scope="colgroup"
                    colSpan={2}
                    className="folha__fixa-dir folha__grupo folha__grupo--resultado"
                  >
                    Resultado
                  </th>
                </tr>
                <tr>
                  {editar ? (
                    <th scope="col" className="folha__marca">
                      <input
                        type="checkbox"
                        aria-label="Marcar todos desta página"
                        checked={
                          idsDaPagina.length > 0 &&
                          marcadasNaPagina === idsDaPagina.length
                        }
                        ref={(no) => {
                          if (no)
                            no.indeterminate =
                              marcadasNaPagina > 0 &&
                              marcadasNaPagina < idsDaPagina.length;
                        }}
                        onChange={(e) =>
                          alternar(idsDaPagina, e.target.checked)
                        }
                      />
                    </th>
                  ) : null}
                  <th scope="col" className="folha__fixa-esq">
                    Colaborador
                  </th>
                  {grupos.map((g) => [
                    ...g.colunas.map((c) => (
                      <th
                        key={c.id}
                        scope="col"
                        className={`folha__valor folha__do-${g.id}`}
                      >
                        {c.nome}
                      </th>
                    )),
                    <th
                      key={`total-${g.id}`}
                      scope="col"
                      className={`folha__valor folha__total-grupo folha__do-${g.id}`}
                    >
                      {ROTULO_DO_TOTAL[g.id]}
                    </th>,
                  ])}
                  <th
                    scope="col"
                    className="folha__valor folha__fixa-dir folha__fixa-liquido"
                  >
                    Líquido
                  </th>
                  <th scope="col" className="folha__fixa-dir folha__linha-menu">
                    <span className="folha__so-leitor">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {daPagina.map((l) => {
                  const t = totaisDe(l);
                  return (
                    <tr
                      key={l.folhaPessoaId}
                      className={
                        marcadas.has(l.folhaPessoaId)
                          ? "folha__linha--marcada"
                          : undefined
                      }
                    >
                      {editar ? (
                        <td className="folha__marca">
                          <input
                            type="checkbox"
                            aria-label={`Marcar ${l.nome}`}
                            checked={marcadas.has(l.folhaPessoaId)}
                            onChange={(e) =>
                              alternar([l.folhaPessoaId], e.target.checked)
                            }
                          />
                        </td>
                      ) : null}
                      <th scope="row" className="folha__fixa-esq">
                        <span className="folha__pessoa-linha">
                          <span
                            className="folha__avatar folha__avatar--p"
                            aria-hidden="true"
                          >
                            {iniciais(l.nome)}
                          </span>
                          <span className="folha__pessoa">
                            <button
                              type="button"
                              className="folha__link"
                              title={l.nome}
                              onClick={() => onAbrirPessoa(l.folhaPessoaId)}
                            >
                              {l.nome}
                            </button>
                            <span className="folha__suave">
                              {l.cargo ?? "Sem cargo"}
                            </span>
                            {l.bloqueios > 0 ? (
                              <StatusBadge variant="danger">
                                {plural(l.bloqueios, "bloqueio", "bloqueios")}
                              </StatusBadge>
                            ) : l.alertas > 0 ? (
                              <StatusBadge variant="warning">
                                {plural(l.alertas, "alerta", "alertas")}
                              </StatusBadge>
                            ) : null}
                          </span>
                        </span>
                      </th>
                      {grupos.map((g) => [
                        ...g.colunas.map((c) => {
                          const cel = celula(l, c.id);
                          const ativa =
                            sel?.linha === l.folhaPessoaId &&
                            sel.coluna === c.id;
                          const v = valor(l, c.id);
                          const pendente = fila.has(
                            chaveDaCelula(l.folhaPessoaId, c.id),
                          );
                          const emConflito = conflitos.some(
                            (x) =>
                              x.folhaPessoaId === l.folhaPessoaId &&
                              x.rubricaId === c.id,
                          );
                          return (
                            <td
                              key={c.id}
                              role="gridcell"
                              aria-label={`${l.nome} · ${c.nome}: ${textoDaCelula(c, v)}${cel?.divergente ? ", longe do cálculo" : ""}`}
                              aria-selected={ativa}
                              aria-readonly={!cel?.editavel}
                              className={[
                                "folha__valor",
                                "folha__celula",
                                ativa ? "folha__celula--ativa" : "",
                                v === 0 && !cel?.quantos
                                  ? "folha__celula--zero"
                                  : "",
                                cel?.editavel ? "" : "folha__celula--fixa",
                                pendente ? "folha__celula--pendente" : "",
                                emConflito ? "folha__celula--conflito" : "",
                                cel?.por ? "folha__celula--digitada" : "",
                                cel?.divergente
                                  ? "folha__celula--divergente"
                                  : "",
                              ]
                                .filter(Boolean)
                                .join(" ")}
                              onClick={() => {
                                if (ativa && editando !== null) return;
                                if (editando !== null) confirmarEdicao(true);
                                setSel({
                                  linha: l.folhaPessoaId,
                                  coluna: c.id,
                                });
                                if (cel?.editavel) {
                                  marcarTexto.current = true;
                                  setEditando(textoParaEditar(v));
                                } else {
                                  setEditando(null);
                                  gradeRef.current?.focus();
                                }
                              }}
                            >
                              {/* O valor fica no lugar enquanto se edita: é ele
                                  que segura a largura da coluna. */}
                              <span
                                className={
                                  ativa && editando !== null
                                    ? "folha__em-edicao"
                                    : undefined
                                }
                              >
                                {cel?.divergente && !pendente ? (
                                  <span
                                    className="folha__divergente"
                                    title={`Mais de 5% longe do cálculo${cel.calculado != null ? `: ${formatarCentavos(cel.calculado)}` : ""}`}
                                    aria-hidden="true"
                                  >
                                    <IconeAviso tamanho={14} />
                                  </span>
                                ) : null}
                                {textoDaCelula(c, v)}
                              </span>
                              {ativa && editando !== null && !naBarra ? (
                                <Editor
                                  key={`${l.folhaPessoaId}:${c.id}`}
                                  rotulo={`Valor de ${c.nome} para ${l.nome}`}
                                  valor={editando}
                                  erro={erroDoEditor}
                                  marcar={marcarTexto.current}
                                  onMudar={(t) => setEditando(t)}
                                  onTecla={teclaNoEditor}
                                  onSair={() => void confirmarEdicao(true)}
                                />
                              ) : ativa && editando !== null ? (
                                <span className="folha__editor">
                                  {editando || "0,00"}
                                </span>
                              ) : null}
                            </td>
                          );
                        }),
                        <td
                          key={`total-${g.id}`}
                          className={`folha__valor folha__total-grupo folha__do-${g.id}`}
                        >
                          {formatarCentavos(t.porGrupo[g.id])}
                        </td>,
                      ])}
                      <td
                        className={`folha__valor folha__fixa-dir folha__fixa-liquido folha__liquido${t.liquido < 0 ? " folha__negativo" : ""}`}
                      >
                        {formatarCentavos(t.liquido)}
                      </td>
                      <td className="folha__fixa-dir folha__linha-menu">
                        <MenuDaFolha
                          nome={`Ações de ${l.nome}`}
                          classe="folha__botao-linha"
                          itens={acoesDaLinha(l)}
                          desabilitado={agindo}
                        >
                          <IconeMaisAcoes tamanho={18} />
                        </MenuDaFolha>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  {editar ? <td className="folha__marca" /> : null}
                  <th scope="row" className="folha__fixa-esq">
                    {recortado
                      ? `Totais · folha inteira, ${plural(linhas.length, "pessoa", "pessoas")}`
                      : `Totais · ${plural(linhas.length, "pessoa", "pessoas")}`}
                  </th>
                  {grupos.map((g) => [
                    ...g.colunas.map((c) => (
                      <td
                        key={c.id}
                        className={`folha__valor folha__do-${g.id}`}
                      >
                        {textoDaCelula(c, totaisDaFolha.porColuna[c.id] ?? 0)}
                      </td>
                    )),
                    <td
                      key={`total-${g.id}`}
                      className={`folha__valor folha__total-grupo folha__do-${g.id}`}
                    >
                      {formatarCentavos(totaisDaFolha.porGrupo[g.id] ?? 0)}
                    </td>,
                  ])}
                  <td
                    className={`folha__valor folha__fixa-dir folha__fixa-liquido folha__liquido ${totaisDaFolha.liquido < 0 ? "folha__negativo" : "folha__resultado"}`}
                  >
                    {formatarCentavos(totaisDaFolha.liquido)}
                  </td>
                  <td className="folha__fixa-dir folha__linha-menu" />
                </tr>
              </tfoot>
            </table>
          </div>
        )}

        {filtradas.length > 0 ? (
          <ul className="folha__legenda" aria-label="Legenda da planilha">
            <li>
              <i className="folha__celula--digitada" aria-hidden="true" />
              Digitado
            </li>
            <li>
              <i className="folha__celula--fixa" aria-hidden="true" />
              Vem do cadastro
            </li>
            <li>
              <i className="folha__celula--divergente" aria-hidden="true" />
              Longe do cálculo
            </li>
            {editar ? (
              <li>
                <i className="folha__celula--pendente" aria-hidden="true" />
                Ainda não salvo
              </li>
            ) : null}
          </ul>
        ) : null}

        {linhas.length === 0 ? null : filtradas.length > 0 ? (
          <div className="folha__paginacao">
            <span className="folha__suave">
              {`Mostrando ${paginaAtual * porPagina + 1}–${Math.min(filtradas.length, (paginaAtual + 1) * porPagina)} de ${filtradas.length}${recortado ? `${nomeDoRecorte} (folha com ${linhas.length})` : ""}`}
            </span>
            <select
              aria-label="Pessoas por página"
              value={porPagina}
              onChange={(e) => {
                setPorPagina(Number(e.target.value));
                setPagina(0);
              }}
            >
              {[25, 50, 100].map((n) => (
                <option key={n} value={n}>
                  {`${n} por página`}
                </option>
              ))}
            </select>
            {totalDePaginas > 1 ? (
              <nav className="folha__paginas" aria-label="Páginas">
                <Button
                  variant="secondary"
                  disabled={paginaAtual === 0}
                  onClick={() => setPagina(paginaAtual - 1)}
                >
                  Anterior
                </Button>
                {paginasVisiveis(paginaAtual, totalDePaginas).map((n, i) =>
                  n === null ? (
                    <span key={`pausa-${i}`} aria-hidden="true">
                      …
                    </span>
                  ) : (
                    <button
                      key={n}
                      type="button"
                      className="folha__pagina"
                      aria-label={`Página ${n + 1}`}
                      aria-current={n === paginaAtual ? "page" : undefined}
                      onClick={() => setPagina(n)}
                    >
                      {n + 1}
                    </button>
                  ),
                )}
                <Button
                  variant="secondary"
                  disabled={paginaAtual >= totalDePaginas - 1}
                  onClick={() => setPagina(paginaAtual + 1)}
                >
                  Próxima
                </Button>
              </nav>
            ) : null}
          </div>
        ) : (
          <div className="folha__sem-resultado">
            <span>
              {busca.trim()
                ? `Ninguém com “${busca.trim()}” nesta folha`
                : "Ninguém neste filtro"}
            </span>
            <div className="folha__acoes">
              <Button
                variant="secondary"
                onClick={() => {
                  setBusca("");
                  setFiltros(SEM_FILTROS);
                  setAtalho("todos");
                  onCodigo(null);
                }}
              >
                Limpar busca e filtros
              </Button>
              {editar && busca.trim() && foraDaFolha > 0 ? (
                <Button variant="subtle" onClick={onIncluir}>
                  Ver pessoas fora da folha
                </Button>
              ) : null}
            </div>
          </div>
        )}
      </div>

      {editar && selecionadas.length > 0 ? (
        <div
          className="folha__selecao"
          role="region"
          aria-label="Pessoas marcadas"
        >
          <strong aria-live="polite">
            {plural(selecionadas.length, "selecionado", "selecionados")}
          </strong>
          <Button
            variant="subtle"
            disabled={agindo}
            onClick={() =>
              setJanela({
                tipo: "aplicar",
                ids: selecionadas.map((l) => l.folhaPessoaId),
              })
            }
          >
            Aplicar valor numa coluna
          </Button>
          <Button
            variant="subtle"
            disabled={agindo || nCelulas > 0}
            aria-busy={agindo || undefined}
            onClick={() =>
              void recalcular(selecionadas.map((l) => l.folhaPessoaId))
            }
          >
            Recalcular INSS/IRRF
          </Button>
          <Button
            variant="subtle"
            className="folha__texto-perigo"
            disabled={agindo || nCelulas > 0}
            onClick={() =>
              setJanela({
                tipo: "remover",
                ids: selecionadas.map((l) => l.folhaPessoaId),
              })
            }
          >
            Remover da folha
          </Button>
          <button
            type="button"
            className="folha__dispensar"
            aria-label="Desmarcar todos"
            title="Desmarcar todos"
            onClick={() => setMarcadas(new Set())}
          >
            <IconeFechar tamanho={18} />
          </button>
        </div>
      ) : null}

      {filtrando ? (
        <GavetaDeFiltros
          linhas={linhas}
          filtros={filtros}
          quantos={(f) =>
            filtrarLinhas(linhas, { atalho, filtros: f, busca, codigo, doCpf })
              .length
          }
          onAplicar={(f) => {
            setFiltros(f);
            setPagina(0);
            setFiltrando(false);
          }}
          onFechar={() => setFiltrando(false)}
        />
      ) : null}
      {janela?.tipo === "remover" ? (
        <JanelaDeRemover
          competencia={dados.competencia}
          linhas={linhas.filter((l) => janela.ids.includes(l.folhaPessoaId))}
          ocupado={agindo}
          onFechar={() => setJanela(null)}
          onRemover={() => void remover(janela.ids)}
        />
      ) : null}
      {janela?.tipo === "aplicar" ? (
        <JanelaDeAplicar
          colunas={navegaveis}
          linhas={linhas.filter((l) => janela.ids.includes(l.folhaPessoaId))}
          onFechar={() => setJanela(null)}
          onAplicar={(rubricaId, novo) => aplicar(janela.ids, rubricaId, novo)}
        />
      ) : null}
    </div>
  );
}

/** As páginas à vista: a primeira, a última e as vizinhas (`null`: pausa). */
function paginasVisiveis(atual: number, total: number): (number | null)[] {
  const r: (number | null)[] = [];
  for (let i = 0; i < total; i++) {
    if (i === 0 || i === total - 1 || Math.abs(i - atual) <= 1) r.push(i);
    else if (r.at(-1) !== null) r.push(null);
  }
  return r;
}

function SeloDaOrigem({
  coluna,
  celula,
}: {
  readonly coluna: RubricaDaFolha;
  readonly celula: CelulaDaPlanilha;
}) {
  let texto: string;
  if (celula.por && celula.em)
    texto = `Digitado por ${celula.por.split(" ")[0]} · ${quando(celula.em)}`;
  else if (celula.bloqueio && celula.bloqueio !== "somente_leitura")
    texto = TEXTO_DO_BLOQUEIO[celula.bloqueio]!;
  else if (celula.origem === "cadastro") texto = "Vem do cadastro";
  else if (celula.origem === "beneficio") texto = "Vem de Benefícios";
  else if (celula.origem === "ausencia") texto = "Vem de Férias e ausências";
  else if (celula.origem === "calculo")
    texto = "Calculado pelo Evolli · conferência";
  else if (celula.origem === "contabilidade" || coluna.somenteInformada)
    texto = "Informado pela contabilidade";
  else if (coluna.formato === "quantidade") texto = "Quantidade · não soma";
  else texto = celula.quantos === 0 ? "Sem valor" : "Lançado na folha";
  return <StatusBadge>{texto}</StatusBadge>;
}

function AvisoDaFila({
  estado,
  pendentes,
  conflitos,
  mensagem,
  onTentar,
  onVerAtual,
  onGravarMeu,
  onDescartar,
}: {
  readonly estado: Estado;
  readonly pendentes: number;
  readonly conflitos: readonly ConflitoDeCelula[];
  readonly mensagem: string | null;
  readonly onTentar: () => void;
  readonly onVerAtual: () => void;
  readonly onGravarMeu: () => void;
  readonly onDescartar: () => void;
}) {
  const guardadas = `Guardamos ${plural(pendentes, "alteração", "alterações")} nesta aba.`;
  if (estado === "conflito") {
    return (
      <div className="folha__aviso-linha folha__aviso-fila" role="alert">
        <span>
          <strong>
            Alguém mudou estes valores depois que você abriu a folha.
          </strong>{" "}
          {`${plural(conflitos.length, "alteração não foi salva", "alterações não foram salvas")} para não apagar o que foi gravado.`}
        </span>
        <Button variant="secondary" onClick={onVerAtual}>
          Ver o valor atual
        </Button>
        <Button onClick={onGravarMeu}>Gravar o meu valor</Button>
      </div>
    );
  }
  if (estado === "recusada") {
    return (
      <div className="folha__aviso-linha folha__aviso-fila" role="alert">
        <span>
          <strong>
            {`${plural(pendentes, "alteração não foi aceita", "alterações não foram aceitas")}.`}
          </strong>{" "}
          {mensagem}
        </span>
        <Button variant="secondary" onClick={onDescartar}>
          Descartar
        </Button>
        <Button onClick={onTentar}>Tentar de novo</Button>
      </div>
    );
  }
  if (estado === "travada") {
    return (
      <div className="folha__aviso-linha folha__aviso-fila" role="alert">
        <span>
          <strong>A folha não está mais em preparação.</strong>{" "}
          {`${plural(pendentes, "alteração não foi salva", "alterações não foram salvas")}. Volte a folha para ajustes ou descarte.`}
        </span>
        <Button variant="secondary" onClick={onDescartar}>
          Descartar
        </Button>
        <Button onClick={onTentar}>Tentar agora</Button>
      </div>
    );
  }
  if (estado === "sem_conexao" || estado === "erro") {
    return (
      <div className="folha__aviso-linha folha__aviso-fila" role="alert">
        <span>
          <strong>
            {estado === "sem_conexao"
              ? "Sem conexão."
              : "Não foi possível salvar."}
          </strong>{" "}
          {`${guardadas} Tentamos de novo em instantes.`}
        </span>
        <Button onClick={onTentar}>Tentar agora</Button>
      </div>
    );
  }
  return mensagem ? (
    <p className="folha__suave" role="status">
      {mensagem}
    </p>
  ) : null;
}

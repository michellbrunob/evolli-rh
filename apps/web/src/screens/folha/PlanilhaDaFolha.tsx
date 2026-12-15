/**
 * T258 (paridade, entrega 3) — a planilha da folha: pessoas × colunas,
 * agrupadas (ganhos, adicionais, descontos, custo da empresa) com o total de
 * cada grupo e o líquido. Edição como numa planilha: clique ou digite para
 * editar; Enter, Tab e setas confirmam e andam; Esc cancela; Delete zera;
 * Ctrl+Z desfaz. Cada célula grava sozinha, com o valor que a pessoa viu:
 * se outra pessoa mudou antes, nada é gravado e a tela pergunta o que fazer.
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
  type ConflitoDeCelula,
  ErroDaFolha,
  type LinhaDaPlanilha,
  type PlanilhaDaFolha as Planilha,
  type RubricaDaFolha,
} from "../../api/folhaClient";
import { useEdicaoEmAndamento } from "../../app/edicoesPendentes";
import { Button, StatusBadge } from "../../components";
import { formatarCentavos } from "../../format/moeda";
import { plural } from "../../format/plural";
import { Esqueleto } from "../../ui/movimento";
import { GRUPOS_DA_COLUNA } from "./colunasDaFolha";
import {
  type Atalho,
  type Fila,
  type PassoDeDesfazer,
  chaveDaCelula,
  confirmarEnviados,
  empilhar,
  enfileirar,
  filtrarLinhas,
  formatarQuantidade,
  guardarFila,
  lerFila,
  lerValorDaCelula,
  rebasear,
  textoParaEditar,
  totaisDaLinha,
  valorEfetivo,
} from "./regrasDaPlanilha";
import { mensagemDoErro } from "./textosDaFolha";

type Estado =
  "salvo" | "salvando" | "sem_conexao" | "erro" | "conflito" | "travada";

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
  automatica: "Vem do cadastro ou de Benefícios · ajuste na tela da pessoa",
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
  onAbrirPessoa,
  onSalvo,
}: {
  readonly cliente: ClienteDaFolha;
  readonly folhaId: string;
  /** Versão da folha na tela de cima: se passou da nossa, recarrega. */
  readonly versao: number;
  /** Atalho do filtro (a conferência também filtra por ele). */
  readonly atalho: Atalho;
  readonly onAtalho: (a: Atalho) => void;
  readonly onAbrirPessoa: (folhaPessoaId: string) => void;
  /** Depois de gravar (para a folha atualizar totais e conferência). */
  readonly onSalvo: () => void;
}) {
  const [dados, setDados] = useState<Planilha | null>(null);
  const [falhou, setFalhou] = useState<string | null>(null);
  const [fila, setFilaEstado] = useState<Fila>(() => lerFila(folhaId));
  const filaRef = useRef<Fila>(fila);
  const [estado, setEstado] = useState<Estado>("salvo");
  const [enviando, setEnviando] = useState(false);
  const enviandoRef = useRef(false);
  const [conflitos, setConflitos] = useState<readonly ConflitoDeCelula[]>([]);
  const [mensagem, setMensagem] = useState<string | null>(null);
  const [sel, setSel] = useState<Selecao | null>(null);
  const [editando, setEditando] = useState<string | null>(null);
  const [pilha, setPilha] = useState<readonly PassoDeDesfazer[]>([]);
  const [departamento, setDepartamento] = useState("");
  const [busca, setBusca] = useState("");
  const [porPagina, setPorPagina] = useState(50);
  const [pagina, setPagina] = useState(0);
  const gradeRef = useRef<HTMLDivElement>(null);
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
    setFalhou(null);
    try {
      setDados(await cliente.planilha(folhaId));
    } catch (e) {
      setFalhou(mensagemDoErro(e, "Não foi possível carregar a planilha."));
    }
  }, [cliente, folhaId]);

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
      const itens = [...filaRef.current.values()];
      if (itens.length === 0) {
        setEstado("salvo");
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
        if (!r.ok) {
          setConflitos(r.conflitos);
          setEstado("conflito");
          return;
        }
        setConflitos([]);
        setMensagem(null);
        setFila(confirmarEnviados(filaRef.current, itens));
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
        onSalvo();
        deNovo = filaRef.current.size > 0;
        setEstado("salvo");
      } catch (e) {
        if (e instanceof ErroDaFolha) {
          if (e.codigo === "folha_travada") {
            setEstado("travada");
            return;
          }
          if (e.codigo === "celula_bloqueada" || e.status === 404) {
            setMensagem(mensagemDoErro(e, "Não foi possível gravar."));
            setFila(new Map());
            setEstado("salvo");
            void carregar();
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
    [carregar, cliente, folhaId, onSalvo, setFila],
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

  const colunas = useMemo(() => dados?.colunas ?? [], [dados]);
  const editar = !!dados?.permissoes.editar;
  const linhas = useMemo(() => dados?.linhas ?? [], [dados]);
  const filtradas = useMemo(
    () => filtrarLinhas(linhas, { atalho, departamento, busca }),
    [linhas, atalho, departamento, busca],
  );
  const totalDePaginas = Math.max(1, Math.ceil(filtradas.length / porPagina));
  const paginaAtual = Math.min(pagina, totalDePaginas - 1);
  const daPagina = filtradas.slice(
    paginaAtual * porPagina,
    (paginaAtual + 1) * porPagina,
  );
  const grupos = GRUPOS_DA_COLUNA.map((g) => ({
    ...g,
    colunas: colunas.filter((c) => c.grupo === g.id),
  })).filter((g) => g.id !== "empresa" || g.colunas.length > 0);
  const departamentos = [
    ...new Set(
      linhas.map((l) => l.departamento).filter((d): d is string => !!d),
    ),
  ].sort((a, b) => a.localeCompare(b, "pt-BR"));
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

  const [usando, setUsando] = useState(false);
  /** Troca o valor lançado pelo cálculo de conferência, a pedido. */
  async function usarCalculo(l: LinhaDaPlanilha, rubricaId: string) {
    if (!dados || usando) return;
    setUsando(true);
    try {
      await cliente.calcular(folhaId, {
        versao: dados.versao,
        folhaPessoaIds: [l.folhaPessoaId],
        usar: [{ folhaPessoaId: l.folhaPessoaId, rubricaId }],
      });
      setMensagem("Valor trocado pelo cálculo de conferência.");
      await carregar();
      onSalvo();
    } catch (e) {
      setMensagem(mensagemDoErro(e, "Não foi possível usar o cálculo."));
      void carregar();
    } finally {
      setUsando(false);
    }
  }

  function focarGrade() {
    window.setTimeout(() => gradeRef.current?.focus(), 0);
  }

  function definir(
    l: LinhaDaPlanilha,
    rubricaId: string,
    novo: number,
    desfazendo = false,
  ) {
    const c = celula(l, rubricaId);
    if (!c?.editavel) return;
    const atual = valor(l, rubricaId);
    if (novo === atual) return;
    if (!desfazendo)
      setPilha((p) =>
        empilhar(p, {
          folhaPessoaId: l.folhaPessoaId,
          rubricaId,
          antes: atual,
        }),
      );
    const visto =
      filaRef.current.get(chaveDaCelula(l.folhaPessoaId, rubricaId))?.de ??
      c.centavos;
    setFila(
      enfileirar(filaRef.current, {
        folhaPessoaId: l.folhaPessoaId,
        rubricaId,
        de: visto,
        para: novo,
      }),
    );
    window.setTimeout(() => void enviar(), 0);
  }

  function desfazer() {
    const passo = pilha.at(-1);
    if (!passo) return;
    setPilha((p) => p.slice(0, -1));
    const l = linhas.find((x) => x.folhaPessoaId === passo.folhaPessoaId);
    if (l) definir(l, passo.rubricaId, passo.antes, true);
  }

  function confirmarEdicao() {
    if (editando === null || !linhaSel || !colunaSel) return;
    const novo = lerValorDaCelula(editando);
    setEditando(null);
    if (novo !== null) definir(linhaSel, colunaSel.id, novo);
  }

  function mover(dLinha: number, dColuna: number, quebrar = false) {
    if (!sel || daPagina.length === 0 || navegaveis.length === 0) return;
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
    setSel({ linha: daPagina[i]!.folhaPessoaId, coluna: navegaveis[j]!.id });
  }

  function abrirEdicao(texto?: string) {
    if (!linhaSel || !colunaSel || !celulaSel?.editavel) return;
    setEditando(texto ?? textoParaEditar(valor(linhaSel, colunaSel.id)));
  }

  function teclaNaGrade(e: KeyboardEvent<HTMLDivElement>) {
    if (editando !== null) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
      e.preventDefault();
      desfazer();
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
    const andar = (dl: number, dc: number, quebrar = false) => {
      e.preventDefault();
      confirmarEdicao();
      mover(dl, dc, quebrar);
      focarGrade();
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

  if (falhou) {
    return (
      <div className="folha__erro" role="alert">
        <span>{falhou}</span>
        <Button variant="secondary" onClick={() => void carregar()}>
          Tentar novamente
        </Button>
      </div>
    );
  }
  if (!dados) return <Esqueleto rotulo="Carregando a planilha…" linhas={6} />;

  const contagem = {
    todos: linhas.length,
    bloqueio: linhas.filter((l) => l.bloqueios > 0).length,
    alerta: linhas.filter((l) => l.alertas > 0).length,
    editados: linhas.filter((l) => l.editados).length,
  };
  const recortado = filtradas.length !== linhas.length;
  const nCelulas = fila.size;

  return (
    <div className="folha__planilha">
      <div className="folha__filtros">
        <input
          type="search"
          className="folha__busca"
          placeholder="Buscar por nome ou cargo"
          aria-label="Buscar pessoa"
          value={busca}
          onChange={(e) => {
            setBusca(e.target.value);
            setPagina(0);
          }}
        />
        <div className="folha__pilulas" role="group" aria-label="Filtrar">
          {(
            [
              ["todos", "Todos"],
              ["bloqueio", "Com bloqueio"],
              ["alerta", "Com alerta"],
              ["editados", "Editados"],
            ] as const
          ).map(([v, r]) => (
            <button
              key={v}
              type="button"
              aria-pressed={atalho === v}
              onClick={() => {
                setAtalho(v);
                setPagina(0);
              }}
            >
              {`${r} (${contagem[v]})`}
            </button>
          ))}
        </div>
        {departamentos.length > 0 ? (
          <select
            aria-label="Departamento"
            value={departamento}
            onChange={(e) => {
              setDepartamento(e.target.value);
              setPagina(0);
            }}
          >
            <option value="">Todos os departamentos</option>
            {departamentos.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        ) : null}
      </div>

      <AvisoDaFila
        estado={estado}
        pendentes={nCelulas}
        conflitos={conflitos}
        mensagem={mensagem}
        podeDesfazer={pilha.length > 0 && editar}
        onDesfazer={desfazer}
        onTentar={() => void enviar()}
        onVerAtual={() => {
          setFila(new Map());
          setConflitos([]);
          setEstado("salvo");
          void carregar();
        }}
        onGravarMeu={() => {
          setFila(rebasear(filaRef.current, conflitos));
          setConflitos([]);
          window.setTimeout(() => void enviar(), 0);
        }}
        onDescartar={() => {
          setFila(new Map());
          setEstado("salvo");
          void carregar();
        }}
      />

      <div className="folha__formula" aria-live="polite">
        <span className="folha__formula-fx" aria-hidden="true">
          fx
        </span>
        {linhaSel && colunaSel && celulaSel ? (
          <>
            <strong>{`${linhaSel.nome} · ${colunaSel.nome}`}</strong>
            <span>
              {textoDaCelula(colunaSel, valor(linhaSel, colunaSel.id))}
            </span>
            <SeloDaOrigem coluna={colunaSel} celula={celulaSel} />
            {celulaSel.calculado !== undefined &&
            celulaSel.calculado !== null ? (
              <span>{`Cálculo: ${formatarCentavos(celulaSel.calculado)}`}</span>
            ) : null}
            {celulaSel.divergente ? (
              <StatusBadge variant="warning">
                Mais de 5 % longe do cálculo
              </StatusBadge>
            ) : null}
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
            <span className="folha__suave">
              {editando !== null
                ? "Enter salva · Esc cancela · ↑↓ muda de linha"
                : celulaSel.editavel
                  ? "Enter edita · Tab avança · Ctrl+Z desfaz"
                  : ""}
            </span>
          </>
        ) : (
          <span className="folha__suave">
            {editar
              ? "Nenhuma célula · Clique numa célula para editar. Tudo salva sozinho."
              : dados.situacao === "aberta"
                ? "Somente leitura · seu perfil consulta a folha."
                : "Somente leitura · a folha não está em preparação."}
          </span>
        )}
      </div>

      {linhas.length === 0 ? (
        <div className="folha__vazio">
          <strong>Ninguém nesta folha</strong>
          <span>Inclua as pessoas ativas no mês pela seção Fora da folha.</span>
        </div>
      ) : (
        <div
          ref={gradeRef}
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
                <th scope="col" className="folha__fixa-esq" />
                {grupos.map((g) => (
                  <th
                    key={g.id}
                    scope="colgroup"
                    colSpan={g.colunas.length + 1}
                    className={`folha__grupo folha__grupo--${g.id}`}
                  >
                    {`${g.rotulo} · ${plural(g.colunas.length, "coluna", "colunas")}`}
                  </th>
                ))}
                <th scope="col" className="folha__fixa-dir">
                  Resultado
                </th>
              </tr>
              <tr>
                <th scope="col" className="folha__fixa-esq">
                  Colaborador
                </th>
                {grupos.map((g) => [
                  ...g.colunas.map((c) => (
                    <th key={c.id} scope="col" className="folha__valor">
                      {c.nome}
                    </th>
                  )),
                  <th
                    key={`total-${g.id}`}
                    scope="col"
                    className="folha__valor folha__total-grupo"
                  >
                    {ROTULO_DO_TOTAL[g.id]}
                  </th>,
                ])}
                <th scope="col" className="folha__valor folha__fixa-dir">
                  Líquido
                </th>
              </tr>
            </thead>
            <tbody>
              {daPagina.map((l) => {
                const t = totaisDe(l);
                return (
                  <tr key={l.folhaPessoaId}>
                    <th scope="row" className="folha__fixa-esq">
                      <span className="folha__pessoa">
                        <button
                          type="button"
                          className="folha__link"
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
                    </th>
                    {grupos.map((g) => [
                      ...g.colunas.map((c) => {
                        const cel = celula(l, c.id);
                        const ativa =
                          sel?.linha === l.folhaPessoaId && sel.coluna === c.id;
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
                            aria-label={`${l.nome} · ${c.nome}`}
                            aria-selected={ativa}
                            aria-readonly={!cel?.editavel}
                            className={[
                              "folha__valor",
                              "folha__celula",
                              ativa ? "folha__celula--ativa" : "",
                              v === 0 ? "folha__celula--zero" : "",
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
                              if (editando !== null && !ativa)
                                confirmarEdicao();
                              setSel({ linha: l.folhaPessoaId, coluna: c.id });
                              if (cel?.editavel) {
                                setEditando(textoParaEditar(v));
                              } else {
                                setEditando(null);
                                gradeRef.current?.focus();
                              }
                            }}
                          >
                            {ativa && editando !== null ? (
                              <input
                                className="folha__editor"
                                aria-label={`Valor de ${c.nome} para ${l.nome}`}
                                inputMode="decimal"
                                autoFocus
                                value={editando}
                                onChange={(e) => setEditando(e.target.value)}
                                onKeyDown={teclaNoEditor}
                                onBlur={confirmarEdicao}
                                onClick={(e) => e.stopPropagation()}
                              />
                            ) : (
                              textoDaCelula(c, v)
                            )}
                          </td>
                        );
                      }),
                      <td
                        key={`total-${g.id}`}
                        className="folha__valor folha__total-grupo"
                      >
                        {formatarCentavos(t.porGrupo[g.id])}
                      </td>,
                    ])}
                    <td
                      className={`folha__valor folha__fixa-dir folha__liquido${t.liquido < 0 ? " folha__negativo" : ""}`}
                    >
                      {formatarCentavos(t.liquido)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" className="folha__fixa-esq">
                  {recortado
                    ? `Totais · folha inteira, ${plural(linhas.length, "pessoa", "pessoas")}`
                    : `Totais · ${plural(linhas.length, "pessoa", "pessoas")}`}
                </th>
                {grupos.map((g) => [
                  ...g.colunas.map((c) => (
                    <td key={c.id} className="folha__valor">
                      {textoDaCelula(c, totaisDaFolha.porColuna[c.id] ?? 0)}
                    </td>
                  )),
                  <td
                    key={`total-${g.id}`}
                    className="folha__valor folha__total-grupo"
                  >
                    {formatarCentavos(totaisDaFolha.porGrupo[g.id] ?? 0)}
                  </td>,
                ])}
                <td
                  className={`folha__valor folha__fixa-dir folha__liquido${totaisDaFolha.liquido < 0 ? " folha__negativo" : ""}`}
                >
                  {formatarCentavos(totaisDaFolha.liquido)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {filtradas.length > 0 ? (
        <div className="folha__paginacao">
          <span className="folha__suave">
            {`Mostrando ${paginaAtual * porPagina + 1}–${Math.min(filtradas.length, (paginaAtual + 1) * porPagina)} de ${filtradas.length}${recortado ? ` (folha com ${linhas.length})` : ""}`}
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
          <Button
            variant="secondary"
            disabled={paginaAtual === 0}
            onClick={() => setPagina(paginaAtual - 1)}
          >
            Anterior
          </Button>
          <Button
            variant="secondary"
            disabled={paginaAtual >= totalDePaginas - 1}
            onClick={() => setPagina(paginaAtual + 1)}
          >
            Próxima
          </Button>
        </div>
      ) : (
        <p className="folha__suave">Nenhuma pessoa com esse filtro.</p>
      )}
    </div>
  );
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
  podeDesfazer,
  onDesfazer,
  onTentar,
  onVerAtual,
  onGravarMeu,
  onDescartar,
}: {
  readonly estado: Estado;
  readonly pendentes: number;
  readonly conflitos: readonly ConflitoDeCelula[];
  readonly mensagem: string | null;
  readonly podeDesfazer: boolean;
  readonly onDesfazer: () => void;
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
  return (
    <div className="folha__estado-fila" role="status">
      <span className="folha__suave">
        {mensagem ??
          (estado === "salvando" || pendentes > 0 ? "Salvando…" : "Tudo salvo")}
      </span>
      {podeDesfazer ? (
        <Button variant="subtle" onClick={onDesfazer}>
          Desfazer
        </Button>
      ) : null}
    </div>
  );
}

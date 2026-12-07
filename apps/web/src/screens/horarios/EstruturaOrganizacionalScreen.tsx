/**
 * T233 — Estrutura organizacional (Pessoas › Colaboradores), no padrão dos
 * demais módulos.
 *
 * Uma página só para os cadastros usados na lotação dos colaboradores, com
 * abas sublinhadas na ordem do bloco "Cargo e estrutura" da ficha (R-01):
 * Cargos, Departamentos, Áreas, Centros de custo e Unidades. Equipes ficam
 * fora da tela (R-02). Cada aba tem a mesma forma: busca e filtro de situação
 * em pílula (R-04), tabela num cartão com nome (código em cinza), o número de
 * colaboradores e o menu ⋯ (R-05, R-06, R-11), paginação pelo total do
 * servidor (R-12) e janelas estáveis para criar, editar, inativar e reativar
 * (R-07, R-13). A tela só orienta: quem recusa é o servidor.
 */
import * as RadixMenu from "@radix-ui/react-dropdown-menu";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, EmptyState, PageHeader, StatusBadge } from "../../components";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableContainer,
  TableHead,
  TableHeader,
  TableRow,
  TabsList,
  TabsTrigger,
} from "../../ui";
import {
  IconeAbrir,
  IconeBuscar,
  IconeMais,
  IconeMaisAcoes,
} from "../../ui/icones";
import {
  type ColaboradoresPorItemApi,
  contarColaboradoresPorItem,
  listarDepartamentosParaArea,
  listarEmpresas,
} from "../../api/organizacaoClient";
import { PaginacaoSimples } from "../pessoas/PaginacaoSimples";
import {
  type DefinicaoDoTipo,
  type ItemDaEstrutura,
  type TipoDaEstrutura,
  TIPOS_DA_ESTRUTURA,
  g,
  quantidade,
  rotuloDaSituacao,
  rotuloDeNovo,
} from "./estrutura/tiposDaEstrutura";
import {
  JanelaDaSituacao,
  JanelaDoItem,
  type PedidoDoItem,
} from "./estrutura/JanelasDaEstrutura";
import "./EstruturaOrganizacionalScreen.css";

export const ESTRUTURA_ORGANIZACIONAL_TITULO_ID =
  "estrutura-organizacional-titulo";

/** Itens por página, como as demais listas do Pessoas. */
export const TAMANHO_DA_PAGINA = 20;
/** Espera da digitação antes de buscar no servidor. */
const ESPERA_DA_BUSCA_MS = 300;

type Situacao = "" | "ativo" | "inativo";

export interface EstruturaOrganizacionalScreenProps {
  /**
   * T182 — o perfil OPERA a estrutura (criar, editar, inativar e reativar):
   * `rh` e `master_tecnico` (ver `podeOperarEstrutura`). Sem isso a tela é só
   * consulta: nenhum controle de escrita aparece.
   */
  readonly podeOperar?: boolean;
}

interface Lista {
  readonly itens: readonly ItemDaEstrutura[];
  readonly total: number;
}

export function EstruturaOrganizacionalScreen({
  podeOperar = false,
}: EstruturaOrganizacionalScreenProps) {
  const [tipo, setTipo] = useState<TipoDaEstrutura>("cargos");
  const def = TIPOS_DA_ESTRUTURA.find((t) => t.tipo === tipo)!;

  const [busca, setBusca] = useState("");
  const [buscaAplicada, setBuscaAplicada] = useState("");
  const [situacao, setSituacao] = useState<Situacao>("");
  const [pagina, setPagina] = useState(1);
  const [versao, setVersao] = useState(0);

  const [lista, setLista] = useState<Lista | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [falhou, setFalhou] = useState(false);

  const [empresaId, setEmpresaId] = useState<string | null>(null);
  const [contagem, setContagem] = useState<ColaboradoresPorItemApi | null>(
    null,
  );
  const [departamentos, setDepartamentos] = useState<
    readonly { id: string; nome: string; status: string }[]
  >([]);

  const [pedido, setPedido] = useState<PedidoDoItem | null>(null);
  const [mudandoSituacao, setMudandoSituacao] =
    useState<ItemDaEstrutura | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  // Empresa ativa (para criar) e a contagem de colaboradores por item. Sem
  // leitura de colaboradores, a contagem falha e a coluna não aparece.
  const recarregarContagem = useCallback(async (empresa: string | null) => {
    try {
      setContagem(await contarColaboradoresPorItem(empresa ?? undefined));
    } catch {
      setContagem(null);
    }
  }, []);

  useEffect(() => {
    let vivo = true;
    void (async () => {
      let empresa: string | null = null;
      try {
        empresa = (await listarEmpresas()).itens[0]?.id ?? null;
      } catch {
        empresa = null;
      }
      if (!vivo) return;
      setEmpresaId(empresa);
      await recarregarContagem(empresa);
    })();
    return () => {
      vivo = false;
    };
  }, [recarregarContagem]);

  // Departamentos: o nome na coluna das áreas e a lista da janela de área.
  const recarregarDepartamentos = useCallback(async () => {
    try {
      const r = await listarDepartamentosParaArea();
      setDepartamentos(
        r.itens.map((d) => ({ id: d.id, nome: d.nome, status: d.status })),
      );
    } catch {
      setDepartamentos([]);
    }
  }, []);

  useEffect(() => {
    if (tipo === "areas") void recarregarDepartamentos();
  }, [tipo, recarregarDepartamentos]);

  // Busca: espera a digitação parar e volta à primeira página.
  useEffect(() => {
    const termo = busca.trim();
    if (termo === buscaAplicada) return;
    const t = setTimeout(() => {
      setBuscaAplicada(termo);
      setPagina(1);
    }, ESPERA_DA_BUSCA_MS);
    return () => clearTimeout(t);
  }, [busca, buscaAplicada]);

  // A lista: enquanto carrega, a anterior fica, esmaecida.
  const pedidoAtual = useRef(0);
  useEffect(() => {
    const numero = ++pedidoAtual.current;
    setCarregando(true);
    setFalhou(false);
    def
      .listar({
        pagina,
        tamanhoPagina: TAMANHO_DA_PAGINA,
        ...(situacao ? { status: situacao } : {}),
        ...(buscaAplicada ? { busca: buscaAplicada } : {}),
      })
      .then((r) => {
        if (numero !== pedidoAtual.current) return;
        setLista({ itens: r.itens, total: r.total });
      })
      .catch(() => {
        if (numero !== pedidoAtual.current) return;
        setFalhou(true);
      })
      .finally(() => {
        if (numero === pedidoAtual.current) setCarregando(false);
      });
  }, [def, pagina, situacao, buscaAplicada, versao]);

  function trocarDeAba(novo: TipoDaEstrutura) {
    if (novo === tipo) return;
    setTipo(novo);
    setBusca("");
    setBuscaAplicada("");
    setPagina(1);
    setLista(null);
    setAviso(null);
  }

  const contagemDoTipo = contagem ? contagem[def.chaveDaContagem] : null;
  const nomeDoDepartamento = useMemo(
    () => new Map(departamentos.map((d) => [d.id, d.nome])),
    [departamentos],
  );
  const departamentosAtivos = useMemo(
    () => departamentos.filter((d) => d.status === "ativo"),
    [departamentos],
  );

  async function salvarItem(dados: {
    readonly nome: string;
    readonly departamentoId: string;
  }) {
    const editando = pedido?.item ?? null;
    if (editando) {
      await def.atualizar(editando.id, dados.nome);
      setAviso(`${dados.nome} foi ${g(def, "atualizado", "atualizada")}.`);
    } else {
      await def.criar({
        nome: dados.nome,
        empresaId: empresaId ?? "",
        departamentoId: dados.departamentoId,
      });
      setAviso(`${dados.nome} foi ${g(def, "criado", "criada")}.`);
    }
    setPedido(null);
    setVersao((v) => v + 1);
    if (tipo === "departamentos") void recarregarDepartamentos();
  }

  async function mudarSituacao(item: ItemDaEstrutura) {
    const inativando = item.status === "ativo";
    if (inativando) await def.inativar(item.id);
    else await def.reativar(item.id);
    setAviso(
      `${item.nome} foi ${
        inativando
          ? g(def, "inativado", "inativada")
          : g(def, "reativado", "reativada")
      }.`,
    );
    setMudandoSituacao(null);
    setVersao((v) => v + 1);
    void recarregarContagem(empresaId);
    if (tipo === "departamentos") void recarregarDepartamentos();
  }

  const total = lista?.total ?? 0;
  const totalPaginas = Math.max(1, Math.ceil(total / TAMANHO_DA_PAGINA));
  const semFiltro = buscaAplicada === "" && situacao === "";
  const painelId = `estrutura-painel-${tipo}`;

  const opcoesDaSituacao: readonly { valor: Situacao; rotulo: string }[] = [
    { valor: "", rotulo: g(def, "Todos", "Todas") },
    { valor: "ativo", rotulo: g(def, "Ativos", "Ativas") },
    { valor: "inativo", rotulo: g(def, "Inativos", "Inativas") },
  ];
  const situacaoAtual =
    opcoesDaSituacao.find((o) => o.valor === situacao) ?? opcoesDaSituacao[0]!;

  return (
    <div className="estrutura">
      <PageHeader
        headingLevel={1}
        titleId={ESTRUTURA_ORGANIZACIONAL_TITULO_ID}
        title="Estrutura organizacional"
        description={
          podeOperar
            ? "Cargos, departamentos, áreas, centros de custo e unidades usados na lotação dos colaboradores. Também podem ser criados na ficha do colaborador."
            : "Cargos, departamentos, áreas, centros de custo e unidades usados na lotação dos colaboradores. Só o RH altera esta estrutura."
        }
        actions={
          podeOperar ? (
            <Button
              onClick={() => setPedido({ item: null })}
              disabled={!empresaId && !def.pedeDepartamento}
            >
              <IconeMais tamanho={16} />
              {rotuloDeNovo(def)}
            </Button>
          ) : undefined
        }
      />

      <TabsList label="Cadastros da estrutura" className="estrutura__abas">
        {TIPOS_DA_ESTRUTURA.map((t) => (
          <TabsTrigger
            key={t.tipo}
            id={`estrutura-aba-${t.tipo}`}
            selected={t.tipo === tipo}
            controls={`estrutura-painel-${t.tipo}`}
            tabIndex={t.tipo === tipo ? 0 : -1}
            className="estrutura__aba"
            onClick={() => trocarDeAba(t.tipo)}
            onFocus={() => trocarDeAba(t.tipo)}
          >
            {t.aba}
          </TabsTrigger>
        ))}
      </TabsList>

      <section
        id={painelId}
        role="tabpanel"
        aria-labelledby={`estrutura-aba-${tipo}`}
        className="estrutura__painel"
      >
        <div className="estrutura__barra">
          <label className="estrutura__busca">
            <span className="estrutura__busca-icone" aria-hidden="true">
              <IconeBuscar tamanho={16} />
            </span>
            <input
              type="search"
              className="estrutura__campo"
              aria-label={`Buscar ${def.plural} por nome ou código`}
              placeholder="Buscar por nome ou código"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
          </label>

          <DropdownMenu>
            <DropdownMenuTrigger
              className="estrutura__filtro"
              aria-label={`Situação: ${situacaoAtual.rotulo}`}
            >
              <span className="estrutura__filtro-rotulo">Situação:</span>
              <strong>{situacaoAtual.rotulo}</strong>
              <IconeAbrir className="estrutura__seta" tamanho={14} />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="estrutura__lista">
              <RadixMenu.RadioGroup
                value={situacao}
                onValueChange={(v) => {
                  setSituacao(v as Situacao);
                  setPagina(1);
                }}
              >
                {opcoesDaSituacao.map((o) => (
                  <RadixMenu.RadioItem
                    key={o.valor || "todas"}
                    value={o.valor}
                    className="estrutura__opcao"
                  >
                    {o.rotulo}
                    <RadixMenu.ItemIndicator className="estrutura__visto">
                      ✓
                    </RadixMenu.ItemIndicator>
                  </RadixMenu.RadioItem>
                ))}
              </RadixMenu.RadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {aviso ? (
          <p className="estrutura__aviso" role="status">
            {aviso}
          </p>
        ) : null}

        {falhou && !lista ? (
          <div className="estrutura__falha" role="alert">
            <p>
              Não foi possível carregar {g(def, "os", "as")} {def.plural}.
              Verifique a conexão e tente de novo.
            </p>
            <Button variant="secondary" onClick={() => setVersao((v) => v + 1)}>
              Tentar novamente
            </Button>
          </div>
        ) : lista === null ? (
          <p className="estrutura__carregando" role="status">
            Carregando {def.plural}…
          </p>
        ) : lista.itens.length === 0 ? (
          <div className="estrutura__vazio">
            <EmptyState
              headingLevel={2}
              title={
                semFiltro
                  ? `Nenhum${g(def, "", "a")} ${def.singular} ${g(def, "cadastrado", "cadastrada")}`
                  : `Nenhum${g(def, "", "a")} ${def.singular} ${g(def, "encontrado", "encontrada")}`
              }
              {...(!semFiltro
                ? { description: "Tente outra busca ou mude a situação." }
                : podeOperar
                  ? {
                      description: `Crie aqui ou pela ficha do colaborador, ao escolher ${g(def, "o", "a")} ${def.singular}.`,
                      action: (
                        <Button onClick={() => setPedido({ item: null })}>
                          <IconeMais tamanho={16} />
                          {rotuloDeNovo(def)}
                        </Button>
                      ),
                    }
                  : {})}
            />
          </div>
        ) : (
          <div
            className="estrutura__tabela"
            aria-busy={carregando}
            {...(carregando ? { "data-carregando": "" } : {})}
          >
            <TableContainer label={def.aba}>
              <Table>
                <TableCaption visible={false}>{def.aba}</TableCaption>
                <TableHeader>
                  <TableRow>
                    <TableHead>Nome</TableHead>
                    {def.pedeDepartamento ? (
                      <TableHead>Departamento</TableHead>
                    ) : null}
                    {contagemDoTipo ? (
                      <TableHead className="estrutura__numero">
                        Colaboradores
                      </TableHead>
                    ) : null}
                    <TableHead>Situação</TableHead>
                    {podeOperar ? (
                      <TableHead>
                        <span className="estrutura__so-leitor">Ações</span>
                      </TableHead>
                    ) : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {lista.itens.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell>
                        <span className="estrutura__item">
                          <span className="estrutura__nome">{item.nome}</span>
                          <span className="estrutura__codigo">
                            {item.codigo}
                          </span>
                        </span>
                      </TableCell>
                      {def.pedeDepartamento ? (
                        <TableCell>
                          {(item.departamentoId &&
                            nomeDoDepartamento.get(item.departamentoId)) ??
                            "—"}
                        </TableCell>
                      ) : null}
                      {contagemDoTipo ? (
                        <TableCell className="estrutura__numero">
                          {contagemDoTipo[item.id] ?? 0}
                        </TableCell>
                      ) : null}
                      <TableCell>
                        <StatusBadge
                          variant={
                            item.status === "ativo" ? "success" : "neutral"
                          }
                        >
                          {rotuloDaSituacao(def, item.status)}
                        </StatusBadge>
                      </TableCell>
                      {podeOperar ? (
                        <TableCell className="estrutura__celula-acoes">
                          <AcoesDoItem
                            def={def}
                            item={item}
                            onEditar={() => setPedido({ item })}
                            onSituacao={() => setMudandoSituacao(item)}
                          />
                        </TableCell>
                      ) : null}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </div>
        )}

        {lista && lista.itens.length > 0 ? (
          <div className="estrutura__rodape">
            <p className="estrutura__resultados">{quantidade(def, total)}</p>
            <PaginacaoSimples
              rotulo={`Páginas de ${def.plural}`}
              pagina={pagina}
              totalPaginas={totalPaginas}
              carregando={carregando}
              focoEstavel
              onIrPara={setPagina}
            />
          </div>
        ) : null}
        {falhou && lista ? (
          <p className="estrutura__aviso-erro" role="alert">
            Não foi possível atualizar a lista.{" "}
            <button
              type="button"
              className="estrutura__link"
              onClick={() => setVersao((v) => v + 1)}
            >
              Tentar novamente
            </button>
          </p>
        ) : null}
      </section>

      {podeOperar ? (
        <>
          <JanelaDoItem
            def={def}
            pedido={pedido}
            departamentos={departamentosAtivos}
            onSalvar={salvarItem}
            onFechar={() => setPedido(null)}
          />
          <JanelaDaSituacao
            def={def}
            item={mudandoSituacao}
            colaboradores={
              mudandoSituacao && contagemDoTipo
                ? (contagemDoTipo[mudandoSituacao.id] ?? 0)
                : null
            }
            onConfirmar={mudarSituacao}
            onFechar={() => setMudandoSituacao(null)}
          />
        </>
      ) : null}
    </div>
  );
}

/** O menu ⋯ da linha: Editar e Inativar ou Reativar (R-06). */
function AcoesDoItem({
  def,
  item,
  onEditar,
  onSituacao,
}: {
  readonly def: DefinicaoDoTipo;
  readonly item: ItemDaEstrutura;
  readonly onEditar: () => void;
  readonly onSituacao: () => void;
}) {
  const ativo = item.status === "ativo";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="estrutura__acoes"
        aria-label={`Ações d${g(def, "o", "a")} ${def.singular} ${item.nome}`}
      >
        <IconeMaisAcoes tamanho={18} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={onEditar}>Editar</DropdownMenuItem>
        <DropdownMenuItem
          onSelect={onSituacao}
          {...(ativo ? { className: "estrutura__menu-perigo" } : {})}
        >
          {ativo ? "Inativar" : "Reativar"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

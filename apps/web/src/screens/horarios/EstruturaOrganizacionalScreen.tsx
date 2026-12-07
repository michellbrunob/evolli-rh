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
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, EmptyState, PageHeader, StatusBadge } from "../../components";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Input,
  ListaDeEscolha,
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
import { IconeBuscar, IconeMais, IconeMaisAcoes } from "../../ui/icones";
import {
  type ColaboradoresPorItemApi,
  contarColaboradoresPorItem,
  listarDepartamentosParaArea,
  listarEmpresasMulti,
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
  type OpcaoDeVinculo,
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

  // Empresas em que o perfil cria (`null` = a leitura falhou; `undefined` =
  // ainda carregando).
  const [empresas, setEmpresas] = useState<
    readonly OpcaoDeVinculo[] | null | undefined
  >(undefined);
  const [contagem, setContagem] = useState<ColaboradoresPorItemApi | null>(
    null,
  );
  // Departamentos, ativos e inativos (`null` = a leitura falhou; `undefined`
  // = ainda não carregados).
  const [departamentos, setDepartamentos] = useState<
    readonly OpcaoDeVinculo[] | null | undefined
  >(undefined);

  const [pedido, setPedido] = useState<PedidoDoItem | null>(null);
  const [mudandoSituacao, setMudandoSituacao] =
    useState<ItemDaEstrutura | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  // Contagem de colaboradores por item, no escopo da sessão (o mesmo das
  // listas). Sem leitura de colaboradores ela falha e a coluna não aparece.
  // Só a resposta do último pedido vale.
  const pedidoDaContagem = useRef(0);
  const recarregarContagem = useCallback(async () => {
    const numero = ++pedidoDaContagem.current;
    let nova: ColaboradoresPorItemApi | null;
    try {
      nova = await contarColaboradoresPorItem();
    } catch {
      nova = null;
    }
    if (numero === pedidoDaContagem.current) setContagem(nova);
  }, []);

  useEffect(() => {
    void recarregarContagem();
  }, [recarregarContagem]);

  // Empresas em que o perfil cria: com mais de uma, a janela pede a escolha.
  const montada = useRef(true);
  useEffect(() => {
    montada.current = true;
    return () => {
      montada.current = false;
    };
  }, []);
  const recarregarEmpresas = useCallback(async () => {
    let lidas: readonly OpcaoDeVinculo[] | null;
    try {
      lidas = (await listarEmpresasMulti()).itens
        .filter((e) => e.status === "ativo")
        .map((e) => ({ id: e.id, nome: e.nome, status: e.status }));
    } catch {
      lidas = null;
    }
    if (montada.current) setEmpresas(lidas);
  }, []);

  useEffect(() => {
    void recarregarEmpresas();
  }, [recarregarEmpresas]);

  // Departamentos: o nome na coluna das áreas e a lista da janela de área.
  const recarregarDepartamentos = useCallback(async () => {
    try {
      const r = await listarDepartamentosParaArea();
      setDepartamentos(
        r.itens.map((d) => ({ id: d.id, nome: d.nome, status: d.status })),
      );
    } catch {
      if (montada.current) setDepartamentos(null);
      return;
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
        // A página ficou vazia (o último item dela saiu do filtro): volta para
        // a última página que ainda tem itens.
        const ultima = Math.ceil(r.total / TAMANHO_DA_PAGINA);
        if (r.itens.length === 0 && r.total > 0 && ultima < pagina) {
          setPagina(ultima);
          return;
        }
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
    setSituacao("");
    setPagina(1);
    setLista(null);
    setAviso(null);
  }

  const contagemDoTipo = contagem ? contagem[def.chaveDaContagem] : null;
  const equipesDoTipo =
    def.chaveDasEquipes && contagem?.equipesAtivas
      ? contagem.equipesAtivas[def.chaveDasEquipes]
      : null;
  const nomeDoDepartamento = useMemo(
    () => new Map((departamentos ?? []).map((d) => [d.id, d.nome])),
    [departamentos],
  );

  // Abrir a janela de criação refaz a leitura que tinha falhado.
  function abrirCriacao() {
    if (def.pedeDepartamento && departamentos === null) {
      setDepartamentos(undefined);
      void recarregarDepartamentos();
    }
    if (!def.pedeDepartamento && empresas === null) {
      setEmpresas(undefined);
      void recarregarEmpresas();
    }
    setPedido({ item: null });
  }

  async function salvarItem(dados: {
    readonly nome: string;
    readonly departamentoId: string;
    readonly empresaId: string;
  }) {
    const editando = pedido?.item ?? null;
    if (editando) {
      await def.atualizar(editando.id, dados.nome);
      setAviso(`${dados.nome} foi ${g(def, "atualizado", "atualizada")}.`);
    } else {
      await def.criar({
        nome: dados.nome,
        empresaId: dados.empresaId,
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
    void recarregarContagem();
    if (tipo === "departamentos") void recarregarDepartamentos();
  }

  const total = lista?.total ?? 0;
  const totalPaginas = Math.max(1, Math.ceil(total / TAMANHO_DA_PAGINA));
  const semFiltro = buscaAplicada === "" && situacao === "";
  const painelId = `estrutura-painel-${tipo}`;

  const opcoesDaSituacao = [
    { valor: "", rotulo: `Situação: ${g(def, "Todos", "Todas")}` },
    { valor: "ativo", rotulo: g(def, "Ativos", "Ativas") },
    { valor: "inativo", rotulo: g(def, "Inativos", "Inativas") },
  ];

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
            <Button onClick={abrirCriacao}>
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
            className="estrutura__aba"
            onClick={() => trocarDeAba(t.tipo)}
          >
            {t.aba}
          </TabsTrigger>
        ))}
      </TabsList>

      {/* Os painéis das abas não selecionadas existem vazios e ocultos, para
          o `aria-controls` de cada aba apontar para um elemento real. */}
      {TIPOS_DA_ESTRUTURA.filter((t) => t.tipo !== tipo).map((t) => (
        <section
          key={t.tipo}
          id={`estrutura-painel-${t.tipo}`}
          role="tabpanel"
          aria-labelledby={`estrutura-aba-${t.tipo}`}
          hidden
        />
      ))}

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
            <Input
              type="search"
              className="estrutura__campo"
              autoComplete="off"
              aria-label={`Buscar ${def.plural} por nome ou código`}
              placeholder="Buscar por nome ou código"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
          </label>

          <ListaDeEscolha
            className="estrutura__filtro"
            aria-label="Situação"
            opcoes={opcoesDaSituacao}
            valor={situacao}
            onMudar={(v) => {
              setSituacao(v as Situacao);
              setPagina(1);
            }}
          />
        </div>

        {def.pedeDepartamento && departamentos === null ? (
          <p className="estrutura__aviso-erro" role="alert">
            Não foi possível carregar os nomes dos departamentos.{" "}
            <button
              type="button"
              className="estrutura__link"
              onClick={() => {
                setDepartamentos(undefined);
                void recarregarDepartamentos();
              }}
            >
              Tentar novamente
            </button>
          </p>
        ) : null}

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
                        <Button onClick={abrirCriacao}>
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
            departamentos={departamentos}
            empresas={empresas}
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
            equipes={
              mudandoSituacao && equipesDoTipo
                ? (equipesDoTipo[mudandoSituacao.id] ?? 0)
                : 0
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

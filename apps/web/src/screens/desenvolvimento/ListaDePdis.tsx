/**
 * T218 — Colaboradores › Desenvolvimento: a lista de PDIs da empresa (ou do
 * time, para o gestor) com os indicadores do módulo, a busca, as pílulas de
 * status com contagem, os filtros (alertas, gestor, departamento,
 * categoria), a ordenação e as ações de cada linha conforme `acoes` (o
 * servidor decide o que o ator pode fazer agora).
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { EmptyState, FormActions, StatusBadge } from "../../components";
import {
  Button,
  Dialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  ListaDeEscolha,
  Sheet,
} from "../../ui";
import {
  IconeAbrir,
  IconeArquivar,
  IconeAviso,
  IconeBuscar,
  IconeComentario,
  IconeCopiar,
  IconeEditar,
  IconeFiltrar,
  IconeMais,
  IconeMaisAcoes,
  IconeMediaGeral,
  IconeModelo,
  IconeRemover,
  IconeVer,
} from "../../ui/icones";
import { plural } from "../../format/plural";
import type {
  AlertaDaListaPdi,
  EstadoDaListaPdi,
  ItemDaListaDePdis,
  ListaDePdisApi,
  OrdenacaoDaListaPdi,
} from "../../api/listaDePdisClient";
import { PaginacaoSimples } from "../pessoas/PaginacaoSimples";
import { useAvisar } from "../pesquisas/avisos";
import {
  CATEGORIAS_PADRAO_PDI,
  ROTULO_DO_ESTADO,
  ROTULO_DO_FOCO,
  TOM_DO_ESTADO,
} from "./regrasDeDesenvolvimento";
import type {
  OpcaoSimples,
  ServicoDeDesenvolvimento,
} from "./servicoDeDesenvolvimento";
import type { RotaDeDesenvolvimento } from "./rotasDeDesenvolvimento";

export const DESENVOLVIMENTO_TITULO_ID = "desenvolvimento-titulo";

export const TAMANHO_DA_PAGINA_DE_PDIS = 20;
const PAUSA_DA_BUSCA = 300;

type FiltroDeStatus = "todos" | EstadoDaListaPdi;

const STATUS: readonly { valor: FiltroDeStatus; rotulo: string }[] = [
  { valor: "todos", rotulo: "Todos" },
  { valor: "em_andamento", rotulo: "Em andamento" },
  { valor: "pausado", rotulo: "Pausados" },
  { valor: "rascunho", rotulo: "Rascunhos" },
  { valor: "concluido", rotulo: "Concluídos" },
  { valor: "cancelado", rotulo: "Cancelados" },
  { valor: "arquivado", rotulo: "Arquivados" },
];

const ALERTAS: readonly { valor: AlertaDaListaPdi; rotulo: string }[] = [
  { valor: "ponto_vencido", rotulo: "Ponto vencido" },
  { valor: "sem_acompanhamento", rotulo: "Sem acompanhamento" },
  { valor: "prazo_vencido", rotulo: "Período encerrado" },
  { valor: "sem_pontos", rotulo: "Sem pontos" },
];

const ORDENACOES: readonly { valor: OrdenacaoDaListaPdi; rotulo: string }[] = [
  { valor: "recentes", rotulo: "Mais recentes" },
  { valor: "nome", rotulo: "Nome do colaborador" },
  { valor: "progresso", rotulo: "Maior progresso" },
  { valor: "prazo", rotulo: "Fim do período" },
];

interface Filtros {
  readonly alertas: readonly AlertaDaListaPdi[];
  readonly gestorId: string;
  readonly departamentoId: string;
  readonly categoria: string;
}

const SEM_FILTROS: Filtros = {
  alertas: [],
  gestorId: "",
  departamentoId: "",
  categoria: "",
};

function quantosFiltros(f: Filtros): number {
  return (
    f.alertas.length +
    (f.gestorId ? 1 : 0) +
    (f.departamentoId ? 1 : 0) +
    (f.categoria ? 1 : 0)
  );
}

function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  const primeira = partes[0]?.[0] ?? "";
  const ultima =
    partes.length > 1 ? (partes[partes.length - 1]?.[0] ?? "") : "";
  return `${primeira}${ultima}`.toLocaleUpperCase("pt-BR");
}

/** "Mostrando 21–40 de 45 PDIs" (a faixa da página atual). */
export function textoDaContagem(
  pagina: number,
  naPagina: number,
  total: number,
): string {
  if (total === 0 || naPagina === 0) return plural(total, "PDI", "PDIs");
  const primeiro = (pagina - 1) * TAMANHO_DA_PAGINA_DE_PDIS + 1;
  const ultimo = primeiro + naPagina - 1;
  return `Mostrando ${primeiro}–${ultimo} de ${plural(total, "PDI", "PDIs")}`;
}

/** A rota que a linha abre: o rascunho volta ao assistente. */
export function rotaDaLinha(item: ItemDaListaDePdis): RotaDeDesenvolvimento {
  return item.estado === "rascunho"
    ? { tela: "rascunho", id: item.id }
    : { tela: "pdi", id: item.id };
}

export function ListaDePdis({
  servico,
  onNavegar,
}: {
  readonly servico: ServicoDeDesenvolvimento;
  readonly onNavegar: (rota: RotaDeDesenvolvimento) => void;
}) {
  const avisar = useAvisar();
  const [dados, setDados] = useState<ListaDePdisApi | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [falhou, setFalhou] = useState<false | "erro" | "sem-empresa">(false);
  const [versao, setVersao] = useState(0);
  const [status, setStatus] = useState<FiltroDeStatus>("todos");
  const [busca, setBusca] = useState("");
  const [buscaAplicada, setBuscaAplicada] = useState("");
  const [filtros, setFiltros] = useState<Filtros>(SEM_FILTROS);
  const [ordenar, setOrdenar] = useState<OrdenacaoDaListaPdi>("recentes");
  const [pagina, setPagina] = useState(1);
  const [comIndicadores, setComIndicadores] = useState(true);
  const [arquivar, setArquivar] = useState<ItemDaListaDePdis | null>(null);
  const [excluir, setExcluir] = useState<ItemDaListaDePdis | null>(null);
  const [duplicar, setDuplicar] = useState<ItemDaListaDePdis | null>(null);

  const recarregar = useCallback(() => setVersao((v) => v + 1), []);

  useEffect(() => {
    const t = setTimeout(() => {
      setBuscaAplicada(busca.trim());
      setPagina(1);
    }, PAUSA_DA_BUSCA);
    return () => clearTimeout(t);
  }, [busca]);

  useEffect(() => {
    let vivo = true;
    setCarregando(true);
    setFalhou(false);
    Promise.resolve(
      servico.listarPdis({
        busca: buscaAplicada,
        ...(status !== "todos" ? { estado: [status] } : {}),
        alerta: filtros.alertas,
        ...(filtros.gestorId ? { gestorId: filtros.gestorId } : {}),
        ...(filtros.departamentoId
          ? { departamentoId: filtros.departamentoId }
          : {}),
        ...(filtros.categoria ? { categoria: filtros.categoria } : {}),
        ordenar,
        pagina,
        tamanhoPagina: TAMANHO_DA_PAGINA_DE_PDIS,
      }),
    )
      .then((d) => {
        if (!vivo) return;
        setDados(d);
        setCarregando(false);
      })
      .catch((erro: unknown) => {
        if (!vivo) return;
        const codigo = (erro as { status?: unknown } | null)?.status;
        setFalhou(codigo === 403 ? "sem-empresa" : "erro");
        setCarregando(false);
      });
    return () => {
      vivo = false;
    };
  }, [servico, versao, buscaAplicada, status, filtros, ordenar, pagina]);

  const nenhumFiltro =
    status === "todos" && buscaAplicada === "" && quantosFiltros(filtros) === 0;
  const semNenhum =
    dados !== null &&
    nenhumFiltro &&
    dados.contagens.todos + dados.contagens.arquivado === 0;
  const podeCriar = dados?.podeCriar ?? false;

  const limparFiltros = () => {
    setStatus("todos");
    setBusca("");
    setBuscaAplicada("");
    setFiltros(SEM_FILTROS);
    setPagina(1);
  };

  const totalPaginas = dados
    ? Math.max(1, Math.ceil(dados.total / TAMANHO_DA_PAGINA_DE_PDIS))
    : 1;

  return (
    <div className="desenvolvimento">
      <header className="desenvolvimento__cabecalho">
        <div className="desenvolvimento__titulos">
          <h1
            id={DESENVOLVIMENTO_TITULO_ID}
            className="desenvolvimento__titulo"
            tabIndex={-1}
          >
            Desenvolvimento
          </h1>
          <p className="desenvolvimento__subtitulo">
            Planos de desenvolvimento individual (PDI) das pessoas da empresa.
          </p>
        </div>
        <div className="desenvolvimento__acoes-topo">
          <Button
            onClick={() => onNavegar({ tela: "modelos", origem: "sistema" })}
          >
            <IconeModelo tamanho={16} />
            Modelos
          </Button>
          {podeCriar ? <BotaoNovoPdi onNavegar={onNavegar} /> : null}
        </div>
      </header>

      {falhou === "sem-empresa" ? (
        <p className="desenvolvimento__nota" role="status">
          Escolha uma empresa ativa no menu para ver os PDIs.
        </p>
      ) : falhou ? (
        <div className="desenvolvimento__caixa-erro" role="alert">
          <p>Não foi possível carregar os PDIs.</p>
          <Button onClick={recarregar}>Tentar novamente</Button>
        </div>
      ) : dados === null ? (
        <EsqueletoDaLista />
      ) : semNenhum ? (
        <ComecarPrimeiroPdi
          podeCriar={podeCriar}
          ativos={dados.indicadores.ativos}
          onNavegar={onNavegar}
        />
      ) : (
        <>
          {comIndicadores ? (
            <IndicadoresDosPdis indicadores={dados.indicadores} />
          ) : null}

          <div className="desenvolvimento__barra">
            <label className="desenvolvimento__busca">
              <IconeBuscar tamanho={16} />
              <input
                type="search"
                aria-label="Buscar por colaborador ou título do PDI"
                placeholder="Buscar por colaborador ou PDI"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
              />
            </label>
            <PainelDeFiltros
              servico={servico}
              filtros={filtros}
              total={dados.total}
              onMudar={(f) => {
                setFiltros(f);
                setPagina(1);
              }}
            />
            <div className="desenvolvimento__barra-direita">
              <div className="desenvolvimento__ordenar">
                <span id="desenvolvimento-ordenar-rotulo">Ordenar</span>
                <ListaDeEscolha
                  aria-labelledby="desenvolvimento-ordenar-rotulo"
                  opcoes={ORDENACOES}
                  valor={ordenar}
                  direcao="abaixo"
                  onMudar={(v) => {
                    setOrdenar(v as OrdenacaoDaListaPdi);
                    setPagina(1);
                  }}
                />
              </div>
              <Button
                aria-pressed={comIndicadores}
                onClick={() => setComIndicadores((v) => !v)}
              >
                <IconeMediaGeral tamanho={16} />
                Indicadores
              </Button>
            </div>
          </div>

          <div
            className="desenvolvimento__pilulas"
            role="group"
            aria-label="Status do PDI"
          >
            {STATUS.map((s) => (
              <button
                key={s.valor}
                type="button"
                className="desenvolvimento__pilula"
                aria-pressed={status === s.valor}
                onClick={() => {
                  setStatus(s.valor);
                  setPagina(1);
                }}
              >
                {s.rotulo}
                <span className="desenvolvimento__pilula-contagem">
                  {dados.contagens[s.valor]}
                </span>
              </button>
            ))}
          </div>

          <div
            className="desenvolvimento__tabela-caixa"
            aria-busy={carregando}
            {...(carregando ? { "data-carregando": "" } : {})}
          >
            <table className="desenvolvimento__tabela" aria-label="PDIs">
              <colgroup>
                <col className="desenvolvimento__col-pessoa" />
                <col className="desenvolvimento__col-pdi" />
                <col className="desenvolvimento__col-progresso" />
                <col className="desenvolvimento__col-gestor" />
                <col className="desenvolvimento__col-status" />
                <col className="desenvolvimento__col-acoes" />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">Colaborador</th>
                  <th scope="col">PDI</th>
                  <th scope="col">Progresso</th>
                  <th scope="col">Gestor</th>
                  <th scope="col">Status</th>
                  <th scope="col">
                    <span className="desenvolvimento__so-leitor">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {dados.itens.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="desenvolvimento__vazio">
                      <EmptyState
                        headingLevel={2}
                        icon={<IconeBuscar tamanho={20} />}
                        title="Nenhum PDI encontrado"
                        description="Tente outra busca ou limpe os filtros para ver todos os PDIs."
                        action={
                          <Button onClick={limparFiltros}>
                            Limpar filtros
                          </Button>
                        }
                      />
                    </td>
                  </tr>
                ) : (
                  dados.itens.map((item) => (
                    <LinhaDoPdi
                      key={item.id}
                      item={item}
                      podeCriar={podeCriar}
                      onAbrir={() => onNavegar(rotaDaLinha(item))}
                      onDuplicar={() => setDuplicar(item)}
                      onArquivar={() => setArquivar(item)}
                      onExcluir={() => setExcluir(item)}
                    />
                  ))
                )}
              </tbody>
            </table>
            <div className="desenvolvimento__tabela-rodape">
              <span>
                {textoDaContagem(pagina, dados.itens.length, dados.total)}
              </span>
              <PaginacaoSimples
                rotulo="Páginas de PDIs"
                pagina={pagina}
                totalPaginas={totalPaginas}
                carregando={carregando}
                focoEstavel
                onIrPara={setPagina}
              />
            </div>
          </div>
        </>
      )}

      <JanelaDeArquivar
        item={arquivar}
        servico={servico}
        onFechar={() => setArquivar(null)}
        onFeito={(item) => {
          setArquivar(null);
          avisar(`PDI de ${item.colaborador.nome} arquivado.`);
          recarregar();
        }}
      />
      <JanelaDeExcluir
        item={excluir}
        servico={servico}
        onFechar={() => setExcluir(null)}
        onFeito={(item) => {
          setExcluir(null);
          avisar(`Rascunho de ${item.colaborador.nome} excluído.`);
          recarregar();
        }}
      />
      <JanelaDeDuplicar
        item={duplicar}
        servico={servico}
        onFechar={() => setDuplicar(null)}
        onFeito={(novoId, pessoa) => {
          setDuplicar(null);
          avisar(`Rascunho criado para ${pessoa}.`, {
            texto: "Revise os prazos e as datas antes de ativar.",
          });
          onNavegar({ tela: "rascunho", id: novoId });
        }}
      />
    </div>
  );
}

function BotaoNovoPdi({
  onNavegar,
}: {
  readonly onNavegar: (rota: RotaDeDesenvolvimento) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="primary">
          <IconeMais tamanho={16} />
          Novo PDI
          <IconeAbrir tamanho={12} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="desenvolvimento__menu">
        <DropdownMenuItem
          icone={<IconeModelo tamanho={16} />}
          onSelect={() => onNavegar({ tela: "modelos", origem: "sistema" })}
        >
          <span className="desenvolvimento__menu-texto">
            <span>Usar um modelo</span>
            <span className="desenvolvimento__suave">
              Do sistema ou criado pela empresa
            </span>
          </span>
        </DropdownMenuItem>
        <DropdownMenuItem
          icone={<IconeEditar tamanho={16} />}
          onSelect={() => onNavegar({ tela: "novoPdi" })}
        >
          <span className="desenvolvimento__menu-texto">
            <span>Do zero</span>
            <span className="desenvolvimento__suave">
              Você monta as categorias, os pontos e os entregáveis
            </span>
          </span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function IndicadoresDosPdis({
  indicadores: i,
}: {
  readonly indicadores: ListaDePdisApi["indicadores"];
}) {
  return (
    <section className="desenvolvimento__indicadores" aria-label="Indicadores">
      <div className="desenvolvimento__indicador">
        <span className="desenvolvimento__indicador-rotulo">
          <IconeModelo tamanho={16} />
          PDIs em andamento
        </span>
        <span className="desenvolvimento__indicador-valor">
          {i.emAndamento}
          <span className="desenvolvimento__indicador-sufixo">
            {`de ${plural(i.ativos, "ativo", "ativos")}`}
          </span>
        </span>
        <span className="desenvolvimento__suave">
          {`${i.percentualDoTime}% do time tem um PDI em andamento`}
        </span>
      </div>
      <div className="desenvolvimento__indicador">
        <span className="desenvolvimento__indicador-rotulo">
          <IconeMediaGeral tamanho={16} />
          Progresso médio
        </span>
        <span className="desenvolvimento__indicador-valor">
          {`${i.progressoMedio}%`}
        </span>
        <span
          className="desenvolvimento__barra-progresso desenvolvimento__barra-progresso--indicador"
          role="progressbar"
          aria-label="Progresso médio dos PDIs em andamento"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={i.progressoMedio}
        >
          <span style={{ width: `${i.progressoMedio}%` }} />
        </span>
        {i.emAndamento === 0 ? (
          <span className="desenvolvimento__suave">
            Nenhum PDI em andamento
          </span>
        ) : null}
      </div>
      <div className="desenvolvimento__indicador">
        <span className="desenvolvimento__indicador-rotulo">
          <IconeAviso tamanho={16} />
          Pontos vencidos
        </span>
        <span
          className="desenvolvimento__indicador-valor"
          {...(i.pontosVencidos > 0 ? { "data-alerta": "" } : {})}
        >
          {i.pontosVencidos}
        </span>
        <span className="desenvolvimento__suave">
          Passaram do prazo sem todas as entregas
        </span>
      </div>
      <div className="desenvolvimento__indicador">
        <span className="desenvolvimento__indicador-rotulo">
          <IconeComentario tamanho={16} />
          Sem acompanhamento
        </span>
        <span
          className="desenvolvimento__indicador-valor"
          {...(i.semAcompanhamento > 0 ? { "data-alerta": "" } : {})}
        >
          {i.semAcompanhamento}
          <span className="desenvolvimento__indicador-sufixo">
            {i.semAcompanhamento === 1 ? "PDI" : "PDIs"}
          </span>
        </span>
        <span className="desenvolvimento__suave">
          A conversa prevista passou há mais de 7 dias sem registro
        </span>
      </div>
    </section>
  );
}

function EsqueletoDaLista() {
  return (
    <div
      className="desenvolvimento__esqueleto"
      role="status"
      aria-label="Carregando PDIs…"
    >
      <div className="desenvolvimento__esqueleto-indicadores">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} />
        ))}
      </div>
      {[0, 1, 2, 3, 4].map((i) => (
        <span key={i} className="desenvolvimento__esqueleto-linha" />
      ))}
    </div>
  );
}

function ComecarPrimeiroPdi({
  podeCriar,
  ativos,
  onNavegar,
}: {
  readonly podeCriar: boolean;
  readonly ativos: number;
  readonly onNavegar: (rota: RotaDeDesenvolvimento) => void;
}) {
  if (!podeCriar) {
    return (
      <p className="desenvolvimento__nota">
        Ainda não há PDIs. Quem cria PDIs é o RH ou o DP.
      </p>
    );
  }
  return (
    <section
      className="desenvolvimento__comecar"
      aria-labelledby="desenvolvimento-comecar-titulo"
    >
      <h2
        id="desenvolvimento-comecar-titulo"
        className="desenvolvimento__comecar-titulo"
      >
        Nenhum PDI ainda
      </h2>
      <p className="desenvolvimento__comecar-texto">
        Escolha como criar o primeiro. Cada PDI reúne pontos a desenvolver,
        entregas com prazo e conversas com o gestor.
      </p>
      <div className="desenvolvimento__caminhos">
        <div className="desenvolvimento__caminho">
          <IconeModelo tamanho={20} />
          <h3>Começar por um modelo</h3>
          <p className="desenvolvimento__suave">
            Pontos e entregas prontos, copiados para o PDI e editáveis.
          </p>
          <Button
            onClick={() => onNavegar({ tela: "modelos", origem: "sistema" })}
          >
            Ver modelos
          </Button>
        </div>
        <div className="desenvolvimento__caminho">
          <IconeEditar tamanho={20} />
          <h3>Começar do zero</h3>
          <p className="desenvolvimento__suave">
            Monte as categorias, os pontos e as entregas do seu jeito, no
            assistente de Novo PDI.
          </p>
          <Button onClick={() => onNavegar({ tela: "novoPdi" })}>
            Criar do zero
          </Button>
        </div>
      </div>
      <p className="desenvolvimento__suave desenvolvimento__comecar-rodape">
        {`${plural(ativos, "pessoa ativa pode", "pessoas ativas podem")} ter um PDI. O gestor de cada uma conduz as conversas.`}
      </p>
    </section>
  );
}

function SelosDeAlerta({ item }: { readonly item: ItemDaListaDePdis }) {
  const a = item.alertas;
  return (
    <>
      {a.pontoVencido ? (
        <StatusBadge variant="danger">
          {a.pontosVencidos > 1
            ? `${a.pontosVencidos} pontos vencidos`
            : "Ponto vencido"}
        </StatusBadge>
      ) : null}
      {a.semAcompanhamento ? (
        <StatusBadge variant="warning">Sem acompanhamento</StatusBadge>
      ) : null}
      {a.prazoVencido ? (
        <StatusBadge variant="danger">Período encerrado</StatusBadge>
      ) : null}
      {a.semPontos ? (
        <StatusBadge variant="neutral">Sem pontos</StatusBadge>
      ) : null}
    </>
  );
}

function LinhaDoPdi({
  item,
  podeCriar,
  onAbrir,
  onDuplicar,
  onArquivar,
  onExcluir,
}: {
  readonly item: ItemDaListaDePdis;
  readonly podeCriar: boolean;
  readonly onAbrir: () => void;
  readonly onDuplicar: () => void;
  readonly onArquivar: () => void;
  readonly onExcluir: () => void;
}) {
  const estado: EstadoDaListaPdi = item.arquivado ? "arquivado" : item.estado;
  const titulo = item.titulo?.trim() || "PDI sem título";
  const detalhe = [
    item.foco ? ROTULO_DO_FOCO[item.foco] : null,
    item.cargoAlvo ? item.cargoAlvo.nome : null,
    item.modeloOrigem ? `modelo ${item.modeloOrigem.nome}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  // P1-01: uma API antiga pode não mandar `acoes`.
  const acoes = item.acoes ?? [];
  const podeArquivar = acoes.includes("arquivar");
  const podeExcluir = acoes.includes("excluir");
  return (
    <tr
      onClick={(e) => {
        const alvo = e.target as HTMLElement;
        if (!e.currentTarget.contains(alvo) || alvo.closest("[data-sem-linha]"))
          return;
        onAbrir();
      }}
    >
      <td>
        <span className="desenvolvimento__pessoa">
          <span className="desenvolvimento__avatar" aria-hidden="true">
            {iniciais(item.colaborador.nome)}
          </span>
          <span className="desenvolvimento__pessoa-texto">
            <span className="desenvolvimento__forte">
              {item.colaborador.nome}
            </span>
            <span className="desenvolvimento__suave">
              {item.departamento?.nome ?? "Sem departamento"}
            </span>
          </span>
        </span>
      </td>
      <td>
        <button
          type="button"
          className="desenvolvimento__abrir"
          aria-label={`Abrir o PDI ${titulo} de ${item.colaborador.nome}`}
          onClick={(e) => {
            e.stopPropagation();
            onAbrir();
          }}
        >
          <span className="desenvolvimento__forte">{titulo}</span>
          <span className="desenvolvimento__suave">
            {detalhe ||
              (item.mesAtual && item.duracaoMeses
                ? `mês ${item.mesAtual} de ${item.duracaoMeses}`
                : "—")}
          </span>
        </button>
      </td>
      <td>
        {item.estado === "rascunho" ? (
          <span className="desenvolvimento__suave">—</span>
        ) : (
          <span className="desenvolvimento__progresso">
            <span className="desenvolvimento__progresso-linha">
              <span
                className="desenvolvimento__barra-progresso"
                role="progressbar"
                aria-label={`Progresso do PDI de ${item.colaborador.nome}`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={item.progresso}
              >
                <span style={{ width: `${item.progresso}%` }} />
              </span>
              <span className="desenvolvimento__forte">{`${item.progresso}%`}</span>
            </span>
            <span className="desenvolvimento__suave">
              {`${item.entregaveis.concluidos} de ${plural(item.entregaveis.total, "entregável", "entregáveis")}`}
            </span>
          </span>
        )}
      </td>
      <td>
        {item.gestorResponsavel ? (
          item.gestorResponsavel.nome
        ) : (
          <span className="desenvolvimento__suave">Sem gestor</span>
        )}
      </td>
      <td>
        <span className="desenvolvimento__status">
          <StatusBadge variant={TOM_DO_ESTADO[estado]}>
            {ROTULO_DO_ESTADO[estado]}
          </StatusBadge>
          <SelosDeAlerta item={item} />
        </span>
      </td>
      <td data-sem-linha="">
        <div className="desenvolvimento__acoes-linha">
          <DropdownMenu>
            <DropdownMenuTrigger
              className="desenvolvimento__menu-botao"
              aria-label={`Ações do PDI de ${item.colaborador.nome}`}
            >
              <IconeMaisAcoes tamanho={18} />
            </DropdownMenuTrigger>
            <DropdownMenuContent className="desenvolvimento__menu">
              <DropdownMenuItem
                icone={
                  item.estado === "rascunho" ? (
                    <IconeEditar tamanho={16} />
                  ) : (
                    <IconeVer tamanho={16} />
                  )
                }
                onSelect={onAbrir}
              >
                {item.estado === "rascunho"
                  ? "Continuar rascunho"
                  : "Abrir PDI"}
              </DropdownMenuItem>
              {podeCriar ? (
                <DropdownMenuItem
                  icone={<IconeCopiar tamanho={16} />}
                  onSelect={onDuplicar}
                >
                  Duplicar para outra pessoa
                </DropdownMenuItem>
              ) : null}
              {podeArquivar || podeExcluir ? <DropdownMenuSeparator /> : null}
              {podeArquivar ? (
                <DropdownMenuItem
                  icone={<IconeArquivar tamanho={16} />}
                  onSelect={onArquivar}
                >
                  Arquivar
                </DropdownMenuItem>
              ) : null}
              {podeExcluir ? (
                <DropdownMenuItem
                  className="desenvolvimento__menu-perigo"
                  icone={<IconeRemover tamanho={16} />}
                  onSelect={onExcluir}
                >
                  Excluir rascunho
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </td>
    </tr>
  );
}

function PainelDeFiltros({
  servico,
  filtros,
  total,
  onMudar,
}: {
  readonly servico: ServicoDeDesenvolvimento;
  readonly filtros: Filtros;
  /** Quantos PDIs a lista mostra com os filtros de agora. */
  readonly total: number;
  readonly onMudar: (f: Filtros) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [gestores, setGestores] = useState<readonly OpcaoSimples[] | null>(
    null,
  );
  const [departamentos, setDepartamentos] = useState<
    readonly OpcaoSimples[] | null
  >(null);
  // As opções carregam na primeira abertura (uma vez).
  useEffect(() => {
    if (!aberto) return;
    if (gestores === null) {
      Promise.resolve(
        servico.listarPdis({
          estado: [
            "rascunho",
            "em_andamento",
            "pausado",
            "concluido",
            "cancelado",
            "arquivado",
          ],
          tamanhoPagina: 100,
        }),
      )
        .then((d) => {
          const mapa = new Map<string, string>();
          for (const i of d.itens)
            if (i.gestorResponsavel)
              mapa.set(i.gestorResponsavel.id, i.gestorResponsavel.nome);
          setGestores(
            [...mapa]
              .map(([id, nome]) => ({ id, nome }))
              .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
          );
        })
        .catch(() => setGestores([]));
    }
    if (departamentos === null) {
      Promise.resolve(servico.listarDepartamentos())
        .then(setDepartamentos)
        .catch(() => setDepartamentos([]));
    }
  }, [aberto, gestores, departamentos, servico]);

  const n = quantosFiltros(filtros);
  const opcoesDeGestor = useMemo(
    () => [
      { valor: "", rotulo: "Todos os gestores" },
      ...(gestores ?? []).map((g) => ({ valor: g.id, rotulo: g.nome })),
    ],
    [gestores],
  );
  const opcoesDeDepartamento = useMemo(
    () => [
      { valor: "", rotulo: "Todos os departamentos" },
      ...(departamentos ?? []).map((d) => ({ valor: d.id, rotulo: d.nome })),
    ],
    [departamentos],
  );
  const opcoesDeCategoria = [
    { valor: "", rotulo: "Todas as categorias" },
    ...CATEGORIAS_PADRAO_PDI.map((c) => ({ valor: c.chave, rotulo: c.nome })),
  ];

  return (
    <>
      <Button aria-haspopup="dialog" onClick={() => setAberto(true)}>
        <IconeFiltrar tamanho={16} />
        Filtrar
        {n > 0 ? (
          <span
            className="desenvolvimento__contagem"
            aria-label={plural(n, "filtro aplicado", "filtros aplicados")}
          >
            {n}
          </span>
        ) : null}
      </Button>
      <Sheet
        aberto={aberto}
        titulo="Filtros"
        subtitulo={`${plural(total, "PDI", "PDIs")} com estes filtros`}
        onFechar={() => setAberto(false)}
        acaoDoCabecalho={
          n > 0 ? (
            <Button variant="subtle" onClick={() => onMudar(SEM_FILTROS)}>
              Limpar tudo
            </Button>
          ) : undefined
        }
        rodape={
          <FormActions>
            <Button variant="primary" onClick={() => setAberto(false)}>
              {`Ver ${plural(total, "PDI", "PDIs")}`}
            </Button>
          </FormActions>
        }
      >
        <div
          className="desenvolvimento__filtros-gaveta"
          role="group"
          aria-label="Filtros dos PDIs"
        >
          <fieldset className="desenvolvimento__grupo-filtro">
            <legend>Alertas (só PDIs em andamento)</legend>
            {ALERTAS.map((a) => (
              <label key={a.valor} className="desenvolvimento__marcacao">
                <input
                  type="checkbox"
                  checked={filtros.alertas.includes(a.valor)}
                  onChange={(e) =>
                    onMudar({
                      ...filtros,
                      alertas: e.target.checked
                        ? [...filtros.alertas, a.valor]
                        : filtros.alertas.filter((x) => x !== a.valor),
                    })
                  }
                />
                {a.rotulo}
              </label>
            ))}
          </fieldset>
          <div className="desenvolvimento__grupo-filtro">
            <span id="desenvolvimento-filtro-gestor">Gestor</span>
            <ListaDeEscolha
              aria-labelledby="desenvolvimento-filtro-gestor"
              opcoes={opcoesDeGestor}
              valor={filtros.gestorId}
              direcao="abaixo"
              onMudar={(v) => onMudar({ ...filtros, gestorId: v })}
            />
          </div>
          <div className="desenvolvimento__grupo-filtro">
            <span id="desenvolvimento-filtro-departamento">Departamento</span>
            <ListaDeEscolha
              aria-labelledby="desenvolvimento-filtro-departamento"
              opcoes={opcoesDeDepartamento}
              valor={filtros.departamentoId}
              direcao="abaixo"
              onMudar={(v) => onMudar({ ...filtros, departamentoId: v })}
            />
          </div>
          <div className="desenvolvimento__grupo-filtro">
            <span id="desenvolvimento-filtro-categoria">
              Categoria do plano
            </span>
            <ListaDeEscolha
              aria-labelledby="desenvolvimento-filtro-categoria"
              opcoes={opcoesDeCategoria}
              valor={filtros.categoria}
              direcao="abaixo"
              onMudar={(v) => onMudar({ ...filtros, categoria: v })}
            />
          </div>
        </div>
      </Sheet>
    </>
  );
}

function JanelaDeArquivar({
  item,
  servico,
  onFechar,
  onFeito,
}: {
  readonly item: ItemDaListaDePdis | null;
  readonly servico: ServicoDeDesenvolvimento;
  readonly onFechar: () => void;
  readonly onFeito: (item: ItemDaListaDePdis) => void;
}) {
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    setErro(null);
    setEnviando(false);
  }, [item]);
  async function confirmar() {
    if (!item) return;
    setEnviando(true);
    setErro(null);
    try {
      await servico.arquivarPdi(item.id);
      onFeito(item);
    } catch (e) {
      setErro(mensagemDaFalha(e, "arquivar"));
      setEnviando(false);
    }
  }
  return (
    <Dialog
      aberto={item !== null}
      titulo="Arquivar PDI?"
      icone={<IconeArquivar tamanho={20} />}
      descricao={
        item
          ? `O PDI de ${item.colaborador.nome} sai da lista e continua guardado no histórico da ficha.`
          : ""
      }
      bloqueado={enviando}
      onFechar={onFechar}
      rodape={
        <FormActions>
          <Button data-acao-segura onClick={onFechar} disabled={enviando}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            onClick={() => void confirmar()}
            disabled={enviando}
          >
            {enviando ? "Arquivando…" : "Arquivar"}
          </Button>
        </FormActions>
      }
    >
      {erro ? (
        <p className="desenvolvimento__erro" role="alert">
          {erro}
        </p>
      ) : null}
    </Dialog>
  );
}

function JanelaDeExcluir({
  item,
  servico,
  onFechar,
  onFeito,
}: {
  readonly item: ItemDaListaDePdis | null;
  readonly servico: ServicoDeDesenvolvimento;
  readonly onFechar: () => void;
  readonly onFeito: (item: ItemDaListaDePdis) => void;
}) {
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    setErro(null);
    setEnviando(false);
  }, [item]);
  async function confirmar() {
    if (!item) return;
    setEnviando(true);
    setErro(null);
    try {
      await servico.excluirPdi(item.id);
      onFeito(item);
    } catch (e) {
      setErro(mensagemDaFalha(e, "excluir"));
      setEnviando(false);
    }
  }
  return (
    <Dialog
      aberto={item !== null}
      titulo="Excluir rascunho?"
      destrutiva
      papel="alertdialog"
      icone={<IconeRemover tamanho={20} />}
      descricao={
        item
          ? `O rascunho do PDI de ${item.colaborador.nome} e os arquivos anexados a ele são apagados. Não dá para desfazer.`
          : ""
      }
      bloqueado={enviando}
      onFechar={onFechar}
      rodape={
        <FormActions>
          <Button data-acao-segura onClick={onFechar} disabled={enviando}>
            Cancelar
          </Button>
          <Button
            variant="danger"
            onClick={() => void confirmar()}
            disabled={enviando}
          >
            {enviando ? "Excluindo…" : "Excluir rascunho"}
          </Button>
        </FormActions>
      }
    >
      {erro ? (
        <p className="desenvolvimento__erro" role="alert">
          {erro}
        </p>
      ) : null}
    </Dialog>
  );
}

function JanelaDeDuplicar({
  item,
  servico,
  onFechar,
  onFeito,
}: {
  readonly item: ItemDaListaDePdis | null;
  readonly servico: ServicoDeDesenvolvimento;
  readonly onFechar: () => void;
  readonly onFeito: (novoId: string, pessoa: string) => void;
}) {
  const [busca, setBusca] = useState("");
  const [opcoes, setOpcoes] = useState<readonly OpcaoSimples[] | null>(null);
  const [escolhida, setEscolhida] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    setBusca("");
    setEscolhida("");
    setErro(null);
    setEnviando(false);
    setOpcoes(null);
  }, [item]);

  useEffect(() => {
    if (!item) return;
    let vivo = true;
    const t = setTimeout(() => {
      Promise.resolve(servico.buscarAtivos(busca.trim()))
        .then((r) => {
          if (vivo) setOpcoes(r.filter((p) => p.id !== item.colaborador.id));
        })
        .catch(() => {
          if (vivo) setOpcoes([]);
        });
    }, PAUSA_DA_BUSCA);
    return () => {
      vivo = false;
      clearTimeout(t);
    };
  }, [busca, item, servico]);

  const pessoa = opcoes?.find((o) => o.id === escolhida) ?? null;

  async function confirmar() {
    if (!item) return;
    if (!pessoa) {
      setErro("Escolha a pessoa que vai receber a cópia.");
      return;
    }
    setEnviando(true);
    setErro(null);
    try {
      const novo = await servico.duplicarPdi(item.id, pessoa.id);
      onFeito(novo.id, pessoa.nome);
    } catch (e) {
      setErro(mensagemDaFalha(e, "duplicar"));
      setEnviando(false);
    }
  }

  return (
    <Dialog
      aberto={item !== null}
      titulo="Duplicar para outra pessoa"
      icone={<IconeCopiar tamanho={20} />}
      descricao="A cópia leva as categorias, os pontos e os entregáveis com os pesos. Prazos, datas e entregas ficam em branco, num rascunho."
      bloqueado={enviando}
      onFechar={onFechar}
      rodape={
        <FormActions>
          <Button data-acao-segura onClick={onFechar} disabled={enviando}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            onClick={() => void confirmar()}
            disabled={enviando}
          >
            {enviando ? "Duplicando…" : "Duplicar"}
          </Button>
        </FormActions>
      }
    >
      <div className="desenvolvimento__campo">
        <label htmlFor="desenvolvimento-duplicar-busca">
          Buscar pessoa ativa
        </label>
        <input
          id="desenvolvimento-duplicar-busca"
          type="search"
          className="desenvolvimento__entrada"
          value={busca}
          placeholder="Nome ou matrícula"
          onChange={(e) => setBusca(e.target.value)}
        />
      </div>
      <div
        className="desenvolvimento__escolhas"
        role="radiogroup"
        aria-label="Pessoa que recebe a cópia"
        aria-busy={opcoes === null}
      >
        {opcoes === null ? (
          <p className="desenvolvimento__suave">Buscando pessoas…</p>
        ) : opcoes.length === 0 ? (
          <p className="desenvolvimento__suave">
            Nenhuma pessoa ativa encontrada.
          </p>
        ) : (
          opcoes.map((o) => (
            <label key={o.id} className="desenvolvimento__escolha">
              <input
                type="radio"
                name="desenvolvimento-duplicar-pessoa"
                value={o.id}
                checked={escolhida === o.id}
                onChange={() => {
                  setEscolhida(o.id);
                  setErro(null);
                }}
              />
              <span className="desenvolvimento__avatar" aria-hidden="true">
                {iniciais(o.nome)}
              </span>
              {o.nome}
            </label>
          ))
        )}
      </div>
      {erro ? (
        <p className="desenvolvimento__erro" role="alert">
          {erro}
        </p>
      ) : null}
    </Dialog>
  );
}

/** O texto da falha de uma ação da linha (código do servidor quando há). */
export function mensagemDaFalha(
  erro: unknown,
  acao: "arquivar" | "excluir" | "duplicar",
): string {
  const e = erro as { status?: number; codigo?: string } | null;
  if (e?.codigo === "pdi_colaborador_inativo")
    return "Esta pessoa não tem vínculo ativo e não pode receber PDI.";
  if (e?.codigo === "pdi_estado_nao_permite")
    return "O PDI mudou de situação. Atualize a lista e tente de novo.";
  if (e?.status === 404)
    return "Este PDI não está mais disponível. Atualize a lista.";
  if (e?.status === 403) return "Você não tem permissão para esta ação.";
  const verbo =
    acao === "arquivar"
      ? "arquivar"
      : acao === "excluir"
        ? "excluir"
        : "duplicar";
  return `Não foi possível ${verbo} o PDI. Tente de novo.`;
}

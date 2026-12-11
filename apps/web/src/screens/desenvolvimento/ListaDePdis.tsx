/**
 * T218 — Colaboradores › Desenvolvimento: a lista de PDIs da empresa (ou do
 * time, para o gestor) com os indicadores do módulo, a busca (pessoa, PDI
 * ou gestor), o painel de filtros com contagens (status, alertas, gestor,
 * categoria, departamento, cargo, foco, origem, fim previsto e arquivados),
 * a ordenação, a seleção por linha, "Exportar" (Excel da lista) e as ações
 * de cada linha conforme `acoes` (o servidor decide o que o ator pode fazer
 * agora).
 */
import { useCallback, useEffect, useState } from "react";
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
  IconeBaixarArquivo,
  IconeBuscar,
  IconeCancelar,
  IconeComentario,
  IconeCopiar,
  IconeDesativar,
  IconeDocumento,
  IconeEditar,
  IconeEnviar,
  IconeFiltrar,
  IconeInformacao,
  IconeMais,
  IconeMaisAcoes,
  IconeMediaGeral,
  IconeModelo,
  IconePlanilha,
  IconeRemover,
  IconeRepetir,
  IconeVer,
} from "../../ui/icones";
import { diaCivilDeHoje } from "../../format/data";
import { plural } from "../../format/plural";
import type {
  AlertaDaListaPdi,
  EstadoDaListaPdi,
  EstadoPdi,
  FaixaDoFimPdi,
  FocoPdi,
  ItemDaListaDePdis,
  ListaDePdisApi,
  ListarPdisQuery,
  OpcaoDaFaceta,
  OrdenacaoDaListaPdi,
  OrigemDaListaPdi,
} from "../../api/listaDePdisClient";
import { registrarExportacao } from "../../api/exportacoesClient";
import { baixarArquivo } from "../dashboard/exportacao";
import { TIPO_MIME_XLSX } from "../pessoas/importacao/planilhaXlsx";
import { PaginacaoSimples } from "../pessoas/PaginacaoSimples";
import { useAvisar } from "../pesquisas/avisos";
import { ItemDoMenu, RodapeDoMenu } from "./pdi/componentesDoPdi";
import { AbasDoDesenvolvimento } from "./AbasDoDesenvolvimento";
import { JanelaDeCancelar, JanelaDePausar } from "./pdi/JanelasDoPdi";
import { iniciais } from "./pdi/regrasDoPdi";
import { NOME_DO_EXCEL_DA_LISTA, planilhaDosPdis } from "./exportarListaDePdis";
import {
  acoesDaSelecao,
  podeReceberLembrete,
  textoDoLembrete,
  ROTULO_DO_ESTADO,
  ROTULO_DO_FOCO,
  TOM_DO_ESTADO,
  textoDoLote,
  type AcaoDoLote,
} from "./regrasDeDesenvolvimento";
import { enviarLembreteDoPdi } from "../../api/pdiClient";
import { pdfDosPdis } from "../../api/pdfDesenvolvimentoClient";
import { desarquivarPdi, retomarPdiDaLista } from "../../api/listaDePdisClient";
import type {
  OpcaoSimples,
  ServicoDeDesenvolvimento,
} from "./servicoDeDesenvolvimento";
import type { RotaDeDesenvolvimento } from "./rotasDeDesenvolvimento";

export const DESENVOLVIMENTO_TITULO_ID = "desenvolvimento-titulo";

export const TAMANHO_DA_PAGINA_DE_PDIS = 20;
const PAUSA_DA_BUSCA = 300;

/** Os estados que o filtro de status mostra (o arquivado é à parte). */
const ESTADOS: readonly EstadoPdi[] = [
  "em_andamento",
  "pausado",
  "concluido",
  "cancelado",
  "rascunho",
];

const ALERTAS: readonly { valor: AlertaDaListaPdi; rotulo: string }[] = [
  { valor: "ponto_vencido", rotulo: "Ponto vencido" },
  { valor: "sem_acompanhamento", rotulo: "Sem acompanhamento" },
  { valor: "prazo_vencido", rotulo: "Período encerrado" },
  { valor: "sem_pontos", rotulo: "Sem pontos" },
];

const ORIGENS: readonly { valor: OrigemDaListaPdi; rotulo: string }[] = [
  { valor: "modelo", rotulo: "Modelo" },
  { valor: "do_zero", rotulo: "Do zero" },
];

const FAIXAS_DO_FIM: readonly { valor: FaixaDoFimPdi; rotulo: string }[] = [
  { valor: "passou", rotulo: "Já passou" },
  { valor: "ate_30", rotulo: "Em até 30 dias" },
  { valor: "de_31_a_90", rotulo: "Em 31 a 90 dias" },
  { valor: "mais_de_90", rotulo: "Daqui a mais de 90 dias" },
];

const ORDENACOES: readonly { valor: OrdenacaoDaListaPdi; rotulo: string }[] = [
  { valor: "recentes", rotulo: "Mais recentes" },
  { valor: "nome", rotulo: "Nome do colaborador" },
  { valor: "progresso", rotulo: "Maior progresso" },
  { valor: "prazo", rotulo: "Fim do período" },
];

export interface FiltrosDaLista {
  /** Os estados marcados (todos marcados = sem filtro de status). */
  readonly estados: readonly EstadoPdi[];
  /** "Arquivados: mostrar na lista". */
  readonly arquivados: boolean;
  readonly alertas: readonly AlertaDaListaPdi[];
  readonly gestores: readonly string[];
  readonly departamentos: readonly string[];
  readonly unidades: readonly string[];
  readonly cargos: readonly string[];
  readonly focos: readonly FocoPdi[];
  readonly origens: readonly OrigemDaListaPdi[];
  readonly fimPrevisto: readonly FaixaDoFimPdi[];
  readonly categoria: string;
}

export const SEM_FILTROS: FiltrosDaLista = {
  estados: ESTADOS,
  arquivados: false,
  alertas: [],
  gestores: [],
  departamentos: [],
  unidades: [],
  cargos: [],
  focos: [],
  origens: [],
  fimPrevisto: [],
  categoria: "",
};

/** Quantos grupos de filtro estão aplicados (o número do botão). */
export function quantosFiltros(f: FiltrosDaLista): number {
  return (
    (f.estados.length < ESTADOS.length ? 1 : 0) +
    (f.arquivados ? 1 : 0) +
    f.alertas.length +
    f.gestores.length +
    f.departamentos.length +
    f.unidades.length +
    f.cargos.length +
    f.focos.length +
    f.origens.length +
    f.fimPrevisto.length +
    (f.categoria ? 1 : 0)
  );
}

/** Os filtros na forma da query de `GET /pdis` (sem os vazios). */
export function queryDosFiltros(
  f: FiltrosDaLista,
): Omit<ListarPdisQuery, "busca" | "ordenar" | "pagina" | "tamanhoPagina"> {
  const todos = f.estados.length === ESTADOS.length;
  const estado: EstadoDaListaPdi[] | null =
    todos && !f.arquivados
      ? null
      : [...f.estados, ...(f.arquivados ? (["arquivado"] as const) : [])];
  return {
    ...(estado ? { estado } : {}),
    alerta: f.alertas,
    ...(f.gestores.length ? { gestorId: f.gestores } : {}),
    ...(f.departamentos.length ? { departamentoId: f.departamentos } : {}),
    ...(f.unidades.length ? { unidadeId: f.unidades } : {}),
    ...(f.cargos.length ? { cargoId: f.cargos } : {}),
    ...(f.focos.length ? { foco: f.focos } : {}),
    ...(f.origens.length ? { origem: f.origens } : {}),
    ...(f.fimPrevisto.length ? { fimPrevisto: f.fimPrevisto } : {}),
    ...(f.categoria ? { categoria: f.categoria } : {}),
  };
}

function alternar<T>(lista: readonly T[], valor: T): T[] {
  return lista.includes(valor)
    ? lista.filter((v) => v !== valor)
    : [...lista, valor];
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
  const [busca, setBusca] = useState("");
  const [buscaAplicada, setBuscaAplicada] = useState("");
  const [filtros, setFiltros] = useState<FiltrosDaLista>(SEM_FILTROS);
  const [ordenar, setOrdenar] = useState<OrdenacaoDaListaPdi>("recentes");
  const [pagina, setPagina] = useState(1);
  // A seleção guarda a linha inteira: a barra decide o lote pelas `acoes`.
  const [selecionados, setSelecionados] = useState<
    ReadonlyMap<string, ItemDaListaDePdis>
  >(() => new Map());
  const [loteAberto, setLoteAberto] = useState<"pausar" | "arquivar" | null>(
    null,
  );
  const [aplicandoLote, setAplicandoLote] = useState(false);
  const [exportando, setExportando] = useState(false);
  const [arquivar, setArquivar] = useState<ItemDaListaDePdis | null>(null);
  const [excluir, setExcluir] = useState<ItemDaListaDePdis | null>(null);
  const [cancelar, setCancelar] = useState<ItemDaListaDePdis | null>(null);
  const [cancelando, setCancelando] = useState(false);
  const [duplicar, setDuplicar] = useState<ItemDaListaDePdis | null>(null);
  const [pausarDaLinha, setPausarDaLinha] = useState<ItemDaListaDePdis | null>(
    null,
  );

  const recarregar = useCallback(() => setVersao((v) => v + 1), []);
  const limparSelecao = useCallback(() => setSelecionados(new Map()), []);

  // Esc limpa a seleção (fora de janela ou menu aberto).
  useEffect(() => {
    if (selecionados.size === 0) return;
    const tecla = (e: KeyboardEvent) => {
      if (
        e.key === "Escape" &&
        !document.querySelector(
          '[role="dialog"], [role="alertdialog"], [role="menu"]',
        )
      ) {
        setSelecionados(new Map());
      }
    };
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, [selecionados.size]);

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
        ...queryDosFiltros(filtros),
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
  }, [servico, versao, buscaAplicada, filtros, ordenar, pagina]);

  const nenhumFiltro = buscaAplicada === "" && quantosFiltros(filtros) === 0;
  const semNenhum =
    dados !== null &&
    nenhumFiltro &&
    dados.contagens.todos + dados.contagens.arquivado === 0;
  const podeCriar = dados?.podeCriar ?? false;

  const limparFiltros = () => {
    setBusca("");
    setBuscaAplicada("");
    setFiltros(SEM_FILTROS);
    setPagina(1);
  };

  const totalPaginas = dados
    ? Math.max(1, Math.ceil(dados.total / TAMANHO_DA_PAGINA_DE_PDIS))
    : 1;

  const itensDaPagina = dados?.itens ?? [];
  const idsDaPagina = itensDaPagina.map((i) => i.id);
  const lote = acoesDaSelecao([...selecionados.values()]);

  /** Aplica a ação a cada PDI do lote, um por vez, e conta o resultado. */
  const [lembrando, setLembrando] = useState(false);
  /** T221 — R-10: lembrete por e-mail de um PDI ou da seleção. */
  async function lembrar(
    itens: readonly ItemDaListaDePdis[],
    daSelecao: boolean,
  ) {
    const enviar = servico.enviarLembrete ?? enviarLembreteDoPdi;
    setLembrando(true);
    const total = {
      pdis: 0,
      falhas: 0,
      enfileirados: 0,
      semEmail: 0,
      bloqueados: 0,
    };
    for (const item of itens) {
      try {
        const r = await enviar(item.id);
        total.pdis += 1;
        total.enfileirados += r.enfileirados;
        total.semEmail += r.semEmail;
        total.bloqueados += r.bloqueados;
      } catch {
        total.falhas += 1;
      }
    }
    setLembrando(false);
    if (daSelecao && total.pdis > 0) limparSelecao();
    avisar(
      textoDoLembrete(total),
      total.falhas > 0 || total.pdis === 0 ? { tom: "erro" } : undefined,
    );
  }

  async function aplicarLote(
    acao: AcaoDoLote,
    itens: readonly ItemDaListaDePdis[],
    executar: (id: string) => Promise<unknown>,
  ) {
    setAplicandoLote(true);
    let feitos = 0;
    for (const item of itens) {
      try {
        await executar(item.id);
        feitos += 1;
      } catch {
        // Conta a falha e segue com os demais.
      }
    }
    const falhas = itens.length - feitos;
    setAplicandoLote(false);
    setLoteAberto(null);
    if (feitos > 0) limparSelecao();
    avisar(
      textoDoLote(acao, feitos, falhas),
      falhas > 0 ? { tom: "erro" } : undefined,
    );
    recarregar();
  }
  const todosDaPagina =
    idsDaPagina.length > 0 && idsDaPagina.every((id) => selecionados.has(id));
  const algunsDaPagina =
    !todosDaPagina && idsDaPagina.some((id) => selecionados.has(id));

  /** T222 — PDF de um PDI ou da seleção (o servidor confere o alcance). */
  async function exportarPdf(ids: readonly string[]) {
    if (ids.length === 0) return;
    setExportando(true);
    try {
      const arquivo = await (servico.pdfDosPdis ?? pdfDosPdis)(ids);
      baixarArquivo(arquivo.blob, arquivo.nome, "application/pdf");
      avisar(`PDF gerado com ${plural(ids.length, "PDI", "PDIs")}.`);
    } catch {
      avisar("Não foi possível gerar o PDF. Tente de novo.");
    } finally {
      setExportando(false);
    }
  }

  async function exportarExcel() {
    setExportando(true);
    try {
      const exp = await servico.exportarPdis({
        busca: buscaAplicada,
        ...queryDosFiltros(filtros),
        ordenar,
      });
      // T242 (R-227): registrada na trilha antes de a planilha sair.
      await registrarExportacao("lista_de_pdis");
      baixarArquivo(
        planilhaDosPdis(exp),
        NOME_DO_EXCEL_DA_LISTA(diaCivilDeHoje()),
        TIPO_MIME_XLSX,
      );
      avisar(`Planilha gerada com ${plural(exp.pdis.length, "PDI", "PDIs")}.`);
    } catch {
      avisar("Não foi possível gerar a planilha. Tente de novo.");
    } finally {
      setExportando(false);
    }
  }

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
            Planos de desenvolvimento individual (PDI) e conversas 1:1 das
            pessoas da empresa.
          </p>
        </div>
        <div className="desenvolvimento__acoes-topo">
          <Button
            onClick={() => onNavegar({ tela: "modelos", origem: "sistema" })}
          >
            <IconeModelo tamanho={16} />
            Modelos
          </Button>
          {dados && !semNenhum ? (
            <MenuExportar
              selecionados={selecionados.size}
              ocupado={exportando}
              onExcel={() => void exportarExcel()}
              onPdf={() => void exportarPdf([...selecionados.keys()])}
            />
          ) : null}
          {podeCriar ? <BotaoNovoPdi onNavegar={onNavegar} /> : null}
        </div>
      </header>

      <AbasDoDesenvolvimento atual="pdi" onNavegar={onNavegar} />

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
          <IndicadoresDosPdis indicadores={dados.indicadores} />

          <div className="desenvolvimento__barra">
            <label className="desenvolvimento__busca">
              <IconeBuscar tamanho={16} />
              <input
                type="search"
                aria-label="Buscar por colaborador, PDI ou gestor"
                placeholder="Buscar pessoa, PDI ou gestor"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
              />
            </label>
            <PainelDeFiltros
              dados={dados}
              filtros={filtros}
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
              <Button onClick={() => onNavegar({ tela: "indicadores" })}>
                <IconeMediaGeral tamanho={16} />
                Indicadores
              </Button>
            </div>
          </div>

          <div
            className="desenvolvimento__tabela-caixa"
            aria-busy={carregando}
            {...(carregando ? { "data-carregando": "" } : {})}
          >
            <table className="desenvolvimento__tabela" aria-label="PDIs">
              <colgroup>
                <col className="desenvolvimento__col-selecao" />
                <col className="desenvolvimento__col-pessoa" />
                <col className="desenvolvimento__col-pdi" />
                <col className="desenvolvimento__col-progresso" />
                <col className="desenvolvimento__col-gestor" />
                <col className="desenvolvimento__col-status" />
                <col className="desenvolvimento__col-acoes" />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col" className="desenvolvimento__celula-selecao">
                    <input
                      type="checkbox"
                      aria-label="Selecionar os PDIs desta página"
                      checked={todosDaPagina}
                      ref={(el) => {
                        if (el) el.indeterminate = algunsDaPagina;
                      }}
                      disabled={idsDaPagina.length === 0}
                      onChange={() =>
                        setSelecionados((atual) => {
                          const novo = new Map(atual);
                          for (const item of itensDaPagina) {
                            if (todosDaPagina) novo.delete(item.id);
                            else novo.set(item.id, item);
                          }
                          return novo;
                        })
                      }
                    />
                  </th>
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
                    <td colSpan={7} className="desenvolvimento__vazio">
                      {nenhumFiltro ? (
                        // Sem filtro: nada a limpar (só arquivados, por ex.).
                        <EmptyState
                          headingLevel={2}
                          icon={<IconeModelo tamanho={20} />}
                          title="Nenhum PDI na lista"
                          description="Os PDIs arquivados aparecem pelo filtro Arquivados."
                        />
                      ) : (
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
                      )}
                    </td>
                  </tr>
                ) : (
                  dados.itens.map((item) => (
                    <LinhaDoPdi
                      key={item.id}
                      item={item}
                      podeCriar={podeCriar}
                      selecionado={selecionados.has(item.id)}
                      onSelecionar={() =>
                        setSelecionados((atual) => {
                          const novo = new Map(atual);
                          if (novo.has(item.id)) novo.delete(item.id);
                          else novo.set(item.id, item);
                          return novo;
                        })
                      }
                      onAbrir={() => onNavegar(rotaDaLinha(item))}
                      onDuplicar={() => setDuplicar(item)}
                      onLembrar={
                        podeReceberLembrete(item) && !lembrando
                          ? () => void lembrar([item], false)
                          : undefined
                      }
                      onArquivar={() => setArquivar(item)}
                      onExcluir={() => setExcluir(item)}
                      onCancelar={() => setCancelar(item)}
                      onPdf={() => void exportarPdf([item.id])}
                      onPausar={() => setPausarDaLinha(item)}
                      onRetomar={() =>
                        void aplicarLote("retomar", [item], (id) =>
                          (servico.retomarPdi ?? retomarPdiDaLista)(id),
                        )
                      }
                      onAcompanhar={() =>
                        onNavegar({
                          tela: "pdi",
                          id: item.id,
                          abrir: "acompanhamento",
                        })
                      }
                      onDesarquivar={() =>
                        void aplicarLote("desarquivar", [item], (id) =>
                          (servico.desarquivarPdi ?? desarquivarPdi)(id),
                        )
                      }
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

      {selecionados.size > 0 ? (
        <BarraDaSelecao
          quantos={selecionados.size}
          pausaveis={lote.pausaveis.length}
          arquivaveis={lote.arquivaveis.length}
          lembraveis={lembrando ? 0 : lote.lembraveis.length}
          onLembrar={() => void lembrar(lote.lembraveis, true)}
          onPausar={() => setLoteAberto("pausar")}
          onArquivar={() => setLoteAberto("arquivar")}
          onPdf={() => void exportarPdf([...selecionados.keys()])}
          onLimpar={limparSelecao}
        />
      ) : null}
      <JanelaDePausar
        aberto={loteAberto === "pausar" || pausarDaLinha !== null}
        hoje={diaCivilDeHoje()}
        ocupado={aplicandoLote}
        titulo={
          pausarDaLinha
            ? "Pausar PDI"
            : `Pausar ${plural(lote.pausaveis.length, "PDI", "PDIs")}`
        }
        nota={
          pausarDaLinha
            ? null
            : notaDosDeFora(
                selecionados.size - lote.pausaveis.length,
                "não está em andamento",
                "não estão em andamento",
              )
        }
        onFechar={() => {
          setLoteAberto(null);
          setPausarDaLinha(null);
        }}
        onConfirmar={(motivo, retomada) => {
          const itens = pausarDaLinha ? [pausarDaLinha] : lote.pausaveis;
          setPausarDaLinha(null);
          void aplicarLote("pausar", itens, (id) =>
            servico.pausarPdi(id, { motivo, retomadaPrevista: retomada }),
          );
        }}
      />
      <JanelaDeArquivarEmMassa
        aberto={loteAberto === "arquivar"}
        itens={lote.arquivaveis}
        deFora={selecionados.size - lote.arquivaveis.length}
        ocupado={aplicandoLote}
        onFechar={() => setLoteAberto(null)}
        onConfirmar={() =>
          void aplicarLote("arquivar", lote.arquivaveis, (id) =>
            servico.arquivarPdi(id),
          )
        }
      />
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
      <JanelaDeCancelar
        aberto={cancelar !== null}
        tituloDoPdi={cancelar?.titulo ?? null}
        rascunho={cancelar?.estado === "rascunho"}
        emAberto={
          cancelar
            ? cancelar.entregaveis.pendentes + cancelar.entregaveis.paraConferir
            : 0
        }
        ocupado={cancelando}
        onFechar={() => setCancelar(null)}
        onConfirmar={(entrada) => {
          if (!cancelar) return;
          const item = cancelar;
          setCancelando(true);
          Promise.resolve(servico.cancelarPdi(item.id, entrada))
            .then(() => {
              setCancelar(null);
              avisar(`PDI de ${item.colaborador.nome} cancelado.`);
              recarregar();
            })
            .catch(() =>
              avisar("Não foi possível cancelar o PDI. Tente de novo."),
            )
            .finally(() => setCancelando(false));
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

/** "1 PDI selecionado não está em andamento e fica como está." */
function notaDosDeFora(
  quantos: number,
  motivoUm: string,
  motivoVarios: string,
): string | null {
  if (quantos <= 0) return null;
  return quantos === 1
    ? `1 PDI selecionado ${motivoUm} e fica como está.`
    : `${quantos} PDIs selecionados ${motivoVarios} e ficam como estão.`;
}

/**
 * A barra flutuante da seleção: contagem, ações em massa e Esc para limpar.
 * T221 — o lembrete por e-mail vai aos PDIs em andamento da seleção. T222 —
 * o PDF dos selecionados (gerado no servidor, sem a nota privada).
 */
function BarraDaSelecao({
  quantos,
  pausaveis,
  arquivaveis,
  lembraveis,
  onLembrar,
  onPausar,
  onArquivar,
  onPdf,
  onLimpar,
}: {
  readonly quantos: number;
  readonly pausaveis: number;
  readonly arquivaveis: number;
  readonly lembraveis: number;
  readonly onLembrar: () => void;
  readonly onPausar: () => void;
  readonly onArquivar: () => void;
  readonly onPdf: () => void;
  readonly onLimpar: () => void;
}) {
  return (
    <div
      role="toolbar"
      aria-label="Ações para os PDIs selecionados"
      className="desenvolvimento__barra-selecao"
    >
      <span className="desenvolvimento__selecionados" aria-live="polite">
        {plural(quantos, "PDI selecionado", "PDIs selecionados")}
      </span>
      <span className="desenvolvimento__barra-divisor" aria-hidden="true" />
      <Button
        type="button"
        disabled={lembraveis === 0}
        title={
          lembraveis === 0
            ? "Só PDIs em andamento recebem lembrete."
            : undefined
        }
        onClick={onLembrar}
      >
        <IconeEnviar tamanho={16} />
        Enviar lembrete
      </Button>
      <Button
        type="button"
        disabled={pausaveis === 0}
        title={
          pausaveis === 0
            ? "Só PDIs em andamento podem ser pausados."
            : undefined
        }
        onClick={onPausar}
      >
        <IconeDesativar tamanho={16} />
        Pausar
      </Button>
      <Button type="button" onClick={onPdf}>
        <IconeDocumento tamanho={16} />
        Exportar PDF
      </Button>
      <Button
        type="button"
        disabled={arquivaveis === 0}
        title={
          arquivaveis === 0
            ? "Só PDIs concluídos ou cancelados podem ser arquivados."
            : undefined
        }
        onClick={onArquivar}
      >
        <IconeArquivar tamanho={16} />
        Arquivar
      </Button>
      <span className="desenvolvimento__barra-divisor" aria-hidden="true" />
      <Button
        type="button"
        variant="subtle"
        aria-label="Limpar seleção"
        aria-keyshortcuts="Escape"
        title="Limpar seleção (Esc)"
        onClick={onLimpar}
      >
        <kbd className="desenvolvimento__tecla">Esc</kbd>
      </Button>
    </div>
  );
}

/** Arquivar em massa: só os concluídos ou cancelados da seleção. */
function JanelaDeArquivarEmMassa({
  aberto,
  itens,
  deFora,
  ocupado,
  onFechar,
  onConfirmar,
}: {
  readonly aberto: boolean;
  readonly itens: readonly ItemDaListaDePdis[];
  readonly deFora: number;
  readonly ocupado: boolean;
  readonly onFechar: () => void;
  readonly onConfirmar: () => void;
}) {
  const quantos = plural(itens.length, "PDI", "PDIs");
  const nota = notaDosDeFora(
    deFora,
    "não está concluído nem cancelado",
    "não estão concluídos nem cancelados",
  );
  return (
    <Dialog
      aberto={aberto}
      titulo={`Arquivar ${quantos}?`}
      icone={<IconeArquivar tamanho={20} />}
      descricao="Saem da lista e continuam guardados no histórico da ficha; nada é apagado."
      bloqueado={ocupado}
      onFechar={onFechar}
      rodape={
        <FormActions>
          <Button data-acao-segura onClick={onFechar} disabled={ocupado}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            onClick={onConfirmar}
            disabled={ocupado}
            aria-busy={ocupado}
          >
            {ocupado ? "Arquivando…" : `Arquivar ${quantos}`}
          </Button>
        </FormActions>
      }
    >
      <ul className="desenvolvimento__lista-lote">
        {itens.map((i) => (
          <li key={i.id}>
            <span className="desenvolvimento__forte">{i.colaborador.nome}</span>
            <span className="desenvolvimento__suave">
              {i.titulo?.trim() || "PDI sem título"} ·{" "}
              {ROTULO_DO_ESTADO[i.estado]}
            </span>
          </li>
        ))}
      </ul>
      {nota ? <p className="desenvolvimento__suave">{nota}</p> : null}
    </Dialog>
  );
}

/**
 * P2-04 — "Exportar ▾": o Excel da lista (com os filtros aplicados) e,
 * desde a T222, o PDF dos selecionados.
 */
function MenuExportar({
  selecionados,
  ocupado,
  onExcel,
  onPdf,
}: {
  readonly selecionados: number;
  readonly ocupado: boolean;
  readonly onExcel: () => void;
  readonly onPdf: () => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button disabled={ocupado} aria-busy={ocupado}>
          <IconeBaixarArquivo tamanho={16} />
          {ocupado ? "Gerando…" : "Exportar"}
          <IconeAbrir tamanho={12} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="desenvolvimento__menu">
        <ItemDoMenu
          icone={<IconePlanilha tamanho={16} />}
          onSelect={onExcel}
          titulo="Excel da lista"
          descricao="Abas PDIs, Pontos e Entregáveis, com os filtros aplicados"
        />
        {/* Revisão T222 (item 4): sem seleção, desabilitado com o motivo. */}
        <ItemDoMenu
          icone={<IconeDocumento tamanho={16} />}
          disabled={selecionados === 0}
          onSelect={onPdf}
          titulo="PDF dos PDIs selecionados"
          descricao={
            selecionados > 0
              ? `${plural(selecionados, "PDI", "PDIs")}, um por página, sem a nota privada`
              : "Selecione PDIs na lista para gerar o PDF"
          }
        />
        <DropdownMenuSeparator />
        <RodapeDoMenu>
          <IconeInformacao tamanho={12} />A nota privada não entra; o
          colaborador vê o PDI no Portal.
        </RodapeDoMenu>
      </DropdownMenuContent>
    </DropdownMenu>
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
        <ItemDoMenu
          icone={<IconeModelo tamanho={16} />}
          fluxo
          onSelect={() => onNavegar({ tela: "modelos", origem: "sistema" })}
          titulo="Usar um modelo"
          descricao="Da biblioteca ou criado pela empresa"
        />
        <ItemDoMenu
          icone={<IconeEditar tamanho={16} />}
          fluxo
          onSelect={() => onNavegar({ tela: "novoPdi", comecar: "zero" })}
          titulo="Do zero"
          descricao="Você monta as categorias, os pontos e os entregáveis"
        />
        <DropdownMenuSeparator />
        <RodapeDoMenu>
          <IconeInformacao tamanho={12} />O colaborador vê o PDI no Portal.
        </RodapeDoMenu>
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
        Crie o primeiro PDI da empresa
      </h2>
      <p className="desenvolvimento__comecar-texto">
        Escolha como criar o primeiro. Cada PDI reúne pontos a desenvolver,
        entregas com prazo e conversas com o gestor.
      </p>
      <div className="desenvolvimento__caminhos">
        <div className="desenvolvimento__caminho">
          <IconeModelo tamanho={20} />
          <h3>Usar um modelo</h3>
          <p className="desenvolvimento__suave">
            Pontos e entregas prontos, copiados para o PDI e editáveis. Por
            exemplo: primeiros 90 dias no cargo, rumo à liderança ou crescer no
            cargo atual.
          </p>
          <Button
            onClick={() => onNavegar({ tela: "modelos", origem: "sistema" })}
          >
            Ver modelos
          </Button>
        </div>
        <div className="desenvolvimento__caminho">
          <IconeEditar tamanho={20} />
          <h3>Do zero</h3>
          <p className="desenvolvimento__suave">
            Monte as categorias, os pontos e as entregas do seu jeito, no
            assistente de Novo PDI.
          </p>
          <Button
            onClick={() => onNavegar({ tela: "novoPdi", comecar: "zero" })}
          >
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
      {a.semPontos && item.estado === "em_andamento" ? (
        <StatusBadge variant="neutral">Sem pontos</StatusBadge>
      ) : null}
    </>
  );
}

function LinhaDoPdi({
  item,
  podeCriar,
  selecionado,
  onSelecionar,
  onAbrir,
  onDuplicar,
  onLembrar,
  onArquivar,
  onExcluir,
  onCancelar,
  onPdf,
  onPausar,
  onRetomar,
  onAcompanhar,
  onDesarquivar,
}: {
  readonly item: ItemDaListaDePdis;
  readonly podeCriar: boolean;
  readonly selecionado: boolean;
  readonly onSelecionar: () => void;
  readonly onAbrir: () => void;
  readonly onDuplicar: () => void;
  /** T221 — só PDI em andamento; ausente, o item não aparece. */
  readonly onLembrar?: (() => void) | undefined;
  readonly onArquivar: () => void;
  readonly onExcluir: () => void;
  readonly onCancelar: () => void;
  readonly onPdf: () => void;
  readonly onPausar: () => void;
  readonly onRetomar: () => void;
  /** Rodada final T222: abre o registro do acompanhamento no PDI. */
  readonly onAcompanhar: () => void;
  readonly onDesarquivar: () => void;
}) {
  const estado: EstadoDaListaPdi = item.arquivado ? "arquivado" : item.estado;
  const titulo = item.titulo?.trim() || "PDI sem título";
  const rascunho = item.estado === "rascunho";
  // P1-01: uma API antiga pode não mandar `acoes`.
  const acoes = item.acoes ?? [];
  const podeArquivar = acoes.includes("arquivar");
  const podeExcluir = acoes.includes("excluir");
  // P2-07: no rascunho, "Cancelar PDI" fica no lugar de Duplicar. Revisão
  // T222 (item 6): em andamento e pausado também cancelam pela linha.
  const podeCancelar = acoes.includes("cancelar");
  const podePausar = acoes.includes("pausar");
  const podeRetomar = acoes.includes("retomar");
  const podeAcompanhar =
    item.estado === "em_andamento" && acoes.includes("conversar");
  const podeDesarquivar = acoes.includes("desarquivar");
  const podeDuplicar = podeCriar && !rascunho;
  return (
    <tr
      {...(selecionado ? { "aria-selected": true } : {})}
      onClick={(e) => {
        const alvo = e.target as HTMLElement;
        if (!e.currentTarget.contains(alvo) || alvo.closest("[data-sem-linha]"))
          return;
        onAbrir();
      }}
    >
      <td data-sem-linha="" className="desenvolvimento__celula-selecao">
        <input
          type="checkbox"
          aria-label={`Selecionar o PDI de ${item.colaborador.nome}`}
          checked={selecionado}
          onChange={onSelecionar}
        />
      </td>
      <td>
        <span className="desenvolvimento__pessoa">
          <span className="desenvolvimento__avatar" aria-hidden="true">
            {iniciais(item.colaborador.nome)}
          </span>
          <span className="desenvolvimento__pessoa-texto">
            <span
              className="desenvolvimento__forte desenvolvimento__uma-linha"
              title={item.colaborador.nome}
            >
              {item.colaborador.nome}
            </span>
            <span className="desenvolvimento__suave desenvolvimento__uma-linha">
              {item.cargo?.nome ?? "Sem cargo"}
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
          <span
            className="desenvolvimento__forte desenvolvimento__uma-linha"
            title={titulo}
          >
            {titulo}
          </span>
        </button>
      </td>
      <td>
        {rascunho ? (
          <span className="desenvolvimento__suave">—</span>
        ) : (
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
        )}
      </td>
      <td>
        {item.gestorResponsavel ? (
          <span className="desenvolvimento__gestor">
            <span
              className="desenvolvimento__avatar desenvolvimento__avatar--pequeno"
              aria-hidden="true"
            >
              {iniciais(item.gestorResponsavel.nome)}
            </span>
            <span
              className="desenvolvimento__uma-linha"
              title={item.gestorResponsavel.nome}
            >
              {item.gestorResponsavel.nome}
            </span>
          </span>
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
                  rascunho ? (
                    <IconeEditar tamanho={16} />
                  ) : (
                    <IconeVer tamanho={16} />
                  )
                }
                onSelect={onAbrir}
              >
                {rascunho ? "Continuar rascunho" : "Abrir PDI"}
              </DropdownMenuItem>
              {podeAcompanhar ? (
                <DropdownMenuItem
                  icone={<IconeComentario tamanho={16} />}
                  onSelect={onAcompanhar}
                >
                  Registrar acompanhamento
                </DropdownMenuItem>
              ) : null}
              {onLembrar ? (
                <DropdownMenuItem
                  icone={<IconeEnviar tamanho={16} />}
                  onSelect={onLembrar}
                >
                  Enviar lembrete
                </DropdownMenuItem>
              ) : null}
              {rascunho ? null : (
                <ItemDoMenu
                  icone={<IconeDocumento tamanho={16} />}
                  onSelect={onPdf}
                  titulo="Exportar PDF"
                  descricao="Sem a nota privada"
                />
              )}
              {podeDuplicar && !item.arquivado ? (
                <DropdownMenuItem
                  icone={<IconeCopiar tamanho={16} />}
                  onSelect={onDuplicar}
                >
                  Duplicar para outra pessoa
                </DropdownMenuItem>
              ) : null}
              {podePausar ||
              podeRetomar ||
              podeCancelar ||
              podeArquivar ||
              podeDesarquivar ||
              podeExcluir ? (
                <DropdownMenuSeparator />
              ) : null}
              {podePausar ? (
                <DropdownMenuItem
                  icone={<IconeDesativar tamanho={16} />}
                  onSelect={onPausar}
                >
                  Pausar PDI
                </DropdownMenuItem>
              ) : null}
              {podeRetomar ? (
                <DropdownMenuItem
                  icone={<IconeRepetir tamanho={16} />}
                  onSelect={onRetomar}
                >
                  Retomar PDI
                </DropdownMenuItem>
              ) : null}
              {podeCancelar ? (
                <DropdownMenuItem
                  className="desenvolvimento__menu-perigo"
                  icone={<IconeCancelar tamanho={16} />}
                  onSelect={onCancelar}
                >
                  Cancelar PDI
                </DropdownMenuItem>
              ) : null}
              {podeArquivar ? (
                <DropdownMenuItem
                  icone={<IconeArquivar tamanho={16} />}
                  onSelect={onArquivar}
                >
                  Arquivar
                </DropdownMenuItem>
              ) : null}
              {podeDesarquivar ? (
                <DropdownMenuItem
                  icone={<IconeArquivar tamanho={16} />}
                  onSelect={onDesarquivar}
                >
                  Desarquivar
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

/** Uma opção com contagem (caixa de marcar). */
function Marcacao({
  rotulo,
  total,
  marcado,
  cor,
  onMudar,
}: {
  readonly rotulo: string;
  readonly total: number;
  readonly marcado: boolean;
  readonly cor?: EstadoDaListaPdi;
  readonly onMudar: () => void;
}) {
  return (
    <label className="desenvolvimento__marcacao">
      <input type="checkbox" checked={marcado} onChange={onMudar} />
      {cor ? (
        <span
          className="desenvolvimento__bolinha"
          data-estado={cor}
          aria-hidden="true"
        />
      ) : null}
      <span className="desenvolvimento__marcacao-rotulo">{rotulo}</span>
      <span
        className="desenvolvimento__marcacao-total"
        aria-label={plural(total, "PDI", "PDIs")}
      >
        {total}
      </span>
    </label>
  );
}

/** Uma pílula de escolha com contagem (liga e desliga). */
function Pilula({
  rotulo,
  total,
  marcada,
  onMudar,
}: {
  readonly rotulo: string;
  readonly total: number;
  readonly marcada: boolean;
  readonly onMudar: () => void;
}) {
  return (
    <button
      type="button"
      className="desenvolvimento__pilula"
      aria-pressed={marcada}
      onClick={onMudar}
    >
      {rotulo}
      <span className="desenvolvimento__pilula-contagem">{total}</span>
    </button>
  );
}

function GrupoDeMarcacoes({
  titulo,
  opcoes,
  marcadas,
  onMudar,
}: {
  readonly titulo: string;
  readonly opcoes: readonly OpcaoDaFaceta[];
  readonly marcadas: readonly string[];
  readonly onMudar: (ids: string[]) => void;
}) {
  // A opção marcada que sumiu das contagens continua visível (zero).
  const todas = [
    ...opcoes,
    ...marcadas
      .filter((id) => !opcoes.some((o) => o.id === id))
      .map((id) => ({ id, nome: id, total: 0 })),
  ];
  if (todas.length === 0) return null;
  return (
    <fieldset className="desenvolvimento__grupo-filtro">
      <legend>{titulo}</legend>
      {todas.map((o) => (
        <Marcacao
          key={o.id}
          rotulo={o.nome}
          total={o.total}
          marcado={marcadas.includes(o.id)}
          onMudar={() => onMudar(alternar(marcadas, o.id))}
        />
      ))}
    </fieldset>
  );
}

/**
 * P2-06 — o painel de filtros: status (caixas com a cor e a contagem),
 * alertas, gestor, categoria, departamento, cargo, foco, origem, fim
 * previsto e arquivados, cada opção com quantos PDIs ela mostra; "Limpar
 * tudo" no topo.
 */
function PainelDeFiltros({
  dados,
  filtros,
  onMudar,
}: {
  readonly dados: ListaDePdisApi;
  readonly filtros: FiltrosDaLista;
  readonly onMudar: (f: FiltrosDaLista) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const f = dados.facetas;
  const n = quantosFiltros(filtros);
  const total = dados.total;
  const focos = (Object.keys(ROTULO_DO_FOCO) as FocoPdi[]).filter(
    (k) => f.focos[k] > 0 || filtros.focos.includes(k),
  );
  const faixas = FAIXAS_DO_FIM.filter(
    (x) => f.fimPrevisto[x.valor] > 0 || filtros.fimPrevisto.includes(x.valor),
  );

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
        // P3-12: "Limpar tudo" sempre no topo (sem filtro, desabilitado).
        acaoDoCabecalho={
          <Button
            variant="subtle"
            disabled={n === 0}
            onClick={() => onMudar(SEM_FILTROS)}
          >
            Limpar tudo
          </Button>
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
            <legend>Status</legend>
            {ESTADOS.map((e) => (
              <Marcacao
                key={e}
                rotulo={ROTULO_DO_ESTADO[e]}
                total={f.estados[e]}
                cor={e}
                marcado={filtros.estados.includes(e)}
                onMudar={() =>
                  onMudar({ ...filtros, estados: alternar(filtros.estados, e) })
                }
              />
            ))}
          </fieldset>
          <fieldset className="desenvolvimento__grupo-filtro">
            <legend>Alertas (só PDIs em andamento)</legend>
            <div className="desenvolvimento__pilulas">
              {ALERTAS.map((a) => (
                <Pilula
                  key={a.valor}
                  rotulo={a.rotulo}
                  total={f.alertas[a.valor]}
                  marcada={filtros.alertas.includes(a.valor)}
                  onMudar={() =>
                    onMudar({
                      ...filtros,
                      alertas: alternar(filtros.alertas, a.valor),
                    })
                  }
                />
              ))}
            </div>
          </fieldset>
          <GrupoDeMarcacoes
            titulo="Gestor"
            opcoes={f.gestores}
            marcadas={filtros.gestores}
            onMudar={(gestores) => onMudar({ ...filtros, gestores })}
          />
          {f.categorias.length > 0 || filtros.categoria ? (
            <fieldset className="desenvolvimento__grupo-filtro">
              <legend>Categoria do plano</legend>
              <div className="desenvolvimento__pilulas">
                {f.categorias.map((c) => (
                  <Pilula
                    key={c.id}
                    rotulo={c.nome}
                    total={c.total}
                    marcada={filtros.categoria === c.id}
                    onMudar={() =>
                      onMudar({
                        ...filtros,
                        categoria: filtros.categoria === c.id ? "" : c.id,
                      })
                    }
                  />
                ))}
              </div>
            </fieldset>
          ) : null}
          <GrupoDeMarcacoes
            titulo="Departamento"
            opcoes={f.departamentos}
            marcadas={filtros.departamentos}
            onMudar={(departamentos) => onMudar({ ...filtros, departamentos })}
          />
          <GrupoDeMarcacoes
            titulo="Unidade"
            opcoes={f.unidades ?? []}
            marcadas={filtros.unidades}
            onMudar={(unidades) => onMudar({ ...filtros, unidades })}
          />
          <GrupoDeMarcacoes
            titulo="Cargo"
            opcoes={f.cargos}
            marcadas={filtros.cargos}
            onMudar={(cargos) => onMudar({ ...filtros, cargos })}
          />
          {focos.length > 0 ? (
            <fieldset className="desenvolvimento__grupo-filtro">
              <legend>Foco</legend>
              {focos.map((k) => (
                <Marcacao
                  key={k}
                  rotulo={ROTULO_DO_FOCO[k]}
                  total={f.focos[k]}
                  marcado={filtros.focos.includes(k)}
                  onMudar={() =>
                    onMudar({ ...filtros, focos: alternar(filtros.focos, k) })
                  }
                />
              ))}
            </fieldset>
          ) : null}
          <fieldset className="desenvolvimento__grupo-filtro">
            <legend>Origem</legend>
            <div className="desenvolvimento__pilulas">
              {ORIGENS.map((o) => (
                <Pilula
                  key={o.valor}
                  rotulo={o.rotulo}
                  total={f.origens[o.valor]}
                  marcada={filtros.origens.includes(o.valor)}
                  onMudar={() =>
                    onMudar({
                      ...filtros,
                      origens: alternar(filtros.origens, o.valor),
                    })
                  }
                />
              ))}
            </div>
          </fieldset>
          {faixas.length > 0 ? (
            <fieldset className="desenvolvimento__grupo-filtro">
              <legend>Fim previsto</legend>
              <div className="desenvolvimento__pilulas">
                {faixas.map((x) => (
                  <Pilula
                    key={x.valor}
                    rotulo={x.rotulo}
                    total={f.fimPrevisto[x.valor]}
                    marcada={filtros.fimPrevisto.includes(x.valor)}
                    onMudar={() =>
                      onMudar({
                        ...filtros,
                        fimPrevisto: alternar(filtros.fimPrevisto, x.valor),
                      })
                    }
                  />
                ))}
              </div>
            </fieldset>
          ) : null}
          <fieldset className="desenvolvimento__grupo-filtro">
            <legend>Arquivados</legend>
            <div className="desenvolvimento__pilulas">
              <button
                type="button"
                className="desenvolvimento__pilula"
                aria-pressed={!filtros.arquivados}
                onClick={() => onMudar({ ...filtros, arquivados: false })}
              >
                Ocultos
              </button>
              <button
                type="button"
                className="desenvolvimento__pilula"
                aria-pressed={filtros.arquivados}
                onClick={() => onMudar({ ...filtros, arquivados: true })}
              >
                Mostrar na lista
                <span className="desenvolvimento__pilula-contagem">
                  {f.estados.arquivado}
                </span>
              </button>
            </div>
          </fieldset>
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
            aria-busy={enviando}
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
            aria-busy={enviando}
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
            aria-busy={enviando}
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

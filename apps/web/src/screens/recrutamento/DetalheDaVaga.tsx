/**
 * T229 — R-12 e R-13: o detalhe da vaga. Cabeçalho com as ações da
 * situação, abas Candidatos e Sobre a vaga, e o funil em duas vistas: o
 * quadro (arrastar com o mouse ou pelo teclado — Espaço pega, setas trocam
 * a coluna, Espaço solta, Esc cancela — com anúncio para leitor de tela) e a
 * lista (seleção com Shift, ações em lote). Soltar em Reprovados pede o
 * motivo; em Aprovados, a escolha da contratação; nas outras etapas, move
 * na hora com "Desfazer".
 *
 * T231 — a aba Indicadores (R-18), a planilha de candidatos (D-28), o QR
 * Code e o cartaz (D-40) e o envio de pesquisa em lote (R-17). R-103: a
 * ordem dos candidatos na URL (recentes, antigos, nome). R-104: "Adicionar
 * a outra vaga" em lote. R-115: a lista em páginas de 50 com "Mostrar mais"
 * e a etapa filtrada na URL ("Só Triagem"). R-126: o subtítulo com o modelo
 * e a meta aberta pela URL (`meta=1`).
 */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { EmptyState, StatusBadge } from "../../components";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  IconButton,
  ListaDeEscolha,
  TabsList,
  TabsTrigger,
} from "../../ui";
import {
  IconeArrastar,
  IconeBuscar,
  IconeCopiar,
  IconeEditar,
  IconeEnviarArquivo,
  IconeMaisAcoes,
  IconeNovaAba,
  IconePesquisas,
  IconePlanilha,
  IconeQrCode,
  IconeRemover,
  IconeRepetir,
  IconeVoltar,
} from "../../ui/icones";
import {
  ErroDoRecrutamento,
  type CandidaturaDoFunil,
  type ClienteDoRecrutamento,
  type DetalheDaVaga as Detalhe,
  type Etapa,
} from "../../api/recrutamentoClient";
import { useAvisar } from "../pesquisas/avisos";
import {
  detalhesDoCartaz,
  AREAS,
  candidatos,
  dataCurta,
  dias,
  diasDesde,
  ETAPAS,
  EXPERIENCIAS,
  faixaSalarial,
  MODELOS,
  NIVEIS,
  NOME_DA_ETAPA,
  nomeCompleto,
  ordenarCandidatos,
  REGIMES,
  semAcento,
} from "./regrasDoRecrutamento";
import {
  enderecoDaVaga,
  linkCompleto,
  RECRUTAMENTO_TITULO_ID,
  type AbaDaVaga,
  type EtapaDoFiltro,
  type OrdemDoFunil,
  type RotaDeRecrutamento,
  type VistaDoFunil,
} from "./rotasDeRecrutamento";
import { JanelaDeOutraVaga, resumoDaOutraVaga } from "./JanelaDeOutraVaga";
import "./RecrutamentoVagas.css";
import {
  JanelaDaMeta,
  JanelaDeDuplicar,
  JanelaDeEncerrar,
  JanelaDeExcluirVaga,
} from "./JanelasDaVaga";
import {
  JanelaDeAprovar,
  JanelaDeReprovar,
  type AlvoDoFunil,
} from "./JanelasDoFunil";
import { diaCivilDeHoje } from "../../format/data";
import { baixarArquivo, nomeDoArquivo } from "../dashboard/exportacao";
import { TIPO_MIME_XLSX } from "../pessoas/importacao/planilhaXlsx";
import { planilhaDeCandidatos } from "./arquivosDoRecrutamento";
import { IndicadoresDaVaga } from "./IndicadoresDaVaga";
import { JanelaDeEnviarPesquisa, resumoDoEnvio } from "./PesquisaAoCandidato";
import { JanelaDoQrCode } from "./QrCodeDaVaga";

const POR_COLUNA = 40;
/** R-115 — a lista mostra 50 por vez ("Mostrar mais"). */
const POR_PAGINA_DA_LISTA = 50;
const ORDENS_DO_FUNIL: readonly { valor: OrdemDoFunil; rotulo: string }[] = [
  { valor: "recentes", rotulo: "Mais recentes" },
  { valor: "antigos", rotulo: "Mais antigos" },
  { valor: "nome", rotulo: "Nome (A–Z)" },
];
const EM_ANDAMENTO: readonly Etapa[] = ["inscritos", "triagem", "entrevista"];

const SELO_DA_SITUACAO = {
  rascunho: { rotulo: "Rascunho", variante: "neutral" },
  publicada: { rotulo: "Aberta", variante: "success" },
  encerrada: { rotulo: "Encerrada", variante: "neutral" },
} as const;

interface Filtros {
  busca: string;
  novos: boolean;
  comCurriculo: boolean;
  cidade: string;
}
const SEM_FILTRO: Filtros = {
  busca: "",
  novos: false,
  comCurriculo: false,
  cidade: "",
};

export function filtrarCandidatos(
  lista: readonly CandidaturaDoFunil[],
  f: Filtros,
  agora: Date = new Date(),
): CandidaturaDoFunil[] {
  const termo = semAcento(f.busca.trim());
  return lista.filter((c) => {
    if (termo) {
      const alvo = semAcento(
        [nomeCompleto(c), c.email, c.cidade ?? ""].join(" "),
      );
      if (!alvo.includes(termo)) return false;
    }
    if (
      f.novos &&
      agora.getTime() - new Date(c.criadoEm).getTime() > 48 * 3_600_000
    )
      return false;
    if (f.comCurriculo && !c.temCurriculo) return false;
    if (f.cidade && (c.cidade ?? "") !== f.cidade) return false;
    return true;
  });
}

export function DetalheDaVaga({
  cliente,
  vagaId,
  aba,
  vista,
  ordem = "recentes",
  etapa: etapaFiltrada = null,
  abrirMeta = false,
  empresaNome = "",
  onTitulo,
  onNavegar,
}: {
  readonly cliente: ClienteDoRecrutamento;
  readonly vagaId: string;
  readonly aba: AbaDaVaga;
  readonly vista: VistaDoFunil;
  /** R-103 — a ordem dos candidatos (da URL). */
  readonly ordem?: OrdemDoFunil;
  /** R-115 — a etapa filtrada (da URL). */
  readonly etapa?: EtapaDoFiltro | null;
  /** R-126 — `meta=1`: abre a meta para fechar. */
  readonly abrirMeta?: boolean;
  /** T231 — no PDF dos indicadores e no cartaz. */
  readonly empresaNome?: string;
  /** R-124 — o título da vaga, para a trilha. */
  readonly onTitulo?: (vagaId: string, titulo: string) => void;
  readonly onNavegar: (
    rota: RotaDeRecrutamento,
    opcoes?: { substituir?: boolean },
  ) => void;
}) {
  const avisar = useAvisar();
  const [d, setD] = useState<Detalhe | null>(null);
  const [falha, setFalha] = useState<"nao_encontrada" | "erro" | null>(null);
  const [lista, setLista] = useState<CandidaturaDoFunil[] | null>(null);
  const [filtros, setFiltros] = useState<Filtros>(SEM_FILTRO);
  const [mostrar, setMostrar] = useState<Partial<Record<Etapa, number>>>({});
  const [selecao, setSelecao] = useState<Set<string>>(new Set());
  const ultimoMarcado = useRef<string | null>(null);
  const [pego, setPego] = useState<{ id: string; alvo: Etapa } | null>(null);
  const [arrastando, setArrastando] = useState<string | null>(null);
  const [colunaAlvo, setColunaAlvo] = useState<Etapa | null>(null);
  const [anuncio, setAnuncio] = useState("");
  const [reprovar, setReprovar] = useState<AlvoDoFunil[] | null>(null);
  const [aprovar, setAprovar] = useState<CandidaturaDoFunil | null>(null);
  const [encerrar, setEncerrar] = useState(false);
  const [duplicar, setDuplicar] = useState(false);
  const [excluir, setExcluir] = useState(false);
  const [meta, setMeta] = useState(false);
  const [qr, setQr] = useState(false);
  const [pesquisa, setPesquisa] = useState<AlvoDoFunil[] | null>(null);
  const [outraVaga, setOutraVaga] = useState<string[] | null>(null);
  const [naLista, setNaLista] = useState(POR_PAGINA_DA_LISTA);

  const carregarVaga = useCallback(() => {
    cliente
      .vaga(vagaId)
      .then(setD)
      .catch((e) =>
        setFalha(
          e instanceof ErroDoRecrutamento && e.status === 404
            ? "nao_encontrada"
            : "erro",
        ),
      );
  }, [cliente, vagaId]);
  const carregarFunil = useCallback(() => {
    cliente
      .funil(vagaId)
      .then((r) => setLista(r.candidaturas))
      .catch(() => setLista((l) => l ?? []));
  }, [cliente, vagaId]);
  useEffect(() => {
    carregarVaga();
    carregarFunil();
  }, [carregarVaga, carregarFunil]);

  const filtrados = useMemo(
    () =>
      ordenarCandidatos(
        filtrarCandidatos(lista ?? [], filtros).filter(
          (c) => !etapaFiltrada || c.etapa === etapaFiltrada,
        ),
        ordem,
      ),
    [lista, filtros, etapaFiltrada, ordem],
  );
  useEffect(() => {
    if (d) onTitulo?.(d.vaga.id, d.vaga.titulo);
  }, [d, onTitulo]);
  // R-126 — `meta=1` abre a meta (na aba Sobre) quando a vaga chega.
  useEffect(() => {
    if (abrirMeta && d) setMeta(true);
  }, [abrirMeta, d]);
  // R-115 — novo filtro ou nova ordem: a lista volta às primeiras 50.
  useEffect(() => {
    setNaLista(POR_PAGINA_DA_LISTA);
  }, [filtros, etapaFiltrada, ordem]);
  const porEtapa = useMemo(() => {
    const m = Object.fromEntries(
      ETAPAS.map((e) => [e, [] as CandidaturaDoFunil[]]),
    ) as Record<Etapa, CandidaturaDoFunil[]>;
    for (const c of filtrados) m[c.etapa].push(c);
    return m;
  }, [filtrados]);
  const cidades = useMemo(
    () =>
      [
        ...new Set(
          (lista ?? []).map((c) => c.cidade).filter((c): c is string => !!c),
        ),
      ].sort(),
    [lista],
  );
  const comFiltro =
    filtros.busca !== "" ||
    filtros.novos ||
    filtros.comCurriculo ||
    filtros.cidade !== "";

  const link =
    d?.carreiras && d.vaga.codigo && d.vaga.slug
      ? linkCompleto(
          enderecoDaVaga(d.carreiras.slug, d.vaga.codigo, d.vaga.slug),
        )
      : null;

  async function exportarCandidatos() {
    try {
      const r = await cliente.exportarCandidatos(vagaId);
      baixarArquivo(
        planilhaDeCandidatos(r.vaga.titulo, r.candidatos),
        nomeDoArquivo(["candidatos", r.vaga.titulo, diaCivilDeHoje()], "xlsx"),
        TIPO_MIME_XLSX,
      );
      avisar("Planilha de candidatos gerada.", {
        texto: "Sem CPF e sem endereço. Guarde só pelo tempo do processo.",
      });
    } catch {
      avisar("Não foi possível gerar a planilha. Tente de novo.", {
        tom: "erro",
      });
    }
  }

  async function copiarLink() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      avisar("Link da vaga copiado");
    } catch {
      avisar("Não foi possível copiar o link.", { tom: "erro" });
    }
  }

  async function mover(
    cs: readonly CandidaturaDoFunil[],
    etapa: Etapa,
    desfazivel = true,
  ) {
    if (cs.length === 0) return;
    const antes = new Map(cs.map((c) => [c.id, c.etapa]));
    const ids = cs.map((c) => c.id);
    setLista((l) =>
      (l ?? []).map((c) =>
        antes.has(c.id)
          ? { ...c, etapa, etapaDesde: new Date().toISOString() }
          : c,
      ),
    );
    try {
      await cliente.mover(ids, etapa);
      const saiuDeReprovados = cs.some((c) => c.etapa === "reprovados");
      const titulo =
        cs.length === 1
          ? `${nomeCompleto(cs[0]!)} foi para ${NOME_DA_ETAPA[etapa]}`
          : `${candidatos(cs.length)} foram para ${NOME_DA_ETAPA[etapa]}`;
      setAnuncio(titulo);
      const anteriores = [...new Set(antes.values())];
      avisar(titulo, {
        ...(saiuDeReprovados
          ? { texto: "Se o e-mail de reprovação já saiu, ele não volta atrás." }
          : {}),
        ...(desfazivel && !saiuDeReprovados && anteriores.length === 1
          ? {
              acao: {
                rotulo: "Desfazer",
                onClick: () =>
                  void mover(
                    cs.map((c) => ({ ...c, etapa })),
                    anteriores[0]!,
                    false,
                  ),
              },
            }
          : {}),
      });
      carregarFunil();
    } catch {
      setLista((l) =>
        (l ?? []).map((c) =>
          antes.has(c.id) ? { ...c, etapa: antes.get(c.id)! } : c,
        ),
      );
      avisar(
        "Não foi possível mudar a etapa. Nada foi alterado; tente de novo.",
        { tom: "erro" },
      );
    }
  }

  function soltar(c: CandidaturaDoFunil, etapa: Etapa) {
    if (c.etapa === etapa) return;
    if (c.colaboradorId) {
      avisar(
        "Esta pessoa já foi contratada por esta vaga. A etapa não muda mais.",
        { tom: "erro" },
      );
      return;
    }
    if (etapa === "reprovados")
      setReprovar([{ id: c.id, nome: nomeCompleto(c) }]);
    else if (etapa === "aprovados") setAprovar(c);
    else void mover([c], etapa);
  }

  function teclaNoCartao(
    e: KeyboardEvent<HTMLButtonElement>,
    c: CandidaturaDoFunil,
  ) {
    if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      if (!pego) {
        setPego({ id: c.id, alvo: c.etapa });
        setAnuncio(
          `${nomeCompleto(c)} pego, em ${NOME_DA_ETAPA[c.etapa]}. Use as setas para escolher a etapa, Espaço para soltar e Esc para cancelar.`,
        );
      } else {
        const alvo = pego.alvo;
        setPego(null);
        setAnuncio(
          alvo === c.etapa
            ? "Ficou na mesma etapa."
            : `Solto em ${NOME_DA_ETAPA[alvo]}.`,
        );
        soltar(c, alvo);
      }
      return;
    }
    if (!pego || pego.id !== c.id) return;
    if (e.key === "Escape") {
      e.preventDefault();
      setPego(null);
      setAnuncio("Movimento cancelado.");
      return;
    }
    if (
      e.key === "ArrowRight" ||
      e.key === "ArrowLeft" ||
      e.key === "ArrowDown" ||
      e.key === "ArrowUp"
    ) {
      e.preventDefault();
      const i = ETAPAS.indexOf(pego.alvo);
      const passo = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : -1;
      const alvo = ETAPAS[Math.min(ETAPAS.length - 1, Math.max(0, i + passo))]!;
      setPego({ id: c.id, alvo });
      setAnuncio(`Soltar em ${NOME_DA_ETAPA[alvo]}.`);
    }
  }

  function marcar(
    c: CandidaturaDoFunil,
    shift: boolean,
    visiveis: readonly CandidaturaDoFunil[],
  ) {
    setSelecao((s) => {
      const nova = new Set(s);
      const ligar = !s.has(c.id);
      if (shift && ultimoMarcado.current) {
        const a = visiveis.findIndex((x) => x.id === ultimoMarcado.current);
        const b = visiveis.findIndex((x) => x.id === c.id);
        if (a >= 0 && b >= 0) {
          for (const x of visiveis.slice(Math.min(a, b), Math.max(a, b) + 1)) {
            if (ligar) nova.add(x.id);
            else nova.delete(x.id);
          }
          return nova;
        }
      }
      if (ligar) nova.add(c.id);
      else nova.delete(c.id);
      return nova;
    });
    ultimoMarcado.current = c.id;
  }

  async function publicarRascunho() {
    if (!d) return;
    try {
      await cliente.publicar(d.vaga.id);
      onNavegar({ tela: "publicada", vagaId: d.vaga.id });
    } catch (e) {
      if (e instanceof ErroDoRecrutamento && e.status === 422) {
        avisar("Falta completar antes de publicar.", { tom: "erro" });
        const etapa = d.faltas[0]?.etapa ?? 1;
        onNavegar({ tela: "editar", vagaId: d.vaga.id, secao: etapa });
      } else
        avisar("Não foi possível publicar. Tente de novo.", { tom: "erro" });
    }
  }

  async function reabrir() {
    if (!d) return;
    try {
      await cliente.reabrir(d.vaga.id);
      avisar("Vaga reaberta");
      carregarVaga();
    } catch {
      avisar("Não foi possível reabrir a vaga. Tente de novo.", {
        tom: "erro",
      });
    }
  }

  const voltar = (
    <button
      type="button"
      className="recrut__voltar"
      onClick={() => onNavegar({ tela: "lista", aba: "abertas" })}
    >
      <IconeVoltar tamanho={16} />
      Voltar para as vagas
    </button>
  );

  if (falha === "nao_encontrada") {
    return (
      <div className="recrut">
        {voltar}
        <h1
          id={RECRUTAMENTO_TITULO_ID}
          tabIndex={-1}
          className="recrut__so-leitor"
        >
          Vaga
        </h1>
        <EmptyState
          title="Vaga não encontrada"
          description="Ela pode ter sido excluída ou ser de outra empresa da conta. Confira a empresa escolhida no menu."
        />
      </div>
    );
  }
  if (falha === "erro") {
    return (
      <div className="recrut">
        {voltar}
        <h1 id={RECRUTAMENTO_TITULO_ID} tabIndex={-1}>
          Vaga
        </h1>
        <EmptyState
          title="Não deu para carregar a vaga"
          description="Confira a conexão e tente de novo."
          action={<Button onClick={carregarVaga}>Tentar de novo</Button>}
        />
      </div>
    );
  }
  if (!d) {
    return (
      <div className="recrut" aria-busy="true">
        {voltar}
        <h1 id={RECRUTAMENTO_TITULO_ID} tabIndex={-1}>
          Vaga
        </h1>
        <p className="recrut__mudo">Carregando a vaga…</p>
      </div>
    );
  }

  const v = d.vaga;
  const selo = SELO_DA_SITUACAO[v.situacao];
  const quando =
    v.situacao === "publicada" && v.publicadaEm
      ? `aberta há ${dias(diasDesde(v.publicadaEm))}`
      : v.situacao === "encerrada" && v.encerradaEm
        ? `encerrada há ${dias(diasDesde(v.encerradaEm))}`
        : `editada em ${dataCurta(v.atualizadoEm)}`;
  // R-126 — Área · Nível · Cidade, UF · Modelo · Contrato · aberta há X.
  const subtitulo = [
    AREAS[v.area ?? ""],
    NIVEIS[v.nivel ?? ""],
    [v.cidade, v.uf].filter(Boolean).join(", "),
    v.modeloTrabalho === "outro" && v.modeloTrabalhoOutro
      ? v.modeloTrabalhoOutro
      : MODELOS[v.modeloTrabalho],
    v.regime === "outro" && v.regimeOutro ? v.regimeOutro : REGIMES[v.regime],
    quando,
  ]
    .filter(Boolean)
    .join(" · ");
  const vagaDaJanela = {
    id: v.id,
    titulo: v.titulo,
    situacao: v.situacao,
    candidatos: { total: d.candidatos.total },
  };
  /** A mesma vaga com outra aba, vista, ordem ou etapa (troca no histórico). */
  const naVaga = (m: {
    aba?: AbaDaVaga;
    vista?: VistaDoFunil;
    ordem?: OrdemDoFunil;
    etapa?: EtapaDoFiltro | null;
  }) => {
    const o = m.ordem ?? ordem;
    const e = m.etapa === undefined ? etapaFiltrada : m.etapa;
    onNavegar(
      {
        tela: "vaga",
        vagaId: v.id,
        aba: m.aba ?? aba,
        vista: m.vista ?? vista,
        ...(o !== "recentes" ? { ordem: o } : {}),
        ...(e ? { etapa: e } : {}),
      },
      { substituir: true },
    );
  };
  const irPara = (a: AbaDaVaga, vi: VistaDoFunil = vista) =>
    naVaga({ aba: a, vista: vi });
  const abrirFicha = (c: CandidaturaDoFunil) =>
    onNavegar({ tela: "candidato", vagaId: v.id, candidaturaId: c.id });

  const cabecalho = (
    <>
      {voltar}
      <div className="recrut__cabecalho">
        <div>
          <h1 id={RECRUTAMENTO_TITULO_ID} tabIndex={-1}>
            {v.titulo}{" "}
            <StatusBadge variant={selo.variante}>{selo.rotulo}</StatusBadge>
          </h1>
          <p className="recrut__subtitulo">{subtitulo}</p>
        </div>
        <div className="recrut__acoes">
          {v.situacao === "rascunho" ? (
            <>
              <Button
                variant="secondary"
                onClick={() =>
                  onNavegar({ tela: "editar", vagaId: v.id, secao: 1 })
                }
              >
                Continuar editando
              </Button>
              <Button variant="primary" onClick={() => void publicarRascunho()}>
                Publicar vaga
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="secondary"
                onClick={() =>
                  onNavegar({ tela: "editar", vagaId: v.id, secao: 1 })
                }
              >
                <IconeEditar tamanho={16} />
                Editar
              </Button>
              {v.situacao === "publicada" ? (
                <Button
                  variant="primary"
                  onClick={() => void copiarLink()}
                  disabled={!link}
                >
                  <IconeCopiar tamanho={16} />
                  Copiar link
                </Button>
              ) : (
                <Button variant="primary" onClick={() => void reabrir()}>
                  Reabrir vaga
                </Button>
              )}
            </>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <IconButton
                label="Mais ações da vaga"
                icon={<IconeMaisAcoes tamanho={16} />}
              />
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              {v.situacao === "publicada" && link ? (
                <DropdownMenuItem
                  icone={<IconeNovaAba tamanho={16} />}
                  onSelect={() =>
                    window.open(link, "_blank", "noopener,noreferrer")
                  }
                >
                  Ver página pública
                </DropdownMenuItem>
              ) : null}
              {v.situacao === "publicada" && link ? (
                <DropdownMenuItem
                  icone={<IconeQrCode tamanho={16} />}
                  onSelect={() => setQr(true)}
                >
                  QR Code e cartaz
                </DropdownMenuItem>
              ) : null}
              {v.situacao === "publicada" ? (
                <DropdownMenuItem
                  icone={<IconeEnviarArquivo tamanho={16} />}
                  onSelect={() => onNavegar({ tela: "importar", vagaId: v.id })}
                >
                  Importar currículos
                </DropdownMenuItem>
              ) : null}
              {v.situacao !== "rascunho" && d.candidatos.total > 0 ? (
                <DropdownMenuItem
                  icone={<IconePlanilha tamanho={16} />}
                  onSelect={() => void exportarCandidatos()}
                >
                  Exportar candidatos (Excel)
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuItem
                icone={<IconeRepetir tamanho={16} />}
                onSelect={() => setDuplicar(true)}
              >
                Duplicar
              </DropdownMenuItem>
              {v.situacao === "publicada" ? (
                <DropdownMenuItem onSelect={() => setEncerrar(true)}>
                  Encerrar vaga
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                icone={<IconeRemover tamanho={16} />}
                onSelect={() => setExcluir(true)}
              >
                Excluir
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </>
  );

  const janelas = (
    <>
      <JanelaDoQrCode
        vaga={
          qr && link
            ? {
                titulo: v.titulo,
                detalhes: detalhesDoCartaz(v),
                link,
                empresa: empresaNome,
                cor: null,
              }
            : null
        }
        onFechar={() => setQr(false)}
      />
      <JanelaDeEnviarPesquisa
        cliente={cliente}
        vagaId={v.id}
        alvos={pesquisa}
        onFechar={() => setPesquisa(null)}
        onFeito={(r) => {
          setPesquisa(null);
          setSelecao(new Set());
          avisar(
            resumoDoEnvio(r),
            r.enviadas > 0
              ? { texto: "As respostas aparecem na ficha de cada candidato." }
              : {},
          );
        }}
      />
      <JanelaDeOutraVaga
        cliente={cliente}
        vagaAtualId={v.id}
        talentoIds={outraVaga}
        onFechar={() => setOutraVaga(null)}
        onFeito={(r) => {
          setOutraVaga(null);
          setSelecao(new Set());
          const { titulo, texto } = resumoDaOutraVaga(r);
          avisar(titulo, {
            ...(texto ? { texto } : {}),
            acao: {
              rotulo: "Ver a vaga",
              onClick: () =>
                onNavegar({
                  tela: "vaga",
                  vagaId: r.vagaId,
                  aba: "candidatos",
                  vista: "quadro",
                }),
            },
          });
        }}
      />
      <JanelaDeEncerrar
        cliente={cliente}
        vaga={encerrar ? vagaDaJanela : null}
        onFechar={() => setEncerrar(false)}
        onFeito={(n) => {
          setEncerrar(false);
          avisar(
            n > 0
              ? `Vaga encerrada. ${candidatos(n)} ${n === 1 ? "será avisado" : "serão avisados"}.`
              : "Vaga encerrada. Ninguém recebeu e-mail.",
          );
          carregarVaga();
        }}
      />
      <JanelaDeDuplicar
        cliente={cliente}
        vaga={duplicar ? vagaDaJanela : null}
        onFechar={() => setDuplicar(false)}
        onFeito={(id) => {
          setDuplicar(false);
          avisar("Rascunho criado. Revise antes de publicar.");
          onNavegar({ tela: "editar", vagaId: id, secao: 1 });
        }}
      />
      <JanelaDeExcluirVaga
        cliente={cliente}
        vaga={excluir ? vagaDaJanela : null}
        onFechar={() => setExcluir(false)}
        onEncerrarEmVez={() => {
          setExcluir(false);
          setEncerrar(true);
        }}
        onFeito={() => {
          setExcluir(false);
          avisar("Vaga excluída");
          onNavegar({ tela: "lista", aba: "abertas" }, { substituir: true });
        }}
      />
      <JanelaDaMeta
        cliente={cliente}
        vagaId={v.id}
        atual={v.metaDias}
        aberta={meta}
        onFechar={() => {
          setMeta(false);
          if (abrirMeta) naVaga({});
        }}
        onFeito={(m) => {
          setMeta(false);
          if (abrirMeta) naVaga({});
          avisar(m === null ? "Meta retirada" : `Meta de ${dias(m)} salva`);
          carregarVaga();
        }}
      />
      <JanelaDeReprovar
        cliente={cliente}
        vagaId={v.id}
        alvos={reprovar}
        onFechar={() => setReprovar(null)}
        onFeito={(r) => {
          const quem = reprovar ?? [];
          setReprovar(null);
          setSelecao(new Set());
          avisar(
            quem.length === 1
              ? `${quem[0]!.nome} foi para Reprovados`
              : `${candidatos(r.reprovadas)} foram para Reprovados`,
            {
              texto:
                r.avisos > 0
                  ? `${r.avisos === 1 ? "1 e-mail entrou" : `${r.avisos} e-mails entraram`} na fila de envio.`
                  : "Ninguém foi avisado por e-mail.",
            },
          );
          carregarFunil();
        }}
      />
      <JanelaDeAprovar
        cliente={cliente}
        alvo={aprovar ? { id: aprovar.id, nome: nomeCompleto(aprovar) } : null}
        emAndamento={
          (lista ?? []).filter(
            (c) => c.id !== aprovar?.id && EM_ANDAMENTO.includes(c.etapa),
          ).length
        }
        vagaPublicada={v.situacao === "publicada"}
        jaContratado={!!aprovar?.colaboradorId}
        onFechar={() => setAprovar(null)}
        onFeito={(r) => {
          const c = aprovar!;
          setAprovar(null);
          if (r.contratar) {
            onNavegar({ tela: "contratar", vagaId: v.id, candidaturaId: c.id });
            return;
          }
          avisar(`${nomeCompleto(c)} foi para Aprovados`, {
            ...(r.reprovadas > 0
              ? { texto: `${candidatos(r.reprovadas)} foram para Reprovados.` }
              : {}),
          });
          carregarFunil();
          if (r.vagaEncerrada) carregarVaga();
        }}
      />
    </>
  );

  const abas = (
    <TabsList label="Seções da vaga" className="recrut__abas">
      <TabsTrigger
        id="vaga-aba-candidatos"
        selected={aba === "candidatos"}
        controls="vaga-painel"
        onClick={() => irPara("candidatos")}
      >
        Candidatos ({d.candidatos.total})
      </TabsTrigger>
      <TabsTrigger
        id="vaga-aba-sobre"
        selected={aba === "sobre"}
        controls="vaga-painel"
        onClick={() => irPara("sobre")}
      >
        Sobre a vaga
      </TabsTrigger>
      {v.situacao !== "rascunho" ? (
        <TabsTrigger
          id="vaga-aba-indicadores"
          selected={aba === "indicadores"}
          controls="vaga-painel"
          onClick={() => irPara("indicadores")}
        >
          Indicadores
        </TabsTrigger>
      ) : null}
    </TabsList>
  );

  if (aba === "indicadores" && v.situacao !== "rascunho") {
    return (
      <div className="recrut">
        {cabecalho}
        {abas}
        <div
          id="vaga-painel"
          role="tabpanel"
          aria-labelledby="vaga-aba-indicadores"
          className="recrut"
        >
          <IndicadoresDaVaga
            cliente={cliente}
            vagaId={v.id}
            titulo={v.titulo}
            empresaNome={empresaNome}
            onTriar={() =>
              onNavegar({
                tela: "vaga",
                vagaId: v.id,
                aba: "candidatos",
                vista: "lista",
                etapa: "inscritos",
              })
            }
            onAbrirCandidato={(id) =>
              onNavegar({ tela: "candidato", vagaId: v.id, candidaturaId: id })
            }
          />
        </div>
        {janelas}
      </div>
    );
  }

  if (aba === "sobre") {
    const secao = (titulo: string, s: number, conteudo: React.ReactNode) => (
      <section className="recrut__revisao-cartao" aria-label={titulo}>
        <header>
          <h3>{titulo}</h3>
          <Button
            variant="subtle"
            onClick={() =>
              onNavegar({ tela: "editar", vagaId: v.id, secao: s })
            }
          >
            Editar
          </Button>
        </header>
        {conteudo}
      </section>
    );
    const itens = (l: readonly string[]) =>
      l.length ? (
        <ul style={{ margin: 0 }}>
          {l.map((x, i) => (
            <li key={i}>{x}</li>
          ))}
        </ul>
      ) : (
        "—"
      );
    return (
      <div className="recrut">
        {cabecalho}
        {abas}
        <div
          id="vaga-painel"
          role="tabpanel"
          aria-labelledby="vaga-aba-sobre"
          className="recrut__revisao"
        >
          {v.situacao === "rascunho" ? (
            <div className="recrut__aviso-rascunho">
              <span>
                <strong>Esta vaga ainda é um rascunho.</strong> Depois de
                publicar, a vaga ganha link próprio e os candidatos aparecem
                aqui, por etapa.
              </span>
            </div>
          ) : null}
          {secao(
            "Descrição",
            2,
            <>
              <p style={{ marginTop: 0, whiteSpace: "pre-line" }}>
                {v.descricao || "—"}
              </p>
              <strong>Responsabilidades</strong>
              {itens(v.responsabilidades)}
            </>,
          )}
          {secao(
            "Requisitos",
            2,
            <dl className="recrut__dl">
              <dt>Obrigatórios</dt>
              <dd>{itens(v.requisitosObrigatorios)}</dd>
              <dt>Desejáveis</dt>
              <dd>{itens(v.requisitosDesejaveis)}</dd>
              <dt>Formação mínima</dt>
              <dd>{v.formacaoMinima || "—"}</dd>
            </dl>,
          )}
          {secao(
            "Perfil ideal (só o RH vê)",
            4,
            <dl className="recrut__dl">
              <dt>Perfil desejado</dt>
              <dd>{v.perfilDesejado || "—"}</dd>
              <dt>Competências</dt>
              <dd>
                {v.competencias.length
                  ? v.competencias
                      .map((c) =>
                        c.indicador ? `${c.nome}: ${c.indicador}` : c.nome,
                      )
                      .join("\n")
                  : "—"}
              </dd>
            </dl>,
          )}
          {secao(
            "Dados da vaga",
            1,
            <dl className="recrut__dl">
              <dt>Área</dt>
              <dd>{AREAS[v.area ?? ""] ?? "—"}</dd>
              <dt>Nível</dt>
              <dd>{NIVEIS[v.nivel ?? ""] ?? "—"}</dd>
              <dt>Modelo</dt>
              <dd>
                {v.modeloTrabalho === "outro"
                  ? v.modeloTrabalhoOutro
                  : MODELOS[v.modeloTrabalho]}
              </dd>
              <dt>Contrato</dt>
              <dd>
                {v.regime === "outro" ? v.regimeOutro : REGIMES[v.regime]}
              </dd>
              <dt>Cidade</dt>
              <dd>{[v.cidade, v.uf].filter(Boolean).join(" – ") || "—"}</dd>
              <dt>Faixa salarial</dt>
              <dd>
                {faixaSalarial(v.salarioMinimo, v.salarioMaximo)}
                {v.mostrarSalario ? "" : " · só o RH vê"}
              </dd>
              <dt>Meta para fechar</dt>
              <dd>
                {v.metaDias === null ? "Sem meta" : dias(v.metaDias)}{" "}
                <Button variant="subtle" onClick={() => setMeta(true)}>
                  {v.metaDias === null ? "Definir meta" : "Mudar meta"}
                </Button>
              </dd>
            </dl>,
          )}
          {secao(
            "Benefícios",
            3,
            v.beneficios.length ? (
              itens(v.beneficios.map((b) => b.nome))
            ) : (
              <span>—</span>
            ),
          )}
          {v.situacao !== "rascunho" ? (
            <section className="recrut__revisao-cartao" aria-label="Divulgação">
              <header>
                <h3>Divulgação</h3>
              </header>
              <dl className="recrut__dl">
                <dt>Publicada em</dt>
                <dd>{dataCurta(v.publicadaEm)}</dd>
                <dt>Página de carreiras</dt>
                <dd>
                  {v.situacao === "publicada" ? "Aparece" : "Saiu ao encerrar"}
                </dd>
              </dl>
              {link && v.situacao === "publicada" ? (
                <div
                  className="recrut__copiar"
                  style={{ marginTop: "var(--space-sm)" }}
                >
                  <input readOnly value={link} aria-label="Link da vaga" />
                  <Button onClick={() => void copiarLink()}>Copiar</Button>
                </div>
              ) : null}
            </section>
          ) : null}
        </div>
        {janelas}
      </div>
    );
  }

  const barraDeFerramentas = (
    <div className="recrut__filtros">
      <label className="recrut__busca">
        <span className="recrut__so-leitor">Buscar candidato</span>
        <IconeBuscar tamanho={16} />
        <input
          type="search"
          placeholder="Buscar por nome, e-mail ou cidade"
          value={filtros.busca}
          onChange={(e) => setFiltros({ ...filtros, busca: e.target.value })}
        />
      </label>
      <button
        type="button"
        className="recrut__chip"
        aria-pressed={filtros.novos}
        onClick={() => setFiltros({ ...filtros, novos: !filtros.novos })}
      >
        Novos (48 horas)
      </button>
      <button
        type="button"
        className="recrut__chip"
        aria-pressed={filtros.comCurriculo}
        onClick={() =>
          setFiltros({ ...filtros, comCurriculo: !filtros.comCurriculo })
        }
      >
        Com currículo
      </button>
      {cidades.length > 1 ? (
        <ListaDeEscolha
          className="recrut__filtro"
          aria-label="Cidade"
          opcoes={[
            { valor: "", rotulo: "Cidade: Todas" },
            ...cidades.map((c) => ({ valor: c, rotulo: c })),
          ]}
          valor={filtros.cidade}
          onMudar={(cidade) => setFiltros({ ...filtros, cidade })}
        />
      ) : null}
      <ListaDeEscolha
        className="recrut__filtro"
        aria-label="Etapa"
        opcoes={[
          { valor: "", rotulo: "Etapa: Todas" },
          ...ETAPAS.map((e) => ({ valor: e, rotulo: NOME_DA_ETAPA[e] })),
        ]}
        valor={etapaFiltrada ?? ""}
        onMudar={(e) => naVaga({ etapa: (e || null) as EtapaDoFiltro | null })}
      />
      {etapaFiltrada ? (
        <Button
          variant="secondary"
          aria-label={`Remover filtro Só ${NOME_DA_ETAPA[etapaFiltrada]}`}
          onClick={() => naVaga({ etapa: null })}
        >
          Só {NOME_DA_ETAPA[etapaFiltrada]} <span aria-hidden="true">×</span>
        </Button>
      ) : null}
      {comFiltro || etapaFiltrada ? (
        <Button
          variant="subtle"
          onClick={() => {
            setFiltros(SEM_FILTRO);
            if (etapaFiltrada) naVaga({ etapa: null });
          }}
        >
          Limpar filtros
        </Button>
      ) : null}
      <ListaDeEscolha
        className="recrut__filtro"
        aria-label="Ordenar"
        opcoes={ORDENS_DO_FUNIL.map((o) => ({
          valor: o.valor,
          rotulo: `Ordenar: ${o.rotulo}`,
        }))}
        valor={ordem}
        onMudar={(o) => naVaga({ ordem: o as OrdemDoFunil })}
      />
      <div
        className="recrut__escolhas"
        role="group"
        aria-label="Ver como"
        style={{ marginLeft: "auto" }}
      >
        <button
          type="button"
          className="recrut__chip"
          aria-pressed={vista === "quadro"}
          onClick={() => irPara("candidatos", "quadro")}
        >
          Quadro
        </button>
        <button
          type="button"
          className="recrut__chip"
          aria-pressed={vista === "lista"}
          onClick={() => irPara("candidatos", "lista")}
        >
          Lista
        </button>
      </div>
    </div>
  );

  const meta_ = (c: CandidaturaDoFunil) => (
    <div className="recrut__card-meta">
      <span>
        {[c.cidade, c.uf].filter(Boolean).join(" – ") || "Cidade não informada"}
      </span>
      <span>há {dias(diasDesde(c.criadoEm))}</span>
      {c.experiencia ? <span>{EXPERIENCIAS[c.experiencia]}</span> : null}
      {c.colaboradorId ? (
        <StatusBadge variant="success">Contratado</StatusBadge>
      ) : null}
      {c.origem === "banco_de_talentos" ? (
        <StatusBadge variant="info">Do banco</StatusBadge>
      ) : null}
      {c.origem === "importacao" ? (
        <StatusBadge variant="info">Importado</StatusBadge>
      ) : null}
    </div>
  );

  let conteudo: React.ReactNode;
  if (lista === null) {
    conteudo = <p className="recrut__mudo">Carregando candidatos…</p>;
  } else if (lista.length === 0) {
    conteudo = (
      <EmptyState
        headingLevel={2}
        title="Nenhum candidato ainda"
        description={
          v.situacao === "encerrada"
            ? "Esta vaga terminou sem candidatos. Reabra para voltar a receber currículos."
            : v.situacao === "rascunho"
              ? "Publique a vaga para receber candidatos pelo link."
              : "Compartilhe o link onde seu público está. Também dá para trazer pessoas do Banco de talentos."
        }
        action={
          v.situacao === "publicada" ? (
            <div className="recrut__acoes" style={{ justifyContent: "center" }}>
              <Button
                variant="secondary"
                onClick={() => onNavegar({ tela: "banco" })}
              >
                Buscar no Banco de talentos
              </Button>
              <Button onClick={() => void copiarLink()}>Copiar link</Button>
            </div>
          ) : undefined
        }
      />
    );
  } else if (vista === "quadro") {
    conteudo = (
      <>
        <p id="funil-instrucoes" className="recrut__so-leitor">
          Para mover pelo teclado: Espaço pega o cartão, as setas escolhem a
          etapa, Espaço solta e Esc cancela. Também dá para usar a vista em
          lista.
        </p>
        <div className="recrut__quadro">
          {ETAPAS.filter((e) => !etapaFiltrada || e === etapaFiltrada).map(
            (etapa) => {
              const cards = porEtapa[etapa];
              const limite = mostrar[etapa] ?? POR_COLUNA;
              const alvo =
                (pego?.alvo === etapa && pego !== null) || colunaAlvo === etapa;
              return (
                <section
                  key={etapa}
                  className="recrut__coluna"
                  aria-label={`${NOME_DA_ETAPA[etapa]}, ${candidatos(cards.length)}`}
                  data-alvo={alvo ? "true" : undefined}
                  onDragOver={(e) => {
                    if (!arrastando) return;
                    e.preventDefault();
                    setColunaAlvo(etapa);
                  }}
                  onDragLeave={() =>
                    setColunaAlvo((c) => (c === etapa ? null : c))
                  }
                  onDrop={(e) => {
                    e.preventDefault();
                    const c = (lista ?? []).find((x) => x.id === arrastando);
                    setArrastando(null);
                    setColunaAlvo(null);
                    if (c) soltar(c, etapa);
                  }}
                >
                  <h3>
                    <span>{NOME_DA_ETAPA[etapa]}</span>
                    <span className="recrut__mudo">{cards.length}</span>
                  </h3>
                  {cards.slice(0, limite).map((c) => (
                    <article
                      key={c.id}
                      className="recrut__card"
                      draggable={!c.colaboradorId}
                      data-pego={pego?.id === c.id ? "true" : undefined}
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = "move";
                        e.dataTransfer.setData("text/plain", c.id);
                        setArrastando(c.id);
                      }}
                      onDragEnd={() => {
                        setArrastando(null);
                        setColunaAlvo(null);
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          gap: "var(--space-xs)",
                          alignItems: "flex-start",
                        }}
                      >
                        <button
                          type="button"
                          className="recrut__link recrut__card-nome"
                          style={{ flex: 1 }}
                          onClick={() => abrirFicha(c)}
                        >
                          {nomeCompleto(c)}
                        </button>
                        {!c.colaboradorId ? (
                          <IconButton
                            label={`Mover ${nomeCompleto(c)}, em ${NOME_DA_ETAPA[c.etapa]}`}
                            icon={<IconeArrastar tamanho={16} />}
                            variant="subtle"
                            aria-describedby="funil-instrucoes"
                            aria-pressed={pego?.id === c.id}
                            onKeyDown={(e) => teclaNoCartao(e, c)}
                            onBlur={() => {
                              if (pego?.id === c.id) {
                                setPego(null);
                                setAnuncio("Movimento cancelado.");
                              }
                            }}
                          />
                        ) : null}
                      </div>
                      {meta_(c)}
                    </article>
                  ))}
                  {cards.length > limite ? (
                    <Button
                      variant="subtle"
                      onClick={() =>
                        setMostrar((m) => ({
                          ...m,
                          [etapa]: limite + POR_COLUNA,
                        }))
                      }
                    >
                      Mostrar mais {Math.min(POR_COLUNA, cards.length - limite)}{" "}
                      de {cards.length - limite}
                    </Button>
                  ) : null}
                </section>
              );
            },
          )}
        </div>
      </>
    );
  } else {
    const marcados = filtrados.filter((c) => selecao.has(c.id));
    const visiveis = filtrados.slice(0, naLista);
    // "Marcar todos" vale só para quem está na tela (os 50 já mostrados).
    const todos =
      visiveis.length > 0 && visiveis.every((c) => selecao.has(c.id));
    conteudo = (
      <div
        className="recrut"
        onKeyDown={(e) => {
          if (e.key === "Escape" && selecao.size > 0) {
            e.preventDefault();
            setSelecao(new Set());
          }
        }}
      >
        {marcados.length > 0 ? (
          <div
            className="recrut__barra-lote"
            role="region"
            aria-label="Ações dos selecionados"
          >
            <strong>
              {marcados.length === 1
                ? "1 selecionado"
                : `${marcados.length} selecionados`}
            </strong>
            <ListaDeEscolha
              aria-label="Mover selecionados para"
              opcoes={[
                { valor: "", rotulo: "Mover para…" },
                ...ETAPAS.filter((e) => e !== "reprovados").map((e) => ({
                  valor: e,
                  rotulo: NOME_DA_ETAPA[e],
                })),
              ]}
              valor=""
              onMudar={(e) => {
                if (!e) return;
                const movidos = marcados.filter(
                  (c) => !c.colaboradorId && c.etapa !== e,
                );
                setSelecao(new Set());
                void mover(movidos, e as Etapa);
              }}
            />
            <Button
              variant="danger"
              onClick={() =>
                setReprovar(
                  marcados
                    .filter((c) => c.etapa !== "reprovados" && !c.colaboradorId)
                    .map((c) => ({ id: c.id, nome: nomeCompleto(c) })),
                )
              }
              disabled={
                !marcados.some(
                  (c) => c.etapa !== "reprovados" && !c.colaboradorId,
                )
              }
            >
              Reprovar
            </Button>
            {v.situacao === "publicada" ? (
              <Button
                variant="secondary"
                onClick={() =>
                  setPesquisa(
                    marcados.map((c) => ({ id: c.id, nome: nomeCompleto(c) })),
                  )
                }
              >
                <IconePesquisas tamanho={16} />
                Enviar pesquisa
              </Button>
            ) : null}
            <Button
              variant="secondary"
              onClick={() => setOutraVaga(marcados.map((c) => c.talentoId))}
            >
              Adicionar a outra vaga
            </Button>
            <Button variant="subtle" onClick={() => setSelecao(new Set())}>
              Limpar seleção
            </Button>
          </div>
        ) : null}
        <div className="recrut__cartao recrut__rolagem">
          <table className="recrut__tabela">
            <thead>
              <tr>
                <th scope="col" style={{ width: 40 }}>
                  <input
                    type="checkbox"
                    aria-label="Marcar todos da lista"
                    checked={todos}
                    onChange={() =>
                      setSelecao(
                        todos ? new Set() : new Set(visiveis.map((c) => c.id)),
                      )
                    }
                  />
                </th>
                <th scope="col">Candidato</th>
                <th scope="col">Etapa</th>
                <th scope="col">Cidade</th>
                <th scope="col">Inscrição</th>
              </tr>
            </thead>
            <tbody>
              {visiveis.map((c) => (
                <tr key={c.id}>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={`Selecionar ${nomeCompleto(c)}`}
                      checked={selecao.has(c.id)}
                      onClick={(e) => {
                        e.preventDefault();
                        marcar(c, e.shiftKey, visiveis);
                      }}
                      onChange={() => undefined}
                    />
                  </td>
                  <td>
                    <button
                      type="button"
                      className="recrut__link"
                      onClick={() => abrirFicha(c)}
                    >
                      {nomeCompleto(c)}
                    </button>
                    {c.colaboradorId ? (
                      <>
                        {" "}
                        <StatusBadge variant="success">Contratado</StatusBadge>
                      </>
                    ) : null}
                    <div className="recrut__mudo">{c.email}</div>
                  </td>
                  <td>
                    {c.colaboradorId ? (
                      NOME_DA_ETAPA[c.etapa]
                    ) : (
                      <ListaDeEscolha
                        aria-label={`Etapa de ${nomeCompleto(c)}`}
                        opcoes={ETAPAS.map((e) => ({
                          valor: e,
                          rotulo: NOME_DA_ETAPA[e],
                        }))}
                        valor={c.etapa}
                        onMudar={(e) => soltar(c, e as Etapa)}
                      />
                    )}
                  </td>
                  <td>{[c.cidade, c.uf].filter(Boolean).join(" – ") || "—"}</td>
                  <td>{dataCurta(c.criadoEm)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {filtrados.length === 0 ? (
            <p className="recrut__mudo" style={{ padding: "var(--space-md)" }}>
              Ninguém com esses filtros.
            </p>
          ) : null}
        </div>
        {filtrados.length > visiveis.length ? (
          <div className="recrut__acoes" style={{ justifyContent: "center" }}>
            <Button
              variant="secondary"
              onClick={() => setNaLista((n) => n + POR_PAGINA_DA_LISTA)}
            >
              Mostrar mais{" "}
              {Math.min(
                POR_PAGINA_DA_LISTA,
                filtrados.length - visiveis.length,
              )}{" "}
              de {filtrados.length - visiveis.length}
            </Button>
          </div>
        ) : null}
        <p className="recrut__contador" style={{ margin: 0 }}>
          Mostrando {visiveis.length} de {candidatos(filtrados.length)}
        </p>
      </div>
    );
  }

  return (
    <div className="recrut">
      {cabecalho}
      {abas}
      <div
        id="vaga-painel"
        role="tabpanel"
        aria-labelledby="vaga-aba-candidatos"
        className="recrut"
      >
        {lista && lista.length > 0 ? barraDeFerramentas : null}
        {conteudo}
        <p className="recrut__so-leitor" aria-live="polite">
          {anuncio}
        </p>
      </div>
      {janelas}
    </div>
  );
}

/**
 * T229 — R-12 e R-13: o detalhe da vaga. Cabeçalho com as ações da
 * situação, abas Candidatos e Sobre a vaga, e o funil em duas vistas: o
 * quadro (arrastar e soltar entre as etapas) e a lista (seleção com Shift,
 * ações em lote). Soltar em Reprovados pede o motivo; em Aprovados, a
 * escolha da contratação; nas outras etapas, move na hora com "Desfazer".
 *
 * T231 — a aba Indicadores (R-18), a planilha de candidatos (D-28), o QR
 * Code e o cartaz (D-40) e o envio de pesquisa em lote (R-17). R-103: a
 * ordem dos candidatos na URL (recentes, antigos, nome). R-104: "Adicionar
 * a outra vaga" em lote. R-115: a lista em páginas de 50 com "Mostrar mais"
 * e a etapa filtrada na URL ("Só Triagem"). R-126: o subtítulo com o modelo
 * e a meta aberta pela URL (`meta=1`).
 *
 * T232 — paridade com a referência: voltar ao lado do título; menu "mais
 * ações" antes dos botões; abas Candidatos, Indicadores e Sobre a vaga; o
 * cartão do rascunho na aba Candidatos; a barra com busca, "Filtrar" (janela
 * com contagem), o chip "Só {etapa}", ordenar e "Ver como"; o aviso de busca
 * sem resultado; colunas com a cor da etapa; cartões com iniciais, "novo",
 * cargo · cidade e o tempo desde a inscrição (o cartão inteiro abre a
 * ficha; sem arrastar, a lista muda a etapa); a lista com Candidato, Etapa
 * (menu "Mover para") e Inscrição; a barra dos selecionados flutuando no pé
 * (mover, enviar pesquisa, adicionar a outra vaga, reprovar, limpar com
 * Esc); desfazer em lote; e a aba Sobre em duas colunas, com "Preencher" no
 * que está vazio e a meta editada na própria linha.
 */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { EmptyState, FormActions, StatusBadge } from "../../components";
import {
  Button,
  Dialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  IconButton,
  TabsList,
  TabsTrigger,
} from "../../ui";
import {
  IconeAbrir,
  IconeArquivar,
  IconeAvancar,
  IconeBuscar,
  IconeCopiar,
  IconeEditar,
  IconeEnviar,
  IconeEnviarArquivo,
  IconeFechar,
  IconeFiltrar,
  IconeLink,
  IconeMaisAcoes,
  IconeMaleta,
  IconeNovaAba,
  IconePlanilha,
  IconeQrCode,
  IconeReprovado,
  IconeRelogio,
  IconeRemover,
  IconeRepetir,
  IconeSucesso,
  IconeTentarDeNovo,
  IconeVisto,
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
  faixaSalarial,
  iniciais,
  MODELOS,
  NIVEIS,
  NOME_DA_ETAPA,
  nomeCompleto,
  ordenarCandidatos,
  REGIMES,
} from "./regrasDoRecrutamento";
import {
  cidadesDoFiltro,
  ehNovo,
  filtrarDoFunil,
  gruposParaDesfazer,
  haQuanto,
  linhaDoCandidato,
  POR_COLUNA,
  POR_PAGINA_DA_LISTA,
  quantosFiltrosDoFunil,
  selecionados,
  SEM_FILTRO,
  type FiltrosDoFunil,
} from "./regrasDoFunil";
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
import { TextoFormatado } from "./EditorDeTextoFormatado";
import "./RecrutamentoVagas.css";
import "./RecrutamentoDetalhe.css";
import {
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
import { Esqueleto } from "../../ui/movimento";

const ORDENS_DO_FUNIL: readonly { valor: OrdemDoFunil; rotulo: string }[] = [
  { valor: "recentes", rotulo: "Mais recentes" },
  { valor: "antigos", rotulo: "Mais antigos" },
  { valor: "nome", rotulo: "Nome" },
];
const EM_ANDAMENTO: readonly Etapa[] = ["inscritos", "triagem", "entrevista"];

const SELO_DA_SITUACAO = {
  rascunho: { rotulo: "Rascunho", variante: "warning" },
  publicada: { rotulo: "Publicada", variante: "success" },
  encerrada: { rotulo: "Encerrada", variante: "neutral" },
} as const;

const alvoDe = (c: CandidaturaDoFunil): AlvoDoFunil => ({
  id: c.id,
  nome: nomeCompleto(c),
  email: c.email,
  etapa: c.etapa,
  criadoEm: c.criadoEm,
});

/** O retrato com as iniciais (decorativo). */
function Iniciais({ c }: { readonly c: CandidaturaDoFunil }) {
  return (
    <span className="recrut__avatar" aria-hidden="true">
      {iniciais(c)}
    </span>
  );
}

/** O ponto "novo" (chegou nas últimas 48 horas e ainda está em Inscritos). */
function PontoNovo() {
  return (
    <span className="recrut__novo" title="Novo: chegou nas últimas 48 horas">
      <span className="recrut__so-leitor">novo</span>
    </span>
  );
}

/**
 * R-13 — a janela "Filtrar candidatos": candidatura (novos, com currículo)
 * e as cidades mais frequentes, cada uma com quantos há. O botão diz
 * quantos aparecem com a combinação (sem ninguém, não aplica).
 */
function JanelaDeFiltros({
  aberta,
  aplicados,
  base,
  contar,
  onAplicar,
  onFechar,
}: {
  readonly aberta: boolean;
  readonly aplicados: FiltrosDoFunil;
  /** Os candidatos da busca atual (a contagem de cada opção). */
  readonly base: readonly CandidaturaDoFunil[];
  readonly contar: (f: FiltrosDoFunil) => number;
  readonly onAplicar: (f: FiltrosDoFunil) => void;
  readonly onFechar: () => void;
}) {
  const [f, setF] = useState(aplicados);
  useEffect(() => {
    if (aberta) setF(aplicados);
  }, [aberta, aplicados]);
  const agora = new Date();
  const novos = base.filter((c) => ehNovo(c, agora)).length;
  const comCurriculo = base.filter((c) => c.temCurriculo).length;
  const cidades = cidadesDoFiltro(base);
  const n = contar(f);
  const alternar = (cidade: string) =>
    setF((x) => ({
      ...x,
      cidades: x.cidades.includes(cidade)
        ? x.cidades.filter((c) => c !== cidade)
        : [...x.cidades, cidade],
    }));
  const linha = (
    rotulo: string,
    total: number,
    marcado: boolean,
    onMudar: () => void,
  ) => (
    <label key={rotulo} className="recrut__opcao recrut__filtro-linha">
      <input type="checkbox" checked={marcado} onChange={onMudar} />
      <span>{rotulo}</span>
      <span className="recrut__mudo">{total}</span>
    </label>
  );
  return (
    <Dialog
      aberto={aberta}
      titulo="Filtrar candidatos"
      descricao="Combine os filtros para achar quem procura."
      icone={<IconeFiltrar tamanho={20} />}
      onFechar={onFechar}
      rodape={
        <FormActions>
          <Button variant="secondary" onClick={() => setF(SEM_FILTRO)}>
            Limpar
          </Button>
          <Button
            variant="primary"
            disabled={n === 0}
            onClick={() => {
              onAplicar(f);
              onFechar();
            }}
          >
            {n === 0 ? "Nenhum candidato" : `Ver ${candidatos(n)}`}
          </Button>
        </FormActions>
      }
    >
      <div className="recrut__janela-funil">
        <fieldset className="recrut__filtro-grupo">
          <legend>Candidatura</legend>
          {linha("Novos (últimas 48 horas)", novos, f.novos, () =>
            setF((x) => ({ ...x, novos: !x.novos })),
          )}
          {linha("Com currículo anexado", comCurriculo, f.comCurriculo, () =>
            setF((x) => ({ ...x, comCurriculo: !x.comCurriculo })),
          )}
        </fieldset>
        {cidades.length > 0 ? (
          <fieldset className="recrut__filtro-grupo">
            <legend>Cidade</legend>
            {cidades.map((c) =>
              linha(c.cidade, c.total, f.cidades.includes(c.cidade), () =>
                alternar(c.cidade),
              ),
            )}
          </fieldset>
        ) : null}
      </div>
    </Dialog>
  );
}

/** R-11 — a meta para fechar, editada na própria linha (1 a 365 dias). */
function MetaParaFechar({
  cliente,
  vagaId,
  meta,
  abrirAoMontar,
  onSalvou,
  onFechou,
}: {
  readonly cliente: ClienteDoRecrutamento;
  readonly vagaId: string;
  readonly meta: number | null;
  readonly abrirAoMontar: boolean;
  readonly onSalvou: (meta: number | null) => void;
  readonly onFechou: () => void;
}) {
  const avisar = useAvisar();
  const [editando, setEditando] = useState(abrirAoMontar);
  const [valor, setValor] = useState(meta === null ? "" : String(meta));
  const [ocupado, setOcupado] = useState(false);
  const campo = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (abrirAoMontar) setEditando(true);
  }, [abrirAoMontar]);
  useEffect(() => {
    if (editando) campo.current?.focus();
  }, [editando]);
  useEffect(() => setValor(meta === null ? "" : String(meta)), [meta]);
  const numero = Number(valor);
  const valida = Number.isInteger(numero) && numero >= 1 && numero <= 365;
  const fechar = () => {
    setEditando(false);
    setValor(meta === null ? "" : String(meta));
    onFechou();
  };
  async function salvar(m: number | null) {
    setOcupado(true);
    try {
      const r = await cliente.meta(vagaId, m);
      avisar(
        r.metaDias === null
          ? "Meta tirada"
          : `Meta de ${dias(r.metaDias)} salva`,
      );
      setEditando(false);
      onSalvou(r.metaDias);
    } catch {
      avisar("Não foi possível salvar a meta. Tente de novo.", { tom: "erro" });
    } finally {
      setOcupado(false);
    }
  }
  if (!editando) {
    return (
      <button
        type="button"
        className="recrut__link"
        onClick={() => setEditando(true)}
      >
        {meta === null ? "Definir" : dias(meta)}
      </button>
    );
  }
  return (
    <form
      className="recrut__meta-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (valida) void salvar(numero);
      }}
    >
      <label className="recrut__meta-campo">
        <input
          ref={campo}
          inputMode="numeric"
          aria-label="Meta para fechar, em dias"
          placeholder="30"
          value={valor}
          onChange={(e) =>
            setValor(e.target.value.replace(/\D/g, "").slice(0, 3))
          }
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              fechar();
            }
          }}
        />
        <span className="recrut__mudo">dias</span>
      </label>
      <Button
        type="submit"
        variant="primary"
        disabled={!valida || ocupado}
        aria-busy={ocupado}
      >
        {ocupado ? "Salvando…" : "Salvar"}
      </Button>
      <Button variant="secondary" onClick={fechar} disabled={ocupado}>
        Cancelar
      </Button>
      {meta !== null ? (
        <Button
          variant="subtle"
          onClick={() => void salvar(null)}
          disabled={ocupado}
        >
          Tirar a meta
        </Button>
      ) : null}
      {valor && !valida ? (
        <span className="recrut__erro" role="alert">
          De 1 a 365 dias
        </span>
      ) : null}
    </form>
  );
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
  const [falhaDoFunil, setFalhaDoFunil] = useState(false);
  const [busca, setBusca] = useState("");
  const [filtros, setFiltros] = useState<FiltrosDoFunil>(SEM_FILTRO);
  const [filtrando, setFiltrando] = useState(false);
  const [mostrar, setMostrar] = useState<Partial<Record<Etapa, number>>>({});
  const [selecao, setSelecao] = useState<Set<string>>(new Set());
  const ultimoMarcado = useRef<number | null>(null);
  const [arrastando, setArrastando] = useState<string | null>(null);
  const [colunaAlvo, setColunaAlvo] = useState<Etapa | null>(null);
  const [anuncio, setAnuncio] = useState("");
  const [reprovar, setReprovar] = useState<AlvoDoFunil[] | null>(null);
  const [aprovar, setAprovar] = useState<CandidaturaDoFunil | null>(null);
  const [encerrar, setEncerrar] = useState(false);
  const [duplicar, setDuplicar] = useState(false);
  const [excluir, setExcluir] = useState(false);
  const [qr, setQr] = useState(false);
  const [pesquisa, setPesquisa] = useState<AlvoDoFunil[] | null>(null);
  const [outraVaga, setOutraVaga] = useState<string[] | null>(null);
  const [naLista, setNaLista] = useState(POR_PAGINA_DA_LISTA);
  const [publicando, setPublicando] = useState(false);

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
      .then((r) => {
        setLista(r.candidaturas);
        setFalhaDoFunil(false);
      })
      .catch(() => setFalhaDoFunil(true));
  }, [cliente, vagaId]);
  useEffect(() => {
    carregarVaga();
    carregarFunil();
  }, [carregarVaga, carregarFunil]);

  const contar = useCallback(
    (f: FiltrosDoFunil) =>
      filtrarDoFunil(lista ?? [], busca, f, etapaFiltrada).length,
    [lista, busca, etapaFiltrada],
  );
  const filtrados = useMemo(
    () =>
      ordenarCandidatos(
        filtrarDoFunil(lista ?? [], busca, filtros, etapaFiltrada),
        ordem,
      ),
    [lista, busca, filtros, etapaFiltrada, ordem],
  );
  useEffect(() => {
    if (d) onTitulo?.(d.vaga.id, d.vaga.titulo);
  }, [d, onTitulo]);
  // R-115 — novo filtro ou nova ordem: a lista volta às primeiras 50.
  useEffect(() => {
    setNaLista(POR_PAGINA_DA_LISTA);
  }, [busca, filtros, etapaFiltrada, ordem]);
  // A seleção vale só na lista: no quadro, some.
  useEffect(() => {
    if (vista === "quadro") setSelecao(new Set());
  }, [vista]);
  // Esc limpa a seleção (se nenhuma janela ou menu estiver aberto).
  useEffect(() => {
    if (selecao.size === 0) return;
    const tecla = (e: globalThis.KeyboardEvent) => {
      if (
        e.key === "Escape" &&
        !document.querySelector("[role=dialog],[role=alertdialog],[role=menu]")
      )
        setSelecao(new Set());
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [selecao.size]);
  const porEtapa = useMemo(() => {
    const m = Object.fromEntries(
      ETAPAS.map((e) => [e, [] as CandidaturaDoFunil[]]),
    ) as Record<Etapa, CandidaturaDoFunil[]>;
    for (const c of filtrados) m[c.etapa].push(c);
    return m;
  }, [filtrados]);
  const nFiltros = quantosFiltrosDoFunil(filtros);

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
    if (!link) {
      avisar("A vaga ainda não tem link público.", { tom: "erro" });
      return;
    }
    try {
      await navigator.clipboard.writeText(link);
      avisar("Link copiado", {
        acao: {
          rotulo: "Abrir vaga",
          onClick: () => window.open(link, "_blank", "noopener,noreferrer"),
        },
      });
    } catch {
      avisar(
        "Não deu para copiar. Abra a página pública e copie da barra de endereço.",
        { tom: "erro" },
      );
    }
  }

  async function desfazer(antes: ReadonlyMap<string, Etapa>) {
    setLista((l) =>
      (l ?? []).map((c) =>
        antes.has(c.id) ? { ...c, etapa: antes.get(c.id)! } : c,
      ),
    );
    try {
      await Promise.all(
        gruposParaDesfazer(antes).map((g) => cliente.mover(g.ids, g.etapa)),
      );
      avisar("Desfeito");
    } catch {
      avisar("Não deu para desfazer. Confira as etapas e mova de novo.", {
        tom: "erro",
      });
    }
    carregarFunil();
  }

  async function mover(cs: readonly CandidaturaDoFunil[], etapa: Etapa) {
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
      avisar(titulo, {
        ...(saiuDeReprovados
          ? { texto: "Se o e-mail de reprovação já saiu, ele não volta atrás." }
          : {}),
        // Sair de Reprovados apaga o motivo: não dá para desfazer daqui.
        ...(!saiuDeReprovados
          ? {
              acao: { rotulo: "Desfazer", onClick: () => void desfazer(antes) },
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

  /** Levar um ou vários a uma etapa (soltar, menu da linha ou lote). */
  function levar(cs: readonly CandidaturaDoFunil[], etapa: Etapa) {
    const contratado = cs.find((c) => c.colaboradorId && c.etapa !== etapa);
    if (contratado && cs.length === 1) {
      avisar(
        "Esta pessoa já foi contratada por esta vaga. A etapa não muda mais.",
        { tom: "erro" },
      );
      return;
    }
    const alvo = cs.filter((c) => c.etapa !== etapa && !c.colaboradorId);
    if (alvo.length === 0) return;
    if (etapa === "reprovados") setReprovar(alvo.map(alvoDe));
    else if (etapa === "aprovados" && alvo.length === 1) setAprovar(alvo[0]!);
    else void mover(alvo, etapa);
  }

  function marcar(
    indice: number,
    shift: boolean,
    visiveis: readonly CandidaturaDoFunil[],
  ) {
    const anterior = ultimoMarcado.current;
    ultimoMarcado.current = indice;
    setSelecao((s) => {
      const nova = new Set(s);
      const ligar = !s.has(visiveis[indice]!.id);
      const [de, ate] =
        shift && anterior !== null
          ? [Math.min(indice, anterior), Math.max(indice, anterior)]
          : [indice, indice];
      for (let i = de; i <= ate; i++) {
        const c = visiveis[i];
        if (!c) continue;
        if (ligar) nova.add(c.id);
        else nova.delete(c.id);
      }
      return nova;
    });
  }

  async function publicarRascunho() {
    if (!d) return;
    if (d.faltas.some((f) => f.etapa <= 3)) {
      avisar("Falta completar antes de publicar.", {
        tom: "erro",
        texto: "Abrimos o rascunho para você terminar.",
      });
      onNavegar({
        tela: "editar",
        vagaId: d.vaga.id,
        secao: d.faltas[0]?.etapa ?? 1,
      });
      return;
    }
    setPublicando(true);
    try {
      await cliente.publicar(d.vaga.id);
      onNavegar({ tela: "publicada", vagaId: d.vaga.id });
    } catch (e) {
      if (e instanceof ErroDoRecrutamento && e.status === 422) {
        avisar("Falta completar antes de publicar.", {
          tom: "erro",
          texto: "Abrimos o rascunho para você terminar.",
        });
        const etapa = d.faltas[0]?.etapa ?? 1;
        onNavegar({ tela: "editar", vagaId: d.vaga.id, secao: etapa });
      } else
        avisar("Não foi possível publicar.", {
          tom: "erro",
          texto: "A vaga continua como rascunho.",
        });
    } finally {
      setPublicando(false);
    }
  }

  async function reabrir() {
    if (!d) return;
    try {
      await cliente.reabrir(d.vaga.id);
      avisar(`${d.vaga.titulo} reaberta. Ela volta a receber candidatos.`);
      carregarVaga();
    } catch {
      avisar("Não foi possível reabrir agora.", { tom: "erro" });
    }
  }

  const voltar = (
    <IconButton
      label="Voltar para as vagas"
      icon={<IconeVoltar tamanho={16} />}
      onClick={() => onNavegar({ tela: "lista", aba: "abertas" })}
    />
  );

  if (falha === "nao_encontrada") {
    return (
      <div className="recrut">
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
          action={
            <Button
              variant="secondary"
              onClick={() => onNavegar({ tela: "lista", aba: "abertas" })}
            >
              Voltar para as vagas
            </Button>
          }
        />
      </div>
    );
  }
  if (falha === "erro") {
    return (
      <div className="recrut">
        <h1
          id={RECRUTAMENTO_TITULO_ID}
          tabIndex={-1}
          className="recrut__so-leitor"
        >
          Vaga
        </h1>
        <EmptyState
          title="Não deu para carregar a vaga"
          description="Pode ser a conexão. Seus candidatos continuam salvos."
          action={
            <Button
              variant="secondary"
              onClick={() => {
                setFalha(null);
                carregarVaga();
              }}
            >
              Tentar de novo
            </Button>
          }
        />
      </div>
    );
  }
  if (!d) {
    return (
      <div className="recrut" aria-busy="true">
        <div className="recrut-detalhe__topo">
          {voltar}
          <h1 id={RECRUTAMENTO_TITULO_ID} tabIndex={-1}>
            Vaga
          </h1>
        </div>
        <Esqueleto
          anunciar={false}
          rotulo="Carregando a vaga…"
          linhas={3}
          compacto
        />
      </div>
    );
  }

  const v = d.vaga;
  const rascunho = v.situacao === "rascunho";
  const publicada = v.situacao === "publicada";
  const selo = SELO_DA_SITUACAO[v.situacao];
  const ha = (iso: string) => {
    const n = diasDesde(iso);
    return n === 0 ? "hoje" : `há ${dias(n)}`;
  };
  const quando = rascunho
    ? `editada ${ha(v.atualizadoEm)}`
    : publicada
      ? `aberta ${ha(v.publicadaEm ?? v.atualizadoEm)}`
      : v.encerradaEm
        ? `encerrada ${ha(v.encerradaEm)}`
        : "encerrada";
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
    candidatos: { total: lista?.length ?? d.candidatos.total },
  };
  /** A mesma vaga com outra aba, vista, ordem ou etapa (troca no histórico). */
  const naVaga = (m: {
    aba?: AbaDaVaga;
    vista?: VistaDoFunil;
    ordem?: OrdemDoFunil;
    etapa?: EtapaDoFiltro | null;
    meta?: boolean;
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
        ...(m.meta ? { meta: true as const } : {}),
      },
      { substituir: true },
    );
  };
  const abrirFicha = (c: CandidaturaDoFunil) =>
    onNavegar({ tela: "candidato", vagaId: v.id, candidaturaId: c.id });
  const editar = (secao = 1) =>
    onNavegar({ tela: "editar", vagaId: v.id, secao });

  const cabecalho = (
    <div className="recrut-detalhe__cabecalho">
      <div className="recrut-detalhe__topo">
        {voltar}
        <div className="recrut-detalhe__titulo">
          <div className="recrut-detalhe__linha-titulo">
            <h1 id={RECRUTAMENTO_TITULO_ID} tabIndex={-1}>
              {v.titulo}
            </h1>
            <StatusBadge variant={selo.variante}>{selo.rotulo}</StatusBadge>
          </div>
          <p className="recrut__subtitulo" title={subtitulo}>
            {subtitulo}
          </p>
        </div>
      </div>
      <div className="recrut__acoes">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <IconButton
              label="Mais ações da vaga"
              icon={<IconeMaisAcoes tamanho={16} />}
            />
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            {publicada && link ? (
              <DropdownMenuItem
                icone={<IconeNovaAba tamanho={16} />}
                onSelect={() =>
                  window.open(link, "_blank", "noopener,noreferrer")
                }
              >
                Ver página pública
              </DropdownMenuItem>
            ) : null}
            {publicada ? (
              <DropdownMenuItem
                icone={<IconeLink tamanho={16} />}
                onSelect={() => void copiarLink()}
              >
                Copiar link da vaga
              </DropdownMenuItem>
            ) : null}
            {publicada && link ? (
              <DropdownMenuItem
                icone={<IconeQrCode tamanho={16} />}
                onSelect={() => setQr(true)}
              >
                QR Code e cartaz
              </DropdownMenuItem>
            ) : null}
            {publicada ? (
              <DropdownMenuItem
                icone={<IconeEnviarArquivo tamanho={16} />}
                onSelect={() => onNavegar({ tela: "importar", vagaId: v.id })}
              >
                Importar currículos
              </DropdownMenuItem>
            ) : null}
            {!rascunho && (lista?.length ?? d.candidatos.total) > 0 ? (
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
            {v.situacao === "encerrada" ? (
              <DropdownMenuItem
                icone={<IconeTentarDeNovo tamanho={16} />}
                onSelect={() => void reabrir()}
              >
                Reabrir vaga
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuSeparator />
            {publicada ? (
              <DropdownMenuItem
                icone={<IconeArquivar tamanho={16} />}
                onSelect={() => setEncerrar(true)}
              >
                Encerrar vaga
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuItem
              icone={<IconeRemover tamanho={16} />}
              onSelect={() => setExcluir(true)}
            >
              {rascunho ? "Excluir rascunho" : "Excluir vaga"}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {rascunho ? (
          <>
            <Button variant="secondary" onClick={() => editar()}>
              <IconeEditar tamanho={16} />
              Continuar editando
            </Button>
            <Button
              variant="primary"
              onClick={() => void publicarRascunho()}
              disabled={publicando}
              aria-busy={publicando}
            >
              {publicando ? "Publicando…" : "Publicar vaga"}
            </Button>
          </>
        ) : (
          <>
            <Button variant="secondary" onClick={() => editar()}>
              <IconeEditar tamanho={16} />
              Editar
            </Button>
            {publicada ? (
              <Button
                variant="secondary"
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
      </div>
    </div>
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
              rotulo: "Abrir vaga",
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
      <JanelaDeReprovar
        cliente={cliente}
        vagaId={v.id}
        vagaTitulo={v.titulo}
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
        vagaId={v.id}
        alvo={aprovar ? alvoDe(aprovar) : null}
        emAndamento={
          (lista ?? []).filter(
            (c) => c.id !== aprovar?.id && EM_ANDAMENTO.includes(c.etapa),
          ).length
        }
        vagaPublicada={publicada}
        jaContratado={!!aprovar?.colaboradorId}
        onFechar={() => setAprovar(null)}
        onFeito={(r) => {
          const c = aprovar!;
          setAprovar(null);
          setSelecao(new Set());
          if (r.contratar) {
            onNavegar({ tela: "contratar", vagaId: v.id, candidaturaId: c.id });
            return;
          }
          const partes = [
            r.reprovadas > 0
              ? `${candidatos(r.reprovadas)} ${r.reprovadas === 1 ? "foi" : "foram"} para Reprovados.`
              : null,
            r.vagaEncerrada ? "Vaga encerrada." : null,
          ].filter(Boolean);
          avisar(`${nomeCompleto(c)} foi para Aprovados`, {
            ...(partes.length ? { texto: partes.join(" ") } : {}),
          });
          carregarFunil();
          if (r.vagaEncerrada) carregarVaga();
        }}
      />
      <JanelaDeFiltros
        aberta={filtrando}
        aplicados={filtros}
        base={filtrarDoFunil(lista ?? [], busca, SEM_FILTRO, etapaFiltrada)}
        contar={contar}
        onAplicar={setFiltros}
        onFechar={() => setFiltrando(false)}
      />
    </>
  );

  const total = lista?.length ?? 0;
  const abas = (
    <TabsList label="Seções da vaga" className="recrut__abas">
      <TabsTrigger
        id="vaga-aba-candidatos"
        selected={aba === "candidatos"}
        controls="vaga-painel"
        onClick={() => naVaga({ aba: "candidatos" })}
      >
        Candidatos
        {!rascunho && lista ? (
          <span className="recrut__contagem-aba">{total}</span>
        ) : null}
      </TabsTrigger>
      {!rascunho ? (
        <TabsTrigger
          id="vaga-aba-indicadores"
          selected={aba === "indicadores"}
          controls="vaga-painel"
          onClick={() => naVaga({ aba: "indicadores" })}
        >
          Indicadores
        </TabsTrigger>
      ) : null}
      <TabsTrigger
        id="vaga-aba-sobre"
        selected={aba === "sobre"}
        controls="vaga-painel"
        onClick={() => naVaga({ aba: "sobre" })}
      >
        Sobre a vaga
      </TabsTrigger>
    </TabsList>
  );

  if (aba === "indicadores" && !rascunho) {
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
            publicadaEm={v.publicadaEm}
            onExportarCandidatos={() => void exportarCandidatos()}
            onVerEtapa={(etapa) =>
              naVaga({ aba: "candidatos", vista: "lista", etapa })
            }
            onAbrirQuadro={() =>
              naVaga({ aba: "candidatos", vista: "quadro", etapa: null })
            }
            onDefinirMeta={() => naVaga({ aba: "sobre", meta: true })}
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
    return (
      <div className="recrut">
        {cabecalho}
        {abas}
        <div id="vaga-painel" role="tabpanel" aria-labelledby="vaga-aba-sobre">
          <SobreAVaga
            d={d}
            link={link}
            cliente={cliente}
            abrirMeta={abrirMeta}
            onEditar={editar}
            onCopiar={() => void copiarLink()}
            onMetaSalva={carregarVaga}
            onMetaFechada={() => {
              if (abrirMeta) naVaga({});
            }}
          />
        </div>
        {janelas}
      </div>
    );
  }

  // ------------------------------------------------------- aba Candidatos

  if (rascunho) {
    return (
      <div className="recrut">
        {cabecalho}
        {abas}
        <div
          id="vaga-painel"
          role="tabpanel"
          aria-labelledby="vaga-aba-candidatos"
          className="recrut-detalhe__rascunho"
        >
          <span className="recrut-detalhe__rascunho-icone" aria-hidden="true">
            <IconeEditar tamanho={22} />
          </span>
          <h2>Esta vaga ainda é um rascunho</h2>
          <p className="recrut__mudo">
            Depois de publicar, a vaga ganha link próprio e os candidatos
            aparecem aqui, por etapa.
          </p>
          <div className="recrut__acoes">
            <Button variant="secondary" onClick={() => editar()}>
              Continuar editando
            </Button>
            <Button
              variant="primary"
              onClick={() => void publicarRascunho()}
              disabled={publicando}
              aria-busy={publicando}
            >
              {publicando ? "Publicando…" : "Publicar vaga"}
            </Button>
          </div>
        </div>
        {janelas}
      </div>
    );
  }

  const semCandidatos = lista !== null && lista.length === 0;
  const etapaDoChip = etapaFiltrada ? NOME_DA_ETAPA[etapaFiltrada] : null;
  const ordemAtual =
    ORDENS_DO_FUNIL.find((o) => o.valor === ordem) ?? ORDENS_DO_FUNIL[0]!;

  const barraDeFerramentas = (
    <div className="recrut__filtros">
      <label className="recrut__busca recrut-detalhe__busca">
        <span className="recrut__so-leitor">Buscar candidato</span>
        <IconeBuscar tamanho={16} />
        <input
          type="search"
          placeholder="Buscar candidato"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
        />
      </label>
      {!semCandidatos ? (
        <>
          <Button
            variant="secondary"
            onClick={() => setFiltrando(true)}
            disabled={lista === null}
          >
            <IconeFiltrar tamanho={16} />
            Filtrar
            {nFiltros > 0 ? (
              <span className="recrut__contagem-aba">{nFiltros}</span>
            ) : null}
          </Button>
          {etapaDoChip ? (
            <span className="recrut__chip-filtro">
              Só {etapaDoChip}
              <button
                type="button"
                aria-label="Mostrar todas as etapas"
                onClick={() => naVaga({ etapa: null })}
              >
                <IconeFechar tamanho={14} />
              </button>
            </span>
          ) : null}
          {nFiltros > 0 ? (
            <Button variant="subtle" onClick={() => setFiltros(SEM_FILTRO)}>
              Limpar filtros
            </Button>
          ) : null}
        </>
      ) : null}
      <span className="recrut__empurrar" />
      {!semCandidatos ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className="recrut-detalhe__ordenar">
              <span className="recrut__mudo">Ordenar:</span>{" "}
              <strong>{ordemAtual.rotulo}</strong>
              <IconeAbrir tamanho={14} />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            {ORDENS_DO_FUNIL.map((o) => (
              <DropdownMenuItem
                key={o.valor}
                icone={
                  o.valor === ordem ? <IconeVisto tamanho={14} /> : undefined
                }
                onSelect={() => naVaga({ ordem: o.valor })}
              >
                {o.rotulo}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
      <div className="recrut__escolhas" role="radiogroup" aria-label="Ver como">
        {(["quadro", "lista"] as const).map((vi) => (
          <button
            key={vi}
            type="button"
            role="radio"
            className="recrut__chip"
            aria-checked={vista === vi}
            aria-pressed={vista === vi}
            onClick={() => naVaga({ aba: "candidatos", vista: vi })}
          >
            {vi === "quadro" ? "Quadro" : "Lista"}
          </button>
        ))}
      </div>
    </div>
  );

  const termo = busca.trim();
  const temFiltro = nFiltros > 0 || !!etapaFiltrada;
  const semResultado =
    lista !== null && !semCandidatos && filtrados.length === 0 ? (
      <div className="recrut-detalhe__sem-resultado" role="status">
        <IconeBuscar tamanho={16} />
        <span>
          {termo
            ? `Nenhum candidato para “${termo}”${temFiltro ? " com esses filtros" : ""}.`
            : "Nenhum candidato com esses filtros."}{" "}
          Busque por nome, e-mail, cargo ou cidade.
        </span>
        <Button
          variant="secondary"
          onClick={() => {
            setBusca("");
            setFiltros(SEM_FILTRO);
            if (etapaFiltrada) naVaga({ etapa: null });
          }}
        >
          {termo && temFiltro
            ? "Limpar busca e filtros"
            : termo
              ? "Limpar busca"
              : "Limpar filtros"}
        </Button>
      </div>
    ) : null;

  const cartaoVazio = (
    <div className="recrut-detalhe__vazio">
      <p className="recrut-detalhe__vazio-titulo">
        {publicada ? "Nenhum candidato ainda" : "Nenhum candidato nesta vaga"}
      </p>
      <p className="recrut__mudo">
        {publicada
          ? "Compartilhe o link onde seu público está. Também dá para trazer pessoas do Banco de talentos."
          : "Esta vaga terminou sem candidatos. Reabra para voltar a receber currículos."}
      </p>
      <div className="recrut__acoes" style={{ justifyContent: "center" }}>
        <Button
          variant="secondary"
          onClick={() => onNavegar({ tela: "banco" })}
        >
          Buscar no Banco de talentos
        </Button>
        {publicada ? (
          <Button variant="primary" onClick={() => void copiarLink()}>
            <IconeCopiar tamanho={16} />
            Copiar link
          </Button>
        ) : null}
      </div>
    </div>
  );

  let conteudo: ReactNode;
  if (falhaDoFunil && lista === null) {
    conteudo = (
      <EmptyState
        headingLevel={2}
        title="Não deu para carregar os candidatos"
        description="Pode ser a conexão. Nada foi perdido."
        action={
          <Button variant="secondary" onClick={carregarFunil}>
            Tentar de novo
          </Button>
        }
      />
    );
  } else if (lista === null) {
    conteudo = (
      <Esqueleto
        anunciar={false}
        rotulo="Carregando candidatos…"
        linhas={3}
        compacto
      />
    );
  } else if (vista === "quadro") {
    conteudo = (
      <div className="recrut-detalhe__quadro-moldura">
        <p id="funil-instrucoes" className="recrut__so-leitor">
          Para mudar de etapa sem arrastar, use a vista em lista.
        </p>
        <div className="recrut__quadro" data-vazio={semCandidatos || undefined}>
          {ETAPAS.filter((e) => !etapaFiltrada || e === etapaFiltrada).map(
            (etapa) => {
              const cards = porEtapa[etapa];
              const limite = mostrar[etapa] ?? POR_COLUNA;
              const movendo = (lista ?? []).find((x) => x.id === arrastando);
              const alvo =
                colunaAlvo === etapa && !!movendo && movendo.etapa !== etapa;
              return (
                <section
                  key={etapa}
                  className="recrut__coluna"
                  aria-label={`${NOME_DA_ETAPA[etapa]}: ${cards.length}`}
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
                    if (c && c.etapa !== etapa) levar([c], etapa);
                  }}
                >
                  <h3>
                    <span className="recrut__ponto" data-etapa={etapa} />
                    <span>{NOME_DA_ETAPA[etapa]}</span>
                    <span className="recrut__contagem-aba">{cards.length}</span>
                  </h3>
                  {cards.slice(0, limite).map((c) => {
                    const linha = linhaDoCandidato(c);
                    return (
                      <article
                        key={c.id}
                        className="recrut__card"
                        draggable={!c.colaboradorId}
                        data-arrastando={arrastando === c.id || undefined}
                        aria-describedby="funil-instrucoes"
                        onClick={() => abrirFicha(c)}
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
                        <div className="recrut__card-topo">
                          <Iniciais c={c} />
                          <div className="recrut__card-texto">
                            <span className="recrut__card-linha-nome">
                              <button
                                type="button"
                                className="recrut__link recrut__card-nome"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  abrirFicha(c);
                                }}
                              >
                                {nomeCompleto(c)}
                              </button>
                              {ehNovo(c) ? <PontoNovo /> : null}
                            </span>
                            {c.colaboradorId ? (
                              <StatusBadge variant="success">
                                Contratado
                              </StatusBadge>
                            ) : null}
                            <span className="recrut__card-meta">
                              {linha || "Sem cargo informado"}
                            </span>
                          </div>
                        </div>
                        <div className="recrut__card-rodape">
                          <IconeRelogio tamanho={13} />
                          <span title={dataCurta(c.criadoEm)}>
                            {haQuanto(c.criadoEm)}
                          </span>
                        </div>
                      </article>
                    );
                  })}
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
                  {alvo ? (
                    <div className="recrut__soltar-aqui">
                      Soltar para mover para {NOME_DA_ETAPA[etapa]}
                    </div>
                  ) : null}
                </section>
              );
            },
          )}
        </div>
        {semCandidatos ? (
          <div className="recrut-detalhe__vazio-sobre">{cartaoVazio}</div>
        ) : null}
      </div>
    );
  } else if (semCandidatos) {
    conteudo = <div className="recrut__cartao">{cartaoVazio}</div>;
  } else {
    const visiveis = filtrados.slice(0, naLista);
    const nMarcados = filtrados.filter((c) => selecao.has(c.id)).length;
    // "Marcar todos" vale só para quem está na tela (as linhas já mostradas).
    const todos =
      visiveis.length > 0 && visiveis.every((c) => selecao.has(c.id));
    const alguns = !todos && visiveis.some((c) => selecao.has(c.id));
    conteudo =
      filtrados.length === 0 ? null : (
        <div className="recrut__cartao recrut__rolagem">
          <table className="recrut__tabela recrut-detalhe__lista">
            <thead>
              <tr>
                <th scope="col" style={{ width: 40 }}>
                  <input
                    type="checkbox"
                    aria-label={todos ? "Desmarcar todos" : "Marcar todos"}
                    checked={todos}
                    ref={(el) => {
                      if (el) el.indeterminate = alguns;
                    }}
                    onChange={() =>
                      setSelecao(
                        todos ? new Set() : new Set(visiveis.map((c) => c.id)),
                      )
                    }
                  />
                </th>
                <th scope="col">Candidato</th>
                <th scope="col">Etapa</th>
                <th scope="col">Inscrição</th>
              </tr>
            </thead>
            <tbody>
              {visiveis.map((c, i) => {
                const linha = linhaDoCandidato(c);
                return (
                  <tr
                    key={c.id}
                    className={
                      selecao.has(c.id)
                        ? "recrut-banco__linha--marcada"
                        : undefined
                    }
                    onClick={() => abrirFicha(c)}
                  >
                    <td onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        aria-label={`Selecionar ${nomeCompleto(c)}`}
                        checked={selecao.has(c.id)}
                        onClick={(e) => {
                          e.preventDefault();
                          marcar(i, e.shiftKey, visiveis);
                        }}
                        onChange={() => undefined}
                      />
                    </td>
                    <td>
                      <div className="recrut__card-topo">
                        <Iniciais c={c} />
                        <div className="recrut__card-texto">
                          <span className="recrut__card-linha-nome">
                            <button
                              type="button"
                              className="recrut__link recrut__card-nome"
                              onClick={(e) => {
                                e.stopPropagation();
                                abrirFicha(c);
                              }}
                            >
                              {nomeCompleto(c)}
                            </button>
                            {ehNovo(c) ? <PontoNovo /> : null}
                            {c.colaboradorId ? (
                              <StatusBadge variant="success">
                                Contratado
                              </StatusBadge>
                            ) : null}
                          </span>
                          <span className="recrut__card-meta">
                            {linha || "Sem cargo informado"}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td onClick={(e) => e.stopPropagation()}>
                      {c.colaboradorId ? (
                        <span className="recrut-detalhe__etapa">
                          <span
                            className="recrut__ponto"
                            data-etapa={c.etapa}
                          />
                          {NOME_DA_ETAPA[c.etapa]}
                        </span>
                      ) : (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button
                              type="button"
                              className="recrut-detalhe__etapa recrut-detalhe__etapa--menu"
                              aria-label={`Etapa de ${nomeCompleto(c)}: ${NOME_DA_ETAPA[c.etapa]}. Mudar etapa`}
                            >
                              <span
                                className="recrut__ponto"
                                data-etapa={c.etapa}
                              />
                              {NOME_DA_ETAPA[c.etapa]}
                              <IconeAbrir tamanho={12} />
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent>
                            <p className="recrut__menu-rotulo">Mover para</p>
                            {ETAPAS.map((e) => (
                              <DropdownMenuItem
                                key={e}
                                disabled={e === c.etapa}
                                icone={
                                  <span
                                    className="recrut__ponto"
                                    data-etapa={e}
                                  />
                                }
                                onSelect={() => levar([c], e)}
                              >
                                {NOME_DA_ETAPA[e]}
                              </DropdownMenuItem>
                            ))}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      )}
                    </td>
                    <td>
                      <span
                        className="recrut-detalhe__quando"
                        title={dataCurta(c.criadoEm)}
                      >
                        <IconeRelogio tamanho={13} />
                        {haQuanto(c.criadoEm)}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {filtrados.length > visiveis.length ? (
            <button
              type="button"
              className="recrut-detalhe__mostrar-mais"
              onClick={() => setNaLista((n) => n + POR_PAGINA_DA_LISTA)}
            >
              Mostrar mais{" "}
              {Math.min(
                POR_PAGINA_DA_LISTA,
                filtrados.length - visiveis.length,
              )}{" "}
              de {filtrados.length - visiveis.length}
            </button>
          ) : null}
          {nMarcados > 0 ? (
            <BarraDosSelecionados
              n={nMarcados}
              publicada={publicada}
              onMover={(etapa) => {
                const marcados = filtrados.filter((c) => selecao.has(c.id));
                if (
                  etapa !== "reprovados" &&
                  !(etapa === "aprovados" && marcados.length === 1)
                )
                  setSelecao(new Set());
                levar(marcados, etapa);
              }}
              onPesquisa={() =>
                setPesquisa(
                  filtrados.filter((c) => selecao.has(c.id)).map(alvoDe),
                )
              }
              onOutraVaga={() =>
                setOutraVaga(
                  filtrados
                    .filter((c) => selecao.has(c.id))
                    .map((c) => c.talentoId),
                )
              }
              onReprovar={() => {
                const alvo = filtrados.filter(
                  (c) =>
                    selecao.has(c.id) &&
                    c.etapa !== "reprovados" &&
                    !c.colaboradorId,
                );
                if (alvo.length) setReprovar(alvo.map(alvoDe));
                else avisar("Todos os selecionados já estão em Reprovados.");
              }}
              onLimpar={() => setSelecao(new Set())}
            />
          ) : null}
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
        {barraDeFerramentas}
        {semResultado}
        {conteudo}
        <p className="recrut__so-leitor" aria-live="polite">
          {anuncio}
        </p>
      </div>
      {janelas}
    </div>
  );
}

/** R-13 — a barra dos selecionados, flutuando no pé da tela (só na lista). */
function BarraDosSelecionados({
  n,
  publicada,
  onMover,
  onPesquisa,
  onOutraVaga,
  onReprovar,
  onLimpar,
}: {
  readonly n: number;
  readonly publicada: boolean;
  readonly onMover: (etapa: Etapa) => void;
  readonly onPesquisa: () => void;
  readonly onOutraVaga: () => void;
  readonly onReprovar: () => void;
  readonly onLimpar: () => void;
}) {
  return (
    <div
      className="recrut__barra-lote recrut__barra-lote--flutuante"
      role="toolbar"
      aria-label="Ações para os selecionados"
    >
      <strong aria-live="polite">{selecionados(n)}</strong>
      <span className="recrut__barra-divisor" aria-hidden="true" />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="subtle">
            <IconeAvancar tamanho={16} />
            Mover para
            <IconeAbrir tamanho={12} />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          {ETAPAS.map((e) => (
            <DropdownMenuItem
              key={e}
              icone={<span className="recrut__ponto" data-etapa={e} />}
              onSelect={() => onMover(e)}
            >
              {NOME_DA_ETAPA[e]}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      {/* D-42 — pesquisa só sai com a vaga aberta. */}
      {publicada ? (
        <Button variant="subtle" onClick={onPesquisa}>
          <IconeEnviar tamanho={16} />
          Enviar pesquisa
        </Button>
      ) : null}
      <Button variant="subtle" onClick={onOutraVaga}>
        <IconeMaleta tamanho={16} />
        Adicionar a outra vaga
      </Button>
      <Button variant="subtle" className="recrut__perigo" onClick={onReprovar}>
        <IconeReprovado tamanho={16} />
        Reprovar
      </Button>
      <IconButton
        label="Limpar seleção"
        title="Limpar seleção (Esc)"
        variant="subtle"
        icon={<IconeFechar tamanho={14} />}
        onClick={onLimpar}
      />
    </div>
  );
}

/** R-12 — a aba Sobre a vaga: duas colunas de cartões, cada um com "Editar". */
function SobreAVaga({
  d,
  link,
  cliente,
  abrirMeta,
  onEditar,
  onCopiar,
  onMetaSalva,
  onMetaFechada,
}: {
  readonly d: Detalhe;
  readonly link: string | null;
  readonly cliente: ClienteDoRecrutamento;
  readonly abrirMeta: boolean;
  readonly onEditar: (secao: number) => void;
  readonly onCopiar: () => void;
  readonly onMetaSalva: () => void;
  readonly onMetaFechada: () => void;
}) {
  const v = d.vaga;
  const cartao = (
    titulo: string,
    secao: number | null,
    conteudo: ReactNode,
    subtitulo?: string,
  ) => (
    <section className="recrut__revisao-cartao" aria-label={titulo}>
      <header>
        <div>
          <h2>{titulo}</h2>
          {subtitulo ? <p className="recrut__mudo">{subtitulo}</p> : null}
        </div>
        {secao !== null ? (
          <Button
            variant="secondary"
            aria-label={`Editar ${titulo.toLowerCase()}`}
            onClick={() => onEditar(secao)}
          >
            <IconeEditar tamanho={14} />
            Editar
          </Button>
        ) : null}
      </header>
      {conteudo}
    </section>
  );
  const vazio = (texto: string, secao: number) => (
    <p className="recrut__mudo" style={{ margin: 0 }}>
      {texto}{" "}
      <button
        type="button"
        className="recrut__link"
        onClick={() => onEditar(secao)}
      >
        Preencher
      </button>
    </p>
  );
  const itens = (l: readonly string[]) => (
    <ul className="recrut__itens">
      {l.map((x, i) => (
        <li key={i}>{x}</li>
      ))}
    </ul>
  );
  const subtitulo = (t: string, conteudo: ReactNode) => (
    <div className="recrut__bloco">
      <h3>{t}</h3>
      {conteudo}
    </div>
  );
  const semRequisitos =
    v.requisitosObrigatorios.length === 0 &&
    v.requisitosDesejaveis.length === 0 &&
    !v.formacaoMinima?.trim();
  const dados: { rotulo: string; valor: ReactNode }[] = [
    { rotulo: "Área", valor: AREAS[v.area ?? ""] ?? "Não informada" },
    { rotulo: "Nível", valor: NIVEIS[v.nivel ?? ""] ?? "Não informado" },
    {
      rotulo: "Modelo",
      valor:
        (v.modeloTrabalho === "outro"
          ? v.modeloTrabalhoOutro
          : MODELOS[v.modeloTrabalho]) || "Não informado",
    },
    {
      rotulo: "Contrato",
      valor:
        (v.regime === "outro" ? v.regimeOutro : REGIMES[v.regime]) ||
        "Não informado",
    },
    {
      rotulo: "Cidade",
      valor: [v.cidade, v.uf].filter(Boolean).join(", ") || "Não informada",
    },
    {
      rotulo: "Faixa salarial",
      valor:
        v.salarioMinimo === null && v.salarioMaximo === null
          ? "Não informada"
          : faixaSalarial(v.salarioMinimo, v.salarioMaximo),
    },
    {
      rotulo: "Mostrar salário",
      valor: v.mostrarSalario ? "Sim" : "Não, só o RH vê",
    },
    {
      rotulo: "Meta para fechar",
      valor: (
        <MetaParaFechar
          cliente={cliente}
          vagaId={v.id}
          meta={v.metaDias}
          abrirAoMontar={abrirMeta}
          onSalvou={() => {
            onMetaSalva();
            onMetaFechada();
          }}
          onFechou={onMetaFechada}
        />
      ),
    },
  ];
  const divulgacao =
    v.situacao === "publicada"
      ? v.publicadaEm
        ? `Publicada em ${dataCurta(v.publicadaEm)}`
        : "Publicada"
      : v.situacao === "encerrada"
        ? `Encerrada${v.encerradaEm ? ` em ${dataCurta(v.encerradaEm)}` : ""}`
        : "Ainda não publicada";
  return (
    <div className="recrut-detalhe__sobre">
      <div className="recrut-detalhe__sobre-coluna">
        {cartao(
          "Descrição",
          2,
          <>
            {v.descricao?.trim() ? (
              <TextoFormatado texto={v.descricao} />
            ) : (
              vazio("Sem descrição.", 2)
            )}
            {v.responsabilidades.length > 0
              ? subtitulo("Responsabilidades", itens(v.responsabilidades))
              : null}
          </>,
        )}
        {cartao(
          "Requisitos",
          2,
          semRequisitos ? (
            vazio("Sem requisitos cadastrados.", 2)
          ) : (
            <>
              {v.requisitosObrigatorios.length > 0
                ? subtitulo("Obrigatórios", itens(v.requisitosObrigatorios))
                : null}
              {v.requisitosDesejaveis.length > 0
                ? subtitulo("Desejáveis", itens(v.requisitosDesejaveis))
                : null}
              {v.formacaoMinima?.trim()
                ? subtitulo(
                    "Formação mínima",
                    <p style={{ margin: 0 }}>{v.formacaoMinima.trim()}</p>,
                  )
                : null}
            </>
          ),
        )}
        {cartao(
          "Perfil ideal",
          4,
          <>
            {v.perfilDesejado?.trim() ? (
              <p style={{ margin: 0, whiteSpace: "pre-line" }}>
                {v.perfilDesejado}
              </p>
            ) : (
              vazio("Sem perfil ideal.", 4)
            )}
            {v.competencias.length > 0 ? (
              <ul className="recrut__pilulas">
                {v.competencias.map((c) => (
                  <li key={c.nome} title={c.indicador || undefined}>
                    {c.nome}
                  </li>
                ))}
              </ul>
            ) : null}
          </>,
          "Só o RH vê.",
        )}
      </div>
      <div className="recrut-detalhe__sobre-coluna">
        {cartao(
          "Dados da vaga",
          1,
          <dl className="recrut-detalhe__dados">
            {dados.map((x) => (
              <div key={x.rotulo}>
                <dt>{x.rotulo}</dt>
                <dd>{x.valor}</dd>
              </div>
            ))}
          </dl>,
        )}
        {cartao(
          "Benefícios",
          3,
          v.beneficios.length
            ? itens(v.beneficios.map((b) => b.nome))
            : vazio("Nenhum benefício informado.", 3),
        )}
        {cartao(
          "Divulgação",
          null,
          <>
            <ul className="recrut-detalhe__divulgacao">
              <li data-ativa={v.situacao === "publicada" || undefined}>
                <IconeSucesso tamanho={17} />
                <span>
                  Página de carreiras
                  {v.situacao === "encerrada" ? " · saiu ao encerrar" : ""}
                </span>
              </li>
            </ul>
            {link && v.situacao === "publicada" ? (
              <div className="recrut-detalhe__link">
                <IconeLink tamanho={15} />
                <span title={link}>{link.replace(/^https?:\/\//, "")}</span>
                <button
                  type="button"
                  className="recrut__link"
                  onClick={onCopiar}
                >
                  Copiar
                </button>
              </div>
            ) : null}
          </>,
          divulgacao,
        )}
      </div>
    </div>
  );
}

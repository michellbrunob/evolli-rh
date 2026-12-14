/**
 * T229 — R-02/R-03: a lista de vagas. Resumo (abertas, para triar, tempo
 * até contratar), abas Abertas, Rascunhos e Encerradas com contador e a aba
 * na URL, busca sem acento, filtros, ordenação e o menu de ações por vaga.
 * Sem vaga nenhuma: o convite para abrir a primeira.
 *
 * T231 — R-105 (colunas por aba), R-111 (ordem padrão "mais candidatos
 * novos"; datas da aba), R-112 (gaveta "Filtrar vagas" com vários valores,
 * "Ver N vagas" e chips removíveis) e R-113 (subtextos do resumo, dicas por
 * aba e "Ver página pública" no menu).
 *
 * T232 — pente fino contra a referência: topo só com Página de carreiras e
 * Nova vaga (nenhum botão no convite inicial); resumo numa faixa de três;
 * contador em pílula nas abas; um chip por grupo de filtro; ordens de cada
 * aba à direita; colunas de rascunhos ("Falta preencher", "Editado",
 * Continuar) e de encerradas ("Quem foi contratado", "Tempo até contratar");
 * linha inteira clicável; menu com a descrição das ações; estados vazios com
 * ação; dica de cada aba e 15 vagas por página. Sem IA: "Nova vaga" vai
 * direto ao formulário (o único caminho).
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import type { MouseEvent, ReactNode } from "react";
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
  Sheet,
  TabsList,
  TabsTrigger,
} from "../../ui";
import {
  IconeBuscar,
  IconeCopiar,
  IconeEditar,
  IconeEquipe,
  IconeFechar,
  IconeFiltrar,
  IconeInformacao,
  IconeLink,
  IconeMais,
  IconeMaisAcoes,
  IconeMaleta,
  IconeNovaAba,
  IconeRemover,
  IconeRepetir,
  IconeTempo,
  IconeVer,
  IconeArquivar,
  IconeTentarDeNovo,
} from "../../ui/icones";
import type {
  ClienteDoRecrutamento,
  ItemDaListaDeVagas,
  ListaDeVagas as Lista,
} from "../../api/recrutamentoClient";
import { plural } from "../../format/plural";
import {
  AREAS,
  candidatos,
  dataCurta,
  dias,
  diasAteContratar,
  diasDesde,
  ETAPAS,
  faixaSalarial,
  FILTROS_VAZIOS,
  filtrarVagas,
  fracaoDoRascunho,
  MODELOS,
  NIVEIS,
  NOME_DA_ETAPA,
  ORDENS_DA_ABA,
  ordemDaAba,
  progressoDoRascunho,
  quandoFoiEditado,
  quantosFiltros,
  REGIMES,
  vagas as qtdVagas,
  type FiltrosDasVagas,
  type GrupoDoFiltroDeVagas,
  type OrdemDasVagas,
} from "./regrasDoRecrutamento";
import type { AbaDaLista, RotaDeRecrutamento } from "./rotasDeRecrutamento";
import type { OpcoesDaNavegacaoDeRecrutamento } from "./RecrutamentoModulo";
import {
  JanelaDeDuplicar,
  JanelaDeEncerrar,
  JanelaDeExcluirVaga,
} from "./JanelasDaVaga";
import { PaginacaoMostrando } from "./PaginacaoMostrando";
import { enderecoDaVaga, linkCompleto } from "./rotasDeRecrutamento";
import { useAvisar } from "../pesquisas/avisos";
import { RECRUTAMENTO_TITULO_ID } from "./rotasDeRecrutamento";
import "./RecrutamentoVagas.css";
import { Esqueleto } from "../../ui/movimento";

/** T232 — vagas por página (como a referência). */
export const VAGAS_POR_PAGINA = 15;

const SITUACAO_DA_ABA: Readonly<
  Record<AbaDaLista, ItemDaListaDeVagas["situacao"]>
> = {
  abertas: "publicada",
  rascunhos: "rascunho",
  encerradas: "encerrada",
};

const ROTULO_DA_ABA: Readonly<Record<AbaDaLista, string>> = {
  abertas: "Abertas",
  rascunhos: "Rascunhos",
  encerradas: "Encerradas",
};

/** T232 — o nome de cada ordem; "recentes" muda com a data da aba. */
function rotuloDaOrdem(aba: AbaDaLista, ordem: OrdemDasVagas): string {
  switch (ordem) {
    case "novos":
      return "Mais candidatos novos";
    case "candidatos":
      return "Mais candidatos";
    case "antigas":
      return "Abertas há mais tempo";
    case "titulo":
      return "Título (A–Z)";
    default:
      return aba === "rascunhos"
        ? "Editadas por último"
        : aba === "encerradas"
          ? "Encerradas por último"
          : "Mais recentes";
  }
}

/** R-112 — os grupos da gaveta, na ordem da tela (chip com nome curto). */
const GRUPOS: readonly {
  grupo: GrupoDoFiltroDeVagas;
  rotulo: string;
  chip: string;
  opcoes: Readonly<Record<string, string>>;
  valorDe: (v: ItemDaListaDeVagas) => string | null;
}[] = [
  {
    grupo: "area",
    rotulo: "Área",
    chip: "Área",
    opcoes: AREAS,
    valorDe: (v) => v.area,
  },
  {
    grupo: "modelo",
    rotulo: "Modelo de trabalho",
    chip: "Modelo",
    opcoes: MODELOS,
    valorDe: (v) => v.modeloTrabalho,
  },
  {
    grupo: "regime",
    rotulo: "Contrato",
    chip: "Contrato",
    opcoes: REGIMES,
    valorDe: (v) => v.regime,
  },
  {
    grupo: "nivel",
    rotulo: "Nível",
    chip: "Nível",
    opcoes: NIVEIS,
    valorDe: (v) => v.nivel,
  },
];

const DICA_DA_ABA: Readonly<Record<AbaDaLista, string>> = {
  abertas:
    "“Para triar” conta quem está em Inscritos. Clique na vaga para ver os candidatos; Editar, Duplicar, Copiar link e Encerrar ficam no menu de ações.",
  rascunhos:
    "O rascunho não aparece para os candidatos. Ao publicar, a vaga ganha as etapas do processo e o link próprio.",
  encerradas:
    "Vagas encerradas guardam candidatos, indicadores e histórico. Pelo menu de ações dá para duplicar ou reabrir.",
};

const modeloDe = (v: ItemDaListaDeVagas) =>
  v.modeloTrabalho === "outro" && v.modeloTrabalhoOutro
    ? v.modeloTrabalhoOutro
    : (MODELOS[v.modeloTrabalho] ?? v.modeloTrabalho);
const contratoDe = (v: ItemDaListaDeVagas) =>
  v.regime === "outro" && v.regimeOutro
    ? v.regimeOutro
    : (REGIMES[v.regime] ?? v.regime);
/** "Área · Nível" (ou "Sem área definida"), embaixo do título. */
const linhaDaVaga = (v: ItemDaListaDeVagas) =>
  [AREAS[v.area ?? ""], NIVEIS[v.nivel ?? ""]].filter(Boolean).join(" · ") ||
  "Sem área definida";
const contratou = (v: ItemDaListaDeVagas) =>
  Boolean(v.contratado) || (v.candidatos.etapas.aprovados ?? 0) > 0;
const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
/** Cliques no menu (portal) e nos botões da linha não abrem a vaga. */
const naoAbrir = (e: MouseEvent) => e.stopPropagation();

export function ListaDeVagas({
  cliente,
  aba,
  onNavegar,
}: {
  readonly cliente: ClienteDoRecrutamento;
  readonly aba: AbaDaLista;
  readonly onNavegar: (
    rota: RotaDeRecrutamento,
    opcoes?: OpcoesDaNavegacaoDeRecrutamento,
  ) => void;
}) {
  const avisar = useAvisar();
  const onAviso = (titulo: string, tom?: "erro") =>
    avisar(titulo, tom ? { tom } : undefined);
  const [dados, setDados] = useState<Lista | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [tentando, setTentando] = useState(false);
  const [filtros, setFiltros] = useState<FiltrosDasVagas>(FILTROS_VAZIOS);
  const [ordemEscolhida, setOrdem] = useState<OrdemDasVagas>("novos");
  const [pagina, setPagina] = useState(1);
  const [gaveta, setGaveta] = useState(false);
  const [encerrar, setEncerrar] = useState<ItemDaListaDeVagas | null>(null);
  const [duplicar, setDuplicar] = useState<ItemDaListaDeVagas | null>(null);
  const [excluir, setExcluir] = useState<ItemDaListaDeVagas | null>(null);

  const carregar = useCallback(() => {
    setTentando(true);
    cliente
      .listarVagas()
      .then((d) => {
        setDados(d);
        setFalhou(false);
      })
      .catch(() => setFalhou(true))
      .finally(() => setTentando(false));
  }, [cliente]);
  useEffect(carregar, [carregar]);

  const situacao = SITUACAO_DA_ABA[aba];
  const ordem = ordemDaAba(situacao, ordemEscolhida);
  const daAbaSemFiltro = useMemo(
    () => (dados?.vagas ?? []).filter((v) => v.situacao === situacao),
    [dados, situacao],
  );
  const daAba = useMemo(
    () => filtrarVagas(daAbaSemFiltro, filtros, ordem),
    [daAbaSemFiltro, filtros, ordem],
  );
  // Volta à primeira página quando a lista muda de recorte.
  useEffect(() => setPagina(1), [aba, filtros, ordem]);
  const paginas = Math.max(1, Math.ceil(daAba.length / VAGAS_POR_PAGINA));
  const paginaAtual = Math.min(pagina, paginas);
  const visiveis = daAba.slice(
    (paginaAtual - 1) * VAGAS_POR_PAGINA,
    paginaAtual * VAGAS_POR_PAGINA,
  );
  const contagem = (a: AbaDaLista) =>
    (dados?.vagas ?? []).filter((v) => v.situacao === SITUACAO_DA_ABA[a])
      .length;
  const nFiltros = quantosFiltros(filtros);

  const linkDa = (v: ItemDaListaDeVagas) =>
    dados?.carreiras && v.codigo && v.slug
      ? linkCompleto(enderecoDaVaga(dados.carreiras.slug, v.codigo, v.slug))
      : null;
  const semLink = () =>
    onAviso(
      "A vaga ainda não tem link. Configure a página de carreiras para gerar o endereço.",
      "erro",
    );

  async function reabrir(v: ItemDaListaDeVagas) {
    try {
      await cliente.reabrir(v.id);
      onAviso(`${v.titulo} reaberta. Ela volta a receber candidatos.`);
      carregar();
    } catch {
      onAviso("Não foi possível reabrir a vaga. Tente de novo.", "erro");
    }
  }

  async function copiarLink(v: ItemDaListaDeVagas) {
    const link = linkDa(v);
    if (!link) return semLink();
    try {
      await navigator.clipboard.writeText(link);
      onAviso("Link da vaga copiado.");
    } catch {
      onAviso(
        "O link não foi copiado. Abra a página pública e copie o endereço do navegador.",
        "erro",
      );
    }
  }

  function verPublica(v: ItemDaListaDeVagas) {
    const link = linkDa(v);
    if (!link) return semLink();
    window.open(link, "_blank", "noopener,noreferrer");
  }

  const novaVaga = () => onNavegar({ tela: "novaVaga" });
  const vazio = dados !== null && dados.vagas.length === 0;

  const titulo = (
    <div className="recrut__cabecalho">
      <div>
        <h1 id={RECRUTAMENTO_TITULO_ID} tabIndex={-1}>
          Vagas
        </h1>
        <p className="recrut__subtitulo">
          Abra vagas, divulgue o link e siga cada candidato até a contratação.
        </p>
      </div>
      {vazio ? null : (
        <div className="recrut__acoes">
          <Button
            onClick={() => onNavegar({ tela: "carreiras" })}
            variant="secondary"
          >
            <IconeLink tamanho={16} />
            Página de carreiras
          </Button>
          <Button onClick={novaVaga} disabled={!dados && !falhou}>
            <IconeMais tamanho={16} />
            Nova vaga
          </Button>
        </div>
      )}
    </div>
  );

  if (falhou) {
    return (
      <div className="recrut">
        {titulo}
        <div className="recrut__cartao">
          <EmptyState
            icon={<IconeTentarDeNovo tamanho={28} />}
            title="Não foi possível carregar as vagas"
            description="Pode ser a conexão. As vagas e os candidatos continuam salvos."
            action={
              <Button
                variant="secondary"
                onClick={carregar}
                disabled={tentando}
                aria-busy={tentando}
              >
                {tentando ? "Tentando…" : "Tentar de novo"}
              </Button>
            }
          />
        </div>
      </div>
    );
  }
  if (!dados) {
    return (
      <div className="recrut" aria-busy="true">
        {titulo}
        <Esqueleto
          anunciar={false}
          rotulo="Carregando vagas…"
          linhas={3}
          compacto
        />
      </div>
    );
  }
  if (vazio) {
    return (
      <div className="recrut">
        {titulo}
        <ConviteDaPrimeiraVaga onComecar={novaVaga} />
      </div>
    );
  }

  const chips = GRUPOS.filter(({ grupo }) => filtros[grupo].length > 0).map(
    ({ grupo, chip, opcoes }) => ({
      grupo,
      chip,
      valores: filtros[grupo].map((x) => opcoes[x] ?? x).join(", "),
    }),
  );
  const abrir = (v: ItemDaListaDeVagas) =>
    v.situacao === "rascunho"
      ? onNavegar({
          tela: "editar",
          vagaId: v.id,
          secao: Math.min(5, v.etapaAlcancada),
        })
      : onNavegar({
          tela: "vaga",
          vagaId: v.id,
          aba: "candidatos",
          vista: "quadro",
        });
  const editar = (v: ItemDaListaDeVagas) =>
    v.situacao === "rascunho"
      ? abrir(v)
      : onNavegar({ tela: "editar", vagaId: v.id, secao: 1 });

  const menuDa = (v: ItemDaListaDeVagas) => (
    <MenuDaVaga
      vaga={v}
      onAbrir={() => abrir(v)}
      onEditar={() => editar(v)}
      onDuplicar={() => setDuplicar(v)}
      onCopiarLink={() => void copiarLink(v)}
      onVerPublica={() => verPublica(v)}
      onEncerrar={() => setEncerrar(v)}
      onReabrir={() => void reabrir(v)}
      onExcluir={() => setExcluir(v)}
    />
  );

  const colunas: readonly string[] =
    aba === "abertas"
      ? ["Vaga", "Modelo e contrato", "Candidatos", "Para triar", "Aberta há"]
      : aba === "rascunhos"
        ? ["Vaga", "Modelo e contrato", "Falta preencher", "Editado"]
        : [
            "Vaga",
            "Quem foi contratado",
            "Candidatos",
            "Tempo até contratar",
            "Encerrada em",
          ];

  return (
    <div className="recrut">
      {titulo}
      <ResumoDasVagas dados={dados} />

      <TabsList label="Situação das vagas" className="recrut__abas">
        {(Object.keys(ROTULO_DA_ABA) as AbaDaLista[]).map((a) => (
          <TabsTrigger
            key={a}
            id={`vagas-aba-${a}`}
            selected={a === aba}
            controls="vagas-painel"
            onClick={() =>
              onNavegar({ tela: "lista", aba: a }, { substituir: true })
            }
          >
            {ROTULO_DA_ABA[a]}{" "}
            <span className="recrut-vagas__aba-contagem">{contagem(a)}</span>
          </TabsTrigger>
        ))}
      </TabsList>

      <div
        id="vagas-painel"
        role="tabpanel"
        aria-labelledby={`vagas-aba-${aba}`}
        className="recrut"
      >
        <div className="recrut__filtros">
          <label className="recrut__busca recrut-vagas__busca">
            <span className="recrut__so-leitor">Buscar vagas</span>
            <IconeBuscar tamanho={16} />
            <input
              type="search"
              placeholder="Buscar vaga por título, área ou cidade"
              value={filtros.busca}
              onChange={(e) =>
                setFiltros({ ...filtros, busca: e.target.value })
              }
            />
          </label>
          <Button
            variant="secondary"
            aria-haspopup="dialog"
            {...(nFiltros > 0
              ? {
                  "aria-label": `Filtrar, ${nFiltros === 1 ? "1 filtro ativo" : `${nFiltros} filtros ativos`}`,
                }
              : {})}
            onClick={() => setGaveta(true)}
          >
            <IconeFiltrar tamanho={16} />
            Filtrar
            {nFiltros > 0 ? (
              <span className="recrut-vagas__total" aria-hidden="true">
                {nFiltros}
              </span>
            ) : null}
          </Button>
          {chips.map((c) => (
            <span key={c.grupo} className="recrut-vagas__chip">
              <span className="recrut__mudo">{c.chip}:</span>{" "}
              <strong>{c.valores}</strong>
              <button
                type="button"
                aria-label={`Remover filtro de ${c.chip}`}
                onClick={() => setFiltros((f) => ({ ...f, [c.grupo]: [] }))}
              >
                <IconeFechar tamanho={14} />
              </button>
            </span>
          ))}
          {chips.length > 0 ? (
            <Button
              variant="subtle"
              onClick={() =>
                setFiltros({ ...FILTROS_VAZIOS, busca: filtros.busca })
              }
            >
              Limpar filtros
            </Button>
          ) : null}
          <span className="recrut-vagas__ordem-da-lista">
            <span className="recrut__mudo" aria-hidden="true">
              Ordenar:
            </span>
            <ListaDeEscolha
              className="recrut__filtro"
              aria-label="Ordenar"
              opcoes={ORDENS_DA_ABA[situacao].map((o) => ({
                valor: o,
                rotulo: rotuloDaOrdem(aba, o),
              }))}
              valor={ordem}
              onMudar={(o) => setOrdem(o as OrdemDasVagas)}
            />
          </span>
        </div>
        <p className="recrut__so-leitor" role="status">
          {qtdVagas(daAba.length)}
        </p>

        <div className="recrut__cartao recrut__rolagem">
          <table className="recrut__tabela recrut-vagas__tabela">
            <thead>
              <tr>
                {colunas.map((c) => (
                  <th key={c} scope="col">
                    {c}
                  </th>
                ))}
                <th scope="col">
                  <span className="recrut__so-leitor">Ações</span>
                </th>
              </tr>
            </thead>
            {daAba.length > 0 ? (
              <tbody>
                {visiveis.map((v) => (
                  <tr
                    key={v.id}
                    className="recrut-vagas__linha"
                    onClick={() => abrir(v)}
                  >
                    <td>
                      <CelulaDaVaga v={v} onAbrir={() => abrir(v)} />
                    </td>
                    {aba === "encerradas" ? (
                      <ColunasDaEncerrada v={v} />
                    ) : (
                      <td>
                        <EtiquetasDaVaga v={v} />
                      </td>
                    )}
                    {aba === "abertas" ? <ColunasDaAberta v={v} /> : null}
                    {aba === "rascunhos" ? <ColunasDoRascunho v={v} /> : null}
                    <td className="recrut-vagas__acoes" onClick={naoAbrir}>
                      {aba === "rascunhos" ? (
                        <Button variant="secondary" onClick={() => abrir(v)}>
                          Continuar
                        </Button>
                      ) : null}
                      {menuDa(v)}
                    </td>
                  </tr>
                ))}
              </tbody>
            ) : null}
          </table>
          {daAba.length === 0 ? (
            <VazioDaAba
              aba={aba}
              busca={filtros.busca.trim()}
              temFiltro={nFiltros > 0}
              abaVazia={daAbaSemFiltro.length === 0}
              onNovaVaga={novaVaga}
              onLimparBusca={() => setFiltros({ ...filtros, busca: "" })}
              onLimparFiltros={() =>
                setFiltros({ ...FILTROS_VAZIOS, busca: filtros.busca })
              }
            />
          ) : null}
        </div>
        {daAba.length > 0 ? (
          <div className="recrut-vagas__rodape">
            <p className="recrut-vagas__dica">
              <IconeInformacao tamanho={14} />
              <span>{DICA_DA_ABA[aba]}</span>
            </p>
            {daAba.length > VAGAS_POR_PAGINA ? (
              <PaginacaoMostrando
                rotulo="Páginas das vagas"
                pagina={paginaAtual}
                porPagina={VAGAS_POR_PAGINA}
                total={daAba.length}
                onIrPara={setPagina}
              />
            ) : null}
          </div>
        ) : null}
      </div>

      <GavetaDeFiltrosDeVagas
        aberta={gaveta}
        filtros={filtros}
        daAba={daAbaSemFiltro}
        ordem={ordem}
        onFechar={() => setGaveta(false)}
        onAplicar={(f) => {
          setFiltros(f);
          setGaveta(false);
        }}
      />
      <JanelaDeEncerrar
        cliente={cliente}
        vaga={encerrar}
        onFechar={() => setEncerrar(null)}
        onFeito={(avisados) => {
          setEncerrar(null);
          onAviso(
            avisados > 0
              ? `Vaga encerrada. ${candidatos(avisados)} ${avisados === 1 ? "será avisado" : "serão avisados"} por e-mail.`
              : "Vaga encerrada. Ninguém recebe e-mail.",
          );
          carregar();
        }}
      />
      <JanelaDeDuplicar
        cliente={cliente}
        vaga={duplicar}
        {...(duplicar
          ? {
              linhaDaVaga: [
                linhaDaVaga(duplicar),
                modeloDe(duplicar),
                contratoDe(duplicar),
              ].join(" · "),
            }
          : {})}
        {...(duplicar && resumoDoSalario(duplicar)
          ? { resumoDoSalario: resumoDoSalario(duplicar)! }
          : {})}
        onFechar={() => setDuplicar(null)}
        onFeito={(id) => {
          setDuplicar(null);
          onAviso("Rascunho criado. Revise antes de publicar.");
          onNavegar({ tela: "editar", vagaId: id, secao: 1 });
        }}
      />
      <JanelaDeExcluirVaga
        cliente={cliente}
        vaga={excluir}
        onFechar={() => setExcluir(null)}
        onEncerrarEmVez={() => {
          setEncerrar(excluir);
          setExcluir(null);
        }}
        onFeito={() => {
          const v = excluir;
          setExcluir(null);
          onAviso(
            v?.situacao === "rascunho"
              ? "Rascunho excluído."
              : `${v?.titulo ?? "A vaga"} foi excluída.`,
          );
          carregar();
        }}
      />
    </div>
  );
}

/** T232 — Duplicar: "R$ 3.000,00 a R$ 4.000,00 · 2 benefícios". */
function resumoDoSalario(v: ItemDaListaDeVagas): string | undefined {
  if (v.salarioMinimo === undefined) return undefined;
  const salario =
    v.salarioMinimo === null && (v.salarioMaximo ?? null) === null
      ? null
      : faixaSalarial(v.salarioMinimo, v.salarioMaximo ?? null);
  const beneficios = v.beneficios
    ? plural(v.beneficios, "benefício", "benefícios")
    : null;
  return (
    [salario, beneficios].filter(Boolean).join(" · ") ||
    "Sem salário nem benefícios definidos"
  );
}

/** R-02 — o convite inicial: ícone, texto, "Começar do zero" e os 3 passos. */
function ConviteDaPrimeiraVaga({
  onComecar,
}: {
  readonly onComecar: () => void;
}) {
  const passos: readonly [string, string][] = [
    [
      "Publique",
      "A vaga ganha um link próprio e entra na página de carreiras.",
    ],
    [
      "Receba currículos",
      "As pessoas se candidatam pelo link, sem criar conta.",
    ],
    ["Contrate", "Conduza as etapas e contrate pela Nova admissão."],
  ];
  return (
    <section className="recrut-vagas__convite" aria-labelledby="vagas-convite">
      <span className="recrut-vagas__convite-icone" aria-hidden="true">
        <IconeMaleta tamanho={26} />
      </span>
      <div className="recrut-vagas__convite-texto">
        <h2 id="vagas-convite">Abra a sua primeira vaga</h2>
        <p className="recrut__mudo">
          Descreva a vaga em 5 etapas, com o rascunho salvo enquanto você
          preenche. Você revisa tudo antes de publicar.
        </p>
      </div>
      <Button variant="secondary" onClick={onComecar}>
        <IconeEditar tamanho={16} />
        Começar do zero
      </Button>
      <ol className="recrut-vagas__passos" aria-label="Como funciona">
        {passos.map(([nome, texto], i) => (
          <li key={nome}>
            <strong>
              <span className="recrut-vagas__passo-numero" aria-hidden="true">
                {i + 1}
              </span>
              {nome}
            </strong>
            <span className="recrut__mudo">{texto}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** R-113 — o resumo numa faixa de três: rótulo com ícone, número e ajuda. */
function ResumoDasVagas({ dados }: { readonly dados: Lista }) {
  const { resumo, vagas } = dados;
  const ano = new Date().getFullYear();
  const rascunhos = vagas.filter((v) => v.situacao === "rascunho").length;
  const encerradasNoAno = vagas.filter(
    (v) =>
      v.situacao === "encerrada" &&
      v.encerradaEm &&
      new Date(v.encerradaEm).getFullYear() === ano,
  ).length;
  const extraAbertas = [
    rascunhos > 0 ? plural(rascunhos, "rascunho", "rascunhos") : null,
    `${encerradasNoAno} ${encerradasNoAno === 1 ? "encerrada" : "encerradas"} em ${ano}`,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <section className="recrut-vagas__resumo" aria-label="Resumo das vagas">
      <Indicador
        icone={<IconeMaleta tamanho={17} />}
        rotulo="Vagas abertas"
        valor={resumo.abertas}
        sufixo={`de ${vagas.length}`}
        ajuda={extraAbertas}
      />
      <Indicador
        icone={<IconeEquipe tamanho={17} />}
        rotulo="Candidatos para triar"
        valor={resumo.paraTriar}
        selo={
          resumo.paraTriarAntigos > 0 ? (
            <StatusBadge variant="warning">
              {resumo.paraTriarAntigos} há mais de 5 dias
            </StatusBadge>
          ) : null
        }
        ajuda={
          resumo.paraTriar === 0
            ? "Ninguém esperando na etapa Inscritos"
            : "Na etapa Inscritos das vagas abertas"
        }
      />
      <Indicador
        icone={<IconeTempo tamanho={17} />}
        rotulo="Tempo até contratar"
        valor={resumo.diasAteContratar ?? "—"}
        {...(resumo.diasAteContratar === null
          ? {}
          : { sufixo: resumo.diasAteContratar === 1 ? "dia" : "dias" })}
        ajuda={
          resumo.diasAteContratar === null
            ? `Aparece quando uma vaga for encerrada com contratação em ${ano}`
            : `Média das vagas encerradas com contratação em ${ano}`
        }
      />
    </section>
  );
}

function Indicador({
  icone,
  rotulo,
  valor,
  sufixo,
  selo,
  ajuda,
}: {
  readonly icone: ReactNode;
  readonly rotulo: string;
  readonly valor: number | string;
  readonly sufixo?: string;
  readonly selo?: ReactNode;
  readonly ajuda: string;
}) {
  return (
    <div className="recrut-vagas__indicador">
      <span className="recrut-vagas__indicador-rotulo">
        <span className="recrut-vagas__icone-tingido" aria-hidden="true">
          {icone}
        </span>
        {rotulo}
      </span>
      <span className="recrut-vagas__indicador-linha">
        <span
          className="recrut-vagas__indicador-valor"
          data-vazio={valor === "—" ? "true" : undefined}
        >
          {valor}
        </span>
        {sufixo ? <span className="recrut__mudo">{sufixo}</span> : null}
        {selo}
      </span>
      <span className="recrut-vagas__indicador-extra">{ajuda}</span>
    </div>
  );
}

/** A vaga: ícone, título (abre) e "Área · Nível". */
function CelulaDaVaga({
  v,
  onAbrir,
}: {
  readonly v: ItemDaListaDeVagas;
  readonly onAbrir: () => void;
}) {
  return (
    <div className="recrut-vagas__vaga">
      <span className="recrut-vagas__vaga-icone" aria-hidden="true">
        <IconeMaleta tamanho={18} />
      </span>
      <div className="recrut-vagas__vaga-texto">
        <button
          type="button"
          className="recrut-vagas__titulo"
          title={v.titulo}
          onClick={(e) => {
            naoAbrir(e);
            onAbrir();
          }}
        >
          {v.titulo}
        </button>
        <span className="recrut__mudo">{linhaDaVaga(v)}</span>
      </div>
    </div>
  );
}

/** "Modelo e contrato" em duas etiquetas. */
function EtiquetasDaVaga({ v }: { readonly v: ItemDaListaDeVagas }) {
  const etiquetas = [modeloDe(v), contratoDe(v)].filter(Boolean);
  return etiquetas.length === 0 ? (
    <span className="recrut__mudo">—</span>
  ) : (
    <span className="recrut-vagas__etiquetas">
      {etiquetas.map((t) => (
        <span key={t} className="recrut-vagas__etiqueta">
          {t}
        </span>
      ))}
    </span>
  );
}

/** R-105 — Abertas: candidatos por etapa, para triar e aberta há. */
function ColunasDaAberta({ v }: { readonly v: ItemDaListaDeVagas }) {
  const { total, etapas } = v.candidatos;
  const inscritos = etapas.inscritos ?? 0;
  const antigos = v.candidatos.paraTriarAntigos ?? 0;
  const publicada = v.publicadaEm ?? v.criadoEm;
  const aberta = diasDesde(publicada);
  const comCandidatos = ETAPAS.filter((e) => (etapas[e] ?? 0) > 0);
  return (
    <>
      <td>
        <span className="recrut-vagas__candidatos">
          <span className="recrut-vagas__numero">{total}</span>
          <span
            className="recrut-vagas__barra"
            role="img"
            aria-label={
              total === 0
                ? "Nenhum candidato ainda"
                : `Candidatos por etapa: ${comCandidatos
                    .map((e) => `${NOME_DA_ETAPA[e]} ${etapas[e]}`)
                    .join(", ")}`
            }
            title={ETAPAS.map(
              (e) => `${NOME_DA_ETAPA[e]}: ${etapas[e] ?? 0}`,
            ).join("\n")}
          >
            {comCandidatos.map((e) => (
              <span
                key={e}
                data-etapa={e}
                style={{ flexGrow: etapas[e] ?? 0 }}
              />
            ))}
          </span>
        </span>
      </td>
      <td>
        {inscritos === 0 ? (
          <span className="recrut__mudo">Em dia</span>
        ) : (
          <span
            {...(antigos > 0
              ? {
                  title: `${antigos} ${antigos === 1 ? "está" : "estão"} em Inscritos há mais de 5 dias`,
                }
              : {})}
          >
            <StatusBadge variant={antigos > 0 ? "warning" : "info"}>
              {plural(inscritos, "novo", "novos")}
            </StatusBadge>
          </span>
        )}
      </td>
      <td>
        <span className="recrut-vagas__duas-linhas">
          <span>{aberta === 0 ? "Hoje" : dias(aberta)}</span>
          <span className="recrut__mudo">
            desde {dataCurta(publicada).slice(0, 5)}
          </span>
        </span>
      </td>
    </>
  );
}

/** T232 — Rascunhos: o que falta preencher e quem editou por último. */
function ColunasDoRascunho({ v }: { readonly v: ItemDaListaDeVagas }) {
  const etapa = v.etapaPendente ?? v.etapaAlcancada;
  return (
    <>
      <td>
        <span className="recrut-vagas__progresso">
          <span className="recrut-vagas__progresso-trilho" aria-hidden="true">
            <span
              style={{
                width: `${Math.max(fracaoDoRascunho(etapa) * 100, 6)}%`,
              }}
            />
          </span>
          <span className="recrut__mudo">{progressoDoRascunho(etapa)}</span>
        </span>
      </td>
      <td>
        <span className="recrut-vagas__duas-linhas">
          <span>{maiuscula(quandoFoiEditado(v.atualizadoEm))}</span>
          {v.atualizadoPorNome ? (
            <span className="recrut__mudo">por {v.atualizadoPorNome}</span>
          ) : null}
        </span>
      </td>
    </>
  );
}

/** T232 — Encerradas: quem foi contratado, candidatos, tempo e data. */
function ColunasDaEncerrada({ v }: { readonly v: ItemDaListaDeVagas }) {
  const aprovados = v.candidatos.etapas.aprovados ?? 0;
  const ate = contratou(v) ? diasAteContratar(v) : null;
  return (
    <>
      <td>
        <span className="recrut-vagas__duas-linhas">
          {v.contratado ? (
            <>
              <strong>{v.contratado.nome}</strong>
              <span className="recrut__mudo">
                Virou colaborador em {dataCurta(v.contratado.em).slice(0, 5)}
              </span>
            </>
          ) : aprovados > 0 ? (
            <>
              <strong>{plural(aprovados, "aprovado", "aprovados")}</strong>
              <span className="recrut__mudo">
                Ainda sem cadastro como colaborador
              </span>
            </>
          ) : (
            <>
              <strong>Ninguém contratado</strong>
              <span className="recrut__mudo">Encerrada sem aprovados</span>
            </>
          )}
        </span>
      </td>
      <td className="recrut-vagas__numero">{v.candidatos.total}</td>
      <td>
        {ate === null ? <span className="recrut__mudo">—</span> : dias(ate)}
      </td>
      <td className="recrut-vagas__numero">{dataCurta(v.encerradaEm)}</td>
    </>
  );
}

/** Item do menu com a descrição da ação embaixo do nome. */
function ItemComDescricao({
  nome,
  descricao,
}: {
  readonly nome: string;
  readonly descricao?: string;
}) {
  return (
    <span className="recrut-vagas__item">
      <span>{nome}</span>
      {descricao ? (
        <span className="recrut-vagas__item-descricao">{descricao}</span>
      ) : null}
    </span>
  );
}

/** R-03 — o menu ··· da vaga, com as ações de cada situação. */
function MenuDaVaga({
  vaga: v,
  onAbrir,
  onEditar,
  onDuplicar,
  onCopiarLink,
  onVerPublica,
  onEncerrar,
  onReabrir,
  onExcluir,
}: {
  readonly vaga: ItemDaListaDeVagas;
  readonly onAbrir: () => void;
  readonly onEditar: () => void;
  readonly onDuplicar: () => void;
  readonly onCopiarLink: () => void;
  readonly onVerPublica: () => void;
  readonly onEncerrar: () => void;
  readonly onReabrir: () => void;
  readonly onExcluir: () => void;
}) {
  const publicada = v.situacao === "publicada";
  const rascunho = v.situacao === "rascunho";
  const encerrada = v.situacao === "encerrada";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton
          label={`Ações da vaga ${v.titulo}`}
          icon={<IconeMaisAcoes tamanho={16} />}
          variant="subtle"
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="recrut-vagas__menu">
        {rascunho ? (
          <DropdownMenuItem
            icone={<IconeEditar tamanho={16} />}
            onSelect={onEditar}
          >
            Continuar editando
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem
            icone={<IconeVer tamanho={16} />}
            onSelect={onAbrir}
          >
            Abrir vaga
          </DropdownMenuItem>
        )}
        {publicada ? (
          <DropdownMenuItem
            icone={<IconeEditar tamanho={16} />}
            onSelect={onEditar}
          >
            Editar
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem
          icone={<IconeRepetir tamanho={16} />}
          onSelect={onDuplicar}
        >
          <ItemComDescricao
            nome="Duplicar"
            descricao="Cria um rascunho com os mesmos dados"
          />
        </DropdownMenuItem>
        {publicada ? (
          <>
            <DropdownMenuItem
              icone={<IconeCopiar tamanho={16} />}
              onSelect={onCopiarLink}
            >
              Copiar link da vaga
            </DropdownMenuItem>
            <DropdownMenuItem
              icone={<IconeNovaAba tamanho={16} />}
              onSelect={onVerPublica}
            >
              Ver página pública
            </DropdownMenuItem>
          </>
        ) : null}
        {publicada || encerrada ? <DropdownMenuSeparator /> : null}
        {publicada ? (
          <DropdownMenuItem
            icone={<IconeArquivar tamanho={16} />}
            onSelect={onEncerrar}
          >
            <ItemComDescricao
              nome="Encerrar vaga"
              descricao="Para de receber candidatos e avisa quem participou"
            />
          </DropdownMenuItem>
        ) : null}
        {encerrada ? (
          <DropdownMenuItem
            icone={<IconeTentarDeNovo tamanho={16} />}
            onSelect={onReabrir}
          >
            <ItemComDescricao
              nome="Reabrir vaga"
              descricao="Volta para a página de carreiras e recebe candidatos"
            />
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem
          className="recrut-vagas__menu-perigo"
          icone={<IconeRemover tamanho={16} />}
          onSelect={onExcluir}
        >
          {rascunho ? "Excluir rascunho" : "Excluir vaga"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** T232 — vazio da aba, da busca ou dos filtros, cada um com a sua ação. */
function VazioDaAba({
  aba,
  busca,
  temFiltro,
  abaVazia,
  onNovaVaga,
  onLimparBusca,
  onLimparFiltros,
}: {
  readonly aba: AbaDaLista;
  readonly busca: string;
  readonly temFiltro: boolean;
  readonly abaVazia: boolean;
  readonly onNovaVaga: () => void;
  readonly onLimparBusca: () => void;
  readonly onLimparFiltros: () => void;
}) {
  const icone = <IconeMaleta tamanho={26} />;
  if (abaVazia) {
    const textos: Readonly<Record<AbaDaLista, readonly [string, string]>> = {
      abertas: [
        "Nenhuma vaga aberta",
        "Publique um rascunho ou crie uma vaga para começar a receber candidatos.",
      ],
      rascunhos: [
        "Nenhum rascunho",
        "As vagas que você começar e ainda não publicar ficam guardadas aqui.",
      ],
      encerradas: [
        "Nenhuma vaga encerrada",
        "Ao encerrar uma vaga, ela fica aqui com os candidatos e o histórico.",
      ],
    };
    const [titulo, texto] = textos[aba];
    return (
      <EmptyState
        headingLevel={3}
        icon={icone}
        title={titulo}
        description={texto}
        {...(aba === "encerradas"
          ? {}
          : {
              action: (
                <Button onClick={onNovaVaga}>
                  <IconeMais tamanho={16} />
                  Nova vaga
                </Button>
              ),
            })}
      />
    );
  }
  if (busca) {
    return (
      <EmptyState
        headingLevel={3}
        icon={icone}
        title="Nenhuma vaga encontrada"
        description={`Nenhuma vaga para “${busca}”. Busque pelo título, pela área ou pela cidade.`}
        action={
          <Button variant="secondary" onClick={onLimparBusca}>
            Limpar busca
          </Button>
        }
      />
    );
  }
  return (
    <EmptyState
      headingLevel={3}
      icon={icone}
      title="Nenhuma vaga com esses filtros"
      {...(temFiltro
        ? {
            description: "Tente tirar algum filtro.",
            action: (
              <Button variant="secondary" onClick={onLimparFiltros}>
                Limpar filtros
              </Button>
            ),
          }
        : {})}
    />
  );
}

/**
 * R-112 — a gaveta "Filtrar vagas": só os valores que existem nas vagas da
 * aba, com a quantidade de cada um; o que se marca é rascunho e só vale em
 * "Ver N vagas" (sem nenhuma: "Nenhuma vaga"); "Limpar" zera o rascunho.
 */
function GavetaDeFiltrosDeVagas({
  aberta,
  filtros,
  daAba,
  ordem,
  onFechar,
  onAplicar,
}: {
  readonly aberta: boolean;
  readonly filtros: FiltrosDasVagas;
  readonly daAba: readonly ItemDaListaDeVagas[];
  readonly ordem: OrdemDasVagas;
  readonly onFechar: () => void;
  readonly onAplicar: (f: FiltrosDasVagas) => void;
}) {
  const [rascunho, setRascunho] = useState<FiltrosDasVagas>(filtros);
  useEffect(() => {
    if (aberta) setRascunho(filtros);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberta]);
  const n = filtrarVagas(daAba, rascunho, ordem).length;
  const grupos = useMemo(
    () =>
      GRUPOS.map((g) => {
        const quantos = new Map<string, number>();
        for (const v of daAba) {
          const valor = g.valorDe(v);
          if (valor) quantos.set(valor, (quantos.get(valor) ?? 0) + 1);
        }
        // Na ordem do cadastro (a das opções); valores fora dela no fim.
        const ordemDasOpcoes = Object.keys(g.opcoes);
        const valores = [...quantos.entries()].sort(
          (a, b) =>
            (ordemDasOpcoes.indexOf(a[0]) + 1 || 999) -
            (ordemDasOpcoes.indexOf(b[0]) + 1 || 999),
        );
        return { ...g, valores };
      }).filter((g) => g.valores.length > 0),
    [daAba],
  );
  const alternar = (grupo: GrupoDoFiltroDeVagas, valor: string) =>
    setRascunho((r) => ({
      ...r,
      [grupo]: r[grupo].includes(valor)
        ? r[grupo].filter((x) => x !== valor)
        : [...r[grupo], valor],
    }));
  return (
    <Sheet
      aberto={aberta}
      titulo="Filtrar vagas"
      descricao="Combine os filtros para achar a vaga."
      icone={<IconeFiltrar tamanho={20} />}
      onFechar={onFechar}
      rodape={
        <div className="recrut-vagas__rodape-gaveta">
          <Button
            variant="secondary"
            onClick={() =>
              setRascunho({ ...FILTROS_VAZIOS, busca: rascunho.busca })
            }
          >
            Limpar
          </Button>
          <Button
            variant="primary"
            onClick={() => onAplicar(rascunho)}
            disabled={n === 0}
          >
            {n === 0 ? "Nenhuma vaga" : `Ver ${qtdVagas(n)}`}
          </Button>
        </div>
      }
    >
      {daAba.length === 0 ? (
        <p className="recrut__mudo">Nenhuma vaga nesta aba para filtrar.</p>
      ) : (
        <div className="recrut-vagas__gaveta">
          {grupos.map(({ grupo, rotulo, opcoes, valores }) => (
            <fieldset key={grupo} className="recrut-vagas__grupo">
              <legend>{rotulo}</legend>
              <ul className="recrut-vagas__opcoes">
                {valores.map(([valor, quantos]) => (
                  <li key={valor}>
                    <label>
                      <input
                        type="checkbox"
                        checked={rascunho[grupo].includes(valor)}
                        onChange={() => alternar(grupo, valor)}
                      />
                      <span>{opcoes[valor] ?? valor}</span>
                      <span className="recrut__mudo recrut-vagas__numero">
                        {quantos}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>
          ))}
        </div>
      )}
    </Sheet>
  );
}

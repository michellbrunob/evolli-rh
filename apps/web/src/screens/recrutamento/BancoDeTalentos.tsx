/**
 * T229 — R-24 e R-25: o banco de talentos da empresa (quem se candidatou ou
 * se cadastrou pela página de carreiras) e o perfil de cada pessoa.
 *
 * T231 — R-26 e D-28, D-39: importar currículos, cadastrar pessoa e a
 * planilha do banco (sem CPF). R-106/R-107/R-110/R-114: seleção com ações
 * em lote, editar dados, link do perfil, anotação, o currículo na tela.
 *
 * T232 — pente fino contra a referência: topo com "Link de cadastro" e o
 * menu "Adicionar talentos"; cartões com ícone e subtexto; busca, "Filtrar"
 * (janela com vários valores e contagens) e "Exportar" na mesma linha; os
 * atalhos com contagem abaixo dela; colunas Pessoa, Local, Experiência,
 * Vagas, Origem e Atualizado, com excluir na linha; barra de seleção fixa
 * embaixo; sem nada além do estado vazio quando o banco está vazio. Perfil
 * com cabeçalho em cartão (dados de contato), abas Resumo, Currículo,
 * Vagas, Anotações e Dados, e anterior/próxima pessoa da lista.
 */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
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
  ListaDeEscolha,
  Sheet,
  TabsList,
  TabsTrigger,
} from "../../ui";
import {
  IconeAbrir,
  IconeAdicionarPessoa,
  IconeAvancar,
  IconeBaixarArquivo,
  IconeBuscar,
  IconeCopiar,
  IconeEditar,
  IconeEnviarArquivo,
  IconeFechar,
  IconeFiltrar,
  IconeLink,
  IconeMaisAcoes,
  IconeMaleta,
  IconePessoas,
  IconeRemover,
  IconeVoltar,
} from "../../ui/icones";
import { diaCivilDeHoje, formatarDiaDoInstante } from "../../format/data";
import { formatarInteiro } from "../../format/moeda";
import { plural } from "../../format/plural";
import { baixarArquivo, nomeDoArquivo } from "../dashboard/exportacao";
import { TIPO_MIME_XLSX } from "../pessoas/importacao/planilhaXlsx";
import { planilhaDoBanco } from "./arquivosDoRecrutamento";
import {
  CamposDaPessoa,
  JanelaDeCadastrarPessoa,
  pessoaDoRh,
  textoDoMotivo,
  type DadosDigitados,
} from "./ImportarCurriculos";
import {
  ErroDoRecrutamento,
  type ClienteDoRecrutamento,
  type Experiencia,
  type FiltrosDoBanco,
  type ItemDoBanco,
  type OrigemDoTalento,
  type PaginaDoBanco,
  type PerfilDoTalento as Perfil,
  type SituacaoDoFiltroDoBanco,
} from "../../api/recrutamentoClient";
import { useAvisar } from "../pesquisas/avisos";
import {
  cpfLegivel,
  dataCurta,
  dataEHora,
  EXPERIENCIAS,
  LIMITES,
  NOME_DA_ETAPA,
  nomeCompleto,
  ORIGEM_DO_TALENTO,
  tamanhoLegivel,
  telefoneLegivel,
} from "./regrasDoRecrutamento";
import {
  enderecoDoCadastro,
  fragmentoDaRotaDeRecrutamento,
  linkCompleto,
  RECRUTAMENTO_TITULO_ID,
  type AbaDoTalento,
  type RotaDeRecrutamento,
} from "./rotasDeRecrutamento";
import { JanelaDeExcluirPessoa } from "./FichaDoCandidato";
import { PaginacaoMostrando } from "./PaginacaoMostrando";
import { VisualizadorDeCurriculo } from "./VisualizadorDeCurriculo";
import "./RecrutamentoBanco.css";
import { Esqueleto } from "../../ui/movimento";

// ------------------------------------------------------------ regras puras

/** Os atalhos acima da lista, na ordem da tela. */
export const SEGMENTOS: readonly { valor: string; rotulo: string }[] = [
  { valor: "todos", rotulo: "Todos" },
  { valor: "em_processo", rotulo: "Em processo" },
  { valor: "ja_participaram", rotulo: "Já participaram" },
  { valor: "cadastro_aberto", rotulo: "Cadastro aberto" },
  { valor: "importados", rotulo: "Importados" },
];

/** As situações da janela "Filtrar". */
export const SITUACOES_DO_FILTRO: Readonly<
  Record<SituacaoDoFiltroDoBanco, string>
> = {
  em_processo: "Em processo em alguma vaga",
  sem_vaga: "Sem vaga no momento",
  contratado: "Virou colaborador",
};

/** A origem na coluna da lista (curta; a janela usa a longa). */
export const ORIGEM_NA_LISTA: Readonly<Record<OrigemDoTalento, string>> = {
  candidatura: "Candidatura",
  cadastro_aberto: "Cadastro aberto",
  importado: "Importado",
  cadastrado_rh: "Cadastrado pelo RH",
};

/** Os filtros da janela (vários valores por grupo). */
export interface FiltrosDaJanela {
  readonly situacoes: readonly SituacaoDoFiltroDoBanco[];
  readonly origens: readonly OrigemDoTalento[];
  readonly experiencias: readonly Experiencia[];
  readonly local: string | null;
}

export const FILTROS_VAZIOS: FiltrosDaJanela = {
  situacoes: [],
  origens: [],
  experiencias: [],
  local: null,
};

/** Quantos grupos da janela estão filtrando (o número no botão "Filtrar"). */
export function quantosFiltros(f: FiltrosDaJanela): number {
  return (
    (f.situacoes.length > 0 ? 1 : 0) +
    (f.origens.length > 0 ? 1 : 0) +
    (f.experiencias.length > 0 ? 1 : 0) +
    (f.local ? 1 : 0)
  );
}

/** Os filtros da janela no formato do servidor (vários valores por vírgula). */
export function filtrosParaOServidor(f: FiltrosDaJanela): FiltrosDoBanco {
  const r: FiltrosDoBanco = {};
  if (f.situacoes.length > 0) r.situacao = f.situacoes.join(",");
  if (f.origens.length > 0) r.origem = f.origens.join(",");
  if (f.experiencias.length > 0) r.experiencia = f.experiencias.join(",");
  if (f.local) r.local = f.local;
  return r;
}

/** "1 pessoa selecionada", "3 pessoas selecionadas". */
export function textoDaSelecao(n: number): string {
  return plural(n, "pessoa selecionada", "pessoas selecionadas");
}

/** O aviso depois de levar pessoas a uma vaga (uma ou várias). */
export function avisoDeLevarAVaga(
  r: { adicionados: number; jaEstavam: number },
  nome: string | null,
): { titulo: string; texto?: string } {
  if (nome) {
    return {
      titulo:
        r.adicionados > 0
          ? `${nome} entrou em Inscritos na vaga`
          : `${nome} já estava nesta vaga`,
    };
  }
  const titulo =
    r.adicionados > 0
      ? `${plural(r.adicionados, "pessoa entrou", "pessoas entraram")} em Inscritos na vaga`
      : "Ninguém novo entrou na vaga";
  return r.jaEstavam > 0
    ? {
        titulo,
        texto: `${plural(r.jaEstavam, "já estava", "já estavam")} na vaga e não ${r.jaEstavam === 1 ? "foi duplicada" : "foram duplicadas"}.`,
      }
    : { titulo };
}

/** "agora", "há 5 min", "há 3 h" e, depois de 24 horas, o dia ("05/11"). */
export function quandoAtualizado(
  iso: string,
  agora: number = Date.now(),
): string {
  const minutos = Math.floor((agora - new Date(iso).getTime()) / 60_000);
  if (minutos < 1) return "agora";
  if (minutos < 60) return `há ${minutos} min`;
  const horas = Math.floor(minutos / 60);
  if (horas < 24) return `há ${horas} h`;
  return formatarDiaDoInstante(iso).slice(0, 5);
}

/** As iniciais do nome (até duas letras). */
export function iniciais(nome: string): string {
  return nome
    .trim()
    .split(/\s+/)
    .map((p) => p.charAt(0))
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

/** "Cidade, UF" ou `null`. */
export function localDaPessoa(p: {
  cidade: string | null;
  uf: string | null;
}): string | null {
  return [p.cidade?.trim(), p.uf].filter(Boolean).join(", ") || null;
}

/** O que a coluna "Vagas" mostra para a pessoa. */
export type ColunaDeVagas =
  | { tipo: "colaborador" }
  | { tipo: "nenhuma" }
  | { tipo: "anteriores"; n: number; titulo: string; etapa: string }
  | { tipo: "uma"; titulo: string; etapa: string }
  | { tipo: "varias"; n: number };

const etapaDoProcesso = (p: {
  etapa: keyof typeof NOME_DA_ETAPA;
  contratada: boolean;
}) => (p.contratada ? "Contratado" : NOME_DA_ETAPA[p.etapa]);

/**
 * A coluna "Vagas": quem virou colaborador; as vagas abertas em que está
 * (uma: título e etapa; várias: quantas); sem vaga aberta, os processos
 * anteriores (o último em destaque); sem nenhum, "Nenhuma".
 */
export function colunaDeVagas(t: ItemDoBanco): ColunaDeVagas {
  if (t.situacao === "contratado") return { tipo: "colaborador" };
  const processos = t.processos ?? [];
  const abertas = processos.filter((p) => p.aberta);
  if (abertas.length === 1 && abertas[0]) {
    return {
      tipo: "uma",
      titulo: abertas[0].titulo,
      etapa: etapaDoProcesso(abertas[0]),
    };
  }
  if (abertas.length > 1) return { tipo: "varias", n: abertas.length };
  const ultimo = processos[0];
  if (!ultimo) return { tipo: "nenhuma" };
  return {
    tipo: "anteriores",
    n: processos.length,
    titulo: ultimo.titulo,
    etapa: etapaDoProcesso(ultimo),
  };
}

/** A ordem da lista vista por último (anterior/próxima no perfil). */
const CHAVE_DA_ORDEM = "evolli-recrutamento-banco-ordem";

function guardarOrdem(ids: readonly string[]) {
  try {
    sessionStorage.setItem(CHAVE_DA_ORDEM, JSON.stringify(ids));
  } catch {
    // Sem sessionStorage (modo privado): o perfil fica sem anterior/próxima.
  }
}

function lerOrdem(): string[] {
  try {
    const v: unknown = JSON.parse(
      sessionStorage.getItem(CHAVE_DA_ORDEM) ?? "[]",
    );
    return Array.isArray(v)
      ? v.filter((x): x is string => typeof x === "string")
      : [];
  } catch {
    return [];
  }
}

// ------------------------------------------------------------- a lista

export function BancoDeTalentos({
  cliente,
  onNavegar,
}: {
  readonly cliente: ClienteDoRecrutamento;
  readonly onNavegar: (rota: RotaDeRecrutamento) => void;
}) {
  const avisar = useAvisar();
  const [segmento, setSegmento] = useState("todos");
  const [pagina, setPagina] = useState(1);
  const [busca, setBusca] = useState("");
  const [buscaAplicada, setBuscaAplicada] = useState("");
  const [filtros, setFiltros] = useState<FiltrosDaJanela>(FILTROS_VAZIOS);
  const [p, setP] = useState<PaginaDoBanco | null>(null);
  const [falhou, setFalhou] = useState(false);
  const pedido = useRef(0);
  const [janela, setJanela] = useState<"cadastrar" | "filtros" | null>(null);
  const [selecao, setSelecao] = useState<ReadonlySet<string>>(new Set());
  const [levarLote, setLevarLote] = useState(false);
  const [excluirLote, setExcluirLote] = useState(false);
  const [excluirUm, setExcluirUm] = useState<ItemDoBanco | null>(null);

  // A busca espera a pessoa parar de digitar (300 ms).
  useEffect(() => {
    const t = window.setTimeout(() => setBuscaAplicada(busca), 300);
    return () => window.clearTimeout(t);
  }, [busca]);
  // Mudar a busca, o atalho ou os filtros volta para a página 1.
  useEffect(() => setPagina(1), [buscaAplicada, segmento, filtros]);

  const doServidor = useMemo<FiltrosDoBanco>(
    () => ({
      ...filtrosParaOServidor(filtros),
      ...(buscaAplicada.trim() ? { busca: buscaAplicada.trim() } : {}),
      segmento,
    }),
    [filtros, buscaAplicada, segmento],
  );

  const carregar = useCallback(() => {
    const n = ++pedido.current;
    setFalhou(false);
    cliente
      .talentos({ ...doServidor, pagina })
      .then((r) => {
        if (n !== pedido.current) return;
        setP(r);
        guardarOrdem(r.itens.map((t) => t.id));
      })
      .catch(() => n === pedido.current && setFalhou(true));
  }, [cliente, doServidor, pagina]);
  useEffect(carregar, [carregar]);
  // Trocar filtro ou página limpa a seleção (ela vale para o que se vê).
  useEffect(() => setSelecao(new Set()), [doServidor, pagina]);

  // R-106: Esc limpa a seleção (com nenhuma janela aberta).
  const janelaAberta =
    janela !== null || levarLote || excluirLote || excluirUm !== null;
  useEffect(() => {
    if (selecao.size === 0 || janelaAberta) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      setSelecao(new Set());
    };
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, [selecao, janelaAberta]);

  async function copiarCadastro() {
    try {
      const c = await cliente.garantirCarreiras();
      await navigator.clipboard.writeText(
        linkCompleto(enderecoDoCadastro(c.codigo, c.slug)),
      );
      avisar("Link de cadastro copiado", {
        texto: "Quem se cadastrar por ele entra no banco como Cadastro aberto.",
      });
    } catch {
      avisar("Não foi possível copiar o link. Tente de novo.", { tom: "erro" });
    }
  }

  async function exportar() {
    try {
      const r = await cliente.exportarBanco(doServidor);
      if (r.talentos.length === 0) {
        avisar("Nada para exportar com esses filtros.");
        return;
      }
      baixarArquivo(
        planilhaDoBanco(r.talentos),
        nomeDoArquivo(["banco-de-talentos", diaCivilDeHoje()], "xlsx"),
        TIPO_MIME_XLSX,
      );
      avisar("Planilha do banco gerada.", {
        texto: "Sem CPF e sem endereço. Guarde só enquanto for necessária.",
      });
    } catch {
      avisar("Não foi possível gerar a planilha. Tente de novo.", {
        tom: "erro",
      });
    }
  }

  const nFiltros = quantosFiltros(filtros);
  const limparTudo = () => {
    setBusca("");
    setBuscaAplicada("");
    setFiltros(FILTROS_VAZIOS);
    setSegmento("todos");
  };
  const marcar = (id: string) =>
    setSelecao((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const daPagina = p?.itens ?? [];
  const marcados = daPagina.filter((t) => selecao.has(t.id));
  const todos = daPagina.length > 0 && marcados.length === daPagina.length;
  const nomeDoUnico =
    marcados.length === 1 && marcados[0] ? nomeCompleto(marcados[0]) : null;
  // O banco não tem ninguém: só o estado vazio (sem cartões, busca e atalhos).
  const vazio = p !== null && p.resumo.total === 0;
  const abrir = (t: ItemDoBanco, aba?: AbaDoTalento) =>
    onNavegar(
      aba
        ? { tela: "talento", talentoId: t.id, aba }
        : { tela: "talento", talentoId: t.id },
    );

  return (
    <div className="recrut">
      <div className="recrut__cabecalho">
        <div>
          <h1 id={RECRUTAMENTO_TITULO_ID} tabIndex={-1}>
            Banco de talentos
          </h1>
          <p className="recrut__subtitulo">
            Quem já se candidatou ou se cadastrou na empresa, reunido numa linha
            por pessoa.
          </p>
        </div>
        {vazio || falhou ? null : (
          <div className="recrut__acoes">
            <Button variant="secondary" onClick={() => void copiarCadastro()}>
              <IconeLink tamanho={16} />
              Link de cadastro
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="primary" disabled={p === null}>
                  <IconeAdicionarPessoa tamanho={16} />
                  Adicionar talentos
                  <IconeAbrir tamanho={12} />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem
                  icone={<IconeEnviarArquivo tamanho={16} />}
                  onSelect={() => onNavegar({ tela: "importar", vagaId: null })}
                >
                  <ItemComDescricao
                    titulo="Importar currículos"
                    descricao="Até 50 arquivos; você preenche e confere os dados."
                  />
                </DropdownMenuItem>
                <DropdownMenuItem
                  icone={<IconeAdicionarPessoa tamanho={16} />}
                  onSelect={() => setJanela("cadastrar")}
                >
                  <ItemComDescricao
                    titulo="Cadastrar pessoa"
                    descricao="Preencha os dados e anexe o currículo."
                  />
                </DropdownMenuItem>
                <DropdownMenuItem
                  icone={<IconeCopiar tamanho={16} />}
                  onSelect={() => void copiarCadastro()}
                >
                  <ItemComDescricao
                    titulo="Copiar link de cadastro"
                    descricao="Para a pessoa se cadastrar sozinha."
                  />
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )}
      </div>

      {falhou ? (
        <div className="recrut__cartao recrut-banco__vazio">
          <EmptyState
            title="Não foi possível carregar o banco de talentos"
            description="Pode ser a conexão. Ninguém foi apagado; tente de novo."
            action={
              <Button variant="secondary" onClick={carregar}>
                Tentar de novo
              </Button>
            }
          />
        </div>
      ) : !p ? (
        <Esqueleto anunciar={false} rotulo="Carregando…" linhas={3} compacto />
      ) : vazio ? (
        <div className="recrut__cartao recrut-banco__vazio">
          <EmptyState
            headingLevel={2}
            icon={<IconePessoas tamanho={26} />}
            title="Nenhuma pessoa no banco ainda"
            description="Quem se candidata a uma vaga entra no banco sozinho. Você também pode importar os currículos que já guarda."
            action={
              <span className="recrut__acoes">
                <Button
                  variant="secondary"
                  onClick={() => void copiarCadastro()}
                >
                  <IconeLink tamanho={16} />
                  Copiar link de cadastro
                </Button>
                <Button
                  variant="primary"
                  onClick={() => onNavegar({ tela: "importar", vagaId: null })}
                >
                  <IconeEnviarArquivo tamanho={16} />
                  Importar currículos
                </Button>
              </span>
            }
          />
        </div>
      ) : (
        <>
          <ResumoDoBanco resumo={p.resumo} />

          <div className="recrut__filtros">
            <label className="recrut__busca recrut-banco__busca">
              <span className="recrut__so-leitor">Buscar talentos</span>
              <IconeBuscar tamanho={16} />
              <input
                type="search"
                placeholder="Buscar por nome, cargo, CPF ou e-mail"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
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
              onClick={() => setJanela("filtros")}
            >
              <IconeFiltrar tamanho={16} />
              Filtrar
              {nFiltros > 0 ? (
                <span className="recrut-banco__total" aria-hidden="true">
                  {nFiltros}
                </span>
              ) : null}
            </Button>
            {nFiltros > 0 ? (
              <Button
                variant="subtle"
                onClick={() => setFiltros(FILTROS_VAZIOS)}
              >
                Limpar filtros
              </Button>
            ) : null}
            <span className="recrut__empurrar">
              <Button variant="secondary" onClick={() => void exportar()}>
                <IconeBaixarArquivo tamanho={16} />
                Exportar
              </Button>
            </span>
          </div>

          <TabsList label="Atalhos do banco" className="recrut-banco__atalhos">
            {SEGMENTOS.map((s) => {
              const n =
                p.segmentos?.[
                  s.valor as keyof NonNullable<PaginaDoBanco["segmentos"]>
                ];
              return (
                <TabsTrigger
                  key={s.valor}
                  id={`banco-aba-${s.valor}`}
                  selected={segmento === s.valor}
                  controls="banco-painel"
                  onClick={() => setSegmento(s.valor)}
                >
                  {s.rotulo}
                  {n === undefined ? null : (
                    <>
                      <span className="recrut__so-leitor">
                        {` (${formatarInteiro(n)})`}
                      </span>
                      <span
                        className="recrut-banco__atalho-contagem"
                        aria-hidden="true"
                      >
                        {formatarInteiro(n)}
                      </span>
                    </>
                  )}
                </TabsTrigger>
              );
            })}
          </TabsList>

          <div
            id="banco-painel"
            role="tabpanel"
            aria-labelledby={`banco-aba-${segmento}`}
            className="recrut"
          >
            {p.total === 0 ? (
              <div className="recrut__cartao recrut-banco__vazio">
                <EmptyState
                  headingLevel={2}
                  icon={<IconePessoas tamanho={24} />}
                  title={
                    buscaAplicada.trim()
                      ? `Ninguém encontrado para “${buscaAplicada.trim()}”`
                      : "Ninguém com esses filtros"
                  }
                  description="Tente outro nome, CPF ou e-mail, ou tire alguns filtros."
                  action={
                    <Button variant="secondary" onClick={limparTudo}>
                      Limpar busca e filtros
                    </Button>
                  }
                />
              </div>
            ) : (
              <div className="recrut__cartao recrut__rolagem">
                <table className="recrut__tabela recrut-banco__tabela">
                  <thead>
                    <tr>
                      <th scope="col" className="recrut-banco__marca">
                        <input
                          type="checkbox"
                          aria-label={
                            todos ? "Desmarcar a página" : "Marcar a página"
                          }
                          checked={todos}
                          ref={(el) => {
                            if (el)
                              el.indeterminate = marcados.length > 0 && !todos;
                          }}
                          onChange={() =>
                            setSelecao(
                              todos
                                ? new Set()
                                : new Set(daPagina.map((t) => t.id)),
                            )
                          }
                        />
                      </th>
                      <th scope="col">Pessoa</th>
                      <th scope="col">Local</th>
                      <th scope="col">Experiência</th>
                      <th scope="col">Vagas</th>
                      <th scope="col">Origem</th>
                      <th scope="col">Atualizado</th>
                      <th scope="col">
                        <span className="recrut__so-leitor">Ações</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {p.itens.map((t) => (
                      <LinhaDoBanco
                        key={t.id}
                        t={t}
                        marcada={selecao.has(t.id)}
                        onMarcar={() => marcar(t.id)}
                        onAbrir={(aba) => abrir(t, aba)}
                        onExcluir={() => setExcluirUm(t)}
                      />
                    ))}
                  </tbody>
                </table>
                <PaginacaoMostrando
                  rotulo="Páginas do banco"
                  pagina={p.pagina}
                  porPagina={p.porPagina}
                  total={p.total}
                  onIrPara={setPagina}
                />
              </div>
            )}
          </div>
        </>
      )}

      {marcados.length > 0 ? (
        <div
          className="recrut__barra-lote recrut-banco__lote"
          role="toolbar"
          aria-label="Ações das pessoas selecionadas"
        >
          <strong aria-live="polite">{textoDaSelecao(marcados.length)}</strong>
          <Button variant="primary" onClick={() => setLevarLote(true)}>
            <IconeMaleta tamanho={16} />
            Adicionar a uma vaga
          </Button>
          <Button variant="danger" onClick={() => setExcluirLote(true)}>
            Excluir do banco
          </Button>
          <IconButton
            label="Limpar seleção (Esc)"
            title="Limpar seleção (Esc)"
            variant="subtle"
            icon={<IconeFechar tamanho={16} />}
            onClick={() => setSelecao(new Set())}
          />
        </div>
      ) : null}

      <JanelaDeCadastrarPessoa
        cliente={cliente}
        aberta={janela === "cadastrar"}
        onFechar={() => setJanela(null)}
        onAbrirExistente={(id) => {
          setJanela(null);
          onNavegar({ tela: "talento", talentoId: id });
        }}
        onFeito={(r) => {
          setJanela(null);
          avisar(`${r.nome} entrou no banco`, {
            ...(r.vaga
              ? { texto: "E entrou em Inscritos na vaga escolhida." }
              : {}),
            ...(r.falhaNaVaga
              ? {
                  texto: "Mas não deu para pôr na vaga; tente pelo perfil.",
                  tom: "erro" as const,
                }
              : {}),
          });
          carregar();
        }}
      />
      <JanelaDeFiltrosDoBanco
        cliente={cliente}
        aberta={janela === "filtros"}
        filtros={filtros}
        base={{
          segmento,
          ...(buscaAplicada.trim() ? { busca: buscaAplicada.trim() } : {}),
        }}
        facetas={p?.facetas}
        onFechar={() => setJanela(null)}
        onAplicar={(f) => {
          setFiltros(f);
          setJanela(null);
        }}
      />
      <JanelaDeLevarParaVaga
        cliente={cliente}
        aberta={levarLote}
        pessoas={marcados.map((t) => ({ id: t.id, nome: nomeCompleto(t) }))}
        onFechar={() => setLevarLote(false)}
        onFeito={(r, vagaId) => {
          setLevarLote(false);
          setSelecao(new Set());
          const a = avisoDeLevarAVaga(r, nomeDoUnico);
          avisar(a.titulo, {
            ...(a.texto ? { texto: a.texto } : {}),
            acao: {
              rotulo: "Ver vaga",
              onClick: () =>
                onNavegar({
                  tela: "vaga",
                  vagaId,
                  aba: "candidatos",
                  vista: "quadro",
                }),
            },
          });
          carregar();
        }}
      />
      <JanelaDeExcluirDoBanco
        aberta={excluirLote}
        quantidade={marcados.length}
        onFechar={() => setExcluirLote(false)}
        excluir={(confirmacao) =>
          cliente.excluirTalentos(
            marcados.map((t) => t.id),
            confirmacao,
          )
        }
        onFeito={(n) => {
          setExcluirLote(false);
          setSelecao(new Set());
          avisar(
            `${plural(n, "pessoa excluída", "pessoas excluídas")} do banco`,
            {
              texto: "A cópia de segurança fica guardada por 90 dias.",
            },
          );
          carregar();
        }}
      />
      <JanelaDeExcluirPessoa
        aberta={excluirUm !== null}
        nome={excluirUm ? nomeCompleto(excluirUm) : ""}
        onFechar={() => setExcluirUm(null)}
        excluir={(confirmacao) =>
          excluirUm
            ? cliente.excluirTalento(excluirUm.id, confirmacao)
            : Promise.resolve(null)
        }
        onFeito={() => {
          const nome = excluirUm ? nomeCompleto(excluirUm) : "";
          setExcluirUm(null);
          avisar(`${nome} saiu do banco`, {
            texto: "A cópia de segurança fica guardada por 90 dias.",
          });
          carregar();
        }}
      />
    </div>
  );
}

function ItemComDescricao({
  titulo,
  descricao,
}: {
  readonly titulo: string;
  readonly descricao: string;
}) {
  return (
    <span className="recrut-banco__item-menu">
      <span>{titulo}</span>
      <span className="recrut__mudo">{descricao}</span>
    </span>
  );
}

/** Os três cartões do topo (com ícone, número e subtexto). */
function ResumoDoBanco({
  resumo,
}: {
  readonly resumo: PaginaDoBanco["resumo"];
}) {
  const ultimos30 = resumo.ultimos30 ?? 0;
  const vagas = resumo.vagasEmProcesso ?? 0;
  const cartoes: {
    icone: ReactNode;
    rotulo: string;
    valor: number;
    rodape: string;
  }[] = [
    {
      icone: <IconePessoas tamanho={18} />,
      rotulo: "Pessoas no banco",
      valor: resumo.total,
      rodape: `${ultimos30} ${ultimos30 === 1 ? "entrou" : "entraram"} nos últimos 30 dias`,
    },
    {
      icone: <IconeMaleta tamanho={18} />,
      rotulo: "Em processo agora",
      valor: resumo.emProcesso,
      rodape:
        vagas > 0
          ? `Em ${plural(vagas, "vaga aberta", "vagas abertas")}`
          : "Nenhuma vaga aberta com gente do banco",
    },
    {
      icone: <IconeLink tamanho={18} />,
      rotulo: "Cadastro aberto",
      valor: resumo.cadastroAberto,
      rodape: "Vieram pelo link da página de carreiras",
    },
  ];
  return (
    <section className="recrut__resumo" aria-label="Resumo do banco">
      {cartoes.map((c) => (
        <div
          key={c.rotulo}
          className="recrut__indicador recrut-banco__indicador"
        >
          <span className="recrut-banco__indicador-topo">
            <span className="recrut-banco__indicador-icone" aria-hidden="true">
              {c.icone}
            </span>
            {c.rotulo}
          </span>
          <span className="recrut__indicador-valor">
            {formatarInteiro(c.valor)}
          </span>
          <span className="recrut__mudo recrut__detalhe">{c.rodape}</span>
        </div>
      ))}
    </section>
  );
}

function LinhaDoBanco({
  t,
  marcada,
  onMarcar,
  onAbrir,
  onExcluir,
}: {
  readonly t: ItemDoBanco;
  readonly marcada: boolean;
  readonly onMarcar: () => void;
  readonly onAbrir: (aba?: AbaDoTalento) => void;
  readonly onExcluir: () => void;
}) {
  const nome = nomeCompleto(t);
  const local = localDaPessoa(t);
  const vagas = colunaDeVagas(t);
  return (
    <tr
      className={
        marcada
          ? "recrut-banco__linha recrut-banco__linha--marcada"
          : "recrut-banco__linha"
      }
      onClick={() => onAbrir()}
    >
      <td className="recrut-banco__marca" onClick={(e) => e.stopPropagation()}>
        <input
          type="checkbox"
          aria-label={`Selecionar ${nome}`}
          checked={marcada}
          onChange={onMarcar}
        />
      </td>
      <td>
        <span className="recrut-banco__pessoa">
          <span className="recrut-banco__avatar" aria-hidden="true">
            {iniciais(nome)}
          </span>
          <span className="recrut-banco__pessoa-texto">
            <span>
              <button
                type="button"
                className="recrut__link recrut-banco__nome"
                onClick={(e) => {
                  e.stopPropagation();
                  onAbrir();
                }}
              >
                {nome}
              </button>
              {t.novo ? (
                <>
                  {" "}
                  <StatusBadge variant="info">Novo</StatusBadge>
                </>
              ) : null}
            </span>
            <span className="recrut__mudo">
              {t.cargoDesejado ?? "Sem cargo informado"}
            </span>
          </span>
        </span>
      </td>
      <td>{local ?? <span className="recrut__mudo">—</span>}</td>
      <td>
        {t.experiencia ? (
          EXPERIENCIAS[t.experiencia]
        ) : (
          <span className="recrut__mudo">—</span>
        )}
      </td>
      <td>
        <CelulaDeVagas c={vagas} onVer={() => onAbrir("vagas")} />
      </td>
      <td>{ORIGEM_NA_LISTA[t.origem]}</td>
      <td className="recrut__mudo">
        {quandoAtualizado(t.atualizadoEm ?? t.criadoEm)}
      </td>
      <td className="recrut-banco__acao" onClick={(e) => e.stopPropagation()}>
        <IconButton
          className="recrut-banco__excluir"
          label={`Excluir ${nome} do banco`}
          title="Excluir do banco"
          variant="subtle"
          icon={<IconeRemover tamanho={16} />}
          onClick={onExcluir}
        />
      </td>
    </tr>
  );
}

function CelulaDeVagas({
  c,
  onVer,
}: {
  readonly c: ColunaDeVagas;
  readonly onVer: () => void;
}) {
  const ver = (texto: string) => (
    <button
      type="button"
      className="recrut__link"
      onClick={(e) => {
        e.stopPropagation();
        onVer();
      }}
    >
      {texto}
    </button>
  );
  switch (c.tipo) {
    case "colaborador":
      return <StatusBadge variant="success">Virou colaborador</StatusBadge>;
    case "nenhuma":
      return <span className="recrut__mudo">Nenhuma</span>;
    case "varias":
      return ver(`${c.n} vagas`);
    case "uma":
      return (
        <span className="recrut-banco__pessoa-texto">
          <span>{c.titulo}</span>
          <span className="recrut__mudo">{c.etapa}</span>
        </span>
      );
    case "anteriores":
      return (
        <span className="recrut-banco__pessoa-texto">
          {ver(plural(c.n, "processo anterior", "processos anteriores"))}
          <span className="recrut__mudo">
            {c.n === 1 ? c.titulo : `Último: ${c.titulo}`} · {c.etapa}
          </span>
        </span>
      );
  }
}

/**
 * A janela "Filtrar talentos": situação e origem em caixas (com quantas
 * pessoas cada uma tem), experiência em pílulas e a cidade numa lista; o
 * botão diz quantas pessoas a escolha mostra.
 */
function JanelaDeFiltrosDoBanco({
  cliente,
  aberta,
  filtros,
  base,
  facetas,
  onFechar,
  onAplicar,
}: {
  readonly cliente: ClienteDoRecrutamento;
  readonly aberta: boolean;
  readonly filtros: FiltrosDaJanela;
  readonly base: FiltrosDoBanco;
  readonly facetas: PaginaDoBanco["facetas"];
  readonly onFechar: () => void;
  readonly onAplicar: (f: FiltrosDaJanela) => void;
}) {
  const [rascunho, setRascunho] = useState<FiltrosDaJanela>(filtros);
  const [resultados, setResultados] = useState<number | null>(null);
  useEffect(() => {
    if (aberta) setRascunho(filtros);
    // Só ao abrir: os filtros aplicados viram o rascunho.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberta]);
  // Quantas pessoas a escolha mostra (o servidor conta; espera 250 ms).
  const chaveDaBase = JSON.stringify(base);
  useEffect(() => {
    if (!aberta) return;
    let vivo = true;
    setResultados(null);
    const t = window.setTimeout(() => {
      cliente
        .talentos({ ...base, ...filtrosParaOServidor(rascunho), pagina: 1 })
        .then((r) => vivo && setResultados(r.total))
        .catch(() => vivo && setResultados(null));
    }, 250);
    return () => {
      vivo = false;
      window.clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberta, rascunho, cliente, chaveDaBase]);

  function alternar<K extends "situacoes" | "origens" | "experiencias">(
    grupo: K,
    valor: FiltrosDaJanela[K][number],
  ) {
    setRascunho((r) => {
      const atual = r[grupo] as readonly string[];
      return {
        ...r,
        [grupo]: atual.includes(valor)
          ? atual.filter((x) => x !== valor)
          : [...atual, valor],
      };
    });
  }
  const locais = facetas?.locais ?? [];
  return (
    <Sheet
      aberto={aberta}
      titulo="Filtrar talentos"
      descricao="Marque as opções e veja os resultados."
      icone={<IconeFiltrar tamanho={20} />}
      onFechar={onFechar}
      rodape={
        <>
          <Button variant="subtle" onClick={() => setRascunho(FILTROS_VAZIOS)}>
            Limpar filtros
          </Button>
          <Button variant="primary" onClick={() => onAplicar(rascunho)}>
            {resultados === null
              ? "Ver resultados"
              : `Ver ${plural(resultados, "resultado", "resultados")}`}
          </Button>
        </>
      }
    >
      <div className="recrut-banco__gaveta">
        <fieldset className="recrut-banco__grupo">
          <legend>Situação</legend>
          <ul className="recrut-banco__opcoes">
            {(
              Object.keys(SITUACOES_DO_FILTRO) as SituacaoDoFiltroDoBanco[]
            ).map((s) => (
              <li key={s}>
                <label>
                  <input
                    type="checkbox"
                    checked={rascunho.situacoes.includes(s)}
                    onChange={() => alternar("situacoes", s)}
                  />
                  <span className="recrut-banco__opcao-texto">
                    {SITUACOES_DO_FILTRO[s]}
                  </span>
                  {facetas ? (
                    <span className="recrut__mudo">{facetas.situacao[s]}</span>
                  ) : null}
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
        <fieldset className="recrut-banco__grupo">
          <legend>Origem</legend>
          <ul className="recrut-banco__opcoes">
            {(Object.keys(ORIGEM_DO_TALENTO) as OrigemDoTalento[]).map((o) => (
              <li key={o}>
                <label>
                  <input
                    type="checkbox"
                    checked={rascunho.origens.includes(o)}
                    onChange={() => alternar("origens", o)}
                  />
                  <span className="recrut-banco__opcao-texto">
                    {ORIGEM_DO_TALENTO[o]}
                  </span>
                  {facetas ? (
                    <span className="recrut__mudo">{facetas.origem[o]}</span>
                  ) : null}
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
        <fieldset className="recrut-banco__grupo">
          <legend>Experiência</legend>
          <div className="recrut-banco__pilulas">
            {(Object.keys(EXPERIENCIAS) as Experiencia[]).map((e) => (
              <button
                key={e}
                type="button"
                className="recrut__chip"
                aria-pressed={rascunho.experiencias.includes(e)}
                onClick={() => alternar("experiencias", e)}
              >
                {EXPERIENCIAS[e]}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset className="recrut-banco__grupo">
          <legend>Local</legend>
          <ListaDeEscolha
            aria-label="Local"
            opcoes={[
              { valor: "", rotulo: "Qualquer lugar" },
              ...locais.map((l) => ({
                valor: l.valor,
                rotulo: l.rotulo,
                descricao: plural(l.n, "pessoa", "pessoas"),
              })),
            ]}
            valor={rascunho.local ?? ""}
            onMudar={(v) => setRascunho((r) => ({ ...r, local: v || null }))}
          />
          <span className="recrut__contador">
            As cidades onde há mais gente do banco.
          </span>
        </fieldset>
      </div>
    </Sheet>
  );
}

/** R-106: a confirmação da exclusão em lote (LGPD). */
function JanelaDeExcluirDoBanco({
  aberta,
  quantidade,
  onFechar,
  excluir,
  onFeito,
}: {
  readonly aberta: boolean;
  readonly quantidade: number;
  readonly onFechar: () => void;
  readonly excluir: (confirmacao: string) => Promise<{ excluidos: number }>;
  readonly onFeito: (excluidos: number) => void;
}) {
  const [texto, setTexto] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  useEffect(() => {
    if (!aberta) return;
    setTexto("");
    setErro("");
  }, [aberta]);

  async function confirmar() {
    setOcupado(true);
    setErro("");
    try {
      const r = await excluir(texto.trim());
      onFeito(r.excluidos);
    } catch {
      setErro(
        "Não foi possível excluir. Ninguém foi apagado; atualize a lista e tente de novo.",
      );
    } finally {
      setOcupado(false);
    }
  }

  const quem = plural(quantidade, "pessoa", "pessoas");
  const confere = texto.trim() === String(quantidade);
  return (
    <Dialog
      aberto={aberta}
      titulo={`Excluir ${quem} do banco?`}
      descricao="Para pedidos de exclusão (LGPD). Saem na hora das listas, quadros e buscas, com candidaturas, currículos e anotações. A cópia de segurança fica 90 dias e depois é apagada de vez."
      bloqueado={ocupado}
      destrutiva
      papel="alertdialog"
      onFechar={onFechar}
      rodape={
        <FormActions>
          <Button
            variant="secondary"
            onClick={onFechar}
            disabled={ocupado}
            data-acao-segura
          >
            Cancelar
          </Button>
          <Button
            variant="danger"
            onClick={() => void confirmar()}
            disabled={ocupado || !confere || quantidade === 0}
          >
            {`Excluir ${quem}`}
          </Button>
        </FormActions>
      }
    >
      <label className="recrut__campo">
        <span>Para confirmar, escreva {quantidade}</span>
        <input
          value={texto}
          inputMode="numeric"
          disabled={ocupado}
          onChange={(e) => setTexto(e.target.value)}
          autoComplete="off"
        />
      </label>
      {erro ? (
        <p className="recrut__erro" role="alert">
          {erro}
        </p>
      ) : null}
    </Dialog>
  );
}

// ------------------------------------------------------------- o perfil

/** CPF com a máscara, para editar. */
const cpfParaEditar = (cpf: string | null) =>
  cpf && cpf.length === 11 ? cpfLegivel(cpf) : (cpf ?? "");

/** R-107: os dados do perfil no formato dos campos do cadastro manual. */
export function dadosDoTalento(t: Perfil["talento"]): DadosDigitados {
  return {
    nome: t.nome,
    sobrenome: t.sobrenome ?? "",
    email: t.email,
    cpf: cpfParaEditar(t.cpf),
    telefone: t.telefone ? telefoneLegivel(t.telefone) : "",
    cidade: t.cidade ?? "",
    uf: t.uf ?? "",
    cargoDesejado: t.cargoDesejado ?? "",
    experiencia: t.experiencia ?? "",
  };
}

type CandidaturaDoPerfil = Perfil["candidaturas"][number];

/** Em andamento numa vaga aberta (fora aprovados, reprovados e contratados). */
export function emAndamento(c: CandidaturaDoPerfil): boolean {
  return (
    c.vaga.situacao === "publicada" &&
    c.etapa !== "aprovados" &&
    c.etapa !== "reprovados" &&
    !c.colaboradorId
  );
}

/** O "Resultado" da candidatura na aba Vagas do perfil. */
export function resultadoDaCandidatura(c: CandidaturaDoPerfil): {
  titulo: string;
  detalhe: string | null;
} {
  if (c.colaboradorId) return { titulo: "Contratado", detalhe: null };
  if (c.etapa === "aprovados") return { titulo: "Aprovado", detalhe: null };
  if (c.etapa === "reprovados")
    return { titulo: "Reprovado", detalhe: c.motivo ?? null };
  if (c.vaga.situacao !== "publicada")
    return { titulo: "Vaga encerrada", detalhe: null };
  return { titulo: "Em andamento", detalhe: null };
}

const ROTULO_DA_ABA: Readonly<Record<AbaDoTalento, string>> = {
  resumo: "Resumo",
  curriculo: "Currículo",
  vagas: "Vagas",
  anotacoes: "Anotações",
  dados: "Dados",
};

export function PerfilDoTalento({
  cliente,
  talentoId,
  aba = "resumo",
  onNavegar,
}: {
  readonly cliente: ClienteDoRecrutamento;
  readonly talentoId: string;
  readonly aba?: AbaDoTalento;
  readonly onNavegar: (
    rota: RotaDeRecrutamento,
    opcoes?: { substituir?: boolean },
  ) => void;
}) {
  const avisar = useAvisar();
  const [p, setP] = useState<Perfil | null>(null);
  const [falha, setFalha] = useState<"nao_achou" | "conexao" | null>(null);
  const [levar, setLevar] = useState(false);
  const [excluir, setExcluir] = useState(false);
  const [editar, setEditar] = useState(false);
  const [nota, setNota] = useState("");
  const [salvandoNota, setSalvandoNota] = useState(false);

  const carregar = useCallback(() => {
    setFalha(null);
    cliente
      .talento(talentoId)
      .then(setP)
      .catch((e) =>
        setFalha(
          e instanceof ErroDoRecrutamento && e.status === 404
            ? "nao_achou"
            : "conexao",
        ),
      );
  }, [cliente, talentoId]);
  useEffect(carregar, [carregar]);

  const irPara = useCallback(
    (a: AbaDoTalento) =>
      onNavegar(
        a === "resumo"
          ? { tela: "talento", talentoId }
          : { tela: "talento", talentoId, aba: a },
        { substituir: true },
      ),
    [onNavegar, talentoId],
  );

  async function copiarLink() {
    try {
      await navigator.clipboard.writeText(
        linkCompleto(
          fragmentoDaRotaDeRecrutamento({ tela: "talento", talentoId }),
        ),
      );
      avisar("Link do perfil copiado", {
        texto:
          "Só quem tem acesso ao Recrutamento desta empresa consegue abrir.",
      });
    } catch {
      avisar("Não foi possível copiar o link. Tente de novo.", { tom: "erro" });
    }
  }

  async function anotar(e: FormEvent) {
    e.preventDefault();
    if (!nota.trim()) return;
    setSalvandoNota(true);
    try {
      await cliente.anotarTalento(talentoId, nota.trim());
      setNota("");
      avisar("Anotação salva");
      carregar();
    } catch {
      avisar("Não foi possível salvar a anotação. Tente de novo.", {
        tom: "erro",
      });
    } finally {
      setSalvandoNota(false);
    }
  }

  async function apagarNota(id: string) {
    try {
      await cliente.excluirAnotacao(id);
      avisar("Anotação apagada");
      carregar();
    } catch {
      avisar("Não foi possível apagar a anotação.", { tom: "erro" });
    }
  }

  const topo = (
    <div className="recrut-perfil__navegacao">
      <button
        type="button"
        className="recrut__voltar"
        onClick={() => onNavegar({ tela: "banco" })}
      >
        <IconeVoltar tamanho={16} />
        Banco de talentos
      </button>
      <AnteriorEProxima
        talentoId={talentoId}
        onIr={(id) =>
          onNavegar(
            aba === "resumo"
              ? { tela: "talento", talentoId: id }
              : { tela: "talento", talentoId: id, aba },
          )
        }
      />
    </div>
  );
  if (falha) {
    return (
      <div className="recrut">
        {topo}
        <h1
          id={RECRUTAMENTO_TITULO_ID}
          tabIndex={-1}
          className="recrut__so-leitor"
        >
          Perfil do talento
        </h1>
        <div className="recrut__cartao recrut-banco__vazio">
          {falha === "nao_achou" ? (
            <EmptyState
              icon={<IconeMaleta tamanho={26} />}
              title="Pessoa não encontrada"
              description="Ela pode ter saído do banco de talentos, ou o link está incompleto."
              action={
                <Button
                  variant="secondary"
                  onClick={() => onNavegar({ tela: "banco" })}
                >
                  Voltar para o banco
                </Button>
              }
            />
          ) : (
            <EmptyState
              title="Não foi possível abrir esta pessoa"
              description="Pode ser a conexão. Nada foi perdido."
              action={
                <Button variant="secondary" onClick={carregar}>
                  Tentar de novo
                </Button>
              }
            />
          )}
        </div>
      </div>
    );
  }
  if (!p) {
    return (
      <div className="recrut" aria-busy="true">
        {topo}
        <h1 id={RECRUTAMENTO_TITULO_ID} tabIndex={-1}>
          Perfil do talento
        </h1>
        <Esqueleto anunciar={false} rotulo="Carregando…" linhas={3} compacto />
      </div>
    );
  }
  const t = p.talento;
  const nome = nomeCompleto(t);
  const atual = p.curriculos.find((c) => c.situacao === "aprovado");
  const local = localDaPessoa(t);
  const emProcesso = p.candidaturas.filter(emAndamento);
  const contagem: Partial<Record<AbaDoTalento, number>> = {
    vagas: p.candidaturas.length,
    anotacoes: p.anotacoes.length,
  };
  const naoInformado = (texto: string | null, feminino = false) =>
    texto ?? (
      <span className="recrut__mudo">
        {feminino ? "Não informada" : "Não informado"}
      </span>
    );
  const abrirCandidatura = (c: CandidaturaDoPerfil) =>
    onNavegar({ tela: "candidato", vagaId: c.vaga.id, candidaturaId: c.id });
  const ultimaNota = p.anotacoes[0];

  return (
    <div className="recrut">
      {topo}
      <section className="recrut__cartao recrut-perfil__topo">
        <div className="recrut-perfil__identidade">
          <span
            className="recrut-banco__avatar recrut-banco__avatar--grande"
            aria-hidden="true"
          >
            {iniciais(nome)}
          </span>
          <div className="recrut-perfil__nome">
            <h1 id={RECRUTAMENTO_TITULO_ID} tabIndex={-1}>
              {nome}
            </h1>
            <p className="recrut__subtitulo">
              {[t.cargoDesejado, `no banco desde ${dataCurta(t.criadoEm)}`]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          <div className="recrut__acoes">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <IconButton
                  label="Mais ações do perfil"
                  icon={<IconeMaisAcoes tamanho={16} />}
                />
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem
                  icone={<IconeEditar tamanho={16} />}
                  onSelect={() => setEditar(true)}
                >
                  Editar dados
                </DropdownMenuItem>
                <DropdownMenuItem
                  icone={<IconeBaixarArquivo tamanho={16} />}
                  disabled={!atual}
                  onSelect={() => {
                    if (atual)
                      window.location.href = cliente.urlDoCurriculo(atual.id);
                  }}
                >
                  Baixar currículo
                </DropdownMenuItem>
                <DropdownMenuItem
                  icone={<IconeLink tamanho={16} />}
                  onSelect={() => void copiarLink()}
                >
                  Copiar link do perfil
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="recrut-banco__item-perigo"
                  icone={<IconeRemover tamanho={16} />}
                  onSelect={() => setExcluir(true)}
                >
                  <ItemComDescricao
                    titulo="Excluir do banco"
                    descricao="Para pedidos de exclusão (LGPD). Cópia de segurança por 90 dias."
                  />
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button variant="primary" onClick={() => setLevar(true)}>
              <IconeMaleta tamanho={16} />
              Adicionar a uma vaga
            </Button>
          </div>
        </div>
        <dl className="recrut-perfil__contato">
          <div>
            <dt>E-mail</dt>
            <dd title={t.email}>{t.email}</dd>
          </div>
          <div>
            <dt>Telefone</dt>
            <dd>
              {naoInformado(t.telefone ? telefoneLegivel(t.telefone) : null)}
            </dd>
          </div>
          <div>
            <dt>Cidade</dt>
            <dd>{naoInformado(local, true)}</dd>
          </div>
          <div>
            <dt>Experiência</dt>
            <dd>
              {naoInformado(
                t.experiencia ? EXPERIENCIAS[t.experiencia] : null,
                true,
              )}
            </dd>
          </div>
        </dl>
      </section>

      <TabsList label="Seções da pessoa" className="recrut__abas">
        {(Object.keys(ROTULO_DA_ABA) as AbaDoTalento[]).map((a) => (
          <TabsTrigger
            key={a}
            id={`talento-aba-${a}`}
            selected={aba === a}
            controls="talento-painel"
            onClick={() => irPara(a)}
          >
            {ROTULO_DA_ABA[a]}
            {contagem[a] ? ` (${contagem[a]})` : ""}
          </TabsTrigger>
        ))}
      </TabsList>

      <div
        id="talento-painel"
        role="tabpanel"
        aria-labelledby={`talento-aba-${aba}`}
        className="recrut"
      >
        {aba === "resumo" ? (
          <div className="recrut__ficha">
            <section
              className="recrut__secao"
              aria-labelledby="talento-processo"
            >
              <h2 id="talento-processo">Em processo</h2>
              {emProcesso.length === 0 ? (
                <p className="recrut__mudo recrut-perfil__texto">
                  {p.candidaturas.length > 0
                    ? "Não está em nenhuma vaga aberta agora."
                    : "Ainda não participou de nenhuma vaga."}{" "}
                  <button
                    type="button"
                    className="recrut__link"
                    onClick={() => setLevar(true)}
                  >
                    Adicionar a uma vaga
                  </button>
                </p>
              ) : (
                <ul className="recrut-perfil__processos">
                  {emProcesso.map((c) => (
                    <li key={c.id}>
                      <span className="recrut-banco__pessoa-texto">
                        <strong>{c.vaga.titulo}</strong>
                        <span className="recrut__mudo">
                          {NOME_DA_ETAPA[c.etapa]} · desde{" "}
                          {dataCurta(c.etapaDesde).slice(0, 5)}
                        </span>
                      </span>
                      <Button
                        variant="secondary"
                        onClick={() => abrirCandidatura(c)}
                      >
                        Abrir
                        <IconeAvancar tamanho={14} />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <aside className="recrut">
              <section
                className="recrut__secao"
                aria-labelledby="talento-origem"
              >
                <h2 id="talento-origem">Origem</h2>
                <dl className="recrut-perfil__linhas">
                  <div>
                    <dt>Entrou por</dt>
                    <dd>{ORIGEM_DO_TALENTO[t.origem]}</dd>
                  </div>
                  <div>
                    <dt>Primeira vez</dt>
                    <dd>{dataCurta(t.criadoEm)}</dd>
                  </div>
                  <div>
                    <dt>Pretende</dt>
                    <dd>{t.cargoDesejado ?? "Não informado"}</dd>
                  </div>
                  <div>
                    <dt>Última atualização</dt>
                    <dd>{quandoAtualizado(t.atualizadoEm ?? t.criadoEm)}</dd>
                  </div>
                </dl>
              </section>
              <section
                className="recrut__secao"
                aria-labelledby="talento-ultima"
              >
                <h2 id="talento-ultima">Última anotação</h2>
                {ultimaNota ? (
                  <>
                    <p className="recrut-perfil__nota">{ultimaNota.texto}</p>
                    <span className="recrut__contador">
                      {ultimaNota.autorNome ?? "RH"} ·{" "}
                      {dataCurta(ultimaNota.criadoEm).slice(0, 5)}
                    </span>
                    {p.anotacoes.length > 1 ? (
                      <button
                        type="button"
                        className="recrut__link"
                        onClick={() => irPara("anotacoes")}
                      >
                        Ver as {p.anotacoes.length} anotações
                      </button>
                    ) : null}
                  </>
                ) : (
                  <p className="recrut__mudo recrut-perfil__texto">
                    Nenhuma anotação ainda.{" "}
                    <button
                      type="button"
                      className="recrut__link"
                      onClick={() => irPara("anotacoes")}
                    >
                      Escrever uma
                    </button>
                  </p>
                )}
              </section>
            </aside>
          </div>
        ) : null}

        {aba === "vagas" ? (
          p.candidaturas.length === 0 ? (
            <div className="recrut__cartao recrut-banco__vazio">
              <EmptyState
                headingLevel={2}
                icon={<IconeMaleta tamanho={24} />}
                title="Ainda não participou de nenhuma vaga"
                description="Adicione a pessoa a uma vaga aberta: ela entra em Inscritos."
                action={
                  <Button variant="primary" onClick={() => setLevar(true)}>
                    Adicionar a uma vaga
                  </Button>
                }
              />
            </div>
          ) : (
            <div className="recrut__cartao recrut__rolagem">
              <table className="recrut__tabela recrut-banco__tabela">
                <thead>
                  <tr>
                    <th scope="col">Vaga</th>
                    <th scope="col">Etapa</th>
                    <th scope="col">Entrou em</th>
                    <th scope="col">Resultado</th>
                    <th scope="col">
                      <span className="recrut__so-leitor">Abrir</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {p.candidaturas.map((c) => {
                    const r = resultadoDaCandidatura(c);
                    const lugar = [c.vaga.cidade, c.vaga.uf]
                      .filter(Boolean)
                      .join(", ");
                    return (
                      <tr
                        key={c.id}
                        className="recrut-banco__linha"
                        onClick={() => abrirCandidatura(c)}
                      >
                        <td>
                          <span className="recrut-banco__pessoa-texto">
                            <button
                              type="button"
                              className="recrut__link recrut-banco__nome"
                              onClick={(e) => {
                                e.stopPropagation();
                                abrirCandidatura(c);
                              }}
                            >
                              {c.vaga.titulo}
                            </button>
                            <span className="recrut__mudo">
                              {c.vaga.situacao === "publicada"
                                ? ["Aberta", lugar].filter(Boolean).join(" · ")
                                : c.vaga.encerradaEm
                                  ? `Encerrada em ${dataCurta(c.vaga.encerradaEm)}`
                                  : "Encerrada"}
                            </span>
                          </span>
                        </td>
                        <td>
                          <StatusBadge
                            variant={
                              c.colaboradorId || c.etapa === "aprovados"
                                ? "success"
                                : c.etapa === "reprovados"
                                  ? "danger"
                                  : "neutral"
                            }
                          >
                            {c.colaboradorId
                              ? "Contratado"
                              : NOME_DA_ETAPA[c.etapa]}
                          </StatusBadge>
                        </td>
                        <td>{dataCurta(c.criadoEm)}</td>
                        <td>
                          <span className="recrut-banco__pessoa-texto">
                            <span>{r.titulo}</span>
                            {r.detalhe ? (
                              <span className="recrut__mudo">{r.detalhe}</span>
                            ) : null}
                          </span>
                        </td>
                        <td className="recrut__mudo" aria-hidden="true">
                          <IconeAvancar tamanho={14} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : null}

        {aba === "curriculo" ? (
          <section
            className="recrut__secao"
            aria-labelledby="talento-curriculo"
          >
            <h2 id="talento-curriculo">Currículo</h2>
            {atual ? (
              <>
                <span className="recrut__mudo">
                  {atual.formato.toUpperCase()} ·{" "}
                  {tamanhoLegivel(atual.tamanhoBytes)} ·{" "}
                  {dataCurta(atual.criadoEm)}
                </span>
                <VisualizadorDeCurriculo
                  cliente={cliente}
                  curriculo={atual}
                  nome={nome}
                />
              </>
            ) : (
              <p className="recrut__mudo recrut-perfil__texto">
                {p.curriculos.length > 0
                  ? "O currículo ainda está em verificação."
                  : "Ainda não há currículo no banco para esta pessoa."}
              </p>
            )}
            {p.curriculos.length > 1 ? (
              <p className="recrut__contador recrut-perfil__texto">
                {p.curriculos.length} versões guardadas.
              </p>
            ) : null}
          </section>
        ) : null}

        {aba === "anotacoes" ? (
          <section
            className="recrut__secao"
            aria-labelledby="talento-anotacoes"
          >
            <h2 id="talento-anotacoes">Anotações</h2>
            <form onSubmit={(e) => void anotar(e)} className="recrut__campo">
              <label className="recrut__so-leitor" htmlFor="talento-nota">
                Nova anotação
              </label>
              <textarea
                id="talento-nota"
                className="recrut__campo-texto"
                rows={3}
                maxLength={LIMITES.anotacao}
                placeholder="Escreva uma anotação sobre a pessoa…"
                value={nota}
                onChange={(e) => setNota(e.target.value)}
              />
              <span className="recrut__contador">
                Só o RH vê. A pessoa nunca vê as anotações.
              </span>
              <div>
                <Button
                  type="submit"
                  variant="secondary"
                  disabled={salvandoNota || !nota.trim()}
                >
                  Salvar anotação
                </Button>
              </div>
            </form>
            {p.anotacoes.map((a) => (
              <div key={a.id} className="recrut__nota">
                <div className="recrut__card-meta">
                  <span>{a.autorNome ?? "RH"}</span>
                  <span>{dataEHora(a.criadoEm)}</span>
                  {a.vagaTitulo ? <span>na vaga {a.vagaTitulo}</span> : null}
                </div>
                {a.texto}
                {a.minha ? (
                  <div>
                    <IconButton
                      label="Apagar esta anotação"
                      icon={<IconeRemover tamanho={16} />}
                      variant="subtle"
                      onClick={() => void apagarNota(a.id)}
                    />
                  </div>
                ) : null}
              </div>
            ))}
          </section>
        ) : null}

        {aba === "dados" ? (
          <section className="recrut__secao" aria-labelledby="talento-dados">
            <h2 id="talento-dados">Dados</h2>
            <dl className="recrut__dl">
              <dt>Nome</dt>
              <dd>{nome}</dd>
              <dt>E-mail</dt>
              <dd>{t.email}</dd>
              <dt>Telefone</dt>
              <dd>{telefoneLegivel(t.telefone)}</dd>
              <dt>CPF</dt>
              <dd>{cpfLegivel(t.cpf)}</dd>
              <dt>Cidade</dt>
              <dd>{local ?? "Não informada"}</dd>
              <dt>Cargo desejado</dt>
              <dd>{t.cargoDesejado ?? "Não informado"}</dd>
              <dt>Experiência</dt>
              <dd>
                {t.experiencia ? EXPERIENCIAS[t.experiencia] : "Não informada"}
              </dd>
              <dt>Sobre</dt>
              <dd>{t.sobre || "—"}</dd>
              <dt>Origem</dt>
              <dd>{ORIGEM_DO_TALENTO[t.origem]}</dd>
            </dl>
            <div>
              <Button variant="secondary" onClick={() => setEditar(true)}>
                <IconeEditar tamanho={16} />
                Editar dados
              </Button>
            </div>
          </section>
        ) : null}
      </div>

      <JanelaDeLevarParaVaga
        cliente={cliente}
        aberta={levar}
        pessoas={[{ id: t.id, nome }]}
        participa={
          new Map(
            p.candidaturas.map((c) => [
              c.vaga.id,
              c.colaboradorId ? "Contratado" : NOME_DA_ETAPA[c.etapa],
            ]),
          )
        }
        onFechar={() => setLevar(false)}
        onFeito={(r, vagaId) => {
          setLevar(false);
          avisar(avisoDeLevarAVaga(r, nome).titulo, {
            acao: {
              rotulo: "Ver vaga",
              onClick: () =>
                onNavegar({
                  tela: "vaga",
                  vagaId,
                  aba: "candidatos",
                  vista: "quadro",
                }),
            },
          });
          carregar();
        }}
      />
      <JanelaDeEditarTalento
        cliente={cliente}
        aberta={editar}
        talento={t}
        onFechar={() => setEditar(false)}
        onFeito={() => {
          setEditar(false);
          avisar("Dados atualizados");
          carregar();
        }}
      />
      <JanelaDeExcluirPessoa
        aberta={excluir}
        nome={nome}
        onFechar={() => setExcluir(false)}
        excluir={(confirmacao) => cliente.excluirTalento(t.id, confirmacao)}
        onFeito={() => {
          setExcluir(false);
          avisar(`${nome} saiu do banco`, {
            texto: "A cópia de segurança fica guardada por 90 dias.",
          });
          onNavegar({ tela: "banco" }, { substituir: true });
        }}
      />
    </div>
  );
}

/**
 * "Pessoa anterior" e "Próxima pessoa", na ordem da última lista vista
 * (as teclas K e J, ou as setas, também mudam fora dos campos).
 */
function AnteriorEProxima({
  talentoId,
  onIr,
}: {
  readonly talentoId: string;
  readonly onIr: (id: string) => void;
}) {
  const ordem = useMemo(() => lerOrdem(), []);
  const i = ordem.indexOf(talentoId);
  useEffect(() => {
    if (i < 0) return;
    const tecla = (e: KeyboardEvent) => {
      const alvo = e.target instanceof Element ? e.target : null;
      if (
        e.defaultPrevented ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        alvo?.closest(
          "input,textarea,select,[contenteditable=true],[role=dialog],[role=menu],[role=tablist]",
        )
      )
        return;
      const proximo = ordem[i + 1];
      const anterior = ordem[i - 1];
      if ((e.key === "j" || e.key === "ArrowRight") && proximo) onIr(proximo);
      if ((e.key === "k" || e.key === "ArrowLeft") && anterior) onIr(anterior);
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [i, ordem, onIr]);
  if (i < 0 || ordem.length < 2) return null;
  return (
    <div
      className="recrut-perfil__passos"
      role="group"
      aria-label="Outras pessoas da lista"
    >
      <IconButton
        label="Pessoa anterior (K)"
        variant="subtle"
        disabled={i === 0}
        icon={<IconeVoltar tamanho={14} />}
        onClick={() => {
          const id = ordem[i - 1];
          if (id) onIr(id);
        }}
      />
      <span>
        {i + 1} de {ordem.length}
      </span>
      <IconButton
        label="Próxima pessoa (J)"
        variant="subtle"
        disabled={i >= ordem.length - 1}
        icon={<IconeAvancar tamanho={14} />}
        onClick={() => {
          const id = ordem[i + 1];
          if (id) onIr(id);
        }}
      />
    </div>
  );
}

/** R-107: "Editar dados" — os mesmos campos e regras do cadastro manual. */
function JanelaDeEditarTalento({
  cliente,
  aberta,
  talento,
  onFechar,
  onFeito,
}: {
  readonly cliente: ClienteDoRecrutamento;
  readonly aberta: boolean;
  readonly talento: Perfil["talento"];
  readonly onFechar: () => void;
  readonly onFeito: () => void;
}) {
  const [inicial, setInicial] = useState<DadosDigitados>(() =>
    dadosDoTalento(talento),
  );
  const [d, setD] = useState<DadosDigitados>(inicial);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [ocupado, setOcupado] = useState(false);
  const [geral, setGeral] = useState("");

  useEffect(() => {
    if (!aberta) return;
    const base = dadosDoTalento(talento);
    setInicial(base);
    setD(base);
    setErros({});
    setGeral("");
    // Só ao abrir: recarregar o perfil não apaga o que está sendo digitado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberta]);

  async function salvar() {
    setOcupado(true);
    setErros({});
    setGeral("");
    try {
      await cliente.corrigirTalento(talento.id, pessoaDoRh(d, true));
      onFeito();
    } catch (e) {
      if (e instanceof ErroDoRecrutamento && e.campos.length > 0) {
        setErros(
          Object.fromEntries(
            e.campos.map((x) => [x.campo, textoDoMotivo(x.motivo)]),
          ),
        );
      } else setGeral("Não foi possível salvar. Nada mudou; tente de novo.");
    } finally {
      setOcupado(false);
    }
  }

  const alterado = JSON.stringify(d) !== JSON.stringify(inicial);
  return (
    <Dialog
      aberto={aberta}
      titulo={`Editar dados de ${nomeCompleto(talento)}`}
      descricao="Corrige o que veio errado. O currículo e as candidaturas já feitas não mudam."
      icone={<IconeEditar tamanho={20} />}
      bloqueado={ocupado}
      alterado={alterado}
      onFechar={onFechar}
      rodape={
        <FormActions>
          <Button variant="secondary" onClick={onFechar} disabled={ocupado}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            onClick={() => void salvar()}
            disabled={ocupado || !alterado}
          >
            Salvar dados
          </Button>
        </FormActions>
      }
    >
      <div className="recrut">
        <CamposDaPessoa
          dados={d}
          erros={erros}
          bloqueado={ocupado}
          rotulo="edição"
          arranjo="formulario"
          onMudar={(k, v) => setD((x) => ({ ...x, [k]: v }))}
        />
        {geral ? (
          <p className="recrut__erro" role="alert">
            {geral}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}

interface VagaParaLevar {
  readonly id: string;
  readonly titulo: string;
  readonly detalhe: string;
}

/**
 * "Adicionar a uma vaga": as vagas abertas em lista de escolha única (com
 * cidade e quantos candidatos); a vaga em que a pessoa já participa aparece
 * desabilitada, com a etapa. A pessoa entra em Inscritos; ninguém recebe
 * e-mail; quem já está na vaga não é duplicado.
 */
function JanelaDeLevarParaVaga({
  cliente,
  aberta,
  pessoas,
  participa,
  onFechar,
  onFeito,
}: {
  readonly cliente: ClienteDoRecrutamento;
  readonly aberta: boolean;
  readonly pessoas: readonly { id: string; nome: string }[];
  /** Só para uma pessoa: vaga → etapa em que já está. */
  readonly participa?: ReadonlyMap<string, string>;
  readonly onFechar: () => void;
  readonly onFeito: (
    r: { adicionados: number; jaEstavam: number },
    vagaId: string,
  ) => void;
}) {
  const [abertas, setAbertas] = useState<VagaParaLevar[] | null>(null);
  const [vagaId, setVagaId] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  useEffect(() => {
    if (!aberta) return;
    setVagaId("");
    setErro("");
    let vivo = true;
    cliente
      .listarVagas()
      .then((l) => {
        if (!vivo) return;
        const lista = l.vagas
          .filter((v) => v.situacao === "publicada")
          .sort((a, b) => a.titulo.localeCompare(b.titulo, "pt-BR"))
          .map((v) => ({
            id: v.id,
            titulo: v.titulo,
            detalhe: [
              [v.cidade, v.uf].filter(Boolean).join(", "),
              plural(v.candidatos?.total ?? 0, "candidato", "candidatos"),
            ]
              .filter(Boolean)
              .join(" · "),
          }));
        setAbertas(lista);
        // Já vem escolhida a primeira vaga em que a pessoa ainda não está.
        setVagaId(lista.find((v) => !participa?.has(v.id))?.id ?? "");
      })
      .catch(
        () => vivo && setErro("Não foi possível carregar as vagas abertas."),
      );
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberta, cliente]);

  async function confirmar() {
    if (!vagaId || pessoas.length === 0) return;
    setOcupado(true);
    setErro("");
    try {
      const r =
        pessoas.length === 1 && pessoas[0]
          ? await cliente.adicionarAVaga(pessoas[0].id, vagaId)
          : await cliente.adicionarDoBanco(
              vagaId,
              pessoas.map((x) => x.id),
            );
      onFeito(r, vagaId);
    } catch {
      setErro(
        "Não foi possível adicionar à vaga. Confira se ela continua aberta e tente de novo.",
      );
    } finally {
      setOcupado(false);
    }
  }

  const uma = pessoas.length === 1;
  const nomes = pessoas.map((x) => x.nome);
  const quem =
    nomes.length <= 3
      ? nomes.length > 1
        ? `${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]}`
        : (nomes[0] ?? "")
      : `${nomes.slice(0, 2).join(", ")} e mais ${nomes.length - 2}`;
  return (
    <Dialog
      aberto={aberta}
      titulo={
        uma
          ? `Adicionar ${(pessoas[0]?.nome ?? "").split(" ")[0]} a uma vaga`
          : "Adicionar a uma vaga"
      }
      descricao={
        uma
          ? "Entra em Inscritos na vaga escolhida. Ninguém recebe e-mail."
          : `${quem}. Entram em Inscritos; quem já está na vaga não é duplicado.`
      }
      icone={<IconeMaleta tamanho={20} />}
      bloqueado={ocupado}
      onFechar={onFechar}
      rodape={
        <FormActions>
          <Button variant="secondary" onClick={onFechar} disabled={ocupado}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            onClick={() => void confirmar()}
            disabled={ocupado || !vagaId}
          >
            {uma
              ? "Adicionar à vaga"
              : `Adicionar ${plural(pessoas.length, "pessoa", "pessoas")}`}
          </Button>
        </FormActions>
      }
    >
      <fieldset className="recrut-banco__grupo">
        <legend>Vagas abertas</legend>
        <ul
          className="recrut-banco__destinos"
          aria-busy={abertas === null && !erro}
        >
          {abertas === null && !erro ? (
            <li className="recrut-banco__destinos-vazio">
              Carregando vagas abertas…
            </li>
          ) : abertas && abertas.length === 0 ? (
            <li className="recrut-banco__destinos-vazio">
              Nenhuma vaga aberta agora. Publique uma vaga para adicionar
              pessoas do banco.
            </li>
          ) : (
            (abertas ?? []).map((v) => {
              const ja = participa?.get(v.id);
              return (
                <li key={v.id}>
                  <label aria-disabled={ja ? true : undefined}>
                    <input
                      type="radio"
                      name="vaga-de-destino"
                      checked={vagaId === v.id}
                      disabled={!!ja}
                      onChange={() => setVagaId(v.id)}
                    />
                    <span className="recrut-banco__pessoa-texto">
                      <span>{v.titulo}</span>
                      <span className="recrut__mudo">
                        {ja ? `Já participa · ${ja}` : v.detalhe}
                      </span>
                    </span>
                  </label>
                </li>
              );
            })
          )}
        </ul>
      </fieldset>
      {erro ? (
        <p className="recrut__erro" role="alert">
          {erro}
        </p>
      ) : null}
    </Dialog>
  );
}

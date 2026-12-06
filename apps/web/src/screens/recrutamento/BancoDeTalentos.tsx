/**
 * T229 — R-24 e R-25: o banco de talentos da empresa (quem se candidatou ou
 * se cadastrou pela página de carreiras) e o perfil de cada pessoa: busca
 * (nome, e-mail, cargo e CPF a partir de 3 dígitos), segmentos, filtros,
 * 20 por página, link do cadastro aberto, levar para uma vaga aberta e a
 * exclusão pela LGPD.
 *
 * T231 — R-26 e D-28, D-39: importar currículos, cadastrar pessoa, a
 * planilha do banco (sem CPF) e o segmento "Adicionados pelo RH".
 *
 * T231 — R-106: seleção de linhas com ações em lote (levar a uma vaga,
 * excluir do banco, limpar com Esc). R-107: no perfil, editar dados, copiar
 * o link do perfil e escrever anotação. R-110: o currículo visto na tela.
 * R-114: filtro por cidade, cartão "Cadastro aberto", estado vazio com ações
 * e "Mostrando a–b de N".
 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { EmptyState, StatusBadge } from "../../components";
import {
  Button,
  Dialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  IconButton,
  ListaDeEscolha,
  TabsList,
  TabsTrigger,
} from "../../ui";
import {
  IconeAdicionarPessoa,
  IconeBaixarArquivo,
  IconeBuscar,
  IconeCopiar,
  IconeEditar,
  IconeEnviarArquivo,
  IconeLink,
  IconeMaisAcoes,
  IconePlanilha,
  IconeRemover,
  IconeVoltar,
} from "../../ui/icones";
import { diaCivilDeHoje } from "../../format/data";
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
import { FormActions } from "../../components";
import {
  ErroDoRecrutamento,
  type ClienteDoRecrutamento,
  type FiltrosDoBanco,
  type PaginaDoBanco,
  type PerfilDoTalento as Perfil,
  type SituacaoDoTalento,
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
  SITUACAO_DO_TALENTO,
  tamanhoLegivel,
  telefoneLegivel,
  UFS,
  vagas as qtdVagas,
} from "./regrasDoRecrutamento";
import {
  enderecoDoCadastro,
  fragmentoDaRotaDeRecrutamento,
  linkCompleto,
  RECRUTAMENTO_TITULO_ID,
  type RotaDeRecrutamento,
} from "./rotasDeRecrutamento";
import { JanelaDeExcluirPessoa } from "./FichaDoCandidato";
import { PaginacaoMostrando } from "./PaginacaoMostrando";
import { VisualizadorDeCurriculo } from "./VisualizadorDeCurriculo";
import "./RecrutamentoBanco.css";

const SEGMENTOS: readonly { valor: string; rotulo: string }[] = [
  { valor: "todos", rotulo: "Todos" },
  { valor: "em_processo", rotulo: "Em processo" },
  { valor: "ja_participaram", rotulo: "Já participaram" },
  { valor: "cadastro_aberto", rotulo: "Cadastro aberto" },
  { valor: "pelo_rh", rotulo: "Adicionados pelo RH" },
];

const VARIANTE_DA_SITUACAO: Readonly<
  Record<SituacaoDoTalento, "info" | "success" | "neutral">
> = {
  em_processo: "info",
  contratado: "success",
  ja_participou: "neutral",
  sem_processo: "neutral",
};

const opcoesDe = (mapa: Readonly<Record<string, string>>, todas: string) => [
  { valor: "", rotulo: todas },
  ...Object.entries(mapa).map(([valor, rotulo]) => ({ valor, rotulo })),
];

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

export function BancoDeTalentos({
  cliente,
  onNavegar,
}: {
  readonly cliente: ClienteDoRecrutamento;
  readonly onNavegar: (rota: RotaDeRecrutamento) => void;
}) {
  const avisar = useAvisar();
  const [f, setF] = useState<FiltrosDoBanco>({ segmento: "todos", pagina: 1 });
  const [busca, setBusca] = useState("");
  const [cidade, setCidade] = useState("");
  const [p, setP] = useState<PaginaDoBanco | null>(null);
  const [falhou, setFalhou] = useState(false);
  const pedido = useRef(0);
  const [cadastrar, setCadastrar] = useState(false);
  const [selecao, setSelecao] = useState<ReadonlySet<string>>(new Set());
  const [levarLote, setLevarLote] = useState(false);
  const [excluirLote, setExcluirLote] = useState(false);

  // A busca e a cidade esperam a pessoa parar de digitar (300 ms).
  useEffect(() => {
    const t = window.setTimeout(
      () =>
        setF((x) =>
          (x.busca ?? "") === busca && (x.cidade ?? "") === cidade
            ? x
            : { ...x, busca, cidade, pagina: 1 },
        ),
      300,
    );
    return () => window.clearTimeout(t);
  }, [busca, cidade]);

  const carregar = useCallback(() => {
    const n = ++pedido.current;
    setFalhou(false);
    cliente
      .talentos(f)
      .then((r) => n === pedido.current && setP(r))
      .catch(() => n === pedido.current && setFalhou(true));
  }, [cliente, f]);
  useEffect(carregar, [carregar]);
  // Trocar filtro ou página limpa a seleção (ela vale para o que se vê).
  useEffect(() => setSelecao(new Set()), [f]);

  // R-106: Esc limpa a seleção (com nenhuma janela aberta).
  const janelaAberta = cadastrar || levarLote || excluirLote;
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
      avisar("Link do cadastro copiado", {
        texto:
          "Quem se cadastrar por ele entra no banco com a origem Cadastro aberto.",
      });
    } catch {
      avisar("Não foi possível copiar o link. Tente de novo.", { tom: "erro" });
    }
  }

  async function exportar() {
    try {
      const r = await cliente.exportarBanco();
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

  const mudar = (parcial: FiltrosDoBanco) =>
    setF((x) => ({ ...x, ...parcial, pagina: 1 }));
  const comFiltro = !!(
    f.busca ||
    f.situacao ||
    f.origem ||
    f.experiencia ||
    f.uf ||
    f.cidade
  );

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

  return (
    <div className="recrut">
      <div className="recrut__cabecalho">
        <div>
          <h1 id={RECRUTAMENTO_TITULO_ID} tabIndex={-1}>
            Banco de talentos
          </h1>
          <p className="recrut__subtitulo">
            Quem se candidatou às vagas ou se cadastrou pela página de carreiras
            da empresa.
          </p>
        </div>
        <div className="recrut__acoes">
          <Button
            variant="secondary"
            onClick={() => onNavegar({ tela: "lista", aba: "abertas" })}
          >
            Ver vagas
          </Button>
          <Button variant="secondary" onClick={() => void copiarCadastro()}>
            <IconeCopiar tamanho={16} />
            Copiar link do cadastro
          </Button>
          <Button
            variant="primary"
            onClick={() => onNavegar({ tela: "importar", vagaId: null })}
          >
            <IconeEnviarArquivo tamanho={16} />
            Importar currículos
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <IconButton
                label="Mais ações do banco"
                icon={<IconeMaisAcoes tamanho={16} />}
              />
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem
                icone={<IconeAdicionarPessoa tamanho={16} />}
                onSelect={() => setCadastrar(true)}
              >
                Cadastrar pessoa
              </DropdownMenuItem>
              <DropdownMenuItem
                icone={<IconePlanilha tamanho={16} />}
                onSelect={() => void exportar()}
              >
                Exportar planilha (Excel)
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      <JanelaDeCadastrarPessoa
        cliente={cliente}
        aberta={cadastrar}
        onFechar={() => setCadastrar(false)}
        onFeito={(r) => {
          setCadastrar(false);
          avisar(
            r.jaNoBanco
              ? "Esta pessoa já estava no banco."
              : "Pessoa cadastrada no banco.",
          );
          if (r.jaNoBanco) onNavegar({ tela: "talento", talentoId: r.id });
          else carregar();
        }}
      />

      {p ? (
        <section className="recrut__resumo" aria-label="Resumo do banco">
          <div className="recrut__indicador">
            <span className="recrut__indicador-valor">{p.resumo.total}</span>
            <span className="recrut__indicador-rotulo">
              {p.resumo.total === 1 ? "pessoa no banco" : "pessoas no banco"}
            </span>
            {p.resumo.ultimos30 !== undefined ? (
              <span className="recrut__mudo recrut__detalhe">
                {p.resumo.ultimos30 === 1
                  ? "1 entrou nos últimos 30 dias"
                  : `${p.resumo.ultimos30} entraram nos últimos 30 dias`}
              </span>
            ) : null}
          </div>
          <div className="recrut__indicador">
            <span className="recrut__indicador-valor">
              {p.resumo.emProcesso}
            </span>
            <span className="recrut__indicador-rotulo">em processo agora</span>
            <span className="recrut__mudo recrut__detalhe">
              Participando de alguma vaga aberta
            </span>
          </div>
          <div className="recrut__indicador">
            <span className="recrut__indicador-valor">
              {p.resumo.cadastroAberto}
            </span>
            <span className="recrut__indicador-rotulo">
              pelo cadastro aberto
            </span>
            <span className="recrut__mudo recrut__detalhe">
              Chegaram pelo link da página de carreiras
            </span>
          </div>
        </section>
      ) : null}

      <TabsList label="Segmentos do banco" className="recrut__abas">
        {SEGMENTOS.map((s) => (
          <TabsTrigger
            key={s.valor}
            id={`banco-aba-${s.valor}`}
            selected={(f.segmento ?? "todos") === s.valor}
            controls="banco-painel"
            onClick={() => mudar({ segmento: s.valor })}
          >
            {s.rotulo}
          </TabsTrigger>
        ))}
      </TabsList>

      <div
        id="banco-painel"
        role="tabpanel"
        aria-labelledby={`banco-aba-${f.segmento ?? "todos"}`}
        className="recrut"
      >
        <div className="recrut__filtros">
          <label className="recrut__busca">
            <span className="recrut__so-leitor">Buscar no banco</span>
            <IconeBuscar tamanho={16} />
            <input
              type="search"
              placeholder="Buscar por nome, e-mail, cargo ou CPF"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
          </label>
          <ListaDeEscolha
            className="recrut__filtro"
            aria-label="Situação"
            opcoes={opcoesDe(SITUACAO_DO_TALENTO, "Situação: Todas")}
            valor={f.situacao ?? ""}
            onMudar={(situacao) => mudar({ situacao })}
          />
          <ListaDeEscolha
            className="recrut__filtro"
            aria-label="Origem"
            opcoes={opcoesDe(ORIGEM_DO_TALENTO, "Origem: Todas")}
            valor={f.origem ?? ""}
            onMudar={(origem) => mudar({ origem })}
          />
          <ListaDeEscolha
            className="recrut__filtro"
            aria-label="Experiência"
            opcoes={opcoesDe(EXPERIENCIAS, "Experiência: Todas")}
            valor={f.experiencia ?? ""}
            onMudar={(experiencia) => mudar({ experiencia })}
          />
          <label className="recrut__busca recrut-banco__busca-cidade">
            <span className="recrut__so-leitor">Cidade</span>
            <input
              type="search"
              placeholder="Cidade"
              maxLength={LIMITES.cidade}
              value={cidade}
              onChange={(e) => setCidade(e.target.value)}
            />
          </label>
          <ListaDeEscolha
            aria-label="UF"
            opcoes={[
              { valor: "", rotulo: "UF" },
              ...UFS.map((u) => ({ valor: u, rotulo: u })),
            ]}
            valor={f.uf ?? ""}
            onMudar={(uf) => mudar({ uf })}
          />
          {comFiltro ? (
            <Button
              variant="subtle"
              onClick={() => {
                setBusca("");
                setCidade("");
                setF({ segmento: f.segmento ?? "todos", pagina: 1 });
              }}
            >
              Limpar filtros
            </Button>
          ) : null}
        </div>

        {marcados.length > 0 ? (
          <div
            className="recrut__barra-lote"
            role="region"
            aria-label="Ações das pessoas selecionadas"
          >
            <strong>{textoDaSelecao(marcados.length)}</strong>
            <Button variant="primary" onClick={() => setLevarLote(true)}>
              Levar a uma vaga
            </Button>
            <Button variant="danger" onClick={() => setExcluirLote(true)}>
              Excluir do banco
            </Button>
            <Button variant="subtle" onClick={() => setSelecao(new Set())}>
              Limpar seleção (Esc)
            </Button>
          </div>
        ) : null}

        {falhou ? (
          <EmptyState
            title="Não foi possível carregar o banco"
            description="Pode ser a conexão. Ninguém foi apagado; tente de novo."
            action={<Button onClick={carregar}>Tentar de novo</Button>}
          />
        ) : !p ? (
          <p className="recrut__mudo" aria-busy="true">
            Carregando…
          </p>
        ) : p.total === 0 ? (
          comFiltro || f.segmento !== "todos" ? (
            <EmptyState
              headingLevel={2}
              title="Ninguém com esses filtros"
              description="Mude a busca ou limpe os filtros."
            />
          ) : (
            <EmptyState
              headingLevel={2}
              title="O banco de talentos começa aqui"
              description="Quem se candidata a uma vaga entra no banco automaticamente. Você também pode divulgar o link do cadastro aberto ou importar os currículos que já guarda."
              action={
                <span className="recrut__acoes">
                  <Button
                    variant="secondary"
                    onClick={() => void copiarCadastro()}
                  >
                    <IconeCopiar tamanho={16} />
                    Copiar link do cadastro
                  </Button>
                  <Button
                    variant="primary"
                    onClick={() =>
                      onNavegar({ tela: "importar", vagaId: null })
                    }
                  >
                    <IconeEnviarArquivo tamanho={16} />
                    Importar currículos
                  </Button>
                </span>
              }
            />
          )
        ) : (
          <div className="recrut__cartao recrut__rolagem">
            <table className="recrut__tabela">
              <thead>
                <tr>
                  <th scope="col" className="recrut-banco__marca">
                    <input
                      type="checkbox"
                      aria-label="Marcar todas desta página"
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
                  <th scope="col">Cargo desejado</th>
                  <th scope="col">Cidade</th>
                  <th scope="col">Situação</th>
                  <th scope="col">Última vaga</th>
                  <th scope="col">Entrou em</th>
                </tr>
              </thead>
              <tbody>
                {p.itens.map((t) => (
                  <tr
                    key={t.id}
                    className={
                      selecao.has(t.id)
                        ? "recrut-banco__linha--marcada"
                        : undefined
                    }
                  >
                    <td className="recrut-banco__marca">
                      <input
                        type="checkbox"
                        aria-label={`Selecionar ${nomeCompleto(t)}`}
                        checked={selecao.has(t.id)}
                        onChange={() => marcar(t.id)}
                      />
                    </td>
                    <td>
                      <button
                        type="button"
                        className="recrut__link"
                        onClick={() =>
                          onNavegar({ tela: "talento", talentoId: t.id })
                        }
                      >
                        {nomeCompleto(t)}
                      </button>
                      {t.novo ? (
                        <>
                          {" "}
                          <StatusBadge variant="info">Novo</StatusBadge>
                        </>
                      ) : null}
                      <div className="recrut__mudo">{t.email}</div>
                    </td>
                    <td>{t.cargoDesejado ?? "Sem cargo informado"}</td>
                    <td>
                      {[t.cidade, t.uf].filter(Boolean).join(" – ") || "—"}
                    </td>
                    <td>
                      <StatusBadge variant={VARIANTE_DA_SITUACAO[t.situacao]}>
                        {SITUACAO_DO_TALENTO[t.situacao]}
                      </StatusBadge>
                    </td>
                    <td>
                      {t.ultimaVaga ? (
                        <>
                          {t.ultimaVaga.titulo}
                          <div className="recrut__mudo">
                            {NOME_DA_ETAPA[t.ultimaVaga.etapa]}
                            {t.vagas > 1 ? ` · ${qtdVagas(t.vagas)}` : ""}
                          </div>
                        </>
                      ) : (
                        ORIGEM_DO_TALENTO[t.origem]
                      )}
                    </td>
                    <td>{dataCurta(t.criadoEm)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <PaginacaoMostrando
              rotulo="Páginas do banco"
              pagina={p.pagina}
              porPagina={p.porPagina}
              total={p.total}
              onIrPara={(pagina) => setF((x) => ({ ...x, pagina }))}
            />
          </div>
        )}
      </div>
      <JanelaDeLevarParaVaga
        cliente={cliente}
        aberta={levarLote}
        talentoIds={marcados.map((t) => t.id)}
        titulo={
          nomeDoUnico
            ? `Levar ${nomeDoUnico} para uma vaga`
            : `Levar ${plural(marcados.length, "pessoa", "pessoas")} para uma vaga`
        }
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
          );
          carregar();
        }}
      />
    </div>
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

export function PerfilDoTalento({
  cliente,
  talentoId,
  onNavegar,
}: {
  readonly cliente: ClienteDoRecrutamento;
  readonly talentoId: string;
  readonly onNavegar: (
    rota: RotaDeRecrutamento,
    opcoes?: { substituir?: boolean },
  ) => void;
}) {
  const avisar = useAvisar();
  const [p, setP] = useState<Perfil | null>(null);
  const [falha, setFalha] = useState(false);
  const [levar, setLevar] = useState(false);
  const [excluir, setExcluir] = useState(false);
  const [editar, setEditar] = useState(false);
  const [nota, setNota] = useState("");
  const [salvandoNota, setSalvandoNota] = useState(false);

  const carregar = useCallback(() => {
    cliente
      .talento(talentoId)
      .then(setP)
      .catch(() => setFalha(true));
  }, [cliente, talentoId]);
  useEffect(carregar, [carregar]);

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

  const voltar = (
    <button
      type="button"
      className="recrut__voltar"
      onClick={() => onNavegar({ tela: "banco" })}
    >
      <IconeVoltar tamanho={16} />
      Voltar para o banco de talentos
    </button>
  );
  if (falha) {
    return (
      <div className="recrut">
        {voltar}
        <h1
          id={RECRUTAMENTO_TITULO_ID}
          tabIndex={-1}
          className="recrut__so-leitor"
        >
          Perfil do talento
        </h1>
        <EmptyState
          title="Pessoa não encontrada"
          description="Ela pode ter saído do banco de talentos, ou o link está incompleto."
        />
      </div>
    );
  }
  if (!p) {
    return (
      <div className="recrut" aria-busy="true">
        {voltar}
        <h1 id={RECRUTAMENTO_TITULO_ID} tabIndex={-1}>
          Perfil do talento
        </h1>
        <p className="recrut__mudo">Carregando…</p>
      </div>
    );
  }
  const t = p.talento;
  const nome = nomeCompleto(t);
  const atual = p.curriculos.find((c) => c.situacao === "aprovado");

  return (
    <div className="recrut">
      {voltar}
      <div className="recrut__cabecalho">
        <div>
          <h1 id={RECRUTAMENTO_TITULO_ID} tabIndex={-1}>
            {nome}{" "}
            <StatusBadge variant={VARIANTE_DA_SITUACAO[t.situacao]}>
              {SITUACAO_DO_TALENTO[t.situacao]}
            </StatusBadge>
          </h1>
          <p className="recrut__subtitulo">
            {[
              t.cargoDesejado,
              [t.cidade, t.uf].filter(Boolean).join(" – "),
              `no banco desde ${dataCurta(t.criadoEm)}`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <div className="recrut__acoes">
          <Button variant="primary" onClick={() => setLevar(true)}>
            Levar para uma vaga
          </Button>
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
              {atual ? (
                <DropdownMenuItem
                  icone={<IconeBaixarArquivo tamanho={16} />}
                  onSelect={() => {
                    window.location.href = cliente.urlDoCurriculo(atual.id);
                  }}
                >
                  Baixar currículo
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuItem
                icone={<IconeLink tamanho={16} />}
                onSelect={() => void copiarLink()}
              >
                Copiar link do perfil
              </DropdownMenuItem>
              <DropdownMenuItem
                icone={<IconeRemover tamanho={16} />}
                onSelect={() => setExcluir(true)}
              >
                Excluir do banco
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      <div className="recrut__ficha">
        <div className="recrut">
          <section className="recrut__secao" aria-labelledby="talento-vagas">
            <h2 id="talento-vagas">Vagas</h2>
            {p.candidaturas.length === 0 ? (
              <p className="recrut__mudo" style={{ margin: 0 }}>
                Ainda não participou de nenhuma vaga. Leve a pessoa a uma vaga
                aberta: ela entra em Inscritos.
              </p>
            ) : (
              <ul className="recrut__linha-do-tempo">
                {p.candidaturas.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      className="recrut__link"
                      onClick={() =>
                        onNavegar({
                          tela: "candidato",
                          vagaId: c.vaga.id,
                          candidaturaId: c.id,
                        })
                      }
                    >
                      {c.vaga.titulo}
                    </button>
                    <div className="recrut__mudo">
                      {c.colaboradorId ? "Contratado" : NOME_DA_ETAPA[c.etapa]}{" "}
                      · desde {dataCurta(c.criadoEm)}
                      {c.vaga.situacao === "encerrada"
                        ? " · vaga encerrada"
                        : ""}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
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
              <p className="recrut__mudo" style={{ margin: 0 }}>
                {p.curriculos.length > 0
                  ? "O currículo ainda está em verificação."
                  : "Nenhum arquivo enviado."}
              </p>
            )}
            {p.curriculos.length > 1 ? (
              <p className="recrut__contador" style={{ margin: 0 }}>
                {p.curriculos.length} versões guardadas.
              </p>
            ) : null}
          </section>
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
        </div>
        <aside className="recrut">
          <section className="recrut__secao" aria-labelledby="talento-dados">
            <h2 id="talento-dados">Dados</h2>
            <dl className="recrut__dl" style={{ gridTemplateColumns: "1fr" }}>
              <dt>E-mail</dt>
              <dd>{t.email}</dd>
              <dt>Telefone</dt>
              <dd>{telefoneLegivel(t.telefone)}</dd>
              <dt>CPF</dt>
              <dd>{cpfLegivel(t.cpf)}</dd>
              <dt>Experiência</dt>
              <dd>{t.experiencia ? EXPERIENCIAS[t.experiencia] : "—"}</dd>
              <dt>Sobre</dt>
              <dd>{t.sobre || "—"}</dd>
              <dt>Origem</dt>
              <dd>{ORIGEM_DO_TALENTO[t.origem]}</dd>
            </dl>
            <div>
              <Button variant="subtle" onClick={() => setEditar(true)}>
                <IconeEditar tamanho={16} />
                Editar dados
              </Button>
            </div>
          </section>
        </aside>
      </div>
      <JanelaDeLevarParaVaga
        cliente={cliente}
        aberta={levar}
        talentoIds={[t.id]}
        titulo={`Levar ${nome} para uma vaga`}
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
          avisar("Dados excluídos");
          onNavegar({ tela: "banco" }, { substituir: true });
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

function JanelaDeLevarParaVaga({
  cliente,
  aberta,
  talentoIds,
  titulo,
  onFechar,
  onFeito,
}: {
  readonly cliente: ClienteDoRecrutamento;
  readonly aberta: boolean;
  readonly talentoIds: readonly string[];
  readonly titulo: string;
  readonly onFechar: () => void;
  readonly onFeito: (
    r: { adicionados: number; jaEstavam: number },
    vagaId: string,
  ) => void;
}) {
  const [abertas, setAbertas] = useState<
    { id: string; titulo: string }[] | null
  >(null);
  const [vagaId, setVagaId] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  useEffect(() => {
    if (!aberta) return;
    setVagaId("");
    setErro("");
    cliente
      .listarVagas()
      .then((l) =>
        setAbertas(
          l.vagas
            .filter((v) => v.situacao === "publicada")
            .map((v) => ({ id: v.id, titulo: v.titulo })),
        ),
      )
      .catch(() => setErro("Não foi possível carregar as vagas abertas."));
  }, [aberta, cliente]);

  async function confirmar() {
    if (!vagaId || talentoIds.length === 0) return;
    setOcupado(true);
    setErro("");
    try {
      const r =
        talentoIds.length === 1 && talentoIds[0]
          ? await cliente.adicionarAVaga(talentoIds[0], vagaId)
          : await cliente.adicionarDoBanco(vagaId, [...talentoIds]);
      onFeito(r, vagaId);
    } catch {
      setErro(
        "Não foi possível levar para a vaga. Confira se ela continua aberta e tente de novo.",
      );
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Dialog
      aberto={aberta}
      titulo={titulo}
      descricao="Entra em Inscritos na vaga escolhida. Quem já está na vaga não é duplicado."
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
            Levar para a vaga
          </Button>
        </FormActions>
      }
    >
      {abertas === null && !erro ? (
        <p className="recrut__mudo">Carregando vagas abertas…</p>
      ) : abertas && abertas.length === 0 ? (
        <p className="recrut__mudo">Nenhuma vaga aberta agora.</p>
      ) : abertas ? (
        <ListaDeEscolha
          aria-label="Vaga de destino"
          opcoes={[
            { valor: "", rotulo: "Escolha a vaga" },
            ...abertas.map((v) => ({ valor: v.id, rotulo: v.titulo })),
          ]}
          valor={vagaId}
          onMudar={setVagaId}
        />
      ) : null}
      {erro ? (
        <p className="recrut__erro" role="alert">
          {erro}
        </p>
      ) : null}
    </Dialog>
  );
}

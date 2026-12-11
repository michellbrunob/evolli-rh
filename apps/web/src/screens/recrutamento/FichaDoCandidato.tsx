/**
 * T229 — R-15: a ficha do candidato na vaga. T231 — R-104 e R-123.
 *
 * T232 — R-15 (pente fino contra a referência): barra do topo com a vaga e
 * o navegador "X de N em {etapa}" (busca nesta vaga, J/K); cartão com as
 * iniciais, o selo da etapa, as ações (Mais ações, Reprovar ou Desfazer
 * reprovação, Exportar, Contratar e "Mover para {próxima}") e a faixa de
 * contato; e as seções em abas guardadas na URL (`?aba=`): Reprovação (só
 * para quem foi reprovado), Roteiro de entrevista, Currículo, Pesquisas,
 * Anotações, Documentos e Dados pessoais. Sem IA na v1; a contratação segue
 * pela Nova admissão (a admissão digital fica fora).
 */
import {
  Fragment,
  useCallback,
  useEffect,
  useId,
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
  ListaDeEscolha,
  TabsList,
  TabsTrigger,
} from "../../ui";
import {
  IconeAdicionarPessoa,
  IconeAvancar,
  IconeBaixarArquivo,
  IconeBuscar,
  IconeCopiar,
  IconeDescer,
  IconeDocumento,
  IconeEditar,
  IconeEmVerificacao,
  IconeEnviarArquivo,
  IconeMaisAcoes,
  IconePessoas,
  IconeRemover,
  IconeTentarDeNovo,
  IconeVer,
  IconeVoltar,
} from "../../ui/icones";
import { consultarCep, type EnderecoDoCepApi } from "../../api/cepClient";
import {
  ErroDoRecrutamento,
  type CandidaturaDoFunil,
  type ClienteDoRecrutamento,
  type CurriculoDoTalento,
  type DocumentoDaCandidatura,
  type Etapa,
  type FichaDoCandidato as Ficha,
  type PerguntaDoRoteiro,
} from "../../api/recrutamentoClient";
import { plural } from "../../format/plural";
import {
  MENSAGEM_EXPORTACAO_NAO_REGISTRADA,
  registrarExportacao,
} from "../../api/exportacoesClient";
import { baixarArquivo, nomeDoArquivo } from "../dashboard/exportacao";
import { useAvisar } from "../pesquisas/avisos";
import {
  cpfLegivel,
  dataCurta,
  dataEHora,
  ETAPAS,
  EXPERIENCIAS,
  iniciais,
  mensagemDoArquivo,
  NAO_INFORMADO,
  NOME_DA_ETAPA,
  nomeCompleto,
  ORIGEM_DO_TALENTO,
  semAcento,
  mascararCep,
  mascararCpf,
  tamanhoLegivel,
  telefoneLegivel,
  telefoneNoCampo,
  UFS,
} from "./regrasDoRecrutamento";
import {
  RECRUTAMENTO_TITULO_ID,
  type AbaDaFicha,
  type RotaDeRecrutamento,
} from "./rotasDeRecrutamento";
import {
  JanelaDeAprovar,
  JanelaDeReprovar,
  type AlvoDoFunil,
} from "./JanelasDoFunil";
import {
  JanelaDeEnviarPesquisa,
  PesquisasDaFicha,
  resumoDoEnvio,
} from "./PesquisaAoCandidato";
import { JanelaDeOutraVaga, resumoDaOutraVaga } from "./JanelaDeOutraVaga";
import { VisualizadorDeCurriculo } from "./VisualizadorDeCurriculo";
import { RoteiroDaEntrevista } from "./RoteiroDaEntrevista";
import { DocumentosDaCandidatura } from "./DocumentosDaCandidatura";
import { AnotacoesDaFicha } from "./AnotacoesDaFicha";
import { pdfDaFicha, pdfDoRoteiro } from "./regrasDoRoteiro";
import {
  abaInicial,
  etapaSeguinte,
  nomeConfere,
  seloDoEmail,
  textoDoEvento,
} from "./linhaDoTempoDaFicha";
import "./RecrutamentoVagas.css";
import "./RecrutamentoFicha.css";
import { Esqueleto } from "../../ui/movimento";

const ACEITOS = ".pdf,.doc,.docx,.png,.jpg,.jpeg,.webp";
const DEZ_MB = 10 * 1024 * 1024;
const EM_ANDAMENTO: readonly Etapa[] = ["inscritos", "triagem", "entrevista"];

const SITUACAO_DO_ARQUIVO = {
  aprovado: { rotulo: "Verificado", variante: "success" },
  em_verificacao: { rotulo: "Em verificação", variante: "warning" },
  reprovado: { rotulo: "Bloqueado pelo antivírus", variante: "danger" },
} as const;

const NOME_DA_ABA: Readonly<Record<AbaDaFicha, string>> = {
  reprovacao: "Reprovação",
  roteiro: "Roteiro de entrevista",
  curriculo: "Currículo",
  pesquisas: "Pesquisas",
  anotacoes: "Anotações",
  documentos: "Documentos",
  dados: "Dados pessoais",
};

/** O selo ao lado do nome: "Em {etapa}" ou "Contratado". */
export function seloDaEtapa(
  etapa: Etapa,
  contratado: boolean,
): { rotulo: string; variante: "success" | "danger" | "info" } {
  if (contratado) return { rotulo: "Contratado", variante: "success" };
  return {
    rotulo: `Em ${NOME_DA_ETAPA[etapa]}`,
    variante:
      etapa === "reprovados"
        ? "danger"
        : etapa === "aprovados"
          ? "success"
          : "info",
  };
}

/** Baixa um arquivo da API pelo endereço (o servidor manda como anexo). */
function baixarPeloEndereco(url: string) {
  const a = document.createElement("a");
  a.href = url;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function FichaDoCandidato({
  cliente,
  vagaId,
  candidaturaId,
  aba = null,
  onTitulo,
  onNavegar,
}: {
  readonly cliente: ClienteDoRecrutamento;
  readonly vagaId: string;
  readonly candidaturaId: string;
  /** T232 — a seção pedida na URL (`null`: a padrão). */
  readonly aba?: AbaDaFicha | null;
  /** R-124 — o título da vaga, para a trilha. */
  readonly onTitulo?: (vagaId: string, titulo: string) => void;
  readonly onNavegar: (
    rota: RotaDeRecrutamento,
    opcoes?: { substituir?: boolean },
  ) => void;
}) {
  const avisar = useAvisar();
  const [f, setF] = useState<Ficha | null>(null);
  const [falha, setFalha] = useState<"nao_encontrada" | "erro" | null>(null);
  const [vizinhos, setVizinhos] = useState<CandidaturaDoFunil[]>([]);
  const [roteiro, setRoteiro] = useState<PerguntaDoRoteiro[] | null>(null);
  const [documentos, setDocumentos] = useState<DocumentoDaCandidatura[] | null>(
    null,
  );
  const [reprovar, setReprovar] = useState<AlvoDoFunil[] | null>(null);
  const [aprovar, setAprovar] = useState(false);
  const [editar, setEditar] = useState(false);
  const [excluir, setExcluir] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [pesquisa, setPesquisa] = useState(false);
  const [versaoDasPesquisas, setVersaoDasPesquisas] = useState(0);
  const [outraVaga, setOutraVaga] = useState(false);
  const [emailCompleto, setEmailCompleto] = useState<{
    assunto: string;
    texto: string;
  } | null>(null);

  useEffect(() => {
    if (f) onTitulo?.(f.candidatura.vaga.id, f.candidatura.vaga.titulo);
  }, [f, onTitulo]);

  const carregar = useCallback(() => {
    cliente
      .ficha(candidaturaId)
      .then((r) => {
        setF(r);
        setFalha(null);
      })
      .catch((e) =>
        setFalha(
          e instanceof ErroDoRecrutamento && e.status === 404
            ? "nao_encontrada"
            : "erro",
        ),
      );
  }, [cliente, candidaturaId]);
  const carregarVizinhos = useCallback(() => {
    cliente
      .funil(vagaId)
      .then((r) => setVizinhos(r.candidaturas))
      .catch(() => undefined);
  }, [cliente, vagaId]);
  const carregarRoteiro = useCallback(() => {
    cliente
      .roteiro(candidaturaId)
      .then(setRoteiro)
      .catch(() => setRoteiro([]));
  }, [cliente, candidaturaId]);
  const carregarDocumentos = useCallback(() => {
    cliente
      .documentos(candidaturaId)
      .then(setDocumentos)
      .catch(() => setDocumentos([]));
  }, [cliente, candidaturaId]);
  useEffect(() => {
    carregar();
    carregarVizinhos();
    carregarRoteiro();
    carregarDocumentos();
  }, [carregar, carregarVizinhos, carregarRoteiro, carregarDocumentos]);

  const etapaAtual = f?.candidatura.etapa ?? null;
  const daEtapa = useMemo(
    () => vizinhos.filter((v) => v.etapa === etapaAtual),
    [vizinhos, etapaAtual],
  );
  const posicao = daEtapa.findIndex((v) => v.id === candidaturaId);
  const abrir = useCallback(
    (id: string) =>
      onNavegar(
        {
          tela: "candidato",
          vagaId,
          candidaturaId: id,
          ...(aba ? { aba } : {}),
        },
        { substituir: true },
      ),
    [onNavegar, vagaId, aba],
  );
  const irPara = useCallback(
    (passo: 1 | -1) => {
      const alvo = daEtapa[posicao + passo];
      if (posicao >= 0 && alvo) abrir(alvo.id);
    },
    [daEtapa, posicao, abrir],
  );
  useEffect(() => {
    const tecla = (e: globalThis.KeyboardEvent) => {
      const alvo = e.target as HTMLElement | null;
      if (
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        alvo?.closest?.(
          "input, textarea, select, [contenteditable], [role=dialog], [role=menu]",
        )
      )
        return;
      if (e.key === "j" || e.key === "J") irPara(1);
      if (e.key === "k" || e.key === "K") irPara(-1);
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [irPara]);

  const voltarParaVaga = () =>
    onNavegar({ tela: "vaga", vagaId, aba: "candidatos", vista: "quadro" });

  if (falha === "nao_encontrada") {
    return (
      <div className="recrut">
        <h1
          id={RECRUTAMENTO_TITULO_ID}
          tabIndex={-1}
          className="recrut__so-leitor"
        >
          Candidato
        </h1>
        <EmptyState
          title="Candidato não encontrado"
          description="A candidatura pode ter sido excluída ou o link está incompleto."
          action={<Button onClick={voltarParaVaga}>Voltar para a vaga</Button>}
        />
      </div>
    );
  }
  if (falha === "erro" || !f) {
    return (
      <div className="recrut" aria-busy={!falha}>
        <button
          type="button"
          className="recrut__voltar"
          onClick={voltarParaVaga}
        >
          <IconeVoltar tamanho={16} />
          Voltar para a vaga
        </button>
        <h1 id={RECRUTAMENTO_TITULO_ID} tabIndex={-1}>
          Candidato
        </h1>
        {falha ? (
          <EmptyState
            title="Não deu para abrir a ficha"
            description="Confira a conexão e tente de novo."
            action={<Button onClick={carregar}>Tentar de novo</Button>}
          />
        ) : (
          <Esqueleto
            anunciar={false}
            rotulo="Carregando…"
            linhas={3}
            compacto
          />
        )}
      </div>
    );
  }

  const c = f.candidatura;
  const nome = nomeCompleto(c);
  // O resumo da janela de reprovar mostra a vaga, a inscrição e a etapa atual.
  const alvoDaFicha: AlvoDoFunil = {
    id: c.id,
    nome,
    email: c.email,
    etapa: c.etapa,
    criadoEm: c.criadoEm,
  };
  const contratado = !!c.colaboradorId;
  const reprovado = c.etapa === "reprovados";
  const atual = abaInicial(aba, reprovado);
  const proxima = etapaSeguinte(c.etapa);
  const selo = seloDaEtapa(c.etapa, contratado);
  const curriculoAtual = f.curriculos[0] ?? null;
  const origem =
    c.origem === "banco_de_talentos"
      ? "Banco de talentos"
      : c.origem === "importacao"
        ? "currículo importado pelo RH"
        : "formulário de candidatura";
  const podeEnviarPesquisa =
    c.vaga.situacao === "publicada" && !reprovado && !contratado;
  const pesquisasEnviadas = f.historico.filter(
    (e) => e.tipo === "pesquisa_enviada",
  ).length;
  const emAndamento = vizinhos.filter(
    (v) => v.id !== c.id && EM_ANDAMENTO.includes(v.etapa),
  ).length;
  const ultimoEmailDeReprovacao = f.emails.find((e) => e.tipo === "reprovacao");
  const quemReprovou = [...f.historico]
    .reverse()
    .find((e) => e.tipo === "reprovacao")?.autorNome;

  const recarregar = () => {
    carregar();
    carregarVizinhos();
  };
  const irParaAba = (x: AbaDaFicha) =>
    onNavegar(
      { tela: "candidato", vagaId, candidaturaId: c.id, aba: x },
      { substituir: true },
    );

  async function mover(etapa: Etapa) {
    if (etapa === c.etapa) return;
    if (etapa === "reprovados") {
      setReprovar([alvoDaFicha]);
      return;
    }
    if (etapa === "aprovados") {
      setAprovar(true);
      return;
    }
    const antes = c.etapa;
    try {
      await cliente.mover([c.id], etapa);
      avisar(`${nome} foi para ${NOME_DA_ETAPA[etapa]}`, {
        ...(antes === "reprovados"
          ? { texto: "Se o e-mail de reprovação já saiu, ele não volta atrás." }
          : {
              acao: {
                rotulo: "Desfazer",
                onClick: () => {
                  cliente
                    .mover([c.id], antes)
                    .then(recarregar)
                    .catch(() =>
                      avisar("Não deu para desfazer.", { tom: "erro" }),
                    );
                },
              },
            }),
      });
      recarregar();
    } catch {
      avisar(
        "Não foi possível mudar a etapa. Nada foi alterado; tente de novo.",
        { tom: "erro" },
      );
    }
  }

  async function desfazerReprovacao() {
    try {
      const r = await cliente.desfazerReprovacao(c.id);
      avisar(
        `Reprovação desfeita. ${nome} voltou para ${NOME_DA_ETAPA[r.etapa]}.`,
      );
      recarregar();
    } catch {
      avisar("Não foi possível desfazer a reprovação. Tente de novo.", {
        tom: "erro",
      });
    }
  }

  async function trocarCurriculo(arquivo: File | undefined) {
    if (!arquivo) return;
    if (arquivo.size > DEZ_MB) {
      avisar("O arquivo passa de 10 MB.", { tom: "erro" });
      return;
    }
    setEnviando(true);
    try {
      const r = await cliente.trocarCurriculo(f!.talento.id, arquivo, c.id);
      avisar(
        r.situacao === "aprovado" ? "Currículo trocado" : "Currículo recebido",
        r.situacao === "aprovado"
          ? { texto: "O anterior continua guardado." }
          : { texto: "Ele fica em verificação até o antivírus responder." },
      );
      carregar();
    } catch (e) {
      avisar(
        mensagemDoArquivo(e instanceof ErroDoRecrutamento ? e.codigo : null),
        { tom: "erro" },
      );
    } finally {
      setEnviando(false);
    }
  }

  async function verificar(cv: CurriculoDoTalento) {
    try {
      const r = await cliente.verificarCurriculo(cv.id);
      avisar(
        r.situacao === "aprovado"
          ? "Arquivo verificado"
          : r.situacao === "reprovado"
            ? "O antivírus bloqueou este arquivo"
            : "O antivírus ainda não respondeu. Tente mais tarde.",
        r.situacao === "aprovado" ? undefined : { tom: "erro" },
      );
      carregar();
    } catch {
      avisar("Não foi possível verificar agora. Tente mais tarde.", {
        tom: "erro",
      });
    }
  }

  /** R-123 — o e-mail de retorno, com o primeiro nome da pessoa. */
  async function verEmailCompleto() {
    try {
      const e = await cliente.previaDoEmail("reprovacao", vagaId);
      const trocar = (t: string) => t.split("(primeiro nome)").join(c.nome);
      setEmailCompleto({ assunto: trocar(e.assunto), texto: trocar(e.texto) });
    } catch {
      avisar("Não foi possível mostrar o e-mail. Tente de novo.", {
        tom: "erro",
      });
    }
  }

  /** T232 — reprovado sem e-mail de retorno: "Enviar agora". */
  async function enviarRetorno() {
    try {
      const r = await cliente.avisarReprovacao(c.id);
      avisar(
        r.avisado
          ? "O e-mail de retorno entrou na fila de envio"
          : "O e-mail de retorno já tinha sido enviado",
      );
      carregar();
    } catch {
      avisar("Não foi possível enviar o e-mail. Tente de novo.", {
        tom: "erro",
      });
    }
  }

  async function copiarEmail() {
    try {
      await navigator.clipboard.writeText(c.email);
      avisar("E-mail copiado");
    } catch {
      avisar("Não deu para copiar o e-mail.", { tom: "erro" });
    }
  }

  /** T242 (R-227): o PDF só sai depois de registrado na trilha. */
  async function registrouAExportacao(): Promise<boolean> {
    try {
      await registrarExportacao("ficha_do_candidato", c.id);
      return true;
    } catch {
      avisar(MENSAGEM_EXPORTACAO_NAO_REGISTRADA, { tom: "erro" });
      return false;
    }
  }

  async function exportarFicha() {
    if (!(await registrouAExportacao())) return;
    baixarArquivo(
      pdfDaFicha(f!, roteiro ?? [], f!.anotacoes),
      nomeDoArquivo(["ficha", nome], "pdf"),
      "application/pdf",
    );
    avisar("Ficha baixada");
  }
  async function exportarRoteiro() {
    if (!(await registrouAExportacao())) return;
    baixarArquivo(
      pdfDoRoteiro(nome, c.vaga.titulo, roteiro ?? []),
      nomeDoArquivo(["roteiro", nome], "pdf"),
      "application/pdf",
    );
    avisar("Roteiro baixado");
  }

  const botaoSubstituir = (
    <label
      className="evolli-button evolli-button--secondary"
      aria-disabled={enviando}
    >
      <IconeEnviarArquivo tamanho={16} />
      {enviando
        ? "Enviando…"
        : curriculoAtual
          ? "Substituir"
          : "Enviar currículo"}
      <input
        type="file"
        accept={ACEITOS}
        className="recrut__so-leitor"
        disabled={enviando}
        onChange={(e) => {
          void trocarCurriculo(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </label>
  );

  const abas: readonly AbaDaFicha[] = [
    ...(reprovado ? (["reprovacao"] as const) : []),
    "roteiro",
    "curriculo",
    "pesquisas",
    "anotacoes",
    "documentos",
    "dados",
  ];
  const contador: Partial<Record<AbaDaFicha, number>> = {
    pesquisas: pesquisasEnviadas,
    anotacoes: f.anotacoes.length,
  };

  const historicoCompacto = (
    <section className="recrut__secao" aria-labelledby="ficha-historico-vaga">
      <h2 id="ficha-historico-vaga">Histórico na vaga</h2>
      <ul className="recrut-ficha__linha">
        {[...f.historico].reverse().map((e) => (
          <li key={e.id} className="recrut-ficha__item">
            <span>
              {textoDoEvento(
                e,
                origem,
                e.tipo === "reprovacao" ? c.motivoNome : null,
              )}
            </span>
            <span className="recrut__mudo">
              {dataEHora(e.criadoEm)}
              {e.autorNome ? ` · ${e.autorNome}` : ""}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );

  let painel: ReactNode = null;
  switch (atual) {
    case "reprovacao": {
      const s = seloDoEmail(ultimoEmailDeReprovacao);
      painel = (
        <div className="recrut-ficha__duas-colunas">
          <div className="recrut">
            <section
              className="recrut__secao"
              aria-labelledby="ficha-reprovacao"
            >
              <h2 id="ficha-reprovacao">Reprovação feita pelo RH</h2>
              <dl className="recrut__dl">
                <dt>Quem reprovou</dt>
                <dd>{quemReprovou ?? "RH"}</dd>
                <dt>Quando</dt>
                <dd>{c.reprovadaEm ? dataEHora(c.reprovadaEm) : "—"}</dd>
                <dt>Em que etapa</dt>
                <dd>
                  {c.etapaAntesDaReprovacao
                    ? NOME_DA_ETAPA[c.etapaAntesDaReprovacao]
                    : "—"}
                </dd>
                <dt>Motivo</dt>
                <dd>{c.motivoNome ?? "—"}</dd>
                <dt>Comentário interno</dt>
                <dd>
                  {c.comentarioReprovacao || "—"}
                  <span className="recrut__contador recrut-ficha__dica">
                    Só o RH vê. O candidato não recebe o motivo nem o
                    comentário.
                  </span>
                </dd>
              </dl>
            </section>
            {historicoCompacto}
          </div>
          <aside className="recrut">
            <section className="recrut__secao" aria-labelledby="ficha-retorno">
              <div className="recrut__cabecalho">
                <h2 id="ficha-retorno">E-mail de retorno</h2>
                <StatusBadge variant={s.variante}>{s.rotulo}</StatusBadge>
              </div>
              <p className="recrut__mudo" style={{ margin: 0 }}>
                {ultimoEmailDeReprovacao
                  ? `${c.nome} recebe um retorno educado, sem o motivo. Registro de ${dataEHora(ultimoEmailDeReprovacao.em)}.`
                  : `${c.nome} ainda não recebeu o retorno desta vaga.`}
              </p>
              <div className="recrut__acoes">
                <Button
                  variant="subtle"
                  onClick={() => void verEmailCompleto()}
                >
                  <IconeVer tamanho={16} />
                  Ver e-mail completo
                </Button>
                {!ultimoEmailDeReprovacao ? (
                  <Button
                    variant="secondary"
                    onClick={() => void enviarRetorno()}
                  >
                    Enviar agora
                  </Button>
                ) : null}
              </div>
            </section>
            <section className="recrut__secao" aria-labelledby="ficha-banco">
              <h2 id="ficha-banco">Banco de talentos</h2>
              <p className="recrut__mudo" style={{ margin: 0 }}>
                {c.nome} continua no banco de talentos e pode entrar em outra
                vaga quando fizer sentido.
              </p>
              <div className="recrut__acoes">
                <Button variant="secondary" onClick={() => setOutraVaga(true)}>
                  <IconeAdicionarPessoa tamanho={16} />
                  Adicionar a outra vaga
                </Button>
                <Button
                  variant="subtle"
                  onClick={() =>
                    onNavegar({ tela: "talento", talentoId: f.talento.id })
                  }
                >
                  Ver no banco de talentos
                </Button>
              </div>
            </section>
          </aside>
        </div>
      );
      break;
    }
    case "roteiro":
      painel = (
        <RoteiroDaEntrevista
          cliente={cliente}
          candidaturaId={c.id}
          nome={nome}
          vaga={c.vaga.titulo}
          perguntas={roteiro}
          onMudou={carregarRoteiro}
        />
      );
      break;
    case "curriculo":
      painel = (
        <div className="recrut">
          <section className="recrut__secao" aria-labelledby="ficha-curriculo">
            <h2 id="ficha-curriculo">Currículo</h2>
            {!curriculoAtual ? (
              <>
                <p className="recrut__mudo" style={{ margin: 0 }}>
                  Nenhum currículo enviado.
                </p>
                <div>{botaoSubstituir}</div>
              </>
            ) : curriculoAtual.situacao === "aprovado" ? (
              <VisualizadorDeCurriculo
                cliente={cliente}
                curriculo={curriculoAtual}
                nome={nome}
                automatico
                arquivo={
                  curriculoAtual.nomeOriginal ??
                  `Currículo (${curriculoAtual.formato.toUpperCase()})`
                }
                extra={botaoSubstituir}
              />
            ) : (
              <div className="recrut__acoes">
                <StatusBadge
                  variant={
                    SITUACAO_DO_ARQUIVO[curriculoAtual.situacao].variante
                  }
                >
                  {SITUACAO_DO_ARQUIVO[curriculoAtual.situacao].rotulo}
                </StatusBadge>
                {curriculoAtual.situacao === "em_verificacao" ? (
                  <Button
                    variant="subtle"
                    onClick={() => void verificar(curriculoAtual)}
                  >
                    <IconeEmVerificacao tamanho={16} />
                    Verificar de novo
                  </Button>
                ) : null}
                {botaoSubstituir}
              </div>
            )}
            <p className="recrut__contador" style={{ margin: 0 }}>
              PDF, Word ou imagem, até 10 MB. O anterior continua guardado.
            </p>
          </section>
          {f.curriculos.length > 0 ? (
            <section className="recrut__secao" aria-labelledby="ficha-versoes">
              <h2 id="ficha-versoes">
                {plural(f.curriculos.length, "versão", "versões")}
              </h2>
              <ul className="recrut-ficha__arquivos">
                {f.curriculos.map((cv, i) => {
                  const s = SITUACAO_DO_ARQUIVO[cv.situacao];
                  return (
                    <li key={cv.id}>
                      <IconeDocumento tamanho={16} />
                      <div>
                        <strong>
                          {i === 0
                            ? "Versão atual"
                            : `Versão de ${dataCurta(cv.criadoEm)}`}
                        </strong>
                        <span className="recrut__mudo">
                          {cv.formato.toUpperCase()} ·{" "}
                          {tamanhoLegivel(cv.tamanhoBytes)} ·{" "}
                          {cv.enviadoPor === "candidato"
                            ? "enviado pelo candidato"
                            : "enviado pelo RH"}{" "}
                          em {dataCurta(cv.criadoEm)}
                        </span>
                      </div>
                      {cv.situacao === "aprovado" ? (
                        <a
                          className="evolli-button evolli-button--secondary"
                          href={cliente.urlDoCurriculo(cv.id)}
                        >
                          <IconeBaixarArquivo tamanho={16} /> Baixar
                        </a>
                      ) : cv.situacao === "em_verificacao" ? (
                        <Button
                          variant="subtle"
                          onClick={() => void verificar(cv)}
                        >
                          <IconeEmVerificacao tamanho={16} />
                          Verificar de novo
                        </Button>
                      ) : (
                        <StatusBadge variant={s.variante}>
                          {s.rotulo}
                        </StatusBadge>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}
        </div>
      );
      break;
    case "pesquisas":
      painel = (
        <PesquisasDaFicha
          cliente={cliente}
          candidaturaId={c.id}
          versao={versaoDasPesquisas}
          primeiroNome={c.nome}
          {...(podeEnviarPesquisa ? { onEnviar: () => setPesquisa(true) } : {})}
          {...(podeEnviarPesquisa && !c.cpf
            ? { semCpf: { nome, onCadastrar: () => setEditar(true) } }
            : {})}
        />
      );
      break;
    case "anotacoes":
      painel = (
        <AnotacoesDaFicha
          cliente={cliente}
          candidaturaId={c.id}
          vagaId={vagaId}
          primeiroNome={c.nome}
          origem={origem}
          motivo={c.motivoNome}
          anotacoes={f.anotacoes}
          historico={f.historico}
          emails={f.emails}
          onMudou={carregar}
        />
      );
      break;
    case "documentos":
      painel = (
        <DocumentosDaCandidatura
          cliente={cliente}
          candidaturaId={c.id}
          primeiroNome={c.nome}
          documentos={documentos}
          curriculoEm={curriculoAtual?.criadoEm ?? null}
          contratado={contratado}
          aprovado={c.etapa === "aprovados"}
          onVerCurriculo={() => irParaAba("curriculo")}
          onMudou={carregarDocumentos}
        />
      );
      break;
    case "dados":
      painel = (
        <div className="recrut-ficha__duas-colunas">
          <div className="recrut">
            <CartaoDeDados
              id="ficha-dados-pessoais"
              titulo="Dados pessoais"
              onEditar={() => setEditar(true)}
              linhas={[
                ["Nome completo", nome],
                ["CPF", cpfLegivel(c.cpf)],
                ["E-mail", c.email],
                ["Telefone", telefoneLegivel(c.telefone)],
              ]}
            />
            <CartaoDeDados
              id="ficha-endereco"
              titulo="Endereço"
              onEditar={() => setEditar(true)}
              linhas={[
                ["CEP", c.cep || NAO_INFORMADO],
                ["Bairro", c.bairro || NAO_INFORMADO],
                [
                  "Cidade",
                  [c.cidade, c.uf].filter(Boolean).join(" – ") || NAO_INFORMADO,
                ],
              ]}
            />
          </div>
          <aside className="recrut">
            <CartaoDeDados
              id="ficha-candidatura"
              titulo="Candidatura"
              linhas={[
                ["Vaga", c.vaga.titulo],
                ["Etapa", contratado ? "Contratado" : NOME_DA_ETAPA[c.etapa]],
                ["Inscrição em", dataCurta(c.criadoEm)],
                ["Veio por", ORIGEM_DO_TALENTO[f.talento.origem]],
                [
                  "Experiência",
                  c.experiencia ? EXPERIENCIAS[c.experiencia] : NAO_INFORMADO,
                ],
                ["Mensagem", c.mensagem || "—"],
              ]}
            />
            <section className="recrut__secao" aria-labelledby="ficha-lgpd">
              <h2 id="ficha-lgpd">Excluir candidato</h2>
              <p className="recrut__mudo" style={{ margin: 0 }}>
                Apaga currículos, anotações e candidaturas desta pessoa em todas
                as vagas da empresa. Use para pedidos de exclusão pela LGPD.
              </p>
              {contratado ? (
                <p className="recrut__contador" style={{ margin: 0 }}>
                  A ficha em Colaboradores não muda: só os dados do Recrutamento
                  são apagados.
                </p>
              ) : null}
              <div>
                <Button variant="danger" onClick={() => setExcluir(true)}>
                  Excluir dados
                </Button>
              </div>
            </section>
          </aside>
        </div>
      );
      break;
  }

  return (
    <div className="recrut recrut-ficha">
      <div className="recrut-ficha__topo">
        <button
          type="button"
          className="recrut__voltar"
          onClick={voltarParaVaga}
        >
          <IconeVoltar tamanho={16} />
          {c.vaga.titulo}
        </button>
        <NavegadorDaVaga
          candidatos={vizinhos}
          atual={c.id}
          etapaAtual={c.etapa}
          posicao={posicao}
          total={daEtapa.length}
          onAnterior={() => irPara(-1)}
          onProximo={() => irPara(1)}
          onAbrir={abrir}
        />
      </div>

      <section
        className="recrut-ficha__cartao"
        aria-labelledby={RECRUTAMENTO_TITULO_ID}
      >
        <div className="recrut-ficha__identidade">
          <span className="recrut-ficha__avatar" aria-hidden="true">
            {iniciais(c)}
          </span>
          <div className="recrut-ficha__nome">
            <h1 id={RECRUTAMENTO_TITULO_ID} tabIndex={-1}>
              {nome}{" "}
              <StatusBadge variant={selo.variante}>{selo.rotulo}</StatusBadge>
            </h1>
            <p className="recrut__subtitulo">
              {f.talento.cargoDesejado ? `${f.talento.cargoDesejado} · ` : ""}
              inscrição em {dataCurta(c.criadoEm)}
            </p>
          </div>
          <div className="recrut__acoes recrut-ficha__acoes">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <IconButton
                  label="Mais ações"
                  icon={<IconeMaisAcoes tamanho={16} />}
                  variant="secondary"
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
                  icone={<IconeAdicionarPessoa tamanho={16} />}
                  onSelect={() => setOutraVaga(true)}
                >
                  Adicionar a outra vaga
                </DropdownMenuItem>
                <DropdownMenuItem
                  icone={<IconePessoas tamanho={16} />}
                  onSelect={() =>
                    onNavegar({ tela: "talento", talentoId: f.talento.id })
                  }
                >
                  Ver no banco de talentos
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="recrut-ficha__perigo"
                  icone={<IconeRemover tamanho={16} />}
                  onSelect={() => setExcluir(true)}
                >
                  Excluir dados (LGPD)
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="secondary">
                  <IconeBaixarArquivo tamanho={16} />
                  Exportar
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem onSelect={() => void exportarFicha()}>
                  <ItemComDescricao
                    rotulo="Ficha completa em PDF"
                    descricao="Dados, etapa, roteiro e anotações"
                  />
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={curriculoAtual?.situacao !== "aprovado"}
                  onSelect={() =>
                    curriculoAtual &&
                    baixarPeloEndereco(
                      cliente.urlDoCurriculo(curriculoAtual.id),
                    )
                  }
                >
                  <ItemComDescricao
                    rotulo="Só o currículo"
                    descricao="O arquivo enviado, como chegou"
                  />
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={!roteiro || roteiro.length === 0}
                  onSelect={() => void exportarRoteiro()}
                >
                  <ItemComDescricao
                    rotulo="Roteiro de entrevista em PDF"
                    descricao="As perguntas do RH, para imprimir"
                  />
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            {contratado ? null : reprovado ? (
              <Button
                variant="secondary"
                onClick={() => void desfazerReprovacao()}
              >
                <IconeTentarDeNovo tamanho={16} />
                Desfazer reprovação
              </Button>
            ) : (
              <>
                <Button
                  variant="secondary"
                  onClick={() => setReprovar([alvoDaFicha])}
                >
                  Reprovar
                </Button>
                {c.etapa === "aprovados" ? (
                  <Button
                    variant="primary"
                    onClick={() =>
                      onNavegar({
                        tela: "contratar",
                        vagaId,
                        candidaturaId: c.id,
                      })
                    }
                  >
                    <IconeAdicionarPessoa tamanho={16} />
                    Contratar
                  </Button>
                ) : null}
                <MenuDeMover
                  atual={c.etapa}
                  proxima={proxima}
                  onMover={(e) => void mover(e)}
                />
              </>
            )}
          </div>
        </div>
        <dl className="recrut-ficha__faixa">
          <div>
            <dt>E-mail</dt>
            <dd>
              <span>{c.email}</span>
              <IconButton
                label="Copiar e-mail"
                icon={<IconeCopiar tamanho={16} />}
                variant="subtle"
                onClick={() => void copiarEmail()}
              />
            </dd>
          </div>
          <div>
            <dt>Telefone</dt>
            <dd>{telefoneLegivel(c.telefone)}</dd>
          </div>
          <div>
            <dt>Cidade</dt>
            <dd>
              {[c.cidade, c.uf].filter(Boolean).join(" – ") || NAO_INFORMADO}
            </dd>
          </div>
          <div>
            <dt>CPF</dt>
            <dd>{cpfLegivel(c.cpf)}</dd>
          </div>
        </dl>
      </section>

      <TabsList label="Seções da ficha" className="recrut__abas">
        {abas.map((x) => (
          <TabsTrigger
            key={x}
            id={`ficha-aba-${x}`}
            selected={atual === x}
            controls="ficha-painel"
            onClick={() => irParaAba(x)}
          >
            {NOME_DA_ABA[x]}
            {contador[x] ? (
              <span className="recrut__contador"> {contador[x]}</span>
            ) : null}
          </TabsTrigger>
        ))}
      </TabsList>
      <div
        id="ficha-painel"
        role="tabpanel"
        aria-labelledby={`ficha-aba-${atual}`}
        className="recrut"
      >
        {painel}
      </div>

      <JanelaDeReprovar
        cliente={cliente}
        vagaId={vagaId}
        vagaTitulo={c.vaga.titulo}
        alvos={reprovar}
        onFechar={() => setReprovar(null)}
        onFeito={(r) => {
          setReprovar(null);
          avisar(`${nome} foi para Reprovados`, {
            texto:
              r.avisos > 0
                ? "O e-mail de retorno entrou na fila de envio."
                : "Ninguém foi avisado por e-mail.",
          });
          recarregar();
        }}
      />
      <JanelaDeAprovar
        cliente={cliente}
        alvo={aprovar ? { id: c.id, nome } : null}
        emAndamento={emAndamento}
        vagaPublicada={c.vaga.situacao === "publicada"}
        jaContratado={contratado}
        onFechar={() => setAprovar(false)}
        onFeito={(r) => {
          setAprovar(false);
          if (r.contratar) {
            onNavegar({ tela: "contratar", vagaId, candidaturaId: c.id });
            return;
          }
          avisar(`${nome} foi para Aprovados`);
          recarregar();
        }}
      />
      <JanelaDeEnviarPesquisa
        cliente={cliente}
        vagaId={vagaId}
        alvos={pesquisa ? [{ id: c.id, nome }] : null}
        onFechar={() => setPesquisa(false)}
        onFeito={(r) => {
          setPesquisa(false);
          avisar(resumoDoEnvio(r));
          setVersaoDasPesquisas((n) => n + 1);
          carregar();
        }}
      />
      <JanelaDeOutraVaga
        cliente={cliente}
        vagaAtualId={vagaId}
        talentoIds={outraVaga ? [f.talento.id] : null}
        onFechar={() => setOutraVaga(false)}
        onFeito={(r) => {
          setOutraVaga(false);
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
          carregar();
        }}
      />
      <Dialog
        aberto={emailCompleto !== null}
        titulo="E-mail de retorno"
        descricao="O que a pessoa recebe ao ser reprovada. O motivo e o comentário nunca vão no e-mail."
        onFechar={() => setEmailCompleto(null)}
        rodape={
          <FormActions>
            <Button variant="secondary" onClick={() => setEmailCompleto(null)}>
              Fechar
            </Button>
          </FormActions>
        }
      >
        {emailCompleto ? (
          <div className="recrut__nota">
            <strong>{emailCompleto.assunto}</strong>
            <p className="recrut-vagas__email">{emailCompleto.texto}</p>
          </div>
        ) : null}
      </Dialog>
      <JanelaDeCorrigirDados
        cliente={cliente}
        ficha={editar ? f : null}
        onFechar={() => setEditar(false)}
        onFeito={() => {
          setEditar(false);
          avisar("Dados corrigidos");
          carregar();
        }}
      />
      <JanelaDeExcluirPessoa
        aberta={excluir}
        nome={nome}
        onFechar={() => setExcluir(false)}
        excluir={(confirmacao) =>
          cliente.excluirTalento(f.talento.id, confirmacao)
        }
        onFeito={() => {
          setExcluir(false);
          avisar("Dados excluídos", {
            texto: `${plural(f.talento.candidaturas, "candidatura", "candidaturas")}, ${plural(f.curriculos.length, "currículo", "currículos")} e ${plural(f.anotacoes.length, "anotação", "anotações")} saíram do Recrutamento. A cópia de segurança fica guardada por 90 dias.`,
          });
          onNavegar(
            { tela: "vaga", vagaId, aba: "candidatos", vista: "quadro" },
            { substituir: true },
          );
        }}
      />
    </div>
  );
}

function ItemComDescricao({
  rotulo,
  descricao,
}: {
  readonly rotulo: string;
  readonly descricao: string;
}) {
  return (
    <span className="recrut-ficha__item-menu">
      <span>{rotulo}</span>
      <span className="recrut__contador">{descricao}</span>
    </span>
  );
}

/**
 * "Mover para {próxima etapa}" com a lista das etapas ao lado (a atual
 * desabilitada; Aprovados abre a admissão; "Reprovar…" pede o motivo). Sem
 * próxima etapa, só a lista ("Mudar etapa").
 */
function MenuDeMover({
  atual,
  proxima,
  onMover,
}: {
  readonly atual: Etapa;
  readonly proxima: Etapa | null;
  readonly onMover: (etapa: Etapa) => void;
}) {
  const itens = (
    <DropdownMenuContent>
      {ETAPAS.filter((e) => e !== "reprovados").map((e) => (
        <DropdownMenuItem
          key={e}
          disabled={e === atual}
          onSelect={() => onMover(e)}
        >
          <ItemComDescricao
            rotulo={NOME_DA_ETAPA[e]}
            descricao={
              e === atual ? "atual" : e === "aprovados" ? "abre a admissão" : ""
            }
          />
        </DropdownMenuItem>
      ))}
      <DropdownMenuSeparator />
      <DropdownMenuItem
        className="recrut-ficha__perigo"
        onSelect={() => onMover("reprovados")}
      >
        <ItemComDescricao rotulo="Reprovar…" descricao="pede o motivo" />
      </DropdownMenuItem>
    </DropdownMenuContent>
  );
  if (!proxima) {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="secondary">
            Mudar etapa
            <IconeDescer tamanho={16} />
          </Button>
        </DropdownMenuTrigger>
        {itens}
      </DropdownMenu>
    );
  }
  return (
    <span className="recrut-ficha__dividido">
      <Button variant="primary" onClick={() => onMover(proxima)}>
        Mover para {NOME_DA_ETAPA[proxima]}
        <IconeAvancar tamanho={16} />
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <IconButton
            label="Mover para"
            icon={<IconeDescer tamanho={16} />}
            variant="primary"
          />
        </DropdownMenuTrigger>
        {itens}
      </DropdownMenu>
    </span>
  );
}

function CartaoDeDados({
  id,
  titulo,
  linhas,
  onEditar,
}: {
  readonly id: string;
  readonly titulo: string;
  readonly linhas: readonly (readonly [string, string])[];
  readonly onEditar?: () => void;
}) {
  return (
    <section className="recrut__secao" aria-labelledby={id}>
      <div className="recrut__cabecalho">
        <h2 id={id}>{titulo}</h2>
        {onEditar ? (
          <Button
            variant="subtle"
            onClick={onEditar}
            aria-label={`Editar ${titulo.toLowerCase()}`}
          >
            <IconeEditar tamanho={16} />
            Editar
          </Button>
        ) : null}
      </div>
      <dl className="recrut__dl">
        {linhas.map(([rotulo, valor]) => (
          <Fragment key={rotulo}>
            <dt>{rotulo}</dt>
            <dd>{valor}</dd>
          </Fragment>
        ))}
      </dl>
    </section>
  );
}

/** Os candidatos da busca do navegador: a mesma etapa primeiro. */
export function gruposDaBusca(
  lista: readonly CandidaturaDoFunil[],
  etapa: Etapa,
  termo: string,
): { mesma: CandidaturaDoFunil[]; outras: CandidaturaDoFunil[] } {
  const t = semAcento(termo.trim());
  const bate = lista.filter(
    (c) => !t || semAcento(`${nomeCompleto(c)} ${c.email}`).includes(t),
  );
  return {
    mesma: bate.filter((c) => c.etapa === etapa),
    outras: t ? bate.filter((c) => c.etapa !== etapa) : [],
  };
}

/**
 * R-123 / T232 — [<] "X de N em {etapa}" [>]. O meio abre a busca nesta
 * vaga: quem está na mesma etapa primeiro, depois "Outras etapas". Setas
 * escolhem, Enter abre, Esc fecha.
 */
function NavegadorDaVaga({
  candidatos,
  atual,
  etapaAtual,
  posicao,
  total,
  onAnterior,
  onProximo,
  onAbrir,
}: {
  readonly candidatos: readonly CandidaturaDoFunil[];
  readonly atual: string;
  readonly etapaAtual: Etapa;
  readonly posicao: number;
  readonly total: number;
  readonly onAnterior: () => void;
  readonly onProximo: () => void;
  readonly onAbrir: (candidaturaId: string) => void;
}) {
  const id = useId();
  const [aberto, setAberto] = useState(false);
  const [termo, setTermo] = useState("");
  const [ativo, setAtivo] = useState(0);
  const caixa = useRef<HTMLDivElement>(null);
  const grupos = useMemo(
    () => gruposDaBusca(candidatos, etapaAtual, termo),
    [candidatos, etapaAtual, termo],
  );
  const todos = [...grupos.mesma, ...grupos.outras];

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => {
      if (!caixa.current?.contains(e.target as Node)) setAberto(false);
    };
    document.addEventListener("mousedown", fora);
    return () => document.removeEventListener("mousedown", fora);
  }, [aberto]);

  const opcao = (c: CandidaturaDoFunil, comEtapa: boolean) => {
    const i = todos.indexOf(c);
    return (
      <li key={c.id} role="presentation">
        <button
          type="button"
          id={`${id}-${c.id}`}
          role="option"
          aria-selected={i === ativo}
          aria-current={c.id === atual ? "true" : undefined}
          tabIndex={-1}
          className="recrut-vagas__resultado"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setAberto(false);
            if (c.id !== atual) onAbrir(c.id);
          }}
        >
          <span>{nomeCompleto(c)}</span>
          {comEtapa ? (
            <span className="recrut__mudo">{NOME_DA_ETAPA[c.etapa]}</span>
          ) : c.id === atual ? (
            <span className="recrut__mudo">aberto</span>
          ) : null}
        </button>
      </li>
    );
  };

  return (
    <div className="recrut-ficha__navegador" ref={caixa}>
      <IconButton
        label="Candidato anterior"
        icon={<IconeVoltar tamanho={16} />}
        variant="secondary"
        disabled={posicao <= 0}
        aria-keyshortcuts="K"
        onClick={onAnterior}
      />
      <Button
        variant="secondary"
        aria-expanded={aberto}
        aria-controls={`${id}-busca`}
        onClick={() => {
          setAberto((a) => !a);
          setTermo("");
          setAtivo(0);
        }}
      >
        {posicao >= 0
          ? `${posicao + 1} de ${total} em ${NOME_DA_ETAPA[etapaAtual]}`
          : `Em ${NOME_DA_ETAPA[etapaAtual]}`}
        <IconeDescer tamanho={16} />
      </Button>
      <IconButton
        label="Próximo candidato"
        icon={<IconeAvancar tamanho={16} />}
        variant="secondary"
        disabled={posicao < 0 || posicao >= total - 1}
        aria-keyshortcuts="J"
        onClick={onProximo}
      />
      {aberto ? (
        <div id={`${id}-busca`} className="recrut-ficha__popover">
          <label className="recrut__busca">
            <span className="recrut__so-leitor">Buscar nesta vaga</span>
            <IconeBuscar tamanho={16} />
            <input
              type="search"
              role="combobox"
              autoFocus
              aria-expanded
              aria-controls={`${id}-lista`}
              aria-autocomplete="list"
              {...(todos[ativo]
                ? { "aria-activedescendant": `${id}-${todos[ativo]!.id}` }
                : {})}
              placeholder="Buscar nesta vaga"
              value={termo}
              onChange={(e) => {
                setTermo(e.target.value);
                setAtivo(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  setAberto(false);
                  return;
                }
                if (todos.length === 0) return;
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setAtivo((a) => Math.min(todos.length - 1, a + 1));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setAtivo((a) => Math.max(0, a - 1));
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  const alvo = todos[ativo];
                  setAberto(false);
                  if (alvo && alvo.id !== atual) onAbrir(alvo.id);
                }
              }}
            />
          </label>
          <ul
            id={`${id}-lista`}
            role="listbox"
            aria-label="Candidatos desta vaga"
            className="recrut-ficha__resultados"
          >
            {todos.length === 0 ? (
              <li
                role="presentation"
                className="recrut-vagas__resultados-grupo"
              >
                Ninguém com esse nome nesta vaga.
              </li>
            ) : null}
            {grupos.mesma.length > 0 ? (
              <li
                role="presentation"
                className="recrut-vagas__resultados-grupo"
              >
                {NOME_DA_ETAPA[etapaAtual]} · {grupos.mesma.length}
              </li>
            ) : null}
            {grupos.mesma.map((c) => opcao(c, false))}
            {grupos.outras.length > 0 ? (
              <li
                role="presentation"
                className="recrut-vagas__resultados-grupo"
              >
                Outras etapas
              </li>
            ) : null}
            {grupos.outras.map((c) => opcao(c, true))}
          </ul>
          <p className="recrut__contador recrut-ficha__rodape-popover">
            Atalhos: J próximo · K anterior
          </p>
        </div>
      ) : null}
    </div>
  );
}

function Campo({
  rotulo,
  erro,
  dica,
  children,
}: {
  readonly rotulo: string;
  readonly erro?: string | undefined;
  readonly dica?: string;
  readonly children: ReactNode;
}) {
  return (
    <label className="recrut__campo">
      <span>{rotulo}</span>
      {children}
      {erro ? (
        <span className="recrut__erro" role="alert">
          {erro}
        </span>
      ) : dica ? (
        <span className="recrut__contador">{dica}</span>
      ) : null}
    </label>
  );
}

const MOTIVO_DO_CAMPO: Readonly<Record<string, string>> = {
  obrigatorio: "Preencha este campo.",
  curto: "Muito curto.",
  longo: "Passou do tamanho máximo.",
  invalido: "Confira o valor.",
  incompleto: "Está incompleto.",
};

type DadosDaCorrecao = Record<
  | "nome"
  | "sobrenome"
  | "email"
  | "telefone"
  | "cpf"
  | "cep"
  | "cidade"
  | "uf"
  | "bairro"
  | "experiencia",
  string
>;

/** Os dados da ficha como a janela de correção mostra. */
export function dadosDaCorrecao(f: Ficha): DadosDaCorrecao {
  const c = f.candidatura;
  return {
    nome: c.nome,
    sobrenome: c.sobrenome ?? "",
    email: c.email,
    telefone: c.telefone ? telefoneLegivel(c.telefone) : "",
    cpf: c.cpf ? cpfLegivel(c.cpf) : "",
    cep: c.cep ?? "",
    cidade: c.cidade ?? "",
    uf: c.uf ?? "",
    bairro: c.bairro ?? "",
    experiencia: c.experiencia ?? "",
  };
}

/** Se algo mudou na janela (Salvar só habilita com mudança). */
export function correcaoAlterada(
  inicial: DadosDaCorrecao,
  atual: DadosDaCorrecao,
): boolean {
  return (Object.keys(inicial) as (keyof DadosDaCorrecao)[]).some(
    (k) => inicial[k].trim() !== atual[k].trim(),
  );
}

export function JanelaDeCorrigirDados({
  cliente,
  ficha,
  onFechar,
  onFeito,
  consultar = consultarCep,
}: {
  readonly cliente: Pick<ClienteDoRecrutamento, "corrigirDados">;
  readonly ficha: Ficha | null;
  readonly onFechar: () => void;
  readonly onFeito: () => void;
  /** A consulta do CEP (os testes passam uma falsa). */
  readonly consultar?: (cep: string) => Promise<EnderecoDoCepApi>;
}) {
  const inicial = useMemo(
    () => (ficha ? dadosDaCorrecao(ficha) : null),
    [ficha],
  );
  const [d, setD] = useState<DadosDaCorrecao | null>(inicial);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [ocupado, setOcupado] = useState(false);
  const [geral, setGeral] = useState("");
  useEffect(() => {
    setD(inicial);
    setErros({});
    setGeral("");
  }, [inicial]);
  const alterado = !!inicial && !!d && correcaoAlterada(inicial, d);

  async function salvar() {
    if (!ficha || !d) return;
    setOcupado(true);
    setErros({});
    setGeral("");
    try {
      await cliente.corrigirDados(ficha.candidatura.id, d);
      onFeito();
    } catch (e) {
      if (
        e instanceof ErroDoRecrutamento &&
        e.codigo === "cpf_em_uso_na_vaga"
      ) {
        setErros({
          cpf: "Já existe outra candidatura com este CPF nesta vaga.",
        });
      } else if (e instanceof ErroDoRecrutamento && e.campos.length > 0) {
        setErros(
          Object.fromEntries(
            e.campos.map((x) => [
              x.campo,
              MOTIVO_DO_CAMPO[x.motivo] ?? "Confira o valor.",
            ]),
          ),
        );
      } else setGeral("Não foi possível salvar. Nada mudou; tente de novo.");
    } finally {
      setOcupado(false);
    }
  }

  /** O CEP completo preenche bairro, cidade e UF (dá para corrigir depois). */
  function buscarCep(cep: string) {
    const digitos = cep.replace(/\D/g, "");
    if (digitos.length !== 8) return;
    consultar(digitos)
      .then((r) =>
        setD((atual) =>
          atual
            ? {
                ...atual,
                bairro: r.bairro ?? atual.bairro,
                cidade: r.cidade ?? atual.cidade,
                uf: r.uf ?? atual.uf,
              }
            : atual,
        ),
      )
      .catch(() => undefined);
  }

  const campo = (
    k: keyof DadosDaCorrecao,
    rotulo: string,
    extra: Record<string, unknown> = {},
    dica?: string,
  ) => (
    <Campo rotulo={rotulo} erro={erros[k]} {...(dica ? { dica } : {})}>
      <input
        value={d?.[k] ?? ""}
        onChange={(e) => d && setD({ ...d, [k]: e.target.value })}
        aria-invalid={erros[k] ? true : undefined}
        {...extra}
      />
    </Campo>
  );

  return (
    <Dialog
      aberto={ficha !== null}
      titulo={`Editar dados de ${ficha ? nomeCompleto(ficha.candidatura) : ""}`}
      descricao="Corrige o que veio errado na candidatura. O currículo não muda."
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
            Salvar
          </Button>
        </FormActions>
      }
    >
      <div className="recrut__grupo-motivos" style={{ maxHeight: "none" }}>
        {campo("nome", "Nome", { autoComplete: "off" })}
        {campo("sobrenome", "Sobrenome", { autoComplete: "off" })}
        {campo(
          "cpf",
          "CPF",
          {
            inputMode: "numeric",
            autoComplete: "off",
            maxLength: 14,
            placeholder: "000.000.000-00",
            value: mascararCpf(d?.cpf ?? ""),
            onChange: (e: { target: HTMLInputElement }) =>
              d && setD({ ...d, cpf: mascararCpf(e.target.value) }),
          },
          "Necessário para o candidato responder pesquisas.",
        )}
        {campo("email", "E-mail", { type: "email", autoComplete: "off" })}
        {campo("telefone", "Telefone com DDD", {
          inputMode: "tel",
          autoComplete: "off",
          placeholder: "(00) 00000-0000",
          value: telefoneNoCampo(d?.telefone ?? ""),
          onChange: (e: { target: HTMLInputElement }) =>
            d && setD({ ...d, telefone: telefoneNoCampo(e.target.value) }),
        })}
        {campo(
          "cep",
          "CEP",
          {
            inputMode: "numeric",
            autoComplete: "off",
            placeholder: "00000-000",
            value: mascararCep(d?.cep ?? ""),
            onChange: (e: { target: HTMLInputElement }) =>
              d && setD({ ...d, cep: mascararCep(e.target.value) }),
            onBlur: (e: { target: HTMLInputElement }) =>
              buscarCep(e.target.value),
          },
          "Com o CEP completo, bairro e cidade vêm sozinhos.",
        )}
        {campo("bairro", "Bairro", { autoComplete: "off" })}
        {campo("cidade", "Cidade", { autoComplete: "off" })}
        <Campo rotulo="UF" erro={erros.uf}>
          <ListaDeEscolha
            aria-label="UF"
            opcoes={[
              { valor: "", rotulo: "—" },
              ...UFS.map((u) => ({ valor: u, rotulo: u })),
            ]}
            valor={d?.uf ?? ""}
            onMudar={(uf) => d && setD({ ...d, uf })}
          />
        </Campo>
        <Campo rotulo="Experiência" erro={erros.experiencia}>
          <ListaDeEscolha
            aria-label="Experiência"
            opcoes={[
              { valor: "", rotulo: "Não informada" },
              ...Object.entries(EXPERIENCIAS).map(([valor, rotulo]) => ({
                valor,
                rotulo,
              })),
            ]}
            valor={d?.experiencia ?? ""}
            onMudar={(experiencia) => d && setD({ ...d, experiencia })}
          />
        </Campo>
        {geral ? (
          <p className="recrut__erro" role="alert">
            {geral}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}

/**
 * LGPD: confirma escrevendo o nome completo da pessoa. O botão só habilita
 * quando o nome confere (sem acento nem caixa); o servidor confere de novo.
 */
export function JanelaDeExcluirPessoa({
  aberta,
  nome,
  excluir,
  onFechar,
  onFeito,
}: {
  readonly aberta: boolean;
  readonly nome: string;
  readonly excluir: (confirmacao: string) => Promise<unknown>;
  readonly onFechar: () => void;
  readonly onFeito: () => void;
}) {
  const [texto, setTexto] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  useEffect(() => {
    setTexto("");
    setErro("");
  }, [aberta]);
  const confere = nomeConfere(texto, nome);

  async function confirmar() {
    if (!confere) return;
    setOcupado(true);
    setErro("");
    try {
      await excluir(texto.trim().replace(/\s+/g, " "));
      onFeito();
    } catch (e) {
      setErro(
        e instanceof ErroDoRecrutamento && e.codigo === "nome_nao_confere"
          ? "O nome não confere. Escreva exatamente como aparece."
          : "Não foi possível excluir. Nada foi apagado; tente de novo.",
      );
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Dialog
      aberto={aberta}
      titulo={`Excluir os dados de ${nome}?`}
      descricao="Some de todas as vagas e do banco de talentos da empresa, com currículos e anotações. Não dá para desfazer."
      icone={<IconeRemover tamanho={20} />}
      destrutiva
      bloqueado={ocupado}
      onFechar={onFechar}
      rodape={
        <FormActions>
          <Button variant="secondary" onClick={onFechar} disabled={ocupado}>
            Cancelar
          </Button>
          <Button
            variant="danger"
            onClick={() => void confirmar()}
            disabled={ocupado || !confere}
          >
            Excluir dados
          </Button>
        </FormActions>
      }
    >
      <label className="recrut__campo">
        <span>Para confirmar, escreva {nome}</span>
        <input
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          autoComplete="off"
        />
        {erro ? (
          <span className="recrut__erro" role="alert">
            {erro}
          </span>
        ) : null}
      </label>
    </Dialog>
  );
}

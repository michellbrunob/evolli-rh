/**
 * T229 — R-15: a ficha do candidato na vaga. Navegação J/K entre os
 * candidatos da vaga, mover de etapa (Reprovados pede o motivo; Aprovados,
 * a escolha da contratação), currículo (ver, baixar, trocar, versões e
 * verificar de novo), dados com correção, histórico, anotações internas,
 * exclusão pela LGPD e "Contratar" para quem está em Aprovados.
 */
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { EmptyState, StatusBadge } from "../../components";
import { Button, Dialog, IconButton, ListaDeEscolha } from "../../ui";
import {
  IconeAdicionarPessoa,
  IconeBaixarArquivo,
  IconeEmVerificacao,
  IconeEnviarArquivo,
  IconeRemover,
  IconeVer,
  IconeVoltar,
} from "../../ui/icones";
import { FormActions } from "../../components";
import {
  ErroDoRecrutamento,
  type CandidaturaDoFunil,
  type ClienteDoRecrutamento,
  type CurriculoDoTalento,
  type Etapa,
  type EventoDaCandidatura,
  type FichaDoCandidato as Ficha,
} from "../../api/recrutamentoClient";
import { useAvisar } from "../pesquisas/avisos";
import {
  cpfLegivel,
  dataCurta,
  dataEHora,
  ETAPAS,
  EXPERIENCIAS,
  LIMITES,
  mensagemDoArquivo,
  NOME_DA_ETAPA,
  nomeCompleto,
  ORIGEM_DO_TALENTO,
  tamanhoLegivel,
  telefoneLegivel,
  UFS,
} from "./regrasDoRecrutamento";
import {
  RECRUTAMENTO_TITULO_ID,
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

const ACEITOS = ".pdf,.doc,.docx,.png,.jpg,.jpeg,.webp";
const DEZ_MB = 10 * 1024 * 1024;
const EM_ANDAMENTO: readonly Etapa[] = ["inscritos", "triagem", "entrevista"];

const SITUACAO_DO_ARQUIVO = {
  aprovado: { rotulo: "Verificado", variante: "success" },
  em_verificacao: { rotulo: "Em verificação", variante: "warning" },
  reprovado: { rotulo: "Bloqueado pelo antivírus", variante: "danger" },
} as const;

const SITUACAO_DO_EMAIL: Readonly<Record<string, string>> = {
  pendente: "Na fila de envio",
  enviando: "Enviando",
  enviado: "Enviado",
  falhou: "Não saiu",
  descartado: "Não enviado",
};

const TIPO_DO_EMAIL = {
  confirmacao: "Confirmação da candidatura",
  reprovacao: "Retorno da reprovação",
  encerramento: "Aviso de vaga encerrada",
} as const;

export function textoDoEvento(e: EventoDaCandidatura, origem: string): string {
  switch (e.tipo) {
    case "inscricao":
      return `Inscrição pelo ${origem}`;
    case "mudanca_etapa":
      return `Passou de ${e.etapaDe ? NOME_DA_ETAPA[e.etapaDe] : "—"} para ${e.etapaPara ? NOME_DA_ETAPA[e.etapaPara] : "—"}`;
    case "reprovacao":
      return "Reprovação registrada";
    case "reprovacao_desfeita":
      return `Reprovação desfeita${e.etapaPara ? `: voltou para ${NOME_DA_ETAPA[e.etapaPara]}` : ""}`;
    case "contratacao":
      return "Contratado pela Nova admissão";
    case "dados_corrigidos":
      return "Dados corrigidos pelo RH";
    case "curriculo_trocado":
      return "Currículo trocado";
    case "pesquisa_enviada":
      return "Pesquisa enviada por e-mail";
    case "pesquisa_respondida":
      return "Pesquisa respondida";
  }
}

export function FichaDoCandidato({
  cliente,
  vagaId,
  candidaturaId,
  onNavegar,
}: {
  readonly cliente: ClienteDoRecrutamento;
  readonly vagaId: string;
  readonly candidaturaId: string;
  readonly onNavegar: (
    rota: RotaDeRecrutamento,
    opcoes?: { substituir?: boolean },
  ) => void;
}) {
  const avisar = useAvisar();
  const [f, setF] = useState<Ficha | null>(null);
  const [falha, setFalha] = useState<"nao_encontrada" | "erro" | null>(null);
  const [vizinhos, setVizinhos] = useState<CandidaturaDoFunil[]>([]);
  const [reprovar, setReprovar] = useState<AlvoDoFunil[] | null>(null);
  const [aprovar, setAprovar] = useState(false);
  const [emAndamento, setEmAndamento] = useState(0);
  const [editar, setEditar] = useState(false);
  const [excluir, setExcluir] = useState(false);
  const [nota, setNota] = useState("");
  const [salvandoNota, setSalvandoNota] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [pesquisa, setPesquisa] = useState(false);
  const [versaoDasPesquisas, setVersaoDasPesquisas] = useState(0);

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
      .then((r) => {
        setVizinhos(r.candidaturas);
        setEmAndamento(
          r.candidaturas.filter(
            (c) => c.id !== candidaturaId && EM_ANDAMENTO.includes(c.etapa),
          ).length,
        );
      })
      .catch(() => undefined);
  }, [cliente, vagaId, candidaturaId]);
  useEffect(() => {
    carregar();
    carregarVizinhos();
  }, [carregar, carregarVizinhos]);

  const posicao = vizinhos.findIndex((c) => c.id === candidaturaId);
  const irPara = useCallback(
    (passo: 1 | -1) => {
      const alvo = vizinhos[posicao + passo];
      if (alvo)
        onNavegar(
          { tela: "candidato", vagaId, candidaturaId: alvo.id },
          { substituir: true },
        );
    },
    [vizinhos, posicao, onNavegar, vagaId],
  );
  useEffect(() => {
    const tecla = (e: globalThis.KeyboardEvent) => {
      const alvo = e.target as HTMLElement | null;
      if (
        alvo &&
        (alvo.closest(
          "input, textarea, select, [contenteditable], [role=dialog]",
        ) ||
          e.ctrlKey ||
          e.metaKey ||
          e.altKey)
      )
        return;
      if (e.key === "j" || e.key === "J") irPara(1);
      if (e.key === "k" || e.key === "K") irPara(-1);
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [irPara]);

  const voltar = (
    <button
      type="button"
      className="recrut__voltar"
      onClick={() =>
        onNavegar({ tela: "vaga", vagaId, aba: "candidatos", vista: "quadro" })
      }
    >
      <IconeVoltar tamanho={16} />
      Voltar para a vaga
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
          Candidato
        </h1>
        <EmptyState
          title="Candidato não encontrado"
          description="A candidatura pode ter sido excluída ou o link está incompleto."
        />
      </div>
    );
  }
  if (falha === "erro" || !f) {
    return (
      <div className="recrut" aria-busy={!falha}>
        {voltar}
        <h1 id={RECRUTAMENTO_TITULO_ID} tabIndex={-1}>
          Candidato
        </h1>
        {falha ? (
          <EmptyState
            title="Não deu para carregar o candidato"
            description="Confira a conexão e tente de novo."
            action={<Button onClick={carregar}>Tentar de novo</Button>}
          />
        ) : (
          <p className="recrut__mudo">Carregando…</p>
        )}
      </div>
    );
  }

  const c = f.candidatura;
  const nome = nomeCompleto(c);
  const contratado = !!c.colaboradorId;
  const origem =
    c.origem === "banco_de_talentos"
      ? "Banco de talentos"
      : c.origem === "importacao"
        ? "currículo importado pelo RH"
        : "formulário de candidatura";
  const podeEnviarPesquisa =
    c.vaga.situacao === "publicada" && c.etapa !== "reprovados" && !contratado;

  async function mover(etapa: Etapa) {
    if (etapa === c.etapa) return;
    if (etapa === "reprovados") {
      setReprovar([{ id: c.id, nome }]);
      return;
    }
    if (etapa === "aprovados") {
      setAprovar(true);
      return;
    }
    try {
      await cliente.mover([c.id], etapa);
      avisar(`${nome} foi para ${NOME_DA_ETAPA[etapa]}`, {
        ...(c.etapa === "reprovados"
          ? { texto: "Se o e-mail de reprovação já saiu, ele não volta atrás." }
          : {}),
      });
      carregar();
      carregarVizinhos();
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
      carregar();
      carregarVizinhos();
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

  async function anotar(e: FormEvent) {
    e.preventDefault();
    if (!nota.trim()) return;
    setSalvandoNota(true);
    try {
      await cliente.anotar(c.id, nota.trim());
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

  const ultimoEmailDeReprovacao = f.emails.find((e) => e.tipo === "reprovacao");

  return (
    <div className="recrut">
      {voltar}
      <div className="recrut__cabecalho">
        <div>
          <h1 id={RECRUTAMENTO_TITULO_ID} tabIndex={-1}>
            {nome}{" "}
            {contratado ? (
              <StatusBadge variant="success">Contratado</StatusBadge>
            ) : (
              <StatusBadge
                variant={c.etapa === "reprovados" ? "danger" : "info"}
              >
                {NOME_DA_ETAPA[c.etapa]}
              </StatusBadge>
            )}
          </h1>
          <p className="recrut__subtitulo">
            {c.vaga.titulo} · inscrição em {dataCurta(c.criadoEm)}
            {posicao >= 0
              ? ` · ${posicao + 1} de ${vizinhos.length} na vaga`
              : ""}
          </p>
        </div>
        <div className="recrut__acoes">
          <Button
            variant="subtle"
            onClick={() => irPara(-1)}
            disabled={posicao <= 0}
            aria-keyshortcuts="K"
          >
            Anterior
          </Button>
          <Button
            variant="subtle"
            onClick={() => irPara(1)}
            disabled={posicao < 0 || posicao >= vizinhos.length - 1}
            aria-keyshortcuts="J"
          >
            Próximo
          </Button>
          {!contratado ? (
            <ListaDeEscolha
              aria-label="Mover para"
              opcoes={ETAPAS.map((e) => ({
                valor: e,
                rotulo: NOME_DA_ETAPA[e],
              }))}
              valor={c.etapa}
              onMudar={(e) => void mover(e as Etapa)}
            />
          ) : null}
          {c.etapa === "aprovados" && !contratado ? (
            <Button
              variant="primary"
              onClick={() =>
                onNavegar({ tela: "contratar", vagaId, candidaturaId: c.id })
              }
            >
              <IconeAdicionarPessoa tamanho={16} />
              Contratar
            </Button>
          ) : null}
        </div>
      </div>
      <p className="recrut__contador" style={{ margin: 0 }}>
        Atalhos: J próximo · K anterior
      </p>

      <div className="recrut__ficha">
        <div className="recrut">
          {c.etapa === "reprovados" ? (
            <section
              className="recrut__secao"
              aria-labelledby="ficha-reprovacao"
            >
              <h2 id="ficha-reprovacao">Reprovação</h2>
              <p className="recrut__mudo" style={{ margin: 0 }}>
                A reprovação é uma decisão do RH. O candidato não vê o motivo
                nem o comentário.
              </p>
              <dl className="recrut__dl">
                <dt>Motivo</dt>
                <dd>{c.motivoNome ?? "—"}</dd>
                <dt>Em que etapa</dt>
                <dd>
                  {c.etapaAntesDaReprovacao
                    ? NOME_DA_ETAPA[c.etapaAntesDaReprovacao]
                    : "—"}
                </dd>
                <dt>Comentário interno</dt>
                <dd>{c.comentarioReprovacao || "—"}</dd>
                <dt>E-mail de retorno</dt>
                <dd>
                  {ultimoEmailDeReprovacao
                    ? `${SITUACAO_DO_EMAIL[ultimoEmailDeReprovacao.situacao] ?? ultimoEmailDeReprovacao.situacao} · ${dataEHora(ultimoEmailDeReprovacao.em)}`
                    : "Não enviado"}
                </dd>
              </dl>
              <div>
                <Button
                  variant="secondary"
                  onClick={() => void desfazerReprovacao()}
                >
                  Desfazer reprovação
                </Button>
              </div>
            </section>
          ) : null}

          <section className="recrut__secao" aria-labelledby="ficha-curriculo">
            <h2 id="ficha-curriculo">Currículo</h2>
            {f.curriculos.length === 0 ? (
              <p className="recrut__mudo" style={{ margin: 0 }}>
                Nenhum arquivo enviado.
              </p>
            ) : (
              <ul className="recrut__linha-do-tempo">
                {f.curriculos.map((cv, i) => {
                  const s = SITUACAO_DO_ARQUIVO[cv.situacao];
                  return (
                    <li key={cv.id}>
                      <div>
                        <strong>
                          {i === 0
                            ? "Versão atual"
                            : `Versão de ${dataCurta(cv.criadoEm)}`}
                        </strong>{" "}
                        <StatusBadge variant={s.variante}>
                          {s.rotulo}
                        </StatusBadge>
                      </div>
                      <div className="recrut__mudo">
                        {cv.formato.toUpperCase()} ·{" "}
                        {tamanhoLegivel(cv.tamanhoBytes)} ·{" "}
                        {cv.enviadoPor === "candidato"
                          ? "enviado pelo candidato"
                          : "enviado pelo RH"}{" "}
                        em {dataCurta(cv.criadoEm)}
                      </div>
                      <div className="recrut__acoes">
                        {cv.situacao === "aprovado" ? (
                          <>
                            <a
                              className="recrut__chip"
                              href={cliente.urlDoCurriculo(cv.id, true)}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              <IconeVer tamanho={16} /> Abrir em outra aba
                            </a>
                            <a
                              className="recrut__chip"
                              href={cliente.urlDoCurriculo(cv.id)}
                            >
                              <IconeBaixarArquivo tamanho={16} /> Baixar
                            </a>
                          </>
                        ) : cv.situacao === "em_verificacao" ? (
                          <Button
                            variant="subtle"
                            onClick={() => void verificar(cv)}
                          >
                            <IconeEmVerificacao tamanho={16} />
                            Verificar de novo
                          </Button>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            <div>
              <label className="recrut__chip" aria-disabled={enviando}>
                <IconeEnviarArquivo tamanho={16} />
                {enviando ? "Enviando…" : "Enviar outro arquivo"}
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
              <p className="recrut__contador">
                PDF, Word ou imagem, até 10 MB. O anterior continua guardado.
              </p>
            </div>
          </section>

          <section className="recrut__secao" aria-labelledby="ficha-anotacoes">
            <h2 id="ficha-anotacoes">Anotações</h2>
            <form onSubmit={(e) => void anotar(e)} className="recrut__campo">
              <label className="recrut__so-leitor" htmlFor="ficha-nota">
                Nova anotação
              </label>
              <textarea
                id="ficha-nota"
                className="recrut__campo-texto"
                rows={3}
                maxLength={LIMITES.anotacao}
                placeholder="Escreva uma anotação sobre o candidato…"
                value={nota}
                onChange={(e) => setNota(e.target.value)}
              />
              <span className="recrut__contador">
                O candidato nunca vê anotações.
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
            {f.anotacoes.map((a) => (
              <div key={a.id} className="recrut__nota">
                <div className="recrut__card-meta">
                  <span>{a.autorNome ?? "RH"}</span>
                  <span>{dataEHora(a.criadoEm)}</span>
                  {a.vagaTitulo && a.vagaId !== vagaId ? (
                    <span>na vaga {a.vagaTitulo}</span>
                  ) : null}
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

          <PesquisasDaFicha
            cliente={cliente}
            candidaturaId={c.id}
            versao={versaoDasPesquisas}
            {...(podeEnviarPesquisa
              ? { onEnviar: () => setPesquisa(true) }
              : {})}
          />

          <section className="recrut__secao" aria-labelledby="ficha-historico">
            <h2 id="ficha-historico">Histórico na vaga</h2>
            <ul className="recrut__linha-do-tempo">
              {f.historico.map((e) => (
                <li key={e.id}>
                  <div>{textoDoEvento(e, origem)}</div>
                  <div className="recrut__mudo">
                    {dataEHora(e.criadoEm)}
                    {e.autorNome ? ` · ${e.autorNome}` : ""}
                  </div>
                </li>
              ))}
            </ul>
            {f.emails.length > 0 ? (
              <>
                <h3 style={{ margin: 0, fontSize: "var(--text-ui)" }}>
                  E-mails ao candidato
                </h3>
                <ul className="recrut__linha-do-tempo">
                  {f.emails.map((e, i) => (
                    <li key={i}>
                      {TIPO_DO_EMAIL[e.tipo]} ·{" "}
                      {SITUACAO_DO_EMAIL[e.situacao] ?? e.situacao}
                      <div className="recrut__mudo">{dataEHora(e.em)}</div>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
          </section>
        </div>

        <aside className="recrut">
          <section className="recrut__secao" aria-labelledby="ficha-dados">
            <h2 id="ficha-dados">Dados</h2>
            <dl className="recrut__dl" style={{ gridTemplateColumns: "1fr" }}>
              <dt>E-mail</dt>
              <dd>{c.email}</dd>
              <dt>Telefone</dt>
              <dd>{telefoneLegivel(c.telefone)}</dd>
              <dt>CPF</dt>
              <dd>{cpfLegivel(c.cpf)}</dd>
              <dt>Endereço</dt>
              <dd>
                {[
                  c.bairro,
                  [c.cidade, c.uf].filter(Boolean).join(" – "),
                  c.cep ? `CEP ${c.cep}` : null,
                ]
                  .filter(Boolean)
                  .join(", ") || "—"}
              </dd>
              <dt>Experiência</dt>
              <dd>{c.experiencia ? EXPERIENCIAS[c.experiencia] : "—"}</dd>
              <dt>Mensagem</dt>
              <dd>{c.mensagem || "—"}</dd>
              <dt>Veio por</dt>
              <dd>{ORIGEM_DO_TALENTO[f.talento.origem]}</dd>
            </dl>
            <div className="recrut__acoes">
              <Button variant="secondary" onClick={() => setEditar(true)}>
                Corrigir dados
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
          <section className="recrut__secao" aria-labelledby="ficha-lgpd">
            <h2 id="ficha-lgpd">Excluir dados (LGPD)</h2>
            <p className="recrut__mudo" style={{ margin: 0 }}>
              Apaga currículos, anotações e candidaturas desta pessoa em todas
              as vagas da empresa. Use para pedidos de exclusão.
            </p>
            <div>
              <Button variant="danger" onClick={() => setExcluir(true)}>
                Excluir candidato
              </Button>
            </div>
            {contratado ? (
              <p className="recrut__contador" style={{ margin: 0 }}>
                A ficha em Colaboradores não muda: só os dados do Recrutamento
                são apagados.
              </p>
            ) : null}
          </section>
        </aside>
      </div>

      <JanelaDeReprovar
        cliente={cliente}
        vagaId={vagaId}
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
          carregar();
          carregarVizinhos();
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
          carregar();
          carregarVizinhos();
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
          avisar("Dados excluídos");
          onNavegar(
            { tela: "vaga", vagaId, aba: "candidatos", vista: "quadro" },
            { substituir: true },
          );
        }}
      />
    </div>
  );
}

function Campo({
  rotulo,
  erro,
  children,
}: {
  readonly rotulo: string;
  readonly erro?: string | undefined;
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

function JanelaDeCorrigirDados({
  cliente,
  ficha,
  onFechar,
  onFeito,
}: {
  readonly cliente: ClienteDoRecrutamento;
  readonly ficha: Ficha | null;
  readonly onFechar: () => void;
  readonly onFeito: () => void;
}) {
  const vazio = {
    nome: "",
    sobrenome: "",
    email: "",
    telefone: "",
    cpf: "",
    cep: "",
    cidade: "",
    uf: "",
    bairro: "",
    experiencia: "",
  };
  const [d, setD] = useState(vazio);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [ocupado, setOcupado] = useState(false);
  const [geral, setGeral] = useState("");
  useEffect(() => {
    if (!ficha) return;
    const c = ficha.candidatura;
    setD({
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
    });
    setErros({});
    setGeral("");
  }, [ficha]);
  const alterado = useMemo(() => !!ficha, [ficha]);

  async function salvar() {
    if (!ficha) return;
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
  const campo = (
    k: keyof typeof vazio,
    rotulo: string,
    extra: Record<string, unknown> = {},
  ) => (
    <Campo rotulo={rotulo} erro={erros[k]}>
      <input
        value={d[k]}
        onChange={(e) => setD({ ...d, [k]: e.target.value })}
        aria-invalid={erros[k] ? true : undefined}
        {...extra}
      />
    </Campo>
  );

  return (
    <Dialog
      aberto={ficha !== null}
      titulo={`Corrigir dados de ${ficha ? nomeCompleto(ficha.candidatura) : ""}`}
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
            disabled={ocupado}
          >
            Salvar dados
          </Button>
        </FormActions>
      }
    >
      <div className="recrut__grupo-motivos" style={{ maxHeight: "none" }}>
        {campo("nome", "Nome", { autoComplete: "off" })}
        {campo("sobrenome", "Sobrenome", { autoComplete: "off" })}
        {campo("email", "E-mail", { type: "email", autoComplete: "off" })}
        {campo("telefone", "Telefone com DDD", {
          inputMode: "tel",
          autoComplete: "off",
        })}
        {campo("cpf", "CPF", { inputMode: "numeric", autoComplete: "off" })}
        {campo("cep", "CEP", { inputMode: "numeric", autoComplete: "off" })}
        {campo("bairro", "Bairro", { autoComplete: "off" })}
        {campo("cidade", "Cidade", { autoComplete: "off" })}
        <Campo rotulo="UF" erro={erros.uf}>
          <ListaDeEscolha
            aria-label="UF"
            opcoes={[
              { valor: "", rotulo: "—" },
              ...UFS.map((u) => ({ valor: u, rotulo: u })),
            ]}
            valor={d.uf}
            onMudar={(uf) => setD({ ...d, uf })}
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
            valor={d.experiencia}
            onMudar={(experiencia) => setD({ ...d, experiencia })}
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

/** LGPD: confirma escrevendo o nome da pessoa (o servidor confere de novo). */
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

  async function confirmar() {
    setOcupado(true);
    setErro("");
    try {
      await excluir(texto);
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
            disabled={ocupado || texto.trim() === ""}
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

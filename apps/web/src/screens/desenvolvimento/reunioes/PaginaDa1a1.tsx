/**
 * T222 — R-19..R-25: a página da 1:1. Cabeçalho com a data, o dia da
 * semana, os participantes, quem registrou e quando; anterior e próxima da
 * mesma pessoa; abas Conversa e Nota privada (só para quem lê). Data e hora
 * mudam numa janela; os comentários, no lugar; a nota salva sozinha. Os
 * entregáveis salvos: concluir, reabrir, editar, excluir e comentar (com
 * aviso por e-mail). Mais ações: PDF (sem a nota privada) e excluir.
 */
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { FormActions, StatusBadge } from "../../../components";
import {
  Button,
  Dialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../../../ui";
import {
  IconeAvancar,
  IconeDocumento,
  IconeEditar,
  IconeMaisAcoes,
  IconeRemover,
  IconeVoltar,
} from "../../../ui/icones";
import { diaCivilDeHoje, formatarInstante } from "../../../format/data";
import { plural } from "../../../format/plural";
import type {
  EntregavelDa1a1,
  Reuniao1a1,
} from "../../../api/reunioes1a1Client";
import { ConteudoDoComentario } from "../../pessoas/ficha/comentarios/conteudoSeguro";
import { useAvisar } from "../../pesquisas/avisos";
import { baixarArquivo } from "../../dashboard/exportacao";
import { CampoDeTextoRico } from "./CampoDeTextoRico";
import {
  dataCurta,
  diaDaSemana,
  MOTIVO_SEM_EMAIL,
  ROTULO_DO_RESPONSAVEL,
  textoDoAviso,
} from "./regrasDas1a1";
import type { ServicoDas1a1 } from "./servicoDas1a1";
import "../pdi/Pdi.css";
import "./Reunioes.css";

type Aba = "conversa" | "nota";
const PAUSA_DA_NOTA = 1200;

export function PaginaDa1a1({
  servico,
  tituloId,
  reuniaoId,
  hoje = diaCivilDeHoje(),
  onAbrir,
  onHistorico,
  onExcluida,
}: {
  readonly servico: ServicoDas1a1;
  readonly tituloId: string;
  readonly reuniaoId: string;
  readonly hoje?: string;
  readonly onAbrir: (id: string) => void;
  readonly onHistorico: (colaboradorId: string) => void;
  readonly onExcluida: (colaboradorId: string) => void;
}) {
  const avisar = useAvisar();
  const [r, setR] = useState<Reuniao1a1 | null>(null);
  const [falha, setFalha] = useState<"erro" | "nao-achou" | null>(null);
  const [aba, setAba] = useState<Aba>("conversa");
  const [editandoData, setEditandoData] = useState(false);
  const [editandoTexto, setEditandoTexto] = useState(false);
  const [excluir, setExcluir] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    let vivo = true;
    servico
      .obter(reuniaoId)
      .then((d) => vivo && setR(d))
      .catch((e: unknown) => {
        if (!vivo) return;
        const s = (e as { status?: number } | null)?.status;
        setFalha(s === 404 ? "nao-achou" : "erro");
      });
    return () => {
      vivo = false;
    };
  }, [servico, reuniaoId]);

  const executar = useCallback(
    async (acao: () => Promise<Reuniao1a1>, ok?: string) => {
      setOcupado(true);
      try {
        const novo = await acao();
        setR(novo);
        if (ok) avisar(ok);
        return true;
      } catch {
        avisar("Não foi possível salvar. Tente de novo.", { tom: "erro" });
        return false;
      } finally {
        setOcupado(false);
      }
    },
    [avisar],
  );

  if (falha) {
    return (
      <div className="desenvolvimento">
        <h1 id={tituloId} className="desenvolvimento__titulo" tabIndex={-1}>
          Reunião 1:1
        </h1>
        <p className="desenvolvimento__nota" role="status">
          {falha === "nao-achou"
            ? "Esta 1:1 não existe ou você não tem acesso a ela."
            : "Não foi possível carregar a 1:1."}
        </p>
      </div>
    );
  }
  if (!r) {
    return (
      <div
        className="desenvolvimento"
        role="status"
        aria-label="Carregando a 1:1…"
      >
        <span className="desenvolvimento__esqueleto-linha" />
      </div>
    );
  }

  const conduzida = r.gestor?.nome ?? "RH";
  /** T222 — o PDF da 1:1, gerado no servidor (sem a nota privada). */
  const baixarPdf = async () => {
    try {
      const arquivo = await servico.pdf(r.id);
      baixarArquivo(arquivo.blob, arquivo.nome, "application/pdf");
      avisar("PDF gerado.");
    } catch {
      avisar("Não foi possível gerar o PDF. Tente de novo.", { tom: "erro" });
    }
  };
  return (
    <div className="desenvolvimento">
      <header className="desenvolvimento__cabecalho">
        <div className="desenvolvimento__titulos">
          <h1 id={tituloId} className="desenvolvimento__titulo" tabIndex={-1}>
            {`1:1 de ${dataCurta(r.data)}`}
          </h1>
          <p className="reunioes__dados">
            <span>{`${diaDaSemana(r.data)}${r.horario ? `, às ${r.horario}` : ""}`}</span>
            <span>{`${r.colaborador.nome} e ${conduzida}`}</span>
            <span>
              {`Registrada por ${r.registradaPor.nome ?? "—"} em ${formatarInstante(r.registradaEm)}`}
            </span>
            <span>{`${r.posicao.numero}ª de ${r.posicao.total}`}</span>
          </p>
        </div>
        <div className="desenvolvimento__acoes-topo">
          <Button
            disabled={!r.anteriorId}
            onClick={() => r.anteriorId && onAbrir(r.anteriorId)}
          >
            <IconeVoltar tamanho={16} />
            Anterior
          </Button>
          <Button
            disabled={!r.proximaId}
            onClick={() => r.proximaId && onAbrir(r.proximaId)}
          >
            Próxima
            <IconeAvancar tamanho={16} />
          </Button>
          <Button
            variant="subtle"
            onClick={() => onHistorico(r.colaborador.id)}
          >
            Histórico
          </Button>
          {r.podeAlterar ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button aria-label="Mais ações">
                  <IconeMaisAcoes tamanho={16} />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent className="desenvolvimento__menu">
                <DropdownMenuItem
                  icone={<IconeEditar tamanho={16} />}
                  onSelect={() => setEditandoData(true)}
                >
                  Alterar data e horário
                </DropdownMenuItem>
                <DropdownMenuItem
                  icone={<IconeDocumento tamanho={16} />}
                  onSelect={() => void baixarPdf()}
                >
                  Baixar PDF (sem a nota privada)
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  icone={<IconeRemover tamanho={16} />}
                  className="desenvolvimento__menu-perigo"
                  onSelect={() => setExcluir(true)}
                >
                  Excluir 1:1
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      </header>

      <div
        className="desenvolvimento__abas"
        role="tablist"
        aria-label="Seções da 1:1"
      >
        {(
          [
            ["conversa", "Conversa"],
            ...(r.podeVerNota ? [["nota", "Nota privada"]] : []),
          ] as [Aba, string][]
        ).map(([valor, rotulo]) => (
          <button
            key={valor}
            type="button"
            role="tab"
            id={`reuniao-aba-${valor}`}
            aria-selected={aba === valor}
            aria-controls={`reuniao-painel-${valor}`}
            tabIndex={aba === valor ? 0 : -1}
            className="desenvolvimento__aba evolli-aba"
            onClick={() => setAba(valor)}
          >
            {rotulo}
          </button>
        ))}
      </div>

      {aba === "conversa" ? (
        <div
          id="reuniao-painel-conversa"
          role="tabpanel"
          aria-labelledby="reuniao-aba-conversa"
          className="desenvolvimento__painel"
        >
          <section className="pdi-cartao" aria-labelledby="reuniao-comentarios">
            <div className="reunioes__cabeca">
              <h2 id="reuniao-comentarios" className="pdi-cartao__titulo">
                Comentários
              </h2>
              {r.podeAlterar && !editandoTexto ? (
                <Button variant="subtle" onClick={() => setEditandoTexto(true)}>
                  <IconeEditar tamanho={16} />
                  Editar
                </Button>
              ) : null}
            </div>
            {editandoTexto ? (
              <EdicaoDosComentarios
                inicial={r.comentarios}
                ocupado={ocupado}
                onCancelar={() => setEditandoTexto(false)}
                onSalvar={async (html) => {
                  if (
                    await executar(
                      () =>
                        servico.alterar(r.id, { comentarios: html || null }),
                      "Comentários salvos.",
                    )
                  )
                    setEditandoTexto(false);
                }}
              />
            ) : r.comentarios ? (
              <ConteudoDoComentario
                html={r.comentarios}
                listas
                className="comentarios__conteudo"
              />
            ) : (
              <p className="pdi-ajuda">Nenhum comentário registrado.</p>
            )}
          </section>

          <section className="pdi-cartao" aria-labelledby="reuniao-entregaveis">
            <h2 id="reuniao-entregaveis" className="pdi-cartao__titulo">
              {`Entregáveis (${r.entregaveis.length})`}
            </h2>
            {r.entregaveis.length === 0 ? (
              <p className="pdi-ajuda">Nenhum entregável combinado.</p>
            ) : (
              <ul className="reunioes__lista-simples">
                {r.entregaveis.map((e) => (
                  <Entregavel
                    key={e.id}
                    e={e}
                    hoje={hoje}
                    podeAlterar={r.podeAlterar}
                    emailDisponivel={r.emailDisponivel}
                    ocupado={ocupado}
                    onConcluir={() =>
                      executar(
                        () => servico.concluirEntregavel(r.id, e.id),
                        "Entregável concluído.",
                      )
                    }
                    onReabrir={() =>
                      executar(
                        () => servico.reabrirEntregavel(r.id, e.id),
                        "Entregável reaberto.",
                      )
                    }
                    onEditar={(d) =>
                      executar(
                        () => servico.alterarEntregavel(r.id, e.id, d),
                        "Entregável salvo.",
                      )
                    }
                    onExcluir={() =>
                      executar(
                        () => servico.excluirEntregavel(r.id, e.id),
                        "Entregável excluído.",
                      )
                    }
                    onComentar={async (texto, avisarPorEmail) => {
                      let aviso: string | null = null;
                      const ok = await executar(async () => {
                        const n = await servico.comentarEntregavel(
                          r.id,
                          e.id,
                          texto,
                          avisarPorEmail,
                        );
                        aviso = avisarPorEmail ? textoDoAviso(n.aviso) : null;
                        return n;
                      });
                      if (ok)
                        avisar(
                          aviso
                            ? `Comentário salvo. ${aviso}`
                            : "Comentário salvo.",
                        );
                      return ok;
                    }}
                  />
                ))}
              </ul>
            )}
            <p className="pdi-ajuda">
              Depois de salva, a 1:1 não recebe entregáveis novos: combine na
              próxima conversa.
            </p>
          </section>
        </div>
      ) : (
        <div
          id="reuniao-painel-nota"
          role="tabpanel"
          aria-labelledby="reuniao-aba-nota"
          className="desenvolvimento__painel"
        >
          <NotaPrivada
            r={r}
            onSalvar={(html) => servico.salvarNota(r.id, html)}
          />
        </div>
      )}

      <JanelaDaData
        aberta={editandoData}
        r={r}
        hoje={hoje}
        ocupado={ocupado}
        onFechar={() => setEditandoData(false)}
        onSalvar={async (data, horario) => {
          if (
            await executar(
              () => servico.alterar(r.id, { data, horario: horario || null }),
              "Data salva.",
            )
          )
            setEditandoData(false);
        }}
      />

      <Dialog
        aberto={excluir}
        titulo="Excluir esta 1:1?"
        destrutiva
        papel="alertdialog"
        onFechar={() => setExcluir(false)}
        bloqueado={ocupado}
        rodape={
          <FormActions>
            <Button data-acao-segura="" onClick={() => setExcluir(false)}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              disabled={ocupado}
              onClick={async () => {
                setOcupado(true);
                try {
                  await servico.excluir(r.id);
                  avisar("1:1 excluída.");
                  onExcluida(r.colaborador.id);
                } catch {
                  avisar("Não foi possível excluir. Tente de novo.", {
                    tom: "erro",
                  });
                  setOcupado(false);
                }
              }}
            >
              Excluir 1:1
            </Button>
          </FormActions>
        }
      >
        <p>
          {`A 1:1 de ${dataCurta(r.data)} entre ${r.colaborador.nome} e ${conduzida} sai do histórico, com ${plural(r.contagens.entregaveis, "entregável", "entregáveis")}, ${plural(r.contagens.comentarios, "comentário", "comentários")}${r.contagens.temNota ? " e a nota privada" : ""}. Não dá para desfazer.`}
        </p>
      </Dialog>
    </div>
  );
}

function EdicaoDosComentarios({
  inicial,
  ocupado,
  onCancelar,
  onSalvar,
}: {
  readonly inicial: string | null;
  readonly ocupado: boolean;
  readonly onCancelar: () => void;
  readonly onSalvar: (html: string) => void;
}) {
  const [html, setHtml] = useState(inicial ?? "");
  return (
    <div className="desenvolvimento__painel">
      <CampoDeTextoRico
        rotulo="Comentários da 1:1"
        placeholder="Escreva os principais pontos da conversa"
        valorInicial={inicial}
        onMudar={setHtml}
        descricao="Visível para o colaborador."
      />
      <FormActions>
        <Button disabled={ocupado} onClick={onCancelar}>
          Cancelar
        </Button>
        <Button
          variant="primary"
          disabled={ocupado}
          onClick={() => onSalvar(html)}
        >
          Salvar comentários
        </Button>
      </FormActions>
    </div>
  );
}

/** R-20 — a nota privada salva sozinha, com o indicador. */
function NotaPrivada({
  r,
  onSalvar,
}: {
  readonly r: Reuniao1a1;
  readonly onSalvar: (html: string) => Promise<{ notaAtualizadaEm: string }>;
}) {
  const [estado, setEstado] = useState<
    "salvo" | "pendente" | "salvando" | "erro"
  >("salvo");
  const [quando, setQuando] = useState(r.notaAtualizadaEm ?? null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  return (
    <section className="pdi-cartao" aria-labelledby="reuniao-nota">
      <div className="reunioes__cabeca">
        <h2 id="reuniao-nota" className="pdi-cartao__titulo">
          Nota privada
        </h2>
        <span className="pdi-ajuda" role="status">
          {estado === "salvando"
            ? "Salvando…"
            : estado === "pendente"
              ? "Alterações não salvas…"
              : estado === "erro"
                ? "Não foi possível salvar a nota."
                : quando
                  ? `Salva em ${formatarInstante(quando)}`
                  : "Salva automaticamente"}
        </span>
      </div>
      <CampoDeTextoRico
        rotulo="Nota privada"
        placeholder="Algo que só o gestor desta 1:1 e o RH devem ler"
        valorInicial={r.notaPrivada ?? null}
        descricao="Só o gestor desta 1:1 e o RH leem. Não vai para e-mail, exportação nem para o colaborador."
        onMudar={(html) => {
          setEstado("pendente");
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => {
            setEstado("salvando");
            onSalvar(html)
              .then((x) => {
                setQuando(x.notaAtualizadaEm);
                setEstado("salvo");
              })
              .catch(() => setEstado("erro"));
          }, PAUSA_DA_NOTA);
        }}
      />
    </section>
  );
}

function JanelaDaData({
  aberta,
  r,
  hoje,
  ocupado,
  onFechar,
  onSalvar,
}: {
  readonly aberta: boolean;
  readonly r: Reuniao1a1;
  readonly hoje: string;
  readonly ocupado: boolean;
  readonly onFechar: () => void;
  readonly onSalvar: (data: string, horario: string) => void;
}) {
  const base = useId();
  const [data, setData] = useState(r.data);
  const [horario, setHorario] = useState(r.horario ?? "");
  const [erro, setErro] = useState("");
  useEffect(() => {
    if (aberta) {
      setData(r.data);
      setHorario(r.horario ?? "");
      setErro("");
    }
  }, [aberta, r.data, r.horario]);
  return (
    <Dialog
      aberto={aberta}
      titulo="Alterar data e horário"
      onFechar={onFechar}
      bloqueado={ocupado}
      rodape={
        <FormActions>
          <Button onClick={onFechar}>Cancelar</Button>
          <Button
            variant="primary"
            disabled={ocupado}
            onClick={() => {
              if (!data) return setErro("Informe a data da 1:1.");
              if (data > hoje) return setErro("A data não pode ser no futuro.");
              onSalvar(data, horario);
            }}
          >
            Salvar
          </Button>
        </FormActions>
      }
    >
      <div className="desenvolvimento__painel">
        <div className="pdi-campo-grupo">
          <label className="pdi-rotulo" htmlFor={`${base}-d`}>
            Data
          </label>
          <input
            id={`${base}-d`}
            type="date"
            className="pdi-campo"
            max={hoje}
            value={data}
            aria-invalid={erro ? true : undefined}
            onChange={(e) => {
              setData(e.target.value);
              setErro("");
            }}
          />
          {erro ? (
            <p className="pdi-erro" role="alert">
              {erro}
            </p>
          ) : null}
        </div>
        <div className="pdi-campo-grupo">
          <label className="pdi-rotulo" htmlFor={`${base}-h`}>
            Horário <span className="pdi-opcional">(opcional)</span>
          </label>
          <input
            id={`${base}-h`}
            type="time"
            className="pdi-campo"
            value={horario}
            onChange={(e) => setHorario(e.target.value)}
          />
        </div>
      </div>
    </Dialog>
  );
}

function Entregavel({
  e,
  hoje,
  podeAlterar,
  emailDisponivel,
  ocupado,
  onConcluir,
  onReabrir,
  onEditar,
  onExcluir,
  onComentar,
}: {
  readonly e: EntregavelDa1a1;
  readonly hoje: string;
  readonly podeAlterar: boolean;
  readonly emailDisponivel: boolean;
  readonly ocupado: boolean;
  readonly onConcluir: () => void;
  readonly onReabrir: () => void;
  readonly onEditar: (d: {
    titulo: string;
    prazo: string | null;
  }) => Promise<boolean>;
  readonly onExcluir: () => void;
  readonly onComentar: (texto: string, avisar: boolean) => Promise<boolean>;
}) {
  const base = useId();
  const [editando, setEditando] = useState(false);
  const [titulo, setTitulo] = useState(e.titulo);
  const [prazo, setPrazo] = useState(e.prazo ?? "");
  const [erro, setErro] = useState("");
  const [comentando, setComentando] = useState(false);
  const [texto, setTexto] = useState("");
  const [avisarPorEmail, setAvisarPorEmail] = useState(emailDisponivel);
  const vencido = !e.concluidoEm && e.prazo !== null && e.prazo < hoje;
  return (
    <li className="reunioes__entregavel">
      {editando ? (
        <div className="desenvolvimento__painel">
          <div className="pdi-campo-grupo">
            <label className="pdi-rotulo" htmlFor={`${base}-t`}>
              Título
            </label>
            <input
              id={`${base}-t`}
              className="pdi-campo"
              maxLength={200}
              value={titulo}
              aria-invalid={erro ? true : undefined}
              onChange={(ev) => {
                setTitulo(ev.target.value);
                setErro("");
              }}
            />
            {erro ? (
              <p className="pdi-erro" role="alert">
                {erro}
              </p>
            ) : null}
          </div>
          <div className="pdi-campo-grupo pdi-campo-grupo--curto">
            <label className="pdi-rotulo" htmlFor={`${base}-p`}>
              Prazo <span className="pdi-opcional">(opcional)</span>
            </label>
            <input
              id={`${base}-p`}
              type="date"
              className="pdi-campo"
              value={prazo}
              onChange={(ev) => setPrazo(ev.target.value)}
            />
          </div>
          <FormActions>
            <Button onClick={() => setEditando(false)}>Cancelar</Button>
            <Button
              variant="primary"
              disabled={ocupado}
              onClick={async () => {
                if (!titulo.trim())
                  return setErro("Informe o título do entregável.");
                if (
                  await onEditar({
                    titulo: titulo.trim(),
                    prazo: prazo || null,
                  })
                )
                  setEditando(false);
              }}
            >
              Salvar
            </Button>
          </FormActions>
        </div>
      ) : (
        <>
          <div className="reunioes__cabeca">
            <span className="pdi-entregavel__textos">
              <span className="pdi-entregavel__titulo">{e.titulo}</span>
              <span className="pdi-entregavel__estado">
                {ROTULO_DO_RESPONSAVEL[e.responsavel]}
                {e.prazo ? (
                  <span className={vencido ? "reunioes__vencido" : undefined}>
                    {` · prazo ${dataCurta(e.prazo)}${vencido ? " (vencido)" : ""}`}
                  </span>
                ) : null}
              </span>
            </span>
            {e.concluidoEm ? (
              <StatusBadge variant="success">Feito</StatusBadge>
            ) : (
              <StatusBadge variant={vencido ? "danger" : "warning"}>
                Aberto
              </StatusBadge>
            )}
          </div>
          {e.concluidoEm ? (
            <p className="pdi-ajuda">
              {`Concluído em ${formatarInstante(e.concluidoEm)}${e.concluidoPor?.nome ? ` por ${e.concluidoPor.nome}` : ""}`}
            </p>
          ) : null}
          {e.comentarios.length > 0 ? (
            <ul
              className="reunioes__linha-do-tempo"
              aria-label="Comentários do entregável"
            >
              {e.comentarios.map((c) => (
                <li key={c.id} className="pdi-ajuda">
                  {`${c.autor.nome ?? "—"} · ${formatarInstante(c.criadoEm)}: ${c.texto}`}
                </li>
              ))}
            </ul>
          ) : null}
          {podeAlterar ? (
            <div className="reunioes__entregavel-acoes">
              {e.concluidoEm ? (
                <Button variant="subtle" disabled={ocupado} onClick={onReabrir}>
                  Reabrir
                </Button>
              ) : (
                <Button disabled={ocupado} onClick={onConcluir}>
                  Concluir
                </Button>
              )}
              <Button variant="subtle" onClick={() => setEditando(true)}>
                Editar
              </Button>
              <Button variant="subtle" onClick={() => setComentando((v) => !v)}>
                Comentar
              </Button>
              <Button variant="subtle" disabled={ocupado} onClick={onExcluir}>
                Excluir
              </Button>
            </div>
          ) : null}
          {comentando ? (
            <div className="desenvolvimento__painel">
              <div className="pdi-campo-grupo">
                <label className="pdi-rotulo" htmlFor={`${base}-c`}>
                  Comentário
                </label>
                <textarea
                  id={`${base}-c`}
                  className="pdi-campo"
                  maxLength={2000}
                  value={texto}
                  onChange={(ev) => setTexto(ev.target.value)}
                />
              </div>
              <label className="reunioes__marcavel">
                <input
                  type="checkbox"
                  checked={emailDisponivel && avisarPorEmail}
                  disabled={!emailDisponivel}
                  onChange={() => setAvisarPorEmail((v) => !v)}
                />
                Avisar o colaborador por e-mail
              </label>
              {!emailDisponivel ? (
                <p className="pdi-ajuda">{MOTIVO_SEM_EMAIL}</p>
              ) : null}
              <FormActions>
                <Button onClick={() => setComentando(false)}>Cancelar</Button>
                <Button
                  variant="primary"
                  disabled={ocupado || !texto.trim()}
                  onClick={async () => {
                    if (
                      await onComentar(
                        texto.trim(),
                        emailDisponivel && avisarPorEmail,
                      )
                    ) {
                      setTexto("");
                      setComentando(false);
                    }
                  }}
                >
                  Comentar
                </Button>
              </FormActions>
            </div>
          ) : null}
        </>
      )}
    </li>
  );
}

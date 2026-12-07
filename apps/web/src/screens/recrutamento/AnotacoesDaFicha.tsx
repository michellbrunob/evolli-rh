/**
 * T232 — R-15: a seção "Anotações" da ficha. Escrever (Ctrl + Enter salva),
 * editar a própria anotação ("· editada"), apagar com a confirmação na
 * própria linha, e a linha do tempo da vaga misturando anotações e
 * atividade, com o filtro Tudo / Anotações / Atividade. Ao lado, "Quem
 * participa". Menções com @ ficam para depois (pedem um aviso novo).
 */
import { useState, type KeyboardEvent } from "react";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  IconButton,
} from "../../ui";
import { IconeEditar, IconeMaisAcoes, IconeRemover } from "../../ui/icones";
import { plural } from "../../format/plural";
import type {
  AnotacaoDoTalento,
  ClienteDoRecrutamento,
  EmailDaCandidatura,
  EventoDaCandidatura,
} from "../../api/recrutamentoClient";
import { useAvisar } from "../pesquisas/avisos";
import { LIMITES } from "./regrasDoRecrutamento";
import {
  linhaDoTempo,
  participantes,
  quandoFoi,
  textoDoEmail,
  textoDoEvento,
  type FiltroDaLinhaDoTempo,
} from "./linhaDoTempoDaFicha";

export function AnotacoesDaFicha({
  cliente,
  candidaturaId,
  vagaId,
  primeiroNome,
  origem,
  motivo,
  anotacoes,
  historico,
  emails,
  onMudou,
}: {
  readonly cliente: Pick<
    ClienteDoRecrutamento,
    "anotar" | "editarAnotacao" | "excluirAnotacao"
  >;
  readonly candidaturaId: string;
  readonly vagaId: string;
  readonly primeiroNome: string;
  /** De onde veio a inscrição ("formulário de candidatura"…). */
  readonly origem: string;
  /** O motivo da reprovação, no evento (só o RH vê). */
  readonly motivo: string | null;
  readonly anotacoes: readonly AnotacaoDoTalento[];
  readonly historico: readonly EventoDaCandidatura[];
  readonly emails: readonly EmailDaCandidatura[];
  readonly onMudou: () => void;
}) {
  const avisar = useAvisar();
  const [nota, setNota] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [filtro, setFiltro] = useState<FiltroDaLinhaDoTempo>("tudo");
  const [editando, setEditando] = useState<{
    id: string;
    texto: string;
  } | null>(null);
  const [apagando, setApagando] = useState<string | null>(null);
  const itens = linhaDoTempo(anotacoes, historico, emails, filtro);
  const quem = participantes(anotacoes);

  async function anotar() {
    const texto = nota.trim();
    if (!texto || salvando) return;
    setSalvando(true);
    try {
      await cliente.anotar(candidaturaId, texto);
      setNota("");
      avisar("Anotação salva");
      onMudou();
    } catch {
      avisar("Não foi possível salvar a anotação. Tente de novo.", {
        tom: "erro",
      });
    } finally {
      setSalvando(false);
    }
  }

  async function salvarEdicao() {
    if (!editando || !editando.texto.trim()) return;
    try {
      await cliente.editarAnotacao(editando.id, editando.texto.trim());
      setEditando(null);
      avisar("Anotação corrigida");
      onMudou();
    } catch {
      avisar("Não foi possível corrigir a anotação. Tente de novo.", {
        tom: "erro",
      });
    }
  }

  async function apagar(id: string) {
    try {
      await cliente.excluirAnotacao(id);
      setApagando(null);
      avisar("Anotação apagada");
      onMudou();
    } catch {
      avisar("Não foi possível apagar a anotação.", { tom: "erro" });
    }
  }

  const ctrlEnter =
    (salvar: () => void, cancelar?: () => void) =>
    (e: KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        salvar();
      } else if (e.key === "Escape" && cancelar) {
        e.preventDefault();
        cancelar();
      }
    };

  const FILTROS: readonly { valor: FiltroDaLinhaDoTempo; rotulo: string }[] = [
    { valor: "tudo", rotulo: "Tudo" },
    { valor: "anotacoes", rotulo: `Anotações ${anotacoes.length}` },
    { valor: "atividade", rotulo: "Atividade" },
  ];

  return (
    <div className="recrut-ficha__duas-colunas">
      <div className="recrut">
        <section className="recrut__secao" aria-labelledby="ficha-anotacoes">
          <h2 id="ficha-anotacoes">Anotações</h2>
          <label className="recrut__so-leitor" htmlFor="ficha-nota">
            Nova anotação
          </label>
          <textarea
            id="ficha-nota"
            className="recrut__campo-texto"
            rows={3}
            maxLength={LIMITES.anotacao}
            placeholder={`Escreva o que o RH precisa saber sobre ${primeiroNome}…`}
            value={nota}
            onChange={(e) => setNota(e.target.value)}
            onKeyDown={ctrlEnter(() => void anotar())}
          />
          <div className="recrut-ficha__rodape-formulario">
            <span className="recrut__contador">
              O candidato nunca vê anotações · Ctrl + Enter salva
            </span>
            <Button
              variant="primary"
              disabled={salvando || !nota.trim()}
              onClick={() => void anotar()}
            >
              Salvar anotação
            </Button>
          </div>
        </section>

        <section className="recrut__secao" aria-labelledby="ficha-historico">
          <div className="recrut__cabecalho">
            <h2 id="ficha-historico">Histórico na vaga</h2>
            <div
              className="recrut__escolhas"
              role="group"
              aria-label="Mostrar na linha do tempo"
            >
              {FILTROS.map((x) => (
                <button
                  key={x.valor}
                  type="button"
                  className="recrut__chip"
                  aria-pressed={filtro === x.valor}
                  onClick={() => setFiltro(x.valor)}
                >
                  {x.rotulo}
                </button>
              ))}
            </div>
          </div>
          {itens.length === 0 ? (
            <p className="recrut__mudo" style={{ margin: 0 }}>
              {filtro === "anotacoes"
                ? "Nenhuma anotação ainda. Escreva a primeira acima."
                : "Nada na linha do tempo."}
            </p>
          ) : (
            <ul className="recrut-ficha__linha">
              {itens.map((it) =>
                it.tipo === "anotacao" ? (
                  <li
                    key={`a-${it.anotacao.id}`}
                    className="recrut-ficha__item recrut-ficha__item--nota"
                  >
                    <div className="recrut__card-meta">
                      <strong>{it.anotacao.autorNome ?? "RH"}</strong>
                      <span>{quandoFoi(it.anotacao.criadoEm)}</span>
                      {it.anotacao.editadoEm ? <span>· editada</span> : null}
                      {it.anotacao.vagaTitulo &&
                      it.anotacao.vagaId !== vagaId ? (
                        <span>· na vaga {it.anotacao.vagaTitulo}</span>
                      ) : null}
                      {it.anotacao.minha && editando?.id !== it.anotacao.id ? (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <IconButton
                              label="Ações da anotação"
                              icon={<IconeMaisAcoes tamanho={16} />}
                              variant="subtle"
                              className="recrut-ficha__acao-da-nota"
                            />
                          </DropdownMenuTrigger>
                          <DropdownMenuContent>
                            <DropdownMenuItem
                              icone={<IconeEditar tamanho={16} />}
                              onSelect={() =>
                                setEditando({
                                  id: it.anotacao.id,
                                  texto: it.anotacao.texto,
                                })
                              }
                            >
                              Editar
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              icone={<IconeRemover tamanho={16} />}
                              onSelect={() => setApagando(it.anotacao.id)}
                            >
                              Apagar
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      ) : null}
                    </div>
                    {editando?.id === it.anotacao.id ? (
                      <div className="recrut">
                        <label
                          className="recrut__so-leitor"
                          htmlFor="ficha-nota-edicao"
                        >
                          Corrigir anotação
                        </label>
                        <textarea
                          id="ficha-nota-edicao"
                          className="recrut__campo-texto"
                          rows={3}
                          maxLength={LIMITES.anotacao}
                          value={editando.texto}
                          onChange={(e) =>
                            setEditando({ ...editando, texto: e.target.value })
                          }
                          onKeyDown={ctrlEnter(
                            () => void salvarEdicao(),
                            () => setEditando(null),
                          )}
                        />
                        <div className="recrut__acoes">
                          <Button
                            variant="secondary"
                            onClick={() => setEditando(null)}
                          >
                            Cancelar
                          </Button>
                          <Button
                            variant="primary"
                            disabled={
                              !editando.texto.trim() ||
                              editando.texto.trim() === it.anotacao.texto
                            }
                            onClick={() => void salvarEdicao()}
                          >
                            Salvar
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <p className="recrut-ficha__texto-da-nota">
                        {it.anotacao.texto}
                      </p>
                    )}
                    {apagando === it.anotacao.id ? (
                      <div
                        className="recrut-ficha__confirmar"
                        role="group"
                        aria-label="Confirmar"
                      >
                        <span>Apagar esta anotação?</span>
                        <Button
                          variant="secondary"
                          onClick={() => setApagando(null)}
                        >
                          Cancelar
                        </Button>
                        <Button
                          variant="danger"
                          onClick={() => void apagar(it.anotacao.id)}
                        >
                          Apagar
                        </Button>
                      </div>
                    ) : null}
                  </li>
                ) : (
                  <li
                    key={
                      it.tipo === "evento"
                        ? `e-${it.evento.id}`
                        : `m-${it.email.tipo}-${it.em}`
                    }
                    className="recrut-ficha__item"
                  >
                    <span>
                      {it.tipo === "evento"
                        ? textoDoEvento(
                            it.evento,
                            origem,
                            it.evento.tipo === "reprovacao" ? motivo : null,
                          )
                        : textoDoEmail(it.email)}
                    </span>
                    <span className="recrut__mudo">
                      {quandoFoi(it.em)}
                      {it.tipo === "evento" && it.evento.autorNome
                        ? ` · ${it.evento.autorNome}`
                        : ""}
                    </span>
                  </li>
                ),
              )}
            </ul>
          )}
        </section>
      </div>

      <aside className="recrut">
        <section
          className="recrut__secao"
          aria-labelledby="ficha-participantes"
        >
          <h2 id="ficha-participantes">Quem participa</h2>
          {quem.length === 0 ? (
            <p className="recrut__mudo" style={{ margin: 0 }}>
              Ninguém anotou ainda.
            </p>
          ) : (
            <ul className="recrut-ficha__participantes">
              {quem.map((p) => (
                <li key={p.nome}>
                  <span>{p.nome}</span>
                  <span className="recrut__mudo">
                    {plural(p.anotacoes, "anotação", "anotações")}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </aside>
    </div>
  );
}

/**
 * T229 — R-14 e R-16: reprovar (motivo padrão ou próprio, comentário
 * interno e aviso opcional por e-mail, com prévia; quem se candidatou nunca
 * vê o motivo nem o comentário) e aprovar (contratar pela Nova admissão ou
 * só mover, e o que fazer com os demais candidatos da vaga).
 *
 * T232 — paridade com a referência: no reprovar, o resumo de quem sai (e de
 * que etapa vai para Reprovados), o motivo numa lista que abre com busca e
 * "Usados recentemente", o erro ao confirmar sem motivo (em vez do botão
 * travado), o contador do comentário e o "Para" do e-mail com "Ver e-mail";
 * no aprovar, as opções em cartões com o selo "Recomendado", o "Encerrar a
 * vaga também" só quando não sobra ninguém em andamento, os rótulos que
 * dizem se os outros serão reprovados e o "Ver e-mail" do aviso.
 */
import { Fragment, useEffect, useId, useMemo, useRef, useState } from "react";
import { FormActions } from "../../components";
import { Button, Dialog } from "../../ui";
import {
  IconeBuscar,
  IconeCadeado,
  IconeDescer,
  IconeEmail,
  IconeInformacao,
  IconeMaleta,
  IconeSubir,
  IconeSucesso,
  IconeVer,
  IconeVisto,
} from "../../ui/icones";
import type {
  ClienteDoRecrutamento,
  Etapa,
  MotivoEscolhido,
  MotivosDeReprovacao,
} from "../../api/recrutamentoClient";
import {
  dataCurta,
  iniciais,
  LIMITES,
  NOME_DA_ETAPA,
  semAcento,
} from "./regrasDoRecrutamento";
import {
  podeEncerrarAoAprovar,
  resumoDosNomes,
  rotuloDoAprovar,
  rotuloDoReprovar,
  type DemaisCandidatos,
} from "./regrasDoFunil";
import "./RecrutamentoDetalhe.css";
import { Esqueleto } from "../../ui/movimento";

export type { DemaisCandidatos } from "./regrasDoFunil";

export interface AlvoDoFunil {
  readonly id: string;
  readonly nome: string;
  /** T232 — para o resumo e o "Para" do e-mail (opcionais). */
  readonly email?: string;
  readonly etapa?: Etapa;
  readonly criadoEm?: string;
}

interface OpcaoDeMotivo {
  readonly chave: string;
  readonly nome: string;
  readonly grupo: string;
  readonly escolha: MotivoEscolhido;
}

const chaveDe = (m: MotivoEscolhido) =>
  "codigo" in m
    ? `p:${m.codigo}`
    : "proprioId" in m
      ? `r:${m.proprioId}`
      : `n:${m.novo}`;

/** O retrato com as iniciais (decorativo). */
function Iniciais({ nome }: { readonly nome: string }) {
  const [primeiro = "", ...resto] = nome.trim().split(/\s+/);
  return (
    <span className="recrut__avatar" aria-hidden="true">
      {iniciais({ nome: primeiro, sobrenome: resto.at(-1) ?? null })}
    </span>
  );
}

/** Uma linha da lista de motivos: opção existente ou "Usar “…”". */
type LinhaDoMotivo =
  | {
      readonly tipo: "opcao";
      readonly opcao: OpcaoDeMotivo;
      readonly secao: string;
      readonly vezes?: number | undefined;
    }
  | { readonly tipo: "novo"; readonly texto: string };

/** "falta de requisitos" → "Falta de requisitos" (motivo criado pelo RH). */
const comMaiuscula = (t: string) =>
  t.charAt(0).toLocaleUpperCase("pt-BR") + t.slice(1);

/**
 * R-14 — a escolha do motivo: um campo que, ao abrir, vira a busca e mostra a
 * lista por cima (usados recentemente, criados pelo RH e os padrões em
 * grupos). Setas navegam, Enter escolhe, Esc fecha. Escrever um nome novo
 * (2 letras ou mais) oferece "Usar “…” como motivo".
 */
function EscolhaDoMotivo({
  motivos,
  valor,
  erro,
  onEscolher,
  gatilhoRef,
}: {
  readonly motivos: MotivosDeReprovacao | null;
  readonly valor: { escolha: MotivoEscolhido; nome: string } | null;
  readonly erro: boolean;
  readonly onEscolher: (escolha: MotivoEscolhido, nome: string) => void;
  readonly gatilhoRef: { current: HTMLButtonElement | null };
}) {
  const [aberta, setAberta] = useState(false);
  const [busca, setBusca] = useState("");
  const [ativa, setAtiva] = useState(0);
  const buscaRef = useRef<HTMLInputElement | null>(null);
  const caixaRef = useRef<HTMLDivElement | null>(null);
  const listaRef = useRef<HTMLDivElement | null>(null);
  const idDaLista = useId();

  useEffect(() => {
    if (aberta) buscaRef.current?.focus();
  }, [aberta]);

  // Clicar fora fecha a lista sem escolher.
  useEffect(() => {
    if (!aberta) return;
    const fora = (e: PointerEvent) => {
      if (caixaRef.current?.contains(e.target as Node)) return;
      setAberta(false);
      setBusca("");
    };
    document.addEventListener("pointerdown", fora);
    return () => document.removeEventListener("pointerdown", fora);
  }, [aberta]);

  const opcoes = useMemo<OpcaoDeMotivo[]>(() => {
    if (!motivos) return [];
    const proprios = motivos.proprios.map((m) => ({
      chave: chaveDe({ proprioId: m.id }),
      nome: m.nome,
      grupo: "Criados pelo RH",
      escolha: { proprioId: m.id } as MotivoEscolhido,
    }));
    const padrao = motivos.padrao.flatMap((g) =>
      g.motivos.map((m) => ({
        chave: chaveDe({ codigo: m.codigo }),
        nome: m.nome,
        grupo: g.grupo,
        escolha: { codigo: m.codigo } as MotivoEscolhido,
      })),
    );
    return [...proprios, ...padrao];
  }, [motivos]);

  const termo = semAcento(busca.trim());
  const novo = busca.trim();
  const linhas = useMemo<LinhaDoMotivo[]>(() => {
    const r: LinhaDoMotivo[] = [];
    for (const m of motivos?.recentes ?? []) {
      if (termo && !semAcento(m.nome).includes(termo)) continue;
      const escolha: MotivoEscolhido =
        "codigo" in m ? { codigo: m.codigo } : { proprioId: m.proprioId };
      r.push({
        tipo: "opcao",
        secao: "Usados recentemente",
        vezes: m.vezes,
        opcao: {
          chave: `recente-${chaveDe(escolha)}`,
          nome: m.nome,
          grupo: "codigo" in m ? "" : "Criados pelo RH",
          escolha,
        },
      });
    }
    for (const o of opcoes) {
      if (
        termo &&
        !semAcento(o.nome).includes(termo) &&
        !semAcento(o.grupo).includes(termo)
      )
        continue;
      r.push({ tipo: "opcao", opcao: o, secao: o.grupo });
    }
    const existe = opcoes.some((o) => semAcento(o.nome) === termo);
    if (novo.length >= 2 && !existe) r.push({ tipo: "novo", texto: novo });
    return r;
  }, [motivos, opcoes, termo, novo]);

  useEffect(() => setAtiva(0), [termo]);
  useEffect(() => {
    if (!aberta) return;
    listaRef.current
      ?.querySelector(`[data-indice="${ativa}"]`)
      ?.scrollIntoView?.({ block: "nearest" });
  }, [ativa, aberta]);

  function abrir(inicio = "") {
    setBusca(inicio);
    setAtiva(0);
    setAberta(true);
  }

  function fechar(devolverFoco = true) {
    setAberta(false);
    setBusca("");
    if (devolverFoco) requestAnimationFrame(() => gatilhoRef.current?.focus());
  }

  function escolher(l: LinhaDoMotivo) {
    if (l.tipo === "novo") {
      const texto = comMaiuscula(l.texto);
      onEscolher({ novo: texto }, texto);
    } else {
      onEscolher(l.opcao.escolha, l.opcao.nome);
    }
    fechar();
  }

  const proprio =
    valor !== null && ("novo" in valor.escolha || "proprioId" in valor.escolha);
  const seloDoValor = valor
    ? proprio
      ? "Motivo próprio"
      : (opcoes.find((o) => o.chave === chaveDe(valor.escolha))?.grupo ?? "")
    : "";
  const escolhida = valor ? chaveDe(valor.escolha) : null;

  return (
    <div className="recrut__motivo" ref={caixaRef}>
      {aberta ? (
        <label className="recrut__motivo-busca">
          <IconeBuscar tamanho={16} />
          <input
            ref={buscaRef}
            value={busca}
            maxLength={LIMITES.motivoNome}
            placeholder="Buscar ou escrever o motivo"
            role="combobox"
            aria-expanded="true"
            aria-controls={idDaLista}
            aria-activedescendant={
              linhas.length ? `${idDaLista}-${ativa}` : undefined
            }
            aria-labelledby="rotulo-motivo"
            onChange={(e) => setBusca(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setAtiva((i) => Math.min(linhas.length - 1, i + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setAtiva((i) => Math.max(0, i - 1));
              } else if (e.key === "Enter") {
                e.preventDefault();
                e.stopPropagation();
                const l = linhas[ativa];
                if (l) escolher(l);
              } else if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                fechar();
              } else if (e.key === "Tab") {
                fechar(false);
              }
            }}
          />
          <IconeSubir tamanho={14} />
        </label>
      ) : (
        <button
          ref={gatilhoRef}
          type="button"
          className="recrut__motivo-gatilho"
          aria-haspopup="listbox"
          aria-expanded="false"
          aria-labelledby="rotulo-motivo motivo-escolhido"
          aria-invalid={erro || undefined}
          onClick={() => abrir()}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              abrir();
            } else if (
              e.key.length === 1 &&
              !e.ctrlKey &&
              !e.metaKey &&
              !e.altKey
            ) {
              e.preventDefault();
              abrir(e.key);
            }
          }}
        >
          {valor ? (
            <>
              {seloDoValor ? (
                <span
                  className="recrut__motivo-selo"
                  data-proprio={proprio || undefined}
                >
                  {seloDoValor}
                </span>
              ) : null}
              <span id="motivo-escolhido" className="recrut__motivo-nome">
                {valor.nome}
              </span>
            </>
          ) : (
            <span
              id="motivo-escolhido"
              className="recrut__motivo-nome recrut__mudo"
            >
              Escolha ou escreva o motivo
            </span>
          )}
          <IconeDescer tamanho={14} />
        </button>
      )}
      {aberta ? (
        <div className="recrut__motivo-painel">
          <div
            ref={listaRef}
            id={idDaLista}
            className="recrut__motivo-lista"
            role="listbox"
            aria-label="Motivos"
          >
            {motivos === null ? (
              <Esqueleto
                anunciar={false}
                rotulo="Carregando motivos…"
                linhas={3}
                compacto
              />
            ) : linhas.length === 0 ? (
              <p className="recrut__motivo-vazio">
                Escreva pelo menos 2 letras para criar um motivo.
              </p>
            ) : null}
            {linhas.map((l, i) => {
              const anterior = i > 0 ? linhas[i - 1] : null;
              const secao = l.tipo === "opcao" ? l.secao : null;
              const abreSecao =
                secao !== null &&
                (anterior?.tipo !== "opcao" || anterior.secao !== secao);
              const marcada =
                l.tipo === "opcao" && chaveDe(l.opcao.escolha) === escolhida;
              return (
                <Fragment
                  key={
                    l.tipo === "novo" ? "novo" : `${l.secao}-${l.opcao.chave}`
                  }
                >
                  {abreSecao ? (
                    <p className="recrut__motivo-secao" aria-hidden="true">
                      {secao}
                    </p>
                  ) : null}
                  {l.tipo === "novo" && i > 0 ? (
                    <div className="recrut__motivo-divisor" />
                  ) : null}
                  <div
                    id={`${idDaLista}-${i}`}
                    data-indice={i}
                    role="option"
                    aria-selected={marcada}
                    className="recrut__motivo-opcao"
                    data-ativa={i === ativa || undefined}
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseMove={() => i !== ativa && setAtiva(i)}
                    onClick={() => escolher(l)}
                  >
                    {l.tipo === "novo" ? (
                      <span className="recrut__motivo-novo">
                        <strong>Usar “{l.texto}” como motivo</strong>
                        <span className="recrut__mudo">
                          Escreva o motivo do seu jeito. Fica salvo para as
                          próximas reprovações.
                        </span>
                      </span>
                    ) : (
                      <>
                        <span className="recrut__motivo-nome">
                          {l.opcao.nome}
                        </span>
                        {l.vezes ? (
                          <span className="recrut__mudo">
                            {l.vezes} {l.vezes === 1 ? "vez" : "vezes"}
                          </span>
                        ) : l.opcao.grupo === "Criados pelo RH" ? (
                          <span className="recrut__mudo">criado pelo RH</span>
                        ) : null}
                        {marcada ? <IconeVisto tamanho={12} /> : null}
                      </>
                    )}
                  </div>
                </Fragment>
              );
            })}
            {!novo && motivos ? (
              <p className="recrut__motivo-dica">
                Não achou? Escreva o motivo do seu jeito para criar um. Ele fica
                salvo para as próximas reprovações.
              </p>
            ) : null}
          </div>
          <div className="recrut__motivo-teclas" aria-hidden="true">
            <kbd>↑↓</kbd> navegar <kbd>Enter</kbd> escolher <kbd>Esc</kbd>{" "}
            fechar
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** "2000" → "2.000", sem depender do idioma do navegador. */
const milhar = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");

export function JanelaDeReprovar({
  cliente,
  vagaId,
  vagaTitulo,
  alvos,
  onFechar,
  onFeito,
}: {
  readonly cliente: ClienteDoRecrutamento;
  readonly vagaId: string;
  /** T232 — no resumo de uma pessoa ("Vaga · inscrição em dd/mm"). */
  readonly vagaTitulo?: string;
  readonly alvos: readonly AlvoDoFunil[] | null;
  readonly onFechar: () => void;
  readonly onFeito: (r: { reprovadas: number; avisos: number }) => void;
}) {
  const [motivos, setMotivos] = useState<MotivosDeReprovacao | null>(null);
  const [escolha, setEscolha] = useState<{
    escolha: MotivoEscolhido;
    nome: string;
  } | null>(null);
  const [semMotivo, setSemMotivo] = useState(false);
  const [comentario, setComentario] = useState("");
  const [avisar, setAvisar] = useState(true);
  const [previa, setPrevia] = useState<{
    assunto: string;
    texto: string;
  } | null>(null);
  const [verPrevia, setVerPrevia] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const gatilhoRef = useRef<HTMLButtonElement | null>(null);
  const aberto = alvos !== null && alvos.length > 0;
  // Janela estável: ao fechar, o conteúdo fica como estava até sumir.
  const [exibidos, setExibidos] = useState(alvos);

  useEffect(() => {
    if (!aberto) return;
    setExibidos(alvos);
    setEscolha(null);
    setSemMotivo(false);
    setComentario("");
    // Sem e-mail em nenhuma candidatura, o aviso já começa desligado.
    setAvisar(!alvos!.every((a) => a.email !== undefined && !a.email.trim()));
    setPrevia(null);
    setVerPrevia(false);
    setErro("");
    cliente
      .motivos()
      .then(setMotivos)
      .catch(() =>
        setErro("Não foi possível carregar os motivos. Feche e tente de novo."),
      );
  }, [aberto, alvos, cliente]);

  const lista = (aberto ? alvos : exibidos) ?? [];
  const n = lista.length;
  const um = n === 1 ? lista[0]! : null;
  // Quantos têm e-mail; sem a informação (undefined), conta como tendo.
  const comEmail = lista.filter(
    (a) => a.email === undefined || a.email.trim() !== "",
  ).length;
  const avisando = avisar && comEmail > 0;
  const rotulo = ocupado ? "Reprovando…" : rotuloDoReprovar(n, avisando);

  function abrirPrevia() {
    if (previa) {
      setVerPrevia(true);
      return;
    }
    cliente
      .previaDoEmail("reprovacao", vagaId)
      .then((p) => {
        setPrevia(p);
        setVerPrevia(true);
      })
      .catch(() => setErro("Não foi possível mostrar a prévia."));
  }

  async function confirmar() {
    if (!alvos || ocupado) return;
    if (!escolha) {
      setSemMotivo(true);
      gatilhoRef.current?.focus();
      return;
    }
    setOcupado(true);
    setErro("");
    try {
      const r = await cliente.reprovar(
        alvos.map((a) => a.id),
        escolha.escolha,
        comentario.trim(),
        avisando,
      );
      onFeito(r);
    } catch {
      setErro("Não foi possível reprovar. Nada foi salvo; tente de novo.");
    } finally {
      setOcupado(false);
    }
  }

  const proprio =
    escolha !== null &&
    ("novo" in escolha.escolha || "proprioId" in escolha.escolha);

  return (
    <Dialog
      aberto={aberto}
      titulo={n > 1 ? `Reprovar ${n} candidatos` : "Reprovar candidatura"}
      bloqueado={ocupado}
      alterado={escolha !== null || comentario.trim() !== ""}
      onFechar={onFechar}
      rodape={
        <div className="recrut__rodape-janela">
          <span className="recrut__contador">Esc para cancelar</span>
          <FormActions>
            <Button variant="secondary" onClick={onFechar} disabled={ocupado}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              onClick={() => void confirmar()}
              disabled={ocupado}
              aria-busy={ocupado || undefined}
            >
              {rotulo}
            </Button>
          </FormActions>
        </div>
      }
    >
      <div
        className="recrut__janela-funil"
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            void confirmar();
          }
        }}
      >
        <span className="recrut__so-leitor">
          Escolha o motivo. Quem se candidatou não vê o motivo nem o comentário.
        </span>
        <div className="recrut__resumo-alvo">
          {um ? (
            <Iniciais nome={um.nome} />
          ) : (
            <span className="recrut__avatares">
              {lista.slice(0, 3).map((a) => (
                <Iniciais key={a.id} nome={a.nome} />
              ))}
            </span>
          )}
          <span className="recrut__resumo-alvo-texto">
            <strong>{um ? um.nome : `${n} candidatos`}</strong>
            <span className="recrut__mudo">
              {um
                ? [
                    vagaTitulo,
                    um.criadoEm
                      ? `inscrição em ${dataCurta(um.criadoEm).slice(0, 5)}`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")
                : resumoDosNomes(lista.map((a) => a.nome))}
            </span>
          </span>
          <span className="recrut__resumo-alvo-etapas">
            {um?.etapa ? (
              <>
                <span className="recrut__ponto" data-etapa={um.etapa} />
                <span>{NOME_DA_ETAPA[um.etapa]}</span>
                <span className="recrut__resumo-alvo-seta" aria-hidden="true">
                  →
                </span>
              </>
            ) : null}
            <span className="recrut__ponto" data-etapa="reprovados" />
            <span className="recrut__perigo">Reprovados</span>
          </span>
        </div>

        <div className="recrut__campo">
          <span id="rotulo-motivo">
            Motivo <span aria-hidden="true">*</span>
          </span>
          <EscolhaDoMotivo
            motivos={motivos}
            valor={escolha}
            erro={semMotivo}
            gatilhoRef={gatilhoRef}
            onEscolher={(e, nome) => {
              setEscolha({ escolha: e, nome });
              setSemMotivo(false);
            }}
          />
          <span
            className={semMotivo ? "recrut__erro" : "recrut__contador"}
            role={semMotivo ? "alert" : undefined}
          >
            {semMotivo
              ? "Escolha um motivo para reprovar. Ele entra nos indicadores da vaga."
              : proprio
                ? "Motivo criado pelo RH. Fica salvo na lista e entra nos indicadores como os outros."
                : `Entra nos indicadores da vaga. ${n > 1 ? "Os candidatos não veem" : "Quem se candidatou não vê"} o motivo.`}
          </span>
        </div>

        <label className="recrut__campo">
          <span>
            Comentário interno <span className="recrut__mudo">opcional</span>
          </span>
          <textarea
            className="recrut__campo-texto"
            rows={2}
            maxLength={LIMITES.comentario}
            value={comentario}
            placeholder={
              n > 1
                ? "Vale para todos os selecionados."
                : "O que pesou na decisão? Ajuda quem olhar o histórico depois."
            }
            onChange={(e) => setComentario(e.target.value)}
          />
          <span className="recrut__contador recrut__contador--direita">
            {milhar(comentario.length)} / {milhar(LIMITES.comentario)}
          </span>
          <span className="recrut__contador recrut__com-icone">
            <IconeCadeado tamanho={13} />
            Só o RH vê. Fica no histórico{" "}
            {n > 1 ? "de cada candidatura" : "da candidatura"}.
          </span>
        </label>

        <div className="recrut__aviso-email">
          <div className="recrut__aviso-email-topo">
            <span className="recrut__aviso-email-icone" aria-hidden="true">
              <IconeEmail tamanho={16} />
            </span>
            <span className="recrut__resumo-alvo-texto">
              <strong>Avisar por e-mail</strong>
              <span className="recrut__mudo">
                Mensagem cordial agradecendo a participação, sem citar o motivo.
              </span>
            </span>
            <button
              type="button"
              role="switch"
              className="recrut__interruptor"
              aria-checked={avisando}
              aria-label="Avisar por e-mail"
              disabled={ocupado || comEmail === 0}
              onClick={() => setAvisar((v) => !v)}
            >
              <span className="recrut__interruptor-trilho" />
            </button>
          </div>
          <div className="recrut__aviso-email-para">
            {comEmail === 0 ? (
              <span>
                {n > 1
                  ? "Ninguém tem e-mail na candidatura."
                  : "A candidatura não tem e-mail."}{" "}
                Ninguém é avisado.
              </span>
            ) : (
              <>
                <span>Para</span>
                <span
                  className={
                    avisando
                      ? "recrut__aviso-email-destino"
                      : "recrut__aviso-email-destino recrut__riscado"
                  }
                >
                  {um?.email ??
                    (comEmail === 1 ? "1 pessoa" : `${comEmail} pessoas`)}
                  {n > 1 && comEmail < n ? (
                    <span className="recrut__mudo">
                      {" "}
                      · {n - comEmail} sem e-mail
                    </span>
                  ) : null}
                </span>
                <button
                  type="button"
                  className="recrut__link-acao"
                  onClick={abrirPrevia}
                >
                  <IconeVer tamanho={13} />
                  Ver e-mail
                </button>
              </>
            )}
          </div>
        </div>
        {erro ? (
          <p className="recrut__erro" role="alert">
            {erro}
          </p>
        ) : null}
      </div>
      <Dialog
        aberto={verPrevia && aberto}
        titulo="Prévia do e-mail"
        descricao={
          n > 1
            ? "Cada pessoa recebe com o próprio nome. O motivo e o comentário ficam de fora."
            : `É o que ${um?.nome ?? "a pessoa"} recebe. O motivo e o comentário ficam de fora.`
        }
        onFechar={() => setVerPrevia(false)}
        rodape={
          <div className="recrut__rodape-janela">
            <Button variant="secondary" onClick={() => setVerPrevia(false)}>
              Voltar
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setVerPrevia(false);
                void confirmar();
              }}
              disabled={ocupado}
            >
              {rotulo}
            </Button>
          </div>
        }
      >
        {previa ? (
          <div className="recrut__janela-funil">
            <dl className="recrut__previa-cabecalho">
              <div>
                <dt>Para</dt>
                <dd>
                  {um?.email
                    ? `${um.nome} <${um.email}>`
                    : n > 1
                      ? `${comEmail} pessoas, cada uma com o próprio nome`
                      : (um?.nome ?? "")}
                </dd>
              </div>
              <div>
                <dt>Assunto</dt>
                <dd>{previa.assunto}</dd>
              </div>
            </dl>
            <div
              className="recrut__previa-corpo"
              aria-label="Prévia do e-mail de reprovação"
            >
              {um
                ? previa.texto.replace(
                    "(primeiro nome)",
                    um.nome.trim().split(/\s+/)[0] ?? "",
                  )
                : previa.texto}
            </div>
            <p className="recrut__contador recrut__com-icone">
              <IconeInformacao tamanho={14} />
              Nome, vaga e empresa são preenchidos sozinhos. O texto é o mesmo
              em todas as reprovações.
            </p>
          </div>
        ) : null}
      </Dialog>
    </Dialog>
  );
}

/** Uma opção em cartão (o que fazer com quem foi aprovado). */
function OpcaoEmCartao({
  nome,
  marcada,
  desabilitada,
  titulo,
  selo,
  descricao,
  icone,
  onEscolher,
}: {
  readonly nome: string;
  readonly marcada: boolean;
  readonly desabilitada?: boolean;
  readonly titulo: string;
  readonly selo?: string;
  readonly descricao: string;
  readonly icone: React.ReactNode;
  readonly onEscolher: () => void;
}) {
  return (
    <label
      className="recrut__cartao-opcao"
      data-marcada={marcada || undefined}
      data-desabilitada={desabilitada || undefined}
    >
      <input
        type="radio"
        name={nome}
        checked={marcada}
        disabled={desabilitada}
        onChange={onEscolher}
      />
      <span className="recrut__cartao-opcao-icone" aria-hidden="true">
        {icone}
      </span>
      <span className="recrut__cartao-opcao-texto">
        <span>
          <strong>{titulo}</strong>
          {selo ? <span className="recrut__selo">{selo}</span> : null}
        </span>
        <span className="recrut__mudo">{descricao}</span>
      </span>
    </label>
  );
}

export function JanelaDeAprovar({
  cliente,
  vagaId,
  alvo,
  emAndamento,
  vagaPublicada,
  jaContratado,
  onFechar,
  onFeito,
}: {
  readonly cliente: ClienteDoRecrutamento;
  /** T232 — para a prévia do e-mail aos outros candidatos ("Ver e-mail"). */
  readonly vagaId?: string;
  readonly alvo: AlvoDoFunil | null;
  /** Os outros candidatos da vaga ainda em Inscritos, Triagem ou Entrevista. */
  readonly emAndamento: number;
  readonly vagaPublicada: boolean;
  readonly jaContratado: boolean;
  readonly onFechar: () => void;
  readonly onFeito: (r: {
    contratar: boolean;
    reprovadas: number;
    avisos: number;
    vagaEncerrada: boolean;
  }) => void;
}) {
  const [contratar, setContratar] = useState(true);
  const [demais, setDemais] = useState<DemaisCandidatos>("deixar");
  const [encerrar, setEncerrar] = useState(false);
  const [previa, setPrevia] = useState<{
    assunto: string;
    texto: string;
  } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  // Janela estável: ao fechar, o conteúdo fica como estava até sumir.
  const [exibido, setExibido] = useState(alvo);
  useEffect(() => {
    if (alvo) setExibido(alvo);
    setContratar(!jaContratado);
    setDemais("deixar");
    setEncerrar(false);
    setPrevia(null);
    setErro("");
  }, [alvo, jaContratado]);

  const podeEncerrar = podeEncerrarAoAprovar(
    vagaPublicada,
    emAndamento,
    demais,
  );
  const vaiContratar = contratar && !jaContratado;
  const nome = (alvo ?? exibido)?.nome ?? "Candidato";
  const primeiroNome = nome.trim().split(/\s+/)[0] ?? nome;

  async function confirmar() {
    if (!alvo) return;
    setOcupado(true);
    setErro("");
    try {
      const r = await cliente.aprovar(
        alvo.id,
        emAndamento > 0 ? demais : "deixar",
        encerrar && podeEncerrar,
      );
      onFeito({ contratar: vaiContratar, ...r });
    } catch {
      setErro("Não foi possível aprovar. Nada foi alterado; tente de novo.");
    } finally {
      setOcupado(false);
    }
  }

  const demaisOpcoes: {
    valor: DemaisCandidatos;
    titulo: string;
    descricao: string;
  }[] = [
    {
      valor: "deixar",
      titulo: "Deixar como estão",
      descricao: "A vaga continua aberta e eles seguem no quadro.",
    },
    {
      valor: "reprovar_avisando",
      titulo: "Mover para Reprovados e avisar por e-mail",
      descricao:
        "Motivo “Outro candidato selecionado”. Quem já foi reprovado não recebe de novo.",
    },
    {
      valor: "reprovar_sem_aviso",
      titulo: "Mover para Reprovados sem avisar",
      descricao: "Ninguém recebe e-mail.",
    },
  ];

  return (
    <Dialog
      aberto={alvo !== null}
      titulo={`${nome} vai para Aprovados`}
      descricao="O que você quer fazer agora?"
      icone={<IconeSucesso tamanho={20} />}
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
            disabled={ocupado}
            aria-busy={ocupado || undefined}
          >
            {ocupado
              ? "Salvando…"
              : rotuloDoAprovar(vaiContratar, emAndamento, demais)}
          </Button>
        </FormActions>
      }
    >
      <div className="recrut__janela-funil">
        <div
          role="radiogroup"
          aria-label="O que fazer com quem foi aprovado"
          className="recrut__janela-funil"
        >
          <OpcaoEmCartao
            nome="aprovar-acao"
            marcada={vaiContratar}
            desabilitada={jaContratado}
            onEscolher={() => setContratar(true)}
            icone={<IconeMaleta tamanho={18} />}
            titulo="Contratar pela Nova admissão"
            selo={jaContratado ? "Já é colaborador" : "Recomendado"}
            descricao={
              jaContratado
                ? `${primeiroNome} já tem cadastro de colaborador feito a partir desta candidatura.`
                : "Abre a Nova admissão com nome, e-mail, telefone e CPF já preenchidos. Ao concluir, a pessoa vira colaboradora e a candidatura fica ligada a ela."
            }
          />
          <OpcaoEmCartao
            nome="aprovar-acao"
            marcada={!vaiContratar}
            onEscolher={() => setContratar(false)}
            icone={<IconeSucesso tamanho={18} />}
            titulo="Só mover para Aprovados"
            descricao="Para quando a admissão vai ser feita mais tarde."
          />
        </div>
        {emAndamento > 0 || podeEncerrar ? (
          <div className="recrut__bloco-demais">
            {emAndamento > 0 ? (
              <>
                <div className="recrut__bloco-demais-topo">
                  <strong id="aprovar-demais">
                    E os outros candidatos da vaga?
                  </strong>
                  <span className="recrut__mudo">
                    {emAndamento} em andamento
                  </span>
                </div>
                <div role="radiogroup" aria-labelledby="aprovar-demais">
                  {demaisOpcoes.map((o) => (
                    <div key={o.valor} className="recrut__bloco-demais-linha">
                      <label className="recrut__opcao" style={{ flex: 1 }}>
                        <input
                          type="radio"
                          name="aprovar-demais"
                          checked={demais === o.valor}
                          onChange={() => setDemais(o.valor)}
                        />
                        <span>
                          {o.titulo}
                          <br />
                          <span className="recrut__mudo">{o.descricao}</span>
                        </span>
                      </label>
                      {o.valor === "reprovar_avisando" && vagaId ? (
                        <Button
                          variant="subtle"
                          onClick={() =>
                            cliente
                              .previaDoEmail("reprovacao", vagaId)
                              .then(setPrevia)
                              .catch(() =>
                                setErro("Não foi possível mostrar a prévia."),
                              )
                          }
                        >
                          Ver e-mail
                        </Button>
                      ) : null}
                    </div>
                  ))}
                </div>
                {previa ? (
                  <div
                    className="recrut__nota"
                    aria-label="Prévia do e-mail de reprovação"
                  >
                    <strong>{previa.assunto}</strong>
                    {"\n\n"}
                    {previa.texto}
                  </div>
                ) : null}
              </>
            ) : null}
            {podeEncerrar ? (
              <label className="recrut__opcao recrut__bloco-demais-rodape">
                <input
                  type="checkbox"
                  checked={encerrar}
                  onChange={(e) => setEncerrar(e.target.checked)}
                />
                <span>
                  Encerrar a vaga também
                  {emAndamento === 0 ? (
                    <>
                      <br />
                      <span className="recrut__mudo">
                        Não há mais ninguém no processo. A vaga sai da página de
                        carreiras.
                      </span>
                    </>
                  ) : null}
                </span>
              </label>
            ) : null}
          </div>
        ) : null}
        {erro ? (
          <p className="recrut__erro" role="alert">
            {erro}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}

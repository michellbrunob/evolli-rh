/**
 * T225 — o cartão de uma publicação do mural (R-09..R-15): a empresa como
 * autora, o texto com negrito e links, a mídia, o evento com presença, a
 * enquete com voto e resultado, curtidas, comentários e, para o RH, o menu
 * "Opções da publicação".
 */
import { useState } from "react";
import type { ReactNode } from "react";
import {
  type ClienteDoMural,
  type PublicacaoDoMural,
  type RespostaDePresenca,
} from "../../api/muralClient";
import { Button } from "../../components";
import { formatarDiaCivil, formatarInstante } from "../../format/data";
import { plural } from "../../format/plural";
import {
  Button as BotaoUi,
  Dialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../../ui";
import {
  IconeBaixarArquivo,
  IconeCadeado,
  IconeDescer,
  IconeSubir,
  IconeTentarDeNovo,
  IconeComentario,
  IconeDocumento,
  IconeEditar,
  IconeEquipe,
  IconeLocal,
  IconeMaisAcoes,
  IconeRemover,
  IconeSucesso,
  IconeVisto,
} from "../../ui/icones";
import { iniciaisDe } from "../pessoas/iniciais";
import { ComentariosDaPublicacao } from "./ComentariosDaPublicacao";
import {
  LIMITES,
  ROTULO_DA_PRESENCA,
  ROTULO_DO_TIPO,
  diaDoEvento,
  horarioDoEvento,
  localDoEvento,
  mensagemDoErro,
  partesDoTexto,
  percentual,
  prazoDaEnquete,
  quandoFoiPublicado,
  rotuloDasCurtidas,
  tamanhoLegivel,
  textoCortado,
} from "./regrasDoMural";

/**
 * C-02 — as iniciais do avatar: a função comum do sistema (primeira e
 * última palavra), a mesma do cabeçalho e dos aniversariantes.
 */
export function iniciaisDaEmpresa(nome: string): string {
  return iniciaisDe(nome) || "E";
}

/** O texto com `**negrito**` e links, sem HTML vindo de fora. */
export function TextoDoMural({ texto }: { readonly texto: string }) {
  return (
    <>
      {partesDoTexto(texto).map((p, i) =>
        p.tipo === "negrito" ? (
          <strong key={i}>{p.valor}</strong>
        ) : p.tipo === "link" ? (
          <a key={i} href={p.href} target="_blank" rel="noopener noreferrer">
            {p.valor}
          </a>
        ) : (
          <span key={i}>{p.valor}</span>
        ),
      )}
    </>
  );
}

function TextoLongo({ texto }: { readonly texto: string }) {
  const [aberto, setAberto] = useState(false);
  const corte = textoCortado(texto);
  return (
    <p className="mural-cartao__texto">
      <TextoDoMural texto={aberto || !corte.cortado ? texto : corte.texto} />
      {corte.cortado ? (
        <>
          {" "}
          <button
            type="button"
            className="mural-link"
            aria-expanded={aberto}
            onClick={() => setAberto((v) => !v)}
          >
            {aberto ? "Ver menos" : "Ver mais"}
          </button>
        </>
      ) : null}
    </p>
  );
}

export interface AcoesDoCartao {
  readonly onAtualizar: (p: PublicacaoDoMural) => void;
  readonly onExcluida: (id: string) => void;
  /** V-16/V-17 — a gaveta abre já na aba pedida (ex.: "votos"). */
  readonly onQuemInteragiu: (
    id: string,
    tipo: PublicacaoDoMural["tipo"],
    aba?: "todos" | "presenca" | "votos" | "leitura",
  ) => void;
  readonly onAviso: (texto: string) => void;
}

export function CartaoDaPublicacao({
  publicacao: p,
  empresa,
  cliente,
  acoes,
}: {
  readonly publicacao: PublicacaoDoMural;
  readonly empresa: string;
  readonly cliente: ClienteDoMural;
  readonly acoes: AcoesDoCartao;
}) {
  const rh = cliente.lado === "rh";
  const [comentariosAbertos, setComentariosAbertos] = useState(false);
  const [editando, setEditando] = useState(false);
  const [excluir, setExcluir] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function executar(
    acao: () => Promise<void>,
    falha = "Não foi possível alterar agora.",
  ) {
    setOcupado(true);
    setErro(null);
    try {
      await acao();
    } catch (e) {
      setErro(mensagemDoErro(e, falha));
    } finally {
      setOcupado(false);
    }
  }

  const curtir = () =>
    executar(async () => {
      const c = await cliente.curtir(p.id);
      acoes.onAtualizar({ ...p, curtidas: c });
    }, "Não foi possível curtir agora.");

  const tituloId = `mural-pub-${p.id}`;
  return (
    <article
      className={
        p.fixada ? "mural-cartao mural-cartao--fixada" : "mural-cartao"
      }
      aria-labelledby={tituloId}
    >
      <header className="mural-cartao__topo">
        <span className="mural-avatar" aria-hidden="true">
          {iniciaisDaEmpresa(empresa)}
        </span>
        <div className="mural-cartao__autor">
          <span className="mural-cartao__nome" id={tituloId}>
            {empresa}
            <span className="mural-selo">Empresa</span>
            {p.fixada ? (
              <span className="mural-selo mural-selo--fixada">Fixada</span>
            ) : null}
          </span>
          <span className="mural-cartao__meta">
            {ROTULO_DO_TIPO[p.tipo]} · {quandoFoiPublicado(p.criadoEm)}
            {p.editadoEm ? " · editado" : ""}
          </span>
        </div>
        {rh ? (
          <MenuDaPublicacao
            p={p}
            ocupado={ocupado}
            onEditar={() => setEditando(true)}
            onFixar={() =>
              executar(async () => {
                acoes.onAtualizar(await cliente.fixar(p.id, !p.fixada));
              })
            }
            onEnquete={() =>
              executar(async () => {
                acoes.onAtualizar(
                  await cliente.encerrarEnquete(
                    p.id,
                    !(p.enquete?.encerrada ?? false),
                  ),
                );
              }, "Não foi possível alterar a enquete.")
            }
            onQuem={() => acoes.onQuemInteragiu(p.id, p.tipo)}
            onExcluir={() => setExcluir(true)}
          />
        ) : null}
      </header>

      {editando ? (
        <EdicaoDoTexto
          p={p}
          cliente={cliente}
          onFim={(nova) => {
            setEditando(false);
            if (nova) {
              acoes.onAtualizar(nova);
              acoes.onAviso("Publicação atualizada.");
            }
          }}
        />
      ) : (
        <>
          {p.titulo && p.tipo !== "enquete" ? (
            <h3 className="mural-cartao__titulo">{p.titulo}</h3>
          ) : null}
          {p.texto ? <TextoLongo texto={p.texto} /> : null}
        </>
      )}

      {p.leitura ? (
        <LeituraDoCartao
          p={p}
          rh={rh}
          ocupado={ocupado}
          onVerQuemLeu={() => acoes.onQuemInteragiu(p.id, p.tipo, "leitura")}
          onConfirmar={() =>
            executar(async () => {
              acoes.onAtualizar(await cliente.confirmarLeitura(p.id));
              acoes.onAviso("Leitura confirmada. Obrigado!");
            }, "Não foi possível confirmar.")
          }
        />
      ) : null}
      {p.anexo ? <MidiaDoCartao p={p} cliente={cliente} /> : null}
      {p.evento ? (
        <EventoDoCartao
          p={p}
          rh={rh}
          ocupado={ocupado}
          onResponder={(r) =>
            executar(async () => {
              acoes.onAtualizar(await cliente.responderPresenca(p.id, r));
              if (r) acoes.onAviso("Presença confirmada!");
            }, "Não foi possível responder agora.")
          }
        />
      ) : null}
      {p.enquete ? (
        <EnqueteDoCartao
          p={p}
          ocupado={ocupado}
          onVerQuemVotou={
            rh && !p.enquete.anonima
              ? () => acoes.onQuemInteragiu(p.id, p.tipo, "votos")
              : undefined
          }
          onVotar={(ids) =>
            executar(async () => {
              acoes.onAtualizar(await cliente.votar(p.id, ids));
              acoes.onAviso("Voto registrado!");
            }, "Não deu para votar agora.")
          }
        />
      ) : null}

      {erro ? (
        <p className="mural__erro" role="alert">
          {erro}
        </p>
      ) : null}

      <div className="mural-cartao__numeros">
        <span className="mural-curtidas">
          {(p.curtidas.recentes ?? []).length > 0 ? (
            <span className="mural-curtidas__avatares" aria-hidden="true">
              {(p.curtidas.recentes ?? []).map((r, i) => (
                <span key={i} className="mural-curtidas__avatar">
                  {iniciaisDaEmpresa(r.nome)}
                </span>
              ))}
            </span>
          ) : null}
          {rotuloDasCurtidas(p.curtidas.total, p.curtidas.euCurti)}
        </span>
        {p.comentarios > 0 ? (
          <span>{plural(p.comentarios, "comentário", "comentários")}</span>
        ) : null}
        {rh ? (
          <span>
            {plural(p.visualizacoes, "visualização", "visualizações")}
          </span>
        ) : null}
      </div>
      <div className="mural-cartao__acoes">
        <button
          type="button"
          className="mural-acao"
          aria-pressed={p.curtidas.euCurti}
          aria-label={p.curtidas.euCurti ? "Remover curtida" : "Curtir"}
          disabled={ocupado}
          onClick={() => void curtir()}
        >
          <IconeSucesso tamanho={18} />
          {p.curtidas.euCurti ? "Curtido" : "Curtir"}
        </button>
        <button
          type="button"
          className="mural-acao"
          aria-expanded={comentariosAbertos}
          onClick={() => setComentariosAbertos((v) => !v)}
        >
          <IconeComentario tamanho={18} />
          Comentar
        </button>
      </div>
      {!comentariosAbertos && p.comentarios > 0 ? (
        <div className="mural-comentarios">
          {p.comentarioEmDestaque ? (
            <div className="mural-comentario mural-comentario--previa">
              <span
                className="mural-avatar mural-avatar--pequeno"
                aria-hidden="true"
              >
                {iniciaisDaEmpresa(p.comentarioEmDestaque.autor.nome)}
              </span>
              <div className="mural-comentario__balao">
                <span className="mural-comentario__autor">
                  {p.comentarioEmDestaque.autor.nome}
                  <span className="mural-comentario__papel">
                    {p.comentarioEmDestaque.autor.papel}
                  </span>
                </span>
                <p className="mural-comentario__texto mural-comentario__texto--previa">
                  {p.comentarioEmDestaque.texto}
                </p>
              </div>
            </div>
          ) : null}
          {p.comentarios > 1 ? (
            <button
              type="button"
              className="mural-link"
              onClick={() => setComentariosAbertos(true)}
            >
              {`Ver os ${p.comentarios} comentários`}
            </button>
          ) : (
            <button
              type="button"
              className="mural-link"
              onClick={() => setComentariosAbertos(true)}
            >
              Ver o comentário
            </button>
          )}
        </div>
      ) : null}
      {comentariosAbertos ? (
        <ComentariosDaPublicacao
          publicacaoId={p.id}
          cliente={cliente}
          onTotal={(n, ultimo) =>
            acoes.onAtualizar({
              ...p,
              comentarios: n,
              comentarioEmDestaque: ultimo,
            })
          }
          onAviso={acoes.onAviso}
        />
      ) : null}

      <Dialog
        aberto={excluir}
        titulo="Excluir esta publicação?"
        destrutiva
        papel="alertdialog"
        bloqueado={ocupado}
        onFechar={() => setExcluir(false)}
        rodape={
          <>
            <Button
              type="button"
              variant="secondary"
              data-acao-segura
              onClick={() => setExcluir(false)}
              disabled={ocupado}
            >
              Manter
            </Button>
            <BotaoUi
              type="button"
              variant="danger"
              disabled={ocupado}
              onClick={() =>
                void executar(async () => {
                  await cliente.excluir(p.id);
                  setExcluir(false);
                  acoes.onExcluida(p.id);
                  acoes.onAviso("Publicação excluída.");
                })
              }
            >
              <IconeRemover tamanho={16} />
              Excluir
            </BotaoUi>
          </>
        }
      >
        <p>
          Ela sai do mural para todo mundo, junto com as curtidas, os
          comentários, as respostas de presença e o arquivo anexado. Não dá para
          desfazer.
        </p>
        {erro ? (
          <p className="mural__erro" role="alert">
            {erro}
          </p>
        ) : null}
      </Dialog>
    </article>
  );
}

function MenuDaPublicacao({
  p,
  ocupado,
  onEditar,
  onFixar,
  onEnquete,
  onQuem,
  onExcluir,
}: {
  readonly p: PublicacaoDoMural;
  readonly ocupado: boolean;
  readonly onEditar: () => void;
  readonly onFixar: () => void;
  readonly onEnquete: () => void;
  readonly onQuem: () => void;
  readonly onExcluir: () => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="mural-cartao__menu"
        aria-label="Opções da publicação"
        disabled={ocupado}
      >
        <IconeMaisAcoes tamanho={20} />
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuItem
          icone={<IconeEditar tamanho={16} />}
          onSelect={onEditar}
        >
          Editar texto
        </DropdownMenuItem>
        <DropdownMenuItem
          icone={
            p.fixada ? (
              <IconeDescer tamanho={16} />
            ) : (
              <IconeSubir tamanho={16} />
            )
          }
          onSelect={onFixar}
        >
          {p.fixada ? "Desafixar" : "Fixar no topo"}
        </DropdownMenuItem>
        {p.enquete ? (
          <DropdownMenuItem
            icone={
              p.enquete.encerrada ? (
                <IconeTentarDeNovo tamanho={16} />
              ) : (
                <IconeCadeado tamanho={16} />
              )
            }
            onSelect={onEnquete}
          >
            {p.enquete.encerrada ? "Reabrir enquete" : "Encerrar enquete"}
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem
          icone={<IconeEquipe tamanho={16} />}
          onSelect={onQuem}
        >
          Ver quem interagiu
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          className="mural-menu__excluir"
          icone={<IconeRemover tamanho={16} />}
          onSelect={onExcluir}
        >
          Excluir
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function EdicaoDoTexto({
  p,
  cliente,
  onFim,
}: {
  readonly p: PublicacaoDoMural;
  readonly cliente: ClienteDoMural;
  readonly onFim: (nova: PublicacaoDoMural | null) => void;
}) {
  const comunicado = p.tipo === "comunicado";
  const [titulo, setTitulo] = useState(p.titulo ?? "");
  const [texto, setTexto] = useState(p.texto ?? "");
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const semConteudo = comunicado && !texto.trim() && !p.anexo;
  async function salvar() {
    if (semConteudo) {
      setErro("A publicação precisa de um texto ou de um anexo.");
      return;
    }
    setSalvando(true);
    try {
      onFim(
        await cliente.editar(p.id, comunicado ? { titulo, texto } : { texto }),
      );
    } catch (e) {
      setErro(mensagemDoErro(e, "Não foi possível salvar a edição."));
      setSalvando(false);
    }
  }
  return (
    <div className="mural-comentarios">
      {comunicado ? (
        <label className="mural-rotulo">
          Título (opcional)
          <input
            className="mural-campo"
            value={titulo}
            maxLength={LIMITES.titulo}
            onChange={(e) => setTitulo(e.target.value)}
          />
        </label>
      ) : null}
      <label className="mural-rotulo">
        Texto
        <textarea
          className="mural-campo"
          rows={4}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
        />
      </label>
      {erro ? (
        <p className="mural__erro" role="alert">
          {erro}
        </p>
      ) : null}
      <div className="mural-compositor__rodape">
        <Button
          type="button"
          variant="secondary"
          disabled={salvando}
          onClick={() => onFim(null)}
        >
          Cancelar
        </Button>
        <Button
          type="button"
          disabled={salvando}
          onClick={() => void salvar()}
          aria-busy={salvando}
        >
          {salvando ? "Salvando…" : "Salvar"}
        </Button>
      </div>
    </div>
  );
}

function MidiaDoCartao({
  p,
  cliente,
}: {
  readonly p: PublicacaoDoMural;
  readonly cliente: ClienteDoMural;
}) {
  const a = p.anexo!;
  const url = cliente.urlDoAnexo(a.id);
  if (a.tipo === "imagem") {
    return (
      <div className="mural-midia mural-midia--imagem">
        <img src={url} alt="Imagem da publicação" loading="lazy" />
      </div>
    );
  }
  if (a.tipo === "video") {
    return (
      <div className="mural-midia mural-midia--video">
        <video controls preload="metadata" src={url}>
          <p className="mural-nota">
            Seu navegador não consegue reproduzir este vídeo.{" "}
            <a href={url} download={a.nome}>
              Baixar vídeo
            </a>
          </p>
        </video>
      </div>
    );
  }
  return (
    <a className="mural-pdf" href={url} target="_blank" rel="noopener">
      <IconeDocumento tamanho={24} />
      <span className="mural-pdf__texto">
        <span className="mural-pdf__nome">{a.nome}</span>
        <span className="mural-pdf__sub">
          PDF · {tamanhoLegivel(a.tamanhoBytes)}
        </span>
      </span>
      <IconeBaixarArquivo tamanho={18} />
    </a>
  );
}

function BlocoDaData({ inicio }: { readonly inicio: string }) {
  const d = diaDoEvento(inicio);
  return (
    <span className="mural-evento__data" aria-hidden="true">
      <span className="mural-evento__mes">{d.mes}</span>
      <span className="mural-evento__dia">{d.dia}</span>
    </span>
  );
}

export function EventoResumido({
  inicio,
  fim,
  formato,
  local,
  titulo,
  extra,
}: {
  readonly titulo?: string;
  readonly inicio: string;
  readonly fim: string | null;
  readonly formato: "local" | "online";
  readonly local: string | null;
  readonly extra?: ReactNode;
}) {
  const d = diaDoEvento(inicio);
  return (
    <>
      <BlocoDaData inicio={inicio} />
      <span className="mural-evento__texto">
        {titulo ? (
          <span className="mural-eventos__titulo">{titulo}</span>
        ) : null}
        <span className="mural-so-leitor">{`${d.dia} de ${d.mes}`}</span>
        <span className="mural-evento__quando">
          {horarioDoEvento({ inicio, fim })}
        </span>
        <span className="mural-evento__onde">
          <IconeLocal tamanho={14} />
          {localDoEvento({ formato, local })}
        </span>
        {extra}
      </span>
    </>
  );
}

function EventoDoCartao({
  p,
  rh,
  ocupado,
  onResponder,
}: {
  readonly p: PublicacaoDoMural;
  readonly rh: boolean;
  readonly ocupado: boolean;
  readonly onResponder: (r: RespostaDePresenca | null) => void;
}) {
  const e = p.evento!;
  const total = e.respostas.vou + e.respostas.talvez + e.respostas.nao_vou;
  return (
    <div className="mural-comentarios">
      <div className="mural-evento">
        <EventoResumido
          inicio={e.inicio}
          fim={e.fim}
          formato={e.formato}
          local={e.local}
        />
      </div>
      {e.aconteceu ? (
        <p className="mural-nota">Este evento já aconteceu.</p>
      ) : rh ? null : (
        <div
          className="mural-presenca"
          role="group"
          aria-labelledby={`mural-presenca-${p.id}`}
        >
          <span
            id={`mural-presenca-${p.id}`}
            className="mural-presenca__rotulo"
          >
            Sua presença
          </span>
          {(["vou", "talvez", "nao_vou"] as const).map((r) => (
            <button
              key={r}
              type="button"
              className="mural-presenca__opcao"
              aria-pressed={e.minhaResposta === r}
              disabled={ocupado}
              onClick={() => onResponder(e.minhaResposta === r ? null : r)}
            >
              {ROTULO_DA_PRESENCA[r]}
            </button>
          ))}
        </div>
      )}
      <p className="mural-nota">
        {total === 0 ? (
          "Ninguém respondeu presença ainda."
        ) : (
          <>
            <strong className="mural-presenca__total">
              {plural(total, "respondeu presença", "responderam presença")}
            </strong>
            {` · ${plural(e.respostas.vou, "vai", "vão")}, ${e.respostas.talvez} talvez, ${plural(e.respostas.nao_vou, "não vai", "não vão")}`}
          </>
        )}
      </p>
    </div>
  );
}

function EnqueteDoCartao({
  p,
  ocupado,
  onVotar,
  onVerQuemVotou,
}: {
  readonly p: PublicacaoDoMural;
  readonly ocupado: boolean;
  readonly onVotar: (ids: string[]) => void;
  /** V-16 — só o RH, na enquete identificada. */
  readonly onVerQuemVotou?: (() => void) | undefined;
}) {
  const e = p.enquete!;
  const [mudando, setMudando] = useState(false);
  const [escolha, setEscolha] = useState<string[]>(e.meusVotos);
  const votou = e.meusVotos.length > 0;
  const votando = e.podeVotar && (!votou || mudando);
  const prazo = prazoDaEnquete(e.encerraEm, e.encerrada);
  const grupo = `mural-enquete-${p.id}`;
  return (
    <fieldset className="mural-enquete">
      <legend className="mural-cartao__titulo">{p.titulo}</legend>
      {e.opcoes.map((o) => {
        const marcada = escolha.includes(o.id);
        if (votando) {
          return (
            <label key={o.id} className="mural-enquete__opcao">
              <input
                type={e.multipla ? "checkbox" : "radio"}
                name={grupo}
                checked={marcada}
                disabled={ocupado}
                onChange={() =>
                  setEscolha((atual) =>
                    e.multipla
                      ? marcada
                        ? atual.filter((x) => x !== o.id)
                        : [...atual, o.id]
                      : [o.id],
                  )
                }
              />
              <span className="mural-enquete__rotulo">{o.texto}</span>
            </label>
          );
        }
        const votos = o.votos ?? 0;
        const pct = percentual(votos, e.votantes);
        return (
          <div
            key={o.id}
            className={[
              "mural-enquete__opcao",
              "mural-enquete__opcao--resultado",
              e.meusVotos.includes(o.id) ? "mural-enquete__opcao--minha" : "",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            <span
              className="mural-enquete__barra"
              style={{ width: `${pct}%` }}
              aria-hidden="true"
            />
            <span className="mural-enquete__rotulo">
              {o.texto}
              {e.meusVotos.includes(o.id) ? (
                <span className="mural-so-leitor"> (seu voto)</span>
              ) : null}
            </span>
            <span className="mural-enquete__numero">
              {o.votos === null ? "" : `${pct}% · ${votos}`}
            </span>
            {o.votos === 0 ? (
              <span className="mural-enquete__ninguem">
                Ninguém escolheu esta opção.
              </span>
            ) : null}
          </div>
        );
      })}
      <div className="mural-enquete__acoes">
        {votando ? (
          <Button
            type="button"
            disabled={ocupado || escolha.length === 0}
            onClick={() => {
              setMudando(false);
              onVotar(escolha);
            }}
          >
            Votar
          </Button>
        ) : e.podeVotar ? (
          <button
            type="button"
            className="mural-link"
            onClick={() => {
              setEscolha(e.meusVotos);
              setMudando(true);
            }}
          >
            Mudar voto
          </button>
        ) : null}
        <span className="mural-nota">
          {e.votantes === 0
            ? "Ninguém votou ainda."
            : plural(e.votantes, "pessoa votou", "pessoas votaram")}
          {prazo ? ` · ${prazo}` : ""}
          {` · ${e.anonima ? "Voto anônimo" : "Voto identificado"}`}
          {e.multipla ? " · Várias respostas" : ""}
        </span>
        {onVerQuemVotou ? (
          <button type="button" className="mural-link" onClick={onVerQuemVotou}>
            Ver quem votou
          </button>
        ) : null}
      </div>
    </fieldset>
  );
}

/**
 * M-16 — confirmação de leitura no cartão. RH: "Leitura obrigatória", "N de
 * M já confirmou/confirmaram", o prazo e "Ver quem leu". Colaborador: a
 * faixa com "Li e estou ciente" e, depois, a data da confirmação (que não
 * se desfaz).
 */
function LeituraDoCartao({
  p,
  rh,
  ocupado,
  onConfirmar,
  onVerQuemLeu,
}: {
  readonly p: PublicacaoDoMural;
  readonly rh: boolean;
  readonly ocupado: boolean;
  readonly onConfirmar: () => void;
  readonly onVerQuemLeu: () => void;
}) {
  const l = p.leitura!;
  const prazo = l.prazo ? `Prazo: ${formatarDiaCivil(l.prazo)}` : null;
  if (rh) {
    const n = l.confirmados ?? 0;
    return (
      <div className="mural-leitura">
        <strong className="mural-leitura__titulo">
          <IconeVisto tamanho={16} />
          Leitura obrigatória para o público
        </strong>
        <span className="mural-nota">
          {`${n} de ${l.publico ?? 0} já ${n === 1 ? "confirmou" : "confirmaram"}`}
        </span>
        {prazo ? <span className="mural-nota">{prazo}</span> : null}
        <button type="button" className="mural-link" onClick={onVerQuemLeu}>
          Ver quem leu
        </button>
      </div>
    );
  }
  if (l.confirmadaEm) {
    return (
      <p className="mural-leitura mural-leitura--feita">
        <IconeSucesso tamanho={16} />
        {`Você confirmou a leitura em ${formatarInstante(l.confirmadaEm)}`}
      </p>
    );
  }
  return (
    <div className="mural-leitura mural-leitura--pedida">
      <span className="mural-leitura__titulo">
        O RH pediu que todos confirmem a leitura
      </span>
      {prazo ? <span className="mural-nota">{prazo}</span> : null}
      <Button type="button" disabled={ocupado} onClick={onConfirmar}>
        Li e estou ciente
      </Button>
    </div>
  );
}

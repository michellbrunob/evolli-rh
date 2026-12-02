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
import { plural } from "../../format/plural";
import {
  Dialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../../ui";
import {
  IconeBaixarArquivo,
  IconeComentario,
  IconeDocumento,
  IconeEditar,
  IconeEquipe,
  IconeEstrela,
  IconeLocal,
  IconeMaisAcoes,
  IconeRemover,
  IconeSucesso,
} from "../../ui/icones";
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

export function iniciaisDaEmpresa(nome: string): string {
  const palavras = nome
    .replace(/[^\p{L}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
  return (
    ((palavras[0]?.[0] ?? "") + (palavras[1]?.[0] ?? "")).toUpperCase() || "E"
  );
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
  readonly onQuemInteragiu: (id: string) => void;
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
            {p.importante ? (
              <span className="mural-selo mural-selo--importante">
                <IconeEstrela tamanho={12} />
                Importante
              </span>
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
            onQuem={() => acoes.onQuemInteragiu(p.id)}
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
        <span>{rotuloDasCurtidas(p.curtidas.total, p.curtidas.euCurti)}</span>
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
          {p.comentarios > 0 && !comentariosAbertos
            ? "Ver comentários"
            : "Comentar"}
        </button>
      </div>
      {comentariosAbertos ? (
        <ComentariosDaPublicacao
          publicacaoId={p.id}
          cliente={cliente}
          onTotal={(n) => acoes.onAtualizar({ ...p, comentarios: n })}
          onAviso={acoes.onAviso}
        />
      ) : null}

      <Dialog
        aberto={excluir}
        titulo="Excluir esta publicação?"
        destrutiva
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
            <Button
              type="button"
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
            </Button>
          </>
        }
      >
        <p>
          Ela sai do mural para todo mundo, com as curtidas, os comentários, as
          respostas e o arquivo anexado. Não dá para desfazer.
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
        <DropdownMenuItem onSelect={onFixar}>
          {p.fixada ? "Desafixar" : "Fixar no topo"}
        </DropdownMenuItem>
        {p.enquete ? (
          <DropdownMenuItem onSelect={onEnquete}>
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
        <Button type="button" disabled={salvando} onClick={() => void salvar()}>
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
      <div className="mural-midia">
        <img src={url} alt="Imagem da publicação" loading="lazy" />
      </div>
    );
  }
  if (a.tipo === "video") {
    return (
      <div className="mural-midia">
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
        <div className="mural-presenca" role="group" aria-label="Sua presença">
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
        {total === 0
          ? "Ninguém respondeu presença ainda."
          : `${plural(e.respostas.vou, "pessoa vai", "pessoas vão")} · ${e.respostas.talvez} talvez · ${plural(e.respostas.nao_vou, "não vai", "não vão")}`}
      </p>
    </div>
  );
}

function EnqueteDoCartao({
  p,
  ocupado,
  onVotar,
}: {
  readonly p: PublicacaoDoMural;
  readonly ocupado: boolean;
  readonly onVotar: (ids: string[]) => void;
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
      </div>
    </fieldset>
  );
}

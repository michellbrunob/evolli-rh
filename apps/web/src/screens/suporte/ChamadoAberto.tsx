/**
 * T238 — o chamado aberto: conversa (R-183), avisos (R-184), resposta
 * (R-185), Detalhes (R-186), avaliação (R-188), não encontrado (R-190) e,
 * para o master técnico, a troca de situação e os dados de quem pediu
 * (R-191).
 */
import { Fragment, useEffect, useId, useState } from "react";
import {
  type AnexoDoSuporte,
  type ClienteDoSuporte,
  type ContatoDoSuporte,
  type DetalheDoChamado,
  ErroDoSuporte,
  LIMITES_DO_SUPORTE,
  type MensagemDoChamado,
  type SituacaoDoChamado,
} from "../../api/suporteClient";
import { useEdicaoEmAndamento } from "../../app/edicoesPendentes";
import { Button, EmptyState, StatusBadge } from "../../components";
import { formatarInstante } from "../../format/data";
import { mascararTelefone } from "../../format/mascaras";
import { formatarInteiro } from "../../format/moeda";
import { plural } from "../../format/plural";
import { ListaDeEscolha } from "../../ui";
import {
  IconeAviso,
  IconeDocumento,
  IconeInformacao,
  IconeMais,
  IconeSuporte,
  IconeTelefone,
  IconeVoltar,
} from "../../ui/icones";
import { CaixaDeAnexos } from "./CaixaDeAnexos";
import { SUPORTE_TITULO_ID } from "./ListaDeChamados";
import {
  horaDoInstante,
  MENSAGEM_DO_CAMPO,
  NOTAS,
  recorteDaConversa,
  rotuloDaNota,
  rotuloDaSituacao,
  separadorDeData,
  SITUACAO,
  SITUACOES_DA_EQUIPE,
  tamanhoLegivel,
} from "./regrasDoSuporte";

const quando = (iso: string) => formatarInstante(iso).replace(" às ", ", ");

function Voltar({ onVoltar }: { readonly onVoltar: () => void }) {
  return (
    <button type="button" className="suporte__voltar" onClick={onVoltar}>
      <IconeVoltar tamanho={16} />
      Suporte
    </button>
  );
}

/** R-190 — inexistente ou de outra pessoa: a mesma resposta. */
export function ChamadoNaoEncontrado({
  numero,
  onVoltar,
}: {
  readonly numero: number;
  readonly onVoltar: () => void;
}) {
  return (
    <div className="suporte">
      <Voltar onVoltar={onVoltar} />
      <div className="suporte__vazio">
        <EmptyState
          headingLevel={2}
          titleId={SUPORTE_TITULO_ID}
          title="Chamado não encontrado"
          description={`O chamado #${numero} não existe ou não está entre os seus.`}
          action={<Button onClick={onVoltar}>Voltar para Suporte</Button>}
        />
      </div>
    </div>
  );
}

function Anexos({
  anexos,
  cliente,
}: {
  readonly anexos: readonly AnexoDoSuporte[];
  readonly cliente: ClienteDoSuporte;
}) {
  if (anexos.length === 0) return null;
  return (
    <ul className="suporte__anexos-lista" aria-label="Anexos">
      {anexos.map((a) => (
        <li key={a.id} className="suporte__anexo">
          <IconeDocumento tamanho={16} />
          <a
            className="suporte__anexo-nome"
            href={cliente.enderecoDoAnexo(a.id)}
            target="_blank"
            rel="noopener noreferrer"
          >
            {a.nome}
          </a>
          <span className="suporte__anexo-tamanho">
            {tamanhoLegivel(a.tamanhoBytes)}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Mensagem({
  m,
  cliente,
}: {
  readonly m: MensagemDoChamado;
  readonly cliente: ClienteDoSuporte;
}) {
  const daEquipe = m.autor === "equipe";
  return (
    <li className="suporte__mensagem" data-autor={m.autor}>
      <span className="suporte__avatar" aria-hidden="true">
        {daEquipe ? (
          <IconeSuporte tamanho={18} />
        ) : (
          (m.autorNome.trim()[0] ?? "?").toLocaleUpperCase("pt-BR")
        )}
      </span>
      <div className="suporte__mensagem-corpo">
        <p className="suporte__mensagem-topo">
          <strong>{m.autorNome}</strong>
          <time dateTime={m.criadaEm}>{horaDoInstante(m.criadaEm)}</time>
        </p>
        {m.texto ? <p className="suporte__mensagem-texto">{m.texto}</p> : null}
        <Anexos anexos={m.anexos} cliente={cliente} />
      </div>
    </li>
  );
}

function Conversa({
  mensagens,
  cliente,
  agora,
}: {
  readonly mensagens: readonly MensagemDoChamado[];
  readonly cliente: ClienteDoSuporte;
  readonly agora: Date;
}) {
  const [expandida, setExpandida] = useState(false);
  const { inicio, ocultas, fim } = recorteDaConversa(mensagens, expandida);
  let ultimoDia = "";
  const comSeparador = (m: MensagemDoChamado) => {
    const dia = separadorDeData(m.criadaEm, agora);
    const novo = dia !== ultimoDia;
    ultimoDia = dia;
    return (
      <Fragment key={m.id}>
        {novo ? (
          <li className="suporte__separador" role="presentation">
            <span>{dia}</span>
          </li>
        ) : null}
        <Mensagem m={m} cliente={cliente} />
      </Fragment>
    );
  };
  return (
    <ol className="suporte__conversa" aria-label="Conversa">
      {inicio.map(comSeparador)}
      {ocultas > 0 ? (
        <li className="suporte__mais">
          <Button variant="subtle" onClick={() => setExpandida(true)}>
            {ocultas === 1
              ? "Mostrar 1 mensagem anterior"
              : `Mostrar ${plural(ocultas, "mensagem anterior", "mensagens anteriores")}`}
          </Button>
        </li>
      ) : null}
      {fim.map((m) => {
        // Depois do recorte, o separador volta a aparecer na primeira.
        if (fim[0] === m) ultimoDia = "";
        return comSeparador(m);
      })}
    </ol>
  );
}

/** R-184 — o aviso da situação, para quem abriu. */
function AvisoDaSituacao({ c }: { readonly c: DetalheDoChamado }) {
  if (c.equipe) return null;
  if (c.situacao === "recebido" && c.mensagens.length <= 1) {
    return (
      <p className="suporte__aviso" data-tom="info" role="note">
        <IconeInformacao tamanho={16} />
        Recebemos seu chamado. A equipe de suporte responde por aqui, em dias
        úteis, e avisa no seu e-mail.
      </p>
    );
  }
  if (c.situacao === "aguardando_usuario") {
    return (
      <p className="suporte__aviso" data-tom="atencao" role="note">
        <IconeAviso tamanho={16} />A equipe aguarda sua resposta. Sem resposta
        em 2 dias, o chamado é encerrado.
      </p>
    );
  }
  if (c.situacao === "em_correcao") {
    return (
      <p className="suporte__aviso" data-tom="info" role="note">
        <IconeInformacao tamanho={16} />A correção está em andamento. Avisaremos
        aqui na conversa quando terminar.
      </p>
    );
  }
  return null;
}

/** R-188 — a avaliação no painel. */
function Avaliacao({
  c,
  cliente,
  onAtualizado,
}: {
  readonly c: DetalheDoChamado;
  readonly cliente: ClienteDoSuporte;
  readonly onAtualizado: (d: DetalheDoChamado) => void;
}) {
  const base = useId();
  const [trocando, setTrocando] = useState(false);
  const [pedindoComentario, setPedindoComentario] = useState(false);
  const [comentario, setComentario] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function escolher(nota: number) {
    setEnviando(true);
    setErro(null);
    try {
      onAtualizado(await cliente.avaliar(c.numero, nota));
      setTrocando(false);
      setPedindoComentario(true);
      setComentario(c.avaliacaoComentario ?? "");
    } catch {
      setErro("Não foi possível registrar a nota. Tente de novo.");
    } finally {
      setEnviando(false);
    }
  }

  async function comentar() {
    if (c.avaliacaoNota === null) return;
    setEnviando(true);
    setErro(null);
    try {
      onAtualizado(
        await cliente.avaliar(c.numero, c.avaliacaoNota, comentario.trim()),
      );
      setPedindoComentario(false);
    } catch (e) {
      setErro(
        e instanceof ErroDoSuporte && e.campos.comentario
          ? (MENSAGEM_DO_CAMPO[e.campos.comentario] ?? "Confira o comentário.")
          : "Não foi possível enviar o comentário. Tente de novo.",
      );
    } finally {
      setEnviando(false);
    }
  }

  const escolhendo = c.avaliacaoNota === null || trocando;
  return (
    <section className="suporte__avaliacao" aria-labelledby={`${base}-t`}>
      {escolhendo ? (
        <>
          <h2 id={`${base}-t`} className="suporte__secao-titulo">
            Como foi o atendimento?
          </h2>
          <div
            className="suporte__notas"
            role="group"
            aria-labelledby={`${base}-t`}
          >
            {NOTAS.map((n) => (
              <button
                key={n.nota}
                type="button"
                className="suporte__nota"
                aria-pressed={c.avaliacaoNota === n.nota}
                disabled={enviando}
                onClick={() => void escolher(n.nota)}
              >
                <span className="suporte__nota-numero" aria-hidden="true">
                  {n.nota}
                </span>
                {n.rotulo}
              </button>
            ))}
          </div>
        </>
      ) : pedindoComentario ? (
        <>
          <h2 id={`${base}-t`} className="suporte__secao-titulo">
            Obrigado! Quer deixar um comentário?
          </h2>
          <label className="suporte__oculto" htmlFor={`${base}-c`}>
            Comentário sobre o atendimento
          </label>
          <textarea
            id={`${base}-c`}
            className="suporte__texto"
            rows={3}
            value={comentario}
            maxLength={LIMITES_DO_SUPORTE.comentarioMaximo}
            placeholder="Opcional"
            onChange={(e) => setComentario(e.target.value)}
          />
          <div className="suporte__acoes suporte__acoes--direita">
            <span className="suporte__contador">
              {comentario.length}/
              {formatarInteiro(LIMITES_DO_SUPORTE.comentarioMaximo)}
            </span>
            <Button
              variant="subtle"
              disabled={enviando}
              onClick={() => setPedindoComentario(false)}
            >
              Agora não
            </Button>
            <Button
              disabled={enviando || !comentario.trim()}
              onClick={() => void comentar()}
              aria-busy={enviando}
            >
              {enviando ? "Enviando…" : "Enviar comentário"}
            </Button>
          </div>
        </>
      ) : (
        <>
          <h2 id={`${base}-t`} className="suporte__secao-titulo">
            Sua avaliação: {rotuloDaNota(c.avaliacaoNota)}
          </h2>
          {c.avaliacaoComentario ? (
            <p className="suporte__mensagem-texto">{c.avaliacaoComentario}</p>
          ) : null}
          <div className="suporte__acoes">
            <Button variant="secondary" onClick={() => setTrocando(true)}>
              Trocar nota
            </Button>
          </div>
        </>
      )}
      {erro ? (
        <p className="suporte__erro" role="alert">
          {erro}
        </p>
      ) : null}
      <p className="suporte__ajuda">
        Ainda com problema? Responda abaixo e o chamado é reaberto.
      </p>
    </section>
  );
}

/** R-185/R-191 — a caixa de resposta (a equipe escolhe a situação junto). */
function Resposta({
  c,
  cliente,
  onAtualizado,
}: {
  readonly c: DetalheDoChamado;
  readonly cliente: ClienteDoSuporte;
  readonly onAtualizado: (d: DetalheDoChamado) => void;
}) {
  const base = useId();
  const [texto, setTexto] = useState("");
  const [anexos, setAnexos] = useState<readonly AnexoDoSuporte[]>([]);
  const [situacao, setSituacao] =
    useState<SituacaoDoChamado>("aguardando_usuario");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const pendente = texto.trim().length > 0 || anexos.length > 0;
  useEdicaoEmAndamento("Resposta do chamado", {
    pendente: pendente && !enviando,
    salvando: enviando,
  });

  async function enviar() {
    if (!pendente) {
      setErro(MENSAGEM_DO_CAMPO.texto_obrigatorio!);
      return;
    }
    setEnviando(true);
    setErro(null);
    try {
      const d = await cliente.responder(c.numero, {
        texto: texto.trim(),
        ...(anexos.length ? { anexoIds: anexos.map((a) => a.id) } : {}),
        ...(c.equipe ? { situacao } : {}),
      });
      setTexto("");
      setAnexos([]);
      onAtualizado(d);
    } catch (e) {
      const motivo =
        e instanceof ErroDoSuporte
          ? (Object.values(e.campos)[0] ?? e.codigo ?? "")
          : "";
      setErro(
        motivo === "chamado_encerrado"
          ? "Este chamado foi encerrado e não recebe mais respostas."
          : (MENSAGEM_DO_CAMPO[motivo] ??
              "Não foi possível enviar a resposta. Tente de novo."),
      );
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form
      className="suporte__resposta"
      aria-labelledby={`${base}-t`}
      onSubmit={(e) => {
        e.preventDefault();
        void enviar();
      }}
    >
      <h2 id={`${base}-t`} className="suporte__secao-titulo">
        Responder
      </h2>
      <label className="suporte__oculto" htmlFor={`${base}-texto`}>
        Sua mensagem
      </label>
      <textarea
        id={`${base}-texto`}
        className="suporte__texto"
        rows={4}
        value={texto}
        maxLength={LIMITES_DO_SUPORTE.mensagemMaxima}
        placeholder="Escreva sua mensagem"
        onChange={(e) => {
          setTexto(e.target.value);
          setErro(null);
        }}
      />
      <CaixaDeAnexos
        id={`${base}-anexos`}
        anexos={anexos}
        onMudar={setAnexos}
        cliente={cliente}
        desabilitado={enviando}
      />
      <div className="suporte__resposta-rodape">
        {c.equipe ? (
          <div className="suporte__resposta-situacao">
            <span id={`${base}-sit`}>Depois de enviar</span>
            <ListaDeEscolha
              aria-labelledby={`${base}-sit`}
              opcoes={SITUACOES_DA_EQUIPE.map((s) => ({
                valor: s,
                rotulo: rotuloDaSituacao(s, true),
              }))}
              valor={situacao}
              onMudar={(v) => setSituacao(v as SituacaoDoChamado)}
            />
          </div>
        ) : (
          <span className="suporte__ajuda">
            {c.situacao === "resolvido"
              ? "Responder reabre o chamado."
              : "A equipe recebe sua resposta na hora."}
          </span>
        )}
        <Button type="submit" disabled={enviando} aria-busy={enviando}>
          {enviando ? "Enviando…" : "Enviar resposta"}
        </Button>
      </div>
      {erro ? (
        <p className="suporte__erro" role="alert">
          {erro}
        </p>
      ) : null}
    </form>
  );
}

/** R-191 — o master troca a situação sem escrever. */
function TrocaDeSituacao({
  c,
  cliente,
  onAtualizado,
}: {
  readonly c: DetalheDoChamado;
  readonly cliente: ClienteDoSuporte;
  readonly onAtualizado: (d: DetalheDoChamado) => void;
}) {
  const base = useId();
  const [trocando, setTrocando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  async function trocar(s: SituacaoDoChamado) {
    if (s === c.situacao) return;
    setTrocando(true);
    setErro(null);
    try {
      onAtualizado(await cliente.alterarSituacao(c.numero, s));
    } catch {
      setErro("Não foi possível mudar a situação. Tente de novo.");
    } finally {
      setTrocando(false);
    }
  }
  return (
    <div className="suporte__bloco">
      <h3 id={`${base}-t`} className="suporte__bloco-titulo">
        Situação
      </h3>
      <ListaDeEscolha
        aria-labelledby={`${base}-t`}
        disabled={trocando}
        opcoes={SITUACOES_DA_EQUIPE.map((s) => ({
          valor: s,
          rotulo: rotuloDaSituacao(s, true),
        }))}
        valor={c.situacao}
        vazio="Recebido"
        onMudar={(v) => void trocar(v as SituacaoDoChamado)}
      />
      <p className="suporte__ajuda">
        Resolvido pede a avaliação de quem abriu, no painel e por e-mail.
      </p>
      {erro ? (
        <p className="suporte__erro" role="alert">
          {erro}
        </p>
      ) : null}
    </div>
  );
}

function Detalhes({
  c,
  contato,
  cliente,
  onWhatsapp,
  onAtualizado,
}: {
  readonly c: DetalheDoChamado;
  readonly contato: ContatoDoSuporte | null;
  readonly cliente: ClienteDoSuporte;
  readonly onWhatsapp: () => void;
  readonly onAtualizado: (d: DetalheDoChamado) => void;
}) {
  return (
    <aside className="suporte__detalhes" aria-label="Detalhes do chamado">
      {c.equipe ? (
        <TrocaDeSituacao c={c} cliente={cliente} onAtualizado={onAtualizado} />
      ) : null}
      <div className="suporte__bloco">
        <h3 className="suporte__bloco-titulo">Detalhes</h3>
        <dl className="suporte__dados">
          <div>
            <dt>Número</dt>
            <dd>#{c.numero}</dd>
          </div>
          <div>
            <dt>Tipo</dt>
            <dd>{c.tipoNome}</dd>
          </div>
          <div>
            <dt>Área</dt>
            <dd>{c.areaNome}</dd>
          </div>
          <div>
            <dt>Aberto em</dt>
            <dd>{quando(c.criadoEm)}</dd>
          </div>
          <div>
            <dt>Última mensagem</dt>
            <dd>{quando(c.ultimaMensagemEm)}</dd>
          </div>
          {c.situacao === "resolvido" && c.resolvidoEm ? (
            <div>
              <dt>Resolvido em</dt>
              <dd>{quando(c.resolvidoEm)}</dd>
            </div>
          ) : null}
          {c.situacao === "encerrado" && c.encerradoEm ? (
            <div>
              <dt>Encerrado em</dt>
              <dd>{quando(c.encerradoEm)}</dd>
            </div>
          ) : null}
          {c.equipe && c.avaliacaoNota !== null ? (
            <div>
              <dt>Avaliação</dt>
              <dd>{rotuloDaNota(c.avaliacaoNota)}</dd>
            </div>
          ) : null}
        </dl>
        {c.equipe && c.avaliacaoComentario ? (
          <p className="suporte__mensagem-texto">{c.avaliacaoComentario}</p>
        ) : null}
      </div>
      {c.equipe ? (
        <div className="suporte__bloco">
          <h3 className="suporte__bloco-titulo">Quem abriu</h3>
          <dl className="suporte__dados">
            <div>
              <dt>Nome</dt>
              <dd>{c.solicitante?.nome}</dd>
            </div>
            <div>
              <dt>E-mail</dt>
              <dd>{c.email}</dd>
            </div>
            <div>
              <dt>Telefone</dt>
              <dd>{c.telefone ? mascararTelefone(c.telefone) : "—"}</dd>
            </div>
            <div>
              <dt>Empresa</dt>
              <dd>{c.empresa ?? "Sem empresa"}</dd>
            </div>
          </dl>
        </div>
      ) : (
        <>
          <div className="suporte__bloco">
            <h3 className="suporte__bloco-titulo">Como responder</h3>
            <p className="suporte__ajuda">
              Pela caixa no fim da conversa. Cada resposta da equipe também
              chega como aviso em {c.email}.
            </p>
          </div>
          {contato?.whatsappLink ? (
            <div className="suporte__bloco">
              <h3 className="suporte__bloco-titulo">Prefere conversar?</h3>
              <p className="suporte__ajuda">
                Fale pelo WhatsApp. Essa conversa não entra no histórico do
                chamado.
              </p>
              <Button variant="secondary" onClick={onWhatsapp}>
                <IconeTelefone tamanho={16} />
                WhatsApp
              </Button>
            </div>
          ) : null}
        </>
      )}
    </aside>
  );
}

export function ChamadoAberto({
  numero,
  cliente,
  contato,
  onVoltar,
  onNovo,
  onWhatsapp,
  onMudou,
  agora = () => new Date(),
}: {
  readonly numero: number;
  readonly cliente: ClienteDoSuporte;
  readonly contato: ContatoDoSuporte | null;
  readonly onVoltar: () => void;
  readonly onNovo: () => void;
  readonly onWhatsapp: () => void;
  /** Algo mudou no chamado (a lista recarrega ao voltar). */
  readonly onMudou: () => void;
  readonly agora?: () => Date;
}) {
  const [c, setC] = useState<DetalheDoChamado | null>(null);
  const [estado, setEstado] = useState<"carregando" | "falha" | "nao" | "ok">(
    "carregando",
  );
  const [vez, setVez] = useState(0);

  useEffect(() => {
    let vivo = true;
    setEstado("carregando");
    cliente.detalhe(numero).then(
      (d) => {
        if (!vivo) return;
        setC(d);
        setEstado("ok");
        onMudou();
      },
      (e: unknown) => {
        if (!vivo) return;
        setEstado(
          e instanceof ErroDoSuporte && e.status === 404 ? "nao" : "falha",
        );
      },
    );
    return () => {
      vivo = false;
    };
    // `onMudou` muda a cada render do módulo; recarregar só pelo número.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cliente, numero, vez]);

  const atualizado = (d: DetalheDoChamado) => {
    setC(d);
    onMudou();
  };

  if (estado === "nao") {
    return <ChamadoNaoEncontrado numero={numero} onVoltar={onVoltar} />;
  }
  if (estado === "falha") {
    return (
      <div className="suporte">
        <Voltar onVoltar={onVoltar} />
        <div className="suporte__falha" role="alert">
          <p id={SUPORTE_TITULO_ID}>Não foi possível abrir o chamado.</p>
          <Button variant="secondary" onClick={() => setVez((v) => v + 1)}>
            Tentar de novo
          </Button>
        </div>
      </div>
    );
  }
  if (!c) {
    return (
      <div className="suporte" aria-busy="true">
        <Voltar onVoltar={onVoltar} />
        <p className="suporte__ajuda" role="status" id={SUPORTE_TITULO_ID}>
          Carregando o chamado…
        </p>
      </div>
    );
  }

  return (
    <div className="suporte">
      <Voltar onVoltar={onVoltar} />
      <header className="suporte__cabecalho-chamado">
        <div className="suporte__cabecalho-linha">
          <h1 id={SUPORTE_TITULO_ID} className="suporte__titulo">
            {c.assunto}
          </h1>
          <StatusBadge variant={SITUACAO[c.situacao].tom}>
            {rotuloDaSituacao(c.situacao, c.equipe)}
          </StatusBadge>
        </div>
        <p className="suporte__secundario">
          #{c.numero} · aberto em {quando(c.criadoEm)}
          {c.equipe && c.solicitante ? ` · ${c.solicitante.nome}` : ""}
        </p>
      </header>
      <div className="suporte__grade">
        <div className="suporte__principal">
          <AvisoDaSituacao c={c} />
          <Conversa mensagens={c.mensagens} cliente={cliente} agora={agora()} />
          {!c.equipe && c.situacao === "resolvido" && c.avaliacaoPedida ? (
            <Avaliacao c={c} cliente={cliente} onAtualizado={atualizado} />
          ) : null}
          {c.situacao === "encerrado" ? (
            <div className="suporte__encerrado">
              <h2 className="suporte__secao-titulo">
                Este chamado foi encerrado
              </h2>
              <p className="suporte__ajuda">
                Ele não recebe mais respostas.
                {c.equipe ? "" : " Se precisar, abra um novo chamado."}
              </p>
              {c.equipe ? null : (
                <Button onClick={onNovo}>
                  <IconeMais tamanho={16} />
                  Abrir chamado
                </Button>
              )}
            </div>
          ) : (
            <Resposta
              key={c.ultimaMensagemEm}
              c={c}
              cliente={cliente}
              onAtualizado={atualizado}
            />
          )}
        </div>
        <Detalhes
          c={c}
          contato={contato}
          cliente={cliente}
          onWhatsapp={onWhatsapp}
          onAtualizado={atualizado}
        />
      </div>
    </div>
  );
}

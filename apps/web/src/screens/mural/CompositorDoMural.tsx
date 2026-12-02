/**
 * T225 — o compositor do mural (só RH, R-02..R-07): fechado, o convite
 * "Compartilhe algo com o time…" e os atalhos Foto, Evento e Enquete;
 * aberto, o tipo (Comunicado | Evento | Enquete), os campos do tipo, o anexo
 * único com progresso, o "Comunicado importante" (e-mail ao time) e
 * Cancelar / Publicar. Sem rascunho, agendamento ou escolha de público.
 */
import { useEffect, useRef, useState } from "react";
import {
  enviarArquivoDoMural,
  type AnexoDoMural,
  type ClienteDoMural,
  type PedidoDePublicacao,
  type PublicacaoDoMural,
  type TipoDaPublicacao,
} from "../../api/muralClient";
import { Button } from "../../components";
import { dataDigitadaParaIso } from "../../format/dataDigitada";
import { plural } from "../../format/plural";
import {
  IconeCalendario,
  IconeEnviarArquivo,
  IconeEscolhaUnica,
  IconeMais,
  IconeRemover,
} from "../../ui/icones";
import { CampoDeData } from "../portal/CampoDeData";
import { iniciaisDaEmpresa } from "./CartaoDaPublicacao";
import {
  LIMITES,
  erroDoArquivo,
  mensagemDoErro,
  motivoParaNaoPublicar,
  tamanhoLegivel,
} from "./regrasDoMural";

const ACEITOS =
  ".png,.jpg,.jpeg,.webp,.gif,.mp4,.m4v,.webm,.mov,.pdf,image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm,video/quicktime,application/pdf";

type Prazo = NonNullable<PedidoDePublicacao["encerraEm"]>;

const PRAZOS: readonly [Prazo, string][] = [
  ["sem", "Sem prazo"],
  ["1", "1 dia"],
  ["3", "3 dias"],
  ["7", "7 dias"],
];

export function CompositorDoMural({
  cliente,
  empresa,
  abrirCom,
  onPublicado,
}: {
  readonly cliente: ClienteDoMural;
  readonly empresa: string;
  /** Abre já num tipo (atalhos do mural vazio). */
  readonly abrirCom?: { tipo: TipoDaPublicacao; vez: number } | null;
  readonly onPublicado: (p: PublicacaoDoMural, aviso: string) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [tipo, setTipo] = useState<TipoDaPublicacao>("comunicado");
  const [titulo, setTitulo] = useState("");
  const [texto, setTexto] = useState("");
  const [importante, setImportante] = useState(false);
  const [nome, setNome] = useState("");
  const [data, setData] = useState("");
  const [inicio, setInicio] = useState("");
  const [termino, setTermino] = useState("");
  const [formato, setFormato] = useState<"local" | "online">("local");
  const [local, setLocal] = useState("");
  const [pergunta, setPergunta] = useState("");
  const [opcoes, setOpcoes] = useState<string[]>(["", ""]);
  const [multipla, setMultipla] = useState(false);
  const [anonima, setAnonima] = useState(true);
  const [encerraEm, setEncerraEm] = useState<Prazo>("3");
  const [anexo, setAnexo] = useState<AnexoDoMural | null>(null);
  const [previa, setPrevia] = useState<string | null>(null);
  const [progresso, setProgresso] = useState<number | null>(null);
  const [comConta, setComConta] = useState<number | null>(null);
  const [publicando, setPublicando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const envio = useRef<{ cancelar: () => void } | null>(null);
  const arquivoRef = useRef<HTMLInputElement | null>(null);
  const textoRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!aberto || comConta !== null) return;
    cliente.alcance().then(
      (a) => setComConta(a.comConta),
      () => undefined,
    );
  }, [aberto, cliente, comConta]);

  useEffect(() => {
    if (abrirCom) abrir(abrirCom.tipo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abrirCom?.vez]);

  useEffect(
    () => () => {
      if (previa) URL.revokeObjectURL(previa);
    },
    [previa],
  );

  function limpar() {
    setTitulo("");
    setTexto("");
    setImportante(false);
    setNome("");
    setData("");
    setInicio("");
    setTermino("");
    setFormato("local");
    setLocal("");
    setPergunta("");
    setOpcoes(["", ""]);
    setMultipla(false);
    setAnonima(true);
    setEncerraEm("3");
    setErro(null);
  }

  function abrir(t: TipoDaPublicacao, comFoto = false) {
    setAberto(true);
    trocarTipo(t);
    if (comFoto) setTimeout(() => arquivoRef.current?.click(), 0);
    else setTimeout(() => textoRef.current?.focus(), 0);
  }

  function trocarTipo(t: TipoDaPublicacao) {
    if (t !== tipo) {
      // Trocar de tipo limpa o texto do tipo anterior.
      setTexto("");
      setTitulo("");
      if (t !== "comunicado") void removerAnexo();
    }
    setTipo(t);
    setErro(null);
  }

  async function removerAnexo() {
    envio.current?.cancelar();
    envio.current = null;
    setProgresso(null);
    if (previa) URL.revokeObjectURL(previa);
    setPrevia(null);
    if (anexo) {
      const id = anexo.id;
      setAnexo(null);
      await cliente.descartarAnexo(id).catch(() => undefined);
    }
  }

  async function escolherArquivo(arquivo: File) {
    setErro(null);
    const problema = erroDoArquivo(arquivo);
    if (problema) {
      setErro(problema);
      return;
    }
    await removerAnexo();
    if (arquivo.type.startsWith("image/")) {
      setPrevia(URL.createObjectURL(arquivo));
    }
    setProgresso(0);
    const e = enviarArquivoDoMural("anexo", arquivo, setProgresso);
    envio.current = e;
    try {
      setAnexo((await e.promessa) as AnexoDoMural);
    } catch (falha) {
      const status = (falha as { status?: number }).status;
      setErro(
        status === -1
          ? "Envio cancelado."
          : mensagemDoErro(falha, "Não foi possível enviar o arquivo."),
      );
      if (previa) URL.revokeObjectURL(previa);
      setPrevia(null);
    } finally {
      setProgresso(null);
      envio.current = null;
    }
  }

  const motivo = motivoParaNaoPublicar({
    tipo,
    titulo,
    texto,
    temAnexo: anexo !== null,
    enviandoAnexo: progresso !== null,
    nome,
    data: dataDigitadaParaIso(data) ?? "",
    inicio,
    pergunta,
    opcoes,
  });

  async function publicar() {
    if (motivo) {
      setErro(motivo);
      return;
    }
    const pedido: PedidoDePublicacao =
      tipo === "comunicado"
        ? {
            tipo,
            titulo,
            texto,
            importante,
            ...(anexo ? { anexoId: anexo.id } : {}),
          }
        : tipo === "evento"
          ? {
              tipo,
              texto,
              nome,
              data: dataDigitadaParaIso(data) ?? "",
              inicio,
              ...(termino ? { termino } : {}),
              formato,
              local,
            }
          : {
              tipo,
              texto,
              pergunta,
              opcoes: opcoes.filter((o) => o.trim() !== ""),
              multipla,
              anonima,
              encerraEm,
            };
    setPublicando(true);
    setErro(null);
    try {
      const r = await cliente.publicar(pedido);
      const base =
        tipo === "evento"
          ? "Evento publicado!"
          : tipo === "enquete"
            ? "Enquete publicada!"
            : "Comunicado publicado!";
      onPublicado(
        r.publicacao,
        r.avisados > 0
          ? `${base} ${plural(r.avisados, "pessoa recebe", "pessoas recebem")} o aviso por e-mail.`
          : base,
      );
      limpar();
      setAnexo(null);
      if (previa) URL.revokeObjectURL(previa);
      setPrevia(null);
      setTipo("comunicado");
      setAberto(false);
    } catch (e) {
      setErro(mensagemDoErro(e, "Não foi possível publicar agora."));
    } finally {
      setPublicando(false);
    }
  }

  const iniciais = iniciaisDaEmpresa(empresa);

  if (!aberto) {
    return (
      <section className="mural-compositor" aria-label="Nova publicação">
        <div className="mural-compositor__fechado">
          <span className="mural-avatar" aria-hidden="true">
            {iniciais}
          </span>
          <button
            type="button"
            className="mural-compositor__convite"
            onClick={() => abrir("comunicado")}
          >
            Compartilhe algo com o time…
          </button>
        </div>
        <div className="mural-compositor__atalhos">
          <button
            type="button"
            className="mural-compositor__atalho"
            onClick={() => abrir("comunicado", true)}
          >
            <IconeEnviarArquivo tamanho={16} />
            Foto
          </button>
          <button
            type="button"
            className="mural-compositor__atalho"
            onClick={() => abrir("evento")}
          >
            <IconeCalendario tamanho={16} />
            Evento
          </button>
          <button
            type="button"
            className="mural-compositor__atalho"
            onClick={() => abrir("enquete")}
          >
            <IconeEscolhaUnica tamanho={16} />
            Enquete
          </button>
        </div>
      </section>
    );
  }

  const longo = [...texto].length > LIMITES.texto;
  return (
    <section className="mural-compositor" aria-label="Nova publicação">
      <div className="mural-compositor__cabeca">
        <span className="mural-avatar" aria-hidden="true">
          {iniciais}
        </span>
        <strong>{empresa}</strong>
        <div
          className="mural-segmentos"
          role="radiogroup"
          aria-label="Tipo de publicação"
        >
          {(
            [
              ["comunicado", "Comunicado"],
              ["evento", "Evento"],
              ["enquete", "Enquete"],
            ] as const
          ).map(([t, rotulo]) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={tipo === t}
              onClick={() => trocarTipo(t)}
            >
              {rotulo}
            </button>
          ))}
        </div>
      </div>

      {tipo === "comunicado" ? (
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

      {tipo === "evento" ? (
        <>
          <label className="mural-rotulo">
            Nome do evento
            <input
              className="mural-campo"
              value={nome}
              maxLength={LIMITES.nomeDoEvento}
              placeholder="Ex.: Treinamento de boas práticas"
              onChange={(e) => setNome(e.target.value)}
            />
          </label>
          <div className="mural-grade">
            <CampoDeData
              id="mural-evento-data"
              rotulo="Data"
              valor={data}
              onMudar={setData}
              obrigatorio
            />
            <label className="mural-rotulo">
              Início
              <input
                className="mural-campo"
                type="time"
                value={inicio}
                onChange={(e) => setInicio(e.target.value)}
              />
            </label>
            <label className="mural-rotulo">
              Término (opcional)
              <input
                className="mural-campo"
                type="time"
                value={termino}
                onChange={(e) => setTermino(e.target.value)}
              />
            </label>
          </div>
          <div
            className="mural-pilulas"
            role="radiogroup"
            aria-label="Formato do evento"
          >
            {(
              [
                ["local", "Local"],
                ["online", "Online"],
              ] as const
            ).map(([f, rotulo]) => (
              <button
                key={f}
                type="button"
                role="radio"
                className="mural-pilula"
                aria-checked={formato === f}
                onClick={() => setFormato(f)}
              >
                {rotulo}
              </button>
            ))}
          </div>
          <label className="mural-rotulo">
            {formato === "local" ? "Local" : "Detalhe (opcional)"}
            <input
              className="mural-campo"
              value={local}
              maxLength={LIMITES.local}
              placeholder={
                formato === "local"
                  ? "Ex.: Sala de reuniões"
                  : "Ex.: link no dia"
              }
              onChange={(e) => setLocal(e.target.value)}
            />
          </label>
        </>
      ) : null}

      {tipo === "enquete" ? (
        <>
          <label className="mural-rotulo">
            Qual é a pergunta?
            <input
              className="mural-campo"
              aria-label="Pergunta da enquete"
              value={pergunta}
              maxLength={LIMITES.pergunta}
              onChange={(e) => setPergunta(e.target.value)}
            />
          </label>
          <div className="mural-opcoes">
            {opcoes.map((o, i) => (
              <div key={i} className="mural-opcoes__linha">
                <input
                  className="mural-campo"
                  aria-label={`Opção ${i + 1}`}
                  placeholder={`Opção ${i + 1}`}
                  value={o}
                  maxLength={LIMITES.opcao}
                  onChange={(e) =>
                    setOpcoes((lista) =>
                      lista.map((x, j) => (j === i ? e.target.value : x)),
                    )
                  }
                />
                {opcoes.length > LIMITES.opcoesMinimo ? (
                  <button
                    type="button"
                    className="mural-cartao__menu"
                    aria-label={`Remover opção ${i + 1}`}
                    onClick={() =>
                      setOpcoes((lista) => lista.filter((_, j) => j !== i))
                    }
                  >
                    <IconeRemover tamanho={16} />
                  </button>
                ) : null}
              </div>
            ))}
            {opcoes.length < LIMITES.opcoesMaximo ? (
              <button
                type="button"
                className="mural-link"
                onClick={() => setOpcoes((lista) => [...lista, ""])}
              >
                <IconeMais tamanho={14} /> Adicionar opção
              </button>
            ) : null}
          </div>
          <div className="mural-pilulas">
            <button
              type="button"
              className="mural-pilula"
              aria-pressed={multipla}
              onClick={() => setMultipla((v) => !v)}
            >
              Várias respostas
            </button>
            <button
              type="button"
              className="mural-pilula"
              aria-pressed={anonima}
              onClick={() => setAnonima((v) => !v)}
            >
              {anonima ? "Voto anônimo" : "Voto identificado"}
            </button>
          </div>
          <div
            className="mural-pilulas"
            role="radiogroup"
            aria-label="Encerra em"
          >
            <span className="mural-nota">Encerra em</span>
            {PRAZOS.map(([valor, rotulo]) => (
              <button
                key={valor}
                type="button"
                role="radio"
                className="mural-pilula"
                aria-checked={encerraEm === valor}
                onClick={() => setEncerraEm(valor)}
              >
                {rotulo}
              </button>
            ))}
          </div>
        </>
      ) : null}

      <label className="mural-rotulo">
        <span className="mural-so-leitor">Texto da publicação</span>
        <textarea
          ref={textoRef}
          className="mural-campo"
          rows={tipo === "comunicado" ? 5 : 3}
          value={texto}
          placeholder={
            tipo === "comunicado"
              ? "Escreva o comunicado. Use **negrito** para destacar."
              : tipo === "evento"
                ? "Conte do que se trata o evento (opcional)"
                : "Explique a enquete (opcional)"
          }
          onChange={(e) => setTexto(e.target.value)}
        />
      </label>
      {longo ? (
        <p className="mural__erro" role="alert">
          O texto passa de 5000 caracteres.
        </p>
      ) : null}

      {tipo === "comunicado" ? (
        <>
          <input
            ref={arquivoRef}
            type="file"
            accept={ACEITOS}
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void escolherArquivo(f);
            }}
          />
          {anexo || progresso !== null ? (
            <div className="mural-anexo">
              {previa ? (
                <img className="mural-anexo__previa" src={previa} alt="" />
              ) : null}
              <span className="mural-anexo__texto">
                {anexo ? (
                  <>
                    <strong>{anexo.nome}</strong>
                    <span className="mural-nota">
                      {tamanhoLegivel(anexo.tamanhoBytes)}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="mural-nota" role="status">
                      Enviando {Math.round((progresso ?? 0) * 100)}%
                    </span>
                    <span className="mural-progresso" aria-hidden="true">
                      <span
                        style={{
                          width: `${Math.round((progresso ?? 0) * 100)}%`,
                        }}
                      />
                    </span>
                  </>
                )}
              </span>
              <button
                type="button"
                className="mural-link"
                onClick={() => void removerAnexo()}
              >
                {anexo ? "Remover anexo" : "Cancelar envio"}
              </button>
            </div>
          ) : (
            <div className="mural-compositor__atalhos">
              <button
                type="button"
                className="mural-compositor__atalho"
                onClick={() => arquivoRef.current?.click()}
              >
                <IconeEnviarArquivo tamanho={16} />
                Anexar foto, vídeo ou PDF
              </button>
              <span className="mural-nota">
                Foto até 10 MB, vídeo até 100 MB e PDF até 20 MB.
              </span>
            </div>
          )}
          <label
            className={
              importante ? "mural-chave mural-chave--ligada" : "mural-chave"
            }
          >
            <input
              type="checkbox"
              role="switch"
              checked={importante}
              onChange={(e) => setImportante(e.target.checked)}
            />
            <span className="mural-chave__texto">
              <strong>Comunicado importante</strong>
              <span className="mural-nota">
                {comConta === null
                  ? "Quem tem conta no Portal recebe o aviso por e-mail."
                  : comConta === 0
                    ? "Ninguém do time tem conta no Portal ainda."
                    : `${plural(comConta, "pessoa com conta no Portal recebe", "pessoas com conta no Portal recebem")} o aviso por e-mail.`}
              </span>
            </span>
          </label>
        </>
      ) : null}

      {erro ? (
        <p className="mural__erro" role="alert">
          {erro}
        </p>
      ) : null}

      <div className="mural-compositor__rodape">
        <Button
          type="button"
          variant="secondary"
          disabled={publicando}
          onClick={() => {
            void removerAnexo();
            limpar();
            setTipo("comunicado");
            setAberto(false);
          }}
        >
          Cancelar
        </Button>
        <Button
          type="button"
          disabled={publicando || motivo !== null}
          title={motivo ?? undefined}
          onClick={() => void publicar()}
        >
          {publicando ? "Publicando…" : "Publicar"}
        </Button>
      </div>
    </section>
  );
}

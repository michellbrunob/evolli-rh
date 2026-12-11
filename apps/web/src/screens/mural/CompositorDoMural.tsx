/**
 * T225 — o compositor do mural (só RH, R-02..R-07): fechado, o convite
 * "Compartilhe algo com o time…" e os atalhos Foto, Evento e Enquete;
 * aberto, o tipo (Comunicado | Evento | Enquete), os campos do tipo, o anexo
 * único com progresso, "Pedir confirmação de leitura" (só comunicado),
 * "Avisar o time por e-mail" (os três tipos, ligada por padrão) e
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
  IconeComentario,
  IconeDocumento,
  IconeEnviarArquivo,
  IconeLink,
  IconeLocal,
  IconeMais,
  IconeMediaGeral,
  IconeRemover,
  IconeVer,
  IconeVisto,
} from "../../ui/icones";
import { CampoDeData } from "../portal/CampoDeData";
import { iniciaisDaEmpresa } from "./CartaoDaPublicacao";
import {
  LIMITES,
  erroDoArquivo,
  mensagemDoErro,
  motivoParaNaoPublicar,
  tamanhoLegivel,
  tipoDoArquivo,
} from "./regrasDoMural";

const ACEITOS =
  ".png,.jpg,.jpeg,.webp,.gif,.mp4,.m4v,.webm,.mov,.pdf,image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm,video/quicktime,application/pdf";

/** M-09 — a legenda da chave "Avisar o time por e-mail". */
export function legendaDoAviso(alcance: { comConta: number } | null): string {
  if (!alcance) return "Quem tem conta no Portal recebe a prévia por e-mail.";
  if (alcance.comConta === 0)
    return "Ninguém do time tem conta no Portal ainda.";
  return `${plural(
    alcance.comConta,
    "pessoa com conta no Portal recebe",
    "pessoas com conta no Portal recebem",
  )} a prévia por e-mail.`;
}

/** V-01 — cada botão do rodapé abre o seletor já no tipo dele. */
const ACEITOS_POR_TIPO = {
  imagem:
    ".png,.jpg,.jpeg,.webp,.gif,image/png,image/jpeg,image/webp,image/gif",
  video: ".mp4,.m4v,.webm,.mov,video/mp4,video/webm,video/quicktime",
  pdf: ".pdf,application/pdf",
} as const;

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
  const [pedirLeitura, setPedirLeitura] = useState(false);
  const [prazoLeitura, setPrazoLeitura] = useState("");
  const [avisar, setAvisar] = useState(true);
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
  const [alcance, setAlcance] = useState<{
    comConta: number;
    foraDaCota: number;
  } | null>(null);
  const comConta = alcance?.comConta ?? null;
  const [publicando, setPublicando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const envio = useRef<{ cancelar: () => void } | null>(null);
  const arquivoRef = useRef<HTMLInputElement | null>(null);
  const textoRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!aberto || comConta !== null) return;
    cliente.alcance().then(
      (a) => setAlcance(a),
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
    setPedirLeitura(false);
    setPrazoLeitura("");
    setAvisar(true);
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
    if (comFoto) {
      setTimeout(() => {
        const input = arquivoRef.current;
        if (!input) return;
        input.accept = ACEITOS_POR_TIPO.imagem;
        input.click();
      }, 0);
    } else setTimeout(() => textoRef.current?.focus(), 0);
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
          : mensagemDoErro(
              falha,
              "Não foi possível enviar o arquivo.",
              tipoDoArquivo(arquivo.name) ?? undefined,
            ),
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
            avisar,
            pedirLeitura,
            ...(pedirLeitura && dataDigitadaParaIso(prazoLeitura)
              ? { prazoLeitura: dataDigitadaParaIso(prazoLeitura)! }
              : {}),
            ...(anexo ? { anexoId: anexo.id } : {}),
          }
        : tipo === "evento"
          ? {
              tipo,
              texto,
              avisar,
              nome,
              data: dataDigitadaParaIso(data) ?? "",
              inicio,
              ...(termino ? { termino } : {}),
              formato,
              local,
            }
          : {
              tipo,
              avisar,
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
          ? `${base} ${plural(r.avisados, "pessoa recebe", "pessoas recebem")} a prévia por e-mail.`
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
  const idDoMotivo = "mural-compositor-motivo";

  function escolherTipoDeArquivo(t: "imagem" | "video" | "pdf") {
    const input = arquivoRef.current;
    if (!input) return;
    input.accept = ACEITOS_POR_TIPO[t];
    input.click();
  }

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
          <div className="mural-compositor__atalhos">
            <button
              type="button"
              className="mural-compositor__atalho mural-compositor__atalho--foto"
              onClick={() => abrir("comunicado", true)}
            >
              <IconeEnviarArquivo tamanho={16} />
              Foto
            </button>
            <button
              type="button"
              className="mural-compositor__atalho mural-compositor__atalho--evento"
              onClick={() => abrir("evento")}
            >
              <IconeCalendario tamanho={16} />
              Evento
            </button>
            <button
              type="button"
              className="mural-compositor__atalho mural-compositor__atalho--enquete"
              onClick={() => abrir("enquete")}
            >
              <IconeMediaGeral tamanho={16} />
              Enquete
            </button>
          </div>
        </div>
      </section>
    );
  }

  const longo = [...texto].length > LIMITES.texto;
  const campoDeTexto = (
    <>
      <label className="mural-rotulo">
        <span className="mural-so-leitor">Texto da publicação</span>
        <textarea
          ref={textoRef}
          className="mural-campo mural-campo--sem-borda"
          rows={tipo === "comunicado" ? 5 : 2}
          value={texto}
          placeholder={
            tipo === "comunicado"
              ? "Escreva o comunicado. Use **negrito** para destacar."
              : "Conte do que se trata o evento (opcional)"
          }
          onChange={(e) => setTexto(e.target.value)}
        />
      </label>
      {longo ? (
        <p className="mural__erro" role="alert">
          O texto passa de 5000 caracteres.
        </p>
      ) : null}
    </>
  );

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
              ["comunicado", "Comunicado", IconeComentario],
              ["evento", "Evento", IconeCalendario],
              ["enquete", "Enquete", IconeMediaGeral],
            ] as const
          ).map(([t, rotulo, Icone]) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={tipo === t}
              onClick={() => trocarTipo(t)}
            >
              <Icone tamanho={16} />
              {rotulo}
            </button>
          ))}
        </div>
      </div>

      {tipo === "comunicado" ? (
        <>
          <input
            className="mural-campo mural-campo--titulo"
            aria-label="Título (opcional)"
            placeholder="Título (opcional)"
            value={titulo}
            maxLength={LIMITES.titulo}
            onChange={(e) => setTitulo(e.target.value)}
          />
          {campoDeTexto}
        </>
      ) : null}

      {tipo === "evento" ? (
        <>
          {campoDeTexto}
          <div className="mural-painel">
            <label className="mural-rotulo">
              Nome do evento
              <input
                className="mural-campo"
                value={nome}
                maxLength={LIMITES.nomeDoEvento}
                placeholder="Treinamento de boas práticas"
                onChange={(e) => setNome(e.target.value)}
              />
            </label>
            <div className="mural-grade">
              <CampoDeData
                id="mural-evento-data"
                rotulo="Data"
                valor={data}
                onMudar={setData}
              />
              <label className="mural-rotulo">
                Início
                <input
                  className="mural-campo"
                  type="time"
                  aria-label="Início"
                  value={inicio}
                  onChange={(e) => setInicio(e.target.value)}
                />
              </label>
              <label className="mural-rotulo">
                Término
                <input
                  className="mural-campo"
                  type="time"
                  aria-label="Término"
                  value={termino}
                  onChange={(e) => setTermino(e.target.value)}
                />
              </label>
            </div>
            <div className="mural-local">
              <label className="mural-rotulo mural-local__campo">
                {formato === "local" ? "Local" : "Detalhe (opcional)"}
                <input
                  className="mural-campo"
                  value={local}
                  maxLength={LIMITES.local}
                  placeholder={
                    formato === "local" ? "Sala de reuniões" : "link no dia"
                  }
                  onChange={(e) => setLocal(e.target.value)}
                />
              </label>
              <div className="mural-rotulo">
                <span id="mural-evento-formato">Formato</span>
                <div
                  className="mural-segmentos mural-segmentos--compacto"
                  role="radiogroup"
                  aria-labelledby="mural-evento-formato"
                >
                  {(
                    [
                      ["local", "Local", IconeLocal],
                      ["online", "Online", IconeLink],
                    ] as const
                  ).map(([f, rotulo, Icone]) => (
                    <button
                      key={f}
                      type="button"
                      role="radio"
                      aria-checked={formato === f}
                      onClick={() => setFormato(f)}
                    >
                      <Icone tamanho={14} />
                      {rotulo}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </>
      ) : null}

      {tipo === "enquete" ? (
        <>
          <textarea
            ref={textoRef}
            className="mural-campo mural-campo--sem-borda mural-campo--titulo"
            aria-label="Pergunta da enquete"
            placeholder="Qual é a pergunta?"
            rows={2}
            value={pergunta}
            maxLength={LIMITES.pergunta}
            onChange={(e) => setPergunta(e.target.value)}
          />
          <div className="mural-opcoes">
            {opcoes.map((o, i) => (
              <div key={i} className="mural-opcoes__linha">
                <span
                  className={
                    multipla
                      ? "mural-opcoes__marcador mural-opcoes__marcador--quadrado"
                      : "mural-opcoes__marcador"
                  }
                  aria-hidden="true"
                />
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
                className="mural-link mural-opcoes__adicionar"
                onClick={() =>
                  // V-07 — o limite vale também com cliques rápidos: a
                  // conta parte da lista atual, não da que a tela mostrou.
                  setOpcoes((lista) =>
                    lista.length >= LIMITES.opcoesMaximo
                      ? lista
                      : [...lista, ""],
                  )
                }
              >
                <IconeMais tamanho={14} /> Adicionar opção
              </button>
            ) : null}
          </div>
          <div className="mural-pilulas mural-pilulas--linha">
            <button
              type="button"
              className="mural-pilula"
              aria-pressed={multipla}
              onClick={() => setMultipla((v) => !v)}
            >
              {multipla ? <IconeVisto tamanho={14} /> : null}
              Várias respostas
            </button>
            <button
              type="button"
              className="mural-pilula"
              aria-pressed={anonima}
              onClick={() => setAnonima((v) => !v)}
            >
              {anonima ? <IconeVisto tamanho={14} /> : null}
              {anonima ? "Voto anônimo" : "Voto identificado"}
            </button>
            <span className="mural-pilulas__divisa" aria-hidden="true" />
            <div
              className="mural-pilulas"
              role="radiogroup"
              aria-labelledby="mural-enquete-prazo"
            >
              <span id="mural-enquete-prazo" className="mural-nota">
                Encerra em
              </span>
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
          </div>
        </>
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
          ) : null}
          <label
            className={
              pedirLeitura ? "mural-chave mural-chave--ligada" : "mural-chave"
            }
          >
            <input
              type="checkbox"
              role="switch"
              checked={pedirLeitura}
              onChange={(e) => setPedirLeitura(e.target.checked)}
            />
            <span className="mural-chave__texto">
              <strong>Pedir confirmação de leitura</strong>
              <span className="mural-nota">
                Cada pessoa do público confirma com “Li e estou ciente”.
              </span>
            </span>
          </label>
          {pedirLeitura ? (
            <CampoDeData
              id="mural-leitura-prazo"
              rotulo="Prazo (opcional)"
              valor={prazoLeitura}
              onMudar={setPrazoLeitura}
            />
          ) : null}
        </>
      ) : null}

      <label className="mural-chave">
        <input
          type="checkbox"
          role="switch"
          checked={avisar}
          onChange={(e) => setAvisar(e.target.checked)}
        />
        <span className="mural-chave__texto">
          <strong>Avisar o time por e-mail</strong>
          <span className="mural-nota">{legendaDoAviso(alcance)}</span>
          {avisar && alcance && alcance.foraDaCota > 0 ? (
            <span className="mural-nota mural-nota--atencao">
              {`A cota de e-mails de hoje não alcança todos: ${plural(alcance.foraDaCota, "pessoa fica", "pessoas ficam")} sem o aviso agora. A publicação sai mesmo assim.`}
            </span>
          ) : null}
        </span>
      </label>

      {erro ? (
        <p className="mural__erro" role="alert">
          {erro}
        </p>
      ) : null}

      <div className="mural-compositor__rodape">
        {tipo === "comunicado" ? (
          <div className="mural-compositor__anexos">
            <button
              type="button"
              className="mural-compositor__atalho mural-compositor__atalho--foto"
              title="Foto até 10 MB"
              disabled={progresso !== null}
              onClick={() => escolherTipoDeArquivo("imagem")}
            >
              <IconeEnviarArquivo tamanho={16} />
              Foto
            </button>
            <button
              type="button"
              className="mural-compositor__atalho mural-compositor__atalho--video"
              title="Vídeo até 100 MB"
              disabled={progresso !== null}
              onClick={() => escolherTipoDeArquivo("video")}
            >
              <IconeVer tamanho={16} />
              Vídeo
            </button>
            <button
              type="button"
              className="mural-compositor__atalho mural-compositor__atalho--pdf"
              title="PDF até 20 MB"
              disabled={progresso !== null}
              onClick={() => escolherTipoDeArquivo("pdf")}
            >
              <IconeDocumento tamanho={16} />
              PDF
            </button>
          </div>
        ) : null}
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
          {...(motivo ? { "aria-describedby": idDoMotivo } : {})}
          onClick={() => void publicar()}
          aria-busy={publicando}
        >
          {publicando ? "Publicando…" : "Publicar"}
        </Button>
        {motivo ? (
          <span id={idDoMotivo} className="mural-so-leitor">
            {motivo}
          </span>
        ) : null}
      </div>
    </section>
  );
}

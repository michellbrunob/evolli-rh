/**
 * T232 — R-15: a seção "Roteiro de entrevista" da ficha, com as perguntas
 * próprias do RH (sem IA): criar, editar, apagar (com Desfazer), o que
 * verificar, bom sinal e alerta escritos pelo RH, a anotação da resposta
 * salva sozinha, copiar o roteiro e baixar em PDF.
 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { Button, IconButton, ListaDeEscolha } from "../../ui";
import {
  IconeBaixarArquivo,
  IconeComentario,
  IconeCopiar,
  IconeEditar,
  IconeInformacao,
  IconeRemover,
} from "../../ui/icones";
import type {
  BlocoDoRoteiro,
  ClienteDoRecrutamento,
  DadosDaPergunta,
  PerguntaDoRoteiro,
} from "../../api/recrutamentoClient";
import { baixarArquivo, nomeDoArquivo } from "../dashboard/exportacao";
import { useAvisar } from "../pesquisas/avisos";
import { plural } from "../../format/plural";
import { dataCurta } from "./regrasDoRecrutamento";
import {
  BLOCOS_DO_ROTEIRO,
  errosDaPergunta,
  LIMITES_DA_PERGUNTA,
  pdfDoRoteiro,
  sinaisLimpos,
  textoDoRoteiro,
  TITULO_DO_BLOCO,
} from "./regrasDoRoteiro";

type Edicao =
  | { modo: "nova"; bloco: BlocoDoRoteiro }
  | { modo: "editar"; pergunta: PerguntaDoRoteiro };

export function RoteiroDaEntrevista({
  cliente,
  candidaturaId,
  nome,
  vaga,
  perguntas,
  onMudou,
}: {
  readonly cliente: ClienteDoRecrutamento;
  readonly candidaturaId: string;
  readonly nome: string;
  readonly vaga: string;
  /** `null` enquanto carrega. */
  readonly perguntas: readonly PerguntaDoRoteiro[] | null;
  readonly onMudou: () => void;
}) {
  const avisar = useAvisar();
  const [edicao, setEdicao] = useState<Edicao | null>(null);

  async function salvar(d: DadosDaPergunta) {
    try {
      if (edicao?.modo === "editar") {
        await cliente.editarPergunta(edicao.pergunta.id, d);
        avisar("Pergunta atualizada");
      } else {
        await cliente.criarPergunta(candidaturaId, d);
        avisar("Pergunta criada", {
          texto: `Entra no PDF no bloco ${TITULO_DO_BLOCO[d.bloco]}.`,
        });
      }
    } catch (e) {
      avisar("Não foi possível salvar a pergunta. Tente de novo.", {
        tom: "erro",
      });
      throw e;
    }
    setEdicao(null);
    onMudou();
  }

  async function apagar(p: PerguntaDoRoteiro) {
    try {
      await cliente.arquivarPergunta(p.id);
      onMudou();
      avisar("Pergunta apagada", {
        acao: {
          rotulo: "Desfazer",
          onClick: () => {
            cliente
              .restaurarPergunta(p.id)
              .then(onMudou)
              .catch(() => avisar("Não deu para desfazer.", { tom: "erro" }));
          },
        },
      });
    } catch {
      avisar("Não foi possível apagar. Tente de novo.", { tom: "erro" });
    }
  }

  const lista = perguntas ?? [];

  async function copiar() {
    try {
      await navigator.clipboard.writeText(textoDoRoteiro(nome, vaga, lista));
      avisar("Roteiro copiado");
    } catch {
      avisar('Não deu para copiar. Use "Baixar PDF".', { tom: "erro" });
    }
  }

  function baixar() {
    baixarArquivo(
      pdfDoRoteiro(nome, vaga, lista),
      nomeDoArquivo(["roteiro", nome], "pdf"),
      "application/pdf",
    );
    avisar("Roteiro baixado");
  }

  return (
    <div className="recrut-ficha__duas-colunas">
      <div className="recrut">
        <section className="recrut__secao" aria-labelledby="ficha-roteiro">
          <div className="recrut__cabecalho">
            <div className="recrut-ficha__titulo-com-icone">
              <IconeComentario tamanho={20} />
              <div>
                <h2 id="ficha-roteiro">Roteiro de entrevista</h2>
                <p className="recrut__mudo" style={{ margin: 0 }}>
                  Perguntas para a entrevista, com o que verificar e o que
                  observar na resposta.
                </p>
              </div>
            </div>
            {lista.length > 0 ? (
              <div className="recrut__acoes">
                <Button variant="secondary" onClick={() => void copiar()}>
                  <IconeCopiar tamanho={16} />
                  Copiar roteiro
                </Button>
                <Button variant="secondary" onClick={baixar}>
                  <IconeBaixarArquivo tamanho={16} />
                  Baixar PDF
                </Button>
              </div>
            ) : null}
          </div>
        </section>

        <section
          className="recrut__secao"
          aria-labelledby="ficha-suas-perguntas"
        >
          <div>
            <h3 id="ficha-suas-perguntas" className="recrut-ficha__subtitulo">
              Suas perguntas{" "}
              <span className="recrut__mudo">· criadas pelo RH</span>
            </h3>
            <p className="recrut__contador" style={{ margin: 0 }}>
              {perguntas === null
                ? "Carregando…"
                : lista.length === 0
                  ? "Ainda sem perguntas"
                  : plural(lista.length, "pergunta", "perguntas")}
            </p>
          </div>
          {lista.length === 0 && perguntas !== null && !edicao ? (
            <p className="recrut__mudo" style={{ margin: 0 }}>
              Nenhuma pergunta sua ainda.
            </p>
          ) : null}
          <ol className="recrut-ficha__perguntas">
            {lista.map((p, i) =>
              edicao?.modo === "editar" && edicao.pergunta.id === p.id ? (
                <li key={p.id}>
                  <FormularioDaPergunta
                    inicial={p}
                    onCancelar={() => setEdicao(null)}
                    onSalvar={salvar}
                  />
                </li>
              ) : (
                <li key={p.id} className="recrut-ficha__pergunta">
                  <span className="recrut-ficha__numero" aria-hidden="true">
                    {i + 1}
                  </span>
                  <div className="recrut">
                    <div className="recrut__cabecalho">
                      <p className="recrut-ficha__texto-pergunta">
                        {p.pergunta}
                      </p>
                      <span className="recrut__acoes">
                        <IconButton
                          label="Editar pergunta"
                          icon={<IconeEditar tamanho={16} />}
                          variant="subtle"
                          onClick={() =>
                            setEdicao({ modo: "editar", pergunta: p })
                          }
                        />
                        <IconButton
                          label="Apagar pergunta"
                          icon={<IconeRemover tamanho={16} />}
                          variant="subtle"
                          onClick={() => void apagar(p)}
                        />
                      </span>
                    </div>
                    <div className="recrut__card-meta">
                      <span>
                        Criada por {p.criadoPorNome ?? "RH"} ·{" "}
                        {dataCurta(p.criadoEm)}
                      </span>
                      {p.verifica ? <span>Verifica: {p.verifica}</span> : null}
                      <span>{TITULO_DO_BLOCO[p.bloco]}</span>
                    </div>
                    <Sinais bom={p.bomSinal} alerta={p.alerta} />
                    <AnotacaoDaResposta
                      valor={p.anotacao ?? ""}
                      onSalvar={(t) => cliente.anotarPergunta(p.id, t)}
                    />
                  </div>
                </li>
              ),
            )}
          </ol>
          {edicao?.modo === "nova" ? (
            <FormularioDaPergunta
              inicial={{ bloco: edicao.bloco }}
              onCancelar={() => setEdicao(null)}
              onSalvar={salvar}
            />
          ) : perguntas !== null ? (
            <button
              type="button"
              className="recrut-ficha__criar"
              onClick={() => setEdicao({ modo: "nova", bloco: "pontos" })}
            >
              <strong>+ Criar pergunta</strong>
              <span className="recrut__mudo">
                · escreva do seu jeito, com o que observar na resposta
              </span>
            </button>
          ) : null}
        </section>
      </div>
      <aside className="recrut">
        <p className="recrut__alerta recrut-ficha__aviso-legal">
          <IconeInformacao tamanho={16} />
          <span>
            Não pergunte sobre idade, estado civil, filhos, gravidez, religião
            ou saúde. A Lei 9.029/95 proíbe esse tipo de discriminação na
            contratação.
          </span>
        </p>
      </aside>
    </div>
  );
}

function Sinais({
  bom,
  alerta,
}: {
  readonly bom: readonly string[];
  readonly alerta: readonly string[];
}) {
  if (bom.length === 0 && alerta.length === 0) return null;
  return (
    <div className="recrut-ficha__sinais">
      {[
        { titulo: "Bom sinal", itens: bom, marca: "+" },
        { titulo: "Alerta", itens: alerta, marca: "−" },
      ].map((g) => (
        <div key={g.titulo}>
          <strong className="recrut__contador">{g.titulo}</strong>
          {g.itens.length === 0 ? (
            <p className="recrut__mudo" style={{ margin: 0 }}>
              Nada específico
            </p>
          ) : (
            <ul>
              {g.itens.map((s, i) => (
                <li key={i}>
                  <span aria-hidden="true">{g.marca}</span> {s}
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </div>
  );
}

/** A anotação da resposta: salva sozinha (pausa ao digitar ou ao sair). */
export function AnotacaoDaResposta({
  valor,
  onSalvar,
}: {
  readonly valor: string;
  readonly onSalvar: (texto: string) => Promise<unknown>;
}) {
  const [texto, setTexto] = useState(valor);
  const [estado, setEstado] = useState<
    "parado" | "salvando" | "salvo" | "erro"
  >("parado");
  const salvo = useRef(valor);
  const atual = useRef(valor);
  const espera = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  atual.current = texto;

  const salvar = useCallback(async () => {
    clearTimeout(espera.current);
    const t = atual.current;
    if (t === salvo.current) return;
    setEstado("salvando");
    try {
      await onSalvar(t);
      salvo.current = t;
      setEstado("salvo");
    } catch {
      setEstado("erro");
    }
  }, [onSalvar]);

  useEffect(() => {
    if (estado !== "salvo") return;
    const t = setTimeout(() => setEstado("parado"), 1800);
    return () => clearTimeout(t);
  }, [estado]);
  useEffect(() => () => clearTimeout(espera.current), []);

  return (
    <div className="recrut-ficha__anotacao">
      <IconeEditar tamanho={16} />
      <textarea
        className="recrut__campo-texto"
        aria-label="Anotação da resposta"
        rows={1}
        maxLength={LIMITES_DA_PERGUNTA.anotacao}
        placeholder="Anotar a resposta durante a entrevista…"
        value={texto}
        onChange={(e) => {
          setTexto(e.target.value);
          if (estado === "erro") setEstado("parado");
          clearTimeout(espera.current);
          espera.current = setTimeout(() => void salvar(), 900);
        }}
        onBlur={() => void salvar()}
      />
      <span className="recrut__contador" aria-live="polite">
        {estado === "salvando" ? (
          "Salvando…"
        ) : estado === "salvo" ? (
          "Salvo"
        ) : estado === "erro" ? (
          <Button variant="subtle" onClick={() => void salvar()}>
            Não salvou · tentar de novo
          </Button>
        ) : null}
      </span>
    </div>
  );
}

function ListaDeSinais({
  titulo,
  itens,
  onMudar,
}: {
  readonly titulo: string;
  readonly itens: readonly string[];
  readonly onMudar: (itens: string[]) => void;
}) {
  return (
    <fieldset className="recrut-ficha__lista-sinais">
      <legend className="recrut__contador">{titulo}</legend>
      {itens.map((s, i) => (
        <div key={i} className="recrut__acoes">
          <input
            className="recrut__campo-texto"
            aria-label={`${titulo} ${i + 1}`}
            value={s}
            maxLength={LIMITES_DA_PERGUNTA.sinal}
            onChange={(e) =>
              onMudar(itens.map((x, j) => (j === i ? e.target.value : x)))
            }
          />
          <IconButton
            label={`Apagar ${titulo.toLowerCase()} ${i + 1}`}
            icon={<IconeRemover tamanho={16} />}
            variant="subtle"
            onClick={() => onMudar(itens.filter((_, j) => j !== i))}
          />
        </div>
      ))}
      {itens.length < LIMITES_DA_PERGUNTA.sinais ? (
        <div>
          <Button variant="subtle" onClick={() => onMudar([...itens, ""])}>
            + Adicionar
          </Button>
        </div>
      ) : null}
    </fieldset>
  );
}

export function FormularioDaPergunta({
  inicial,
  onCancelar,
  onSalvar,
}: {
  readonly inicial: Partial<PerguntaDoRoteiro> & { bloco: BlocoDoRoteiro };
  readonly onCancelar: () => void;
  readonly onSalvar: (d: DadosDaPergunta) => Promise<void>;
}) {
  const editando = !!inicial.pergunta;
  const [d, setD] = useState<DadosDaPergunta>({
    bloco: inicial.bloco,
    pergunta: inicial.pergunta ?? "",
    verifica: inicial.verifica ?? "",
    bomSinal: [...(inicial.bomSinal ?? [])],
    alerta: [...(inicial.alerta ?? [])],
  });
  const [tentou, setTentou] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const campo = useRef<HTMLTextAreaElement>(null);
  useEffect(() => campo.current?.focus(), []);
  const erros = errosDaPergunta(d);
  const mostrar = tentou ? erros : {};

  async function salvar() {
    setTentou(true);
    if (Object.keys(erros).length > 0 || ocupado) {
      campo.current?.focus();
      return;
    }
    setOcupado(true);
    try {
      await onSalvar({
        ...d,
        pergunta: d.pergunta.trim(),
        verifica: d.verifica.trim(),
        bomSinal: sinaisLimpos(d.bomSinal),
        alerta: sinaisLimpos(d.alerta),
      });
    } catch {
      setOcupado(false);
    }
  }

  function teclas(e: KeyboardEvent) {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      void salvar();
    } else if (e.key === "Escape" && !ocupado) {
      e.preventDefault();
      onCancelar();
    }
  }

  return (
    <div
      className="recrut__secao recrut-ficha__formulario"
      role="group"
      aria-label={editando ? "Editar pergunta" : "Nova pergunta"}
      onKeyDown={teclas}
    >
      <div className="recrut__cabecalho">
        <h3 className="recrut-ficha__subtitulo">
          {editando ? "Editar pergunta" : "Nova pergunta"}
        </h3>
        <span className="recrut__contador">Só você e o RH da empresa veem</span>
      </div>
      <label className="recrut__campo">
        <span>Pergunta</span>
        <textarea
          ref={campo}
          className="recrut__campo-texto"
          rows={2}
          maxLength={LIMITES_DA_PERGUNTA.pergunta}
          placeholder="Ex.: Como você lida com prazos que mudam no meio do projeto?"
          value={d.pergunta}
          aria-invalid={mostrar.pergunta ? true : undefined}
          onChange={(e) => setD({ ...d, pergunta: e.target.value })}
        />
        {mostrar.pergunta ? (
          <span className="recrut__erro" role="alert">
            {mostrar.pergunta}
          </span>
        ) : d.pergunta.length > 400 ? (
          <span className="recrut__contador">{d.pergunta.length}/500</span>
        ) : null}
      </label>
      <div className="recrut-ficha__grade-2">
        <label className="recrut__campo">
          <span>Bloco</span>
          <ListaDeEscolha
            aria-label="Bloco"
            opcoes={BLOCOS_DO_ROTEIRO.map((b) => ({
              valor: b.chave,
              rotulo: b.titulo,
              descricao: b.dica,
            }))}
            valor={d.bloco}
            onMudar={(b) => setD({ ...d, bloco: b as BlocoDoRoteiro })}
          />
        </label>
        <label className="recrut__campo">
          <span>
            O que quer verificar <span className="recrut__mudo">opcional</span>
          </span>
          <input
            className="recrut__campo-texto"
            maxLength={LIMITES_DA_PERGUNTA.verifica}
            placeholder="Ex.: Organização e prioridades"
            value={d.verifica}
            onChange={(e) => setD({ ...d, verifica: e.target.value })}
          />
        </label>
      </div>
      <div className="recrut-ficha__grade-2">
        <ListaDeSinais
          titulo="Bom sinal"
          itens={d.bomSinal}
          onMudar={(bomSinal) => setD({ ...d, bomSinal })}
        />
        <ListaDeSinais
          titulo="Alerta"
          itens={d.alerta}
          onMudar={(alerta) => setD({ ...d, alerta })}
        />
      </div>
      {mostrar.sinais ? (
        <p className="recrut__erro" role="alert">
          {mostrar.sinais}
        </p>
      ) : null}
      <div className="recrut__acoes recrut-ficha__rodape-formulario">
        <span className="recrut__contador">
          Ctrl + Enter salva · Esc cancela
        </span>
        <Button variant="secondary" onClick={onCancelar} disabled={ocupado}>
          Cancelar
        </Button>
        <Button
          variant="primary"
          onClick={() => void salvar()}
          disabled={ocupado}
          aria-busy={ocupado}
        >
          {ocupado
            ? "Salvando…"
            : editando
              ? "Salvar alterações"
              : "Salvar pergunta"}
        </Button>
      </div>
    </div>
  );
}

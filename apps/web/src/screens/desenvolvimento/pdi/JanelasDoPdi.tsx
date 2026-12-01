/**
 * T218 — as janelas das ações do PDI: editar os dados (título, descrição,
 * foco, gestor, período e cadência), trocar o gestor, duplicar para outra
 * pessoa, pausar (motivo obrigatório e retomada prevista opcional), concluir
 * (resultado de cada ponto, aprendizados e o próximo PDI), cancelar e as
 * confirmações simples (retomar, arquivar, excluir rascunho, remover).
 */
import { useEffect, useId, useState, type ReactNode } from "react";
import type {
  CadenciaPdi,
  FocoPdi,
  MotivoDeCancelamento,
  PdiDetalhe,
  ResultadoPonto,
} from "../../../api/pdiClient";
import { Button } from "../../../components/Button";
import { FormActions } from "../../../components/FormActions";
import { plural } from "../../../format/plural";
import { Dialog } from "../../../ui/Dialog";
import { ListaDeEscolha } from "../../../ui/ListaDeEscolha";
import { IconeAviso, IconeInformacao } from "../../../ui/icones";
import {
  FOCOS,
  FOCOS_COM_CARGO,
  LIMITES,
  ROTULO_DA_CADENCIA,
  ROTULO_DO_FOCO,
  ROTULO_DO_RESULTADO,
  duracaoDoIntervalo,
  primeiroNome,
} from "./regrasDoPdi";
import type { PessoaDaLista } from "./servicoDoPdi";
import { EditorDeTexto } from "./TextoFormatado";
import { EscolhaComBusca } from "./EscolhaComBusca";

const RESULTADOS: readonly ResultadoPonto[] = [
  "atingido",
  "parcial",
  "nao_atingido",
];

/** Confirmação simples (retomar, arquivar, excluir, remover). */
export function JanelaDeConfirmacao({
  aberto,
  titulo,
  descricao,
  rotulo,
  destrutiva = false,
  ocupado,
  onConfirmar,
  onFechar,
  children,
}: {
  readonly aberto: boolean;
  readonly titulo: string;
  readonly descricao: string;
  readonly rotulo: string;
  readonly destrutiva?: boolean;
  readonly ocupado: boolean;
  readonly onConfirmar: () => void;
  readonly onFechar: () => void;
  readonly children?: ReactNode;
}) {
  return (
    <Dialog
      aberto={aberto}
      titulo={titulo}
      descricao={descricao}
      onFechar={onFechar}
      bloqueado={ocupado}
      destrutiva={destrutiva}
      {...(destrutiva ? { papel: "alertdialog" as const } : {})}
      rodape={
        <FormActions>
          <Button
            type="button"
            variant="secondary"
            data-acao-segura
            onClick={onFechar}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            variant="primary"
            disabled={ocupado}
            onClick={onConfirmar}
          >
            {rotulo}
          </Button>
        </FormActions>
      }
    >
      {children ?? <span />}
    </Dialog>
  );
}

export type TipoDaPausa = "afastamento" | "licenca" | "outro";

const TIPOS_DA_PAUSA: readonly { valor: TipoDaPausa; rotulo: string }[] = [
  { valor: "afastamento", rotulo: "Afastamento" },
  { valor: "licenca", rotulo: "Licença" },
  { valor: "outro", rotulo: "Outro motivo" },
];

/** O texto gravado: o motivo escolhido e, se houver, a observação. */
export function textoDoMotivoDaPausa(tipo: TipoDaPausa, obs: string): string {
  const rotulo = TIPOS_DA_PAUSA.find((t) => t.valor === tipo)!.rotulo;
  const t = obs.trim();
  return t ? `${rotulo} — ${t}` : rotulo;
}

export function JanelaDePausar({
  aberto,
  hoje,
  ocupado,
  titulo = "Pausar PDI",
  nota,
  onConfirmar,
  onFechar,
}: {
  readonly aberto: boolean;
  readonly hoje: string;
  readonly ocupado: boolean;
  /** Na seleção em massa: "Pausar 2 PDIs" (título e botão). */
  readonly titulo?: string;
  /** Na seleção em massa: quem fica de fora do lote. */
  readonly nota?: string | null;
  readonly onConfirmar: (motivo: string, retomada: string | null) => void;
  readonly onFechar: () => void;
}) {
  const id = useId();
  // Rodada final T222 (item 4): o motivo é uma escolha (Afastamento,
  // Licença, Outro motivo); a observação é obrigatória em "Outro motivo".
  const [tipo, setTipo] = useState<TipoDaPausa | null>(null);
  const [motivo, setMotivo] = useState("");
  const [retomada, setRetomada] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [erroTipo, setErroTipo] = useState<string | null>(null);
  useEffect(() => {
    if (aberto) {
      setTipo(null);
      setMotivo("");
      setRetomada("");
      setErro(null);
      setErroTipo(null);
    }
  }, [aberto]);
  const [erroRetomada, setErroRetomada] = useState<string | null>(null);
  useEffect(() => {
    if (aberto) setErroRetomada(null);
  }, [aberto]);
  const confirmar = () => {
    // O erro fica sob o campo, que recebe o foco (P1-05).
    if (!tipo) {
      setErroTipo("Escolha o motivo da pausa.");
      document.getElementById(`${id}-tipo-afastamento`)?.focus();
      return;
    }
    if (tipo === "outro" && !motivo.trim()) {
      setErro("Descreva o outro motivo.");
      document.getElementById(`${id}-motivo`)?.focus();
      return;
    }
    if (retomada && retomada < hoje) {
      setErroRetomada("A retomada prevista precisa ser hoje ou depois.");
      document.getElementById(`${id}-retomada`)?.focus();
      return;
    }
    onConfirmar(textoDoMotivoDaPausa(tipo, motivo), retomada || null);
  };
  return (
    <Dialog
      aberto={aberto}
      titulo={titulo}
      descricao="Com o PDI pausado, os prazos e os lembretes param. Entregas, conversas, comentários e anexos continuam."
      onFechar={onFechar}
      bloqueado={ocupado}
      alterado={tipo !== null || motivo.trim() !== ""}
      rodape={
        <FormActions>
          <Button type="button" variant="secondary" onClick={onFechar}>
            Cancelar
          </Button>
          <Button
            type="button"
            variant="primary"
            disabled={ocupado}
            onClick={confirmar}
          >
            {titulo}
          </Button>
        </FormActions>
      }
    >
      {nota ? <p className="pdi-janela-nota">{nota}</p> : null}
      <div className="pdi-janela-campos">
        <fieldset
          className="pdi-campo-grupo"
          aria-describedby={erroTipo ? `${id}-tipo-erro` : undefined}
        >
          <legend className="pdi-rotulo">Motivo</legend>
          {TIPOS_DA_PAUSA.map((t) => (
            <label key={t.valor} className="pdi-opcao-linha">
              <input
                id={`${id}-tipo-${t.valor}`}
                type="radio"
                name={`${id}-tipo`}
                checked={tipo === t.valor}
                onChange={() => {
                  setTipo(t.valor);
                  setErroTipo(null);
                  setErro(null);
                }}
              />
              {t.rotulo}
            </label>
          ))}
          {erroTipo ? (
            <p id={`${id}-tipo-erro`} className="pdi-erro" role="alert">
              {erroTipo}
            </p>
          ) : null}
        </fieldset>
        <div className="pdi-campo-grupo">
          <label htmlFor={`${id}-motivo`} className="pdi-rotulo">
            Observação{" "}
            {tipo === "outro" ? null : (
              <span className="pdi-opcional">opcional</span>
            )}
          </label>
          <textarea
            id={`${id}-motivo`}
            className="pdi-campo"
            rows={3}
            maxLength={LIMITES.motivo}
            value={motivo}
            placeholder={
              tipo === "outro"
                ? "Descreva o motivo da pausa"
                : "Algo a mais sobre a pausa"
            }
            aria-invalid={erro ? true : undefined}
            aria-describedby={erro ? `${id}-motivo-erro` : undefined}
            onChange={(e) => {
              setMotivo(e.target.value);
              setErro(null);
            }}
          />
          {erro ? (
            <p id={`${id}-motivo-erro`} className="pdi-erro" role="alert">
              {erro}
            </p>
          ) : null}
        </div>
        <div className="pdi-campo-grupo pdi-campo-grupo--curto">
          <label htmlFor={`${id}-retomada`} className="pdi-rotulo">
            Retomada prevista <span className="pdi-opcional">opcional</span>
          </label>
          <input
            id={`${id}-retomada`}
            type="date"
            className="pdi-campo"
            min={hoje}
            value={retomada}
            aria-invalid={erroRetomada ? true : undefined}
            aria-describedby={erroRetomada ? `${id}-retomada-erro` : undefined}
            onChange={(e) => {
              setRetomada(e.target.value);
              setErroRetomada(null);
            }}
          />
          {erroRetomada ? (
            <p id={`${id}-retomada-erro`} className="pdi-erro" role="alert">
              {erroRetomada}
            </p>
          ) : null}
        </div>
      </div>
    </Dialog>
  );
}

/** P2-09: os motivos do cancelamento, na ordem da lista. */
export const MOTIVOS_DE_CANCELAMENTO: readonly {
  valor: MotivoDeCancelamento;
  rotulo: string;
}[] = [
  { valor: "saiu_da_empresa", rotulo: "A pessoa saiu da empresa" },
  { valor: "mudou_de_cargo_ou_area", rotulo: "Mudou de cargo ou de área" },
  {
    valor: "deixou_de_fazer_sentido",
    rotulo: "O plano deixou de fazer sentido",
  },
  { valor: "substituido_por_outro_pdi", rotulo: "Substituído por outro PDI" },
  { valor: "outro", rotulo: "Outro motivo" },
];

/** "Os 2 entregáveis em aberto ficam como não entregues e…" */
export function textoDoCancelamento(
  emAberto: number,
  rascunho = false,
): string {
  // P3-09: o rascunho não tem agenda nem entregas em curso.
  if (rascunho)
    return "O rascunho fica guardado no histórico, só para leitura, e não pode mais ser ativado.";
  const guardado = "O PDI fica guardado no histórico, só para leitura.";
  if (emAberto === 0)
    return `${guardado} As conversas previstas saem da agenda.`;
  const entregaveis =
    emAberto === 1
      ? "O entregável em aberto fica como não entregue"
      : `Os ${emAberto} entregáveis em aberto ficam como não entregues`;
  return `${guardado} ${entregaveis} e as conversas previstas saem da agenda.`;
}

export function JanelaDeCancelar({
  aberto,
  tituloDoPdi,
  emAberto,
  rascunho = false,
  ocupado,
  onConfirmar,
  onFechar,
}: {
  readonly aberto: boolean;
  /** O título do PDI (aparece na pergunta). */
  readonly tituloDoPdi: string | null;
  /** P3-09: cancelar um rascunho (texto próprio, sem agenda nem entregas). */
  readonly rascunho?: boolean;
  /** Entregáveis pendentes ou para conferir (viram não entregues). */
  readonly emAberto: number;
  readonly ocupado: boolean;
  readonly onConfirmar: (e: {
    motivo: MotivoDeCancelamento;
    detalhes: string | null;
  }) => void;
  readonly onFechar: () => void;
}) {
  const id = useId();
  const [motivo, setMotivo] = useState<MotivoDeCancelamento | "">("");
  const [detalhes, setDetalhes] = useState("");
  useEffect(() => {
    if (aberto) {
      setMotivo("");
      setDetalhes("");
    }
  }, [aberto]);
  const titulo = tituloDoPdi?.trim()
    ? `Cancelar o PDI “${tituloDoPdi.trim()}”?`
    : "Cancelar este PDI?";
  return (
    <Dialog
      aberto={aberto}
      titulo={titulo}
      descricao={textoDoCancelamento(emAberto, rascunho)}
      onFechar={onFechar}
      bloqueado={ocupado}
      destrutiva
      papel="alertdialog"
      icone={<IconeAviso tamanho={20} />}
      // P3-09: a lista do motivo abre no fluxo da janela (sem recorte).
      className="pdi-janela--lista-no-fluxo"
      rodape={
        // P3-09: o rodapé fica parado à direita; a dica vai sob o motivo.
        <div className="pdi-cancelar__rodape">
          <FormActions>
            <Button
              type="button"
              variant="secondary"
              data-acao-segura
              onClick={onFechar}
            >
              Voltar
            </Button>
            <Button
              type="button"
              variant="primary"
              disabled={ocupado || motivo === ""}
              aria-describedby={motivo === "" ? `${id}-libera` : undefined}
              onClick={() => {
                if (motivo === "") return;
                onConfirmar({ motivo, detalhes: detalhes.trim() || null });
              }}
            >
              Cancelar PDI
            </Button>
          </FormActions>
        </div>
      }
    >
      <div className="pdi-campo-grupo">
        <span id={`${id}-motivo`} className="pdi-rotulo">
          Motivo <span className="pdi-obrigatorio">obrigatório</span>
        </span>
        <ListaDeEscolha
          aria-labelledby={`${id}-motivo`}
          opcoes={MOTIVOS_DE_CANCELAMENTO}
          valor={motivo}
          vazio="Escolha um motivo"
          direcao="abaixo"
          onMudar={(v) => setMotivo(v as MotivoDeCancelamento)}
        />
        {motivo === "" ? (
          <p className="pdi-ajuda" id={`${id}-libera`}>
            O botão “Cancelar PDI” libera depois de escolher o motivo.
          </p>
        ) : null}
      </div>
      <div className="pdi-campo-grupo">
        <label htmlFor={`${id}-detalhes`} className="pdi-rotulo">
          Detalhes <span className="pdi-opcional">opcional</span>
        </label>
        <textarea
          id={`${id}-detalhes`}
          className="pdi-campo"
          rows={3}
          maxLength={LIMITES.motivo - 60}
          placeholder="Em poucas palavras, o que aconteceu."
          value={detalhes}
          onChange={(e) => setDetalhes(e.target.value)}
        />
      </div>
    </Dialog>
  );
}

export function JanelaDeConcluir({
  aberto,
  pdi,
  ocupado,
  onConfirmar,
  onFechar,
}: {
  readonly aberto: boolean;
  readonly pdi: PdiDetalhe;
  readonly ocupado: boolean;
  readonly onConfirmar: (r: {
    resultados: { pontoId: string; resultado: ResultadoPonto }[];
    aprendizados: string | null;
    criarProximo: boolean;
  }) => void;
  readonly onFechar: () => void;
}) {
  const id = useId();
  const pontos = pdi.categorias.flatMap((c) =>
    c.pontos.map((p) => ({ ...p, categoria: c.nome })),
  );
  const sugestao = () =>
    Object.fromEntries(
      pontos
        .filter((p) => p.progresso > 0)
        .map((p) => [p.id, p.resultadoSugerido]),
    ) as Record<string, ResultadoPonto>;
  const [resultados, setResultados] =
    useState<Record<string, ResultadoPonto>>(sugestao);
  const [aprendizados, setAprendizados] = useState("");
  const [proximo, setProximo] = useState(true);
  const [tentou, setTentou] = useState(false);
  useEffect(() => {
    if (aberto) {
      setResultados(sugestao());
      setAprendizados("");
      setProximo(true);
      setTentou(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto]);
  const faltam = pontos.filter((p) => !resultados[p.id]).length;
  const naoAtingidos = pontos.filter(
    (p) => resultados[p.id] && resultados[p.id] !== "atingido",
  );
  const abertos = pdi.entregaveis.pendentes + pdi.entregaveis.paraConferir;
  const pessoa = primeiroNome(pdi.colaborador.nome);
  const confirmar = () => {
    setTentou(true);
    if (faltam > 0) return;
    onConfirmar({
      resultados: pontos.map((p) => ({
        pontoId: p.id,
        resultado: resultados[p.id]!,
      })),
      aprendizados: aprendizados.trim() || null,
      criarProximo: proximo && naoAtingidos.length > 0,
    });
  };
  return (
    <Dialog
      aberto={aberto}
      titulo="Concluir PDI"
      descricao={`Marque o resultado de cada ponto. Depois de concluído, o PDI fica só para leitura e continua no histórico de ${pdi.colaborador.nome}.`}
      onFechar={onFechar}
      bloqueado={ocupado}
      className="pdi-janela-larga"
      rodape={
        <FormActions>
          <Button type="button" variant="secondary" onClick={onFechar}>
            Cancelar
          </Button>
          <Button
            type="button"
            variant="primary"
            disabled={ocupado}
            onClick={confirmar}
          >
            Concluir PDI
          </Button>
        </FormActions>
      }
    >
      <dl
        className="pdi-resumo-janela"
        role="region"
        aria-label="Resumo do PDI"
      >
        <div>
          <dt>PDI</dt>
          <dd>{pdi.titulo?.trim() || "PDI sem título"}</dd>
        </div>
        <div>
          <dt>Plano</dt>
          <dd>{plural(pontos.length, "ponto", "pontos")}</dd>
        </div>
        <div>
          <dt>Entregas</dt>
          <dd>
            {`${pdi.entregaveis.concluidos} de ${plural(pdi.entregaveis.total, "entregável", "entregáveis")}`}
          </dd>
        </div>
        <div>
          <dt>Progresso</dt>
          <dd>{`${pdi.progresso}%`}</dd>
        </div>
      </dl>
      <p className="pdi-ajuda">
        <IconeInformacao tamanho={13} /> Sugerimos o resultado pelo que foi
        entregue. Confira e troque o que precisar.
      </p>
      <ul className="pdi-resultados">
        {pontos.map((p) => (
          <li key={p.id} className="pdi-resultados__item">
            <span className="pdi-numero">{p.numero}</span>
            <span className="pdi-resultados__textos">
              <span className="pdi-resultados__titulo" id={`${id}-${p.id}`}>
                {p.titulo}
              </span>
              <span className="pdi-cartao__apoio">
                {p.categoria} · {p.entregaveisConcluidos} de{" "}
                {plural(p.entregaveisTotal, "entregue", "entregues")}
              </span>
            </span>
            <span
              className={
                tentou && !resultados[p.id]
                  ? "pdi-segmentos pdi-segmentos--erro"
                  : "pdi-segmentos"
              }
              role="radiogroup"
              aria-labelledby={`${id}-${p.id}`}
            >
              {RESULTADOS.map((r) => (
                <label
                  key={r}
                  className={
                    resultados[p.id] === r
                      ? `pdi-segmento pdi-segmento--marcado pdi-resultado--${r}`
                      : `pdi-segmento pdi-resultado--${r}`
                  }
                >
                  <input
                    type="radio"
                    name={`${id}-${p.id}-r`}
                    checked={resultados[p.id] === r}
                    onChange={() => setResultados((x) => ({ ...x, [p.id]: r }))}
                  />
                  <span className="pdi-resultado__ponto" aria-hidden="true" />
                  {ROTULO_DO_RESULTADO[r]}
                </label>
              ))}
            </span>
          </li>
        ))}
      </ul>
      {tentou && faltam > 0 ? (
        <p className="pdi-erro" role="alert">
          {`Marque o resultado de todos os pontos (${faltam === 1 ? "falta 1" : `faltam ${faltam}`}).`}
        </p>
      ) : null}
      <div className="pdi-campo-grupo">
        <label htmlFor={`${id}-aprendizados`} className="pdi-rotulo">
          Aprendizados
        </label>
        <textarea
          id={`${id}-aprendizados`}
          className="pdi-campo"
          rows={3}
          maxLength={LIMITES.aprendizados}
          placeholder={`O que ${pessoa} ganhou e o que ainda precisa praticar`}
          value={aprendizados}
          onChange={(e) => setAprendizados(e.target.value)}
        />
      </div>
      <div className="pdi-proximo">
        <button
          type="button"
          role="switch"
          aria-checked={proximo}
          aria-labelledby={`${id}-proximo`}
          className="pdi-interruptor"
          disabled={naoAtingidos.length === 0}
          onClick={() => setProximo((x) => !x)}
        >
          <span className="pdi-interruptor__trilho" aria-hidden="true" />
        </button>
        <span className="pdi-proximo__textos">
          <span id={`${id}-proximo`} className="pdi-proximo__titulo">
            Criar o próximo PDI com os pontos não atingidos
          </span>
          <span className="pdi-cartao__apoio">
            {naoAtingidos.length === 0
              ? "Todos os pontos foram atingidos."
              : `${naoAtingidos.map((p) => p.titulo).join(", ")} ${naoAtingidos.length === 1 ? "vai" : "vão"} para o próximo PDI, só com os entregáveis que faltaram. O assistente abre em seguida, e o rascunho só é gravado quando você avançar.`}
          </span>
        </span>
      </div>
      {abertos > 0 ? (
        <p className="pdi-ajuda">
          <IconeInformacao tamanho={13} />{" "}
          {abertos === 1
            ? "1 entregável em aberto fica registrado como não entregue."
            : `${abertos} entregáveis em aberto ficam registrados como não entregues.`}
        </p>
      ) : null}
    </Dialog>
  );
}

export function JanelaDeDuplicar({
  aberto,
  pdi,
  buscarPessoas,
  ocupado,
  onConfirmar,
  onFechar,
}: {
  readonly aberto: boolean;
  readonly pdi: PdiDetalhe;
  /** P3-02: busca no servidor (sem teto de 100). */
  readonly buscarPessoas: (busca: string) => Promise<PessoaDaLista[]>;
  readonly ocupado: boolean;
  readonly onConfirmar: (colaboradorId: string) => void;
  readonly onFechar: () => void;
}) {
  const id = useId();
  const [pessoa, setPessoa] = useState<PessoaDaLista | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    if (aberto) {
      setPessoa(null);
      setErro(null);
    }
  }, [aberto]);
  return (
    <Dialog
      aberto={aberto}
      titulo="Duplicar para outra pessoa"
      descricao="Copia as categorias, os pontos, os entregáveis e os pesos para um rascunho novo. Prazos fixos, entregas e conversas ficam em branco."
      onFechar={onFechar}
      bloqueado={ocupado}
      className="pdi-janela--lista-no-fluxo"
      rodape={
        <FormActions>
          <Button type="button" variant="secondary" onClick={onFechar}>
            Cancelar
          </Button>
          <Button
            type="button"
            variant="primary"
            disabled={ocupado}
            onClick={() =>
              pessoa ? onConfirmar(pessoa.id) : setErro("Escolha a pessoa.")
            }
          >
            Duplicar
          </Button>
        </FormActions>
      }
    >
      <div className="pdi-campo-grupo">
        <label htmlFor={`${id}-pessoa`} className="pdi-rotulo">
          Para quem
        </label>
        <EscolhaComBusca
          id={`${id}-pessoa`}
          escolhida={pessoa}
          buscar={buscarPessoas}
          comAvatar
          excluir={[pdi.colaborador.id]}
          vazio="Escolha a pessoa"
          aria-invalid={Boolean(erro)}
          onMudar={(o) => {
            setPessoa(o);
            setErro(null);
          }}
        />
        {erro ? (
          <p className="pdi-erro">{erro}</p>
        ) : (
          <p className="pdi-ajuda">Só pessoas com vínculo ativo.</p>
        )}
      </div>
    </Dialog>
  );
}

export interface DadosEditaveis {
  titulo: string;
  descricao: string;
  foco: FocoPdi | null;
  cargoAlvoId: string;
  gestorResponsavelId: string;
  inicio: string;
  fim: string;
  cadencia: CadenciaPdi;
}

export function JanelaDeEditarDados({
  aberto,
  pdi,
  buscarPessoas,
  buscarCargos,
  somenteGestor = false,
  ocupado,
  erro,
  onConfirmar,
  onFechar,
}: {
  readonly aberto: boolean;
  readonly pdi: PdiDetalhe;
  /** P3-02: busca no servidor (sem teto de 100). */
  readonly buscarPessoas: (busca: string) => Promise<PessoaDaLista[]>;
  readonly buscarCargos: (busca: string) => Promise<PessoaDaLista[]>;
  /** "Trocar gestor": só o campo do gestor. */
  readonly somenteGestor?: boolean;
  readonly ocupado: boolean;
  readonly erro: string | null;
  readonly onConfirmar: (dados: Partial<DadosEditaveis>) => void;
  readonly onFechar: () => void;
}) {
  const id = useId();
  const inicial = (): DadosEditaveis => ({
    titulo: pdi.titulo ?? "",
    descricao: pdi.descricao ?? "",
    foco: pdi.foco,
    cargoAlvoId: pdi.cargoAlvo?.id ?? "",
    gestorResponsavelId: pdi.gestorResponsavel?.id ?? "",
    inicio: pdi.inicio ?? "",
    fim: pdi.fim ?? "",
    cadencia: pdi.cadencia ?? "mensal",
  });
  const [d, setD] = useState<DadosEditaveis>(inicial);
  const [local, setLocal] = useState<string | null>(null);
  const [gestor, setGestor] = useState<PessoaDaLista | null>(
    pdi.gestorResponsavel,
  );
  const [cargo, setCargo] = useState<PessoaDaLista | null>(pdi.cargoAlvo);
  useEffect(() => {
    if (aberto) {
      setD(inicial());
      setLocal(null);
      setGestor(pdi.gestorResponsavel);
      setCargo(pdi.cargoAlvo);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto]);

  const confirmar = () => {
    if (somenteGestor) {
      onConfirmar({ gestorResponsavelId: d.gestorResponsavelId });
      return;
    }
    if (!d.titulo.trim()) return setLocal("Dê um título ao PDI.");
    if (d.foco && FOCOS_COM_CARGO.includes(d.foco) && !d.cargoAlvoId)
      return setLocal("Informe o cargo-alvo.");
    if (!d.inicio || !d.fim || d.fim <= d.inicio)
      return setLocal("O fim precisa ser depois do início.");
    if (duracaoDoIntervalo(d.inicio, d.fim) > 24)
      return setLocal("O PDI dura até 24 meses.");
    onConfirmar(d);
  };

  return (
    <Dialog
      aberto={aberto}
      titulo={somenteGestor ? "Trocar gestor" : "Editar PDI"}
      descricao={
        somenteGestor
          ? "Quem conduz as conversas. Vale só para este PDI; o cadastro da pessoa não muda."
          : "Mudar o período ou a cadência refaz as conversas previstas que ainda não aconteceram."
      }
      onFechar={onFechar}
      bloqueado={ocupado}
      className="pdi-janela-larga"
      rodape={
        <FormActions>
          <Button type="button" variant="secondary" onClick={onFechar}>
            Cancelar
          </Button>
          <Button
            type="button"
            variant="primary"
            disabled={ocupado}
            onClick={confirmar}
          >
            Salvar
          </Button>
        </FormActions>
      }
    >
      <div className="pdi-janela-campos">
        {!somenteGestor ? (
          <>
            <div className="pdi-campo-grupo">
              <label htmlFor={`${id}-titulo`} className="pdi-rotulo">
                Título
              </label>
              <input
                id={`${id}-titulo`}
                className="pdi-campo"
                value={d.titulo}
                maxLength={LIMITES.titulo}
                onChange={(e) =>
                  setD((x) => ({ ...x, titulo: e.target.value }))
                }
              />
            </div>
            <div className="pdi-campo-grupo">
              <span className="pdi-rotulo" aria-hidden="true">
                Descrição
              </span>
              <EditorDeTexto
                rotulo="Descrição do PDI"
                valor={d.descricao}
                maximo={LIMITES.descricao}
                onMudar={(descricao) => setD((x) => ({ ...x, descricao }))}
              />
            </div>
            <div className="pdi-campo-grupo">
              <span className="pdi-rotulo" id={`${id}-foco`}>
                Foco
              </span>
              <div
                className="pdi-pilulas"
                role="radiogroup"
                aria-labelledby={`${id}-foco`}
              >
                {FOCOS.map((f) => (
                  <label
                    key={f}
                    className={
                      d.foco === f
                        ? "pdi-pilula pdi-pilula--marcada"
                        : "pdi-pilula"
                    }
                  >
                    <input
                      type="radio"
                      name={`${id}-foco-r`}
                      checked={d.foco === f}
                      onChange={() => setD((x) => ({ ...x, foco: f }))}
                    />
                    {ROTULO_DO_FOCO[f]}
                  </label>
                ))}
              </div>
            </div>
            {d.foco && FOCOS_COM_CARGO.includes(d.foco) ? (
              <div className="pdi-campo-grupo">
                <label htmlFor={`${id}-cargo`} className="pdi-rotulo">
                  Cargo-alvo
                </label>
                <EscolhaComBusca
                  id={`${id}-cargo`}
                  escolhida={cargo}
                  buscar={buscarCargos}
                  vazio="Escolha o cargo"
                  rotuloDaBusca="Buscar o cargo"
                  onMudar={(o) => {
                    setCargo(o);
                    setD((x) => ({ ...x, cargoAlvoId: o?.id ?? "" }));
                  }}
                />
              </div>
            ) : null}
          </>
        ) : null}
        <div className="pdi-campo-grupo">
          <label htmlFor={`${id}-gestor`} className="pdi-rotulo">
            Gestor responsável
          </label>
          <EscolhaComBusca
            id={`${id}-gestor`}
            escolhida={gestor}
            buscar={buscarPessoas}
            comAvatar
            vazio="Sem gestor responsável"
            opcaoSemEscolha="Sem gestor responsável"
            excluir={[pdi.colaborador.id]}
            onMudar={(o) => {
              setGestor(o);
              setD((x) => ({ ...x, gestorResponsavelId: o?.id ?? "" }));
            }}
          />
        </div>
        {!somenteGestor ? (
          <>
            <div className="pdi-periodo">
              <div className="pdi-campo-grupo">
                <label htmlFor={`${id}-inicio`} className="pdi-rotulo">
                  Início
                </label>
                <input
                  id={`${id}-inicio`}
                  type="date"
                  className="pdi-campo"
                  value={d.inicio}
                  onChange={(e) =>
                    setD((x) => ({ ...x, inicio: e.target.value }))
                  }
                />
              </div>
              <span className="pdi-periodo__seta" aria-hidden="true">
                →
              </span>
              <div className="pdi-campo-grupo">
                <label htmlFor={`${id}-fim`} className="pdi-rotulo">
                  Fim
                </label>
                <input
                  id={`${id}-fim`}
                  type="date"
                  className="pdi-campo"
                  value={d.fim}
                  onChange={(e) => setD((x) => ({ ...x, fim: e.target.value }))}
                />
              </div>
            </div>
            <div className="pdi-campo-grupo">
              <span className="pdi-rotulo" id={`${id}-cad`}>
                Cadência das conversas
              </span>
              <div
                className="pdi-segmentos"
                role="radiogroup"
                aria-labelledby={`${id}-cad`}
              >
                {(["quinzenal", "mensal", "bimestral"] as const).map((c) => (
                  <label
                    key={c}
                    className={
                      d.cadencia === c
                        ? "pdi-segmento pdi-segmento--marcado"
                        : "pdi-segmento"
                    }
                  >
                    <input
                      type="radio"
                      name={`${id}-cad-r`}
                      checked={d.cadencia === c}
                      onChange={() => setD((x) => ({ ...x, cadencia: c }))}
                    />
                    {ROTULO_DA_CADENCIA[c]}
                  </label>
                ))}
              </div>
            </div>
          </>
        ) : null}
        {local || erro ? (
          <p className="pdi-erro" role="alert">
            {local ?? erro}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}

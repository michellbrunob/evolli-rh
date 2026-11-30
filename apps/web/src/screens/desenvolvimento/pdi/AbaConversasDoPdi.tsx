/**
 * T218 — página do PDI › aba Conversas: a próxima conversa (alterar a data,
 * registrar), o formulário em linha (Registrar | Agendar), a agenda das
 * conversas pela cadência e o histórico do que foi registrado.
 *
 * Registro: data (até hoje), andamento geral opcional e o modo — texto livre
 * ou por ponto do plano (andamento, o que avançou, bloqueios e próximos
 * passos de cada ponto escolhido). A nota privada só aparece para quem a vê
 * (RH e gestor): nunca vai ao colaborador nem a exportações.
 */
import { useId, useState } from "react";
import type {
  AndamentoConversa,
  ConversaDoPdi,
  ItemDaConversa,
  ModoConversa,
  PdiDetalhe,
} from "../../../api/pdiClient";
import { ErroDoPdi } from "../../../api/pdiClient";
import { Button } from "../../../components/Button";
import { StatusBadge } from "../../../components/StatusBadge";
import { plural } from "../../../format/plural";
import {
  IconeCadeado,
  IconeCalendario,
  IconeEditar,
  IconeFechar,
  IconeRemover,
  IconeVer,
} from "../../../ui/icones";
import { ListaDeEscolha } from "../../../ui/ListaDeEscolha";
import type { ConteudoDoAviso } from "../../../ui/AvisoFlutuante";
import { Avatar } from "./componentesDoPdi";
import {
  dataCompleta,
  diaDaSemanaPorExtenso,
  diaDoInstante,
  diaEMes,
  horaDoInstante,
  LIMITES,
  mesCurto,
  primeiroNome,
  ROTULO_DA_CADENCIA,
  ROTULO_DO_ANDAMENTO,
  textoEmDias,
  VARIANTE_DO_ANDAMENTO,
} from "./regrasDoPdi";
import type { ServicoDoPdi } from "./servicoDoPdi";
import { EditorDeTexto, TextoFormatado } from "./TextoFormatado";

const ANDAMENTOS: readonly AndamentoConversa[] = [
  "sem_andamento",
  "no_ritmo",
  "atencao",
  "em_risco",
  "travado",
];

export type FormularioDaConversa =
  | {
      readonly aba: "registrar";
      readonly conversaId: string | null;
      readonly editar?: ConversaDoPdi;
    }
  | { readonly aba: "agendar" };

export interface AbaConversasProps {
  readonly pdi: PdiDetalhe;
  readonly servico: ServicoDoPdi;
  readonly hoje: string;
  readonly formulario: FormularioDaConversa | null;
  readonly onFormulario: (f: FormularioDaConversa | null) => void;
  readonly onAtualizar: (pdi: PdiDetalhe) => void;
  readonly onAviso: (aviso: Omit<ConteudoDoAviso, "id">) => void;
}

const ROTULO_DA_SITUACAO = {
  realizada: "Realizada",
  sem_registro: "Sem registro",
  prevista: "Prevista",
} as const;
const VARIANTE_DA_SITUACAO = {
  realizada: "success",
  sem_registro: "warning",
  prevista: "neutral",
} as const;

export function AbaConversasDoPdi(props: AbaConversasProps) {
  const { pdi, hoje, formulario, onFormulario } = props;
  const conduz = pdi.acoes.includes("conversar");
  const proxima = pdi.proximaConversa
    ? (pdi.conversas.find((c) => c.id === pdi.proximaConversa!.id) ?? null)
    : null;
  const realizadas = pdi.conversas.filter((c) => c.situacao === "realizada");
  const pessoa = primeiroNome(pdi.colaborador.nome);

  return (
    <div className="pdi-aba-conversas">
      {formulario ? (
        <FormularioEmLinha {...props} formulario={formulario} />
      ) : null}
      {proxima && pdi.proximaConversa ? (
        <CartaoDaProxima {...props} conversa={proxima} />
      ) : pdi.estado === "em_andamento" && !formulario ? (
        <p className="pdi-vazio">
          Nenhuma conversa prevista.
          {conduz ? (
            <>
              {" "}
              <button
                type="button"
                className="pdi-link"
                onClick={() => onFormulario({ aba: "agendar" })}
              >
                Agendar uma conversa
              </button>
            </>
          ) : null}
        </p>
      ) : null}

      <section className="pdi-agenda" aria-labelledby="pdi-agenda-titulo">
        <header className="pdi-plano-pagina__cabeca">
          <h2 id="pdi-agenda-titulo" className="pdi-secao-titulo">
            Agenda das conversas
          </h2>
          <span className="pdi-secao-apoio">
            {realizadas.length} de {pdi.conversas.length}{" "}
            {pdi.conversas.length === 1 ? "feita" : "feitas"}
          </span>
        </header>
        {pdi.conversas.length === 0 ? (
          <p className="pdi-vazio">A agenda aparece quando o PDI é ativado.</p>
        ) : (
          <ol className="pdi-agenda__lista">
            {pdi.conversas.map((c) => (
              <li
                key={c.id}
                className={
                  c.id === proxima?.id
                    ? "pdi-agenda__item pdi-agenda__item--proxima"
                    : "pdi-agenda__item"
                }
              >
                <span className="pdi-cartao__apoio">{c.numero}ª conversa</span>
                <strong>{diaEMes(c.data)}</strong>
                <StatusBadge variant={VARIANTE_DA_SITUACAO[c.situacao]}>
                  {ROTULO_DA_SITUACAO[c.situacao]}
                </StatusBadge>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section
        className="pdi-historico-conversas"
        aria-labelledby="pdi-hist-conv-titulo"
      >
        <header className="pdi-plano-pagina__cabeca">
          <span>
            <h2 id="pdi-hist-conv-titulo" className="pdi-secao-titulo">
              Histórico
            </h2>
            <span className="pdi-secao-apoio">
              {realizadas.length === 0
                ? "Nenhuma conversa registrada"
                : `${plural(realizadas.length, "conversa registrada", "conversas registradas")} · ${pessoa} vê os registros no Portal do colaborador, sem a nota privada`}
            </span>
          </span>
        </header>
        {[...realizadas].reverse().map((c) => (
          <RegistroDaConversa
            key={c.id}
            conversa={c}
            pessoa={pessoa}
            pdi={pdi}
            hoje={hoje}
            {...(conduz
              ? {
                  onEditar: () =>
                    onFormulario({
                      aba: "registrar",
                      conversaId: c.id,
                      editar: c,
                    }),
                }
              : {})}
          />
        ))}
      </section>
    </div>
  );
}

function CartaoDaProxima({
  pdi,
  conversa,
  hoje,
  servico,
  onFormulario,
  onAtualizar,
  onAviso,
}: AbaConversasProps & { readonly conversa: ConversaDoPdi }) {
  const id = useId();
  const p = pdi.proximaConversa!;
  const [alterando, setAlterando] = useState(false);
  const [data, setData] = useState(conversa.data);
  const [ocupado, setOcupado] = useState(false);
  const conduz = pdi.acoes.includes("conversar");

  const salvarData = async () => {
    if (!data) return;
    setOcupado(true);
    try {
      const r = await servico.alterarConversa(pdi.id, conversa.id, {
        dataPrevista: data,
      });
      onAtualizar(r);
      setAlterando(false);
      onAviso({ titulo: "Data alterada" });
    } catch (erro) {
      onAviso({
        titulo:
          erro instanceof ErroDoPdi &&
          erro.erros?.some((e) => e.motivo === "fora_do_periodo")
            ? "A data precisa ficar dentro do período do PDI."
            : "Não foi possível alterar a data.",
        tom: "erro",
      });
    } finally {
      setOcupado(false);
    }
  };

  const remover = async () => {
    setOcupado(true);
    try {
      onAtualizar(await servico.removerConversa(pdi.id, conversa.id));
      onAviso({ titulo: "Conversa removida da agenda" });
    } catch {
      onAviso({ titulo: "Não foi possível remover a conversa.", tom: "erro" });
    } finally {
      setOcupado(false);
    }
  };

  return (
    <section
      className="pdi-cartao pdi-proxima-conversa"
      aria-label="Próxima conversa"
    >
      <div className="pdi-proxima-conversa__linha">
        <span className="pdi-bloco-data" aria-hidden="true">
          <span className="pdi-bloco-data__mes">{mesCurto(conversa.data)}</span>
          <span className="pdi-bloco-data__dia">
            {conversa.data.slice(8, 10)}
          </span>
          <span className="pdi-bloco-data__semana">
            {diaDaSemanaPorExtenso(conversa.data).split("-")[0]}
          </span>
        </span>
        <span className="pdi-proxima-conversa__textos">
          <span className="pdi-sobrelinha">
            Próxima conversa · {p.numero}ª de {p.total} ·{" "}
            <span className={p.atrasada ? "pdi-prazo--vencido" : undefined}>
              {textoEmDias(hoje, conversa.data)}
              {p.atrasada ? " (atrasada)" : ""}
            </span>
          </span>
          <span className="pdi-proxima-conversa__titulo">
            Conversa de acompanhamento
          </span>
          <span className="pdi-cartao__apoio pdi-com-avatar">
            {pdi.gestorResponsavel ? (
              <>
                <Avatar nome={pdi.gestorResponsavel.nome} tamanho="sm" />
                com {pdi.gestorResponsavel.nome}
              </>
            ) : (
              "Gestor a definir"
            )}{" "}
            · horário a combinar
          </span>
        </span>
        {conduz ? (
          <span className="pdi-proxima-conversa__acoes">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setAlterando((a) => !a)}
            >
              <IconeCalendario tamanho={16} />
              Alterar data
            </Button>
            <Button
              type="button"
              variant="primary"
              onClick={() =>
                onFormulario({ aba: "registrar", conversaId: conversa.id })
              }
            >
              Registrar conversa
            </Button>
          </span>
        ) : null}
      </div>
      {alterando ? (
        <div className="pdi-alterar-data">
          <label htmlFor={`${id}-data`} className="pdi-rotulo">
            Nova data
          </label>
          <input
            id={`${id}-data`}
            type="date"
            className="pdi-campo"
            value={data}
            min={pdi.inicio ?? undefined}
            max={pdi.fim ?? undefined}
            onChange={(e) => setData(e.target.value)}
          />
          <Button
            type="button"
            variant="primary"
            disabled={ocupado || !data}
            onClick={() => void salvarData()}
          >
            Salvar data
          </Button>
          <Button
            type="button"
            variant="subtle"
            onClick={() => setAlterando(false)}
          >
            Cancelar
          </Button>
        </div>
      ) : null}
      <footer className="pdi-proxima-conversa__rodape">
        <span>
          {conversa.origem === "cadencia" && pdi.cadencia
            ? `Sugerida pela cadência ${ROTULO_DA_CADENCIA[pdi.cadencia].toLowerCase()}`
            : conversa.origem === "agendada"
              ? "Agendada à mão"
              : "Conversa avulsa"}
        </span>
        {conduz && conversa.origem === "agendada" ? (
          <button
            type="button"
            className="pdi-link"
            disabled={ocupado}
            onClick={() => void remover()}
          >
            <IconeRemover tamanho={12} />
            Remover da agenda
          </button>
        ) : null}
      </footer>
    </section>
  );
}

interface ItemEditavel {
  andamento: AndamentoConversa | "";
  avancos: string;
  bloqueios: string;
  proximosPassos: string;
}

function FormularioEmLinha({
  pdi,
  hoje,
  servico,
  formulario,
  onFormulario,
  onAtualizar,
  onAviso,
}: AbaConversasProps & { readonly formulario: FormularioDaConversa }) {
  const id = useId();
  const editar = formulario.aba === "registrar" ? formulario.editar : undefined;
  const prevista =
    formulario.aba === "registrar" && formulario.conversaId && !editar
      ? (pdi.conversas.find((c) => c.id === formulario.conversaId) ?? null)
      : null;
  const [data, setData] = useState(editar?.realizadaEm ?? hoje);
  const [andamento, setAndamento] = useState<AndamentoConversa | "">(
    editar?.andamento ?? "",
  );
  const [modo, setModo] = useState<ModoConversa>(editar?.modo ?? "livre");
  const [texto, setTexto] = useState(editar?.texto ?? "");
  const [nota, setNota] = useState(editar?.notaPrivada ?? "");
  const [itens, setItens] = useState<Record<string, ItemEditavel>>(() =>
    Object.fromEntries(
      (editar?.itens ?? []).map((i) => [
        i.pontoId,
        {
          andamento: i.andamento ?? "",
          avancos: i.avancos ?? "",
          bloqueios: i.bloqueios ?? "",
          proximosPassos: i.proximosPassos ?? "",
        },
      ]),
    ),
  );
  const [agendarPara, setAgendarPara] = useState("");
  const [erros, setErros] = useState<Record<string, string>>({});
  const [ocupado, setOcupado] = useState(false);
  const pontos = pdi.categorias.flatMap((c) => c.pontos);
  const pessoa = primeiroNome(pdi.colaborador.nome);

  const fechar = () => onFormulario(null);

  const registrar = async () => {
    const e: Record<string, string> = {};
    if (!data) e.data = "Informe a data da conversa.";
    else if (data > hoje)
      e.data =
        "A conversa registrada não pode ser no futuro. Para o futuro, use Agendar.";
    if (modo === "livre" && !texto.trim())
      e.texto = "Conte o que foi conversado.";
    if (modo === "por_ponto" && Object.keys(itens).length === 0)
      e.itens = "Escolha pelo menos um ponto.";
    setErros(e);
    if (Object.keys(e).length > 0) return;
    const corpoItens: ItemDaConversa[] = Object.entries(itens).map(
      ([pontoId, i]) => ({
        pontoId,
        andamento: i.andamento || null,
        avancos: i.avancos.trim() || null,
        bloqueios: i.bloqueios.trim() || null,
        proximosPassos: i.proximosPassos.trim() || null,
      }),
    );
    const corpo = {
      realizadaEm: data,
      andamento: andamento || null,
      modo,
      texto: modo === "livre" ? texto.trim() : null,
      ...(modo === "por_ponto" ? { itens: corpoItens } : {}),
      ...(pdi.permissoes.verNotaPrivada
        ? { notaPrivada: nota.trim() || null }
        : {}),
    };
    setOcupado(true);
    try {
      const r = editar
        ? await servico.alterarConversa(pdi.id, editar.id, corpo)
        : await servico.registrarConversa(pdi.id, {
            ...corpo,
            ...(prevista ? { conversaId: prevista.id } : {}),
          });
      onAtualizar(r);
      fechar();
      onAviso({
        titulo: editar ? "Registro atualizado" : "Conversa registrada",
      });
    } catch (erro) {
      onAviso({
        titulo:
          erro instanceof ErroDoPdi &&
          erro.erros?.some((x) => x.motivo === "futura")
            ? "A data da conversa não pode ser no futuro."
            : "Não foi possível salvar o registro.",
        tom: "erro",
      });
    } finally {
      setOcupado(false);
    }
  };

  const agendar = async () => {
    if (!agendarPara) {
      setErros({ agendar: "Informe a data." });
      return;
    }
    setOcupado(true);
    try {
      onAtualizar(await servico.agendarConversa(pdi.id, agendarPara));
      fechar();
      onAviso({ titulo: "Conversa agendada" });
    } catch (erro) {
      setErros({
        agendar:
          erro instanceof ErroDoPdi &&
          erro.erros?.some((x) => x.motivo === "fora_do_periodo")
            ? "A data precisa ficar dentro do período do PDI."
            : "Não foi possível agendar.",
      });
    } finally {
      setOcupado(false);
    }
  };

  const alternarPonto = (pontoId: string) =>
    setItens((x) => {
      const n = { ...x };
      if (n[pontoId]) delete n[pontoId];
      else
        n[pontoId] = {
          andamento: "",
          avancos: "",
          bloqueios: "",
          proximosPassos: "",
        };
      return n;
    });

  const opcoesAndamento = [
    { valor: "", rotulo: "Sem informar" },
    ...ANDAMENTOS.map((a) => ({ valor: a, rotulo: ROTULO_DO_ANDAMENTO[a] })),
  ];

  return (
    <section
      className="pdi-cartao pdi-form-conversa"
      aria-label={editar ? "Editar registro" : "Registrar ou agendar conversa"}
    >
      <header className="pdi-form-conversa__abas">
        {editar ? (
          <span className="pdi-form-conversa__aba pdi-form-conversa__aba--atual">
            Editar registro
          </span>
        ) : (
          <div
            role="tablist"
            aria-label="O que fazer"
            className="pdi-form-conversa__lista"
          >
            <button
              type="button"
              role="tab"
              aria-selected={formulario.aba === "registrar"}
              className={
                formulario.aba === "registrar"
                  ? "pdi-form-conversa__aba pdi-form-conversa__aba--atual"
                  : "pdi-form-conversa__aba"
              }
              onClick={() =>
                onFormulario({
                  aba: "registrar",
                  conversaId: pdi.proximaConversa?.id ?? null,
                })
              }
            >
              Registrar conversa
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={formulario.aba === "agendar"}
              className={
                formulario.aba === "agendar"
                  ? "pdi-form-conversa__aba pdi-form-conversa__aba--atual"
                  : "pdi-form-conversa__aba"
              }
              onClick={() => onFormulario({ aba: "agendar" })}
            >
              Agendar conversa
            </button>
          </div>
        )}
        <button
          type="button"
          className="pdi-icone-botao"
          aria-label="Fechar o formulário"
          onClick={fechar}
        >
          <IconeFechar tamanho={16} />
        </button>
      </header>

      {formulario.aba === "agendar" ? (
        <div className="pdi-form-conversa__corpo">
          <p className="pdi-ajuda">
            A conversa agendada entra na agenda, além das sugeridas pela
            cadência.
          </p>
          <div className="pdi-campo-grupo pdi-campo-grupo--curto">
            <label htmlFor={`${id}-agendar`} className="pdi-rotulo">
              Data
            </label>
            <input
              id={`${id}-agendar`}
              type="date"
              className="pdi-campo"
              value={agendarPara}
              min={hoje}
              max={pdi.fim ?? undefined}
              aria-invalid={erros.agendar ? true : undefined}
              onChange={(e) => setAgendarPara(e.target.value)}
            />
            {erros.agendar ? <p className="pdi-erro">{erros.agendar}</p> : null}
          </div>
          <footer className="pdi-form-conversa__rodape">
            <span className="pdi-ajuda">
              Fica na aba Conversas e na agenda do PDI.
            </span>
            <Button type="button" variant="secondary" onClick={fechar}>
              Cancelar
            </Button>
            <Button
              type="button"
              variant="primary"
              disabled={ocupado}
              onClick={() => void agendar()}
            >
              Agendar
            </Button>
          </footer>
        </div>
      ) : (
        <div className="pdi-form-conversa__corpo">
          <p className="pdi-ajuda">
            {editar
              ? `Registro da conversa de ${dataCompleta(editar.realizadaEm)}.`
              : prevista
                ? `Registra a ${prevista.numero}ª conversa, prevista para ${dataCompleta(prevista.data)}.`
                : "Registra uma conversa fora da agenda."}
          </p>
          <div className="pdi-form-conversa__linha">
            <div className="pdi-campo-grupo pdi-campo-grupo--curto">
              <label htmlFor={`${id}-data`} className="pdi-rotulo">
                Data da conversa
              </label>
              <input
                id={`${id}-data`}
                type="date"
                className="pdi-campo"
                value={data}
                max={hoje}
                aria-invalid={erros.data ? true : undefined}
                aria-describedby={erros.data ? `${id}-data-erro` : undefined}
                onChange={(e) => setData(e.target.value)}
              />
              {erros.data ? (
                <p id={`${id}-data-erro`} className="pdi-erro">
                  {erros.data}
                </p>
              ) : null}
            </div>
            <div className="pdi-campo-grupo pdi-campo-grupo--curto">
              <label htmlFor={`${id}-andamento`} className="pdi-rotulo">
                Andamento geral <span className="pdi-opcional">opcional</span>
              </label>
              <ListaDeEscolha
                id={`${id}-andamento`}
                opcoes={opcoesAndamento}
                valor={andamento}
                onMudar={(v) => setAndamento(v as AndamentoConversa | "")}
              />
            </div>
          </div>
          <div className="pdi-campo-grupo">
            <span className="pdi-rotulo" id={`${id}-modo`}>
              Como registrar
            </span>
            <div
              className="pdi-segmentos pdi-segmentos--compacto"
              role="radiogroup"
              aria-labelledby={`${id}-modo`}
            >
              {(["livre", "por_ponto"] as const).map((m) => (
                <label
                  key={m}
                  className={
                    modo === m
                      ? "pdi-segmento pdi-segmento--marcado"
                      : "pdi-segmento"
                  }
                >
                  <input
                    type="radio"
                    name={`${id}-modo-r`}
                    checked={modo === m}
                    onChange={() => setModo(m)}
                  />
                  {m === "livre" ? "Texto livre" : "Por ponto"}
                </label>
              ))}
            </div>
            <p className="pdi-ajuda">
              <IconeVer tamanho={13} /> {pessoa} vê no Portal do colaborador o
              que for registrado aqui.
            </p>
          </div>
          {modo === "livre" ? (
            <div className="pdi-campo-grupo">
              <EditorDeTexto
                rotulo="O que foi conversado"
                valor={texto}
                maximo={LIMITES.textoConversa}
                placeholder="O que foi conversado, o que avançou, bloqueios e próximos passos"
                invalido={Boolean(erros.texto)}
                onMudar={setTexto}
              />
              {erros.texto ? <p className="pdi-erro">{erros.texto}</p> : null}
            </div>
          ) : (
            <fieldset className="pdi-por-ponto">
              <legend className="pdi-por-ponto__legenda">
                <span className="pdi-rotulo">Pontos conversados</span>
                <span className="pdi-por-ponto__contagem">
                  {`${Object.keys(itens).length} de ${pontos.length} ${pontos.length === 1 ? "escolhido" : "escolhidos"}`}
                </span>
              </legend>
              {/* P1-15: a escolha dos pontos em duas colunas. */}
              <div className="pdi-por-ponto__escolha">
                {pontos.map((p) => (
                  <label key={p.id} className="pdi-caixa pdi-por-ponto__opcao">
                    <input
                      type="checkbox"
                      checked={Boolean(itens[p.id])}
                      onChange={() => alternarPonto(p.id)}
                    />
                    <span className="pdi-numero">{p.numero}</span>
                    {p.titulo}
                  </label>
                ))}
              </div>
              {pontos.map((p) => {
                const item = itens[p.id];
                if (!item) return null;
                return (
                  <div
                    key={p.id}
                    className="pdi-por-ponto__item"
                    role="group"
                    aria-label={`Ponto ${p.numero}: ${p.titulo}`}
                  >
                    <div className="pdi-por-ponto__cabeca">
                      <p className="pdi-por-ponto__titulo">
                        <span className="pdi-numero">{p.numero}</span>
                        {p.titulo}
                      </p>
                      {item ? (
                        <div className="pdi-campo-grupo pdi-campo-grupo--curto">
                          <label
                            htmlFor={`${id}-${p.id}-and`}
                            className="pdi-rotulo"
                          >
                            Andamento
                          </label>
                          <ListaDeEscolha
                            id={`${id}-${p.id}-and`}
                            opcoes={opcoesAndamento}
                            valor={item.andamento}
                            onMudar={(v) =>
                              setItens((x) => ({
                                ...x,
                                [p.id]: {
                                  ...x[p.id]!,
                                  andamento: v as AndamentoConversa | "",
                                },
                              }))
                            }
                          />
                        </div>
                      ) : null}
                    </div>
                    {item ? (
                      <div className="pdi-por-ponto__textos">
                        {(
                          [
                            ["avancos", "O que avançou"],
                            ["bloqueios", "Bloqueios"],
                            ["proximosPassos", "Próximos passos"],
                          ] as const
                        ).map(([campo, rotulo]) => (
                          <div key={campo} className="pdi-campo-grupo">
                            <label
                              htmlFor={`${id}-${p.id}-${campo}`}
                              className="pdi-rotulo"
                            >
                              {rotulo}
                            </label>
                            <textarea
                              id={`${id}-${p.id}-${campo}`}
                              className="pdi-campo"
                              rows={2}
                              maxLength={LIMITES.campoPorPonto}
                              value={item[campo]}
                              onChange={(e) =>
                                setItens((x) => ({
                                  ...x,
                                  [p.id]: {
                                    ...x[p.id]!,
                                    [campo]: e.target.value,
                                  },
                                }))
                              }
                            />
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                );
              })}
              {erros.itens ? <p className="pdi-erro">{erros.itens}</p> : null}
            </fieldset>
          )}
          {pdi.permissoes.verNotaPrivada ? (
            <div className="pdi-campo-grupo pdi-nota-privada">
              <span className="pdi-rotulo-linha">
                <span className="pdi-rotulo">
                  Comentário privado{" "}
                  <span className="pdi-opcional">opcional</span>
                </span>
                <span className="pdi-selo-privado">
                  <IconeCadeado tamanho={12} /> Só RH e gestor
                </span>
              </span>
              <EditorDeTexto
                rotulo="Comentário privado"
                valor={nota}
                maximo={LIMITES.notaPrivada}
                linhas={3}
                placeholder="Algo que só o RH e o gestor devem saber"
                onMudar={setNota}
              />
              <p className="pdi-ajuda">
                {pessoa} não vê o comentário privado, nem no Portal nem em
                exportações.
              </p>
            </div>
          ) : null}
          <footer className="pdi-form-conversa__rodape">
            <span className="pdi-ajuda">
              O registro fica no histórico da aba Conversas.
            </span>
            <Button type="button" variant="secondary" onClick={fechar}>
              Cancelar
            </Button>
            <Button
              type="button"
              variant="primary"
              disabled={ocupado}
              onClick={() => void registrar()}
            >
              Salvar registro
            </Button>
          </footer>
        </div>
      )}
    </section>
  );
}

function RegistroDaConversa({
  conversa: c,
  pessoa,
  pdi,
  onEditar,
}: {
  readonly conversa: ConversaDoPdi;
  readonly pessoa: string;
  readonly pdi: PdiDetalhe;
  readonly hoje: string;
  readonly onEditar?: () => void;
}) {
  const pontos = new Map(
    pdi.categorias.flatMap((x) => x.pontos).map((p) => [p.id, p]),
  );
  const dia = c.realizadaEm ?? c.data;
  return (
    <article
      className="pdi-registro"
      aria-label={`Conversa de ${dataCompleta(dia)}`}
    >
      <span className="pdi-registro__data" aria-hidden="true">
        <strong>{diaEMes(dia)}</strong>
        <span>{dia.slice(0, 4)}</span>
      </span>
      <div className="pdi-cartao pdi-registro__corpo">
        <header className="pdi-registro__cabeca">
          <span className="pdi-registro__textos">
            <span className="pdi-registro__titulo">
              Conversa de {dataCompleta(dia)}
              <span className="pdi-etiqueta">
                {c.modo === "por_ponto" ? "Por ponto" : "Texto livre"}
              </span>
              {c.andamento ? (
                <StatusBadge variant={VARIANTE_DO_ANDAMENTO[c.andamento]}>
                  {ROTULO_DO_ANDAMENTO[c.andamento]}
                </StatusBadge>
              ) : null}
            </span>
            <span className="pdi-cartao__apoio">
              {c.registradaPor
                ? `Registrada por ${c.registradaPor}`
                : "Registrada"}
              {c.registradaEm
                ? ` em ${diaEMes(diaDoInstante(c.registradaEm))} às ${horaDoInstante(c.registradaEm)}`
                : ""}
            </span>
          </span>
          <span className="pdi-selo-visivel">
            <IconeVer tamanho={12} /> Visível para {pessoa}
          </span>
          {onEditar ? (
            <button
              type="button"
              className="pdi-icone-botao"
              aria-label={`Editar a conversa de ${dataCompleta(dia)}`}
              onClick={onEditar}
            >
              <IconeEditar tamanho={14} />
            </button>
          ) : null}
        </header>
        {c.modo === "por_ponto" && c.itens ? (
          <ul className="pdi-registro__itens">
            {c.itens.map((i) => {
              const p = pontos.get(i.pontoId);
              return (
                <li key={i.pontoId}>
                  <p className="pdi-registro__ponto">
                    <span className="pdi-numero">{p?.numero ?? "•"}</span>
                    {p?.titulo ?? "Ponto removido"}
                    {i.andamento ? (
                      <StatusBadge variant={VARIANTE_DO_ANDAMENTO[i.andamento]}>
                        {ROTULO_DO_ANDAMENTO[i.andamento]}
                      </StatusBadge>
                    ) : null}
                  </p>
                  <dl className="pdi-registro__campos">
                    {i.avancos ? (
                      <div>
                        <dt>O que avançou</dt>
                        <dd>{i.avancos}</dd>
                      </div>
                    ) : null}
                    {i.bloqueios ? (
                      <div>
                        <dt>Bloqueios</dt>
                        <dd>{i.bloqueios}</dd>
                      </div>
                    ) : null}
                    {i.proximosPassos ? (
                      <div>
                        <dt>Próximos passos</dt>
                        <dd>{i.proximosPassos}</dd>
                      </div>
                    ) : null}
                  </dl>
                </li>
              );
            })}
          </ul>
        ) : (
          <TextoFormatado texto={c.texto} className="pdi-registro__texto" />
        )}
        {c.notaPrivada ? (
          <div className="pdi-registro__privado">
            <p className="pdi-registro__privado-titulo">
              <IconeCadeado tamanho={12} /> Anotação privada{" "}
              <span className="pdi-cartao__apoio">· só RH e gestor</span>
            </p>
            <TextoFormatado texto={c.notaPrivada} />
          </div>
        ) : null}
      </div>
    </article>
  );
}

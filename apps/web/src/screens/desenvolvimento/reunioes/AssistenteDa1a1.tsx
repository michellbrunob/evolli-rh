/**
 * T222 — R-08..R-18: registrar a 1:1 em 2 etapas.
 *
 * - Etapa 1: quem (seletor com "meu time" ou "todos", contadores, busca e a
 *   coluna de PDI), quem conduziu (o gestor do cadastro sugerido; sem ele, o
 *   RH, com aviso; pode trocar), a data (obrigatória, nunca no futuro) e o
 *   horário (opcional).
 * - Etapa 2: comentários (visíveis ao colaborador), a nota privada (só o
 *   gestor da 1:1 e o RH), os entregáveis abertos das 1:1 anteriores para
 *   marcar como feitos, os novos entregáveis (sem título ficam de fora) e o
 *   aviso por e-mail (marcado; sem e-mail configurado, desabilitado).
 */
import { useEffect, useId, useMemo, useState, type FormEvent } from "react";
import {
  CadastroEmEtapas,
  LinhaDoCadastro,
  SecaoDoCadastro,
} from "../../../components/cadastro/CadastroEmEtapas";
import { Button, IconButton, ListaDeEscolha } from "../../../ui";
import {
  IconeEnviar,
  IconeInformacao,
  IconeMais,
  IconeRemover,
} from "../../../ui/icones";
import { diaCivilDeHoje } from "../../../format/data";
import type {
  EntregavelNovo,
  PessoasParaRegistrar,
  PreparoDa1a1,
  Ref,
} from "../../../api/reunioes1a1Client";
import { useAvisar } from "../../pesquisas/avisos";
import { CampoDeTextoRico } from "./CampoDeTextoRico";
import {
  conferirEtapa1,
  dataCurta,
  entregaveisParaEnviar,
  MOTIVO_SEM_EMAIL,
  ROTULO_DO_RESPONSAVEL,
  textoDoAviso,
  textoDoLembrete,
  type ErrosDaEtapa1,
} from "./regrasDas1a1";
import type { ServicoDas1a1 } from "./servicoDas1a1";
import "../pdi/Pdi.css";
import "./Reunioes.css";
import { Esqueleto } from "../../../ui/movimento";

const RH = "rh";
const NOVO_ENTREGAVEL: EntregavelNovo = {
  titulo: "",
  responsavel: "colaborador",
  prazo: null,
  levarProxima: true,
};

export function AssistenteDa1a1({
  servico,
  tituloId,
  colaboradorId,
  hoje = diaCivilDeHoje(),
  onVoltar,
  onAbrir,
  onTrocarPessoa,
}: {
  readonly servico: ServicoDas1a1;
  readonly tituloId: string;
  /** A pessoa já escolhida na tela de escolha (revisão, item 10). */
  readonly colaboradorId: string;
  readonly hoje?: string;
  readonly onVoltar: () => void;
  readonly onAbrir: (reuniaoId: string) => void;
  /** Volta à escolha de quem. */
  readonly onTrocarPessoa: () => void;
}) {
  const base = useId();
  const avisar = useAvisar();
  const [atual, setAtual] = useState(0);
  const [alcancada, setAlcancada] = useState(0);
  const [pessoas, setPessoas] = useState<PessoasParaRegistrar | null>(null);
  const [falha, setFalha] = useState<string | null>(null);
  const [preparo, setPreparo] = useState<PreparoDa1a1 | null>(null);
  const [gestor, setGestor] = useState<string>(RH);
  const [data, setData] = useState(hoje);
  const [horario, setHorario] = useState("");
  const [erros, setErros] = useState<ErrosDaEtapa1>({});
  const [comentarios, setComentarios] = useState("");
  const [nota, setNota] = useState("");
  // Revisão T222 (item 12): os entregáveis começam em 0.
  const [entregaveis, setEntregaveis] = useState<EntregavelNovo[]>([]);
  const [notaAberta, setNotaAberta] = useState(false);
  const [lembrando, setLembrando] = useState(false);
  const [feitos, setFeitos] = useState<string[]>([]);
  const [avisarPorEmail, setAvisarPorEmail] = useState(true);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    let vivo = true;
    servico
      .pessoas()
      .then((p) => vivo && setPessoas(p))
      .catch(() => vivo && setFalha("Não foi possível carregar as pessoas."));
    return () => {
      vivo = false;
    };
  }, [servico]);

  useEffect(() => {
    let vivo = true;
    setPreparo(null);
    servico
      .preparo(colaboradorId)
      .then((p) => {
        if (!vivo) return;
        setPreparo(p);
        setGestor(p.gestorSugerido?.id ?? RH);
        setFeitos([]);
        setAvisarPorEmail(p.emailDisponivel);
      })
      .catch(() => vivo && setFalha("Não foi possível carregar a pessoa."));
    return () => {
      vivo = false;
    };
  }, [servico, colaboradorId]);

  const etapas = [
    {
      titulo: "Conversa",
      subtitulo: "Quem e quando",
      descricao: "Escolha a pessoa, quem conduziu e a data da conversa.",
    },
    {
      titulo: "Registro",
      subtitulo: "O que foi falado",
      descricao:
        "Comentários, nota privada e os entregáveis combinados na conversa.",
    },
  ];

  /** Item 11 — o lembrete existente, só para este gestor e esta pessoa. */
  async function lembrarGestor() {
    if (gestor === RH) return;
    setLembrando(true);
    try {
      const r = await servico.lembrar({
        gestorIds: [gestor],
        colaboradorIds: [colaboradorId],
        quando: "agora",
        prazoSemanas: 1,
        reenviar: false,
      });
      avisar(textoDoLembrete(r));
    } catch {
      avisar("Não foi possível enviar o lembrete.", { tom: "erro" });
    } finally {
      setLembrando(false);
    }
  }

  async function aoEnviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (atual === 0) {
      const r = conferirEtapa1({ colaboradorId, data, horario }, hoje);
      setErros(r);
      if (Object.keys(r).length > 0 || !preparo) return;
      setAtual(1);
      setAlcancada(1);
      return;
    }
    if (!preparo) return;
    setSalvando(true);
    setFalha(null);
    try {
      const r = await servico.registrar({
        colaboradorId,
        gestorId: gestor === RH ? null : gestor,
        data,
        horario: horario || null,
        comentarios: comentarios || null,
        notaPrivada: preparo.podeNotaPrivada && nota ? nota : null,
        entregaveis: entregaveisParaEnviar(entregaveis),
        concluirEntregaveis: feitos,
        avisarColaborador: preparo.emailDisponivel && avisarPorEmail,
      });
      const extra = textoDoAviso(r.aviso);
      avisar(extra ? `1:1 registrada. ${extra}` : "1:1 registrada.");
      onAbrir(r.id);
    } catch (erro) {
      const lista = (erro as { erros?: readonly { campo: string }[] })?.erros;
      setFalha(
        lista?.some((x) => x.campo === "data")
          ? "A data não pode ser no futuro."
          : "Não foi possível registrar a 1:1. Revise os campos e tente de novo.",
      );
    } finally {
      setSalvando(false);
    }
  }

  const etapa1 = (
    <EtapaQuem
      base={base}
      pessoas={pessoas}
      colaboradorId={colaboradorId}
      onTrocar={onTrocarPessoa}
      preparo={preparo}
      lembrando={lembrando}
      onLembrar={() => void lembrarGestor()}
      gestor={gestor}
      onGestor={setGestor}
      data={data}
      onData={setData}
      horario={horario}
      onHorario={setHorario}
      hoje={hoje}
      erros={erros}
    />
  );

  const nomeDoGestor =
    gestor === RH
      ? "RH"
      : (pessoas?.itens.find((p) => p.colaborador.id === gestor)?.colaborador
          .nome ??
        (preparo?.gestorSugerido?.id === gestor
          ? preparo.gestorSugerido.nome
          : "Gestor"));
  const cargo =
    pessoas?.itens.find((p) => p.colaborador.id === colaboradorId)?.cargo
      ?.nome ?? null;

  const etapa2 = preparo ? (
    <>
      {/* Revisão T222 (item 12): o resumo da etapa 1, com Alterar. */}
      <div className="reunioes__escolhida" role="group" aria-label="Resumo">
        <span className="pdi-entregavel__textos">
          <strong>{`${preparo.colaborador.nome} e ${nomeDoGestor}`}</strong>
          <span className="pdi-entregavel__estado">
            {[dataCurta(data), horario || null, cargo]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </span>
        <Button variant="subtle" onClick={() => setAtual(0)}>
          Alterar
        </Button>
      </div>
      <SecaoDoCadastro
        titulo="Conversa"
        descricao="O que foi falado. O colaborador vê no Portal."
      >
        <CampoDeTextoRico
          rotulo="Comentários da 1:1"
          placeholder="Escreva os principais pontos da conversa (opcional)"
          onMudar={setComentarios}
          descricao="O colaborador vê no Portal."
        />
        {preparo.podeNotaPrivada ? (
          notaAberta ? (
            <CampoDeTextoRico
              rotulo="Nota privada"
              placeholder="Algo que só você e o RH devem ler (opcional)"
              onMudar={setNota}
              descricao="Só o gestor desta 1:1 e o RH leem. Fica fora do e-mail, da exportação e do Portal."
            />
          ) : (
            <div className="reunioes__escolhida">
              <span className="pdi-entregavel__textos">
                <strong>Nota privada</strong>
                <span className="pdi-entregavel__estado">
                  Só o gestor desta 1:1 e o RH leem.
                </span>
              </span>
              <Button
                aria-label="Adicionar nota privada"
                onClick={() => setNotaAberta(true)}
              >
                <IconeMais tamanho={16} />
                Adicionar
              </Button>
            </div>
          )
        ) : null}
        {preparo.temPdi ? (
          <p className="pdi-ajuda">
            <IconeInformacao tamanho={16} />
            {`${preparo.colaborador.nome} tem um PDI em andamento. Os entregáveis da 1:1 não entram no PDI.`}
          </p>
        ) : null}
      </SecaoDoCadastro>

      {preparo.entregaveisAbertos.length > 0 ? (
        <SecaoDoCadastro
          titulo="Entregáveis das 1:1 anteriores"
          descricao="Marque o que já foi feito."
        >
          <ul className="reunioes__lista-simples">
            {preparo.entregaveisAbertos.map((e) => (
              <li key={e.id}>
                <label className="reunioes__marcavel">
                  <input
                    type="checkbox"
                    checked={feitos.includes(e.id)}
                    onChange={() =>
                      setFeitos((f) =>
                        f.includes(e.id)
                          ? f.filter((x) => x !== e.id)
                          : [...f, e.id],
                      )
                    }
                  />
                  <span className="pdi-entregavel__textos">
                    <span className="pdi-entregavel__titulo">{e.titulo}</span>
                    <span className="pdi-entregavel__estado">
                      {`${ROTULO_DO_RESPONSAVEL[e.responsavel]} · da 1:1 de ${dataCurta(e.origem.data)}${
                        e.prazo ? ` · prazo ${dataCurta(e.prazo)}` : ""
                      }`}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </SecaoDoCadastro>
      ) : null}

      <SecaoDoCadastro
        titulo="Entregáveis combinados"
        descricao="O que ficou de ser feito até a próxima conversa. O colaborador acompanha no Portal. Sem título, o entregável não é salvo."
      >
        {entregaveis.length === 0 ? (
          <p className="pdi-ajuda">Nenhum entregável ainda.</p>
        ) : null}
        <ul className="reunioes__lista-simples">
          {entregaveis.map((e, i) => (
            <li key={i} className="reunioes__entregavel-novo">
              <div className="pdi-campo-grupo">
                <label className="pdi-rotulo" htmlFor={`${base}-e${i}`}>
                  {`Entregável ${i + 1}`}
                </label>
                <input
                  id={`${base}-e${i}`}
                  className="pdi-campo"
                  maxLength={200}
                  placeholder="Ex.: revisar o relatório do mês"
                  value={e.titulo}
                  onChange={(ev) =>
                    setEntregaveis((l) =>
                      l.map((x, j) =>
                        j === i ? { ...x, titulo: ev.target.value } : x,
                      ),
                    )
                  }
                />
              </div>
              <div className="pdi-campo-grupo">
                <span className="pdi-rotulo" id={`${base}-r${i}`}>
                  Responsável
                </span>
                <ListaDeEscolha
                  aria-labelledby={`${base}-r${i}`}
                  opcoes={[
                    { valor: "colaborador", rotulo: "Colaborador" },
                    { valor: "gestor", rotulo: "Gestor" },
                  ]}
                  valor={e.responsavel}
                  onMudar={(v) =>
                    setEntregaveis((l) =>
                      l.map((x, j) =>
                        j === i
                          ? {
                              ...x,
                              responsavel: v as EntregavelNovo["responsavel"],
                            }
                          : x,
                      ),
                    )
                  }
                />
              </div>
              <div className="pdi-campo-grupo">
                <label className="pdi-rotulo" htmlFor={`${base}-p${i}`}>
                  Prazo <span className="pdi-opcional">(opcional)</span>
                </label>
                <input
                  id={`${base}-p${i}`}
                  type="date"
                  className="pdi-campo"
                  value={e.prazo ?? ""}
                  onChange={(ev) =>
                    setEntregaveis((l) =>
                      l.map((x, j) =>
                        j === i ? { ...x, prazo: ev.target.value || null } : x,
                      ),
                    )
                  }
                />
              </div>
              <IconButton
                label={`Remover o entregável ${i + 1}`}
                icon={<IconeRemover tamanho={16} />}
                variant="subtle"
                onClick={() =>
                  setEntregaveis((l) => l.filter((_, j) => j !== i))
                }
              />
              <label className="reunioes__marcavel">
                <input
                  type="checkbox"
                  checked={e.levarProxima}
                  onChange={() =>
                    setEntregaveis((l) =>
                      l.map((x, j) =>
                        j === i ? { ...x, levarProxima: !x.levarProxima } : x,
                      ),
                    )
                  }
                />
                Levar para a próxima 1:1
              </label>
            </li>
          ))}
        </ul>
        <div>
          <Button
            onClick={() => setEntregaveis((l) => [...l, NOVO_ENTREGAVEL])}
          >
            <IconeMais tamanho={16} />
            Adicionar entregável
          </Button>
        </div>
      </SecaoDoCadastro>

      <SecaoDoCadastro
        titulo="Aviso"
        descricao="O colaborador recebe um e-mail com a data da conversa e os entregáveis."
      >
        <label className="reunioes__marcavel">
          <input
            type="checkbox"
            checked={preparo.emailDisponivel && avisarPorEmail}
            disabled={!preparo.emailDisponivel}
            aria-describedby={
              preparo.emailDisponivel ? undefined : `${base}-sem-email`
            }
            onChange={() => setAvisarPorEmail((v) => !v)}
          />
          Avisar o colaborador por e-mail
        </label>
        {!preparo.emailDisponivel ? (
          <p id={`${base}-sem-email`} className="pdi-ajuda">
            {MOTIVO_SEM_EMAIL}
          </p>
        ) : null}
      </SecaoDoCadastro>
    </>
  ) : null;

  return (
    <CadastroEmEtapas
      tituloId={tituloId}
      titulo="Registrar 1:1"
      descricao="Registre uma conversa que já aconteceu entre gestor e colaborador."
      rotuloVoltar="Voltar para as 1:1"
      onVoltarDaPagina={onVoltar}
      etapas={etapas}
      atual={atual}
      alcancada={alcancada}
      onIrParaEtapa={(i) => {
        if (i === 0 || preparo) setAtual(i);
      }}
      onSubmit={(e) => void aoEnviar(e)}
      rotuloConcluir="Salvar 1:1"
      rotuloDoProximo="Próximo: Registro"
      ocupado={salvando}
      principalDesabilitado={atual === 0 && !!colaboradorId && !preparo}
      paineis={[etapa1, etapa2]}
      mensagem={
        falha ? (
          <p className="pdi-erro" role="alert">
            {falha}
          </p>
        ) : undefined
      }
    />
  );
}

function EtapaQuem({
  base,
  pessoas,
  colaboradorId,
  onTrocar,
  preparo,
  lembrando,
  onLembrar,
  gestor,
  onGestor,
  data,
  onData,
  horario,
  onHorario,
  hoje,
  erros,
}: {
  readonly base: string;
  readonly pessoas: PessoasParaRegistrar | null;
  readonly colaboradorId: string;
  readonly onTrocar: () => void;
  readonly preparo: PreparoDa1a1 | null;
  readonly lembrando: boolean;
  readonly onLembrar: () => void;
  readonly gestor: string;
  readonly onGestor: (id: string) => void;
  readonly data: string;
  readonly onData: (d: string) => void;
  readonly horario: string;
  readonly onHorario: (h: string) => void;
  readonly hoje: string;
  readonly erros: ErrosDaEtapa1;
}) {
  const escolhida =
    pessoas?.itens.find((p) => p.colaborador.id === colaboradorId) ?? null;
  const opcoesDeGestor = useMemo(() => {
    const lista: Ref[] = (pessoas?.itens ?? [])
      .map((p) => p.colaborador)
      .filter((p) => p.id !== colaboradorId);
    const sugerido = preparo?.gestorSugerido;
    if (sugerido && !lista.some((p) => p.id === sugerido.id))
      lista.unshift(sugerido);
    return [
      {
        valor: RH,
        rotulo: "RH",
        descricao: "A conversa foi conduzida pelo RH",
      },
      ...lista.map((p) => ({ valor: p.id, rotulo: p.nome })),
    ];
  }, [pessoas, colaboradorId, preparo]);

  return (
    <>
      <SecaoDoCadastro
        titulo="Colaborador"
        descricao="Com quem foi a conversa."
      >
        {escolhida || preparo ? (
          <div className="reunioes__escolhida">
            <span className="pdi-entregavel__textos">
              <strong>
                {escolhida?.colaborador.nome ?? preparo?.colaborador.nome}
              </strong>
              <span className="pdi-entregavel__estado">
                {escolhida?.cargo?.nome ?? "Sem cargo"}
              </span>
            </span>
            <Button variant="subtle" onClick={onTrocar}>
              Trocar
            </Button>
          </div>
        ) : (
          <Esqueleto rotulo="Carregando a pessoa…" linhas={3} compacto />
        )}
      </SecaoDoCadastro>
      <SecaoDoCadastro
        titulo="Quando"
        descricao="A data em que a conversa aconteceu."
      >
        <LinhaDoCadastro
          rotulo="Gestor"
          ajuda="Vem do cadastro da pessoa."
          grupo={false}
        >
          {preparo && !preparo.podeTrocarGestor ? (
            <p className="pdi-rotulo">{preparo.gestorSugerido?.nome}</p>
          ) : (
            <div className="pdi-campo-grupo">
              <ListaDeEscolha
                aria-label="Gestor"
                opcoes={opcoesDeGestor}
                valor={gestor}
                disabled={!preparo}
                onMudar={onGestor}
              />
              {preparo && !preparo.gestorDoCadastro ? (
                <p className="pdi-ajuda">
                  <IconeInformacao tamanho={16} />
                  Esta pessoa não tem gestor no cadastro: a 1:1 fica com o RH,
                  ou escolha quem conduziu.
                </p>
              ) : preparo && gestor !== RH ? (
                // Revisão T222 (item 11): a 1:1 é com o gestor do cadastro.
                <div className="pdi-faixa" role="note">
                  <IconeInformacao tamanho={16} />
                  <span className="pdi-faixa__texto">
                    <span>
                      {`A 1:1 é com ${opcoesDeGestor.find((o) => o.valor === gestor)?.rotulo ?? "o gestor"}.`}
                    </span>
                    {preparo.podeLembrar ? (
                      <span>
                        <Button
                          disabled={lembrando || !preparo.emailDisponivel}
                          title={
                            preparo.emailDisponivel
                              ? undefined
                              : MOTIVO_SEM_EMAIL
                          }
                          onClick={onLembrar}
                        >
                          <IconeEnviar tamanho={16} />
                          Enviar lembrete de 1:1
                        </Button>
                      </span>
                    ) : null}
                  </span>
                </div>
              ) : null}
            </div>
          )}
        </LinhaDoCadastro>
        <LinhaDoCadastro rotulo="Data" paraId={`${base}-data`}>
          <div className="pdi-campo-grupo pdi-campo-grupo--curto">
            <input
              id={`${base}-data`}
              type="date"
              className="pdi-campo"
              max={hoje}
              value={data}
              aria-invalid={erros.data ? true : undefined}
              aria-describedby={erros.data ? `${base}-data-erro` : undefined}
              onChange={(e) => onData(e.target.value)}
            />
            {erros.data ? (
              <p id={`${base}-data-erro`} className="pdi-erro" role="alert">
                {erros.data}
              </p>
            ) : null}
          </div>
        </LinhaDoCadastro>
        <LinhaDoCadastro
          rotulo="Horário"
          ajuda="Opcional."
          paraId={`${base}-horario`}
        >
          <div className="pdi-campo-grupo pdi-campo-grupo--curto">
            <input
              id={`${base}-horario`}
              type="time"
              className="pdi-campo"
              value={horario}
              aria-invalid={erros.horario ? true : undefined}
              onChange={(e) => onHorario(e.target.value)}
            />
            {erros.horario ? (
              <p className="pdi-erro" role="alert">
                {erros.horario}
              </p>
            ) : null}
          </div>
        </LinhaDoCadastro>
      </SecaoDoCadastro>
    </>
  );
}

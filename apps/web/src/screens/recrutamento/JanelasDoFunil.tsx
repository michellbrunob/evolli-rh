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
import { useEffect, useMemo, useRef, useState } from "react";
import { FormActions } from "../../components";
import { Button, Dialog } from "../../ui";
import { IconeBuscar, IconeMaleta, IconeSucesso } from "../../ui/icones";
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

/**
 * R-14 — a escolha do motivo: um campo que abre a lista, com busca, os
 * usados recentemente, os criados pelo RH e os padrões em grupos. Escrever
 * um nome novo (2 letras ou mais) oferece "Usar “…”".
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
  const buscaRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (aberta) buscaRef.current?.focus();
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
  const grupos = useMemo(() => {
    const lista: { grupo: string; opcoes: OpcaoDeMotivo[] }[] = [];
    if (!termo && motivos?.recentes?.length) {
      lista.push({
        grupo: "Usados recentemente",
        opcoes: motivos.recentes.map((m) => {
          const escolha: MotivoEscolhido =
            "codigo" in m ? { codigo: m.codigo } : { proprioId: m.proprioId };
          return {
            chave: `recente-${chaveDe(escolha)}`,
            nome: m.nome,
            grupo: "Usados recentemente",
            escolha,
          };
        }),
      });
    }
    for (const o of opcoes) {
      if (
        termo &&
        !semAcento(o.nome).includes(termo) &&
        !semAcento(o.grupo).includes(termo)
      )
        continue;
      const g = lista.find((x) => x.grupo === o.grupo);
      if (g) g.opcoes.push(o);
      else lista.push({ grupo: o.grupo, opcoes: [o] });
    }
    return lista;
  }, [opcoes, termo, motivos]);

  const igual = opcoes.find((o) => semAcento(o.nome) === termo);
  const novo = busca.trim();
  const podeCriar = novo.length >= 2 && !igual;

  function escolher(escolha: MotivoEscolhido, nome: string) {
    onEscolher(escolha, nome);
    setAberta(false);
    setBusca("");
    gatilhoRef.current?.focus();
  }

  return (
    <div className="recrut__motivo">
      <button
        ref={gatilhoRef}
        type="button"
        className="recrut__motivo-gatilho"
        aria-haspopup="listbox"
        aria-expanded={aberta}
        aria-labelledby="rotulo-motivo motivo-escolhido"
        aria-invalid={erro || undefined}
        onClick={() => setAberta((a) => !a)}
      >
        <span
          id="motivo-escolhido"
          className={valor ? undefined : "recrut__mudo"}
        >
          {valor ? valor.nome : "Escolha ou escreva o motivo"}
        </span>
      </button>
      {aberta ? (
        <div
          className="recrut__motivo-painel"
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation();
              setAberta(false);
              gatilhoRef.current?.focus();
            }
          }}
        >
          <label className="recrut__busca">
            <span className="recrut__so-leitor">
              Buscar ou escrever o motivo
            </span>
            <IconeBuscar tamanho={16} />
            <input
              ref={buscaRef}
              type="search"
              placeholder="Buscar ou escrever o motivo"
              value={busca}
              maxLength={LIMITES.motivoNome}
              onChange={(e) => setBusca(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && podeCriar) {
                  e.preventDefault();
                  escolher({ novo }, novo);
                }
              }}
            />
          </label>
          <div
            className="recrut__motivo-lista"
            role="listbox"
            aria-label="Motivos"
          >
            {motivos === null ? (
              <span className="recrut__mudo">Carregando motivos…</span>
            ) : null}
            {podeCriar ? (
              <button
                type="button"
                role="option"
                aria-selected={false}
                className="recrut__motivo-opcao"
                onClick={() => escolher({ novo }, novo)}
              >
                <strong>Usar “{novo}”</strong>
                <span className="recrut__mudo">
                  Escreva o motivo do seu jeito. Fica salvo para as próximas
                  reprovações.
                </span>
              </button>
            ) : novo.length === 1 ? (
              <span className="recrut__mudo">
                Escreva pelo menos 2 letras para criar um motivo.
              </span>
            ) : null}
            {grupos.map((g) => (
              <div key={g.grupo} role="group" aria-label={g.grupo}>
                <strong className="recrut__contador">{g.grupo}</strong>
                {g.opcoes.map((o) => {
                  const marcado =
                    valor !== null &&
                    chaveDe(valor.escolha) === chaveDe(o.escolha);
                  return (
                    <button
                      key={o.chave}
                      type="button"
                      role="option"
                      aria-selected={marcado}
                      className="recrut__motivo-opcao"
                      onClick={() => escolher(o.escolha, o.nome)}
                    >
                      <span>{o.nome}</span>
                      {o.grupo === "Criados pelo RH" ? (
                        <span className="recrut__mudo">criado pelo RH</span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            ))}
            {motivos && grupos.length === 0 && !podeCriar ? (
              <span className="recrut__mudo">Nenhum motivo com esse nome.</span>
            ) : null}
            {!novo && motivos ? (
              <span className="recrut__mudo">
                Não achou? Escreva o motivo do seu jeito para criar um. Ele fica
                salvo para as próximas reprovações.
              </span>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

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
    setAvisar(true);
    setPrevia(null);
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
  const rotulo = ocupado ? "Reprovando…" : rotuloDoReprovar(n, avisar);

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
        avisar,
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
      descricao="Escolha o motivo. Quem se candidatou não vê o motivo nem o comentário."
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
                {NOME_DA_ETAPA[um.etapa]}
                <span aria-hidden="true"> → </span>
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
          <span className="recrut__contador">
            {comentario.length} / {LIMITES.comentario} · Só o RH vê. Fica no
            histórico {n > 1 ? "de cada candidatura" : "da candidatura"}.
          </span>
        </label>

        <div className="recrut__aviso-email">
          <label className="recrut__opcao">
            <input
              type="checkbox"
              role="switch"
              checked={avisar}
              disabled={ocupado}
              onChange={(e) => setAvisar(e.target.checked)}
            />
            <span>
              <strong>Avisar por e-mail</strong>
              <br />
              <span className="recrut__mudo">
                Mensagem cordial agradecendo a participação, sem citar o motivo.
                Quem já recebeu não recebe de novo.
              </span>
            </span>
          </label>
          <div className="recrut__aviso-email-para">
            <span className="recrut__mudo">Para</span>
            <span
              className={avisar ? undefined : "recrut__riscado"}
              style={{ flex: 1, minWidth: 0 }}
            >
              {um?.email ?? (n === 1 ? "1 pessoa" : `${n} pessoas`)}
            </span>
            <Button
              variant="subtle"
              onClick={() =>
                cliente
                  .previaDoEmail("reprovacao", vagaId)
                  .then(setPrevia)
                  .catch(() => setErro("Não foi possível mostrar a prévia."))
              }
            >
              Ver e-mail
            </Button>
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
        </div>
        {erro ? (
          <p className="recrut__erro" role="alert">
            {erro}
          </p>
        ) : null}
      </div>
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

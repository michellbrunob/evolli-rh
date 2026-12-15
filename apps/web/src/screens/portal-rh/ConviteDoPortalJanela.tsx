/**
 * T224 — "Convidar <nome> para o Portal" (D2), aberta pela ficha.
 *
 * O que a pessoa vai encontrar, o acesso individual, para onde vai o convite
 * (com a prévia do e-mail) e — marcado por padrão — "aproveitar e convidar
 * mais N pessoas": as outras prontas para receber (com e-mail, sem conta e
 * sem convite valendo). Já convidada: reenviar (link novo) ou revogar. Já no
 * Portal ou sem e-mail: só o aviso.
 */
import { useEffect, useMemo, useState } from "react";
import {
  enviarConvites,
  obterConvites,
  revogarConvite,
  type PessoaDoConvite,
} from "../../api/portalClient";
import { Button, StatusBadge } from "../../components";
import { formatarInstante } from "../../format/data";
import { plural } from "../../format/plural";
import { Dialog } from "../../ui";
import {
  IconeBeneficios,
  IconeCasa,
  IconeEnviar,
  IconeFolha,
  IconeInformacao,
  IconePesquisas,
  IconeRecomendacao,
} from "../../ui/icones";
import { PreviaDoConviteJanela } from "./PreviaDoConviteJanela";
import { iniciaisDe, primeiroNomeDe, pronto } from "./situacaoNoPortal";
import "./PortalRh.css";
import "./ConviteDoPortalJanela.css";
import { Esqueleto } from "../../ui/movimento";

export interface ConviteDoPortalJanelaProps {
  readonly aberto: boolean;
  readonly colaboradorId: string;
  readonly nome: string;
  readonly onFechar: () => void;
  /** Depois de enviar ou revogar: a ficha relê a situação. */
  readonly onConcluido?: (mensagem: string) => void;
}

// F-32 — 3 cartões de uma linha (sem "Avisos": o mural fica para a fatia 2).
const ENCONTRA: readonly [typeof IconeBeneficios, string, string][] = [
  [IconeBeneficios, "Benefícios", "Os da própria pessoa"],
  [IconePesquisas, "Pesquisas", "Enviadas pela empresa"],
  [IconeFolha, "Férias e holerite", "Saldo, pedidos e holerites"],
];

/** F-34 — a lista do "convidar mais" mostra os primeiros; o resto, sob pedido. */
const PRIMEIROS_DA_LISTA = 5;

/**
 * "3 ainda não acessaram; 2 têm e-mail e podem receber agora." — com plural
 * e concordância ("1 ainda não acessou; 1 tem e-mail e pode receber agora.").
 */
export function textoDoConvidarMais(
  foraDoPortal: number,
  prontos: number,
): string {
  const acessar =
    foraDoPortal === 1 ? "ainda não acessou" : "ainda não acessaram";
  if (prontos === 0) {
    return `${foraDoPortal} ${acessar}; nenhuma pode receber agora.`;
  }
  const receber =
    prontos === 1
      ? "tem e-mail e pode receber agora"
      : "têm e-mail e podem receber agora";
  return `${foraDoPortal} ${acessar}; ${prontos} ${receber}.`;
}

/** O selo de cada pessoa no "convidar mais" (textos neutros de gênero). */
function seloDoConvidarMais(p: PessoaDoConvite): string {
  if (p.situacao === "sem_email") return "Sem e-mail";
  return p.situacao === "expirado" ? "Convite vencido" : "Não convidado(a)";
}

export function ConviteDoPortalJanela({
  aberto,
  colaboradorId,
  nome,
  onFechar,
  onConcluido,
}: ConviteDoPortalJanelaProps) {
  const [pessoas, setPessoas] = useState<PessoaDoConvite[] | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [aproveitar, setAproveitar] = useState(true);
  const [outros, setOutros] = useState<ReadonlySet<string>>(new Set());
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [previa, setPrevia] = useState(false);
  const [listaToda, setListaToda] = useState(false);
  const primeiro = primeiroNomeDe(nome);

  useEffect(() => {
    if (!aberto) return;
    let vivo = true;
    setPessoas(null);
    setFalhou(false);
    setErro(null);
    setListaToda(false);
    obterConvites().then(
      (r) => {
        if (!vivo) return;
        setPessoas(r.pessoas);
        setOutros(
          new Set(
            r.pessoas
              .filter(
                (p) => p.colaboradorId !== colaboradorId && pronto(p.situacao),
              )
              .map((p) => p.colaboradorId),
          ),
        );
      },
      () => vivo && setFalhou(true),
    );
    return () => {
      vivo = false;
    };
  }, [aberto, colaboradorId]);

  const esta = pessoas?.find((p) => p.colaboradorId === colaboradorId) ?? null;
  const prontos = useMemo(
    () =>
      (pessoas ?? []).filter(
        (p) => p.colaboradorId !== colaboradorId && pronto(p.situacao),
      ),
    [pessoas, colaboradorId],
  );
  // D-27 — a lista mostra também quem não tem e-mail (caixa bloqueada): os
  // prontos primeiro, depois os sem e-mail. Quem já tem convite valendo fica
  // fora (reenvio é pela lista do Portal ou pela ficha de cada pessoa).
  const naLista = useMemo(
    () => [
      ...prontos,
      ...(pessoas ?? []).filter(
        (p) => p.colaboradorId !== colaboradorId && p.situacao === "sem_email",
      ),
    ],
    [pessoas, prontos, colaboradorId],
  );
  // Os outros que ainda não acessaram (sem conta no Portal, por qualquer motivo).
  const foraDoPortal = (pessoas ?? []).filter(
    (p) =>
      p.colaboradorId !== colaboradorId &&
      p.situacao !== "no_portal" &&
      p.situacao !== "outra_conta",
  ).length;
  const semEmail = (pessoas ?? []).filter(
    (p) => p.situacao === "sem_email",
  ).length;
  const situacao = esta?.situacao ?? null;
  const podeEnviar =
    situacao === "nao_convidado" ||
    situacao === "expirado" ||
    situacao === "convidado";
  const extras = aproveitar ? [...outros] : [];
  const total = (podeEnviar ? 1 : 0) + extras.length;

  async function enviar() {
    setEnviando(true);
    setErro(null);
    try {
      const ids = [...(podeEnviar ? [colaboradorId] : []), ...extras];
      const r = await enviarConvites(ids);
      onConcluido?.(
        `${plural(r.enviados, "convite enviado", "convites enviados")}.`,
      );
      onFechar();
    } catch {
      setErro("Não foi possível enviar agora. Tente de novo.");
    } finally {
      setEnviando(false);
    }
  }

  async function revogar() {
    setEnviando(true);
    setErro(null);
    try {
      await revogarConvite(colaboradorId);
      onConcluido?.(`O convite de ${primeiro} foi cancelado.`);
      onFechar();
    } catch {
      setErro("Não foi possível cancelar o convite agora.");
    } finally {
      setEnviando(false);
    }
  }

  const rotuloEnviar =
    situacao === "convidado" && extras.length === 0
      ? "Reenviar convite"
      : `Enviar ${plural(total, "convite", "convites")}`;

  return (
    <>
      <Dialog
        aberto={aberto && !previa}
        className="convite-janela"
        titulo={`Convidar ${primeiro} para o Portal`}
        subtitulo="A pessoa cria a própria conta e passa a ver as próprias informações."
        icone={<IconeCasa tamanho={26} />}
        bloqueado={enviando}
        onFechar={onFechar}
        rodape={
          <div className="portal-rh-convite__rodape">
            {semEmail > 0 ? (
              <span className="portal-rh-convite__nota">
                <IconeInformacao tamanho={16} />
                {`${semEmail} sem e-mail ${semEmail === 1 ? "fica" : "ficam"} para depois`}
              </span>
            ) : null}
            <span className="portal-rh-convite__rodape-acoes">
              {situacao === "convidado" ? (
                <Button
                  type="button"
                  variant="subtle"
                  disabled={enviando}
                  onClick={() => void revogar()}
                >
                  Revogar convite
                </Button>
              ) : null}
              <Button
                type="button"
                variant="secondary"
                disabled={enviando}
                onClick={onFechar}
              >
                Cancelar
              </Button>
              {total > 0 ? (
                <Button
                  type="button"
                  disabled={enviando}
                  onClick={() => void enviar()}
                  aria-busy={enviando}
                >
                  <IconeEnviar tamanho={16} />
                  {enviando ? "Enviando…" : rotuloEnviar}
                </Button>
              ) : null}
            </span>
          </div>
        }
      >
        <div className="portal-rh-convite__corpo">
          {falhou ? (
            <p role="alert">Não foi possível carregar o convite agora.</p>
          ) : !pessoas ? (
            <Esqueleto rotulo="Carregando…" linhas={3} compacto />
          ) : (
            <>
              <h3 className="portal-rh__ve-titulo">
                O que {primeiro} vai encontrar
              </h3>
              <ul className="portal-rh-convite__cartoes">
                {ENCONTRA.map(([Icone, titulo, texto]) => (
                  <li key={titulo} className="portal-rh-convite__cartao">
                    <span
                      className="portal-rh-convite__cartao-icone"
                      aria-hidden="true"
                    >
                      <Icone tamanho={20} />
                    </span>
                    <span className="portal-rh-convite__cartao-texto">
                      <strong>{titulo}</strong>
                      <span className="portal-rh__pessoa-sub">{texto}</span>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="portal-rh-convite__faixa">
                <IconeRecomendacao tamanho={18} />
                Acesso individual: {primeiro} vê só as próprias informações,
                nunca as de outras pessoas.
              </p>
              {situacao === "no_portal" ? (
                <p role="status">{`${primeiro} já acessa o Portal.`}</p>
              ) : situacao === "sem_email" || !esta ? (
                <p role="status">
                  {`${primeiro} não tem e-mail no cadastro. Cadastre o e-mail na edição do colaborador para enviar o convite.`}
                </p>
              ) : situacao === "outra_conta" ? (
                <p role="status">{`${primeiro} já acessa o sistema por outra conta.`}</p>
              ) : (
                <div className="portal-rh-convite__destino convite-janela__destino">
                  <span className="portal-rh__avatar" aria-hidden="true">
                    {iniciaisDe(nome)}
                  </span>
                  <span className="convite-janela__destino-texto">
                    <p>
                      O convite vai para <strong>{esta.email}</strong>
                    </p>
                    <p className="portal-rh__pessoa-sub">
                      {situacao === "convidado" && esta.expiraEm
                        ? `Já há um convite valendo até ${formatarInstante(esta.expiraEm).split(" às ")[0]}. Reenviar gera um link novo e o anterior deixa de valer.`
                        : "Link válido por 7 dias · pode ser reenviado depois"}
                    </p>
                  </span>
                  <button
                    type="button"
                    className="portal-rh-convite__link convite-janela__ver"
                    onClick={() => setPrevia(true)}
                  >
                    Ver e-mail
                  </button>
                </div>
              )}
              {naLista.length > 0 ? (
                <div className="portal-rh-convite__mais">
                  {prontos.length > 0 ? (
                    <label className="portal-rh-convite__mais-cabeca">
                      <input
                        type="checkbox"
                        checked={aproveitar}
                        onChange={(e) => setAproveitar(e.target.checked)}
                      />
                      <span>
                        {`Aproveitar e convidar mais ${plural(prontos.length, "pessoa", "pessoas")}`}
                        <span className="portal-rh__pessoa-sub">
                          {textoDoConvidarMais(foraDoPortal, prontos.length)}
                        </span>
                      </span>
                    </label>
                  ) : (
                    // Só gente sem e-mail: nada a marcar, só a lista.
                    <p className="portal-rh-convite__mais-cabeca">
                      <span>
                        Ainda não acessaram
                        <span className="portal-rh__pessoa-sub">
                          {textoDoConvidarMais(foraDoPortal, 0)}
                        </span>
                      </span>
                    </p>
                  )}
                  {aproveitar || prontos.length === 0 ? (
                    <ul
                      className="portal-rh-convite__lista"
                      aria-label="Pessoas para convidar"
                    >
                      {(listaToda
                        ? naLista
                        : naLista.slice(0, PRIMEIROS_DA_LISTA)
                      ).map((p) => (
                        <li key={p.colaboradorId}>
                          <label
                            className={
                              p.situacao === "sem_email"
                                ? "portal-rh-convite__pessoa convite-janela__pessoa--bloqueada"
                                : "portal-rh-convite__pessoa"
                            }
                          >
                            <input
                              type="checkbox"
                              // Sem e-mail: não dá para convidar (caixa bloqueada).
                              disabled={p.situacao === "sem_email"}
                              checked={
                                p.situacao !== "sem_email" &&
                                outros.has(p.colaboradorId)
                              }
                              onChange={() =>
                                setOutros((s) => {
                                  const n = new Set(s);
                                  if (n.has(p.colaboradorId))
                                    n.delete(p.colaboradorId);
                                  else n.add(p.colaboradorId);
                                  return n;
                                })
                              }
                            />
                            <span
                              className="portal-rh__avatar"
                              aria-hidden="true"
                            >
                              {iniciaisDe(p.nome)}
                            </span>
                            <span className="portal-rh-convite__nome">
                              {p.nome}
                            </span>
                            <StatusBadge
                              variant={
                                p.situacao === "sem_email"
                                  ? "danger"
                                  : p.situacao === "expirado"
                                    ? "warning"
                                    : "neutral"
                              }
                            >
                              {seloDoConvidarMais(p)}
                            </StatusBadge>
                          </label>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {(aproveitar || prontos.length === 0) &&
                  !listaToda &&
                  naLista.length > PRIMEIROS_DA_LISTA ? (
                    <button
                      type="button"
                      className="portal-rh-convite__link portal-rh-convite__ver-mais"
                      onClick={() => setListaToda(true)}
                    >
                      {`Ver mais ${naLista.length - PRIMEIROS_DA_LISTA}`}
                    </button>
                  ) : null}
                </div>
              ) : null}
              {erro ? (
                <p className="portal-rh__erro" role="alert">
                  {erro}
                </p>
              ) : null}
            </>
          )}
        </div>
      </Dialog>
      <PreviaDoConviteJanela
        aberto={aberto && previa}
        colaboradorId={colaboradorId}
        onFechar={() => setPrevia(false)}
      />
    </>
  );
}

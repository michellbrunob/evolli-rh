/**
 * T224 (paridade) — "Pedidos do Portal" no RH: dependente, conta bancária,
 * formação acadêmica e troca na escala que as pessoas pediram. Aprovar grava
 * o registro (a troca é só a decisão: o RH ajusta o quadro); recusar pede o
 * motivo, que a pessoa vê no Portal.
 */
import { useEffect, useId, useState } from "react";
import {
  aprovarPedidoDoPortal,
  listarPedidosDoPortal,
  recusarPedidoDoPortal,
  type PedidoAoRh,
} from "../../api/portalClient";
import { Button, StatusBadge } from "../../components";
import { formatarDiaCivil, formatarInstante } from "../../format/data";
import { Dialog } from "../../ui";
import { IconeSucesso } from "../../ui/icones";
import { Esqueleto } from "../../ui/movimento";

const TIPO: Readonly<Record<PedidoAoRh["tipo"], string>> = {
  dependente: "Dependente",
  conta_bancaria: "Conta bancária",
  formacao: "Formação acadêmica",
  troca_escala: "Troca na escala",
};

const TIPO_DE_CONTA: Readonly<Record<string, string>> = {
  corrente: "Corrente",
  poupanca: "Poupança",
  salario: "Salário",
  pagamento: "Pagamento",
};

const TIPO_DE_FORMACAO: Readonly<Record<string, string>> = {
  graduacao: "Graduação",
  pos: "Pós-graduação",
  mba: "MBA",
  mestrado: "Mestrado",
  doutorado: "Doutorado",
  tecnico: "Técnico",
  tecnologo: "Tecnólogo",
  ensino_medio: "Ensino médio",
  curso_livre: "Curso livre",
  certificacao: "Certificação",
  outro: "Outro",
};

const PARENTESCO: Readonly<Record<string, string>> = {
  conjuge: "Cônjuge",
  filho: "Filho(a)",
  pai_mae: "Pai ou mãe",
  irmao: "Irmão(ã)",
  outro: "Outro",
};

const texto = (v: unknown): string =>
  typeof v === "string" && v.trim() !== "" ? v : "—";
const dia = (v: unknown): string =>
  typeof v === "string" && v !== "" ? formatarDiaCivil(v) : "—";

/** O conteúdo do pedido em linhas rótulo/valor (sem jargão técnico). */
export function linhasDoPedido(p: PedidoAoRh): [string, string][] {
  const c = p.conteudo;
  switch (p.tipo) {
    case "conta_bancaria":
      return [
        ["Banco", texto(c.banco)],
        ["Tipo", TIPO_DE_CONTA[String(c.tipo)] ?? texto(c.tipo)],
        ["Agência", texto(c.agencia)],
        ["Conta", texto(c.conta)],
        ["Chave PIX", texto(c.pix)],
        ["Conta principal", c.principal === false ? "Não" : "Sim"],
      ];
    case "formacao":
      return [
        ["Tipo", TIPO_DE_FORMACAO[String(c.tipo)] ?? texto(c.tipo)],
        ["Instituição", texto(c.instituicao)],
        ["Curso", texto(c.curso)],
        [
          "Carga horária",
          typeof c.cargaHoraria === "number" ? `${c.cargaHoraria} horas` : "—",
        ],
        ["Início", dia(c.inicio)],
        ["Conclusão", c.conclusao ? dia(c.conclusao) : "Cursando"],
      ];
    case "dependente":
      return [
        ["Nome", texto(c.nome)],
        ["Parentesco", PARENTESCO[String(c.parentesco)] ?? texto(c.parentesco)],
        ["Nascimento", dia(c.dataNascimento)],
        ["CPF", texto(c.cpf)],
        ["Telefone", texto(c.telefone)],
        ["E-mail", texto(c.email)],
      ];
    case "troca_escala":
      return [
        ["Pedido", c.tipo === "folga" ? "Troca de folga" : "Troca de turno"],
        ["Dia", dia(c.dia)],
        ["Dia desejado", dia(c.diaDesejado)],
        ["Mensagem", texto(c.mensagem)],
      ];
  }
}

function Situacao({ s }: { readonly s: PedidoAoRh["situacao"] }) {
  switch (s) {
    case "aprovada":
      return <StatusBadge variant="success">Aprovado</StatusBadge>;
    case "recusada":
      return <StatusBadge variant="danger">Recusado</StatusBadge>;
    case "cancelada":
      return <StatusBadge variant="neutral">Cancelado</StatusBadge>;
    case "aguardando_gestor":
      return <StatusBadge variant="info">Aguardando o gestor</StatusBadge>;
    default:
      return <StatusBadge variant="warning">Aguardando o RH</StatusBadge>;
  }
}

export function PedidosDoPortal({
  onPendentes,
}: {
  /** O número de pendentes, para o contador da aba. */
  readonly onPendentes?: (n: number) => void;
} = {}) {
  const [situacao, setSituacao] = useState<"pendente" | "decididas">(
    "pendente",
  );
  const [dados, setDados] = useState<{
    itens: PedidoAoRh[];
    pendentes: number;
  } | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [vez, setVez] = useState(0);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [recusando, setRecusando] = useState<PedidoAoRh | null>(null);
  const [motivo, setMotivo] = useState("");
  const [motivoErro, setMotivoErro] = useState<string | null>(null);
  const motivoId = useId();

  useEffect(() => {
    let vivo = true;
    listarPedidosDoPortal(situacao).then(
      (d) => {
        if (!vivo) return;
        setDados(d);
        setFalhou(false);
        onPendentes?.(d.pendentes);
      },
      () => vivo && setFalhou(true),
    );
    return () => {
      vivo = false;
    };
    // `onPendentes` é só aviso para fora: não recarrega a lista.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [situacao, vez]);

  async function aprovar(p: PedidoAoRh) {
    setOcupado(p.id);
    setErro(null);
    try {
      await aprovarPedidoDoPortal(p.id);
      setAviso(
        p.tipo === "troca_escala"
          ? `Troca de ${p.colaborador.nome} aprovada. Ajuste o quadro da escala.`
          : `Pedido de ${TIPO[p.tipo].toLowerCase()} de ${p.colaborador.nome} aprovado e gravado no cadastro.`,
      );
    } catch {
      setErro(
        "Não foi possível aprovar agora. O pedido pode já ter sido decidido.",
      );
    } finally {
      setOcupado(null);
      setVez((v) => v + 1);
    }
  }

  async function confirmarRecusa() {
    if (!recusando) return;
    const t = motivo.trim();
    if (t === "") {
      setMotivoErro("Diga o motivo. A pessoa vê esta mensagem no Portal.");
      return;
    }
    if (t.length > 500) {
      setMotivoErro("Use até 500 caracteres.");
      return;
    }
    setOcupado(recusando.id);
    try {
      await recusarPedidoDoPortal(recusando.id, t);
      setAviso(`Pedido de ${recusando.colaborador.nome} recusado.`);
      setRecusando(null);
      setMotivo("");
      setVez((v) => v + 1);
    } catch {
      setMotivoErro(
        "Não foi possível recusar agora. O pedido pode já ter sido decidido.",
      );
    } finally {
      setOcupado(null);
    }
  }

  return (
    <>
      <div
        className="portal-rh__pilulas"
        role="group"
        aria-label="Situação dos pedidos"
      >
        <button
          type="button"
          className="portal-rh__pilula"
          aria-pressed={situacao === "pendente"}
          onClick={() => setSituacao("pendente")}
        >
          {`Pendentes · ${dados?.pendentes ?? 0}`}
        </button>
        <button
          type="button"
          className="portal-rh__pilula"
          aria-pressed={situacao === "decididas"}
          onClick={() => setSituacao("decididas")}
        >
          Decididos
        </button>
      </div>
      <div aria-live="polite">
        {aviso ? (
          <p className="portal-rh__aviso" role="status">
            <IconeSucesso tamanho={18} />
            {aviso}
          </p>
        ) : null}
        {erro ? (
          <p className="portal-rh__erro" role="alert">
            {erro}
          </p>
        ) : null}
      </div>
      {falhou && !dados ? (
        <div className="portal-rh__estado" role="alert">
          <p>Não foi possível carregar os pedidos agora.</p>
          <Button
            type="button"
            variant="secondary"
            onClick={() => setVez((v) => v + 1)}
          >
            Tentar de novo
          </Button>
        </div>
      ) : !dados ? (
        <Esqueleto rotulo="Carregando…" linhas={3} compacto />
      ) : dados.itens.length === 0 ? (
        <p className="portal-rh__vazio">
          {situacao === "pendente"
            ? "Nenhum pedido esperando o RH."
            : "Nenhum pedido decidido ainda."}
        </p>
      ) : (
        <ul className="portal-rh__alteracoes">
          {dados.itens.map((p) => (
            <li key={p.id}>
              <article
                className="portal-rh__cartao"
                aria-labelledby={`pedido-${p.id}`}
              >
                <div className="portal-rh__alteracao-topo">
                  <h2
                    id={`pedido-${p.id}`}
                    className="portal-rh__cartao-titulo"
                  >
                    {`${TIPO[p.tipo]} · ${p.colaborador.nome}`}
                  </h2>
                  <Situacao s={p.situacao} />
                </div>
                <p className="portal-rh__pessoa-sub">
                  {`Pedido em ${formatarInstante(p.pedidoEm)}`}
                  {p.decididoEm
                    ? ` · decidido em ${formatarInstante(p.decididoEm)}`
                    : ""}
                </p>
                <dl className="portal-rh__pares">
                  {linhasDoPedido(p).map(([rotulo, valor]) => (
                    <div key={rotulo}>
                      <dt>{rotulo}</dt>
                      <dd>{valor}</dd>
                    </div>
                  ))}
                </dl>
                {p.motivoRecusa ? (
                  <p className="portal-rh__pessoa-sub">{`Motivo: ${p.motivoRecusa}`}</p>
                ) : null}
                {p.situacao === "pendente" ||
                p.situacao === "aguardando_gestor" ? (
                  <div className="portal-rh__alteracao-acoes">
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={ocupado !== null}
                      onClick={() => {
                        setRecusando(p);
                        setMotivo("");
                        setMotivoErro(null);
                      }}
                    >
                      Recusar
                    </Button>
                    <Button
                      type="button"
                      disabled={ocupado !== null}
                      onClick={() => void aprovar(p)}
                      aria-busy={ocupado === p.id}
                    >
                      {ocupado === p.id ? "Aprovando…" : "Aprovar"}
                    </Button>
                  </div>
                ) : null}
              </article>
            </li>
          ))}
        </ul>
      )}
      <Dialog
        aberto={recusando !== null}
        titulo="Recusar o pedido"
        {...(recusando ? { subtitulo: recusando.colaborador.nome } : {})}
        bloqueado={ocupado !== null}
        alterado={motivo.trim() !== ""}
        onFechar={() => setRecusando(null)}
        rodape={
          <>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setRecusando(null)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={ocupado !== null}
              onClick={() => void confirmarRecusa()}
            >
              Recusar pedido
            </Button>
          </>
        }
      >
        <label htmlFor={motivoId} className="portal-rh__rotulo">
          Motivo (a pessoa vê no Portal)
        </label>
        <textarea
          id={motivoId}
          className="portal-rh__motivo"
          rows={4}
          maxLength={500}
          value={motivo}
          aria-invalid={motivoErro ? true : undefined}
          aria-describedby={`${motivoId}-ajuda`}
          onChange={(e) => {
            setMotivo(e.target.value);
            setMotivoErro(null);
          }}
        />
        <p
          id={`${motivoId}-ajuda`}
          className={motivoErro ? "portal-rh__erro" : "portal-rh__pessoa-sub"}
          role={motivoErro ? "alert" : undefined}
        >
          {motivoErro ?? `${motivo.length}/500`}
        </p>
      </Dialog>
    </>
  );
}

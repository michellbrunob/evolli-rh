/**
 * T224 — "Alterações de dados" no Portal do RH: o que as pessoas pediram em
 * "Editar meus dados". Aprovar grava no cadastro; recusar pede o motivo (a
 * pessoa vê no Portal). O servidor decide cada requisição.
 */
import { useEffect, useId, useState } from "react";
import {
  aprovarAlteracao,
  listarAlteracoes,
  recusarAlteracao,
  type AlteracaoDeDados,
} from "../../api/portalClient";
import { Button, StatusBadge } from "../../components";
import { formatarInstante } from "../../format/data";
import { Dialog } from "../../ui";
import { IconeSucesso } from "../../ui/icones";
import { Esqueleto } from "../../ui/movimento";

const GENERO: Readonly<Record<string, string>> = {
  feminino: "Feminino",
  masculino: "Masculino",
  outro: "Não binário",
  prefiro_nao_informar: "Prefiro não informar",
};

function valorLegivel(campo: string, valor: string | null): string {
  if (valor === null || valor === "") return "—";
  if (campo === "genero") return GENERO[valor] ?? valor;
  if (campo === "cep" && /^\d{8}$/.test(valor)) {
    return `${valor.slice(0, 5)}-${valor.slice(5)}`;
  }
  return valor;
}

export function AlteracoesDoPortal({
  onPendentes,
}: {
  /** O número de pendentes, para o contador da aba. */
  readonly onPendentes?: (n: number) => void;
} = {}) {
  const [situacao, setSituacao] = useState<"pendente" | "decididas">(
    "pendente",
  );
  const [dados, setDados] = useState<{
    itens: AlteracaoDeDados[];
    pendentes: number;
  } | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [vez, setVez] = useState(0);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [recusando, setRecusando] = useState<AlteracaoDeDados | null>(null);
  const [motivo, setMotivo] = useState("");
  const [motivoErro, setMotivoErro] = useState<string | null>(null);
  const motivoId = useId();

  useEffect(() => {
    let vivo = true;
    listarAlteracoes(situacao).then(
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

  async function aprovar(a: AlteracaoDeDados) {
    setOcupado(a.id);
    setErro(null);
    try {
      await aprovarAlteracao(a.id);
      setAviso(
        `Alteração de ${a.colaborador.nome} aprovada e gravada no cadastro.`,
      );
      setVez((v) => v + 1);
    } catch {
      setErro("Não foi possível aprovar agora. Ela pode já ter sido decidida.");
      setVez((v) => v + 1);
    } finally {
      setOcupado(null);
    }
  }

  async function confirmarRecusa() {
    if (!recusando) return;
    const texto = motivo.trim();
    if (texto === "") {
      setMotivoErro("Diga o motivo. A pessoa vê esta mensagem no Portal.");
      return;
    }
    if (texto.length > 500) {
      setMotivoErro("Use até 500 caracteres.");
      return;
    }
    setOcupado(recusando.id);
    try {
      await recusarAlteracao(recusando.id, texto);
      setAviso(`Alteração de ${recusando.colaborador.nome} recusada.`);
      setRecusando(null);
      setMotivo("");
      setVez((v) => v + 1);
    } catch {
      setMotivoErro(
        "Não foi possível recusar agora. Ela pode já ter sido decidida.",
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
        aria-label="Situação das alterações"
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
          Decididas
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
          <p>Não foi possível carregar as alterações agora.</p>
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
            ? "Nenhuma alteração esperando o RH."
            : "Nenhuma alteração decidida ainda."}
        </p>
      ) : (
        <ul className="portal-rh__alteracoes">
          {dados.itens.map((a) => (
            <li key={a.id}>
              <article
                className="portal-rh__cartao"
                aria-labelledby={`alt-${a.id}`}
              >
                <div className="portal-rh__alteracao-topo">
                  <h3 id={`alt-${a.id}`} className="portal-rh__cartao-titulo">
                    {a.colaborador.nome}
                  </h3>
                  {a.situacao === "aprovada" ? (
                    <StatusBadge variant="success">Aprovada</StatusBadge>
                  ) : a.situacao === "recusada" ? (
                    <StatusBadge variant="danger">Recusada</StatusBadge>
                  ) : (
                    <StatusBadge variant="warning">Aguardando o RH</StatusBadge>
                  )}
                </div>
                <p className="portal-rh__pessoa-sub">
                  {`Pedida em ${formatarInstante(a.pedidoEm)}`}
                  {a.decididoEm
                    ? ` · decidida em ${formatarInstante(a.decididoEm)}`
                    : ""}
                </p>
                <table className="portal-rh__mudancas">
                  <caption className="portal-rh__so-leitor">
                    {`Alterações pedidas por ${a.colaborador.nome}`}
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Campo</th>
                      <th scope="col">Hoje</th>
                      <th scope="col">Pedido</th>
                    </tr>
                  </thead>
                  <tbody>
                    {a.mudancas.map((m) => (
                      <tr key={m.campo}>
                        <th scope="row">{m.rotulo}</th>
                        <td>{valorLegivel(m.campo, m.de)}</td>
                        <td>{valorLegivel(m.campo, m.para)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {a.motivoRecusa ? (
                  <p className="portal-rh__pessoa-sub">{`Motivo: ${a.motivoRecusa}`}</p>
                ) : null}
                {a.situacao === "pendente" ? (
                  <div className="portal-rh__alteracao-acoes">
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={ocupado !== null}
                      onClick={() => {
                        setRecusando(a);
                        setMotivo("");
                        setMotivoErro(null);
                      }}
                    >
                      Recusar
                    </Button>
                    <Button
                      type="button"
                      disabled={ocupado !== null}
                      onClick={() => void aprovar(a)}
                      aria-busy={ocupado === a.id}
                    >
                      {ocupado === a.id ? "Aprovando…" : "Aprovar"}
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
        titulo="Recusar a alteração"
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
              Recusar alteração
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

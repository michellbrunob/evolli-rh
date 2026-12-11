/**
 * T253 — Segurança › Sessões no sistema (só o master técnico; decisões da
 * proprietária de 11/12/2026). Quem tem sessão válida agora, em todas as
 * empresas: pessoa, perfil, empresa, situação (online = alguma ação nos
 * últimos 5 min; ausente, com o tempo parado), início, última atividade, IP e
 * navegador. A lista se atualiza sozinha a cada 30 s com a aba visível e para
 * em segundo plano. O master encerra a sessão de outra pessoa depois de
 * confirmar; a própria sessão em uso não se encerra por aqui. A leitura e o
 * encerramento vão para a trilha (no servidor). Ver
 * `docs/decisions/t253-sessoes-no-sistema.md`.
 */
import { useCallback, useEffect, useState } from "react";
import { Button, DataTable, EmptyState, FormActions } from "../../components";
import type { DataTableColumn } from "../../components";
import { Badge, Dialog, IconButton, usePedirFechamentoJanela } from "../../ui";
import { AvisoFlutuante, type ConteudoDoAviso } from "../../ui/AvisoFlutuante";
import {
  IconeDesligar,
  IconeSessoes,
  IconeTentarDeNovo,
} from "../../ui/icones";
import {
  SessoesNoSistemaApiError,
  encerrarSessaoNoSistema,
  listarSessoesNoSistema,
  type SessaoNoSistemaApi,
} from "../../api/sessoesNoSistemaClient";
import { ROTULO_PAPEL } from "../../api/usersClient";
import { formatarInstante } from "../../format/data";
import { plural } from "../../format/plural";
import { resumirNavegador, textoDoTempoParado } from "./sessoesNoSistema";
import "./SessoesNoSistemaScreen.css";

const TAMANHO_DA_PAGINA = 25;
/** D3 — atualização automática com a aba visível. */
export const INTERVALO_DE_ATUALIZACAO_MS = 30_000;

interface Encerramento {
  readonly sessao: SessaoNoSistemaApi;
  readonly enviando: boolean;
  readonly erro: string | null;
}

function CancelarDaJanela({ disabled }: { readonly disabled?: boolean }) {
  const pedirFechamento = usePedirFechamentoJanela();
  return (
    <Button
      type="button"
      variant="secondary"
      data-acao-segura
      onClick={pedirFechamento}
      disabled={disabled}
    >
      Cancelar
    </Button>
  );
}

export function SessoesNoSistemaScreen() {
  const [pagina, setPagina] = useState(1);
  const [estado, setEstado] = useState<"carregando" | "pronto" | "falha">(
    "carregando",
  );
  const [itens, setItens] = useState<readonly SessaoNoSistemaApi[]>([]);
  const [total, setTotal] = useState(0);
  const [online, setOnline] = useState(0);
  const [tentativa, setTentativa] = useState(0);
  const atualizar = useCallback(() => setTentativa((n) => n + 1), []);

  useEffect(() => {
    const controle = new AbortController();
    setEstado("carregando");
    listarSessoesNoSistema(pagina, TAMANHO_DA_PAGINA, controle.signal)
      .then((r) => {
        setItens(r.items);
        setTotal(r.total);
        setOnline(r.online);
        setEstado("pronto");
      })
      .catch(() => {
        if (!controle.signal.aborted) setEstado("falha");
      });
    return () => controle.abort();
  }, [pagina, tentativa]);

  // D3 — a cada 30 s com a aba visível; em segundo plano, para; ao voltar,
  // atualiza na hora e recomeça a contar.
  useEffect(() => {
    let relogio: number | null = null;
    const parar = () => {
      if (relogio !== null) window.clearInterval(relogio);
      relogio = null;
    };
    const comecar = () => {
      parar();
      relogio = window.setInterval(atualizar, INTERVALO_DE_ATUALIZACAO_MS);
    };
    const aoMudarVisibilidade = () => {
      if (document.visibilityState === "visible") {
        atualizar();
        comecar();
      } else {
        parar();
      }
    };
    if (document.visibilityState === "visible") comecar();
    document.addEventListener("visibilitychange", aoMudarVisibilidade);
    return () => {
      parar();
      document.removeEventListener("visibilitychange", aoMudarVisibilidade);
    };
  }, [atualizar]);

  const [aviso, setAviso] = useState<ConteudoDoAviso | null>(null);
  const [encerramento, setEncerramento] = useState<Encerramento | null>(null);

  async function confirmarEncerramento() {
    if (!encerramento) return;
    const { sessao } = encerramento;
    setEncerramento({ sessao, enviando: true, erro: null });
    try {
      await encerrarSessaoNoSistema(sessao.id);
    } catch (erro) {
      const status =
        erro instanceof SessoesNoSistemaApiError ? erro.status : null;
      setEncerramento({
        sessao,
        enviando: false,
        erro:
          status === 404
            ? "Esta sessão já tinha terminado. A lista foi atualizada."
            : "Não foi possível encerrar a sessão agora. Tente de novo.",
      });
      if (status === 404) atualizar();
      return;
    }
    setEncerramento(null);
    setAviso({
      id: Date.now(),
      titulo: "Sessão encerrada",
      texto: `${sessao.conta.nome} será desconectada na próxima ação.`,
    });
    atualizar();
  }

  const paginas = Math.max(1, Math.ceil(total / TAMANHO_DA_PAGINA));

  const colunas: ReadonlyArray<DataTableColumn<SessaoNoSistemaApi>> = [
    {
      key: "pessoa",
      header: "Pessoa",
      cell: (s) => (
        <span className="sessoes-sistema__pessoa">
          <span className="sessoes-sistema__nome">
            {s.conta.nome}
            {s.atual ? (
              <Badge variant="info" className="sessoes-sistema__voce">
                Você
              </Badge>
            ) : null}
          </span>
          {s.conta.nome !== s.conta.email ? (
            <span className="sessoes-sistema__email">{s.conta.email}</span>
          ) : null}
        </span>
      ),
    },
    {
      key: "perfil",
      header: "Perfil",
      cell: (s) => ROTULO_PAPEL[s.conta.perfil] ?? s.conta.perfil,
    },
    {
      key: "empresa",
      header: "Empresa",
      cell: (s) =>
        s.empresa?.nome ??
        (s.conta.perfil === "master_tecnico" ? "Todas as empresas" : "—"),
    },
    {
      key: "situacao",
      header: "Situação",
      cell: (s) => (
        <span className="sessoes-sistema__situacao">
          <Badge variant={s.online ? "success" : "neutral"}>
            {s.online ? "Online" : "Ausente"}
          </Badge>
          <span className="sessoes-sistema__parada">
            {textoDoTempoParado(s.inativaHaSegundos)}
          </span>
        </span>
      ),
    },
    {
      key: "inicio",
      header: "Início",
      cell: (s) => (
        <span className="sessoes-sistema__instante">
          {formatarInstante(s.iniciadaEm)}
        </span>
      ),
    },
    {
      key: "ultima",
      header: "Última atividade",
      cell: (s) => (
        <span className="sessoes-sistema__instante">
          {formatarInstante(s.ultimaAtividadeEm)}
        </span>
      ),
    },
    { key: "ip", header: "IP", cell: (s) => s.ip ?? "—" },
    {
      key: "navegador",
      header: "Navegador",
      cell: (s) => (
        <span title={s.navegador ?? undefined}>
          {resumirNavegador(s.navegador)}
        </span>
      ),
    },
    {
      key: "acoes",
      header: <span className="sessoes-sistema__oculto">Ações</span>,
      align: "end",
      cell: (s) =>
        s.atual ? null : (
          <IconButton
            variant="subtle"
            label={`Encerrar sessão de ${s.conta.nome}`}
            icon={<IconeDesligar tamanho={18} />}
            onClick={() =>
              setEncerramento({ sessao: s, enviando: false, erro: null })
            }
          />
        ),
    },
  ];

  function lista() {
    if (estado === "falha") {
      return (
        <div className="sessoes-sistema__falha" role="alert">
          <p>Não foi possível carregar as sessões.</p>
          <Button variant="secondary" onClick={atualizar}>
            Tentar de novo
          </Button>
        </div>
      );
    }
    if (estado === "carregando" && itens.length === 0) {
      return (
        <p className="sessoes-sistema__carregando" role="status">
          Carregando sessões…
        </p>
      );
    }
    if (itens.length === 0) {
      return (
        <EmptyState
          headingLevel={3}
          icon={<IconeSessoes tamanho={28} />}
          title="Nenhuma sessão válida agora"
          description="Quem entrar no Evolli aparece aqui."
        />
      );
    }
    return (
      <div
        className="sessoes-sistema__lista"
        aria-busy={estado === "carregando"}
      >
        <DataTable
          caption="Sessões no sistema"
          captionVisible={false}
          columns={colunas}
          rows={itens}
          rowKey={(s) => s.id}
        />
        {paginas > 1 ? (
          <div className="sessoes-sistema__paginacao">
            <span className="sessoes-sistema__contagem">
              Página {pagina} de {paginas}
            </span>
            <Button
              variant="secondary"
              onClick={() => setPagina((p) => p - 1)}
              disabled={pagina <= 1 || estado === "carregando"}
            >
              Página anterior
            </Button>
            <Button
              variant="secondary"
              onClick={() => setPagina((p) => p + 1)}
              disabled={pagina >= paginas || estado === "carregando"}
            >
              Próxima página
            </Button>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <section
      className="sessoes-sistema"
      aria-labelledby="sessoes-sistema-titulo"
    >
      <div className="sessoes-sistema__cabecalho">
        <div>
          <h2 id="sessoes-sistema-titulo" className="sessoes-sistema__titulo">
            Sessões no sistema
          </h2>
          <p className="sessoes-sistema__descricao">
            Quem está conectado agora, em todas as empresas. Online é quem fez
            alguma ação nos últimos 5 minutos.
          </p>
        </div>
        <Button
          variant="secondary"
          onClick={atualizar}
          disabled={estado === "carregando"}
        >
          <IconeTentarDeNovo />
          Atualizar
        </Button>
      </div>

      {estado !== "falha" && (itens.length > 0 || estado === "pronto") ? (
        <p className="sessoes-sistema__resumo" aria-live="polite">
          <span>
            {online} online · {plural(total, "sessão", "sessões")}
          </span>
          <span className="sessoes-sistema__contagem">
            Atualiza sozinha a cada 30 s.
          </span>
        </p>
      ) : null}

      {lista()}

      <Dialog
        aberto={encerramento !== null}
        titulo="Encerrar sessão?"
        {...(encerramento
          ? { subtitulo: encerramento.sessao.conta.email }
          : {})}
        descricao="A pessoa é desconectada na próxima ação e precisa entrar de novo. O encerramento fica nos Registros de auditoria."
        onFechar={() => setEncerramento(null)}
        bloqueado={encerramento?.enviando === true}
        destrutiva
        papel="alertdialog"
        rodape={
          <FormActions>
            <CancelarDaJanela disabled={encerramento?.enviando === true} />
            <Button
              type="button"
              onClick={() => void confirmarEncerramento()}
              disabled={encerramento?.enviando === true}
            >
              {encerramento?.enviando ? "Encerrando…" : "Encerrar sessão"}
            </Button>
          </FormActions>
        }
      >
        {encerramento?.erro ? (
          <p className="sessoes-sistema__erro" role="alert">
            {encerramento.erro}
          </p>
        ) : null}
      </Dialog>

      <AvisoFlutuante aviso={aviso} onFechar={() => setAviso(null)} />
    </section>
  );
}

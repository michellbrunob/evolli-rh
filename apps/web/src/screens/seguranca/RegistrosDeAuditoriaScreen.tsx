/**
 * T250 — Segurança › Registros de auditoria (só o master técnico; decisão da
 * proprietária de 11/12/2026). Consulta a trilha que a API já grava: quem fez,
 * perfil, empresa, ação, dia e horário e resultado; o detalhe traz o recurso,
 * o registro, o IP, o navegador e o request id. Filtros de período, pessoa,
 * ação, empresa, resultado e colaborador; exportação CSV com os mesmos
 * filtros. Toda consulta e exportação vão, elas mesmas, para a trilha (no
 * servidor). Ver `docs/decisions/t250-auditoria-consulta.md`.
 */
import { useCallback, useEffect, useId, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { Button, DataTable, EmptyState } from "../../components";
import type { DataTableColumn } from "../../components";
import {
  IconButton,
  Input,
  ListaDeEscolha,
  Sheet,
  type OpcaoDaLista,
} from "../../ui";
import {
  IconeBaixarArquivo,
  IconeBuscar,
  IconeDocumento,
  IconeFechar,
  IconeVer,
} from "../../ui/icones";
import {
  exportarEventosDeAuditoria,
  listarAcoesDeAuditoria,
  listarEventosDeAuditoria,
  type EventoDeAuditoriaApi,
  type FiltrosDeAuditoria,
  type ResultadoDaAuditoria,
} from "../../api/auditoriaClient";
import { listarUsuarios, ROTULO_PAPEL } from "../../api/usersClient";
import { listarEmpresasMulti } from "../../api/organizacaoClient";
import { listarColaboradores } from "../../api/colaboradoresClient";
import { baixarArquivo } from "../dashboard/exportacao";
import { diaCivilDeHoje, formatarInstante } from "../../format/data";
import { plural } from "../../format/plural";
import "./RegistrosDeAuditoriaScreen.css";

const TAMANHO_DA_PAGINA = 25;
const TODOS = "";

const ROTULO_RESULTADO: Record<ResultadoDaAuditoria, string> = {
  success: "Concluída",
  failure: "Falhou",
  denied: "Negada",
};

const OPCOES_RESULTADO: readonly OpcaoDaLista[] = [
  { valor: TODOS, rotulo: "Todos os resultados" },
  { valor: "success", rotulo: "Concluída" },
  { valor: "failure", rotulo: "Falhou" },
  { valor: "denied", rotulo: "Negada" },
];

interface ColaboradorEscolhido {
  readonly id: string;
  readonly nome: string;
}

function quemFez(e: EventoDeAuditoriaApi): string {
  return e.actorNome ?? e.actorSystemId ?? "—";
}

function perfil(e: EventoDeAuditoriaApi): string {
  return e.actorRole ? (ROTULO_PAPEL[e.actorRole] ?? e.actorRole) : "Sistema";
}

/** Tira do objeto as chaves sem valor: a consulta só leva filtro escolhido. */
function semVazios(filtros: FiltrosDeAuditoria): FiltrosDeAuditoria {
  return Object.fromEntries(
    Object.entries(filtros).filter(([, v]) => v !== undefined && v !== ""),
  ) as FiltrosDeAuditoria;
}

export function RegistrosDeAuditoriaScreen() {
  const idDe = useId();
  const idAte = useId();
  const idColaborador = useId();

  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");
  const [actorUserId, setActorUserId] = useState(TODOS);
  const [action, setAction] = useState(TODOS);
  const [companyId, setCompanyId] = useState(TODOS);
  const [result, setResult] = useState(TODOS);
  const [colaborador, setColaborador] = useState<ColaboradorEscolhido | null>(
    null,
  );
  const [pagina, setPagina] = useState(1);

  const filtros = useMemo(
    () =>
      semVazios({
        de,
        ate,
        actorUserId,
        action,
        companyId,
        colaboradorId: colaborador?.id,
        result: result as ResultadoDaAuditoria | "",
      } as FiltrosDeAuditoria),
    [de, ate, actorUserId, action, companyId, colaborador, result],
  );
  const comFiltro = Object.keys(filtros).length > 0;

  // Opções dos filtros (carregadas uma vez; falha deixa só "Todos").
  const [rotuloDaAcao, setRotuloDaAcao] = useState<Map<string, string>>(
    () => new Map(),
  );
  const [opcoesAcao, setOpcoesAcao] = useState<readonly OpcaoDaLista[]>([]);
  const [opcoesPessoa, setOpcoesPessoa] = useState<readonly OpcaoDaLista[]>([]);
  const [opcoesEmpresa, setOpcoesEmpresa] = useState<readonly OpcaoDaLista[]>(
    [],
  );
  useEffect(() => {
    let vivo = true;
    void listarAcoesDeAuditoria()
      .then((acoes) => {
        if (!vivo) return;
        setRotuloDaAcao(new Map(acoes.map((a) => [a.codigo, a.rotulo])));
        setOpcoesAcao(
          acoes.map((a) => ({ valor: a.codigo, rotulo: a.rotulo })),
        );
      })
      .catch(() => undefined);
    void listarUsuarios({ limit: 100 })
      .then((r) => {
        if (!vivo) return;
        setOpcoesPessoa(
          [...r.items]
            .sort((a, b) => a.email.localeCompare(b.email, "pt-BR"))
            .map((u) => ({
              valor: u.id,
              rotulo: u.email,
              descricao: ROTULO_PAPEL[u.role] ?? u.role,
            })),
        );
      })
      .catch(() => undefined);
    void listarEmpresasMulti()
      .then((r) => {
        if (!vivo) return;
        setOpcoesEmpresa(
          [...r.itens]
            .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
            .map((e) => ({ valor: e.id, rotulo: e.nome })),
        );
      })
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, []);

  // Lista.
  const [estado, setEstado] = useState<"carregando" | "pronto" | "falha">(
    "carregando",
  );
  const [itens, setItens] = useState<readonly EventoDeAuditoriaApi[]>([]);
  const [total, setTotal] = useState(0);
  const [tentativa, setTentativa] = useState(0);
  useEffect(() => {
    const controle = new AbortController();
    setEstado("carregando");
    listarEventosDeAuditoria(
      filtros,
      pagina,
      TAMANHO_DA_PAGINA,
      controle.signal,
    )
      .then((r) => {
        setItens(r.items);
        setTotal(r.total);
        setEstado("pronto");
      })
      .catch(() => {
        if (!controle.signal.aborted) setEstado("falha");
      });
    return () => controle.abort();
  }, [filtros, pagina, tentativa]);

  /** Mudar filtro volta à página 1. */
  const mudar = useCallback(
    (aplicar: () => void) => {
      aplicar();
      setPagina(1);
    },
    [setPagina],
  );

  function limparFiltros() {
    mudar(() => {
      setDe("");
      setAte("");
      setActorUserId(TODOS);
      setAction(TODOS);
      setCompanyId(TODOS);
      setResult(TODOS);
      setColaborador(null);
    });
  }

  // Busca de colaborador (na empresa ativa).
  const [busca, setBusca] = useState("");
  const [achados, setAchados] = useState<readonly ColaboradorEscolhido[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [semAchados, setSemAchados] = useState(false);
  async function buscarColaborador(evento?: FormEvent) {
    evento?.preventDefault();
    const termo = busca.trim();
    if (!termo) return;
    setBuscando(true);
    setSemAchados(false);
    try {
      const r = await listarColaboradores({ busca: termo, tamanhoPagina: 8 });
      const lista = r.itens.map((c) => ({ id: c.id, nome: c.nome }));
      setAchados(lista);
      setSemAchados(lista.length === 0);
    } catch {
      setAchados([]);
      setSemAchados(true);
    } finally {
      setBuscando(false);
    }
  }
  function escolherColaborador(c: ColaboradorEscolhido) {
    mudar(() => setColaborador(c));
    setAchados([]);
    setBusca("");
  }

  // Exportação.
  const [exportando, setExportando] = useState(false);
  const [falhaExportacao, setFalhaExportacao] = useState(false);
  async function exportar() {
    setExportando(true);
    setFalhaExportacao(false);
    try {
      const arquivo = await exportarEventosDeAuditoria(filtros);
      baixarArquivo(
        arquivo,
        `registros-de-auditoria-${diaCivilDeHoje()}.csv`,
        "text/csv;charset=utf-8",
      );
    } catch {
      setFalhaExportacao(true);
    } finally {
      setExportando(false);
    }
  }

  // Detalhe.
  const [detalhe, setDetalhe] = useState<EventoDeAuditoriaApi | null>(null);

  const rotulo = (codigo: string) => rotuloDaAcao.get(codigo) ?? codigo;
  const paginas = Math.max(1, Math.ceil(total / TAMANHO_DA_PAGINA));

  const colunas: ReadonlyArray<DataTableColumn<EventoDeAuditoriaApi>> = [
    {
      key: "quando",
      header: "Dia e horário",
      cell: (e) => (
        <span className="auditoria__quando">
          {formatarInstante(e.occurredAt)}
        </span>
      ),
    },
    {
      key: "quem",
      header: "Quem fez",
      cell: (e) => (
        <span className="auditoria__quem">
          <span className="auditoria__nome">{quemFez(e)}</span>
          <span className="auditoria__perfil">{perfil(e)}</span>
        </span>
      ),
    },
    {
      key: "empresa",
      header: "Empresa",
      cell: (e) => e.empresaNome ?? "—",
    },
    {
      key: "acao",
      header: "Ação",
      cell: (e) => <span className="auditoria__acao">{rotulo(e.action)}</span>,
    },
    {
      key: "resultado",
      header: "Resultado",
      cell: (e) => (
        <span
          className={`auditoria__resultado auditoria__resultado--${e.result}`}
        >
          {ROTULO_RESULTADO[e.result]}
        </span>
      ),
    },
    {
      key: "detalhes",
      header: <span className="auditoria__oculto">Detalhes</span>,
      align: "end",
      cell: (e) => (
        <IconButton
          variant="subtle"
          label={`Ver detalhes: ${rotulo(e.action)}, ${formatarInstante(e.occurredAt)}`}
          icon={<IconeVer tamanho={18} />}
          onClick={() => setDetalhe(e)}
        />
      ),
    },
  ];

  function lista() {
    if (estado === "falha") {
      return (
        <div className="auditoria__falha" role="alert">
          <p>Não foi possível carregar os registros.</p>
          <Button
            variant="secondary"
            onClick={() => setTentativa((n) => n + 1)}
          >
            Tentar de novo
          </Button>
        </div>
      );
    }
    if (estado === "carregando" && itens.length === 0) {
      return (
        <p className="auditoria__carregando" role="status">
          Carregando registros…
        </p>
      );
    }
    if (itens.length === 0) {
      return (
        <EmptyState
          headingLevel={3}
          icon={<IconeDocumento tamanho={28} />}
          title="Nenhum registro encontrado"
          description={
            comFiltro
              ? "Mude ou limpe os filtros para ver outros registros."
              : "As ações feitas no Evolli aparecem aqui."
          }
        />
      );
    }
    return (
      <div className="auditoria__lista" aria-busy={estado === "carregando"}>
        <DataTable
          caption="Registros de auditoria"
          captionVisible={false}
          columns={colunas}
          rows={itens}
          rowKey={(e) => e.id}
        />
        <div className="auditoria__rodape">
          <span className="auditoria__contagem">
            {plural(total, "registro", "registros")}
          </span>
          {paginas > 1 ? (
            <div className="auditoria__paginacao">
              <span className="auditoria__contagem">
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
      </div>
    );
  }

  return (
    <section className="auditoria" aria-labelledby="auditoria-titulo">
      <div className="auditoria__cabecalho">
        <div>
          <h2 id="auditoria-titulo" className="auditoria__titulo">
            Registros de auditoria
          </h2>
          <p className="auditoria__descricao">
            Quem fez o quê, quando e de onde, em todas as empresas.
          </p>
        </div>
        <Button
          variant="secondary"
          onClick={() => void exportar()}
          disabled={exportando}
        >
          <IconeBaixarArquivo />
          {exportando ? "Exportando…" : "Exportar CSV"}
        </Button>
      </div>
      {falhaExportacao ? (
        <p className="auditoria__erro" role="alert">
          Não foi possível exportar agora. Tente de novo.
        </p>
      ) : null}

      <div className="auditoria__filtros" role="group" aria-label="Filtros">
        <div className="auditoria__campo">
          <label htmlFor={idDe} className="evolli-field__label">
            De
          </label>
          <Input
            id={idDe}
            type="date"
            value={de}
            max={ate || undefined}
            onChange={(e) => mudar(() => setDe(e.target.value))}
          />
        </div>
        <div className="auditoria__campo">
          <label htmlFor={idAte} className="evolli-field__label">
            Até
          </label>
          <Input
            id={idAte}
            type="date"
            value={ate}
            min={de || undefined}
            onChange={(e) => mudar(() => setAte(e.target.value))}
          />
        </div>
        <div className="auditoria__campo">
          <span className="evolli-field__label" aria-hidden="true">
            Quem fez
          </span>
          <ListaDeEscolha
            aria-label="Quem fez"
            opcoes={[
              { valor: TODOS, rotulo: "Todas as pessoas" },
              ...opcoesPessoa,
            ]}
            valor={actorUserId}
            onMudar={(v) => mudar(() => setActorUserId(v))}
            direcao="abaixo"
          />
        </div>
        <div className="auditoria__campo auditoria__campo--largo">
          <span className="evolli-field__label" aria-hidden="true">
            Ação
          </span>
          <ListaDeEscolha
            aria-label="Ação"
            opcoes={[{ valor: TODOS, rotulo: "Todas as ações" }, ...opcoesAcao]}
            valor={action}
            onMudar={(v) => mudar(() => setAction(v))}
            direcao="abaixo"
          />
        </div>
        <div className="auditoria__campo">
          <span className="evolli-field__label" aria-hidden="true">
            Empresa
          </span>
          <ListaDeEscolha
            aria-label="Empresa"
            opcoes={[
              { valor: TODOS, rotulo: "Todas as empresas" },
              ...opcoesEmpresa,
            ]}
            valor={companyId}
            onMudar={(v) => mudar(() => setCompanyId(v))}
            direcao="abaixo"
          />
        </div>
        <div className="auditoria__campo">
          <span className="evolli-field__label" aria-hidden="true">
            Resultado
          </span>
          <ListaDeEscolha
            aria-label="Resultado"
            opcoes={OPCOES_RESULTADO}
            valor={result}
            onMudar={(v) => mudar(() => setResult(v))}
            direcao="abaixo"
          />
        </div>
        <div className="auditoria__campo auditoria__campo--largo">
          <label htmlFor={idColaborador} className="evolli-field__label">
            Colaborador
          </label>
          {colaborador ? (
            <span className="auditoria__escolhido">
              {colaborador.nome}
              <button
                type="button"
                className="auditoria__remover"
                aria-label={`Remover o filtro de ${colaborador.nome}`}
                onClick={() => mudar(() => setColaborador(null))}
              >
                <IconeFechar />
              </button>
            </span>
          ) : (
            <form
              className="auditoria__busca"
              onSubmit={(e) => void buscarColaborador(e)}
            >
              <Input
                id={idColaborador}
                value={busca}
                placeholder="Nome ou matrícula, na empresa ativa"
                onChange={(e) => setBusca(e.target.value)}
              />
              <Button
                type="submit"
                variant="secondary"
                aria-label="Buscar colaborador"
                disabled={buscando || busca.trim() === ""}
              >
                <IconeBuscar />
              </Button>
            </form>
          )}
          {achados.length > 0 ? (
            <ul className="auditoria__achados">
              {achados.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    className="auditoria__achado"
                    onClick={() => escolherColaborador(c)}
                  >
                    {c.nome}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          {semAchados ? (
            <p className="auditoria__nota" role="status">
              Nenhum colaborador encontrado na empresa ativa.
            </p>
          ) : null}
        </div>
        {comFiltro ? (
          <div className="auditoria__campo auditoria__campo--acao">
            <Button variant="subtle" onClick={limparFiltros}>
              Limpar filtros
            </Button>
          </div>
        ) : null}
      </div>

      {lista()}

      <Sheet
        aberto={detalhe !== null}
        titulo="Detalhes do registro"
        {...(detalhe
          ? {
              subtitulo: `${rotulo(detalhe.action)} · ${formatarInstante(detalhe.occurredAt)}`,
            }
          : {})}
        onFechar={() => setDetalhe(null)}
      >
        {detalhe ? (
          <dl className="auditoria__detalhe">
            <dt>Dia e horário</dt>
            <dd>{formatarInstante(detalhe.occurredAt)}</dd>
            <dt>Quem fez</dt>
            <dd>{quemFez(detalhe)}</dd>
            <dt>Perfil</dt>
            <dd>{perfil(detalhe)}</dd>
            <dt>Empresa</dt>
            <dd>{detalhe.empresaNome ?? "—"}</dd>
            <dt>Ação</dt>
            <dd>{rotulo(detalhe.action)}</dd>
            <dt>Resultado</dt>
            <dd>{ROTULO_RESULTADO[detalhe.result]}</dd>
            <dt>Recurso</dt>
            <dd>{detalhe.resource}</dd>
            <dt>Registro</dt>
            <dd>{detalhe.resourceId ?? "—"}</dd>
            <dt>IP</dt>
            <dd>{detalhe.ip ?? "—"}</dd>
            <dt>Navegador</dt>
            <dd>{detalhe.userAgent ?? "—"}</dd>
            <dt>Request id</dt>
            <dd>{detalhe.requestId}</dd>
          </dl>
        ) : null}
      </Sheet>
    </section>
  );
}

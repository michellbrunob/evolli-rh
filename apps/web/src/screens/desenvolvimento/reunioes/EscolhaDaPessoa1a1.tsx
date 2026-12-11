/**
 * T222 — R-08 (revisão, item 10): "Registrar 1:1" abre primeiro a escolha
 * de quem. Abas Meu time / Todos da empresa, contadores (em dia, atenção,
 * sem 1:1), filtros de Gestor, Departamento e Situação, ordem por mais tempo
 * sem 1:1 e as colunas Gestor, Última 1:1, Entregáveis, PDI e Situação. O
 * "Registrar" da linha abre o assistente com a pessoa preenchida.
 */
import { useEffect, useMemo, useState } from "react";
import { EmptyState, StatusBadge } from "../../../components";
import { Button, ListaDeEscolha } from "../../../ui";
import { IconeBuscar } from "../../../ui/icones";
import { plural } from "../../../format/plural";
import type {
  LinhaDe1a1,
  PessoasParaRegistrar,
  SituacaoDe1a1,
} from "../../../api/reunioes1a1Client";
import {
  dataCurta,
  ROTULO_DA_SITUACAO,
  textoHaDias,
  TOM_DA_SITUACAO,
} from "./regrasDas1a1";
import type { ServicoDas1a1 } from "./servicoDas1a1";
import "./Reunioes.css";
import { Esqueleto } from "../../../ui/movimento";

type Aba = "time" | "todos";
const TODOS = "";
const NENHUM = "nenhum";
const SITUACOES: readonly SituacaoDe1a1[] = ["em_dia", "atencao", "sem"];

const sem = (t: string) =>
  t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** "Mais tempo sem 1:1": quem nunca teve primeiro, depois a mais antiga. */
export function ordenarPorTempoSem1a1(
  linhas: readonly LinhaDe1a1[],
): LinhaDe1a1[] {
  return [...linhas].sort((a, b) => {
    if (a.ultima !== b.ultima) {
      if (a.ultima === null) return -1;
      if (b.ultima === null) return 1;
      return a.ultima < b.ultima ? -1 : 1;
    }
    return a.colaborador.nome.localeCompare(b.colaborador.nome, "pt-BR");
  });
}

export function EscolhaDaPessoa1a1({
  servico,
  tituloId,
  onRegistrar,
  onVoltar,
}: {
  readonly servico: ServicoDas1a1;
  readonly tituloId: string;
  readonly onRegistrar: (colaboradorId: string) => void;
  readonly onVoltar: () => void;
}) {
  const [dados, setDados] = useState<PessoasParaRegistrar | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [aba, setAba] = useState<Aba>("todos");
  const [busca, setBusca] = useState("");
  const [gestor, setGestor] = useState(TODOS);
  const [departamento, setDepartamento] = useState(TODOS);
  const [situacao, setSituacao] = useState<SituacaoDe1a1 | "">(TODOS);
  // Revisão T222 (menus, item 8): a ordem escolhida pela pessoa.
  const [ordem, setOrdem] = useState<"tempo" | "nome">("tempo");

  useEffect(() => {
    let vivo = true;
    servico
      .pessoas()
      .then((d) => {
        if (!vivo) return;
        setDados(d);
        if (d.temTime) setAba("time");
      })
      .catch(() => vivo && setFalhou(true));
    return () => {
      vivo = false;
    };
  }, [servico]);

  const mostrarAbas = !!dados && dados.papel !== "gestor" && dados.temTime;
  const daAba = useMemo(
    () =>
      (dados?.itens ?? []).filter((l) =>
        mostrarAbas && aba === "time" ? l.meuTime : true,
      ),
    [dados, aba, mostrarAbas],
  );
  const contagem = useMemo(() => {
    const c = { em_dia: 0, atencao: 0, sem: 0 };
    for (const l of daAba) c[l.situacao] += 1;
    return c;
  }, [daAba]);
  const opcoes = (chave: "gestor" | "departamento", semNome: string) => {
    const m = new Map<string, string>();
    for (const l of daAba) {
      const r = l[chave];
      m.set(r?.id ?? NENHUM, r?.nome ?? semNome);
    }
    return [
      { valor: TODOS, rotulo: "Todos" },
      ...[...m.entries()]
        .sort((a, b) =>
          a[0] === NENHUM ? 1 : b[0] === NENHUM ? -1 : a[1].localeCompare(b[1]),
        )
        .map(([valor, rotulo]) => ({ valor, rotulo })),
    ];
  };
  const filtradas = daAba.filter(
    (l) =>
      sem(`${l.colaborador.nome} ${l.gestor?.nome ?? ""}`).includes(
        sem(busca),
      ) &&
      (gestor === TODOS || (l.gestor?.id ?? NENHUM) === gestor) &&
      (departamento === TODOS ||
        (l.departamento?.id ?? NENHUM) === departamento) &&
      (situacao === TODOS || l.situacao === situacao),
  );
  const visiveis =
    ordem === "tempo"
      ? ordenarPorTempoSem1a1(filtradas)
      : [...filtradas].sort((x, y) =>
          x.colaborador.nome.localeCompare(y.colaborador.nome, "pt-BR"),
        );

  return (
    <div className="desenvolvimento">
      <header className="desenvolvimento__cabecalho">
        <div className="desenvolvimento__titulos">
          <h1 id={tituloId} className="desenvolvimento__titulo" tabIndex={-1}>
            Registrar 1:1
          </h1>
          <p className="desenvolvimento__subtitulo">
            Escolha com quem foi a conversa. Quem está há mais tempo sem 1:1
            aparece primeiro.
          </p>
        </div>
        <div className="desenvolvimento__acoes-topo">
          <Button onClick={onVoltar}>Voltar</Button>
        </div>
      </header>

      {falhou ? (
        <p className="desenvolvimento__nota" role="alert">
          Não foi possível carregar as pessoas.
        </p>
      ) : !dados ? (
        <Esqueleto rotulo="Carregando as pessoas…" linhas={3} compacto />
      ) : (
        <>
          {mostrarAbas ? (
            <div
              className="desenvolvimento__abas"
              role="tablist"
              aria-label="Quem mostrar"
            >
              {(
                [
                  ["time", "Meu time"],
                  ["todos", "Todos da empresa"],
                ] as const
              ).map(([valor, rotulo]) => (
                <button
                  key={valor}
                  type="button"
                  role="tab"
                  aria-selected={aba === valor}
                  tabIndex={aba === valor ? 0 : -1}
                  className="desenvolvimento__aba evolli-aba"
                  onClick={() => setAba(valor)}
                >
                  {rotulo}
                  <span className="desenvolvimento__pilula-contagem">
                    {valor === "time"
                      ? dados.itens.filter((l) => l.meuTime).length
                      : dados.itens.length}
                  </span>
                </button>
              ))}
            </div>
          ) : null}

          <section
            className="desenvolvimento__indicadores"
            aria-label="Situação das pessoas"
          >
            {SITUACOES.map((s) => (
              <div key={s} className="desenvolvimento__indicador">
                <span className="desenvolvimento__indicador-rotulo">
                  {ROTULO_DA_SITUACAO[s]}
                </span>
                <span className="desenvolvimento__indicador-valor">
                  {contagem[s]}
                  <span className="desenvolvimento__indicador-sufixo">
                    {contagem[s] === 1 ? "pessoa" : "pessoas"}
                  </span>
                </span>
              </div>
            ))}
          </section>

          <div className="desenvolvimento__barra">
            <label className="desenvolvimento__busca">
              <IconeBuscar tamanho={16} />
              <input
                type="search"
                aria-label="Buscar colaborador ou gestor"
                placeholder="Buscar colaborador ou gestor"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
              />
            </label>
            <div className="desenvolvimento__ordenar">
              <span id="escolha-ordem">Ordenar</span>
              <ListaDeEscolha
                aria-labelledby="escolha-ordem"
                opcoes={[
                  { valor: "tempo", rotulo: "Mais tempo sem 1:1" },
                  { valor: "nome", rotulo: "Nome A–Z" },
                ]}
                valor={ordem}
                direcao="abaixo"
                onMudar={(v) => setOrdem(v as "tempo" | "nome")}
              />
            </div>
            <div className="desenvolvimento__ordenar">
              <span id="escolha-gestor">Gestor</span>
              <ListaDeEscolha
                aria-labelledby="escolha-gestor"
                opcoes={opcoes("gestor", "Sem gestor")}
                valor={gestor}
                direcao="abaixo"
                onMudar={setGestor}
              />
            </div>
            <div className="desenvolvimento__ordenar">
              <span id="escolha-departamento">Departamento</span>
              <ListaDeEscolha
                aria-labelledby="escolha-departamento"
                opcoes={opcoes("departamento", "Sem departamento")}
                valor={departamento}
                direcao="abaixo"
                onMudar={setDepartamento}
              />
            </div>
            <div className="desenvolvimento__ordenar">
              <span id="escolha-situacao">Situação</span>
              <ListaDeEscolha
                aria-labelledby="escolha-situacao"
                opcoes={[
                  { valor: TODOS, rotulo: "Todas" },
                  ...SITUACOES.map((s) => ({
                    valor: s,
                    rotulo: ROTULO_DA_SITUACAO[s],
                  })),
                ]}
                valor={situacao}
                direcao="abaixo"
                onMudar={(v) => setSituacao(v as SituacaoDe1a1 | "")}
              />
            </div>
          </div>
          <p className="desenvolvimento__suave" aria-live="polite">
            {plural(visiveis.length, "pessoa", "pessoas")}
          </p>

          <div className="desenvolvimento__tabela-caixa">
            <table
              className="desenvolvimento__tabela reunioes__tabela"
              aria-label="Pessoas para registrar 1:1"
            >
              <thead>
                <tr>
                  <th scope="col">Colaborador</th>
                  <th scope="col">Gestor</th>
                  <th scope="col">Última 1:1</th>
                  <th scope="col">Entregáveis</th>
                  <th scope="col">PDI</th>
                  <th scope="col">Situação</th>
                  <th scope="col">
                    <span className="desenvolvimento__so-leitor">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {visiveis.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="desenvolvimento__vazio">
                      <EmptyState
                        headingLevel={2}
                        icon={<IconeBuscar tamanho={20} />}
                        title="Ninguém encontrado"
                        description="Tente outra busca ou mude os filtros."
                      />
                    </td>
                  </tr>
                ) : (
                  visiveis.map((l) => (
                    <tr key={l.colaborador.id}>
                      <td>
                        <span className="desenvolvimento__pessoa-texto">
                          <span className="desenvolvimento__forte">
                            {l.colaborador.nome}
                          </span>
                          <span className="desenvolvimento__suave">
                            {l.cargo?.nome ?? "Sem cargo"}
                          </span>
                        </span>
                      </td>
                      <td data-rotulo="Gestor">
                        {l.gestor?.nome ?? (
                          <span className="desenvolvimento__suave">
                            Sem gestor
                          </span>
                        )}
                      </td>
                      <td data-rotulo="Última 1:1">
                        {l.ultima
                          ? `${dataCurta(l.ultima)} (${textoHaDias(l.diasDesde)})`
                          : "Nunca"}
                      </td>
                      <td data-rotulo="Entregáveis">
                        {plural(l.entregaveisAbertos, "aberto", "abertos")}
                      </td>
                      <td data-rotulo="PDI">
                        {l.temPdi ? "Em andamento" : "—"}
                      </td>
                      <td data-rotulo="Situação">
                        <StatusBadge variant={TOM_DA_SITUACAO[l.situacao]}>
                          {ROTULO_DA_SITUACAO[l.situacao]}
                        </StatusBadge>
                      </td>
                      <td>
                        <Button
                          variant="primary"
                          aria-label={`Registrar 1:1 com ${l.colaborador.nome}`}
                          onClick={() => onRegistrar(l.colaborador.id)}
                        >
                          Registrar
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

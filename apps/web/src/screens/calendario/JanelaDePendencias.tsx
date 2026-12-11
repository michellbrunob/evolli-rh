/**
 * T234 (R-15) — a janela lateral de Pendências: Abertas · Vencidas ·
 * Resolvidas (com contagem), busca, próximos 7, 30 ou 90 dias (mais os 30
 * para trás), departamento; um grupo por tipo (os 2 primeiros com vencidos
 * já abertos; tarefas do próprio usuário no fim), 3 itens por vez e
 * "Mostrar mais"; seleção em lote (Adiar 1 semana, 1 mês ou outra data;
 * Marcar como resolvidas) e, por item, resolver, adiar 1 dia ou 1 semana,
 * reabrir, Registrar férias e Abrir ficha. Cada ação avisa com Desfazer.
 * Resolver ou adiar não apaga o prazo do calendário.
 */
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useState,
  type ComponentType,
} from "react";
import type {
  AcaoDaPendencia,
  ClienteDoCalendario,
  PendenciaApi,
} from "../../api/calendarioClient";
import { formatarDiaCivil } from "../../format/data";
import { plural } from "../../format/plural";
import type { ConteudoDoAviso } from "../../ui/AvisoFlutuante";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  ListaDeEscolha,
  Sheet,
} from "../../ui";
import {
  IconeAviao,
  IconeBuscar,
  IconeDinheiro,
  IconeDocumento,
  IconePessoas,
  IconeSaude,
  IconeTentarDeNovo,
  IconeVisto,
} from "../../ui/icones";
import {
  ABAS_DAS_PENDENCIAS,
  acoesDoItem,
  contarAbas,
  dataDeAdiar,
  filtrarPendencias,
  gruposAbertosDeInicio,
  gruposDasPendencias,
  ITENS_POR_VEZ,
  PERIODOS_DAS_PENDENCIAS,
  planoDaAcao,
  planoDoDesfazer,
  textoDaAcao,
  textoDaSituacao,
  type AbaDasPendencias,
  type MarcaDoTipo,
  type PedidoDeTarefa,
  type PeriodoDasPendencias,
  type PlanoDoDesfazer,
} from "./regrasDasPendencias";
import { mensagemDoErro } from "./regrasDoEvento";
import { SEM_DEPARTAMENTO, somarDias } from "./regrasDoCalendario";
import { Esqueleto } from "../../ui/movimento";

const ICONE_DA_MARCA: Readonly<
  Record<MarcaDoTipo, ComponentType<{ tamanho?: number }>>
> = {
  ferias: IconeAviao,
  pessoa: IconePessoas,
  saude: IconeSaude,
  dinheiro: IconeDinheiro,
  documento: IconeDocumento,
  tarefa: IconeVisto,
};

const TODOS = "";

async function executarTarefas(
  cliente: ClienteDoCalendario,
  pedidos: readonly PedidoDeTarefa[],
) {
  for (const p of pedidos) {
    if (p.tipo === "ocorrencia") {
      await cliente.salvarOcorrencia(p.id, p.data, p.corpo);
    } else {
      await cliente.editarEvento(p.id, p.corpo);
    }
  }
}

async function executarDesfazer(
  cliente: ClienteDoCalendario,
  plano: PlanoDoDesfazer,
) {
  for (const m of plano.marcacoes) await cliente.marcarPendencias(m);
  await executarTarefas(cliente, plano.tarefas);
}

export interface JanelaDePendenciasProps {
  readonly aberta: boolean;
  readonly cliente: ClienteDoCalendario;
  readonly hoje: string;
  readonly podeEditar: boolean;
  readonly departamentos: readonly string[];
  readonly onFechar: () => void;
  /** Depois de gravar: o calendário e o número do botão são lidos de novo. */
  readonly onMudou: () => void;
  readonly avisar: (aviso: Omit<ConteudoDoAviso, "id">) => void;
  readonly onRegistrarFerias: (item: PendenciaApi) => void;
  /** O segundo argumento: o prazo é de férias (abre a aba Férias). */
  readonly onAbrirFicha:
    ((colaboradorId: string, deFerias: boolean) => void) | undefined;
}

export function JanelaDePendencias({
  aberta,
  cliente,
  hoje,
  podeEditar,
  departamentos,
  onFechar,
  onMudou,
  avisar,
  onRegistrarFerias,
  onAbrirFicha,
}: JanelaDePendenciasProps) {
  const base = useId();
  const [dias, setDias] = useState<PeriodoDasPendencias>(30);
  const [itens, setItens] = useState<readonly PendenciaApi[] | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [leitura, setLeitura] = useState(0);
  const [aba, setAba] = useState<AbaDasPendencias>("abertas");
  const [busca, setBusca] = useState("");
  const [departamento, setDepartamento] = useState<string>(TODOS);
  const [abertos, setAbertos] = useState<ReadonlySet<string> | null>(null);
  const [mostrando, setMostrando] = useState<Readonly<Record<string, number>>>(
    {},
  );
  const [selecionadas, setSelecionadas] = useState<ReadonlySet<string>>(
    new Set(),
  );
  const [outraData, setOutraData] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    if (!aberta) return;
    let vivo = true;
    setFalhou(false);
    Promise.resolve()
      .then(() => cliente.pendencias(dias))
      .then((r) => {
        if (vivo) setItens(r.itens);
      })
      .catch(() => {
        if (vivo) setFalhou(true);
      });
    return () => {
      vivo = false;
    };
  }, [aberta, cliente, dias, leitura]);

  // Fechar recomeça do zero na próxima vez.
  useEffect(() => {
    if (aberta) return;
    setItens(null);
    setSelecionadas(new Set());
    setAbertos(null);
    setMostrando({});
    setOutraData(null);
  }, [aberta]);

  const contagem = useMemo(() => contarAbas(itens ?? []), [itens]);
  const visiveis = useMemo(
    () =>
      filtrarPendencias(itens ?? [], {
        aba,
        busca,
        departamento: departamento === TODOS ? null : departamento,
      }),
    [itens, aba, busca, departamento],
  );
  const grupos = useMemo(() => gruposDasPendencias(visiveis), [visiveis]);
  const abertosAgora = abertos ?? gruposAbertosDeInicio(grupos);
  const porChave = new Map((itens ?? []).map((i) => [i.chave, i]));
  const escolhidas = [...selecionadas]
    .map((c) => porChave.get(c))
    .filter((i): i is PendenciaApi => i !== undefined);

  const ler = useCallback(() => setLeitura((l) => l + 1), []);

  /** Executa a ação, avisa com Desfazer e lê tudo de novo. */
  const agir = async (
    alvo: readonly PendenciaApi[],
    acao: AcaoDaPendencia,
    adiadoPara?: string,
  ) => {
    const plano = planoDaAcao(alvo, acao, adiadoPara);
    if (plano.quantidade === 0) return;
    const desfazer = planoDoDesfazer(alvo, acao, hoje);
    setEnviando(true);
    try {
      if (plano.marcacao) await cliente.marcarPendencias(plano.marcacao);
      await executarTarefas(cliente, plano.tarefas);
      setSelecionadas(new Set());
      setOutraData(null);
      avisar({
        titulo: textoDaAcao(acao, plano.quantidade, adiadoPara),
        acao: {
          rotulo: "Desfazer",
          onClick: () => {
            executarDesfazer(cliente, desfazer)
              .then(() => avisar({ titulo: "Ação desfeita." }))
              .catch((e: unknown) =>
                avisar({
                  titulo: mensagemDoErro(e, "Não foi possível desfazer."),
                  tom: "erro",
                }),
              )
              .finally(() => {
                ler();
                onMudou();
              });
          },
        },
      });
    } catch (e) {
      avisar({
        titulo: mensagemDoErro(e, "Não foi possível atualizar a pendência."),
        tom: "erro",
      });
    } finally {
      setEnviando(false);
      ler();
      onMudou();
    }
  };

  const alternarGrupo = (tipo: string) =>
    setAbertos(() => {
      const novo = new Set(abertosAgora);
      if (novo.has(tipo)) novo.delete(tipo);
      else novo.add(tipo);
      return novo;
    });
  const alternarSelecao = (chave: string) =>
    setSelecionadas((s) => {
      const novo = new Set(s);
      if (novo.has(chave)) novo.delete(chave);
      else novo.add(chave);
      return novo;
    });

  const idBusca = `${base}-busca`;
  const idPeriodo = `${base}-periodo`;
  const idDepartamento = `${base}-departamento`;
  const idOutraData = `${base}-outra-data`;
  const outraDataInvalida =
    outraData !== null && outraData !== "" && outraData <= hoje;

  return (
    <Sheet
      aberto={aberta}
      titulo="Pendências"
      subtitulo="Prazos das pessoas e as suas tarefas"
      onFechar={onFechar}
      bloqueado={enviando}
      className="calendario-pendencias"
    >
      <div
        className="calendario-pendencias__abas"
        role="tablist"
        aria-label="Situação"
      >
        {ABAS_DAS_PENDENCIAS.map((a) => (
          <button
            key={a.id}
            type="button"
            role="tab"
            id={`${base}-aba-${a.id}`}
            aria-selected={aba === a.id}
            aria-controls={`${base}-painel`}
            className="calendario-pendencias__aba"
            onClick={() => {
              setAba(a.id);
              setSelecionadas(new Set());
            }}
          >
            {a.rotulo}
            <span className="calendario-pendencias__contagem">
              {contagem[a.id]}
            </span>
          </button>
        ))}
      </div>

      <div className="calendario-pendencias__filtros">
        <div className="calendario-pendencias__busca">
          <label htmlFor={idBusca} className="calendario-oculto">
            Buscar pendência
          </label>
          <IconeBuscar tamanho={16} />
          <input
            id={idBusca}
            type="search"
            placeholder="Buscar por pessoa, prazo ou departamento"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        </div>
        <span id={idPeriodo} className="calendario-oculto">
          Período
        </span>
        <ListaDeEscolha
          aria-labelledby={idPeriodo}
          opcoes={PERIODOS_DAS_PENDENCIAS.map((d) => ({
            valor: String(d),
            rotulo: `Próximos ${d} dias`,
          }))}
          valor={String(dias)}
          onMudar={(v) => setDias(Number(v) as PeriodoDasPendencias)}
        />
        <span id={idDepartamento} className="calendario-oculto">
          Departamento
        </span>
        <ListaDeEscolha
          aria-labelledby={idDepartamento}
          opcoes={[
            { valor: TODOS, rotulo: "Todos os departamentos" },
            ...[...departamentos, SEM_DEPARTAMENTO].map((d) => ({
              valor: d,
              rotulo: d,
            })),
          ]}
          valor={departamento}
          onMudar={setDepartamento}
        />
      </div>

      {podeEditar && escolhidas.length > 0 ? (
        <div
          className="calendario-pendencias__lote"
          role="region"
          aria-label="Ações em lote"
        >
          <span className="calendario-pendencias__selecionadas">
            {plural(escolhidas.length, "selecionada", "selecionadas")}
          </span>
          {aba === "resolvidas" ? (
            <Button
              disabled={enviando}
              onClick={() => void agir(escolhidas, "reabrir")}
            >
              Reabrir
            </Button>
          ) : (
            <>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button disabled={enviando}>Adiar</Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent aria-label="Adiar para">
                  <DropdownMenuItem
                    onSelect={() =>
                      void agir(
                        escolhidas,
                        "adiar",
                        dataDeAdiar(hoje, "semana"),
                      )
                    }
                  >
                    1 semana
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={() =>
                      void agir(escolhidas, "adiar", dataDeAdiar(hoje, "mes"))
                    }
                  >
                    1 mês
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setOutraData("")}>
                    Outra data…
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <Button
                variant="primary"
                disabled={enviando}
                onClick={() => void agir(escolhidas, "resolver")}
              >
                <IconeVisto tamanho={16} />
                Marcar como resolvidas
              </Button>
            </>
          )}
          <Button variant="subtle" onClick={() => setSelecionadas(new Set())}>
            Limpar seleção
          </Button>
          {outraData !== null ? (
            <div className="calendario-pendencias__outra-data">
              <label htmlFor={idOutraData}>Adiar para</label>
              <input
                id={idOutraData}
                type="date"
                min={dataDeAdiar(hoje, "dia")}
                value={outraData}
                aria-invalid={outraDataInvalida || undefined}
                aria-describedby={
                  outraDataInvalida ? `${idOutraData}-erro` : undefined
                }
                onChange={(e) => setOutraData(e.target.value)}
              />
              <Button
                disabled={enviando || outraData === "" || outraDataInvalida}
                onClick={() => void agir(escolhidas, "adiar", outraData)}
              >
                Adiar
              </Button>
              {outraDataInvalida ? (
                <p
                  id={`${idOutraData}-erro`}
                  className="calendario-campo__erro"
                >
                  Escolha uma data depois de hoje.
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      <div
        id={`${base}-painel`}
        role="tabpanel"
        aria-labelledby={`${base}-aba-${aba}`}
        className="calendario-pendencias__painel"
      >
        {falhou ? (
          <div className="calendario__erro" role="alert">
            <p>Não foi possível carregar as pendências.</p>
            <Button onClick={ler}>
              <IconeTentarDeNovo tamanho={16} />
              Tentar de novo
            </Button>
          </div>
        ) : itens === null ? (
          <Esqueleto rotulo="Carregando as pendências…" linhas={3} compacto />
        ) : grupos.length === 0 ? (
          <p className="calendario-pendencias__vazio">
            {aba === "vencidas"
              ? "Nada vencido. Tudo em dia."
              : aba === "resolvidas"
                ? "Nenhuma pendência resolvida no período."
                : "Nenhuma pendência no período."}
          </p>
        ) : (
          grupos.map((g) => {
            const aberto = abertosAgora.has(g.tipo);
            const quantos = mostrando[g.tipo] ?? ITENS_POR_VEZ;
            const Icone = ICONE_DA_MARCA[g.marca];
            const idLista = `${base}-grupo-${g.tipo}`;
            return (
              <section
                key={g.tipo}
                className={`calendario-pendencias__grupo calendario-pendencias__grupo--${g.marca}`}
                aria-label={g.rotulo}
              >
                <h3 className="calendario-pendencias__titulo-do-grupo">
                  <button
                    type="button"
                    aria-expanded={aberto}
                    aria-controls={idLista}
                    onClick={() => alternarGrupo(g.tipo)}
                  >
                    <span
                      className="calendario-pendencias__marca"
                      aria-hidden="true"
                    >
                      <Icone tamanho={16} />
                    </span>
                    <span>{g.rotulo}</span>
                    <span className="calendario-pendencias__contagem">
                      {g.itens.length}
                    </span>
                    {g.vencidos > 0 ? (
                      <span className="calendario-pendencias__vencidos">
                        {plural(g.vencidos, "vencido", "vencidos")}
                      </span>
                    ) : null}
                  </button>
                </h3>
                {aberto ? (
                  <>
                    <ul id={idLista} className="calendario-pendencias__itens">
                      {g.itens.slice(0, quantos).map((i) => {
                        const a = acoesDoItem(i);
                        const quem = [i.nome, i.departamento]
                          .filter(Boolean)
                          .join(" · ");
                        return (
                          <li
                            key={i.chave}
                            className={`calendario-pendencias__item calendario-pendencias__item--${i.situacao}`}
                          >
                            {podeEditar ? (
                              <input
                                type="checkbox"
                                checked={selecionadas.has(i.chave)}
                                aria-label={`Selecionar ${i.titulo}${i.nome ? ` de ${i.nome}` : ""}`}
                                onChange={() => alternarSelecao(i.chave)}
                              />
                            ) : null}
                            <div className="calendario-pendencias__textos">
                              <span className="calendario-pendencias__titulo">
                                {i.titulo}
                              </span>
                              {quem ? (
                                <span className="calendario-pendencias__quem">
                                  {quem}
                                </span>
                              ) : null}
                              <span className="calendario-pendencias__situacao">
                                {textoDaSituacao(i, hoje)}
                              </span>
                            </div>
                            <div
                              className="calendario-pendencias__acoes"
                              role="group"
                              aria-label={`Ações: ${i.titulo}${i.nome ? `, ${i.nome}` : ""}`}
                            >
                              {podeEditar && a.resolver ? (
                                <Button
                                  variant="subtle"
                                  disabled={enviando}
                                  onClick={() => void agir([i], "resolver")}
                                >
                                  Resolver
                                </Button>
                              ) : null}
                              {podeEditar && a.reabrir ? (
                                <Button
                                  variant="subtle"
                                  disabled={enviando}
                                  onClick={() => void agir([i], "reabrir")}
                                >
                                  Reabrir
                                </Button>
                              ) : null}
                              {podeEditar && a.adiar ? (
                                <>
                                  <Button
                                    variant="subtle"
                                    disabled={enviando}
                                    onClick={() =>
                                      void agir(
                                        [i],
                                        "adiar",
                                        dataDeAdiar(hoje, "dia"),
                                      )
                                    }
                                  >
                                    Adiar 1 dia
                                  </Button>
                                  <Button
                                    variant="subtle"
                                    disabled={enviando}
                                    onClick={() =>
                                      void agir(
                                        [i],
                                        "adiar",
                                        dataDeAdiar(hoje, "semana"),
                                      )
                                    }
                                  >
                                    Adiar 1 semana
                                  </Button>
                                </>
                              ) : null}
                              {podeEditar && a.registrarFerias ? (
                                <Button
                                  variant="subtle"
                                  onClick={() => onRegistrarFerias(i)}
                                >
                                  Registrar férias
                                </Button>
                              ) : null}
                              {a.abrirFicha && onAbrirFicha ? (
                                <Button
                                  variant="subtle"
                                  onClick={() =>
                                    onAbrirFicha(
                                      i.colaboradorId!,
                                      i.tipo.startsWith("ferias"),
                                    )
                                  }
                                >
                                  Abrir ficha
                                </Button>
                              ) : null}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                    {g.itens.length > quantos ? (
                      <Button
                        variant="subtle"
                        onClick={() =>
                          setMostrando((m) => ({
                            ...m,
                            [g.tipo]: quantos + ITENS_POR_VEZ,
                          }))
                        }
                      >
                        Mostrar mais (
                        {plural(
                          g.itens.length - quantos,
                          "restante",
                          "restantes",
                        )}
                        )
                      </Button>
                    ) : null}
                  </>
                ) : null}
              </section>
            );
          })
        )}
      </div>
      {itens !== null ? (
        <p className="calendario__suave calendario-pendencias__nota">
          Resolver ou adiar não apaga o prazo do calendário. Período: de{" "}
          {formatarDiaCivil(somarDias(hoje, -30))} até os próximos {dias} dias.
        </p>
      ) : null}
    </Sheet>
  );
}

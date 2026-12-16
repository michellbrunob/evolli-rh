/**
 * T258 (paridade, entrega 2) — as colunas da folha da empresa: grupos
 * (ganhos, adicionais, descontos, custo da empresa), o que aparece, a ordem,
 * as marcações de INSS, IRRF e FGTS e as colunas criadas pelo RH. Tudo é
 * rascunho até "Salvar", que grava numa operação só. Vale para as folhas
 * abertas; as fechadas guardam as colunas do fechamento. As marcações de
 * INSS e IRRF entram no cálculo de conferência; a de FGTS, não.
 */
import { useCallback, useEffect, useId, useMemo, useState } from "react";
import type {
  ClienteDaFolha,
  ColunasDaFolha,
  FolhaDaCompetencia,
  FormatoDaColuna,
  GrupoDaColuna,
  Incidencia,
  NovaColuna,
  RubricaDaFolha,
} from "../../api/folhaClient";
import { useEdicaoEmAndamento } from "../../app/edicoesPendentes";
import { Button, FormField, Modal, StatusBadge } from "../../components";
import {
  PaginaComSecoes,
  type SecaoDaPagina,
} from "../../components/PaginaComSecoes";
import { formatarCompetenciaPorExtenso } from "../../format/data";
import { formatarCentavos } from "../../format/moeda";
import { plural } from "../../format/plural";
import {
  IconeCadeado,
  IconeDescer,
  IconeDinheiro,
  IconeMais,
  IconeRemover,
  IconeSubir,
} from "../../ui/icones";
import { Esqueleto } from "../../ui/movimento";
import {
  GRUPOS_DA_COLUNA,
  ORIGEM_DA_COLUNA,
  type RascunhoDasColunas,
  aceitaIncidencia,
  incidenciaDoRascunho,
  nomeComparavel,
  paraSalvarColunas,
  podeEsconder,
  resumoDoRascunho,
  sugestaoDeIncidencia,
  textoDaIncidencia,
  verbaIndividual,
} from "./colunasDaFolha";
import { Voltar } from "./comunsDaFolha";
import { FOLHA_TITULO_ID, mensagemDoErro, valorParaApi } from "./textosDaFolha";

const SECOES: readonly SecaoDaPagina[] = GRUPOS_DA_COLUNA.map((g) => ({
  id: g.id,
  rotulo: g.rotulo,
  Icone: IconeDinheiro,
}));

type Linha =
  | { readonly tipo: "existente"; readonly c: RubricaDaFolha }
  | {
      readonly tipo: "nova";
      readonly c: NovaColuna & { readonly chaveLocal: string };
    };

const RESERVADOS = new Set([
  "salario",
  "salariobase",
  "inss",
  "irrf",
  "fgts",
  // Entram sozinhas, de Férias e ausências.
  "falta",
  "faltas",
  "dsr",
]);

const VAZIO: RascunhoDasColunas = { colunas: [], novas: [], excluir: [] };

export function ColunasDaFolhaTela({
  cliente,
  folhaId,
  onVoltar,
  onAviso,
}: {
  readonly cliente: ClienteDaFolha;
  /** A folha de onde se veio (para "mesmo valor para todos"), ou `null`. */
  readonly folhaId: string | null;
  readonly onVoltar: () => void;
  readonly onAviso: (
    titulo: string,
    tom?: "sucesso" | "erro",
    texto?: string,
  ) => void;
}) {
  const [dados, setDados] = useState<ColunasDaFolha | null>(null);
  const [folha, setFolha] = useState<FolhaDaCompetencia | null>(null);
  const [rascunho, setRascunho] = useState<RascunhoDasColunas>(VAZIO);
  const [falhou, setFalhou] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [novaEm, setNovaEm] = useState<GrupoDaColuna | null>(null);
  const [excluindo, setExcluindo] = useState<RubricaDaFolha | null>(null);

  const carregar = useCallback(async () => {
    setFalhou(null);
    try {
      const [c, f] = await Promise.all([
        cliente.colunas(),
        folhaId ? cliente.folha(folhaId) : Promise.resolve(null),
      ]);
      setDados(c);
      setFolha(f);
      setRascunho({ colunas: c.colunas, novas: [], excluir: [] });
    } catch (e) {
      setFalhou(mensagemDoErro(e, "Não foi possível carregar as colunas."));
    }
  }, [cliente, folhaId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const originais = useMemo(() => dados?.colunas ?? [], [dados]);
  const resumo = useMemo(
    () => resumoDoRascunho(originais, rascunho),
    [originais, rascunho],
  );
  useEdicaoEmAndamento("Colunas da folha", {
    pendente: resumo.quantas > 0,
    salvando,
  });

  const folhaFechada = folha !== null && folha.situacao === "fechada";
  const travado = !dados?.permissoes.editar || folhaFechada || salvando;
  const folhaAberta = folha !== null && folha.situacao === "aberta";

  const mudar = (id: string, campos: Partial<RubricaDaFolha>) =>
    setRascunho((r) => ({
      ...r,
      colunas: r.colunas.map((c) => (c.id === id ? { ...c, ...campos } : c)),
    }));

  const mover = (c: RubricaDaFolha, passo: -1 | 1) =>
    setRascunho((r) => {
      const doGrupo = r.colunas
        .filter((x) => x.grupo === c.grupo && !r.excluir.includes(x.id))
        .sort((a, b) => a.ordem - b.ordem);
      const i = doGrupo.findIndex((x) => x.id === c.id);
      const j = i + passo;
      if (i < 0 || j < 0 || j >= doGrupo.length) return r;
      const nova = [...doGrupo];
      [nova[i], nova[j]] = [nova[j]!, nova[i]!];
      const ordem = new Map(nova.map((x, k) => [x.id, k + 1]));
      return {
        ...r,
        colunas: r.colunas.map((x) =>
          ordem.has(x.id) ? { ...x, ordem: ordem.get(x.id)! } : x,
        ),
      };
    });

  async function salvar() {
    if (!dados) return;
    setSalvando(true);
    setErro(null);
    try {
      const corpo = paraSalvarColunas(
        dados.versao,
        originais,
        rascunho,
        folha ? { id: folha.id, versao: folha.versao } : null,
      );
      const r = await cliente.salvarColunas(corpo);
      const nomes = corpo.novas.map((n) => n.nome);
      onAviso(
        "Colunas salvas",
        "sucesso",
        nomes.length > 0
          ? `${nomes.join(", ")} já ${nomes.length === 1 ? "aparece" : "aparecem"} na folha.${r.aplicados > 0 ? ` Valor lançado para ${plural(r.aplicados, "pessoa", "pessoas")}.` : ""}`
          : undefined,
      );
      setDados(r);
      setRascunho({ colunas: r.colunas, novas: [], excluir: [] });
      if (folhaId) onVoltar();
    } catch (e) {
      setErro(
        mensagemDoErro(
          e,
          "Não foi possível salvar as colunas. Nada foi alterado.",
        ),
      );
    } finally {
      setSalvando(false);
    }
  }

  const linhasDo = (g: GrupoDaColuna): Linha[] => [
    ...rascunho.colunas
      .filter((c) => c.grupo === g && !rascunho.excluir.includes(c.id))
      .sort((a, b) => a.ordem - b.ordem)
      .map((c) => ({ tipo: "existente" as const, c })),
    ...rascunho.novas
      .filter((n) => n.grupo === g)
      .map((c) => ({ tipo: "nova" as const, c })),
  ];

  const todosOsNomes = [
    ...rascunho.colunas
      .filter((c) => !rascunho.excluir.includes(c.id))
      .map((c) => c.nome),
    ...rascunho.novas.map((n) => n.nome),
  ].map(nomeComparavel);

  return (
    <div className="folha">
      <header className="folha__cabecalho">
        <Voltar
          rotulo={
            folha
              ? `Folha de ${formatarCompetenciaPorExtenso(folha.competencia)}`
              : "Configurar a folha"
          }
          onClick={onVoltar}
        />
        <div className="folha__titulos">
          <h1 id={FOLHA_TITULO_ID} className="folha__titulo" tabIndex={-1}>
            Colunas da folha
          </h1>
          <p className="folha__subtitulo">
            Valem para todas as folhas abertas da empresa. As fechadas guardam
            as colunas do dia do fechamento.
          </p>
        </div>
      </header>

      {falhou ? (
        <div className="folha__erro" role="alert">
          <span>{falhou}</span>
          <Button variant="secondary" onClick={() => void carregar()}>
            Tentar novamente
          </Button>
        </div>
      ) : !dados ? (
        <div className="folha__carregando">
          <Esqueleto rotulo="Carregando as colunas…" linhas={8} />
        </div>
      ) : (
        <>
          {folhaFechada ? (
            <p className="folha__aviso-linha" role="status">
              Esta folha está fechada. Reabra a folha para mudar as colunas.
            </p>
          ) : !dados.permissoes.editar ? (
            <p className="folha__aviso-linha" role="status">
              Você pode consultar. Só RH e DP mudam as colunas.
            </p>
          ) : null}
          <PaginaComSecoes
            secoes={SECOES}
            prefixo="folha-colunas"
            rotulo="Grupos de colunas"
          >
            {GRUPOS_DA_COLUNA.map((g) => {
              const comIncidencia = g.id === "ganhos" || g.id === "adicionais";
              const linhas = linhasDo(g.id);
              return (
                <section
                  key={g.id}
                  id={`folha-colunas-${g.id}`}
                  className="folha__secao"
                  aria-labelledby={`folha-colunas-${g.id}-titulo`}
                >
                  <div className="folha__secao-titulo">
                    <h2 id={`folha-colunas-${g.id}-titulo`} tabIndex={-1}>
                      {g.rotulo}
                    </h2>
                    {dados.permissoes.editar && !folhaFechada ? (
                      <Button
                        variant="secondary"
                        disabled={salvando}
                        onClick={() => setNovaEm(g.id)}
                      >
                        <IconeMais tamanho={16} />
                        Nova coluna
                      </Button>
                    ) : null}
                  </div>
                  <p className="folha__suave">{g.texto}</p>
                  <div className="folha__tabela-caixa">
                    <table
                      className="folha__tabela folha__colunas"
                      aria-label={`Colunas de ${g.rotulo.toLowerCase()}`}
                    >
                      <thead>
                        <tr>
                          <th scope="col">Coluna</th>
                          <th scope="col">Aparece na folha</th>
                          {comIncidencia ? (
                            <>
                              <th scope="col">INSS</th>
                              <th scope="col">IRRF</th>
                              <th scope="col">FGTS</th>
                            </>
                          ) : null}
                          <th scope="col">
                            <span className="folha__suave">Ações</span>
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {linhas.length === 0 ? (
                          <tr>
                            <td colSpan={comIncidencia ? 6 : 3}>
                              <span className="folha__suave">
                                Nenhuma coluna neste grupo.
                              </span>
                            </td>
                          </tr>
                        ) : null}
                        {linhas.map((l, i) => (
                          <LinhaDaColuna
                            key={l.tipo === "nova" ? l.c.chaveLocal : l.c.id}
                            linha={l}
                            primeira={i === 0}
                            ultima={
                              i === linhas.length - 1 ||
                              linhas[i + 1]?.tipo === "nova"
                            }
                            comIncidencia={comIncidencia}
                            travado={travado}
                            onMudar={mudar}
                            onMover={mover}
                            onExcluir={(c) => setExcluindo(c)}
                            onTirarNova={(chave) =>
                              setRascunho((r) => ({
                                ...r,
                                novas: r.novas.filter(
                                  (n) => n.chaveLocal !== chave,
                                ),
                              }))
                            }
                          />
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              );
            })}
          </PaginaComSecoes>

          <div
            className={`folha__rodape-fixo${resumo.quantas === 0 && !erro ? " folha__rodape-fixo--vazio" : ""}`}
            role="region"
            aria-label="Salvar as colunas"
          >
            <div className="folha__rodape-resumo">
              <strong>
                {resumo.quantas === 0
                  ? "Nenhuma alteração"
                  : plural(
                      resumo.quantas,
                      "alteração não salva",
                      "alterações não salvas",
                    )}
              </strong>
              <span className="folha__suave">
                {resumo.quantas > 0
                  ? `${resumo.frases.join(" · ")}. Nenhum valor é apagado.`
                  : "As mudanças valem para todas as folhas abertas. Nenhum valor é apagado."}
              </span>
              {erro ? (
                <span className="folha__erro-curto" role="alert">
                  {erro}
                </span>
              ) : null}
            </div>
            <Button
              variant="secondary"
              disabled={salvando || resumo.quantas === 0}
              onClick={() =>
                setRascunho({ colunas: originais, novas: [], excluir: [] })
              }
            >
              Desfazer
            </Button>
            <Button
              aria-busy={salvando || undefined}
              disabled={travado || resumo.quantas === 0}
              onClick={() => void salvar()}
            >
              {salvando
                ? "Salvando…"
                : folha
                  ? "Salvar e voltar para a folha"
                  : "Salvar"}
            </Button>
          </div>
        </>
      )}

      {novaEm ? (
        <JanelaDaNovaColuna
          grupo={novaEm}
          nomesUsados={todosOsNomes}
          folha={folhaAberta ? folha : null}
          onFechar={() => setNovaEm(null)}
          onAdicionar={(n) => {
            setRascunho((r) => ({
              ...r,
              novas: [...r.novas, { ...n, chaveLocal: crypto.randomUUID() }],
            }));
            setNovaEm(null);
          }}
        />
      ) : null}

      {excluindo ? (
        <JanelaDeExcluir
          coluna={excluindo}
          folha={folha}
          onFechar={() => setExcluindo(null)}
          onEsconder={() => {
            mudar(excluindo.id, { ativa: false });
            setExcluindo(null);
          }}
          onExcluir={() => {
            setRascunho((r) => ({
              ...r,
              excluir: [...r.excluir, excluindo.id],
            }));
            setExcluindo(null);
          }}
        />
      ) : null}
    </div>
  );
}

function LinhaDaColuna({
  linha,
  primeira,
  ultima,
  comIncidencia,
  travado,
  onMudar,
  onMover,
  onExcluir,
  onTirarNova,
}: {
  readonly linha: Linha;
  readonly primeira: boolean;
  readonly ultima: boolean;
  readonly comIncidencia: boolean;
  readonly travado: boolean;
  readonly onMudar: (id: string, campos: Partial<RubricaDaFolha>) => void;
  readonly onMover: (c: RubricaDaFolha, passo: -1 | 1) => void;
  readonly onExcluir: (c: RubricaDaFolha) => void;
  readonly onTirarNova: (chaveLocal: string) => void;
}) {
  const c = linha.c;
  const nova = linha.tipo === "nova";
  const origem = nova ? "rh" : linha.c.origem;
  const quantidade = c.formato === "quantidade";
  const inc = incidenciaDoRascunho({ ...c, origem });
  const sug = sugestaoDeIncidencia(c.nome, c.grupo, c.formato);
  const aceita = aceitaIncidencia({ ...c, origem });
  const diferente =
    aceita &&
    (inc.inss !== sug.inss || inc.irrf !== sug.irrf || inc.fgts !== sug.fgts);
  const fixa = !podeEsconder({ origem });
  const marcar = (
    k: "incideInss" | "incideIrrf" | "incideFgts",
    v: boolean,
  ) => {
    if (linha.tipo === "existente") onMudar(linha.c.id, { [k]: v });
  };
  const celula = (
    k: keyof Incidencia,
    campo: "incideInss" | "incideIrrf" | "incideFgts",
  ) =>
    origem === "cadastro" ? (
      <td>
        <span className="folha__sempre">
          <IconeCadeado tamanho={14} />
          Sempre
        </span>
      </td>
    ) : !aceita ? (
      <td>
        <span className="folha__suave" aria-label="Não se aplica">
          –
        </span>
      </td>
    ) : (
      <td>
        <input
          type="checkbox"
          aria-label={`${k.toUpperCase()} em ${c.nome}`}
          checked={inc[k]}
          disabled={travado || nova}
          onChange={(e) => marcar(campo, e.target.checked)}
        />
      </td>
    );
  return (
    <tr>
      <th scope="row">
        <span className="folha__pessoa">
          <strong>{c.nome}</strong>
          <span className="folha__selos">
            <StatusBadge>
              {nova
                ? "Nova · criada pelo RH"
                : origem === "lei" && c.grupo !== "empresa"
                  ? // INSS e IRRF: o Evolli calcula para conferência.
                    "Calculada pela tabela · conferência"
                  : ORIGEM_DA_COLUNA[origem]}
            </StatusBadge>
            {quantidade ? (
              <StatusBadge>Quantidade · não soma</StatusBadge>
            ) : null}
          </span>
          {diferente ? (
            <span className="folha__suave">
              {`A tabela de incidências sugere ${textoDaIncidencia(sug)}.`}
              {linha.tipo === "existente" && !travado ? (
                <>
                  {" "}
                  <button
                    type="button"
                    className="folha__link"
                    onClick={() =>
                      onMudar(linha.c.id, {
                        incideInss: sug.inss,
                        incideIrrf: sug.irrf,
                        incideFgts: sug.fgts,
                      })
                    }
                  >
                    Usar a sugestão
                  </button>
                </>
              ) : null}
            </span>
          ) : null}
        </span>
      </th>
      <td>
        {fixa ? (
          <span className="folha__sempre">
            <IconeCadeado tamanho={14} />
            Sempre
          </span>
        ) : (
          <input
            type="checkbox"
            aria-label={`${c.nome} aparece na folha`}
            checked={nova ? true : linha.c.ativa}
            disabled={travado || nova}
            onChange={(e) =>
              linha.tipo === "existente" &&
              onMudar(linha.c.id, { ativa: e.target.checked })
            }
          />
        )}
      </td>
      {comIncidencia ? (
        <>
          {celula("inss", "incideInss")}
          {celula("irrf", "incideIrrf")}
          {celula("fgts", "incideFgts")}
        </>
      ) : null}
      <td>
        <span className="folha__acoes-da-linha">
          {linha.tipo === "existente" ? (
            <>
              <Button
                variant="subtle"
                aria-label={`Subir ${c.nome}`}
                disabled={travado || primeira}
                onClick={() => onMover(linha.c, -1)}
              >
                <IconeSubir tamanho={16} />
              </Button>
              <Button
                variant="subtle"
                aria-label={`Descer ${c.nome}`}
                disabled={travado || ultima}
                onClick={() => onMover(linha.c, 1)}
              >
                <IconeDescer tamanho={16} />
              </Button>
            </>
          ) : null}
          {origem === "rh" && !travado ? (
            <Button
              variant="subtle"
              aria-label={`Excluir ${c.nome}`}
              onClick={() =>
                linha.tipo === "nova"
                  ? onTirarNova(linha.c.chaveLocal)
                  : onExcluir(linha.c)
              }
            >
              <IconeRemover tamanho={16} />
            </Button>
          ) : null}
        </span>
      </td>
    </tr>
  );
}

function JanelaDaNovaColuna({
  grupo,
  nomesUsados,
  folha,
  onFechar,
  onAdicionar,
}: {
  readonly grupo: GrupoDaColuna;
  readonly nomesUsados: readonly string[];
  /** Folha aberta de onde se veio (para "mesmo valor para todos"). */
  readonly folha: FolhaDaCompetencia | null;
  readonly onFechar: () => void;
  readonly onAdicionar: (n: NovaColuna) => void;
}) {
  const id = useId();
  const [nome, setNome] = useState("");
  const [formato, setFormato] = useState<FormatoDaColuna>("moeda");
  const [marcadas, setMarcadas] = useState<Incidencia | null>(null);
  const [valor, setValor] = useState("");
  const [erros, setErros] = useState<Readonly<Record<string, string>>>({});
  const rotulo = GRUPOS_DA_COLUNA.find((g) => g.id === grupo)!.rotulo;
  const aceita = aceitaIncidencia({ grupo, formato });
  const inc = marcadas ?? sugestaoDeIncidencia(nome, grupo, formato);
  const centavos = (() => {
    const t = valorParaApi(valor);
    return t === null ? null : Math.round(Number(t) * 100);
  })();
  const semValor = folha ? folha.pessoas.length : 0;

  function adicionar() {
    const e: Record<string, string> = {};
    const n = nome.trim().replace(/\s+/g, " ");
    const comparavel = nomeComparavel(n);
    if (comparavel.length < 2) e.nome = "Dê um nome à coluna.";
    else if (RESERVADOS.has(comparavel) || comparavel.startsWith("beneficio"))
      e.nome = "Esse nome é de uma coluna do sistema.";
    else if (nomesUsados.includes(comparavel))
      e.nome = "Já existe uma coluna com esse nome.";
    if (valor.trim() && (centavos === null || centavos <= 0))
      e.valor = "Use um valor em reais, como 150,00.";
    setErros(e);
    if (Object.keys(e).length > 0) return;
    onAdicionar({
      nome: n,
      grupo,
      formato,
      incideInss: aceita ? inc.inss : false,
      incideIrrf: aceita ? inc.irrf : false,
      incideFgts: aceita ? inc.fgts : false,
      ...(folha && formato === "moeda" && centavos
        ? { valorParaTodos: centavos }
        : {}),
    });
  }

  return (
    <Modal
      aberto
      titulo={`Nova coluna em ${rotulo}`}
      onFechar={onFechar}
      alterado={nome.length > 0 || valor.length > 0}
      rodape={
        <>
          <Button variant="secondary" onClick={onFechar}>
            Cancelar
          </Button>
          <Button onClick={adicionar}>Adicionar coluna</Button>
        </>
      }
    >
      <div className="folha__formulario">
        <FormField
          id={`${id}-nome`}
          label="Nome da coluna"
          required
          {...(erros.nome ? { error: erros.nome } : {})}
        >
          {(control) => (
            <input
              {...control}
              autoComplete="off"
              maxLength={60}
              placeholder="Ex.: Auxílio-creche"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
            />
          )}
        </FormField>
        <fieldset className="folha__opcoes folha__opcoes--linha">
          <legend>Tipo de valor</legend>
          {(
            [
              ["moeda", "Dinheiro (R$)"],
              ["quantidade", "Quantidade"],
            ] as const
          ).map(([v, r]) => (
            <label key={v} className="folha__opcao">
              <input
                type="radio"
                name={`${id}-formato`}
                checked={formato === v}
                onChange={() => setFormato(v)}
              />
              <span>{r}</span>
            </label>
          ))}
        </fieldset>
        {formato === "quantidade" ? (
          <p className="folha__suave">
            Quantidade não soma nos totais nem entra no INSS, no IRRF ou no
            FGTS.
          </p>
        ) : null}
        {aceita ? (
          <fieldset className="folha__opcoes folha__opcoes--linha">
            <legend>Entra no cálculo de</legend>
            {(["inss", "fgts", "irrf"] as const).map((k) => (
              <label key={k} className="folha__ciente">
                <input
                  type="checkbox"
                  checked={inc[k]}
                  onChange={(e) =>
                    setMarcadas({ ...inc, [k]: e.target.checked })
                  }
                />
                <span>{k.toUpperCase()}</span>
              </label>
            ))}
            <span className="folha__suave">
              {marcadas
                ? `A tabela de incidências sugere ${textoDaIncidencia(sugestaoDeIncidencia(nome, grupo, formato))}.`
                : "Marcado pela tabela de incidências, a partir do nome. Confirme com a contabilidade."}
            </span>
          </fieldset>
        ) : null}
        {folha && formato === "moeda" ? (
          <FormField
            id={`${id}-valor`}
            label="Mesmo valor para todos (opcional)"
            help={
              centavos && centavos > 0
                ? `${formatarCentavos(centavos)} vai para ${plural(semValor, "pessoa", "pessoas")} desta folha. Dá para mudar o valor de cada uma depois.`
                : "Deixe vazio para lançar o valor de cada pessoa."
            }
            {...(erros.valor ? { error: erros.valor } : {})}
          >
            {(control) => (
              <input
                {...control}
                inputMode="decimal"
                autoComplete="off"
                placeholder="0,00"
                value={valor}
                onChange={(e) => setValor(e.target.value)}
              />
            )}
          </FormField>
        ) : null}
        {folha &&
        formato === "moeda" &&
        valor.trim() &&
        verbaIndividual(nome) ? (
          <p className="folha__aviso-linha" role="status">
            Essa verba costuma ser diferente para cada pessoa. O melhor é deixar
            vazio e lançar o valor de cada uma.
          </p>
        ) : null}
        <p className="folha__suave">
          {folha
            ? `Aparece na folha de ${formatarCompetenciaPorExtenso(folha.competencia)} e nas demais abertas.`
            : "Aparece em todas as folhas abertas."}
        </p>
      </div>
    </Modal>
  );
}

function JanelaDeExcluir({
  coluna,
  folha,
  onFechar,
  onEsconder,
  onExcluir,
}: {
  readonly coluna: RubricaDaFolha;
  readonly folha: FolhaDaCompetencia | null;
  readonly onFechar: () => void;
  readonly onEsconder: () => void;
  readonly onExcluir: () => void;
}) {
  const nesta = folha?.porRubrica.find((r) => r.rubricaId === coluna.id);
  return (
    <Modal
      aberto
      titulo={`Excluir a coluna ${coluna.nome}?`}
      onFechar={onFechar}
      rodape={
        <>
          <Button variant="secondary" onClick={onEsconder}>
            Só esconder
          </Button>
          <Button onClick={onExcluir}>Excluir coluna</Button>
        </>
      }
    >
      <div className="folha__formulario">
        {nesta && folha ? (
          <p>
            {`Na folha de ${formatarCompetenciaPorExtenso(folha.competencia)}, ${plural(nesta.pessoas, "pessoa tem", "pessoas têm")} valor nela, somando ${formatarCentavos(nesta.centavos)}.`}
          </p>
        ) : null}
        <p>
          A coluna sai das folhas abertas e os valores saem dos totais. Eles
          ficam guardados: se você criar de novo uma coluna com o mesmo nome,
          eles voltam.
        </p>
        <p className="folha__suave">
          Esconder tem o mesmo efeito nos totais e pode ser desfeito aqui, a
          qualquer momento.
        </p>
      </div>
    </Modal>
  );
}

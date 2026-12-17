/**
 * T258 (paridade, entrega 2) — as colunas da folha da empresa: grupos
 * (ganhos, adicionais, descontos, custo da empresa), o que aparece, a ordem,
 * as marcações de INSS, IRRF e FGTS e as colunas criadas pelo RH. Tudo é
 * rascunho até "Salvar", que grava numa operação só. Vale para as folhas
 * abertas; as fechadas guardam as colunas do fechamento. As marcações de
 * INSS e IRRF entram no cálculo de conferência; a de FGTS, não.
 */
import { useCallback, useEffect, useId, useMemo, useState } from "react";
import {
  type ClienteDaFolha,
  type ColunasDaFolha,
  ErroDaFolha,
  type FolhaDaCompetencia,
  type FormatoDaColuna,
  type GrupoDaColuna,
  type Incidencia,
  type NovaColuna,
  type RubricaDaFolha,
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
  type ColunaNova,
  GRUPOS_DA_COLUNA,
  type LinhaDeColuna,
  ORIGEM_DA_COLUNA,
  type RascunhoDasColunas,
  aceitaIncidencia,
  grupoReordenado,
  incidenciaDoRascunho,
  linhasDoGrupo,
  moverColuna,
  mudancasDoRascunho,
  nomeComparavel,
  paraSalvarColunas,
  podeEsconder,
  resumoDoRascunho,
  sugestaoDeIncidencia,
  textoDaIncidencia,
  verbaIndividual,
} from "./colunasDaFolha";
import { Voltar, useSairAposGravar } from "./comunsDaFolha";
import {
  erroDaCelula,
  formatarQuantidade,
  lerValorDaCelula,
} from "./regrasDaPlanilha";
import { FOLHA_TITULO_ID, mensagemDoErro } from "./textosDaFolha";

const SECOES: readonly SecaoDaPagina[] = GRUPOS_DA_COLUNA.map((g) => ({
  id: g.id,
  rotulo: g.rotulo,
  Icone: IconeDinheiro,
}));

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

const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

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
  /** Alguém salvou antes: só dá para seguir recarregando. */
  const [conflito, setConflito] = useState(false);
  const [novaEm, setNovaEm] = useState<GrupoDaColuna | null>(null);
  const [excluindo, setExcluindo] = useState<RubricaDaFolha | null>(null);

  const carregar = useCallback(async () => {
    setFalhou(null);
    setErro(null);
    setConflito(false);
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
  const sairAposGravar = useSairAposGravar(salvando);

  const folhaFechada = folha !== null && folha.situacao === "fechada";
  const travado = !dados?.permissoes.editar || folhaFechada || salvando;
  const folhaAberta = folha !== null && folha.situacao === "aberta";

  const mudar = (id: string, campos: Partial<RubricaDaFolha>) =>
    setRascunho((r) => ({
      ...r,
      colunas: r.colunas.map((c) => (c.id === id ? { ...c, ...campos } : c)),
    }));

  const mudarNova = (chave: string, campos: Partial<ColunaNova>) =>
    setRascunho((r) => ({
      ...r,
      novas: r.novas.map((n) =>
        n.chaveLocal === chave ? { ...n, ...campos } : n,
      ),
    }));

  const mover = (l: LinhaDeColuna, passo: -1 | 1) =>
    setRascunho((r) => moverColuna(r, l.c.grupo, l.id, passo));

  async function salvar() {
    if (!dados) return;
    setSalvando(true);
    setErro(null);
    setConflito(false);
    try {
      const corpo = paraSalvarColunas(
        dados.versao,
        originais,
        rascunho,
        folha ? { id: folha.id, versao: folha.versao } : null,
      );
      const r = await cliente.salvarColunas(corpo);
      const nomes = corpo.novas
        .filter((n) => n.ativa !== false)
        .map((n) => n.nome);
      onAviso(
        "Colunas salvas",
        "sucesso",
        nomes.length > 0
          ? `${nomes.join(" e ")} já ${nomes.length === 1 ? "aparece" : "aparecem"} na folha.${r.aplicados > 0 ? ` ${plural(r.aplicados, "valor lançado", "valores lançados")}.` : ""}`
          : undefined,
      );
      setDados(r);
      setRascunho({ colunas: r.colunas, novas: [], excluir: [] });
      if (folhaId) sairAposGravar(onVoltar);
    } catch (e) {
      setConflito(e instanceof ErroDaFolha && e.status === 409);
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

  // Só mudar de posição aparece no título do grupo, não em cada linha.
  const mexidas = useMemo(
    () =>
      new Set(
        mudancasDoRascunho(originais, rascunho).flatMap((m) =>
          Object.keys(m).some((k) => k !== "id" && k !== "ordem") ? [m.id] : [],
        ),
      ),
    [originais, rascunho],
  );
  const nomesUsados = [
    ...rascunho.colunas.filter((c) => !rascunho.excluir.includes(c.id)),
    ...rascunho.novas,
  ].map((c) => ({ grupo: c.grupo, nome: c.nome }));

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
              const linhas = linhasDoGrupo(rascunho, g.id);
              const naPlanilha = linhas.filter(
                (l) => l.c.ativa !== false,
              ).length;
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
                    <span className="folha__suave folha__colunas-conta">
                      {linhas.length === 0
                        ? null
                        : `${naPlanilha} de ${linhas.length} na planilha${grupoReordenado(originais, rascunho, g.id) ? " · nova ordem, ainda não salva" : ""}`}
                    </span>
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
                  <div className="folha__tabela-caixa folha__tabela-caixa--colunas">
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
                            <span className="folha__so-leitor">Ações</span>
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
                            key={l.id}
                            linha={l}
                            mudou={l.tipo === "nova" || mexidas.has(l.id)}
                            primeira={i === 0}
                            ultima={i === linhas.length - 1}
                            comIncidencia={comIncidencia}
                            travado={travado}
                            onMudar={mudar}
                            onMudarNova={mudarNova}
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

          {/* Sem alteração, o rodapé não cobre a lista. */}
          {resumo.quantas > 0 || erro ? (
            <div
              className="folha__rodape-fixo folha__rodape-fixo--surge"
              role="region"
              aria-label="Salvar as colunas"
            >
              <div className="folha__rodape-resumo">
                <strong>
                  {plural(
                    resumo.quantas,
                    "alteração não salva",
                    "alterações não salvas",
                  )}
                </strong>
                <span className="folha__suave">
                  {`${maiuscula(resumo.frases.join(" · "))}. Nenhum valor é apagado.`}
                </span>
                {erro ? (
                  <span className="folha__erro-curto" role="alert">
                    {erro}
                  </span>
                ) : null}
              </div>
              <Button
                variant="secondary"
                disabled={salvando}
                onClick={() => {
                  setErro(null);
                  setConflito(false);
                  setRascunho({ colunas: originais, novas: [], excluir: [] });
                }}
              >
                Desfazer
              </Button>
              {conflito ? (
                <Button disabled={salvando} onClick={() => void carregar()}>
                  Recarregar as colunas
                </Button>
              ) : (
                <Button
                  aria-busy={salvando || undefined}
                  disabled={travado}
                  onClick={() => void salvar()}
                >
                  {salvando
                    ? "Salvando…"
                    : folha
                      ? "Salvar e voltar para a folha"
                      : "Salvar"}
                </Button>
              )}
            </div>
          ) : null}
        </>
      )}

      {novaEm ? (
        <JanelaDaNovaColuna
          grupo={novaEm}
          nomesUsados={nomesUsados}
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
  mudou,
  primeira,
  ultima,
  comIncidencia,
  travado,
  onMudar,
  onMudarNova,
  onMover,
  onExcluir,
  onTirarNova,
}: {
  readonly linha: LinhaDeColuna;
  /** Nova ou com mudança ainda não salva. */
  readonly mudou: boolean;
  readonly primeira: boolean;
  readonly ultima: boolean;
  readonly comIncidencia: boolean;
  readonly travado: boolean;
  readonly onMudar: (id: string, campos: Partial<RubricaDaFolha>) => void;
  readonly onMudarNova: (chave: string, campos: Partial<ColunaNova>) => void;
  readonly onMover: (l: LinhaDeColuna, passo: -1 | 1) => void;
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
  const ativa = c.ativa !== false;
  const mudar = (
    campos: Partial<
      Pick<RubricaDaFolha, "ativa" | "incideInss" | "incideIrrf" | "incideFgts">
    >,
  ) =>
    linha.tipo === "existente"
      ? onMudar(linha.id, campos)
      : onMudarNova(linha.id, campos);
  const celula = (
    k: keyof Incidencia,
    campo: "incideInss" | "incideIrrf" | "incideFgts",
  ) =>
    origem === "cadastro" ? (
      <td data-rotulo={k.toUpperCase()}>
        <span className="folha__sempre">
          <IconeCadeado tamanho={14} />
          Sempre
        </span>
      </td>
    ) : !aceita ? (
      <td data-rotulo={k.toUpperCase()}>
        <span className="folha__suave" aria-label="Não se aplica">
          –
        </span>
      </td>
    ) : (
      <td data-rotulo={k.toUpperCase()}>
        <input
          type="checkbox"
          aria-label={`${k.toUpperCase()} em ${c.nome}`}
          checked={inc[k]}
          disabled={travado}
          onChange={(e) => mudar({ [campo]: e.target.checked })}
        />
      </td>
    );
  return (
    <tr
      className={
        [
          mudou ? "folha__coluna--mudou" : null,
          ativa ? null : "folha__coluna--escondida",
        ]
          .filter(Boolean)
          .join(" ") || undefined
      }
    >
      <th scope="row">
        <span className="folha__pessoa">
          <strong>{c.nome}</strong>
          <span className="folha__selos">
            {mudou && !nova ? (
              <StatusBadge variant="info">Não salva</StatusBadge>
            ) : null}
            <StatusBadge variant={nova ? "info" : "neutral"}>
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
              {!travado ? (
                <>
                  {" "}
                  <button
                    type="button"
                    className="folha__link"
                    onClick={() =>
                      mudar({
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
      <td data-rotulo="Aparece na folha">
        {fixa ? (
          <span className="folha__sempre">
            <IconeCadeado tamanho={14} />
            Sempre
          </span>
        ) : (
          <input
            type="checkbox"
            aria-label={`${c.nome} aparece na folha`}
            checked={ativa}
            disabled={travado}
            onChange={(e) => mudar({ ativa: e.target.checked })}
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
      <td className="folha__colunas-acoes">
        <span className="folha__acoes-da-linha">
          <Button
            variant="subtle"
            aria-label={`Subir ${c.nome}`}
            disabled={travado || primeira}
            onClick={() => onMover(linha, -1)}
          >
            <IconeSubir tamanho={16} />
          </Button>
          <Button
            variant="subtle"
            aria-label={`Descer ${c.nome}`}
            disabled={travado || ultima}
            onClick={() => onMover(linha, 1)}
          >
            <IconeDescer tamanho={16} />
          </Button>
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
  readonly nomesUsados: readonly {
    readonly grupo: GrupoDaColuna;
    readonly nome: string;
  }[];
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
  const quantidade = formato === "quantidade";
  const centavos = valor.trim() ? lerValorDaCelula(valor) : null;
  const comValor = centavos !== null && centavos > 0;
  const semValor = folha ? folha.pessoas.length : 0;
  const valorNoTexto = (v: number) =>
    quantidade ? formatarQuantidade(v) : formatarCentavos(v);
  const nomeLimpo = nome.trim().replace(/\s+/g, " ");
  // Em outro grupo pode: são duas colunas diferentes, mas o RH precisa saber.
  const emOutroGrupo = nomesUsados.find(
    (c) =>
      c.grupo !== grupo &&
      nomeLimpo.length > 1 &&
      nomeComparavel(c.nome) === nomeComparavel(nomeLimpo),
  );

  function adicionar() {
    const e: Record<string, string> = {};
    const comparavel = nomeComparavel(nomeLimpo);
    if (comparavel.length < 2) e.nome = "Dê um nome à coluna.";
    else if (
      RESERVADOS.has(comparavel) ||
      /^(total)?beneficio/.test(comparavel)
    )
      e.nome =
        "Esse nome é de uma coluna do sistema, que o Evolli preenche sozinho. Escolha outro.";
    else if (
      nomesUsados.some(
        (c) => c.grupo === grupo && nomeComparavel(c.nome) === comparavel,
      )
    )
      e.nome = `Já existe uma coluna com esse nome em ${rotulo}.`;
    if (folha && valor.trim()) {
      const recusa = erroDaCelula(valor);
      if (recusa?.startsWith("O limite")) e.valor = recusa;
      else if (recusa || !comValor)
        e.valor = quantidade
          ? "Use uma quantidade, como 10 ou 7,5."
          : "Use um valor em reais, como 150,00.";
    }
    setErros(e);
    if (Object.keys(e).length > 0) return;
    onAdicionar({
      nome: nomeLimpo,
      grupo,
      formato,
      incideInss: aceita ? inc.inss : false,
      incideIrrf: aceita ? inc.irrf : false,
      incideFgts: aceita ? inc.fgts : false,
      ...(folha && comValor ? { valorParaTodos: centavos } : {}),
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
          {...(emOutroGrupo
            ? {
                help: `Já existe ${emOutroGrupo.nome} em ${GRUPOS_DA_COLUNA.find((g) => g.id === emOutroGrupo.grupo)!.rotulo}. Serão duas colunas diferentes.`,
              }
            : {})}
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
        {folha ? (
          <FormField
            id={`${id}-valor`}
            label={
              quantidade
                ? "Mesma quantidade para todos (opcional)"
                : "Mesmo valor para todos (opcional)"
            }
            help={
              comValor
                ? `${valorNoTexto(centavos)} vai para ${plural(semValor, "pessoa", "pessoas")} desta folha, menos quem já tiver valor guardado numa coluna com esse nome. Dá para mudar o de cada uma depois.`
                : "Deixe vazio para lançar o valor de cada pessoa."
            }
            {...(erros.valor ? { error: erros.valor } : {})}
          >
            {(control) => (
              <input
                {...control}
                inputMode="decimal"
                autoComplete="off"
                placeholder={quantidade ? "0" : "0,00"}
                value={valor}
                onChange={(e) => setValor(e.target.value)}
              />
            )}
          </FormField>
        ) : null}
        {folha && valor.trim() && verbaIndividual(nome) ? (
          <p className="folha__aviso-linha" role="status">
            Essa verba costuma ser diferente para cada pessoa. O melhor é deixar
            vazio e lançar o valor de cada uma.
          </p>
        ) : null}
        <figure className="folha__amostra">
          <figcaption className="folha__suave">
            Como fica na planilha
          </figcaption>
          <div className="folha__tabela-caixa">
            <table className="folha__tabela" aria-label="Amostra da planilha">
              <thead>
                <tr>
                  <th scope="col">Colaborador</th>
                  <th scope="col" className="folha__valor">
                    {nomeLimpo || "Nome da coluna"}
                  </th>
                </tr>
              </thead>
              <tbody>
                {(folha && folha.pessoas.length > 0
                  ? folha.pessoas.slice(0, 2).map((p) => p.nome)
                  : ["Primeira pessoa", "Segunda pessoa"]
                ).map((p, i) => (
                  <tr key={i}>
                    <th scope="row">{p}</th>
                    <td className="folha__valor">
                      {comValor && folha ? valorNoTexto(centavos) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </figure>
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
            {`Na folha de ${formatarCompetenciaPorExtenso(folha.competencia)}, ${plural(nesta.pessoas, "pessoa tem", "pessoas têm")} valor nela, somando ${coluna.formato === "quantidade" ? formatarQuantidade(nesta.centavos) : formatarCentavos(nesta.centavos)}.`}
          </p>
        ) : !coluna.ativa ? (
          <p>
            Ela está escondida: os valores lançados nela já não contam nos
            totais.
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

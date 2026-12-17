/**
 * T258 (entrega 5, P-39 a P-42) — as peças da tela da pessoa: navegação com
 * busca, blocos por grupo com edição na linha, alertas com ação, cartão do
 * líquido, dados do cadastro, observação para a contabilidade e os últimos
 * meses.
 */
import { useEffect, useId, useRef, useState } from "react";
import type {
  CelulaDaPlanilha,
  GrupoDaColuna,
  ItemDoCalculo,
  LancamentoDaFolha,
  PessoaNaNavegacao,
  PreviaDaPessoa,
  RubricaDaFolha,
} from "../../api/folhaClient";
import { Button } from "../../components";
import {
  diaMesComZero,
  formatarCompetenciaAbreviada,
  formatarCompetenciaPorExtenso,
  formatarDiaCivil,
  formatarInstante,
} from "../../format/data";
import { formatarCentavos } from "../../format/moeda";
import { plural } from "../../format/plural";
import {
  IconeAvancar,
  IconeEditar,
  IconeRemover,
  IconeVoltar,
} from "../../ui/icones";
import { rotuloDoVinculo } from "../portal/textosDoPortal";
import {
  INCLUIR_NO_BLOCO,
  ROTULO_NA_NAVEGACAO,
  TITULO_DO_BLOCO,
  TOTAL_DO_BLOCO,
  colunasDoBloco,
  contaDoBeneficio,
  descricaoDoBloco,
  filtrarNavegacao,
  fraseDoLiquido,
  iniciais,
  origemDaLinha,
  rotuloDaColuna,
  totalDoBloco,
} from "./regrasDaPessoa";
import {
  ehEncargo,
  erroDaCelula,
  formatarQuantidade,
  lerValorDaCelula,
  textoDaQuantidade,
  textoDoCampo,
} from "./regrasDaPlanilha";
import { ORIGEM_DO_LANCAMENTO } from "./textosDaFolha";

// ------------------------------------------------------------ navegação

export function NavegacaoDasPessoas({
  lista,
  atual,
  onAbrir,
}: {
  readonly lista: readonly PessoaNaNavegacao[];
  readonly atual: string;
  readonly onAbrir: (folhaPessoaId: string) => void;
}) {
  const id = useId();
  const [aberta, setAberta] = useState(false);
  const [busca, setBusca] = useState("");
  const [soComAlerta, setSoComAlerta] = useState(false);
  const raiz = useRef<HTMLDivElement | null>(null);
  const campo = useRef<HTMLInputElement | null>(null);
  const pos = lista.findIndex((p) => p.folhaPessoaId === atual);
  const anterior = pos > 0 ? lista[pos - 1] : undefined;
  const proxima = pos >= 0 ? lista[pos + 1] : undefined;
  const visiveis = filtrarNavegacao(lista, busca, soComAlerta);

  useEffect(() => {
    if (!aberta) return undefined;
    campo.current?.focus();
    const fora = (e: Event) => {
      if (e.target instanceof Node && raiz.current?.contains(e.target)) return;
      setAberta(false);
    };
    document.addEventListener("mousedown", fora);
    return () => document.removeEventListener("mousedown", fora);
  }, [aberta]);

  function fechar() {
    setAberta(false);
    document.getElementById(`${id}-botao`)?.focus();
  }

  return (
    <div
      className="folha__navegacao-pessoas"
      ref={raiz}
      onKeyDown={(e) => {
        if (e.key === "Escape" && aberta) {
          e.stopPropagation();
          fechar();
        }
      }}
    >
      <Button
        variant="subtle"
        aria-label="Pessoa anterior"
        disabled={!anterior}
        onClick={() => anterior && onAbrir(anterior.folhaPessoaId)}
      >
        <IconeVoltar tamanho={16} />
      </Button>
      <Button
        variant="subtle"
        id={`${id}-botao`}
        aria-haspopup="dialog"
        aria-expanded={aberta}
        aria-controls={aberta ? `${id}-lista` : undefined}
        onClick={() => setAberta((a) => !a)}
      >
        {`${pos + 1} de ${lista.length}`}
      </Button>
      <Button
        variant="subtle"
        aria-label="Próxima pessoa"
        disabled={!proxima}
        onClick={() => proxima && onAbrir(proxima.folhaPessoaId)}
      >
        <IconeAvancar tamanho={16} />
      </Button>
      {aberta ? (
        <div
          id={`${id}-lista`}
          className="folha__popover"
          role="dialog"
          aria-label="Pessoas desta folha"
        >
          <input
            ref={campo}
            type="search"
            className="folha__busca"
            aria-label="Buscar pessoa nesta folha"
            placeholder="Buscar pessoa nesta folha"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
          {visiveis.length === 0 ? (
            <p className="folha__suave">Ninguém encontrado</p>
          ) : (
            <ul className="folha__popover-lista">
              {visiveis.map((p) => {
                const n = lista.indexOf(p) + 1;
                const aqui = p.folhaPessoaId === atual;
                const rotulo = aqui
                  ? "Você está aqui"
                  : p.alerta
                    ? ROTULO_NA_NAVEGACAO[p.alerta]
                    : null;
                return (
                  <li key={p.folhaPessoaId}>
                    <button
                      type="button"
                      className="folha__popover-item"
                      aria-current={aqui ? "true" : undefined}
                      onClick={() => {
                        setAberta(false);
                        if (!aqui) onAbrir(p.folhaPessoaId);
                      }}
                    >
                      <span className="folha__suave">{n}</span>
                      <span
                        className="folha__avatar folha__avatar--p"
                        aria-hidden="true"
                      >
                        {iniciais(p.nome)}
                      </span>
                      <span className="folha__popover-nome">
                        <strong>{p.nome}</strong>
                        {rotulo ? (
                          <span
                            className={
                              !aqui &&
                              (p.alerta === "negativo" ||
                                p.alerta === "divergente")
                                ? "folha__atencao"
                                : "folha__suave"
                            }
                          >
                            {rotulo}
                          </span>
                        ) : null}
                      </span>
                      <span className={p.liquido < 0 ? "folha__negativo" : ""}>
                        {formatarCentavos(p.liquido)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="folha__popover-rodape">
            <Button
              variant="subtle"
              aria-pressed={soComAlerta}
              onClick={() => setSoComAlerta((s) => !s)}
            >
              {soComAlerta ? "Mostrar todas" : "Só com alerta"}
            </Button>
            <span className="folha__suave">
              {plural(visiveis.length, "pessoa", "pessoas")}
            </span>
          </div>
        </div>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------- blocos

export interface AcoesDaLinha {
  readonly onDigitar: (rubricaId: string, centavos: number | null) => void;
  readonly onGravar: (c: RubricaDaFolha, para: number) => void;
  readonly onAjustar: (l: LancamentoDaFolha) => void;
  readonly onRemover: (l: LancamentoDaFolha) => void;
  readonly onUsarCalculo: (rubricaId: string) => void;
  readonly onIncluir: (g: GrupoDaColuna) => void;
}

export function BlocoDoGrupo({
  grupo,
  previa,
  editar,
  ocupado,
  salvando,
  digitando,
  maiorDesconto,
  acoes,
}: {
  readonly grupo: GrupoDaColuna;
  readonly previa: PreviaDaPessoa;
  readonly editar: boolean;
  readonly ocupado: boolean;
  /** As colunas sendo gravadas: só elas esperam, o resto segue livre. */
  readonly salvando: ReadonlySet<string>;
  readonly digitando: { rubricaId: string; centavos: number } | null;
  readonly maiorDesconto: string | null;
  readonly acoes: AcoesDaLinha;
}) {
  const id = useId();
  const p = previa.pessoa;
  const colunas = colunasDoBloco(previa.colunas, grupo);
  if (colunas.length === 0 && (grupo === "ganhos" || grupo === "empresa"))
    return null;
  const total = totalDoBloco(previa.colunas, previa.celulas, grupo, digitando);
  const mesAntes = previa.comparacao
    ? formatarCompetenciaAbreviada(previa.comparacao.competencia)
    : "Mês anterior";
  const incluir = INCLUIR_NO_BLOCO[grupo];
  return (
    <section
      className={`folha__secao folha__bloco folha__bloco--${grupo}`}
      aria-labelledby={`${id}-titulo`}
    >
      <div className="folha__bloco-topo">
        <span className="folha__bloco-marca" aria-hidden="true" />
        <span className="folha__item">
          <h2 id={`${id}-titulo`}>{TITULO_DO_BLOCO[grupo]}</h2>
          <span className="folha__suave">
            {descricaoDoBloco(
              grupo,
              p.tipoVinculo,
              previa.situacao === "fechada",
            )}
          </span>
        </span>
        <span className="folha__bloco-total">
          <span className="folha__suave">{TOTAL_DO_BLOCO[grupo]}</span>
          <strong>{formatarCentavos(total)}</strong>
        </span>
      </div>
      {colunas.length === 0 ? (
        <p className="folha__suave">Nenhum extra neste mês.</p>
      ) : (
        <div className="folha__tabela-caixa">
          <table
            className="folha__tabela folha__tabela-pessoa"
            aria-label={TITULO_DO_BLOCO[grupo]}
          >
            <thead>
              <tr>
                <th scope="col">Coluna</th>
                <th scope="col" className="folha__valor folha__so-tela-larga">
                  {mesAntes}
                </th>
                <th scope="col" className="folha__valor">
                  {formatarCompetenciaAbreviada(previa.competencia)}
                </th>
                <th scope="col" className="folha__valor folha__so-tela-larga">
                  Diferença
                </th>
              </tr>
            </thead>
            <tbody>
              {colunas.map((c) => (
                <LinhaDaColuna
                  key={c.id}
                  coluna={c}
                  grupo={grupo}
                  previa={previa}
                  editar={editar && grupo !== "empresa"}
                  ocupado={ocupado}
                  salvando={salvando.has(c.id)}
                  maiorDesconto={maiorDesconto === c.id}
                  acoes={acoes}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editar && incluir ? (
        <div className="folha__bloco-rodape">
          <Button variant="subtle" onClick={() => acoes.onIncluir(grupo)}>
            {`+ ${incluir}`}
          </Button>
        </div>
      ) : null}
    </section>
  );
}

function LinhaDaColuna({
  coluna: c,
  grupo,
  previa,
  editar,
  ocupado,
  salvando,
  maiorDesconto,
  acoes,
}: {
  readonly coluna: RubricaDaFolha;
  readonly grupo: GrupoDaColuna;
  readonly previa: PreviaDaPessoa;
  readonly editar: boolean;
  readonly ocupado: boolean;
  readonly salvando: boolean;
  readonly maiorDesconto: boolean;
  readonly acoes: AcoesDaLinha;
}) {
  const p = previa.pessoa;
  const celula: CelulaDaPlanilha | undefined = previa.celulas[c.id];
  const atual = celula?.centavos ?? 0;
  const item: ItemDoCalculo | null | undefined =
    c.codigo === "INSS"
      ? p.calculo?.inss
      : c.codigo === "IRRF"
        ? p.calculo?.irrf
        : undefined;
  const lancamentos = previa.lancamentos.filter((l) => l.rubricaId === c.id);
  const quantidade = c.formato === "quantidade";
  const fmt = (v: number) =>
    quantidade ? formatarQuantidade(v) : formatarCentavos(v);
  const anterior = previa.comparacao?.valores[c.id];
  const dif = previa.comparacao ? atual - (anterior ?? 0) : null;
  const naoSeAplica =
    c.codigo === "INSS" && p.tipoVinculo === "estagio" && atual === 0;
  const podeDigitar = editar && celula?.editavel === true && !naoSeAplica;
  const automatico =
    editar && celula?.bloqueio === "automatica" && lancamentos.length === 1;
  const negativo = p.totais.liquido < 0;
  const salario = p.salarioBase ?? 0;
  const nome = rotuloDaColuna(c, p.tipoVinculo);

  return (
    <tr className={celula?.divergente ? "folha__linha--divergente" : undefined}>
      <th scope="row">
        <span className="folha__pessoa">
          <strong>{nome}</strong>
          <span className="folha__suave">
            {origemDaLinha(c, celula, item, p.tipoVinculo)}
          </span>
          {lancamentos
            .filter((l) => l.origem === "beneficio")
            .map((l) => ({ l, conta: contaDoBeneficio(l.memoria) }))
            .filter(({ conta }) => conta !== null)
            .map(({ l, conta }) => (
              <span key={l.id} className="folha__suave">
                {`${l.descricao ? `${l.descricao}: ` : ""}${conta}`}
              </span>
            ))}
          {editar && item ? (
            <DicaDoCalculo item={item} acoes={acoes} ocupado={ocupado} />
          ) : null}
          {grupo === "descontos" &&
          maiorDesconto &&
          negativo &&
          atual > salario ? (
            <span className="folha__negativo">
              Maior que o salário inteiro · confira o valor
            </span>
          ) : null}
          {lancamentos.length > 0 ? (
            <details className="folha__detalhes">
              <summary>Memória e histórico</summary>
              {lancamentos.map((l) => (
                <div key={l.id} className="folha__lancamento">
                  <p className="folha__suave">
                    {`${ORIGEM_DO_LANCAMENTO[l.origem]}${l.descricao ? ` · ${l.descricao}` : ""}${l.editadoManualmente ? " · ajustado" : ""} · ${formatarCentavos(l.centavos)}`}
                  </p>
                  <p className="folha__suave">{l.memoria}</p>
                  <ul className="folha__historico-do-lancamento">
                    {l.historico.map((h, i) => (
                      <li key={`${h.em}-${i}`}>
                        {`${formatarInstante(h.em)} · ${h.acao === "criado" ? "Lançado" : h.acao === "alterado" ? "Ajustado" : "Removido"}${h.valorAnterior !== null && h.acao === "alterado" ? ` de ${formatarCentavos(h.valorAnterior)}` : ""}${h.valorNovo !== null ? ` para ${formatarCentavos(h.valorNovo)}` : ""}${h.por ? ` · ${h.por}` : ""}${h.justificativa ? ` · “${h.justificativa}”` : ""}`}
                      </li>
                    ))}
                  </ul>
                  {editar && (lancamentos.length > 1 || !podeDigitar) ? (
                    <span className="folha__selos">
                      {automatico ? null : (
                        <Button
                          variant="subtle"
                          aria-label={`Ajustar ${l.rubrica}`}
                          onClick={() => acoes.onAjustar(l)}
                        >
                          <IconeEditar tamanho={16} />
                        </Button>
                      )}
                      <Button
                        variant="subtle"
                        aria-label={`Remover ${l.rubrica}`}
                        onClick={() => acoes.onRemover(l)}
                      >
                        <IconeRemover tamanho={16} />
                      </Button>
                    </span>
                  ) : null}
                </div>
              ))}
            </details>
          ) : null}
        </span>
      </th>
      <td
        className={`folha__valor folha__so-tela-larga${anterior !== undefined && anterior !== atual ? " folha__atencao" : ""}`}
      >
        {previa.comparacao ? fmt(anterior ?? 0) : "—"}
      </td>
      <td className="folha__valor">
        {naoSeAplica ? (
          <span className="folha__suave">Não se aplica</span>
        ) : podeDigitar ? (
          <CampoDaLinha
            coluna={c}
            nome={nome}
            atual={atual}
            divergente={celula?.divergente === true}
            maiorDesconto={maiorDesconto}
            preenchido={ehEncargo(c) && (celula?.quantos ?? 0) > 0}
            zeroVale={ehEncargo(c)}
            salvando={salvando}
            acoes={acoes}
          />
        ) : (
          <span className="folha__valor-texto">
            {`${grupo === "descontos" && atual > 0 ? "− " : ""}${fmt(atual)}`}
            {automatico ? (
              <Button
                variant="subtle"
                aria-label={`Ajustar ${nome}`}
                onClick={() => acoes.onAjustar(lancamentos[0]!)}
              >
                <IconeEditar tamanho={16} />
              </Button>
            ) : null}
          </span>
        )}
      </td>
      <td className="folha__valor folha__so-tela-larga">
        {dif === null || dif === 0 || quantidade ? (
          <span className="folha__suave">—</span>
        ) : (
          <span
            className={`folha__diferenca ${dif > 0 ? "folha__diferenca--mais" : "folha__diferenca--menos"}`}
          >
            {`${dif > 0 ? "+" : "−"} ${formatarCentavos(Math.abs(dif))}`}
          </span>
        )}
      </td>
    </tr>
  );
}

function DicaDoCalculo({
  item,
  acoes,
  ocupado,
}: {
  readonly item: ItemDoCalculo;
  readonly acoes: AcoesDaLinha;
  readonly ocupado: boolean;
}) {
  const usar = (texto: string) => (
    <span className="folha__dica">
      {texto}
      <Button
        variant="subtle"
        disabled={ocupado}
        onClick={() => acoes.onUsarCalculo(item.rubricaId)}
      >
        Usar o cálculo
      </Button>
    </span>
  );
  if (item.estado === "divergente")
    return usar(`Cálculo do Evolli: ${formatarCentavos(item.calculado)} ·`);
  if (item.estado === "desatualizado")
    return usar(`Cálculo novo: ${formatarCentavos(item.calculado)} ·`);
  if (item.estado === "vazio" && item.calculado > 0)
    return usar(`O Evolli calcula ${formatarCentavos(item.calculado)} ·`);
  if (item.estado === "calculado")
    return (
      <span className="folha__dica folha__suave">
        Digite outro valor se a contabilidade informar.
      </span>
    );
  return null;
}

function CampoDaLinha({
  coluna,
  nome,
  atual,
  divergente,
  maiorDesconto,
  preenchido,
  zeroVale,
  salvando,
  acoes,
}: {
  readonly coluna: RubricaDaFolha;
  readonly nome: string;
  readonly atual: number;
  readonly divergente: boolean;
  readonly maiorDesconto: boolean;
  /** INSS/IRRF com valor: o zero aparece como 0,00, não como vazio. */
  readonly preenchido: boolean;
  /** Digitar 0 num INSS/IRRF vazio também é valor. */
  readonly zeroVale: boolean;
  readonly salvando: boolean;
  readonly acoes: AcoesDaLinha;
}) {
  const moeda = coluna.formato === "moeda";
  const original = !moeda
    ? textoDaQuantidade(atual)
    : preenchido && atual === 0
      ? "0,00"
      : textoDoCampo(atual);
  const [texto, setTexto] = useState(original);
  const [focado, setFocado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  // O texto do momento: sair do campo lê daqui (o Esc devolve o original).
  const digitado = useRef(original);
  const mudar = (t: string) => {
    digitado.current = t;
    setTexto(t);
  };
  useEffect(() => {
    if (focado) return;
    digitado.current = original;
    setTexto(original);
  }, [original, focado]);
  return (
    <span
      className={`folha__campo-linha${divergente ? " folha__campo-linha--divergente" : ""}`}
    >
      {moeda ? (
        <span className="folha__suave" aria-hidden="true">
          R$
        </span>
      ) : null}
      <input
        aria-label={`Valor de ${nome}`}
        inputMode="decimal"
        autoComplete="off"
        disabled={salvando}
        aria-invalid={erro ? true : undefined}
        data-maior-desconto={maiorDesconto ? "true" : undefined}
        value={texto}
        onFocus={(e) => {
          setFocado(true);
          e.currentTarget.select();
        }}
        onChange={(e) => {
          mudar(e.target.value);
          setErro(null);
          acoes.onDigitar(coluna.id, lerValorDaCelula(e.target.value));
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            const m = erroDaCelula(digitado.current);
            setErro(m);
            if (m === null) e.currentTarget.blur();
          }
          if (e.key === "Escape") {
            setErro(null);
            mudar(original);
            acoes.onDigitar(coluna.id, null);
            e.currentTarget.blur();
          }
        }}
        onBlur={() => {
          setFocado(false);
          acoes.onDigitar(coluna.id, null);
          const t = digitado.current.trim();
          const m = erroDaCelula(t);
          setErro(m === null ? null : `${m} Nada mudou.`);
          const novo = m === null ? lerValorDaCelula(t) : null;
          const igual =
            t === original ||
            (novo === atual && !(zeroVale && !preenchido && t !== ""));
          if (novo === null || igual) {
            mudar(original);
            return;
          }
          acoes.onGravar(coluna, novo);
        }}
      />
      {erro ? (
        <span className="folha__erro-curto" role="alert">
          {erro}
        </span>
      ) : focado ? (
        <span className="folha__dica folha__suave">
          {`Enter salva · Esc volta para ${moeda ? formatarCentavos(atual) : formatarQuantidade(atual)}`}
        </span>
      ) : null}
    </span>
  );
}

// ---------------------------------------------------------------- alertas

export interface AcoesDosAlertas {
  readonly onCorrigirDesconto: () => void;
  readonly onUsarCalculo: (rubricaId: string) => void;
  readonly onPagarMesCheio: () => void;
  readonly onUsarSugerido: () => void;
  readonly onTirar: () => void;
  readonly onAbrirFolha: () => void;
  readonly onLancarSalario: (() => void) | null;
  readonly onIncluirVerba: () => void;
}

/** "Manter": o cartão some até o valor ou o cálculo mudar. */
const chaveDeManter = (folhaPessoaId: string, rubricaId: string) =>
  `evolli.folha.manter.${folhaPessoaId}.${rubricaId}`;
const assinaturaDoItem = (i: ItemDoCalculo) => `${i.lancado}:${i.calculado}`;
function foiMantido(folhaPessoaId: string, i: ItemDoCalculo): boolean {
  try {
    return (
      localStorage.getItem(chaveDeManter(folhaPessoaId, i.rubricaId)) ===
      assinaturaDoItem(i)
    );
  } catch {
    return false;
  }
}

/** O salário proporcional ainda como a folha o trouxe (sem ajuste à mão). */
export function salarioProporcional(
  previa: PreviaDaPessoa,
): "sugerido" | "cheio" | null {
  const prop = previa.proporcional;
  const doSalario = previa.lancamentos.filter(
    (l) => l.codigo === "SALARIO_BASE",
  );
  const l = doSalario[0];
  if (!prop || !l || doSalario.length > 1 || l.editadoManualmente) return null;
  if (l.centavos === prop.sugerido) return "sugerido";
  return l.centavos === prop.cheio ? "cheio" : null;
}

export function AlertasDaPessoa({
  previa,
  editar,
  ocupado,
  acoes,
}: {
  readonly previa: PreviaDaPessoa;
  readonly editar: boolean;
  readonly ocupado: boolean;
  readonly acoes: AcoesDosAlertas;
}) {
  const p = previa.pessoa;
  const [, setMantidos] = useState(0);
  const travada = previa.situacao === "fechada";
  const mes = formatarCompetenciaPorExtenso(previa.competencia);
  const lista: React.ReactNode[] = [];
  if (previa.situacao === "fechada")
    lista.push(
      <Alerta
        key="fechada"
        tom="sucesso"
        titulo={`Folha fechada${previa.fechadaEm ? ` em ${formatarInstante(previa.fechadaEm)}` : ""} · valores travados`}
      >
        <p>Para corrigir algo, reabra a folha na tela da competência.</p>
        <Button variant="secondary" onClick={acoes.onAbrirFolha}>
          Abrir a folha
        </Button>
      </Alerta>,
    );
  else if (previa.situacao === "em_conferencia")
    lista.push(
      <Alerta key="conferencia" tom="info" titulo="Em conferência · só leitura">
        <p>Para mudar valores, devolva a folha para ajustes.</p>
      </Alerta>,
    );
  if (
    editar &&
    acoes.onLancarSalario &&
    !previa.lancamentos.some((l) => l.codigo === "SALARIO_BASE")
  )
    lista.push(
      <Alerta key="sem-salario" tom="atencao" titulo="Sem salário nesta folha">
        <p>
          O cadastro não trouxe salário para este mês. Corrija a ficha e
          atualize a folha, ou lance o valor só nesta competência.
        </p>
        <Button variant="secondary" onClick={acoes.onLancarSalario}>
          Lançar o salário
        </Button>
      </Alerta>,
    );
  if (!travada && p.totais.liquido < 0) {
    const maior = maiorDesconto(previa);
    lista.push(
      <Alerta key="negativo" tom="erro" titulo="O líquido ficou negativo">
        <p>
          {`Os descontos passaram dos ganhos em ${formatarCentavos(-p.totais.liquido)}. A folha não fecha assim.`}
        </p>
        {editar && maior && previa.celulas[maior.id]?.editavel ? (
          <Button variant="secondary" onClick={acoes.onCorrigirDesconto}>
            {`Corrigir ${maior.nome === maior.nome.toUpperCase() ? maior.nome : maior.nome.toLowerCase()}`}
          </Button>
        ) : null}
      </Alerta>,
    );
  }
  if (!travada && p.calculo)
    for (const [nome, item] of [
      ["INSS", p.calculo.inss],
      ["IRRF", p.calculo.irrf],
    ] as const) {
      if (item?.estado !== "divergente") continue;
      if (foiMantido(p.folhaPessoaId, item)) continue;
      lista.push(
        <Alerta
          key={`div-${nome}`}
          tom="atencao"
          titulo={`O ${nome} lançado ficou diferente do cálculo`}
        >
          <p>
            {`O Evolli calculou ${formatarCentavos(item.calculado)} e está ${formatarCentavos(item.lancado ?? 0)}. O cálculo nunca troca o valor lançado: você decide. O oficial é o da contabilidade.`}
          </p>
          {editar ? (
            <>
              <Button
                variant="secondary"
                disabled={ocupado}
                onClick={() => acoes.onUsarCalculo(item.rubricaId)}
              >
                {`Usar ${formatarCentavos(item.calculado)}`}
              </Button>
              <Button
                variant="subtle"
                onClick={() => {
                  try {
                    localStorage.setItem(
                      chaveDeManter(p.folhaPessoaId, item.rubricaId),
                      assinaturaDoItem(item),
                    );
                  } catch {
                    // Sem armazenamento: o cartão continua à vista.
                  }
                  setMantidos((n) => n + 1);
                }}
              >
                {`Manter ${formatarCentavos(item.lancado ?? 0)}`}
              </Button>
            </>
          ) : null}
        </Alerta>,
      );
    }
  if (p.tipoVinculo === "pj")
    lista.push(
      <Alerta
        key="pj"
        tom="neutro"
        titulo="PJ: o Evolli não calcula INSS nem IRRF"
      >
        <p>
          Normalmente vale o valor da nota. Se a contabilidade pedir retenção,
          lance em Descontos.
        </p>
        <details className="folha__detalhes">
          <summary>Como funciona para PJ</summary>
          <ul className="folha__lista-simples">
            <li>O valor do contrato é o da nota fiscal do mês.</li>
            <li>IRRF, INSS ou ISS retidos na nota entram em Descontos.</li>
            <li>Não há férias, 13º nem FGTS pela folha.</li>
          </ul>
        </details>
      </Alerta>,
    );
  if (p.tipoVinculo === "estagio")
    lista.push(
      <Alerta key="estagio" tom="info" titulo="Estágio não tem INSS">
        <p>
          A bolsa só tem IRRF acima do limite de isenção. O Evolli calcula para
          conferência; confira com a contabilidade.
        </p>
      </Alerta>,
    );
  const prop = previa.proporcional;
  const entrada = salarioProporcional(previa);
  if (prop && entrada) {
    const conta = `${formatarCentavos(prop.cheio)} ÷ 30 × ${prop.dias} = ${formatarCentavos(prop.sugerido)}`;
    if (entrada === "sugerido")
      lista.push(
        <Alerta
          key="prop"
          tom="info"
          titulo={`Entrou em ${diaMesComZero(`${previa.competencia.slice(0, 7)}-${String(prop.dia).padStart(2, "0")}`)}: salário de ${plural(prop.dias, "dia", "dias")}`}
        >
          <p>{`Proporcional no mês comercial de 30 dias: ${conta}.`}</p>
          {editar ? (
            <Button variant="secondary" onClick={acoes.onPagarMesCheio}>
              Pagar o mês cheio
            </Button>
          ) : null}
        </Alerta>,
      );
    else
      lista.push(
        <Alerta
          key="prop"
          tom="atencao"
          titulo={`Entrou em ${diaMesComZero(`${previa.competencia.slice(0, 7)}-${String(prop.dia).padStart(2, "0")}`)}: confira o salário do mês`}
        >
          <p>{`Trabalhou ${plural(prop.dias, "dia", "dias")} em ${mes}. O proporcional sugerido é ${conta}.`}</p>
          {editar ? (
            <Button variant="secondary" onClick={acoes.onUsarSugerido}>
              {`Usar ${formatarCentavos(prop.sugerido)}`}
            </Button>
          ) : null}
        </Alerta>,
      );
  }
  if (p.dataDesligamento?.startsWith(previa.competencia))
    lista.push(
      <Alerta
        key="desligado"
        tom="atencao"
        titulo={`Saiu da empresa em ${diaMesComZero(p.dataDesligamento)}`}
      >
        <p>
          A rescisão (saldo de salário, férias, 13º proporcional, multa do FGTS)
          não é calculada pelo Evolli. Lance os valores que a contabilidade
          enviar.
        </p>
        <details className="folha__detalhes">
          <summary>Ver o que lançar</summary>
          <ul className="folha__lista-simples">
            <li>{`Saldo de salário (${plural(Math.min(30, Number(p.dataDesligamento.slice(8, 10))), "dia", "dias")})`}</li>
            <li>Férias vencidas e proporcionais + 1/3</li>
            <li>13º proporcional</li>
            <li>Aviso prévio, se houver</li>
            <li>Multa do FGTS (guia própria)</li>
          </ul>
          <p className="folha__suave">
            Use os valores que a contabilidade enviar.
          </p>
        </details>
        {editar ? (
          <>
            <Button variant="secondary" onClick={acoes.onIncluirVerba}>
              + Incluir verba da rescisão
            </Button>
            <Button variant="subtle" onClick={acoes.onTirar}>
              Tirar desta competência
            </Button>
          </>
        ) : null}
      </Alerta>,
    );
  if (lista.length === 0) return null;
  return <div className="folha__alertas">{lista}</div>;
}

function Alerta({
  tom,
  titulo,
  children,
}: {
  readonly tom: "erro" | "atencao" | "info" | "sucesso" | "neutro";
  readonly titulo: string;
  readonly children: React.ReactNode;
}) {
  return (
    <div
      className={`folha__alerta folha__alerta--${tom}`}
      role={tom === "erro" ? "alert" : undefined}
    >
      <strong>{titulo}</strong>
      <div className="folha__alerta-corpo">{children}</div>
    </div>
  );
}

/** O maior desconto em dinheiro (a correção do líquido negativo). */
export function maiorDesconto(previa: PreviaDaPessoa): RubricaDaFolha | null {
  let maior: RubricaDaFolha | null = null;
  let valor = 0;
  for (const c of previa.colunas) {
    if (c.grupo !== "descontos" || c.formato !== "moeda") continue;
    const v = previa.celulas[c.id]?.centavos ?? 0;
    if (v > valor) {
      valor = v;
      maior = c;
    }
  }
  return maior;
}

// ----------------------------------------------------------- lateral

export function CartaoDoLiquido({
  previa,
  efeito,
  digitando,
}: {
  readonly previa: PreviaDaPessoa;
  readonly efeito: number;
  readonly digitando: { rubricaId: string; centavos: number } | null;
}) {
  const p = previa.pessoa;
  const liquido = p.totais.liquido + efeito;
  const frase = fraseDoLiquido(liquido, efeito, previa.comparacao);
  const rotulo =
    previa.situacao === "fechada"
      ? "Líquido da folha fechada"
      : p.tipoVinculo === "pj"
        ? "Valor a pagar"
        : "Líquido a receber";
  const soma = (g: GrupoDaColuna) =>
    totalDoBloco(previa.colunas, previa.celulas, g, digitando);
  return (
    <section
      className={`folha__cartao-liquido${liquido < 0 ? " folha__cartao-liquido--negativo" : ""}`}
      aria-label={rotulo}
    >
      <span>{rotulo}</span>
      <strong className="folha__cartao-liquido-valor" aria-live="polite">
        {formatarCentavos(liquido)}
      </strong>
      {previa.dataPagamento ? (
        <span className="folha__suave">
          {`Pagamento em ${formatarDiaCivil(previa.dataPagamento)}`}
        </span>
      ) : null}
      <dl className="folha__cartao-liquido-conta">
        <div>
          <dt>Ganhos</dt>
          <dd>{formatarCentavos(soma("ganhos"))}</dd>
        </div>
        <div>
          <dt>+ Adicionais</dt>
          <dd>{formatarCentavos(soma("adicionais"))}</dd>
        </div>
        <div>
          <dt>− Descontos</dt>
          <dd>{formatarCentavos(soma("descontos"))}</dd>
        </div>
      </dl>
      <p className={`folha__frase folha__frase--${frase.tom}`}>{frase.texto}</p>
    </section>
  );
}

export function DadosDoCadastro({
  previa,
  editar,
  onAbrirFicha,
}: {
  readonly previa: PreviaDaPessoa;
  readonly editar: boolean;
  readonly onAbrirFicha: () => void;
}) {
  const p = previa.pessoa;
  const inicio =
    p.tipoVinculo === "pj"
      ? "Início do contrato"
      : p.tipoVinculo === "estagio"
        ? "Início"
        : "Admissão";
  return (
    <section
      className="folha__lateral-cartao"
      aria-labelledby="pessoa-cadastro"
    >
      <div className="folha__secao-titulo">
        <h2 id="pessoa-cadastro">Dados do cadastro</h2>
        {editar ? (
          <Button variant="subtle" onClick={onAbrirFicha}>
            Editar →
          </Button>
        ) : null}
      </div>
      <dl className="folha__dados">
        <div>
          <dt>Contrato</dt>
          <dd>{rotuloDoVinculo(p.tipoVinculo)}</dd>
        </div>
        <div>
          <dt>{inicio}</dt>
          <dd>{formatarDiaCivil(p.dataAdmissao)}</dd>
        </div>
        {p.dataDesligamento ? (
          <div>
            <dt>Desligamento</dt>
            <dd className="folha__negativo">
              {formatarDiaCivil(p.dataDesligamento)}
            </dd>
          </div>
        ) : null}
        <div>
          <dt>Departamento</dt>
          <dd>{p.departamento ?? "—"}</dd>
        </div>
        <div>
          <dt>Cargo</dt>
          <dd>{p.cargo ?? "—"}</dd>
        </div>
        {p.tipoVinculo !== "pj" && previa.salarioCadastro !== null ? (
          <div>
            <dt>Salário no cadastro</dt>
            <dd>{formatarCentavos(previa.salarioCadastro)}</dd>
          </div>
        ) : null}
        {p.calculo?.inss || p.calculo?.irrf ? (
          <div>
            <dt>Dependentes no IR</dt>
            <dd>Não marcado no cadastro</dd>
          </div>
        ) : null}
      </dl>
    </section>
  );
}

export function ObservacaoDaPessoa({
  valor,
  editar,
  onSalvar,
}: {
  readonly valor: string | null;
  readonly editar: boolean;
  readonly onSalvar: (texto: string) => Promise<boolean>;
}) {
  const id = useId();
  const [texto, setTexto] = useState(valor ?? "");
  const [estado, setEstado] = useState<"" | "salvando" | "salvo" | "erro">("");
  if (!editar && !valor) return null;
  return (
    <section className="folha__lateral-cartao" aria-labelledby={`${id}-titulo`}>
      <h2 id={`${id}-titulo`}>Observação para a contabilidade</h2>
      {editar ? (
        <>
          <textarea
            id={`${id}-texto`}
            aria-labelledby={`${id}-titulo`}
            aria-describedby={`${id}-nota`}
            rows={3}
            maxLength={1000}
            placeholder="Ex.: desligamento em 20/06; aguardar os valores da rescisão."
            value={texto}
            onChange={(e) => {
              setTexto(e.target.value);
              setEstado("");
            }}
            onBlur={() => {
              if (texto.trim() === (valor ?? "").trim()) return;
              setEstado("salvando");
              void onSalvar(texto).then((ok) =>
                setEstado(ok ? "salvo" : "erro"),
              );
            }}
          />
          <p id={`${id}-nota`} className="folha__suave">
            {estado === "salvando"
              ? "Salvando…"
              : estado === "salvo"
                ? "Observação salva."
                : estado === "erro"
                  ? "Não foi possível salvar a observação."
                  : "Vai junto no PDF da prévia. Quem consulta a folha também vê."}
          </p>
        </>
      ) : (
        <p className="folha__observacao">{valor}</p>
      )}
    </section>
  );
}

export function UltimosMeses({
  previa,
  onAbrirFolha,
}: {
  readonly previa: PreviaDaPessoa;
  readonly onAbrirFolha: (folhaId: string) => void;
}) {
  return (
    <section className="folha__secao" aria-labelledby="pessoa-ultimos">
      <div className="folha__secao-titulo">
        <h2 id="pessoa-ultimos">Últimos meses</h2>
        <span className="folha__suave">Líquido de cada folha</span>
      </div>
      <ul className="folha__lista">
        {previa.ultimosMeses.map((m) => {
          const esta = m.folhaId === previa.folhaId;
          return (
            <li key={m.folhaId}>
              {esta ? (
                <span className="folha__item">
                  <strong>
                    {formatarCompetenciaPorExtenso(m.competencia)}
                  </strong>
                  <span className="folha__suave">(esta folha)</span>
                </span>
              ) : (
                <Button
                  variant="subtle"
                  onClick={() => onAbrirFolha(m.folhaId)}
                >
                  {formatarCompetenciaPorExtenso(m.competencia)}
                </Button>
              )}
              <span
                className={
                  m.liquido < 0
                    ? "folha__negativo"
                    : esta
                      ? "folha__destaque"
                      : undefined
                }
              >
                {formatarCentavos(m.liquido)}
              </span>
            </li>
          );
        })}
      </ul>
      {previa.ultimosMeses.length === 1 ? (
        <p className="folha__suave">Sem outras folhas da pessoa no Evolli.</p>
      ) : null}
    </section>
  );
}

export function Avatar({ nome }: { readonly nome: string }) {
  return (
    <span className="folha__avatar" aria-hidden="true">
      {iniciais(nome)}
    </span>
  );
}

export const TOM_DO_VINCULO: Readonly<
  Record<string, "neutral" | "info" | "warning">
> = { pj: "warning", estagio: "info", aprendiz: "info" };

/**
 * T247 (AJ-22) — o resumo de cada aba e os blocos que completam as abas na
 * mesma ordem e grade da referência: gerações, escolaridade, turnover por
 * departamento, quando as pessoas saem, funil de recrutamento, tempo até
 * contratar, salário por nível, clima por tema, eNPS por departamento e os
 * blocos que esperam a primeira folha fechada.
 *
 * As mesmas regras de leitura de `IndicadoresDoAno`: sem dado é "—" ou um
 * estado em texto; grupos com menos de 3 já chegam escondidos do servidor.
 */
import { Fragment, useId } from "react";
import type {
  ComplementosDoDashboardApi,
  IndicadoresDoAnoApi,
  ResumoDaPesquisaApi,
} from "../../api/indicadoresDoDashboardClient";
import { plural } from "./dashboardDados";
import {
  ABRIR_VAGA,
  Barras,
  Bloco,
  Colunas,
  COLABORADORES,
  FOLHA,
  CRIAR_PESQUISA,
  LinhaDeKpis,
  Mosaico,
  Numeros,
  Vazio,
  parteDe,
  decimal,
  emReais,
  linhasDaDistribuicao,
  pessoas,
  porcento,
  porcentoInteiro,
  valorOuNulo,
  type Kpi,
  type LinhaDeBarra,
} from "./IndicadoresDoAno";
import { VerQuemFalta } from "./QuemFalta";

// ---------------------------------------------------------------------------
// Resumo de cada aba

export interface TrechoDaFrase {
  readonly texto: string;
  readonly destaque?: boolean;
}

/** O card de topo da aba: selo, frase e os quatro indicadores. */
export function ResumoDaAba({
  titulo,
  ano,
  frase,
  kpis,
}: {
  readonly titulo: string;
  readonly ano: number;
  readonly frase: readonly TrechoDaFrase[];
  readonly kpis: readonly Kpi[];
}) {
  const id = useId();
  return (
    <section className="dashboard__resumo" aria-labelledby={id}>
      <div className="dashboard__resumo-topo">
        <div className="dashboard__chip">
          <span className="dashboard__chip-marca" aria-hidden="true">
            ✦
          </span>
          <h2 id={id} className="dashboard__chip-titulo">
            {titulo}
          </h2>
          <span className="dashboard__chip-ano">· {String(ano)}</span>
        </div>
      </div>
      {frase.length > 0 ? (
        <p className="dashboard__frase">
          {frase.map((t, n) =>
            t.destaque ? (
              <strong key={n} className="dashboard__frase-destaque">
                {t.texto}
              </strong>
            ) : (
              <Fragment key={n}>{t.texto}</Fragment>
            ),
          )}
        </p>
      ) : null}
      <LinhaDeKpis itens={kpis} rotulo={`Indicadores: ${titulo}`} />
    </section>
  );
}

const mulheresDoTime = (i: IndicadoresDoAnoApi) =>
  i.retrato.sexo.itens.find((x) => /^mulher/i.test(x.rotulo)) ?? null;

export function fraseDePessoas(i: IndicadoresDoAnoApi): TrechoDaFrase[] {
  const t: TrechoDaFrase[] = [];
  const idade = i.retrato.idadeMedia.valor;
  const mulheres = mulheresDoTime(i);
  if (idade !== null || mulheres) {
    t.push({ texto: "Seu time tem " });
    if (idade !== null) {
      t.push({ texto: "idade média de " });
      t.push({
        texto: plural(Math.round(idade), "ano", "anos"),
        destaque: true,
      });
    }
    if (mulheres) {
      t.push({ texto: idade !== null ? " e " : "" });
      t.push({ texto: `${String(mulheres.percentual)}%`, destaque: true });
      t.push({ texto: " são mulheres" });
    }
    t.push({ texto: ". " });
  }
  const cadastro = i.cadastro.percentual.valor;
  if (cadastro !== null) {
    t.push({ texto: `${String(Math.round(cadastro))}%`, destaque: true });
    t.push({ texto: " dos cadastros estão completos." });
  }
  return t;
}

export function fraseDeMovimentacao(
  i: IndicadoresDoAnoApi,
  ano: number,
): TrechoDaFrase[] {
  const q = i.quadro;
  const t: TrechoDaFrase[] = [
    { texto: `Em ${String(ano)} entraram ` },
    { texto: pessoas(q.entradas), destaque: true },
    { texto: " e saíram " },
    { texto: String(q.saidas), destaque: true },
    { texto: "." },
  ];
  const turnover = i.movimentacao.turnoverAnual.valor;
  if (turnover !== null) {
    t.push({ texto: " O turnover ficou em " });
    t.push({ texto: porcento(turnover), destaque: true });
    t.push({ texto: "." });
  }
  return t;
}

export function fraseDeRemuneracao(i: IndicadoresDoAnoApi): TrechoDaFrase[] {
  const t: TrechoDaFrase[] = [
    {
      texto:
        "Ainda não há folha fechada no Evolli, então custo de pessoas e horas extras aparecem depois do primeiro fechamento.",
    },
  ];
  const mediana = i.remuneracao.mediana.valor;
  if (mediana !== null) {
    t.push({ texto: " O salário mediano vem do cadastro: " });
    t.push({ texto: emReais(mediana), destaque: true });
    t.push({ texto: "." });
  }
  return t;
}

export function fraseDeClima(i: IndicadoresDoAnoApi): TrechoDaFrase[] {
  const meses = i.ausencias.absenteismoPorMes;
  const atual = meses[meses.length - 1]?.valor ?? null;
  const anterior = meses[meses.length - 2]?.valor ?? null;
  const t: TrechoDaFrase[] = [];
  if (atual !== null) {
    const verbo =
      anterior === null || Math.abs(atual - anterior) < 0.05
        ? "ficou em"
        : atual < anterior
          ? "caiu para"
          : "subiu para";
    t.push({ texto: `O absenteísmo ${verbo} ` });
    t.push({ texto: porcento(atual), destaque: true });
    t.push({ texto: "." });
  }
  const enps = i.pesquisas.enps.resultado.valor;
  if (enps !== null) {
    t.push({ texto: `${t.length > 0 ? " " : ""}O eNPS está em ` });
    t.push({ texto: `${String(Math.round(enps))} pontos`, destaque: true });
    t.push({ texto: "." });
  }
  return t;
}

// ---------------------------------------------------------------------------
// Pessoas

export function Geracoes({
  indicadores,
}: {
  readonly indicadores: IndicadoresDoAnoApi;
}) {
  const g = indicadores.retrato.geracoes;
  const comDado = g.itens.length > 0 || g.agrupados !== null;
  const semNascimento = Math.max(
    0,
    indicadores.retrato.sexo.total - indicadores.retrato.comNascimento,
  );
  return (
    <Bloco
      titulo="Gerações"
      subtitulo="Pessoas ativas pelo ano de nascimento"
      regra={
        <p>
          Geração Alfa (desde 2013), Geração Z (1997 a 2012), Millennials (1981
          a 1996), Geração X (1965 a 1980) e Baby boomers (até 1964), pela data
          de nascimento do cadastro. Grupos com menos de 3 pessoas ficam juntos.
        </p>
      }
    >
      {comDado ? (
        <>
          <Mosaico distribuicao={g} />
          {semNascimento > 0 ? (
            <p className="dashboard__base-calculo">
              <span>
                Sem data de nascimento:{" "}
                <strong>{plural(semNascimento, "pessoa", "pessoas")}</strong>
              </span>
              <VerQuemFalta campos={["nascimento"]} />
            </p>
          ) : null}
        </>
      ) : (
        <Vazio
          titulo="Sem data de nascimento no cadastro"
          acao={{ rotulo: "Completar cadastro", href: COLABORADORES }}
        >
          Preencha a data de nascimento na ficha de cada pessoa.
        </Vazio>
      )}
    </Bloco>
  );
}

export function Escolaridade({
  indicadores,
}: {
  readonly indicadores: IndicadoresDoAnoApi;
}) {
  const e = indicadores.retrato.escolaridade;
  const comDado = e.itens.length > 0 || e.agrupados !== null;
  return (
    <Bloco
      titulo="Escolaridade"
      subtitulo="Maior grau de instrução informado"
      regra={
        <p>
          O grau de instrução do cadastro de cada pessoa ativa. Grupos com menos
          de 3 pessoas ficam juntos.
        </p>
      }
    >
      {comDado ? (
        <Barras linhas={linhasDaDistribuicao(e)} maximo={e.total} />
      ) : (
        <Vazio
          titulo="Sem escolaridade no cadastro"
          acao={{ rotulo: "Completar cadastro", href: COLABORADORES }}
        >
          Preencha o grau de instrução na ficha de cada pessoa.
        </Vazio>
      )}
    </Bloco>
  );
}

// ---------------------------------------------------------------------------
// Movimentação

export function TurnoverPorDepartamento({
  indicadores,
}: {
  readonly indicadores: IndicadoresDoAnoApi;
}) {
  const d = indicadores.movimentacao.porDepartamento;
  const partes = [
    ...d.itens,
    ...(d.agrupados
      ? [{ ...d.agrupados, rotulo: "Grupos com menos de 3" }]
      : []),
    ...(d.semDepartamento ? [d.semDepartamento] : []),
  ];
  const linhas: LinhaDeBarra[] = partes.map((p) => ({
    rotulo: p.rotulo,
    valor: p.turnover.valor ?? 0,
    texto: valorOuNulo(p.turnover, porcento) ?? "—",
  }));
  const saidas = partes.reduce((s, p) => s + p.saidas, 0);
  const media = indicadores.movimentacao.turnoverAnual.valor;
  // Do maior para o menor turnover, só quem tem número.
  const comTurnover = partes
    .filter((p) => p.turnover.valor !== null)
    .sort((a, b) => b.turnover.valor! - a.turnover.valor!);
  return (
    <Bloco
      titulo="Turnover por departamento"
      subtitulo="Desligamentos ÷ média de pessoas ativas, por departamento"
      regra={
        <p>
          Desligamentos do departamento no período ÷ média de pessoas ativas
          nele. Departamentos com menos de 3 pessoas ficam juntos.
        </p>
      }
    >
      {partes.length === 0 ? (
        <Vazio titulo="Ninguém ativo no período">
          O turnover aparece quando houver pessoas ativas.
        </Vazio>
      ) : (
        <>
          <Barras linhas={linhas} referencia={saidas > 0 ? media : null} />
          {saidas > 0 && comTurnover.length > 1 ? (
            <Numeros
              itens={[
                {
                  rotulo: "Maior",
                  valor: `${comTurnover[0]!.rotulo} · ${porcento(comTurnover[0]!.turnover.valor!)}`,
                },
                {
                  rotulo: "Menor",
                  valor: `${comTurnover.at(-1)!.rotulo} · ${porcento(comTurnover.at(-1)!.turnover.valor!)}`,
                },
              ]}
            />
          ) : null}
          <p className="dashboard__nota">
            {saidas === 0
              ? "Nenhum desligamento no período."
              : media === null
                ? "Média da empresa: —."
                : `A linha tracejada é a média da empresa: ${porcento(media)}.`}
          </p>
        </>
      )}
    </Bloco>
  );
}

export function QuandoAsPessoasSaem({
  indicadores,
}: {
  readonly indicadores: IndicadoresDoAnoApi;
}) {
  const m = indicadores.movimentacao;
  const total = m.saidasPorTempoDeCasa.reduce((s, f) => s + f.pessoas, 0);
  // Faixas: até 3 meses, 3 a 6, 6 a 12, 1 a 2 anos, 2 anos ou mais.
  const parte = (n: number) =>
    total === 0 ? "—" : porcentoInteiro((n / total) * 100);
  const ateSeisMeses = m.saidasPorTempoDeCasa
    .slice(0, 2)
    .reduce((s, f) => s + f.pessoas, 0);
  const depoisDeDoisAnos = m.saidasPorTempoDeCasa.at(-1)?.pessoas ?? 0;
  return (
    <Bloco
      titulo="Quando as pessoas saem"
      subtitulo="Tempo de casa no dia do desligamento"
      regra={
        <p>
          Dias entre a admissão e o desligamento de cada vínculo desligado no
          período, em faixas.
        </p>
      }
    >
      <p className="dashboard__destaque">
        <span className="dashboard__destaque-valor">
          {String(ateSeisMeses)}
        </span>{" "}
        {ateSeisMeses === 1 ? "saída" : "saídas"} nos 6 primeiros meses
      </p>
      <Colunas
        itens={m.saidasPorTempoDeCasa.map((f) => ({
          rotulo: f.rotulo,
          valor: f.pessoas,
        }))}
      />
      {total === 0 ? (
        <p className="dashboard__nota">Nenhum desligamento no período.</p>
      ) : (
        <Numeros
          itens={[
            {
              rotulo: "Antes de 90 dias",
              valor: valorOuNulo(m.saidasAntesDe90Dias, porcentoInteiro) ?? "—",
              percentual: m.saidasAntesDe90Dias.valor,
              tom: "saida",
            },
            {
              rotulo: "Até 6 meses",
              valor: parte(ateSeisMeses),
              percentual: parteDe(ateSeisMeses, total),
              tom: "saida",
            },
            {
              rotulo: "Depois de 2 anos",
              valor: parte(depoisDeDoisAnos),
              percentual: parteDe(depoisDeDoisAnos, total),
            },
          ]}
        />
      )}
    </Bloco>
  );
}

const ETAPAS_DO_FUNIL = [
  ["inscritos", "Inscritos"],
  ["triagem", "Triagem"],
  ["entrevista", "Entrevista"],
  ["aprovados", "Aprovados"],
] as const;

export function FunilDeRecrutamento({
  complementos,
}: {
  readonly complementos: ComplementosDoDashboardApi;
}) {
  const f = complementos.recrutamento.funil;
  return (
    <Bloco
      largo
      titulo="Funil de recrutamento"
      subtitulo="Vagas publicadas nos últimos 90 dias e até onde as pessoas chegaram"
      regra={
        <p>
          Cada candidatura conta em todas as etapas até a mais alta que alcançou
          (quem foi reprovado conta até a etapa da reprovação). O percentual é a
          parte que passou da etapa anterior.
        </p>
      }
    >
      {f.vagas === 0 ? (
        <Vazio
          titulo="Nenhuma vaga publicada nos últimos 90 dias"
          acao={{ rotulo: "Abrir vaga", href: ABRIR_VAGA }}
        >
          Publique uma vaga em Recrutamento e o funil aparece aqui.
        </Vazio>
      ) : (
        <>
          <ol className="dashboard__funil">
            {ETAPAS_DO_FUNIL.map(([chave, rotulo], n) => {
              const valor = f[chave];
              const antes = n === 0 ? null : f[ETAPAS_DO_FUNIL[n - 1]![0]];
              return (
                <li key={chave} className="dashboard__funil-etapa">
                  <span className="dashboard__funil-rotulo">{rotulo}</span>
                  <span className="dashboard__funil-valor">
                    {String(valor)}
                  </span>
                  <span className="dashboard__funil-trilho" aria-hidden="true">
                    <span
                      className="dashboard__funil-barra"
                      style={{
                        width: `${String(
                          f.inscritos === 0 ? 0 : (valor / f.inscritos) * 100,
                        )}%`,
                      }}
                    />
                  </span>
                  <span className="dashboard__funil-taxa">
                    {antes === null
                      ? "candidaturas"
                      : antes === 0
                        ? "—"
                        : `${porcento((valor / antes) * 100)} da etapa anterior`}
                  </span>
                </li>
              );
            })}
          </ol>
          <p className="dashboard__nota">
            {plural(f.vagas, "vaga publicada", "vagas publicadas")} nos últimos
            90 dias.
          </p>
        </>
      )}
    </Bloco>
  );
}

export function TempoAteContratarPorArea({
  complementos,
}: {
  readonly complementos: ComplementosDoDashboardApi;
}) {
  const r = complementos.recrutamento;
  return (
    <Bloco
      titulo="Tempo até contratar por área"
      subtitulo="Dias entre publicar a vaga e a primeira contratação, últimos 12 meses"
      regra={
        <p>
          Mediana dos dias entre a publicação da vaga e a primeira contratação,
          nas vagas com contratação nos últimos 12 meses, pela área da vaga.
        </p>
      }
    >
      {r.porArea.length === 0 ? (
        <Vazio
          titulo="Nenhuma vaga fechada nos últimos 12 meses"
          acao={{ rotulo: "Abrir vaga", href: ABRIR_VAGA }}
        >
          O tempo aparece quando uma vaga tiver a primeira contratação.
        </Vazio>
      ) : (
        <Barras
          linhas={r.porArea.map((a) => ({
            rotulo: a.rotulo,
            valor: a.dias,
            texto: plural(a.dias, "dia", "dias"),
          }))}
        />
      )}
    </Bloco>
  );
}

// ---------------------------------------------------------------------------
// Remuneração

/** Os blocos que dependem da folha: um estado em texto até o 1º fechamento. */
export function AguardandoFolha({
  titulo,
  subtitulo,
  largo = false,
  texto = "O custo aparece aqui depois da primeira folha fechada no Evolli.",
  comAtalho = false,
}: {
  readonly titulo: string;
  readonly subtitulo: string;
  readonly largo?: boolean;
  readonly texto?: string;
  /** T264 — o botão para a Folha (no card principal do custo, não em todos). */
  readonly comAtalho?: boolean;
}) {
  return (
    <Bloco titulo={titulo} subtitulo={subtitulo} largo={largo}>
      <Vazio
        titulo="Aguardando a primeira folha fechada"
        {...(comAtalho
          ? { acao: { rotulo: "Abrir folha de pagamento", href: FOLHA } }
          : {})}
      >
        {texto}
      </Vazio>
    </Bloco>
  );
}

export function FaixasPorNivel({
  indicadores,
}: {
  readonly indicadores: IndicadoresDoAnoApi;
}) {
  const r = indicadores.remuneracao;
  return (
    <Bloco
      titulo="Faixas salariais por nível"
      subtitulo="Salário mediano do cadastro em cada nível profissional"
      regra={
        <p>
          Mediana do salário bruto do cadastro das pessoas ativas de cada nível.
          Níveis com menos de 3 salários ficam escondidos para não expor
          ninguém.
        </p>
      }
    >
      {r.porNivel.length === 0 ? (
        <Vazio titulo="Todos os níveis têm menos de 3 pessoas">
          Grupos pequenos ficam escondidos para não expor salários.
        </Vazio>
      ) : (
        <>
          <Barras
            linhas={r.porNivel.map((n) => ({
              rotulo: n.rotulo,
              valor: n.mediana.valor ?? 0,
              texto: `${valorOuNulo(n.mediana, emReais) ?? "—"} · ${pessoas(n.pessoas)}`,
            }))}
          />
          {r.niveisAgrupados > 0 ? (
            <p className="dashboard__nota">
              {plural(r.niveisAgrupados, "nível", "níveis")} com menos de 3
              pessoas não {r.niveisAgrupados === 1 ? "aparece" : "aparecem"}.
            </p>
          ) : null}
        </>
      )}
    </Bloco>
  );
}

export function MulheresEHomensPorNivel({
  indicadores,
}: {
  readonly indicadores: IndicadoresDoAnoApi;
}) {
  const niveis = indicadores.remuneracao.porNivel.filter(
    (n) => n.mulheres.valor !== null && n.homens.valor !== null,
  );
  return (
    <Bloco
      titulo="Mulheres e homens no mesmo nível"
      subtitulo="Quanto a mediana das mulheres fica acima ou abaixo da dos homens"
      regra={
        <p>
          Mediana do salário das mulheres ÷ mediana dos homens no mesmo nível,
          menos 1. Só níveis com pelo menos 3 mulheres e 3 homens.
        </p>
      }
    >
      {niveis.length === 0 ? (
        <Vazio
          titulo="Sem gênero e nível suficientes no cadastro"
          acao={{ rotulo: "Completar cadastro", href: COLABORADORES }}
        >
          A comparação precisa de nível e gênero preenchidos, com pelo menos 3
          mulheres e 3 homens no mesmo nível.
        </Vazio>
      ) : (
        <ul className="dashboard__comparacoes">
          {niveis.map((n) => {
            const m = n.mulheres.valor!;
            const h = n.homens.valor!;
            const dif = (m / h - 1) * 100;
            return (
              <li key={n.rotulo} className="dashboard__comparacao">
                <span className="dashboard__comparacao-rotulo">{n.rotulo}</span>
                <span className="dashboard__comparacao-valores">
                  Mulheres {emReais(m)} · Homens {emReais(h)}
                </span>
                <span className="dashboard__comparacao-diferenca">
                  {dif === 0
                    ? "igual"
                    : `${dif > 0 ? "+" : "−"}${decimal(Math.abs(dif))}%`}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <p className="dashboard__nota">
        Só níveis com 3 mulheres e 3 homens ou mais. Empresas com 100 ou mais
        empregados entregam o Relatório de Transparência Salarial (Lei
        14.611/2023).
      </p>
    </Bloco>
  );
}

// ---------------------------------------------------------------------------
// Clima e saúde

export function ClimaPorTema({
  complementos,
}: {
  readonly complementos: ComplementosDoDashboardApi;
}) {
  const c = complementos.climaPorTema;
  return (
    <Bloco
      titulo="Clima por tema"
      subtitulo="Respostas favoráveis em cada tema da pesquisa de clima"
      regra={
        <p>
          % de respostas favoráveis (4 e 5) nas afirmações de cada tema, na
          pesquisa de clima mais recente do ano com pelo menos 3 respostas.
        </p>
      }
    >
      {c === null ? (
        <Vazio
          titulo="Nenhuma pesquisa de clima respondida"
          acao={{ rotulo: "Criar pesquisa", href: CRIAR_PESQUISA.clima }}
        >
          Crie a pesquisa de clima em Pesquisas e as notas aparecem aqui.
        </Vazio>
      ) : (
        <>
          <Barras
            maximo={100}
            linhas={c.temas.map((t) => ({
              rotulo: t.rotulo,
              valor: t.favoravel ?? 0,
              texto: t.favoravel === null ? "—" : `${String(t.favoravel)}%`,
            }))}
          />
          <p className="dashboard__nota">
            {plural(c.respostas, "resposta", "respostas")}
            {c.favoravel === null
              ? "."
              : ` · ${String(c.favoravel)}% favorável no geral.`}
          </p>
        </>
      )}
    </Bloco>
  );
}

export function EnpsPorDepartamento({
  complementos,
}: {
  readonly complementos: ComplementosDoDashboardApi;
}) {
  const e = complementos.enpsPorDepartamento;
  return (
    <Bloco
      titulo="eNPS por departamento"
      subtitulo="Grupos com menos de 3 respostas não aparecem"
      regra={
        <p>
          Promotores (9 e 10) menos detratores (0 a 6), de −100 a 100, na
          pesquisa de eNPS mais recente do ano, pelo departamento de quem
          respondeu.
        </p>
      }
    >
      {e === null ? (
        <Vazio
          titulo="Nenhuma pesquisa de eNPS respondida"
          acao={{ rotulo: "Criar pesquisa", href: CRIAR_PESQUISA.enps }}
        >
          Crie a pesquisa de eNPS em Pesquisas e a nota de cada departamento
          aparece aqui.
        </Vazio>
      ) : (
        <>
          {e.itens.length > 0 ? (
            <Barras
              maximo={200}
              referencia={100}
              linhas={e.itens.map((x) => ({
                rotulo: x.rotulo,
                valor: x.enps + 100,
                texto: x.enps < 0 ? `−${String(-x.enps)}` : String(x.enps),
              }))}
            />
          ) : null}
          <p className="dashboard__nota">
            {e.escondidos > 0
              ? `${plural(e.escondidos, "grupo", "grupos")} com menos de 3 respostas não ${e.escondidos === 1 ? "aparece" : "aparecem"}.`
              : plural(e.respostas, "resposta", "respostas")}
          </p>
        </>
      )}
    </Bloco>
  );
}

const NOME_DA_FAMILIA: Readonly<
  Record<ResumoDaPesquisaApi["familia"], string>
> = {
  clima: "clima",
  enps: "eNPS",
  nr1: "riscos psicossociais (NR-1)",
  saude_financeira: "saúde financeira",
};

/** Saúde financeira ou NR-1: o resultado geral da pesquisa mais recente. */
export function PesquisaDaFamilia({
  pesquisa: p,
  titulo,
}: {
  readonly pesquisa: ResumoDaPesquisaApi;
  readonly titulo: string;
}) {
  const nome = NOME_DA_FAMILIA[p.familia];
  return (
    <Bloco
      largo
      titulo={titulo}
      subtitulo={
        p.estado === "aplicada"
          ? `${plural(p.pesquisas, "pesquisa", "pesquisas")} · ${plural(p.respostas, "resposta", "respostas")}`
          : `Pesquisa de ${nome}`
      }
      regra={
        <p>
          Média geral das respostas (0 a 10) na pesquisa de {nome} mais recente
          do ano. Com menos de 3 respostas, o resultado não aparece.
        </p>
      }
    >
      {p.resultado.valor === null ? (
        <Vazio
          titulo={
            p.estado === "nao_aplicada"
              ? "Ainda não há pesquisa"
              : "Ainda não dá para calcular o resultado"
          }
          acao={
            p.estado === "nao_aplicada"
              ? {
                  rotulo: `Criar pesquisa de ${nome}`,
                  href: CRIAR_PESQUISA[p.familia],
                }
              : { rotulo: "Ver pesquisas", href: "#/pesquisas" }
          }
        >
          {p.estado === "nao_aplicada"
            ? `Nenhuma pesquisa de ${nome} no ano.`
            : `${plural(p.respostas, "resposta", "respostas")} até agora. O resultado aparece a partir de 3 respostas.`}
        </Vazio>
      ) : (
        <p className="dashboard__destaque">
          <span className="dashboard__destaque-valor">
            {decimal(p.resultado.valor)}
          </span>{" "}
          de 10 no geral
          {p.adesao.valor !== null
            ? ` · adesão de ${porcento(p.adesao.valor)}`
            : ""}
        </p>
      )}
    </Bloco>
  );
}

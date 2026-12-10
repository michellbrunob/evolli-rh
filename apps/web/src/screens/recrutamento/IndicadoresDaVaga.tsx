/**
 * T231 — R-18: a aba Indicadores da vaga (D-26, D-27). Os números vêm
 * prontos do servidor (pessoas excluídas a pedido nunca contam); a tela só
 * mostra e exporta (planilha e PDF sem nomes de pessoas). R-108: tabela das
 * reprovações com busca e paginação; R-109: destaque "Para triar".
 *
 * T232 — paridade com a referência: período "desde a abertura / 30 / 7
 * dias"; exportar com três saídas (candidatos, indicadores e o relatório em
 * PDF); quatro cartões no topo (candidatos com os últimos 14 dias, em
 * andamento por etapa, taxa de aprovação sobre os candidatos e tempo até
 * decidir); destaques "gargalo" (leva à lista da etapa) e "para triar"
 * (abre quem espera há mais tempo); seções Atração, Funil e velocidade,
 * Perfil dos candidatos e Andamento do RH. Com menos de 3 candidatos na
 * vaga, só os cartões de candidatos, tempo e meta; período sem candidatura,
 * o aviso com "Ver desde a abertura" e a situação de hoje. Sem IA (sem nota
 * nem "bons candidatos").
 */
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { EmptyState } from "../../components";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../../ui";
import {
  IconeAbrir,
  IconeBaixarArquivo,
  IconeDocumento,
  IconePlanilha,
} from "../../ui/icones";
import type {
  ClienteDoRecrutamento,
  EtapaEmAndamento,
  IndicadoresDaVaga as Indicadores,
  PeriodoDosIndicadores,
} from "../../api/recrutamentoClient";
import { diaMesCurto, diaCivilDeHoje } from "../../format/data";
import { plural } from "../../format/plural";
import {
  MENSAGEM_EXPORTACAO_NAO_REGISTRADA,
  registrarExportacao,
} from "../../api/exportacoesClient";
import { baixarArquivo, nomeDoArquivo } from "../dashboard/exportacao";
import { TIPO_MIME_XLSX } from "../pessoas/importacao/planilhaXlsx";
import { useAvisar } from "../pesquisas/avisos";
import { IconeBuscar } from "../../ui/icones";
import { PaginacaoMostrando } from "./PaginacaoMostrando";
import "./RecrutamentoBanco.css";
import "./RecrutamentoDetalhe.css";
import {
  pdfDosIndicadores,
  planilhaDosIndicadores,
} from "./arquivosDoRecrutamento";
import {
  candidatos,
  dataCurta,
  dias,
  EXPERIENCIAS,
  NOME_DA_ETAPA,
} from "./regrasDoRecrutamento";
import { andamentoDaMeta, serieDaAtracao } from "./regrasDoFunil";

const PERIODOS: readonly { valor: PeriodoDosIndicadores; rotulo: string }[] = [
  { valor: "tudo", rotulo: "Desde a abertura" },
  { valor: "30", rotulo: "Últimos 30 dias" },
  { valor: "7", rotulo: "Últimos 7 dias" },
];

const EM_ANDAMENTO: readonly EtapaEmAndamento[] = [
  "inscritos",
  "triagem",
  "entrevista",
];

const FAIXAS = [
  { chave: "ate2", rotulo: "Até 2 dias" },
  { chave: "de3a5", rotulo: "3 a 5 dias" },
  { chave: "de6a10", rotulo: "6 a 10 dias" },
  { chave: "mais10", rotulo: "Mais de 10 dias" },
] as const;

const pct = (n: number | null) => (n === null ? "—" : `${n}%`);
const diasOuTraco = (n: number | null) => (n === null ? "—" : dias(n));

/** Um cartão do topo: rótulo, número grande, um desenho e o detalhe. */
function Cartao({
  rotulo,
  valor,
  detalhe,
  children,
}: {
  readonly rotulo: string;
  readonly valor: string;
  readonly detalhe?: ReactNode;
  readonly children?: ReactNode;
}) {
  return (
    <section className="recrut-ind__cartao" aria-label={rotulo}>
      <span className="recrut-ind__rotulo">{rotulo}</span>
      <span className="recrut-ind__valor">{valor}</span>
      {children}
      {detalhe ? <span className="recrut__mudo">{detalhe}</span> : null}
    </section>
  );
}

/** Barras horizontais simples (rótulo, barra e número). */
function Barras({
  itens,
  rotulo,
}: {
  readonly itens: readonly { rotulo: string; valor: number; texto?: string }[];
  readonly rotulo: string;
}) {
  const maior = Math.max(1, ...itens.map((i) => i.valor));
  return (
    <ul className="recrut__barras" aria-label={rotulo}>
      {itens.map((i) => (
        <li key={i.rotulo} className="recrut__barras-item">
          <span className="recrut__barras-rotulo">{i.rotulo}</span>
          <span className="recrut__barras-trilho" aria-hidden="true">
            <span
              className="recrut__barras-valor"
              style={{ width: `${(i.valor / maior) * 100}%` }}
            />
          </span>
          <span className="recrut__barras-numero">{i.texto ?? i.valor}</span>
        </li>
      ))}
    </ul>
  );
}

/** Colunas verticais (dia ou semana), com o rótulo de cada ponto. */
function Colunas({
  pontos,
  rotulo,
  mini = false,
}: {
  readonly pontos: readonly { dia: string; total: number }[];
  readonly rotulo: string;
  readonly mini?: boolean;
}) {
  const maior = Math.max(1, ...pontos.map((x) => x.total));
  return (
    <ol
      className={mini ? "recrut__colunas recrut-ind__mini" : "recrut__colunas"}
      aria-label={rotulo}
    >
      {pontos.map((s) => (
        <li
          key={s.dia}
          className="recrut__colunas-item"
          aria-label={`${diaMesCurto(s.dia)}: ${candidatos(s.total)}`}
        >
          <span
            className="recrut__colunas-valor"
            style={{ height: `${(s.total / maior) * 100}%` }}
          />
          {mini ? null : (
            <span className="recrut__colunas-dia" aria-hidden="true">
              {diaMesCurto(s.dia)}
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}

/** Uma seção com título e a frase que diz o que ela responde. */
function Secao({
  id,
  titulo,
  subtitulo,
  children,
}: {
  readonly id: string;
  readonly titulo: string;
  readonly subtitulo: string;
  readonly children: ReactNode;
}) {
  return (
    <section className="recrut-ind__secao" aria-labelledby={id}>
      <header>
        <h2 id={id}>{titulo}</h2>
        <p className="recrut__mudo">{subtitulo}</p>
      </header>
      {children}
    </section>
  );
}

export function IndicadoresDaVaga({
  cliente,
  vagaId,
  titulo,
  empresaNome,
  publicadaEm = null,
  onAbrirCandidato,
  onExportarCandidatos,
  onVerEtapa,
  onAbrirQuadro,
  onDefinirMeta,
}: {
  readonly cliente: ClienteDoRecrutamento;
  readonly vagaId: string;
  readonly titulo: string;
  readonly empresaNome: string;
  /** Quando a vaga abriu (o cabeçalho com poucos candidatos). */
  readonly publicadaEm?: string | null;
  readonly onAbrirCandidato: (candidaturaId: string) => void;
  /** A planilha de candidatos (a mesma do menu da vaga). */
  readonly onExportarCandidatos?: () => void;
  /** "Ver quem está em {etapa}": a lista do funil só com a etapa. */
  readonly onVerEtapa?: (etapa: EtapaEmAndamento) => void;
  readonly onAbrirQuadro?: () => void;
  /** "Definir meta": a aba Sobre com a meta aberta. */
  readonly onDefinirMeta?: () => void;
}) {
  const avisar = useAvisar();
  const [periodo, setPeriodo] = useState<PeriodoDosIndicadores>("tudo");
  const [d, setD] = useState<Indicadores | null>(null);
  const [falha, setFalha] = useState(false);

  const carregar = useCallback(() => {
    setFalha(false);
    setD(null);
    cliente
      .indicadores(vagaId, periodo)
      .then(setD)
      .catch(() => setFalha(true));
  }, [cliente, vagaId, periodo]);
  useEffect(carregar, [carregar]);

  async function exportar(tipo: "xlsx" | "pdf") {
    if (!d) return;
    // T242 (R-227): registrada na trilha antes de o arquivo sair.
    try {
      await registrarExportacao("indicadores_da_vaga", vagaId);
    } catch {
      avisar(MENSAGEM_EXPORTACAO_NAO_REGISTRADA, { tom: "erro" });
      return;
    }
    const nome = nomeDoArquivo(["indicadores", titulo, diaCivilDeHoje()], tipo);
    if (tipo === "xlsx") {
      baixarArquivo(planilhaDosIndicadores(titulo, d), nome, TIPO_MIME_XLSX);
      avisar("Planilha dos indicadores gerada.");
    } else {
      baixarArquivo(
        pdfDosIndicadores(empresaNome, titulo, d),
        nome,
        "application/pdf",
      );
      avisar("PDF dos indicadores gerado.");
    }
  }

  const exportarMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="secondary" disabled={!d}>
          <IconeBaixarArquivo tamanho={16} />
          Exportar
          <IconeAbrir tamanho={12} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <p className="recrut__menu-rotulo">Planilha</p>
        {onExportarCandidatos ? (
          <DropdownMenuItem
            icone={<IconePlanilha tamanho={16} />}
            onSelect={onExportarCandidatos}
          >
            Candidatos da vaga (.xlsx)
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem
          icone={<IconePlanilha tamanho={16} />}
          onSelect={() => void exportar("xlsx")}
        >
          Indicadores (.xlsx)
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <p className="recrut__menu-rotulo">Para compartilhar</p>
        <DropdownMenuItem
          icone={<IconeDocumento tamanho={16} />}
          onSelect={() => void exportar("pdf")}
        >
          Relatório de indicadores (PDF)
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const barra = (
    <div className="recrut__filtros">
      <div className="recrut__escolhas" role="group" aria-label="Período">
        {PERIODOS.map((p) => (
          <button
            key={p.valor}
            type="button"
            className="recrut__chip"
            aria-pressed={periodo === p.valor}
            onClick={() => setPeriodo(p.valor)}
          >
            {p.rotulo}
          </button>
        ))}
      </div>
      <span className="recrut__empurrar" />
      {exportarMenu}
    </div>
  );

  if (falha) {
    return (
      <div className="recrut">
        {barra}
        <EmptyState
          headingLevel={2}
          title="Não deu para carregar os indicadores"
          description="Confira a conexão e tente de novo."
          action={<Button onClick={carregar}>Tentar de novo</Button>}
        />
      </div>
    );
  }
  if (!d) {
    return (
      <div className="recrut" aria-busy="true">
        {barra}
        <p className="recrut__mudo">Calculando os indicadores…</p>
      </div>
    );
  }

  const tempo = d.tempoAberta;
  const tempoDeVagaAberta = (
    <div className="recrut-ind__bloco">
      <h3>Tempo de vaga aberta</h3>
      <p className="recrut__mudo">
        Esta vaga comparada às vagas que a empresa já fechou nos últimos 12
        meses.
      </p>
      {tempo.mediaEmpresa === null && tempo.maisRapida === null ? (
        <>
          <dl className="recrut__dl">
            <dt>Aberta há</dt>
            <dd>{diasOuTraco(tempo.dias)}</dd>
          </dl>
          <p className="recrut__mudo">
            Ainda não há vagas fechadas para comparar.
          </p>
        </>
      ) : (
        <dl className="recrut__dl">
          <dt>Esta vaga</dt>
          <dd>{diasOuTraco(tempo.dias)}</dd>
          <dt>Média da empresa</dt>
          <dd>{diasOuTraco(tempo.mediaEmpresa)}</dd>
          <dt>Média da área</dt>
          <dd>{diasOuTraco(tempo.mediaArea)}</dd>
          <dt>Mais rápida</dt>
          <dd>{diasOuTraco(tempo.maisRapida)}</dd>
        </dl>
      )}
    </div>
  );

  // D-26 — com menos de 3 candidatos na vaga, sem gráficos: candidatos,
  // tempo no processo e a meta para fechar.
  if (d.poucos) {
    const meta = d.meta ? andamentoDaMeta(d.meta) : null;
    return (
      <div className="recrut">
        <div className="recrut__filtros">
          <p className="recrut__mudo" style={{ margin: 0 }}>
            {publicadaEm
              ? `Desde a abertura em ${dataCurta(publicadaEm)} · atualizado agora`
              : "Desde a abertura · atualizado agora"}
          </p>
          <span className="recrut__empurrar" />
          {exportarMenu}
        </div>
        <div className="recrut-ind__cartoes recrut-ind__cartoes--3">
          <Cartao
            rotulo="Candidatos"
            valor={String(d.total)}
            detalhe={
              d.total === 0
                ? "Ninguém se candidatou ainda"
                : `${d.total === 1 ? "chegou" : "chegaram"} desde a abertura`
            }
          />
          <Cartao
            rotulo="Tempo no processo"
            valor={diasOuTraco(tempo.dias)}
            detalhe="desde a abertura da vaga"
          />
          <Cartao
            rotulo="Meta para fechar"
            valor={d.meta ? dias(d.meta.metaDias) : "Sem meta"}
            detalhe={
              meta ? (
                <span data-atrasada={meta.atrasada || undefined}>
                  {meta.texto}
                </span>
              ) : (
                <button
                  type="button"
                  className="recrut__link"
                  onClick={onDefinirMeta}
                >
                  Definir meta
                </button>
              )
            }
          >
            {meta && d.meta ? (
              <div className="recrut-ind__progresso">
                <span className="recrut__barras-trilho" aria-hidden="true">
                  <span
                    className="recrut__barras-valor"
                    style={{
                      width: `${(meta.passados / d.meta.metaDias) * 100}%`,
                    }}
                  />
                </span>
                <span className="recrut__mudo">
                  {meta.passados} de {dias(d.meta.metaDias)}
                </span>
              </div>
            ) : null}
          </Cartao>
        </div>
        <EmptyState
          headingLevel={2}
          title="Os gráficos aparecem conforme a vaga anda"
          description="A partir do terceiro candidato entram o funil, a velocidade de cada etapa e o perfil de quem se candidatou. Antes disso, os números mudam demais para orientar decisões."
        />
      </div>
    );
  }

  if (d.total === 0) {
    return (
      <div className="recrut">
        {barra}
        <EmptyState
          headingLevel={2}
          title={`Nenhuma candidatura nos últimos ${periodo === "tudo" ? "dias" : dias(Number(periodo))}`}
          description="Troque o período para ver os números desde a abertura."
          action={
            <Button variant="secondary" onClick={() => setPeriodo("tudo")}>
              Ver desde a abertura
            </Button>
          }
        />
        <Secao
          id="ind-hoje"
          titulo="Situação de hoje"
          subtitulo="O que não depende do período escolhido."
        >
          {tempoDeVagaAberta}
        </Secao>
      </div>
    );
  }

  const andamento = EM_ANDAMENTO.map((e) => ({ etapa: e, n: d.ondeEstao[e] }));
  const atracao = serieDaAtracao(d.porDia);
  const melhorDia = d.melhorDia;
  return (
    <div className="recrut">
      {barra}

      <div className="recrut-ind__cartoes">
        <Cartao
          rotulo="Candidatos"
          valor={String(d.total)}
          detalhe={
            d.ultimos7 > 0
              ? `+${d.ultimos7} nos últimos 7 dias`
              : "Nenhum nos últimos 7 dias"
          }
        >
          <Colunas pontos={d.serie14} rotulo="Últimos 14 dias" mini />
        </Cartao>
        <Cartao
          rotulo="Em andamento"
          valor={String(d.emAndamento)}
          detalhe={
            d.emAndamento === 0
              ? "Ninguém em andamento"
              : d.semTriagem > 0
                ? `${d.semTriagem} ainda sem triagem`
                : "Todos já passaram pela triagem"
          }
        >
          {d.emAndamento > 0 ? (
            <div
              className="recrut-ind__pilha"
              role="img"
              aria-label={andamento
                .map((a) => `${NOME_DA_ETAPA[a.etapa]}: ${a.n}`)
                .join(", ")}
            >
              {andamento
                .filter((a) => a.n > 0)
                .map((a) => (
                  <span
                    key={a.etapa}
                    data-etapa={a.etapa}
                    style={{ flexGrow: a.n }}
                  />
                ))}
            </div>
          ) : null}
        </Cartao>
        <Cartao
          rotulo="Taxa de aprovação"
          valor={pct(d.taxaAprovacao)}
          detalhe={`${plural(d.aprovados, "aprovado", "aprovados")} de ${d.total}`}
        />
        <Cartao
          rotulo="Tempo até decidir"
          valor={diasOuTraco(d.tempoAteDecidir)}
          detalhe={
            d.tempoAteDecidir === null
              ? "Aparece quando alguém for aprovado ou reprovado"
              : "da inscrição à decisão"
          }
        />
      </div>

      {d.gargalo || d.paraTriar ? (
        <div className="recrut-ind__destaques">
          {d.gargalo ? (
            <section className="recrut-destaque" aria-labelledby="ind-gargalo">
              <div className="recrut-destaque__texto">
                <span className="recrut__mudo">Gargalo</span>
                <strong id="ind-gargalo">
                  {NOME_DA_ETAPA[d.gargalo.etapa]} é a etapa mais lenta
                </strong>
                <span className="recrut__mudo">
                  Candidatos esperam {dias(d.gargalo.dias)} por uma decisão.
                </span>
              </div>
              {onVerEtapa ? (
                <Button
                  variant="secondary"
                  onClick={() => onVerEtapa(d.gargalo!.etapa)}
                >
                  Ver quem está em {NOME_DA_ETAPA[d.gargalo.etapa]}
                </Button>
              ) : null}
            </section>
          ) : null}
          {d.paraTriar ? (
            <section className="recrut-destaque" aria-labelledby="ind-triar">
              <div className="recrut-destaque__texto">
                <span className="recrut__mudo">Para triar</span>
                <strong id="ind-triar">
                  {d.paraTriar.total === 1
                    ? "1 candidato esperando triagem"
                    : `${d.paraTriar.total} candidatos esperando triagem`}
                </strong>
                <span className="recrut__mudo">
                  {d.paraTriar.dias === 0
                    ? "O mais antigo se inscreveu hoje."
                    : `O mais antigo se inscreveu há ${dias(d.paraTriar.dias)}.`}
                </span>
              </div>
              <Button
                variant="primary"
                onClick={() => onAbrirCandidato(d.paraTriar!.id)}
              >
                Triar agora
              </Button>
            </section>
          ) : null}
        </div>
      ) : null}

      <Secao
        id="ind-atracao"
        titulo="Atração"
        subtitulo="Quantas pessoas se candidataram e quando."
      >
        <div className="recrut-ind__bloco">
          <h3>
            {atracao.semanal
              ? "Candidaturas por semana"
              : "Candidaturas por dia"}
          </h3>
          <Colunas
            pontos={atracao.pontos}
            rotulo={
              atracao.semanal
                ? "Candidaturas por semana"
                : "Candidaturas por dia"
            }
          />
          <dl className="recrut-ind__numeros">
            <div>
              <dt>Total</dt>
              <dd>{d.total}</dd>
            </div>
            <div>
              <dt>Últimos 7 dias</dt>
              <dd>{d.ultimos7}</dd>
            </div>
            <div>
              <dt>Melhor dia</dt>
              <dd>
                {melhorDia
                  ? `${diaMesCurto(melhorDia.dia)} · ${melhorDia.total}`
                  : "—"}
              </dd>
            </div>
            <div>
              <dt>Dias sem candidatura</dt>
              <dd>
                {d.diasSemCandidatura} de {d.porDia.length}
              </dd>
            </div>
          </dl>
        </div>
      </Secao>

      <Secao
        id="ind-funil"
        titulo="Funil e velocidade"
        subtitulo="Quem avançou em cada etapa e quanto tempo ficou nela."
      >
        <div className="recrut__grade-2">
          <div className="recrut-ind__bloco">
            <h3>Funil de conversão</h3>
            <table className="recrut__tabela">
              <thead>
                <tr>
                  <th scope="col">Etapa</th>
                  <th scope="col">Chegaram</th>
                  <th scope="col">Seguiram</th>
                  <th scope="col">Tempo médio</th>
                </tr>
              </thead>
              <tbody>
                {d.funil.map((f) => (
                  <tr key={f.etapa}>
                    <th scope="row">
                      {NOME_DA_ETAPA[f.etapa]}
                      {f.maisLenta ? (
                        <span className="recrut__selo">Etapa mais lenta</span>
                      ) : null}
                    </th>
                    <td>{f.chegaram}</td>
                    <td>{pct(f.seguiram)}</td>
                    <td>{diasOuTraco(f.diasMedios)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="recrut-ind__bloco">
            <h3>Onde estão agora</h3>
            <Barras
              rotulo="Candidatos por etapa"
              itens={(
                [
                  "inscritos",
                  "triagem",
                  "entrevista",
                  "aprovados",
                  "reprovados",
                ] as const
              ).map((e) => ({
                rotulo: NOME_DA_ETAPA[e],
                valor: d.ondeEstao[e],
              }))}
            />
            {onAbrirQuadro ? (
              <div>
                <Button variant="subtle" onClick={onAbrirQuadro}>
                  Abrir quadro
                </Button>
              </div>
            ) : null}
          </div>
        </div>
        {tempoDeVagaAberta}
      </Secao>

      <Secao
        id="ind-perfil"
        titulo="Perfil dos candidatos"
        subtitulo="Quanta experiência têm as pessoas que se candidataram."
      >
        <div className="recrut-ind__bloco">
          <h3>Anos de experiência</h3>
          <Barras
            rotulo="Candidatos por experiência"
            itens={[
              ...Object.entries(EXPERIENCIAS).map(([chave, rotulo]) => ({
                rotulo,
                valor: d.experiencia[chave] ?? 0,
              })),
              {
                rotulo: "Não informada",
                valor: d.experiencia["nao_informada"] ?? 0,
              },
            ]}
          />
        </div>
      </Secao>

      <Secao
        id="ind-rh"
        titulo="Andamento do RH"
        subtitulo="Quanto tempo cada candidato está esperando e como terminaram as reprovações."
      >
        <div className="recrut-ind__bloco">
          <h3>Tempo parado na etapa</h3>
          <table className="recrut__tabela">
            <thead>
              <tr>
                <th scope="col">Etapa</th>
                {FAIXAS.map((f) => (
                  <th key={f.chave} scope="col">
                    {f.rotulo}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {EM_ANDAMENTO.map((e) => (
                <tr key={e}>
                  <th scope="row">{NOME_DA_ETAPA[e]}</th>
                  {FAIXAS.map((f) => (
                    <td key={f.chave}>{d.parados[e][f.chave]}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {d.esperando.length > 0 ? (
            <>
              <h4 className="recrut__subtitulo-secao">
                Esperando há mais tempo
              </h4>
              <ul className="recrut__linha-do-tempo">
                {d.esperando.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      className="recrut__link"
                      onClick={() => onAbrirCandidato(p.id)}
                    >
                      {p.nome}
                    </button>{" "}
                    <span className="recrut__mudo">
                      {NOME_DA_ETAPA[p.etapa]} · {dias(p.dias)}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </div>
        <div className="recrut-ind__bloco">
          <h3>Reprovações</h3>
          {d.reprovacoes.total === 0 ? (
            <p className="recrut__mudo">Nenhuma reprovação no período.</p>
          ) : (
            <>
              <p className="recrut__mudo">
                {plural(d.reprovacoes.total, "reprovação", "reprovações")} ·{" "}
                {pct(d.reprovacoes.retornoPorEmail)} com retorno por e-mail
              </p>
              <div className="recrut__grade-2">
                <Barras
                  rotulo="Reprovações por motivo"
                  itens={d.reprovacoes.porMotivo.map((m) => ({
                    rotulo: m.nome,
                    valor: m.total,
                  }))}
                />
                <Barras
                  rotulo="Reprovações por etapa"
                  itens={(
                    ["inscritos", "triagem", "entrevista", "aprovados"] as const
                  ).map((e) => ({
                    rotulo: `Em ${NOME_DA_ETAPA[e]}`,
                    valor: d.reprovacoes.porEtapa[e],
                  }))}
                />
              </div>
              <TabelaDeReprovacoes
                lista={d.reprovacoes.lista}
                onAbrirCandidato={onAbrirCandidato}
              />
            </>
          )}
        </div>
      </Secao>
    </div>
  );
}

const POR_PAGINA_REPROVACOES = 10;

/** Busca sem acento e sem caixa (nome ou motivo). */
const normalizar = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

/** R-108: as reprovações uma a uma, com busca por nome ou motivo. */
export function TabelaDeReprovacoes({
  lista,
  onAbrirCandidato,
}: {
  readonly lista: Indicadores["reprovacoes"]["lista"];
  readonly onAbrirCandidato: (candidaturaId: string) => void;
}) {
  const [busca, setBusca] = useState("");
  const [pagina, setPagina] = useState(1);
  const filtradas = useMemo(() => {
    const termo = normalizar(busca);
    if (!termo) return lista;
    return lista.filter((r) =>
      normalizar(`${r.nome} ${r.motivo ?? ""}`).includes(termo),
    );
  }, [lista, busca]);
  const paginas = Math.max(
    1,
    Math.ceil(filtradas.length / POR_PAGINA_REPROVACOES),
  );
  const atual = Math.min(pagina, paginas);
  const itens = filtradas.slice(
    (atual - 1) * POR_PAGINA_REPROVACOES,
    atual * POR_PAGINA_REPROVACOES,
  );
  return (
    <div className="recrut">
      <h3 className="recrut__subtitulo-secao">Quem foi reprovado</h3>
      <div className="recrut__filtros">
        <label className="recrut__busca">
          <span className="recrut__so-leitor">Buscar nas reprovações</span>
          <IconeBuscar tamanho={16} />
          <input
            type="search"
            placeholder="Buscar por nome ou motivo"
            value={busca}
            onChange={(e) => {
              setBusca(e.target.value);
              setPagina(1);
            }}
          />
        </label>
      </div>
      {filtradas.length === 0 ? (
        <p className="recrut__mudo">Nenhuma reprovação com essa busca.</p>
      ) : (
        <div className="recrut__cartao recrut__rolagem">
          <table className="recrut__tabela">
            <thead>
              <tr>
                <th scope="col">Candidato</th>
                <th scope="col">Motivo</th>
                <th scope="col">Comentário</th>
                <th scope="col">Data</th>
              </tr>
            </thead>
            <tbody>
              {itens.map((r) => (
                <tr key={r.id}>
                  <td>
                    <button
                      type="button"
                      className="recrut__link"
                      onClick={() => onAbrirCandidato(r.id)}
                    >
                      {r.nome}
                    </button>
                    {r.etapa && r.etapa !== "reprovados" ? (
                      <div className="recrut__mudo">
                        Em {NOME_DA_ETAPA[r.etapa]}
                      </div>
                    ) : null}
                  </td>
                  <td>{r.motivo ?? "—"}</td>
                  <td>{r.comentario || "—"}</td>
                  <td>{dataCurta(r.data)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <PaginacaoMostrando
            rotulo="Páginas das reprovações"
            pagina={atual}
            porPagina={POR_PAGINA_REPROVACOES}
            total={filtradas.length}
            onIrPara={setPagina}
          />
        </div>
      )}
    </div>
  );
}

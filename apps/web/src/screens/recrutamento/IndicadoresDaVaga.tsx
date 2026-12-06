/**
 * T231 — R-18: a aba Indicadores da vaga (D-26, D-27). Os números vêm
 * prontos do servidor (pessoas excluídas a pedido nunca contam); a tela só
 * mostra e exporta (planilha e PDF sem nomes de pessoas). Com menos de 3
 * candidatos no período, só o aviso, sem gráficos (D-26). R-108: tabela das
 * reprovações com busca e paginação; R-109: destaque "Para triar".
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { EmptyState } from "../../components";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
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
import { baixarArquivo, nomeDoArquivo } from "../dashboard/exportacao";
import { TIPO_MIME_XLSX } from "../pessoas/importacao/planilhaXlsx";
import { useAvisar } from "../pesquisas/avisos";
import { IconeBuscar } from "../../ui/icones";
import { PaginacaoMostrando } from "./PaginacaoMostrando";
import "./RecrutamentoBanco.css";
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

const PERIODOS: readonly { valor: PeriodoDosIndicadores; rotulo: string }[] = [
  { valor: "tudo", rotulo: "Desde a publicação" },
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

function Numero({
  valor,
  rotulo,
  detalhe,
}: {
  readonly valor: string;
  readonly rotulo: string;
  readonly detalhe?: string | null;
}) {
  return (
    <div className="recrut__indicador">
      <span className="recrut__indicador-valor">{valor}</span>
      <span className="recrut__indicador-rotulo">{rotulo}</span>
      {detalhe ? (
        <span className="recrut__mudo recrut__detalhe">{detalhe}</span>
      ) : null}
    </div>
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

export function IndicadoresDaVaga({
  cliente,
  vagaId,
  titulo,
  empresaNome,
  onAbrirCandidato,
  onTriar,
}: {
  readonly cliente: ClienteDoRecrutamento;
  readonly vagaId: string;
  readonly titulo: string;
  readonly empresaNome: string;
  readonly onAbrirCandidato: (candidaturaId: string) => void;
  /** R-109 — "Triar agora": o funil em lista, só com Inscritos. */
  readonly onTriar?: () => void;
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

  function exportar(tipo: "xlsx" | "pdf") {
    if (!d) return;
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
      <div className="recrut__empurrar">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="secondary" disabled={!d}>
              <IconeBaixarArquivo tamanho={16} />
              Exportar
              <IconeAbrir tamanho={12} />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem
              icone={<IconePlanilha tamanho={16} />}
              onSelect={() => exportar("xlsx")}
            >
              Planilha (Excel)
            </DropdownMenuItem>
            <DropdownMenuItem
              icone={<IconeDocumento tamanho={16} />}
              onSelect={() => exportar("pdf")}
            >
              Relatório em PDF
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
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
  if (d.total === 0) {
    return (
      <div className="recrut">
        {barra}
        <EmptyState
          headingLevel={2}
          title="Nenhum candidato no período"
          description="Os indicadores aparecem quando chegam candidaturas. Troque o período ou divulgue a vaga."
        />
      </div>
    );
  }

  const triar = () => {
    if (onTriar) onTriar();
    else
      window.location.hash = `#/recrutamento/vaga/${encodeURIComponent(vagaId)}?vista=lista&etapa=inscritos`;
  };
  const paraTriar =
    d.semTriagem > 0 ? (
      <section className="recrut-destaque" aria-labelledby="ind-triar">
        <div className="recrut-destaque__texto">
          <h2 id="ind-triar" className="recrut__so-leitor">
            Para triar
          </h2>
          <strong aria-hidden="true">Para triar</strong>
          <span className="recrut__mudo">
            {d.semTriagem === 1
              ? "1 candidato esperando a triagem"
              : `${d.semTriagem} candidatos esperando a triagem`}
          </span>
        </div>
        <Button variant="primary" onClick={triar}>
          Triar agora
        </Button>
      </section>
    ) : null;

  // D-26: com menos de 3 candidatos no período, só o aviso (sem gráficos).
  if (d.poucos) {
    return (
      <div className="recrut">
        {barra}
        {paraTriar}
        <EmptyState
          headingLevel={2}
          title="Os gráficos chegam com a vaga andando"
          description={`${d.total === 1 ? "Há 1 candidato" : `Há ${d.total} candidatos`} no período. Os indicadores aparecem a partir do terceiro: antes disso, os números mudam demais para orientar decisões.`}
        />
      </div>
    );
  }

  const tempo = d.tempoAberta;
  return (
    <div className="recrut">
      {barra}

      <section className="recrut__resumo" aria-label="Resumo">
        <Numero
          valor={String(d.total)}
          rotulo={d.total === 1 ? "candidato" : "candidatos"}
          detalhe={`${d.ultimos7} nos últimos 7 dias`}
        />
        <Numero
          valor={String(d.emAndamento)}
          rotulo="em andamento"
          detalhe={
            d.semTriagem > 0
              ? `${d.semTriagem} ainda sem triagem`
              : "Todos já passaram pela triagem"
          }
        />
        <Numero
          valor={pct(d.taxaAprovacao)}
          rotulo="taxa de aprovação"
          detalhe="Aprovados entre os já decididos"
        />
        <Numero
          valor={diasOuTraco(d.tempoAteDecidir)}
          rotulo="em média até decidir"
          detalhe={
            d.gargalo
              ? `Etapa mais lenta: ${NOME_DA_ETAPA[d.gargalo.etapa]} (${dias(d.gargalo.dias)})`
              : null
          }
        />
      </section>
      {paraTriar}

      <div className="recrut__grade-2">
        <section className="recrut__secao" aria-labelledby="ind-chegada">
          <h2 id="ind-chegada">Chegada de candidaturas</h2>
          <p className="recrut__mudo">
            {d.diasSemCandidatura === 0
              ? "Chegou candidatura em todos os dias do período."
              : `${dias(d.diasSemCandidatura)} sem candidatura no período.`}
            {d.melhorDia
              ? ` Dia com mais inscrições: ${diaMesCurto(d.melhorDia.dia)} (${candidatos(d.melhorDia.total)}).`
              : ""}
          </p>
          <ol className="recrut__colunas" aria-label="Últimos 14 dias">
            {d.serie14.map((s) => {
              const maior = Math.max(1, ...d.serie14.map((x) => x.total));
              return (
                <li
                  key={s.dia}
                  className="recrut__colunas-item"
                  aria-label={`${diaMesCurto(s.dia)}: ${candidatos(s.total)}`}
                >
                  <span
                    className="recrut__colunas-valor"
                    style={{ height: `${(s.total / maior) * 100}%` }}
                  />
                  <span className="recrut__colunas-dia" aria-hidden="true">
                    {diaMesCurto(s.dia)}
                  </span>
                </li>
              );
            })}
          </ol>
        </section>

        <section className="recrut__secao" aria-labelledby="ind-funil">
          <h2 id="ind-funil">Funil</h2>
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
                  <th scope="row">{NOME_DA_ETAPA[f.etapa]}</th>
                  <td>{f.chegaram}</td>
                  <td>{pct(f.seguiram)}</td>
                  <td>{diasOuTraco(f.diasMedios)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="recrut__secao" aria-labelledby="ind-onde">
          <h2 id="ind-onde">Onde estão agora</h2>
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
            ).map((e) => ({ rotulo: NOME_DA_ETAPA[e], valor: d.ondeEstao[e] }))}
          />
        </section>

        <section className="recrut__secao" aria-labelledby="ind-tempo">
          <h2 id="ind-tempo">Tempo da vaga</h2>
          <dl className="recrut__dl">
            <dt>Aberta há</dt>
            <dd>{diasOuTraco(tempo.dias)}</dd>
            <dt>Média da empresa</dt>
            <dd>{diasOuTraco(tempo.mediaEmpresa)}</dd>
            <dt>Média da área</dt>
            <dd>{diasOuTraco(tempo.mediaArea)}</dd>
            <dt>Mais rápida</dt>
            <dd>{diasOuTraco(tempo.maisRapida)}</dd>
            <dt>Meta</dt>
            <dd>
              {d.meta
                ? d.meta.restantes >= 0
                  ? `${dias(d.meta.metaDias)} · faltam ${dias(d.meta.restantes)}`
                  : `${dias(d.meta.metaDias)} · passou ${dias(-d.meta.restantes)}`
                : "Sem meta"}
            </dd>
          </dl>
          <p className="recrut__mudo">
            As médias consideram as vagas com contratação nos últimos 12 meses.
          </p>
        </section>

        <section className="recrut__secao" aria-labelledby="ind-parados">
          <h2 id="ind-parados">Tempo parado na etapa</h2>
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
              <h3 className="recrut__subtitulo-secao">
                Esperando há mais tempo
              </h3>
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
        </section>

        <section className="recrut__secao" aria-labelledby="ind-exp">
          <h2 id="ind-exp">Experiência dos candidatos</h2>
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
        </section>
      </div>

      <section className="recrut__secao" aria-labelledby="ind-reprov">
        <h2 id="ind-reprov">Reprovações</h2>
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
      </section>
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

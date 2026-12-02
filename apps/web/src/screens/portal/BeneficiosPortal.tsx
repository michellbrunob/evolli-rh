/**
 * T224 — Benefícios (D5): os benefícios da própria pessoa no mês escolhido,
 * o quanto é descontado do salário e o quanto a empresa investe; cada um
 * abre o detalhe mês a mês (últimos 12 meses). Só leitura: valores e regras
 * são do RH. Valores em centavos.
 */
import { useId, useState } from "react";
import {
  listarBeneficios,
  obterBeneficio,
  type BeneficiosDoPortal,
} from "../../api/portalClient";
import { Button, StatusBadge } from "../../components";
import {
  diaCivilDeHoje,
  formatarCompetenciaAbreviada,
  formatarCompetenciaPorExtenso,
  formatarDiaCivil,
} from "../../format/data";
import { formatarCentavos } from "../../format/moeda";
import { plural } from "../../format/plural";
import { ListaDeEscolha } from "../../ui";
import {
  IconeAvancar,
  IconeBeneficios,
  IconeInformacao,
  IconeVoltar,
} from "../../ui/icones";
import { CATEGORIAS } from "../beneficios/textosDosBeneficios";
import { somarMes } from "./CalendarioPortal";
import {
  CabecalhoDaTela,
  Carregando,
  Cartao,
  FalhaAoCarregar,
  useCarga,
} from "./componentesDoPortal";
import { usePortal } from "./contextoDoPortal";
import "./BeneficiosPortal.css";

type Beneficio = BeneficiosDoPortal["beneficios"][number];

const ROTULO_DA_SITUACAO = {
  ativo: { rotulo: "Ativo", variante: "success" },
  pausado: { rotulo: "Pausado", variante: "warning" },
  encerrado: { rotulo: "Encerrado", variante: "neutral" },
} as const;

function nomeDaCategoria(categoria: string): string {
  return CATEGORIAS[categoria as keyof typeof CATEGORIAS]?.curta ?? "Benefício";
}

export function resumoDosBeneficios(lista: readonly Beneficio[]) {
  return {
    desconto: lista.reduce((s, b) => s + b.desconto, 0),
    empresa: lista.reduce((s, b) => s + b.empresa, 0),
    ativos: lista.filter((b) => b.situacao === "ativo").length,
    total: lista.length,
  };
}

/** "há 3 meses", "há 1 ano" — meses completos entre `desde` e `hoje`. */
export function haQuanto(desde: string, hoje: string): string {
  const [a1, m1, d1] = desde.split("-").map(Number) as [number, number, number];
  const [a2, m2, d2] = hoje.split("-").map(Number) as [number, number, number];
  let meses = (a2 - a1) * 12 + (m2 - m1);
  if (d2 < d1) meses -= 1;
  if (meses < 1) return "há menos de um mês";
  if (meses < 12) return `há ${plural(meses, "mês", "meses")}`;
  return `há ${plural(Math.floor(meses / 12), "ano", "anos")}`;
}

/** Cores da barra empilhada: as do gráfico do sistema, em rodízio. */
const CORES = 8;

/** As 12 competências até a de hoje, da mais nova para a mais antiga. */
export function competenciasRecentes(hoje: string): string[] {
  const atual = hoje.slice(0, 7);
  return Array.from({ length: 12 }, (_, i) => somarMes(atual, -i));
}

export function BeneficiosPortal() {
  const { celular } = usePortal();
  const atual = diaCivilDeHoje().slice(0, 7);
  const [competencia, setCompetencia] = useState(atual);
  const [aberto, setAberto] = useState<string | null>(null);
  const seletorId = useId();
  const { dados, estado, recarregar } = useCarga(
    () => listarBeneficios(competencia),
    competencia,
  );

  if (aberto) {
    return (
      <DetalheDoBeneficio
        id={aberto}
        competencia={competencia}
        onVoltar={() => setAberto(null)}
      />
    );
  }

  const lista = dados?.beneficios ?? [];
  const resumo = resumoDosBeneficios(lista);

  return (
    <div className="portal-beneficios">
      <CabecalhoDaTela
        tela="beneficios"
        subtitulo="Os benefícios que você tem e o desconto de cada mês."
        acoes={
          <div className="portal-beneficios__competencia">
            <label id={`${seletorId}-rotulo`} htmlFor={seletorId}>
              Competência
            </label>
            <ListaDeEscolha
              id={seletorId}
              aria-labelledby={`${seletorId}-rotulo`}
              valor={competencia}
              onMudar={setCompetencia}
              opcoes={competenciasRecentes(diaCivilDeHoje()).map((c) => ({
                valor: c,
                rotulo: formatarCompetenciaAbreviada(c),
              }))}
            />
          </div>
        }
      />
      {estado === "falha" && !dados ? (
        <FalhaAoCarregar onTentar={recarregar} />
      ) : !dados || dados.competencia !== competencia ? (
        <Carregando />
      ) : lista.length === 0 ? (
        <Cartao>
          <div className="portal-vazio">
            <IconeBeneficios tamanho={32} />
            <p className="portal-vazio__titulo">Nenhum benefício neste mês</p>
            <p>Quando o RH incluir você em um benefício, ele aparece aqui.</p>
          </div>
        </Cartao>
      ) : (
        <>
          {/* Um cartão-resumo: os 3 valores e a barra do mês. */}
          <Cartao
            titulo="Resumo do mês"
            rotuloId="portal-beneficios-resumo"
            className="portal-beneficios__resumo"
          >
            <dl className="portal-beneficios__valores">
              <div>
                <dt>
                  Descontado do seu salário em{" "}
                  {formatarCompetenciaAbreviada(competencia)}
                </dt>
                <dd>{formatarCentavos(resumo.desconto)}</dd>
              </div>
              <div>
                <dt>Benefícios ativos</dt>
                <dd>
                  {resumo.ativos} de {resumo.total}
                </dd>
              </div>
              <div>
                <dt>A empresa investe por mês</dt>
                <dd className="portal-beneficios__empresa">
                  {formatarCentavos(resumo.empresa)}
                </dd>
              </div>
            </dl>
            <BarraEmpilhada lista={lista} />
          </Cartao>
          <Cartao
            titulo={plural(lista.length, "benefício", "benefícios")}
            rotuloId="portal-beneficios-lista"
          >
            {celular ? (
              <p className="portal-beneficios__dica">
                Toque em um benefício para ver o histórico mês a mês.
              </p>
            ) : null}
            <ul
              className={celular ? "portal-lista" : "portal-beneficios__grade"}
            >
              {lista.map((b) => {
                const s = ROTULO_DA_SITUACAO[b.situacao];
                if (celular) {
                  return (
                    <li key={b.id} className="portal-beneficios__linha-item">
                      <button
                        type="button"
                        className="portal-beneficios__linha"
                        onClick={() => setAberto(b.id)}
                      >
                        <span
                          className="portal-icone-quadro"
                          aria-hidden="true"
                        >
                          <IconeBeneficios tamanho={20} />
                        </span>
                        <span className="portal-lista__texto">
                          <span className="portal-lista__titulo">{b.nome}</span>
                          <span className="portal-lista__sub">
                            {s.rotulo} · Seu desconto{" "}
                            {formatarCentavos(b.desconto)}/mês
                          </span>
                        </span>
                        <IconeAvancar tamanho={18} />
                      </button>
                    </li>
                  );
                }
                return (
                  <li key={b.id} className="portal-beneficios__cartao">
                    <span className="portal-beneficios__cartao-topo">
                      <span className="portal-icone-quadro" aria-hidden="true">
                        <IconeBeneficios tamanho={20} />
                      </span>
                      <StatusBadge variant={s.variante}>{s.rotulo}</StatusBadge>
                    </span>
                    <span className="portal-lista__texto">
                      <p className="portal-lista__titulo">{b.nome}</p>
                      <p className="portal-lista__sub">
                        {nomeDaCategoria(b.categoria)} · ref.{" "}
                        {formatarCompetenciaAbreviada(competencia)}
                      </p>
                    </span>
                    <p className="portal-beneficios__desconto">
                      <span>Seu desconto</span>
                      <strong>{formatarCentavos(b.desconto)}/mês</strong>
                    </p>
                    <span className="portal-beneficios__acoes">
                      <Button
                        type="button"
                        variant="subtle"
                        aria-label={`Ver detalhes de ${b.nome}`}
                        onClick={() => setAberto(b.id)}
                      >
                        Ver detalhes
                        <IconeAvancar tamanho={16} />
                      </Button>
                    </span>
                  </li>
                );
              })}
            </ul>
          </Cartao>
        </>
      )}
      <p className="portal-faixa">
        <IconeInformacao tamanho={18} />
        Valores e regras são definidos pelo RH. Para incluir um dependente ou
        tirar uma dúvida, fale com o RH.
      </p>
    </div>
  );
}

function DetalheDoBeneficio({
  id,
  competencia,
  onVoltar,
}: {
  readonly id: string;
  readonly competencia: string;
  readonly onVoltar: () => void;
}) {
  const { dados, estado, recarregar } = useCarga(
    () => obterBeneficio(id, competencia),
    `${id}:${competencia}`,
  );
  const meses = dados ? [...dados.meses].reverse() : [];
  const atual = dados?.meses.find((m) => m.competencia === competencia) ?? null;
  const ano = competencia.slice(0, 4);
  const doAno = dados?.meses.filter((m) => m.competencia.startsWith(ano)) ?? [];
  const pagoNoAno = doAno.reduce((s, m) => s + m.desconto, 0);
  return (
    <div className="portal-beneficios">
      <Button type="button" variant="subtle" onClick={onVoltar}>
        <IconeVoltar tamanho={16} />
        Voltar para benefícios
      </Button>
      <CabecalhoDaTela
        tela="beneficios"
        titulo={dados?.nome ?? "Benefício"}
        subtitulo={
          dados ? (
            <>
              {nomeDaCategoria(dados.categoria)}{" "}
              <StatusBadge
                variant={ROTULO_DA_SITUACAO[dados.situacao].variante}
              >
                {ROTULO_DA_SITUACAO[dados.situacao].rotulo}
              </StatusBadge>
            </>
          ) : undefined
        }
      />
      {estado === "falha" && !dados ? (
        <FalhaAoCarregar onTentar={recarregar} />
      ) : !dados ? (
        <Carregando />
      ) : (
        <>
          <div className="portal-indicadores">
            <div className="portal-indicador">
              <p className="portal-indicador__rotulo">Seu desconto por mês</p>
              <p className="portal-indicador__valor">
                {atual ? formatarCentavos(atual.desconto) : "—"}
              </p>
            </div>
            <div className="portal-indicador">
              <p className="portal-indicador__rotulo">
                Pago pela empresa por mês
              </p>
              <p className="portal-indicador__valor portal-beneficios__empresa">
                {atual ? formatarCentavos(atual.empresa) : "—"}
              </p>
            </div>
            <div className="portal-indicador">
              <p className="portal-indicador__rotulo">Você tem desde</p>
              <p className="portal-indicador__valor">
                {formatarDiaCivil(dados.desde)}
              </p>
              <p className="portal-indicador__nota">
                {haQuanto(dados.desde, diaCivilDeHoje())}
              </p>
            </div>
          </div>
          <div className="portal-grade">
            <Cartao titulo="Mês a mês" rotuloId="portal-beneficio-meses">
              {meses.length === 0 ? (
                <p className="portal-beneficios__vazio">
                  Sem valores nos últimos 12 meses.
                </p>
              ) : (
                <table className="portal-beneficios__tabela">
                  <thead>
                    <tr>
                      <th scope="col">Competência</th>
                      <th scope="col">Seu desconto</th>
                      <th scope="col">Empresa</th>
                    </tr>
                  </thead>
                  <tbody>
                    {meses.map((m) => (
                      <tr key={m.competencia}>
                        <th scope="row">
                          {formatarCompetenciaAbreviada(m.competencia)}
                          {m.competencia === competencia ? (
                            <StatusBadge
                              variant="info"
                              className="portal-beneficios__atual"
                            >
                              Atual
                            </StatusBadge>
                          ) : null}
                        </th>
                        <td>{formatarCentavos(m.desconto)}</td>
                        <td>{formatarCentavos(m.empresa)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Cartao>
            <Cartao titulo={`Em ${ano}`} rotuloId="portal-beneficio-ano">
              <dl className="portal-pares">
                <div>
                  <dt>Você pagou</dt>
                  <dd>{formatarCentavos(pagoNoAno)}</dd>
                </div>
                <div>
                  <dt>Média mensal</dt>
                  <dd>
                    {doAno.length > 0
                      ? formatarCentavos(Math.round(pagoNoAno / doAno.length))
                      : "—"}
                  </dd>
                </div>
                <div>
                  <dt>Meses com o benefício</dt>
                  <dd>{plural(doAno.length, "mês", "meses")}</dd>
                </div>
              </dl>
              <p className="portal-beneficios__nota">
                Até {formatarCompetenciaPorExtenso(competencia)}.
              </p>
            </Cartao>
          </div>
        </>
      )}
    </div>
  );
}

/** A composição do mês: uma barra com um trecho por benefício e a legenda. */
function BarraEmpilhada({ lista }: { readonly lista: readonly Beneficio[] }) {
  const total = lista.reduce((t, b) => t + Math.max(0, b.valor), 0);
  if (total <= 0) return null;
  return (
    <div className="portal-beneficios__composicao">
      <p className="portal-beneficios__composicao-titulo">Composição do mês</p>
      <div className="portal-beneficios__barra" aria-hidden="true">
        {lista.map((b, i) =>
          b.valor > 0 ? (
            <span
              key={b.id}
              className={`portal-beneficios__trecho portal-beneficios__trecho--${(i % CORES) + 1}`}
              style={{ flexGrow: b.valor }}
            />
          ) : null,
        )}
      </div>
      <ul className="portal-beneficios__legenda" aria-label="Composição do mês">
        {lista.map((b, i) => (
          <li key={b.id}>
            <span
              className={`portal-beneficios__marca portal-beneficios__trecho--${(i % CORES) + 1}`}
              aria-hidden="true"
            />
            <span className="portal-beneficios__legenda-nome">{b.nome}</span>
            {/* O desconto da pessoa (o valor total fica no detalhe). */}
            <span className="portal-beneficios__legenda-valor">
              {formatarCentavos(b.desconto)}
              <span className="portal-so-leitor"> de desconto</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

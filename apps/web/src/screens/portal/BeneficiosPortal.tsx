/**
 * T224 — Benefícios (D5): os benefícios da própria pessoa no mês escolhido,
 * o quanto é descontado do salário e o quanto a empresa investe; cada um
 * abre o detalhe mês a mês (últimos 12 meses). Só leitura: valores e regras
 * são do RH. Valores em centavos.
 */
import { useEffect, useId, useState } from "react";
import {
  listarBeneficios,
  obterBeneficio,
  type BeneficiosDoPortal,
} from "../../api/portalClient";
import { Button, StatusBadge } from "../../components";
import {
  diaCivilDeHoje,
  formatarCompetenciaPorExtenso,
  formatarDiaCivil,
} from "../../format/data";
import { formatarCentavos } from "../../format/moeda";
import { plural } from "../../format/plural";
import { ListaDeEscolha } from "../../ui";
import {
  IconeAvancar,
  IconeBeneficios,
  IconeCalendario,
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
  VazioDoPortal,
} from "./componentesDoPortal";
import { usePortal } from "./contextoDoPortal";
import { beneficioDaRota, rotaDaTela, rotaDoBeneficio } from "./telasDoPortal";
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

/** P-24 — a competência como "12/2026". */
export function competenciaNumerica(competencia: string): string {
  return `${competencia.slice(5, 7)}/${competencia.slice(0, 4)}`;
}

/** O valor em reais com o "R$" à parte (o número grande, o símbolo menor). */
function ValorGrande({ centavos }: { readonly centavos: number }) {
  const texto = formatarCentavos(centavos);
  const numero = texto.replace(/^R\$\s?/, "");
  return (
    <>
      <span className="portal-beneficios__moeda">R$ </span>
      <span className="portal-beneficios__numero">{numero}</span>
    </>
  );
}

/** Troca o endereço (o detalhe tem rota própria; Voltar do navegador volta). */
function irPara(rota: string) {
  if (window.location.hash === rota) return;
  window.history.pushState(
    window.history.state,
    "",
    `${window.location.pathname}${window.location.search}${rota}`,
  );
}

/** Cores da barra empilhada: as do gráfico do sistema, em rodízio. */
const CORES = 8;

/** As 12 competências até a de hoje, da mais nova para a mais antiga. */
export function competenciasRecentes(hoje: string): string[] {
  const atual = hoje.slice(0, 7);
  return Array.from({ length: 12 }, (_, i) => somarMes(atual, -i));
}

export function BeneficiosPortal() {
  const { celular, perfil } = usePortal();
  const atual = diaCivilDeHoje().slice(0, 7);
  const [competencia, setCompetencia] = useState(atual);
  // P-26 — o detalhe vem do endereço (`#/portal/beneficios/<id>`).
  const [aberto, setAberto] = useState<string | null>(() =>
    beneficioDaRota(window.location.hash),
  );
  useEffect(() => {
    const aoMudar = () => setAberto(beneficioDaRota(window.location.hash));
    window.addEventListener("popstate", aoMudar);
    window.addEventListener("hashchange", aoMudar);
    return () => {
      window.removeEventListener("popstate", aoMudar);
      window.removeEventListener("hashchange", aoMudar);
    };
  }, []);
  const abrir = (id: string | null) => {
    irPara(id ? rotaDoBeneficio(id) : rotaDaTela("beneficios"));
    setAberto(id);
  };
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
        onVoltar={() => abrir(null)}
      />
    );
  }

  const lista = dados?.beneficios ?? [];
  const resumo = resumoDosBeneficios(lista);

  return (
    <div className="portal-beneficios">
      <CabecalhoDaTela
        tela="beneficios"
        subtitulo={`Tudo o que ${perfil.empresa.nome} oferece para você e a sua família.`}
        acoes={
          <div className="portal-beneficios__competencia">
            <label id={`${seletorId}-rotulo`} htmlFor={seletorId}>
              <IconeCalendario tamanho={16} />
              Competência
            </label>
            <ListaDeEscolha
              id={seletorId}
              aria-labelledby={`${seletorId}-rotulo`}
              valor={competencia}
              onMudar={setCompetencia}
              opcoes={competenciasRecentes(diaCivilDeHoje()).map((c) => ({
                valor: c,
                rotulo: competenciaNumerica(c),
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
          <VazioDoPortal
            icone={<IconeBeneficios tamanho={24} />}
            titulo="Nenhum benefício neste mês"
            texto="Quando o RH incluir você em um benefício, ele aparece aqui."
          />
        </Cartao>
      ) : (
        <>
          {/* P-24 — um cartão-resumo sem título: os 3 valores e a barra. */}
          <section
            className="portal-cartao portal-beneficios__resumo"
            aria-label="Resumo do mês"
          >
            <dl className="portal-beneficios__valores">
              <div>
                <dt>
                  Descontado do seu salário em{" "}
                  {competenciaNumerica(competencia)}
                </dt>
                <dd>
                  <ValorGrande centavos={resumo.desconto} />
                </dd>
              </div>
              <div>
                <dt>Benefícios ativos</dt>
                <dd>
                  <span className="portal-beneficios__numero">
                    {resumo.ativos}
                  </span>{" "}
                  <span className="portal-beneficios__de">
                    de {resumo.total}
                  </span>
                </dd>
              </div>
              <div>
                <dt>A empresa investe por mês</dt>
                <dd className="portal-beneficios__empresa">
                  <ValorGrande centavos={resumo.empresa} />
                </dd>
              </div>
            </dl>
            <BarraEmpilhada lista={lista} />
          </section>
          {celular ? (
            <Cartao>
              <p className="portal-beneficios__dica">
                Toque em um benefício para ver o histórico mês a mês.
              </p>
              <ul className="portal-lista">
                {lista.map((b) => {
                  const s = ROTULO_DA_SITUACAO[b.situacao];
                  return (
                    <li key={b.id} className="portal-beneficios__linha-item">
                      <button
                        type="button"
                        className="portal-beneficios__linha"
                        onClick={() => abrir(b.id)}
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
                })}
              </ul>
            </Cartao>
          ) : (
            // P-25 — grade de 2 colunas, direto na página.
            <ul
              className="portal-beneficios__grade"
              aria-label={plural(lista.length, "benefício", "benefícios")}
            >
              {lista.map((b) => {
                const s = ROTULO_DA_SITUACAO[b.situacao];
                return (
                  <li key={b.id} className="portal-beneficios__cartao">
                    <div className="portal-beneficios__cartao-corpo">
                      <span className="portal-icone-quadro" aria-hidden="true">
                        <IconeBeneficios tamanho={20} />
                      </span>
                      <span className="portal-lista__texto">
                        <p className="portal-lista__titulo">{b.nome}</p>
                        <p className="portal-lista__sub">
                          {nomeDaCategoria(b.categoria)} · ref.{" "}
                          {competenciaNumerica(competencia)}
                        </p>
                      </span>
                      <StatusBadge variant={s.variante}>{s.rotulo}</StatusBadge>
                    </div>
                    <div className="portal-beneficios__rodape">
                      <p className="portal-beneficios__desconto">
                        <span>Seu desconto</span>
                        <strong>{formatarCentavos(b.desconto)}</strong>
                        <span>/mês</span>
                      </p>
                      <Button
                        type="button"
                        variant="secondary"
                        aria-label={`Ver detalhes de ${b.nome}`}
                        onClick={() => abrir(b.id)}
                      >
                        Ver detalhes
                        <IconeAvancar tamanho={16} />
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
      <p className="portal-faixa">
        <IconeInformacao tamanho={18} />
        Valores e regras são definidos pelo RH da sua empresa. Para incluir um
        dependente em um benefício, fale com o RH.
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
      <div className="portal-beneficios__detalhe-topo">
        <span
          className="portal-icone-quadro portal-beneficios__detalhe-icone"
          aria-hidden="true"
        >
          <IconeBeneficios tamanho={32} />
        </span>
        <CabecalhoDaTela
          tela="beneficios"
          titulo={dados?.nome ?? "Benefício"}
          subtitulo={
            dados ? (
              <span className="portal-beneficios__selos">
                <StatusBadge
                  variant={ROTULO_DA_SITUACAO[dados.situacao].variante}
                >
                  {ROTULO_DA_SITUACAO[dados.situacao].rotulo}
                </StatusBadge>
                <span className="portal-beneficios__categoria">
                  {nomeDaCategoria(dados.categoria)}
                </span>
              </span>
            ) : undefined
          }
        />
      </div>
      {estado === "falha" && !dados ? (
        <FalhaAoCarregar onTentar={recarregar} />
      ) : !dados ? (
        <Carregando />
      ) : (
        <>
          {/* P-26 — um cartão com 3 colunas e filetes. */}
          <Cartao className="portal-beneficios__numeros">
            <dl className="portal-beneficios__colunas">
              <div>
                <dt>Seu desconto</dt>
                <dd>{atual ? formatarCentavos(atual.desconto) : "—"}</dd>
                <dd className="portal-beneficios__nota-curta">por mês</dd>
              </div>
              <div>
                <dt>Pago pela empresa</dt>
                <dd className="portal-beneficios__empresa">
                  {atual ? formatarCentavos(atual.empresa) : "—"}
                </dd>
                <dd className="portal-beneficios__nota-curta">por mês</dd>
              </div>
              <div>
                <dt>Disponível desde</dt>
                <dd>{formatarDiaCivil(dados.desde)}</dd>
                <dd className="portal-beneficios__nota-curta">
                  {haQuanto(dados.desde, diaCivilDeHoje())}
                </dd>
              </div>
            </dl>
          </Cartao>
          <div className="portal-grade">
            <Cartao titulo="Mês a mês" rotuloId="portal-beneficio-meses">
              <p className="portal-beneficios__subtitulo">
                Valores descontados na folha de cada competência
              </p>
              {meses.length === 0 ? (
                <p className="portal-beneficios__vazio">
                  Sem valores nos últimos 12 meses.
                </p>
              ) : (
                <table className="portal-beneficios__tabela">
                  <thead>
                    <tr>
                      <th scope="col">Competência</th>
                      <th scope="col" className="portal-beneficios__num">
                        Seu desconto
                      </th>
                      <th scope="col" className="portal-beneficios__num">
                        Empresa
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {meses.map((m) => (
                      <tr key={m.competencia}>
                        <th scope="row">
                          {formatarCompetenciaPorExtenso(m.competencia)}
                          {m.competencia === competencia ? (
                            <StatusBadge
                              variant="info"
                              className="portal-beneficios__atual"
                            >
                              Atual
                            </StatusBadge>
                          ) : null}
                        </th>
                        <td className="portal-beneficios__num">
                          {formatarCentavos(m.desconto)}
                        </td>
                        <td className="portal-beneficios__num">
                          {formatarCentavos(m.empresa)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Cartao>
            <Cartao titulo={`Em ${ano}`} rotuloId="portal-beneficio-ano">
              <dl className="portal-beneficios__ano">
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
            <strong className="portal-beneficios__legenda-valor">
              {formatarCentavos(b.desconto)}
              <span className="portal-so-leitor"> de desconto</span>
            </strong>
          </li>
        ))}
      </ul>
    </div>
  );
}

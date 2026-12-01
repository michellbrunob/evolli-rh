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

/** As 12 competências até a de hoje, da mais nova para a mais antiga. */
export function competenciasRecentes(hoje: string): string[] {
  const atual = hoje.slice(0, 7);
  return Array.from({ length: 12 }, (_, i) => somarMes(atual, -i));
}

export function BeneficiosPortal() {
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
          <div className="portal-indicadores">
            <div className="portal-indicador">
              <p className="portal-indicador__rotulo">
                Descontado do seu salário em{" "}
                {formatarCompetenciaAbreviada(competencia)}
              </p>
              <p className="portal-indicador__valor">
                {formatarCentavos(resumo.desconto)}
              </p>
            </div>
            <div className="portal-indicador">
              <p className="portal-indicador__rotulo">Benefícios ativos</p>
              <p className="portal-indicador__valor">
                {resumo.ativos} de {resumo.total}
              </p>
            </div>
            <div className="portal-indicador">
              <p className="portal-indicador__rotulo">
                A empresa investe por mês
              </p>
              <p className="portal-indicador__valor portal-beneficios__empresa">
                {formatarCentavos(resumo.empresa)}
              </p>
            </div>
          </div>
          <Cartao
            titulo={plural(lista.length, "benefício", "benefícios")}
            rotuloId="portal-beneficios-lista"
          >
            <ul className="portal-lista">
              {lista.map((b) => {
                const s = ROTULO_DA_SITUACAO[b.situacao];
                return (
                  <li
                    key={b.id}
                    className="portal-lista__item portal-beneficios__item"
                  >
                    <span className="portal-icone-quadro" aria-hidden="true">
                      <IconeBeneficios tamanho={20} />
                    </span>
                    <span className="portal-lista__texto">
                      <p className="portal-lista__titulo">{b.nome}</p>
                      <p className="portal-lista__sub">
                        {nomeDaCategoria(b.categoria)} · ref.{" "}
                        {formatarCompetenciaAbreviada(competencia)}
                      </p>
                      <p className="portal-lista__sub">
                        Seu desconto {formatarCentavos(b.desconto)}/mês
                      </p>
                    </span>
                    <span className="portal-beneficios__acoes">
                      <StatusBadge variant={s.variante}>{s.rotulo}</StatusBadge>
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

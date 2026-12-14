/**
 * T258 — módulo Folha de Pagamento (Remuneração › Folha de Pagamento),
 * docs/decisions/t258-folha-de-pagamento.md.
 *
 * Quatro páginas, pelo endereço (`rotasDaFolha.ts`): as competências do ano,
 * a folha da competência, a prévia individual e a configuração. Os valores
 * vêm do cadastro (linha do tempo salarial), de Benefícios e do que a
 * equipe lança; o Evolli não calcula INSS, IRRF nem FGTS e não transmite
 * nada. RH e DP operam; o servidor decide cada requisição.
 */
import { useCallback, useEffect, useState } from "react";
import {
  type ClienteDaFolha,
  type ConfiguracaoDaFolha,
  type MesDoAno,
  folhaClient,
} from "../../api/folhaClient";
import { Button, StatusBadge } from "../../components";
import {
  formatarCompetenciaPorExtenso,
  formatarDiaCivil,
} from "../../format/data";
import { formatarCentavos } from "../../format/moeda";
import { AvisoFlutuante, type ConteudoDoAviso } from "../../ui/AvisoFlutuante";
import {
  IconeAvancar,
  IconeConfiguracoes,
  IconeFolha,
  IconeInformacao,
  IconeVoltar,
} from "../../ui/icones";
import { Esqueleto } from "../../ui/movimento";
import { ConfiguracaoDaFolhaTela } from "./ConfiguracaoDaFolhaTela";
import { FolhaDaCompetenciaTela } from "./FolhaDaCompetenciaTela";
import { PreviaDaPessoaTela } from "./PreviaDaPessoaTela";
import {
  type RotaDaFolha,
  fragmentoDaRotaDaFolha,
  rotaDaFolhaDoFragmento,
} from "./rotasDaFolha";
import {
  FOLHA_TITULO_ID,
  RESPONSAVEL_DA_FOLHA,
  SITUACAO_DA_FOLHA,
  mensagemDoErro,
} from "./textosDaFolha";
import "./Folha.css";

export { FOLHA_TITULO_ID };

/** O mês corrente (AAAA-MM) no fuso de negócio. */
function competenciaDeHoje(agora: Date = new Date()): string {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(agora);
  const ano = partes.find((p) => p.type === "year")?.value ?? "2026";
  const mes = partes.find((p) => p.type === "month")?.value ?? "01";
  return `${ano}-${mes}`;
}

function proximaCompetencia(c: string): string {
  const [a = 0, m = 1] = c.split("-").map(Number);
  return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, "0")}`;
}

export function FolhaModulo({
  cliente = folhaClient,
  onAbrirFicha,
  hoje = competenciaDeHoje(),
}: {
  readonly cliente?: ClienteDaFolha;
  readonly onAbrirFicha: (colaboradorId: string) => void;
  /** Para testes: a competência de hoje. */
  readonly hoje?: string;
}) {
  const [rota, setRota] = useState<RotaDaFolha>(
    () =>
      rotaDaFolhaDoFragmento(window.location.hash) ?? {
        tela: "ano",
        ano: null,
      },
  );
  const [aviso, setAviso] = useState<ConteudoDoAviso | null>(null);

  useEffect(() => {
    const aoMudar = () => {
      const r = rotaDaFolhaDoFragmento(window.location.hash);
      if (r) setRota(r);
    };
    window.addEventListener("hashchange", aoMudar);
    return () => window.removeEventListener("hashchange", aoMudar);
  }, []);

  const irPara = useCallback((r: RotaDaFolha) => {
    setRota(r);
    const fragmento = fragmentoDaRotaDaFolha(r);
    if (window.location.hash !== fragmento) window.location.hash = fragmento;
    // Página nova: do começo (sem animação).
    document.documentElement.scrollTop = 0;
  }, []);

  const avisar = useCallback(
    (titulo: string, tom: "sucesso" | "erro" = "sucesso", texto?: string) =>
      setAviso({
        id: Date.now(),
        titulo,
        tom,
        ...(texto ? { texto } : {}),
      }),
    [],
  );

  let pagina;
  if (rota.tela === "configuracao") {
    pagina = (
      <ConfiguracaoDaFolhaTela
        cliente={cliente}
        onVoltar={() => irPara({ tela: "ano", ano: null })}
        onAviso={avisar}
      />
    );
  } else if (rota.tela === "folha") {
    pagina = (
      <FolhaDaCompetenciaTela
        key={rota.folhaId}
        cliente={cliente}
        folhaId={rota.folhaId}
        onVoltar={(ano) => irPara({ tela: "ano", ano })}
        onAbrirPessoa={(folhaPessoaId) =>
          irPara({ tela: "pessoa", folhaId: rota.folhaId, folhaPessoaId })
        }
        onAviso={avisar}
      />
    );
  } else if (rota.tela === "pessoa") {
    pagina = (
      <PreviaDaPessoaTela
        key={rota.folhaPessoaId}
        cliente={cliente}
        folhaId={rota.folhaId}
        folhaPessoaId={rota.folhaPessoaId}
        onVoltar={() => irPara({ tela: "folha", folhaId: rota.folhaId })}
        onAbrirPessoa={(folhaPessoaId) =>
          irPara({ tela: "pessoa", folhaId: rota.folhaId, folhaPessoaId })
        }
        onAbrirFicha={onAbrirFicha}
        onAviso={avisar}
      />
    );
  } else {
    pagina = (
      <AnoDaFolha
        key={rota.ano ?? "atual"}
        cliente={cliente}
        ano={rota.ano ?? Number(hoje.slice(0, 4))}
        hoje={hoje}
        onAno={(ano) => irPara({ tela: "ano", ano })}
        onAbrir={(folhaId) => irPara({ tela: "folha", folhaId })}
        onConfigurar={() => irPara({ tela: "configuracao" })}
        onAviso={avisar}
      />
    );
  }

  return (
    <>
      {pagina}
      <AvisoFlutuante aviso={aviso} onFechar={() => setAviso(null)} />
    </>
  );
}

// --------------------------------------------------------------- o ano

function AnoDaFolha({
  cliente,
  ano,
  hoje,
  onAno,
  onAbrir,
  onConfigurar,
  onAviso,
}: {
  readonly cliente: ClienteDaFolha;
  readonly ano: number;
  readonly hoje: string;
  readonly onAno: (ano: number) => void;
  readonly onAbrir: (folhaId: string) => void;
  readonly onConfigurar: () => void;
  readonly onAviso: (titulo: string, tom?: "sucesso" | "erro") => void;
}) {
  const [meses, setMeses] = useState<readonly MesDoAno[] | null>(null);
  const [config, setConfig] = useState<ConfiguracaoDaFolha | null>(null);
  const [falhou, setFalhou] = useState<string | null>(null);
  const [abrindo, setAbrindo] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    setFalhou(null);
    try {
      const [m, c] = await Promise.all([
        cliente.ano(ano),
        cliente.configuracao(),
      ]);
      setMeses(m);
      setConfig(c);
    } catch (e) {
      setFalhou(mensagemDoErro(e, "Não foi possível carregar a folha."));
    }
  }, [cliente, ano]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const limite = proximaCompetencia(hoje);

  async function abrir(competencia: string) {
    if (abrindo) return;
    setAbrindo(competencia);
    try {
      const r = await cliente.abrir(competencia);
      if (r.criada) {
        onAviso(
          `Folha de ${formatarCompetenciaPorExtenso(competencia)} aberta`,
        );
      }
      onAbrir(r.folhaId);
    } catch (e) {
      onAviso(mensagemDoErro(e, "Não foi possível abrir a folha."), "erro");
      setAbrindo(null);
    }
  }

  return (
    <div className="folha">
      <header className="folha__cabecalho">
        <div className="folha__titulos">
          <h1 id={FOLHA_TITULO_ID} className="folha__titulo" tabIndex={-1}>
            Folha de Pagamento
          </h1>
          <p className="folha__subtitulo">
            Prepare e confira a folha de cada mês com os salários do cadastro,
            os valores de Benefícios e os lançamentos da equipe.
          </p>
        </div>
        <div className="folha__acoes">
          <div className="folha__ano" role="group" aria-label="Ano">
            <Button
              variant="subtle"
              aria-label={`Ano anterior (${ano - 1})`}
              onClick={() => onAno(ano - 1)}
              disabled={ano <= 2000}
            >
              <IconeVoltar tamanho={16} />
            </Button>
            <strong aria-live="polite">{ano}</strong>
            <Button
              variant="subtle"
              aria-label={`Próximo ano (${ano + 1})`}
              onClick={() => onAno(ano + 1)}
              disabled={ano >= Number(limite.slice(0, 4))}
            >
              <IconeAvancar tamanho={16} />
            </Button>
          </div>
          <Button variant="secondary" onClick={onConfigurar}>
            <IconeConfiguracoes tamanho={16} />
            Configurar
          </Button>
        </div>
      </header>

      <p className="folha__nota">
        <IconeInformacao tamanho={16} />
        <span>
          Os valores daqui servem para preparar e conferir a folha. O Evolli não
          calcula INSS, IRRF nem FGTS, não gera a folha oficial e não envia nada
          ao governo, ao banco ou às pessoas.
        </span>
      </p>

      {config && !config.configurada ? (
        <div className="folha__vazio">
          <strong>Antes da primeira folha, diga quem faz a folha</strong>
          <span>
            Informe se é a equipe interna, um escritório de contabilidade ou
            outro sistema, e os dias de fechamento e de pagamento.
          </span>
          <Button onClick={onConfigurar}>
            <IconeConfiguracoes tamanho={16} />
            Configurar a folha
          </Button>
        </div>
      ) : config?.responsavel ? (
        <p className="folha__suave">
          {`Quem faz a folha: ${RESPONSAVEL_DA_FOLHA[config.responsavel].rotulo}${config.responsavelNome ? ` (${config.responsavelNome})` : ""}.`}
        </p>
      ) : null}

      {falhou ? (
        <div className="folha__erro" role="alert">
          <span>{falhou}</span>
          <Button variant="secondary" onClick={() => void carregar()}>
            Tentar novamente
          </Button>
        </div>
      ) : !meses ? (
        <Esqueleto rotulo="Carregando as competências…" linhas={6} />
      ) : (
        <div className="folha__tabela-caixa">
          <table
            className="folha__tabela"
            aria-label={`Competências de ${ano}`}
          >
            <thead>
              <tr>
                <th scope="col">Competência</th>
                <th scope="col">Situação</th>
                <th scope="col" className="folha__valor">
                  Pessoas
                </th>
                <th scope="col" className="folha__valor">
                  Proventos
                </th>
                <th scope="col" className="folha__valor">
                  Descontos
                </th>
                <th scope="col" className="folha__valor">
                  Líquido
                </th>
                <th scope="col">Fecha em</th>
                <th scope="col">Paga em</th>
                <th scope="col">
                  <span className="folha__suave">Ação</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {meses.map((m) => {
                const mes = formatarCompetenciaPorExtenso(m.competencia);
                const nome = mes.charAt(0).toUpperCase() + mes.slice(1);
                const futura = m.competencia > limite;
                return (
                  <tr key={m.competencia}>
                    <th scope="row" style={{ fontWeight: 500 }}>
                      {m.folhaId ? (
                        <button
                          type="button"
                          className="folha__link"
                          onClick={() => onAbrir(m.folhaId!)}
                        >
                          {nome}
                        </button>
                      ) : (
                        nome
                      )}
                    </th>
                    <td>
                      {m.situacao ? (
                        <StatusBadge
                          variant={SITUACAO_DA_FOLHA[m.situacao].tom}
                        >
                          {SITUACAO_DA_FOLHA[m.situacao].rotulo}
                        </StatusBadge>
                      ) : (
                        <span className="folha__suave">Não aberta</span>
                      )}
                    </td>
                    <td className="folha__valor">
                      {m.folhaId ? m.pessoas : "—"}
                    </td>
                    <td className="folha__valor">
                      {m.totais ? formatarCentavos(m.totais.proventos) : "—"}
                    </td>
                    <td className="folha__valor">
                      {m.totais ? formatarCentavos(m.totais.descontos) : "—"}
                    </td>
                    <td className="folha__valor">
                      {m.totais ? formatarCentavos(m.totais.liquido) : "—"}
                    </td>
                    <td>{formatarDiaCivil(m.dataFechamento)}</td>
                    <td>{formatarDiaCivil(m.dataPagamento)}</td>
                    <td>
                      {m.folhaId ? (
                        <Button
                          variant="secondary"
                          aria-label={`Ver a folha de ${mes}`}
                          onClick={() => onAbrir(m.folhaId!)}
                        >
                          Ver
                        </Button>
                      ) : futura ? null : (
                        <Button
                          variant="secondary"
                          aria-label={`Abrir a folha de ${mes}`}
                          aria-busy={abrindo === m.competencia || undefined}
                          disabled={abrindo !== null}
                          onClick={() => void abrir(m.competencia)}
                        >
                          <IconeFolha tamanho={16} />
                          Abrir
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

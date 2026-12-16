/**
 * T258 — configuração da Folha: quem faz a folha, dias de fechamento e de
 * pagamento, o resumo das colunas (a tela própria muda cada uma) e as
 * integrações, que aguardam decisão — nenhuma conectada.
 */
import { useCallback, useEffect, useState } from "react";
import type {
  ClienteDaFolha,
  ColunasDaFolha,
  ConfiguracaoDaFolha,
} from "../../api/folhaClient";
import { useEdicaoEmAndamento } from "../../app/edicoesPendentes";
import { Button, StatusBadge } from "../../components";
import {
  PaginaComSecoes,
  type SecaoDaPagina,
} from "../../components/PaginaComSecoes";
import { IconeConfiguracoes, IconeLink, IconePlanilha } from "../../ui/icones";
import { Esqueleto } from "../../ui/movimento";
import { GRUPOS_DA_COLUNA } from "./colunasDaFolha";
import { Voltar } from "./comunsDaFolha";
import {
  CampoDasObservacoes,
  CamposDasDatas,
  CamposDeQuemFaz,
  type ValoresDeQuemFaz,
  paraSalvar,
  validarQuemFaz,
  valoresDeQuemFaz,
} from "./QuemFazEDatas";
import {
  FOLHA_TITULO_ID,
  INTEGRACOES_DA_FOLHA,
  mensagemDoErro,
} from "./textosDaFolha";

const SECOES: readonly SecaoDaPagina[] = [
  { id: "quem-faz", rotulo: "Quem faz e datas", Icone: IconeConfiguracoes },
  { id: "colunas", rotulo: "Colunas", Icone: IconePlanilha },
  { id: "integracoes", rotulo: "Integrações", Icone: IconeLink },
];

export function ConfiguracaoDaFolhaTela({
  cliente,
  onVoltar,
  onColunas,
  onAviso,
}: {
  readonly cliente: ClienteDaFolha;
  readonly onVoltar: () => void;
  readonly onColunas: () => void;
  readonly onAviso: (titulo: string, tom?: "sucesso" | "erro") => void;
}) {
  const [config, setConfig] = useState<ConfiguracaoDaFolha | null>(null);
  const [colunas, setColunas] = useState<ColunasDaFolha | null>(null);
  const [falhou, setFalhou] = useState<string | null>(null);
  const [valores, setValores] = useState<ValoresDeQuemFaz | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [campos, setCampos] = useState<Readonly<Record<string, string>>>({});

  const alterado =
    config !== null &&
    valores !== null &&
    JSON.stringify(valores) !== JSON.stringify(valoresDeQuemFaz(config));
  useEdicaoEmAndamento("Configuração da folha", {
    pendente: alterado,
    salvando,
  });

  const preencher = (c: ConfiguracaoDaFolha) => {
    setConfig(c);
    setValores(valoresDeQuemFaz(c));
  };

  const carregar = useCallback(async () => {
    setFalhou(null);
    try {
      const [c, r] = await Promise.all([
        cliente.configuracao(),
        cliente.colunas(),
      ]);
      preencher(c);
      setColunas(r);
    } catch (e) {
      setFalhou(mensagemDoErro(e, "Não foi possível carregar a configuração."));
    }
  }, [cliente]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function salvar() {
    if (!valores) return;
    const erros = validarQuemFaz(valores);
    setCampos(erros);
    if (Object.keys(erros).length > 0) return;
    setSalvando(true);
    try {
      const c = await cliente.salvarConfiguracao(paraSalvar(valores));
      preencher(c);
      onAviso("Configuração da folha salva");
    } catch (e) {
      setCampos((e as { campos?: Record<string, string> }).campos ?? {});
      onAviso(mensagemDoErro(e, "Não foi possível salvar."), "erro");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="folha">
      <header className="folha__cabecalho">
        <Voltar rotulo="Folha de Pagamento" onClick={onVoltar} />
        <div className="folha__titulos">
          <h1 id={FOLHA_TITULO_ID} className="folha__titulo" tabIndex={-1}>
            Configurar a folha
          </h1>
          <p className="folha__subtitulo">
            Quem faz a folha, as datas do mês e as colunas usadas nos
            lançamentos.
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
      ) : !config ? (
        <div className="folha__carregando">
          <Esqueleto rotulo="Carregando a configuração…" linhas={6} />
        </div>
      ) : (
        <PaginaComSecoes
          secoes={SECOES}
          prefixo="folha-config"
          rotulo="Seções da configuração"
        >
          <section
            id="folha-config-quem-faz"
            className="folha__secao"
            aria-labelledby="folha-config-quem-faz-titulo"
          >
            <div className="folha__secao-titulo">
              <h2 id="folha-config-quem-faz-titulo" tabIndex={-1}>
                Quem faz e datas
              </h2>
            </div>
            <form
              className="folha__formulario"
              onSubmit={(e) => {
                e.preventDefault();
                void salvar();
              }}
            >
              {valores ? (
                <>
                  <CamposDeQuemFaz
                    valores={valores}
                    onMudar={(v) => setValores({ ...valores, ...v })}
                    erros={campos}
                    disabled={!config.permissoes.editar}
                  />
                  <CamposDasDatas
                    valores={valores}
                    onMudar={setValores}
                    erros={campos}
                    disabled={!config.permissoes.editar}
                  />
                  <CampoDasObservacoes
                    valores={valores}
                    onMudar={(observacao) =>
                      setValores({ ...valores, observacao })
                    }
                    erros={campos}
                    disabled={!config.permissoes.editar}
                  />
                </>
              ) : null}
              <div className="folha__acoes">
                <Button
                  type="submit"
                  aria-busy={salvando || undefined}
                  disabled={salvando || !alterado || !config.permissoes.editar}
                >
                  {salvando ? "Salvando…" : "Salvar"}
                </Button>
              </div>
            </form>
          </section>

          <section
            id="folha-config-colunas"
            className="folha__secao"
            aria-labelledby="folha-config-colunas-titulo"
          >
            <div className="folha__secao-titulo">
              <h2 id="folha-config-colunas-titulo" tabIndex={-1}>
                Colunas
              </h2>
              <Button variant="secondary" onClick={onColunas}>
                <IconePlanilha tamanho={16} />
                {config.permissoes.editar ? "Gerenciar colunas" : "Ver colunas"}
              </Button>
            </div>
            <p className="folha__suave">
              Ganhos, adicionais, descontos e custo da empresa. Salário base,
              INSS e IRRF aparecem sempre.
            </p>
            <ul
              className="folha__lista"
              aria-label="Colunas que aparecem na folha"
            >
              {GRUPOS_DA_COLUNA.map((g) => {
                const doGrupo = (colunas?.colunas ?? []).filter(
                  (c) => c.grupo === g.id,
                );
                const visiveis = doGrupo.filter((c) => c.ativa);
                const escondidas = doGrupo.length - visiveis.length;
                return (
                  <li key={g.id}>
                    <span className="folha__item">
                      <strong>{g.rotulo}</strong>
                      <span className="folha__suave">
                        {visiveis.length > 0
                          ? visiveis.map((c) => c.nome).join(", ")
                          : "Nenhuma coluna aparece."}
                      </span>
                    </span>
                    {escondidas > 0 ? (
                      <StatusBadge>
                        {escondidas === 1
                          ? "1 escondida"
                          : `${escondidas} escondidas`}
                      </StatusBadge>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>

          <section
            id="folha-config-integracoes"
            className="folha__secao"
            aria-labelledby="folha-config-integracoes-titulo"
          >
            <div className="folha__secao-titulo">
              <h2 id="folha-config-integracoes-titulo" tabIndex={-1}>
                Integrações
              </h2>
            </div>
            <ul className="folha__lista" aria-label="Integrações da folha">
              {config.integracoes.map((i) => (
                <li key={i.id}>
                  <span className="folha__item">
                    <strong>{INTEGRACOES_DA_FOLHA[i.id].rotulo}</strong>
                    <span className="folha__suave">
                      {INTEGRACOES_DA_FOLHA[i.id].texto}
                    </span>
                  </span>
                  <StatusBadge>Não conectada · aguardando decisão</StatusBadge>
                </li>
              ))}
            </ul>
          </section>
        </PaginaComSecoes>
      )}
    </div>
  );
}

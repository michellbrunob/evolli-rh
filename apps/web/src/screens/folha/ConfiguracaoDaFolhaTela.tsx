/**
 * T258 — configuração da Folha: quem faz a folha, dias de fechamento e de
 * pagamento, rubricas (as do sistema e as da empresa) e as integrações,
 * que aguardam decisão — nenhuma conectada.
 */
import { useCallback, useEffect, useId, useState } from "react";
import type {
  ClienteDaFolha,
  ConfiguracaoDaFolha,
  NaturezaDaRubrica,
  ResponsavelDaFolha,
  RubricaDaFolha,
} from "../../api/folhaClient";
import { Button, FormField, Modal, StatusBadge } from "../../components";
import {
  PaginaComSecoes,
  type SecaoDaPagina,
} from "../../components/PaginaComSecoes";
import {
  IconeConfiguracoes,
  IconeLink,
  IconeMais,
  IconePlanilha,
} from "../../ui/icones";
import { Esqueleto } from "../../ui/movimento";
import { Voltar } from "./comunsDaFolha";
import {
  FOLHA_TITULO_ID,
  INTEGRACOES_DA_FOLHA,
  LIMITES_DA_FOLHA,
  NATUREZA_DA_RUBRICA,
  RESPONSAVEL_DA_FOLHA,
  mensagemDoCampo,
  mensagemDoErro,
} from "./textosDaFolha";

const SECOES: readonly SecaoDaPagina[] = [
  { id: "quem-faz", rotulo: "Quem faz e datas", Icone: IconeConfiguracoes },
  { id: "rubricas", rotulo: "Rubricas", Icone: IconePlanilha },
  { id: "integracoes", rotulo: "Integrações", Icone: IconeLink },
];

const RESPONSAVEIS: readonly ResponsavelDaFolha[] = [
  "equipe_interna",
  "escritorio_externo",
  "software",
];

const dia = (t: string): number | null => {
  if (!t.trim()) return null;
  const n = Number(t);
  return Number.isInteger(n) ? n : NaN;
};

export function ConfiguracaoDaFolhaTela({
  cliente,
  onVoltar,
  onAviso,
}: {
  readonly cliente: ClienteDaFolha;
  readonly onVoltar: () => void;
  readonly onAviso: (titulo: string, tom?: "sucesso" | "erro") => void;
}) {
  const id = useId();
  const [config, setConfig] = useState<ConfiguracaoDaFolha | null>(null);
  const [rubricas, setRubricas] = useState<readonly RubricaDaFolha[]>([]);
  const [falhou, setFalhou] = useState<string | null>(null);
  const [responsavel, setResponsavel] = useState<ResponsavelDaFolha | null>(
    null,
  );
  const [responsavelNome, setResponsavelNome] = useState("");
  const [fechamento, setFechamento] = useState("");
  const [pagamento, setPagamento] = useState("");
  const [observacao, setObservacao] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [campos, setCampos] = useState<Readonly<Record<string, string>>>({});
  const [novaRubrica, setNovaRubrica] = useState(false);
  const [editando, setEditando] = useState<RubricaDaFolha | null>(null);

  const preencher = (c: ConfiguracaoDaFolha) => {
    setConfig(c);
    setResponsavel(c.responsavel);
    setResponsavelNome(c.responsavelNome ?? "");
    setFechamento(c.diaFechamento === null ? "" : String(c.diaFechamento));
    setPagamento(c.diaPagamento === null ? "" : String(c.diaPagamento));
    setObservacao(c.observacao ?? "");
  };

  const carregar = useCallback(async () => {
    setFalhou(null);
    try {
      const [c, r] = await Promise.all([
        cliente.configuracao(),
        cliente.rubricas(),
      ]);
      preencher(c);
      setRubricas(r);
    } catch (e) {
      setFalhou(mensagemDoErro(e, "Não foi possível carregar a configuração."));
    }
  }, [cliente]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function salvar() {
    const erros: Record<string, string> = {};
    const f = dia(fechamento);
    const p = dia(pagamento);
    if (f !== null && !(f >= 1 && f <= 31))
      erros.diaFechamento = "fora_do_limite";
    if (p !== null && !(p >= 1 && p <= 31))
      erros.diaPagamento = "fora_do_limite";
    if (
      (responsavel === "escritorio_externo" || responsavel === "software") &&
      !responsavelNome.trim()
    ) {
      erros.responsavelNome = "obrigatorio";
    }
    setCampos(erros);
    if (Object.keys(erros).length > 0) return;
    setSalvando(true);
    try {
      const c = await cliente.salvarConfiguracao({
        diaFechamento: f,
        diaPagamento: p,
        responsavel,
        responsavelNome: responsavelNome.trim() || null,
        observacao: observacao.trim() || null,
      });
      preencher(c);
      onAviso("Configuração da folha salva");
    } catch (e) {
      setCampos((e as { campos?: Record<string, string> }).campos ?? {});
      onAviso(mensagemDoErro(e, "Não foi possível salvar."), "erro");
    } finally {
      setSalvando(false);
    }
  }

  const erroDe = (campo: string, texto?: string) => {
    const m = campos[campo];
    if (!m) return {};
    return {
      error:
        m === "fora_do_limite" && texto
          ? texto
          : (mensagemDoCampo(m) ?? "Valor inválido."),
    };
  };

  return (
    <div className="folha">
      <Voltar rotulo="Folha de Pagamento" onClick={onVoltar} />
      <header className="folha__cabecalho">
        <div className="folha__titulos">
          <h1 id={FOLHA_TITULO_ID} className="folha__titulo" tabIndex={-1}>
            Configurar a folha
          </h1>
          <p className="folha__subtitulo">
            Quem faz a folha, as datas do mês e as rubricas usadas nos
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
        <Esqueleto rotulo="Carregando a configuração…" linhas={6} />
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
              <fieldset className="folha__opcoes">
                <legend>Quem faz a folha</legend>
                {RESPONSAVEIS.map((r) => (
                  <label key={r} className="folha__opcao">
                    <input
                      type="radio"
                      name={`${id}-responsavel`}
                      checked={responsavel === r}
                      onChange={() => setResponsavel(r)}
                    />
                    <span>
                      <strong>{RESPONSAVEL_DA_FOLHA[r].rotulo}</strong>
                      <span className="folha__suave">
                        {RESPONSAVEL_DA_FOLHA[r].texto}
                      </span>
                    </span>
                  </label>
                ))}
              </fieldset>
              {responsavel === "escritorio_externo" ||
              responsavel === "software" ? (
                <FormField
                  id={`${id}-responsavel-nome`}
                  label={
                    responsavel === "software"
                      ? "Nome do sistema"
                      : "Nome do escritório"
                  }
                  required
                  {...erroDe("responsavelNome")}
                >
                  {(control) => (
                    <input
                      {...control}
                      maxLength={LIMITES_DA_FOLHA.responsavelNome}
                      value={responsavelNome}
                      onChange={(e) => setResponsavelNome(e.target.value)}
                    />
                  )}
                </FormField>
              ) : null}
              <div className="folha__grade-2">
                <FormField
                  id={`${id}-fechamento`}
                  label="Dia do fechamento"
                  help="Dia do mês em que a folha fecha (1 a 31)."
                  {...erroDe("diaFechamento", "Use um dia de 1 a 31.")}
                >
                  {(control) => (
                    <input
                      {...control}
                      inputMode="numeric"
                      value={fechamento}
                      onChange={(e) =>
                        setFechamento(
                          e.target.value.replace(/\D/g, "").slice(0, 2),
                        )
                      }
                    />
                  )}
                </FormField>
                <FormField
                  id={`${id}-pagamento`}
                  label="Dia do pagamento"
                  help="Depois do fechamento: no mesmo mês; antes, no mês seguinte."
                  {...erroDe("diaPagamento", "Use um dia de 1 a 31.")}
                >
                  {(control) => (
                    <input
                      {...control}
                      inputMode="numeric"
                      value={pagamento}
                      onChange={(e) =>
                        setPagamento(
                          e.target.value.replace(/\D/g, "").slice(0, 2),
                        )
                      }
                    />
                  )}
                </FormField>
              </div>
              <FormField
                id={`${id}-observacao`}
                label="Observação"
                help="Opcional: combinados com quem faz a folha."
                {...erroDe("observacao")}
              >
                {(control) => (
                  <textarea
                    {...control}
                    rows={3}
                    maxLength={LIMITES_DA_FOLHA.observacao}
                    value={observacao}
                    onChange={(e) => setObservacao(e.target.value)}
                  />
                )}
              </FormField>
              <div className="folha__acoes">
                <Button
                  type="submit"
                  aria-busy={salvando || undefined}
                  disabled={salvando}
                >
                  Salvar
                </Button>
              </div>
            </form>
          </section>

          <section
            id="folha-config-rubricas"
            className="folha__secao"
            aria-labelledby="folha-config-rubricas-titulo"
          >
            <div className="folha__secao-titulo">
              <h2 id="folha-config-rubricas-titulo" tabIndex={-1}>
                Rubricas
              </h2>
              <Button variant="secondary" onClick={() => setNovaRubrica(true)}>
                <IconeMais tamanho={16} />
                Nova rubrica
              </Button>
            </div>
            <p className="folha__suave">
              As rubricas do sistema não mudam. Incidências de INSS, IRRF e FGTS
              aguardam a definição da contabilidade.
            </p>
            <div className="folha__tabela-caixa">
              <table className="folha__tabela" aria-label="Rubricas">
                <thead>
                  <tr>
                    <th scope="col">Rubrica</th>
                    <th scope="col">Natureza</th>
                    <th scope="col">Como entra</th>
                    <th scope="col">Situação</th>
                    <th scope="col">
                      <span className="folha__suave">Ação</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rubricas.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <span className="folha__pessoa">
                          <strong>{r.nome}</strong>
                          <span className="folha__suave">{r.codigo}</span>
                        </span>
                      </td>
                      <td>{NATUREZA_DA_RUBRICA[r.natureza]}</td>
                      <td>
                        {r.automatica
                          ? "Do cadastro ou de Benefícios"
                          : r.somenteInformada
                            ? "Valor informado pela contabilidade"
                            : "Lançada à mão"}
                      </td>
                      <td>
                        {r.ativa ? (
                          <StatusBadge variant="success">Ativa</StatusBadge>
                        ) : (
                          <StatusBadge>Inativa</StatusBadge>
                        )}
                      </td>
                      <td>
                        {r.sistema ? (
                          <span className="folha__suave">Do sistema</span>
                        ) : (
                          <Button
                            variant="subtle"
                            aria-label={`Editar ${r.nome}`}
                            onClick={() => setEditando(r)}
                          >
                            Editar
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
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

      {novaRubrica || editando ? (
        <JanelaDaRubrica
          rubrica={editando}
          cliente={cliente}
          onFechar={() => {
            setNovaRubrica(false);
            setEditando(null);
          }}
          onSalva={(mensagem) => {
            setNovaRubrica(false);
            setEditando(null);
            onAviso(mensagem);
            void cliente.rubricas().then(setRubricas, () => undefined);
          }}
        />
      ) : null}
    </div>
  );
}

function JanelaDaRubrica({
  rubrica,
  cliente,
  onFechar,
  onSalva,
}: {
  readonly rubrica: RubricaDaFolha | null;
  readonly cliente: ClienteDaFolha;
  readonly onFechar: () => void;
  readonly onSalva: (mensagem: string) => void;
}) {
  const id = useId();
  const [codigo, setCodigo] = useState(rubrica?.codigo ?? "");
  const [nome, setNome] = useState(rubrica?.nome ?? "");
  const [natureza, setNatureza] = useState<NaturezaDaRubrica>(
    rubrica?.natureza ?? "provento",
  );
  const [ativa, setAtiva] = useState(rubrica?.ativa ?? true);
  const [ocupado, setOcupado] = useState(false);
  const [campos, setCampos] = useState<Readonly<Record<string, string>>>({});
  const [erro, setErro] = useState<string | null>(null);

  async function salvar() {
    const e: Record<string, string> = {};
    if (!rubrica && !/^[A-Z0-9_]{2,32}$/.test(codigo)) {
      e.codigo = codigo ? "invalido" : "obrigatorio";
    }
    if (nome.trim().length < 2) e.nome = "obrigatorio";
    setCampos(e);
    if (Object.keys(e).length > 0) return;
    setOcupado(true);
    setErro(null);
    try {
      if (rubrica) {
        await cliente.alterarRubrica(rubrica.id, { nome: nome.trim(), ativa });
        onSalva("Rubrica salva");
      } else {
        await cliente.criarRubrica({ codigo, nome: nome.trim(), natureza });
        onSalva("Rubrica criada");
      }
    } catch (x) {
      setCampos((x as { campos?: Record<string, string> }).campos ?? {});
      setErro(mensagemDoErro(x, "Não foi possível salvar a rubrica."));
    } finally {
      setOcupado(false);
    }
  }

  const erroDe = (campo: string, invalido?: string) => {
    const m = campos[campo];
    if (!m) return {};
    return {
      error:
        m === "invalido" && invalido ? invalido : (mensagemDoCampo(m) ?? ""),
    };
  };

  return (
    <Modal
      aberto
      titulo={rubrica ? `Editar ${rubrica.nome}` : "Nova rubrica"}
      onFechar={onFechar}
      bloqueado={ocupado}
      alterado={!rubrica && (codigo.length > 0 || nome.length > 0)}
      rodape={
        <>
          <Button variant="secondary" onClick={onFechar} disabled={ocupado}>
            Cancelar
          </Button>
          <Button
            aria-busy={ocupado || undefined}
            disabled={ocupado}
            onClick={() => void salvar()}
          >
            Salvar
          </Button>
        </>
      }
    >
      <div className="folha__formulario">
        {!rubrica ? (
          <FormField
            id={`${id}-codigo`}
            label="Código"
            required
            help="Letras maiúsculas, números e _ (2 a 32). Não muda depois."
            {...erroDe("codigo", "Use só A–Z, 0–9 e _, de 2 a 32.")}
          >
            {(control) => (
              <input
                {...control}
                autoComplete="off"
                value={codigo}
                onChange={(e) =>
                  setCodigo(
                    e.target.value
                      .toUpperCase()
                      .replace(/\s/g, "_")
                      .slice(0, 32),
                  )
                }
              />
            )}
          </FormField>
        ) : null}
        <FormField id={`${id}-nome`} label="Nome" required {...erroDe("nome")}>
          {(control) => (
            <input
              {...control}
              maxLength={LIMITES_DA_FOLHA.nomeDaRubrica}
              value={nome}
              onChange={(e) => setNome(e.target.value)}
            />
          )}
        </FormField>
        {!rubrica ? (
          <FormField
            id={`${id}-natureza`}
            label="Natureza"
            required
            help="Provento soma, desconto subtrai, informativa não muda o líquido."
            {...erroDe("natureza")}
          >
            {(control) => (
              <select
                {...control}
                value={natureza}
                onChange={(e) =>
                  setNatureza(e.target.value as NaturezaDaRubrica)
                }
              >
                {(["provento", "desconto", "informativa"] as const).map((n) => (
                  <option key={n} value={n}>
                    {NATUREZA_DA_RUBRICA[n]}
                  </option>
                ))}
              </select>
            )}
          </FormField>
        ) : (
          <label className="folha__ciente">
            <input
              type="checkbox"
              checked={ativa}
              onChange={(e) => setAtiva(e.target.checked)}
            />
            <span>Ativa (aparece nos novos lançamentos)</span>
          </label>
        )}
        {erro ? (
          <p className="folha__erro" role="alert">
            {erro}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}

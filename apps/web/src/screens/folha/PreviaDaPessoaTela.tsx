/**
 * T258 — a prévia individual: lançamentos com origem, memória e histórico,
 * ocorrências do mês (férias e ausências, sem valor), conferência e o
 * líquido do mês anterior. Em preparação, RH e DP lançam, ajustam (com
 * justificativa no que veio do cadastro ou de Benefícios), removem e tiram
 * a pessoa da competência.
 */
import { useCallback, useEffect, useId, useState } from "react";
import type {
  CalculoDaPessoa,
  ClienteDaFolha,
  ItemDoCalculo,
  LancamentoDaFolha,
  PreviaDaPessoa,
  RubricaDaFolha,
} from "../../api/folhaClient";
import { Button, FormField, Modal, StatusBadge } from "../../components";
import {
  formatarCompetenciaPorExtenso,
  formatarDiaCivil,
  formatarInstante,
} from "../../format/data";
import { formatarCentavos } from "../../format/moeda";
import { plural } from "../../format/plural";
import {
  IconeAvancar,
  IconeEditar,
  IconeInformacao,
  IconeMais,
  IconeRemover,
  IconeVoltar,
} from "../../ui/icones";
import { Esqueleto } from "../../ui/movimento";
import { rotuloDoTipoDeAusencia } from "../calendario/regrasDoCalendario";
import { rotuloDoVinculo } from "../portal/textosDoPortal";
import { JanelaDeJustificativa, NumerosDaFolha, Voltar } from "./comunsDaFolha";
import {
  CONFERENCIA,
  FOLHA_TITULO_ID,
  LIMITES_DA_FOLHA,
  NATUREZA_DA_RUBRICA,
  ORIGEM_DO_LANCAMENTO,
  SITUACAO_DA_FOLHA,
  centavosParaCampo,
  mensagemDoCampo,
  mensagemDoErro,
  valorParaApi,
} from "./textosDaFolha";

const AUTOMATICAS = new Set(["cadastro", "beneficio"]);

type Janela =
  | { tipo: "novo" }
  | { tipo: "ajustar"; lancamento: LancamentoDaFolha }
  | { tipo: "remover"; lancamento: LancamentoDaFolha }
  | { tipo: "tirar" }
  | null;

export function PreviaDaPessoaTela({
  cliente,
  folhaId,
  folhaPessoaId,
  onVoltar,
  onAbrirPessoa,
  onAbrirFicha,
  onAviso,
}: {
  readonly cliente: ClienteDaFolha;
  readonly folhaId: string;
  readonly folhaPessoaId: string;
  readonly onVoltar: () => void;
  readonly onAbrirPessoa: (folhaPessoaId: string) => void;
  readonly onAbrirFicha: (colaboradorId: string) => void;
  readonly onAviso: (titulo: string, tom?: "sucesso" | "erro") => void;
}) {
  const [previa, setPrevia] = useState<PreviaDaPessoa | null>(null);
  const [rubricas, setRubricas] = useState<readonly RubricaDaFolha[]>([]);
  const [falhou, setFalhou] = useState<string | null>(null);
  const [janela, setJanela] = useState<Janela>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erroDaJanela, setErroDaJanela] = useState<string | null>(null);
  const [camposDaJanela, setCamposDaJanela] = useState<
    Readonly<Record<string, string>>
  >({});

  const carregar = useCallback(async () => {
    setFalhou(null);
    try {
      const [p, r] = await Promise.all([
        cliente.pessoa(folhaId, folhaPessoaId),
        cliente.rubricas(),
      ]);
      setPrevia(p);
      setRubricas(r);
    } catch (e) {
      setFalhou(mensagemDoErro(e, "Não foi possível carregar a prévia."));
    }
  }, [cliente, folhaId, folhaPessoaId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  function fecharJanela() {
    setJanela(null);
    setErroDaJanela(null);
    setCamposDaJanela({});
  }

  async function agir(
    acao: () => Promise<unknown>,
    sucesso: string,
    padrao: string,
    depois?: () => void,
  ) {
    if (ocupado) return;
    setOcupado(true);
    setErroDaJanela(null);
    setCamposDaJanela({});
    try {
      await acao();
      onAviso(sucesso);
      fecharJanela();
      if (depois) depois();
      else await carregar();
    } catch (e) {
      const erro = e as {
        codigo?: string | null;
        campos?: Record<string, string>;
      };
      if (erro.codigo === "folha_mudou") {
        fecharJanela();
        await carregar();
        onAviso(mensagemDoErro(e, padrao), "erro");
      } else {
        setErroDaJanela(mensagemDoErro(e, padrao));
        setCamposDaJanela(erro.campos ?? {});
      }
    } finally {
      setOcupado(false);
    }
  }

  if (falhou) {
    return (
      <div className="folha">
        <Voltar rotulo="Voltar à folha" onClick={onVoltar} />
        <div className="folha__erro" role="alert">
          <span>{falhou}</span>
          <Button variant="secondary" onClick={() => void carregar()}>
            Tentar novamente
          </Button>
        </div>
      </div>
    );
  }
  if (!previa) {
    return (
      <div className="folha">
        <Voltar rotulo="Voltar à folha" onClick={onVoltar} />
        <Esqueleto rotulo="Carregando a prévia…" linhas={8} />
      </div>
    );
  }

  const p = previa.pessoa;
  const mes = formatarCompetenciaPorExtenso(previa.competencia);
  const editar = previa.permissoes.editar && previa.situacao === "aberta";
  const versao = previa.versao;
  const situacao = SITUACAO_DA_FOLHA[previa.situacao];
  const disponiveis = rubricas.filter(
    (r) => r.ativa && !r.automatica && r.editavel !== false,
  );

  return (
    <div className="folha">
      <Voltar rotulo={`Folha de ${mes}`} onClick={onVoltar} />
      <header className="folha__cabecalho">
        <div className="folha__titulos">
          <h1 id={FOLHA_TITULO_ID} className="folha__titulo" tabIndex={-1}>
            {p.nome}
            <StatusBadge variant={situacao.tom}>{situacao.rotulo}</StatusBadge>
          </h1>
          <p className="folha__subtitulo">
            {[
              previa.situacao === "fechada"
                ? `Folha de ${mes}`
                : `Prévia de ${mes}`,
              rotuloDoVinculo(p.tipoVinculo),
              p.cargo,
              p.departamento,
              p.matricula ? `Matrícula ${p.matricula}` : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <div className="folha__acoes">
          <div className="folha__navegacao-pessoas">
            <Button
              variant="subtle"
              aria-label="Pessoa anterior"
              disabled={!previa.anterior}
              onClick={() => previa.anterior && onAbrirPessoa(previa.anterior)}
            >
              <IconeVoltar tamanho={16} />
            </Button>
            <Button
              variant="subtle"
              aria-label="Próxima pessoa"
              disabled={!previa.proxima}
              onClick={() => previa.proxima && onAbrirPessoa(previa.proxima)}
            >
              <IconeAvancar tamanho={16} />
            </Button>
          </div>
          <Button
            variant="secondary"
            onClick={() => onAbrirFicha(p.colaboradorId)}
          >
            Abrir ficha
          </Button>
          {editar ? (
            <>
              <Button
                variant="secondary"
                onClick={() => setJanela({ tipo: "tirar" })}
              >
                Tirar desta competência
              </Button>
              <Button onClick={() => setJanela({ tipo: "novo" })}>
                <IconeMais tamanho={16} />
                Novo lançamento
              </Button>
            </>
          ) : null}
        </div>
      </header>

      <NumerosDaFolha totais={p.totais} />
      {previa.mesAnterior ? (
        <p className="folha__suave">
          {`Líquido de ${formatarCompetenciaPorExtenso(previa.mesAnterior.competencia)}: ${formatarCentavos(previa.mesAnterior.liquido)}.`}
        </p>
      ) : null}

      {p.inconsistencias.length > 0 ? (
        <section className="folha__secao" aria-labelledby="previa-conferencia">
          <div className="folha__secao-titulo">
            <h2 id="previa-conferencia">Conferência</h2>
          </div>
          <ul className="folha__lista">
            {p.inconsistencias.map((i) => (
              <li key={i.codigo}>
                <span className="folha__item">
                  <strong>{CONFERENCIA[i.codigo].titulo}</strong>
                  <span className="folha__suave">
                    {CONFERENCIA[i.codigo].texto}
                  </span>
                </span>
                <StatusBadge
                  variant={i.nivel === "bloqueia" ? "danger" : "warning"}
                >
                  {i.nivel === "bloqueia" ? "Bloqueio" : "Alerta"}
                </StatusBadge>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="folha__secao" aria-labelledby="previa-lancamentos">
        <div className="folha__secao-titulo">
          <h2 id="previa-lancamentos">Lançamentos</h2>
          <span className="folha__suave">
            {plural(previa.lancamentos.length, "lançamento", "lançamentos")}
          </span>
        </div>
        {previa.lancamentos.length === 0 ? (
          <div className="folha__vazio">
            <strong>Nenhum lançamento</strong>
            <span>
              Sem salário na linha do tempo salarial e sem valores de Benefícios
              neste mês.
            </span>
          </div>
        ) : (
          <div className="folha__tabela-caixa">
            <table className="folha__tabela" aria-label="Lançamentos da pessoa">
              <thead>
                <tr>
                  <th scope="col">Rubrica</th>
                  <th scope="col" className="folha__so-tela-larga">
                    Origem
                  </th>
                  <th scope="col" className="folha__valor">
                    Valor
                  </th>
                  {editar ? (
                    <th scope="col">
                      <span className="folha__suave">Ações</span>
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {previa.lancamentos.map((l) => (
                  <tr key={l.id}>
                    <td>
                      <span className="folha__pessoa">
                        <strong>{l.rubrica}</strong>
                        <span className="folha__suave">
                          {[
                            NATUREZA_DA_RUBRICA[l.natureza],
                            l.descricao,
                            l.quantidade
                              ? `Quantidade ${l.quantidade.replace(".", ",")}`
                              : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                        <span className="folha__so-celular folha__suave">
                          {`Origem: ${ORIGEM_DO_LANCAMENTO[l.origem]}${l.editadoManualmente ? " · ajustado" : ""}`}
                        </span>
                        <details className="folha__detalhes">
                          <summary>Memória e histórico</summary>
                          <p className="folha__suave">{l.memoria}</p>
                          <ul className="folha__historico-do-lancamento">
                            {l.historico.map((h, i) => (
                              <li key={`${h.em}-${i}`}>
                                {`${formatarInstante(h.em)} · ${h.acao === "criado" ? "Lançado" : h.acao === "alterado" ? "Ajustado" : "Removido"}${h.valorAnterior !== null && h.acao === "alterado" ? ` de ${formatarCentavos(h.valorAnterior)}` : ""}${h.valorNovo !== null ? ` para ${formatarCentavos(h.valorNovo)}` : ""}${h.por ? ` · ${h.por}` : ""}${h.justificativa ? ` · “${h.justificativa}”` : ""}`}
                              </li>
                            ))}
                          </ul>
                        </details>
                      </span>
                    </td>
                    <td className="folha__so-tela-larga">
                      <span className="folha__selos">
                        <StatusBadge variant="neutral">
                          {ORIGEM_DO_LANCAMENTO[l.origem]}
                        </StatusBadge>
                        {l.editadoManualmente ? (
                          <StatusBadge variant="warning">Ajustado</StatusBadge>
                        ) : null}
                      </span>
                    </td>
                    <td
                      className={`folha__valor${l.natureza === "desconto" ? " folha__negativo" : ""}`}
                    >
                      {`${l.natureza === "desconto" ? "− " : ""}${formatarCentavos(l.centavos)}`}
                    </td>
                    {editar ? (
                      <td>
                        <span className="folha__selos">
                          <Button
                            variant="subtle"
                            aria-label={`Ajustar ${l.rubrica}`}
                            onClick={() =>
                              setJanela({ tipo: "ajustar", lancamento: l })
                            }
                          >
                            <IconeEditar tamanho={16} />
                          </Button>
                          <Button
                            variant="subtle"
                            aria-label={`Remover ${l.rubrica}`}
                            onClick={() =>
                              setJanela({ tipo: "remover", lancamento: l })
                            }
                          >
                            <IconeRemover tamanho={16} />
                          </Button>
                        </span>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="folha__secao" aria-labelledby="previa-ocorrencias">
        <div className="folha__secao-titulo">
          <h2 id="previa-ocorrencias">Ocorrências do mês</h2>
        </div>
        {p.ocorrencias.length === 0 ? (
          <p className="folha__suave">
            Sem férias nem ausências aprovadas no mês.
          </p>
        ) : (
          <ul className="folha__lista" aria-label="Ocorrências do mês">
            {p.ocorrencias.map((o) => (
              <li key={o.ausenciaId}>
                <span className="folha__item">
                  <strong>{rotuloDoTipoDeAusencia(o.tipo)}</strong>
                  <span className="folha__suave">
                    {`${formatarDiaCivil(o.inicio)} a ${o.fim ? formatarDiaCivil(o.fim) : "sem data de fim"}`}
                  </span>
                </span>
                <span className="folha__suave">
                  {`${plural(o.diasNoMes, "dia", "dias")} no mês · sem valor na folha`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {p.calculo ? <ComoCalculou calculo={p.calculo} /> : null}

      <section className="folha__secao" aria-labelledby="previa-memoria">
        <div className="folha__secao-titulo">
          <h2 id="previa-memoria">Memória de cálculo</h2>
        </div>
        <ul className="folha__memoria">
          {previa.memoria.map((linha, i) => (
            <li key={i}>{linha}</li>
          ))}
        </ul>
        <p className="folha__nota">
          <IconeInformacao tamanho={16} />
          <span>
            Líquido = proventos − descontos. Informativos (como o FGTS) não
            mudam o líquido. O Evolli calcula INSS e IRRF só para conferência: o
            valor oficial é o da contabilidade.
          </span>
        </p>
      </section>

      {/* ------------------------------------------------------ janelas */}
      {janela?.tipo === "novo" || janela?.tipo === "ajustar" ? (
        <JanelaDoLancamento
          key={janela.tipo === "ajustar" ? janela.lancamento.id : "novo"}
          rubricas={disponiveis}
          lancamento={janela.tipo === "ajustar" ? janela.lancamento : null}
          ocupado={ocupado}
          erro={erroDaJanela}
          campos={camposDaJanela}
          onFechar={fecharJanela}
          onSalvar={(dados) => {
            if (janela.tipo === "novo") {
              void agir(
                () =>
                  cliente.lancar(folhaId, folhaPessoaId, versao, {
                    rubricaId: dados.rubricaId,
                    valor: dados.valor,
                    quantidade: dados.quantidade,
                    descricao: dados.descricao,
                  }),
                "Lançamento registrado",
                "Não foi possível lançar.",
              );
            } else {
              void agir(
                () =>
                  cliente.alterarLancamento(
                    folhaId,
                    janela.lancamento.id,
                    versao,
                    {
                      valor: dados.valor,
                      quantidade: dados.quantidade,
                      descricao: dados.descricao,
                      ...(dados.justificativa
                        ? { justificativa: dados.justificativa }
                        : {}),
                    },
                  ),
                "Lançamento ajustado",
                "Não foi possível ajustar.",
              );
            }
          }}
        />
      ) : null}

      {janela?.tipo === "remover" ? (
        AUTOMATICAS.has(janela.lancamento.origem) ? (
          <JanelaDeJustificativa
            aberto
            titulo={`Remover ${janela.lancamento.rubrica}`}
            descricao="O valor veio do cadastro ou de Benefícios. A atualização com o cadastro não o traz de volta."
            confirmar="Remover"
            obrigatoria
            enviando={ocupado}
            erroDoServidor={erroDaJanela}
            onFechar={fecharJanela}
            onConfirmar={(j) =>
              void agir(
                () =>
                  cliente.removerLancamento(
                    folhaId,
                    janela.lancamento.id,
                    versao,
                    j,
                  ),
                "Lançamento removido",
                "Não foi possível remover.",
              )
            }
          />
        ) : (
          <Modal
            aberto
            titulo={`Remover ${janela.lancamento.rubrica}`}
            onFechar={fecharJanela}
            bloqueado={ocupado}
            rodape={
              <>
                <Button
                  variant="secondary"
                  onClick={fecharJanela}
                  disabled={ocupado}
                >
                  Cancelar
                </Button>
                <Button
                  aria-busy={ocupado || undefined}
                  disabled={ocupado}
                  onClick={() =>
                    void agir(
                      () =>
                        cliente.removerLancamento(
                          folhaId,
                          janela.lancamento.id,
                          versao,
                        ),
                      "Lançamento removido",
                      "Não foi possível remover.",
                    )
                  }
                >
                  Remover
                </Button>
              </>
            }
          >
            <p className="folha__suave">
              {`${formatarCentavos(janela.lancamento.centavos)} sai da prévia. O histórico guarda o valor removido.`}
            </p>
            {erroDaJanela ? (
              <p className="folha__erro" role="alert">
                {erroDaJanela}
              </p>
            ) : null}
          </Modal>
        )
      ) : null}

      {janela?.tipo === "tirar" ? (
        <JanelaDeTirar
          nome={p.nome}
          mes={mes}
          ocupado={ocupado}
          erro={erroDaJanela}
          onFechar={fecharJanela}
          onConfirmar={(motivo) =>
            void agir(
              () =>
                cliente.removerPessoa(folhaId, folhaPessoaId, versao, motivo),
              `${p.nome} saiu da folha de ${mes}`,
              "Não foi possível tirar a pessoa.",
              onVoltar,
            )
          }
        />
      ) : null}
    </div>
  );
}

// ------------------------------------------------------- o lançamento

function JanelaDoLancamento({
  rubricas,
  lancamento,
  ocupado,
  erro,
  campos,
  onFechar,
  onSalvar,
}: {
  readonly rubricas: readonly RubricaDaFolha[];
  readonly lancamento: LancamentoDaFolha | null;
  readonly ocupado: boolean;
  readonly erro: string | null;
  readonly campos: Readonly<Record<string, string>>;
  readonly onFechar: () => void;
  readonly onSalvar: (d: {
    rubricaId: string;
    valor: string;
    quantidade: string | null;
    descricao: string | null;
    justificativa: string | null;
  }) => void;
}) {
  const id = useId();
  const [rubricaId, setRubricaId] = useState(lancamento?.rubricaId ?? "");
  const [valor, setValor] = useState(
    lancamento ? centavosParaCampo(lancamento.centavos) : "",
  );
  const [quantidade, setQuantidade] = useState(
    lancamento?.quantidade?.replace(".", ",") ?? "",
  );
  const [descricao, setDescricao] = useState(lancamento?.descricao ?? "");
  const [justificativa, setJustificativa] = useState("");
  const [tentou, setTentou] = useState(false);
  const pedeJustificativa =
    lancamento !== null && AUTOMATICAS.has(lancamento.origem);
  const rubrica = rubricas.find((r) => r.id === rubricaId);

  const valorApi = valorParaApi(valor);
  const quantidadeApi = quantidade.trim() ? valorParaApi(quantidade) : null;
  const j = justificativa.trim();
  const erros: Record<string, string> = {};
  if (tentou) {
    if (!lancamento && !rubricaId) erros.rubricaId = "Escolha a rubrica.";
    if (!valor.trim()) erros.valor = "Informe o valor.";
    else if (!valorApi) erros.valor = "Use um valor como 1.234,56.";
    if (quantidade.trim() && !quantidadeApi)
      erros.quantidade = "Use um número como 8 ou 2,5.";
    if (pedeJustificativa && j.length < LIMITES_DA_FOLHA.justificativaMinima) {
      erros.justificativa = j
        ? `Escreva pelo menos ${LIMITES_DA_FOLHA.justificativaMinima} caracteres.`
        : "Explique o motivo do ajuste.";
    }
  }
  const doServidor = (campo: string) =>
    mensagemDoCampo(campos[campo]) ?? undefined;
  const erroDe = (campo: string) => {
    const m = erros[campo] ?? doServidor(campo);
    return m ? { error: m } : {};
  };

  return (
    <Modal
      aberto
      titulo={lancamento ? `Ajustar ${lancamento.rubrica}` : "Novo lançamento"}
      {...(lancamento
        ? {
            descricao: `Origem: ${ORIGEM_DO_LANCAMENTO[lancamento.origem]}. O histórico guarda o valor anterior.`,
          }
        : {})}
      onFechar={onFechar}
      bloqueado={ocupado}
      alterado={
        tentou ||
        valor !== (lancamento ? centavosParaCampo(lancamento.centavos) : "")
      }
      rodape={
        <>
          <Button variant="secondary" onClick={onFechar} disabled={ocupado}>
            Cancelar
          </Button>
          <Button
            aria-busy={ocupado || undefined}
            disabled={ocupado}
            onClick={() => {
              setTentou(true);
              const ok =
                (lancamento || rubricaId) &&
                valorApi &&
                (!quantidade.trim() || quantidadeApi) &&
                (!pedeJustificativa ||
                  j.length >= LIMITES_DA_FOLHA.justificativaMinima);
              if (!ok) return;
              onSalvar({
                rubricaId: lancamento?.rubricaId ?? rubricaId,
                valor: valorApi,
                quantidade: quantidadeApi,
                descricao: descricao.trim() || null,
                justificativa: pedeJustificativa ? j : null,
              });
            }}
          >
            {lancamento ? "Salvar ajuste" : "Lançar"}
          </Button>
        </>
      }
    >
      <div className="folha__formulario">
        {!lancamento ? (
          <FormField
            id={`${id}-rubrica`}
            label="Rubrica"
            required
            {...erroDe("rubricaId")}
          >
            {(control) => (
              <select
                {...control}
                value={rubricaId}
                onChange={(e) => setRubricaId(e.target.value)}
              >
                <option value="">Selecione…</option>
                {rubricas.map((r) => (
                  <option key={r.id} value={r.id}>
                    {`${r.nome} · ${NATUREZA_DA_RUBRICA[r.natureza]}`}
                  </option>
                ))}
              </select>
            )}
          </FormField>
        ) : null}
        {rubrica?.somenteInformada ? (
          <p className="folha__nota">
            <IconeInformacao tamanho={16} />
            <span>
              O Evolli não calcula este valor. Lance o que a contabilidade
              informou: ele entra com essa origem.
            </span>
          </p>
        ) : null}
        <div className="folha__grade-2">
          <FormField
            id={`${id}-valor`}
            label="Valor (R$)"
            required
            {...erroDe("valor")}
          >
            {(control) => (
              <input
                {...control}
                inputMode="decimal"
                autoComplete="off"
                value={valor}
                onChange={(e) => setValor(e.target.value)}
              />
            )}
          </FormField>
          <FormField
            id={`${id}-quantidade`}
            label="Quantidade"
            help="Opcional: horas, dias ou unidades."
            {...erroDe("quantidade")}
          >
            {(control) => (
              <input
                {...control}
                inputMode="decimal"
                autoComplete="off"
                value={quantidade}
                onChange={(e) => setQuantidade(e.target.value)}
              />
            )}
          </FormField>
        </div>
        <FormField
          id={`${id}-descricao`}
          label="Descrição"
          help="Opcional. Aparece na prévia."
          {...erroDe("descricao")}
        >
          {(control) => (
            <input
              {...control}
              maxLength={LIMITES_DA_FOLHA.descricao}
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
            />
          )}
        </FormField>
        {pedeJustificativa ? (
          <FormField
            id={`${id}-justificativa`}
            label="Justificativa do ajuste"
            required
            help="O valor ajustado não é substituído pela atualização com o cadastro."
            {...erroDe("justificativa")}
          >
            {(control) => (
              <textarea
                {...control}
                rows={3}
                maxLength={LIMITES_DA_FOLHA.justificativaMaxima}
                value={justificativa}
                onChange={(e) => setJustificativa(e.target.value)}
              />
            )}
          </FormField>
        ) : null}
        {erro ? (
          <p className="folha__erro" role="alert">
            {erro}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}

function JanelaDeTirar({
  nome,
  mes,
  ocupado,
  erro,
  onFechar,
  onConfirmar,
}: {
  readonly nome: string;
  readonly mes: string;
  readonly ocupado: boolean;
  readonly erro: string | null;
  readonly onFechar: () => void;
  readonly onConfirmar: (motivo: string | null) => void;
}) {
  const id = useId();
  const [motivo, setMotivo] = useState("");
  return (
    <Modal
      aberto
      titulo={`Tirar ${nome} da folha de ${mes}`}
      descricao="Só nesta competência. A pessoa pode ser incluída de novo enquanto a folha estiver em preparação."
      onFechar={onFechar}
      bloqueado={ocupado}
      alterado={motivo.length > 0}
      rodape={
        <>
          <Button variant="secondary" onClick={onFechar} disabled={ocupado}>
            Cancelar
          </Button>
          <Button
            aria-busy={ocupado || undefined}
            disabled={ocupado}
            onClick={() => onConfirmar(motivo.trim() || null)}
          >
            Tirar da folha
          </Button>
        </>
      }
    >
      <div className="folha__formulario">
        <FormField id={`${id}-motivo`} label="Motivo" help="Opcional.">
          {(control) => (
            <input
              {...control}
              maxLength={LIMITES_DA_FOLHA.motivo}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
            />
          )}
        </FormField>
        {erro ? (
          <p className="folha__erro" role="alert">
            {erro}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}

const ESTADO_DO_CALCULO: Readonly<
  Record<
    ItemDoCalculo["estado"],
    { rotulo: string; tom: "neutral" | "success" | "warning" }
  >
> = {
  vazio: { rotulo: "Não lançado", tom: "neutral" },
  calculado: { rotulo: "Calculado", tom: "success" },
  desatualizado: { rotulo: "Cálculo desatualizado", tom: "warning" },
  digitado: { rotulo: "Lançado à mão", tom: "neutral" },
  divergente: { rotulo: "Mais de 5 % longe do cálculo", tom: "warning" },
};

/** T258 (entrega 4) — como o INSS e o IRRF de conferência foram calculados. */
function ComoCalculou({ calculo }: { readonly calculo: CalculoDaPessoa }) {
  const itens: { nome: string; item: ItemDoCalculo }[] = [];
  if (calculo.inss) itens.push({ nome: "INSS", item: calculo.inss });
  if (calculo.irrf) itens.push({ nome: "IRRF", item: calculo.irrf });
  return (
    <section className="folha__secao" aria-labelledby="previa-calculo">
      <div className="folha__secao-titulo">
        <h2 id="previa-calculo">Como o INSS e o IRRF foram calculados</h2>
      </div>
      {itens.length === 0 ? (
        <p className="folha__suave">
          {calculo.semTabela.length > 0
            ? "Sem tabela cadastrada para o ano: o Evolli não calcula. Lance o valor informado pela contabilidade."
            : "Não se aplica a este vínculo: lance o valor informado pela contabilidade, se houver."}
        </p>
      ) : (
        itens.map(({ nome, item }) => {
          const e = ESTADO_DO_CALCULO[item.estado];
          return (
            <div key={nome} className="folha__calculo">
              <div className="folha__calculo-topo">
                <strong>{nome}</strong>
                <StatusBadge variant={e.tom}>{e.rotulo}</StatusBadge>
                <span>{`Cálculo: ${formatarCentavos(item.calculado)}`}</span>
                {item.lancado !== null ? (
                  <span className="folha__suave">{`Lançado: ${formatarCentavos(item.lancado)}`}</span>
                ) : null}
              </div>
              <ul className="folha__memoria" aria-label={`Cálculo do ${nome}`}>
                {item.memoria.map((linha, i) => (
                  <li key={i}>{linha}</li>
                ))}
              </ul>
            </div>
          );
        })
      )}
      {calculo.semTabela.includes("inss") && itens.length > 0 ? (
        <p className="folha__suave">
          Sem tabela do INSS para o ano da competência: o INSS não é calculado.
        </p>
      ) : null}
    </section>
  );
}

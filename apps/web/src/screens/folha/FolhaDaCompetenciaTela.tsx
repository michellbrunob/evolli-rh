/**
 * T258 — a folha da competência: números, pessoas, conferência, resumo por
 * rubrica, quem ficou fora, holerites e histórico (PaginaComSecoes). As
 * ações seguem a situação: em preparação → em conferência → fechada, com
 * devolução para ajustes e reabertura (só RH, com justificativa).
 */
import { useCallback, useEffect, useState } from "react";
import type {
  ClienteDaFolha,
  CodigoDeInconsistencia,
  EventoDaFolha,
  FolhaDaCompetencia,
  HoleriteDaFolha,
  ResultadoDoCalculo,
} from "../../api/folhaClient";
import { Button, Modal, StatusBadge } from "../../components";
import {
  PaginaComSecoes,
  type SecaoDaPagina,
} from "../../components/PaginaComSecoes";
import {
  formatarCompetenciaPorExtenso,
  formatarDiaCivil,
  formatarInstante,
} from "../../format/data";
import { formatarCentavos } from "../../format/moeda";
import { plural } from "../../format/plural";
import {
  IconeAdicionarPessoa,
  IconeAviso,
  IconeBaixarArquivo,
  IconeCalculadora,
  IconeDocumento,
  IconeEnviar,
  IconeEquipe,
  IconeInformacao,
  IconePlanilha,
  IconeRepetir,
  IconeSucesso,
  IconeTempo,
} from "../../ui/icones";
import { Esqueleto } from "../../ui/movimento";
import { MenuDeAcoes } from "../dashboard/MenuDeAcoes";
import { baixarArquivo } from "../dashboard/exportacao";
import { rotuloDoVinculo } from "../portal/textosDoPortal";
import {
  JanelaDeJustificativa,
  NumerosDaFolha,
  Voltar,
  exportarPlanilhaDaFolha,
  exportarPlanilhaDoAno,
  pessoasNoTexto,
} from "./comunsDaFolha";
import { PlanilhaDaFolha } from "./PlanilhaDaFolha";
import type { Atalho } from "./regrasDaPlanilha";
import {
  CONFERENCIA,
  EVENTO_DA_FOLHA,
  FOLHA_TITULO_ID,
  MOTIVO_FORA_DA_FOLHA,
  NATUREZA_DA_RUBRICA,
  NIVEL_DA_CONFERENCIA,
  ORDEM_DA_CONFERENCIA,
  SITUACAO_DA_FOLHA,
  mensagemDoErro,
  textoDoCalculo,
} from "./textosDaFolha";

const SECOES: readonly SecaoDaPagina[] = [
  { id: "pessoas", rotulo: "Pessoas", Icone: IconeEquipe },
  { id: "conferencia", rotulo: "Conferência", Icone: IconeAviso },
  { id: "rubricas", rotulo: "Por rubrica", Icone: IconePlanilha },
  { id: "fora", rotulo: "Fora da folha", Icone: IconeAdicionarPessoa },
  { id: "holerites", rotulo: "Holerites", Icone: IconeDocumento },
  { id: "historico", rotulo: "Histórico", Icone: IconeTempo },
];

type Janela = "enviar" | "devolver" | "fechar" | "reabrir" | "calcular" | null;

export function FolhaDaCompetenciaTela({
  cliente,
  folhaId,
  onVoltar,
  onAbrirPessoa,
  onColunas,
  onAviso,
}: {
  readonly cliente: ClienteDaFolha;
  readonly folhaId: string;
  readonly onVoltar: (ano: number | null) => void;
  readonly onAbrirPessoa: (folhaPessoaId: string) => void;
  /** As colunas da folha (P-25 a P-29). */
  readonly onColunas: () => void;
  readonly onAviso: (titulo: string, tom?: "sucesso" | "erro") => void;
}) {
  const [folha, setFolha] = useState<FolhaDaCompetencia | null>(null);
  const [historico, setHistorico] = useState<readonly EventoDaFolha[]>([]);
  const [holerites, setHolerites] = useState<readonly HoleriteDaFolha[]>([]);
  const [falhou, setFalhou] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [exportando, setExportando] = useState(false);
  const [janela, setJanela] = useState<Janela>(null);
  const [atalho, setAtalho] = useState<Atalho>("todos");
  const [erroDaJanela, setErroDaJanela] = useState<string | null>(null);
  const [ciente, setCiente] = useState(false);

  const carregar = useCallback(async () => {
    setFalhou(null);
    try {
      const [f, h, hol] = await Promise.all([
        cliente.folha(folhaId),
        cliente.historico(folhaId),
        cliente.holerites(folhaId),
      ]);
      setFolha(f);
      setHistorico(h);
      setHolerites(hol);
    } catch (e) {
      setFalhou(mensagemDoErro(e, "Não foi possível carregar a folha."));
    }
  }, [cliente, folhaId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  /** Executa uma ação; em recusa por versão, recarrega e avisa. */
  async function agir(
    acao: () => Promise<unknown>,
    sucesso: string | ((resultado: unknown) => string),
    padrao: string,
    { emJanela = false }: { emJanela?: boolean } = {},
  ): Promise<boolean> {
    if (ocupado) return false;
    setOcupado(true);
    setErroDaJanela(null);
    try {
      const resultado = await acao();
      onAviso(typeof sucesso === "function" ? sucesso(resultado) : sucesso);
      setJanela(null);
      setCiente(false);
      await carregar();
      return true;
    } catch (e) {
      const m = mensagemDoErro(e, padrao);
      const codigo = (e as { codigo?: string | null }).codigo;
      if (codigo === "folha_mudou") {
        setJanela(null);
        await carregar();
        onAviso(m, "erro");
      } else if (emJanela) {
        setErroDaJanela(m);
      } else {
        onAviso(m, "erro");
      }
      return false;
    } finally {
      setOcupado(false);
    }
  }

  /** Baixa um arquivo (um por vez) e avisa como foi. */
  async function exportar(acao: () => Promise<string | null>, pronto: string) {
    if (exportando) return;
    setExportando(true);
    try {
      const erro = await acao();
      onAviso(erro ?? pronto, erro ? "erro" : "sucesso");
    } catch (e) {
      onAviso(mensagemDoErro(e, "Não foi possível exportar."), "erro");
    } finally {
      setExportando(false);
    }
  }

  if (falhou) {
    return (
      <div className="folha">
        <Voltar rotulo="Folha de Pagamento" onClick={() => onVoltar(null)} />
        <div className="folha__erro" role="alert">
          <span>{falhou}</span>
          <Button variant="secondary" onClick={() => void carregar()}>
            Tentar novamente
          </Button>
        </div>
      </div>
    );
  }
  if (!folha) {
    return (
      <div className="folha">
        <Voltar rotulo="Folha de Pagamento" onClick={() => onVoltar(null)} />
        <Esqueleto rotulo="Carregando a folha…" linhas={8} />
      </div>
    );
  }

  const mes = formatarCompetenciaPorExtenso(folha.competencia);
  const situacao = SITUACAO_DA_FOLHA[folha.situacao];
  const editar = folha.permissoes.editar && folha.situacao === "aberta";
  const versao = folha.versao;
  const incluiveis = folha.fora.filter((p) => p.podeIncluir);
  const codigos = ORDEM_DA_CONFERENCIA.filter(
    (c) => (folha.conferencia.porCodigo[c] ?? 0) > 0,
  );

  return (
    <div className="folha">
      <Voltar
        rotulo="Folha de Pagamento"
        onClick={() => onVoltar(Number(folha.competencia.slice(0, 4)))}
      />
      <header className="folha__cabecalho">
        <div className="folha__titulos">
          <h1 id={FOLHA_TITULO_ID} className="folha__titulo" tabIndex={-1}>
            {`Folha de ${mes}`}
            <StatusBadge variant={situacao.tom}>{situacao.rotulo}</StatusBadge>
          </h1>
          <p className="folha__subtitulo">
            {folha.situacao === "fechada"
              ? `Fechada no Evolli em ${formatarInstante(folha.fechadaEm)}${folha.fechadaPor ? ` por ${folha.fechadaPor}` : ""}. Serve de conferência: não substitui a folha oficial.`
              : `Prévia para conferência: os valores podem mudar até o fechamento. Aberta em ${formatarInstante(folha.abertaEm)}${folha.abertaPor ? ` por ${folha.abertaPor}` : ""}.`}
          </p>
          <p className="folha__suave">
            {`Fecha em ${formatarDiaCivil(folha.dataFechamento)} · Paga em ${formatarDiaCivil(folha.dataPagamento)}${folha.reaberturas > 0 ? ` · ${plural(folha.reaberturas, "reabertura", "reaberturas")}` : ""}`}
          </p>
        </div>
        <div className="folha__acoes">
          <MenuDeAcoes
            assunto={`Folha de ${mes}`}
            nome="Exportar"
            texto={exportando ? "Exportando…" : "Exportar"}
            icone={<IconeBaixarArquivo tamanho={16} />}
            classe="folha__exportar"
            acoes={[
              {
                id: "mes",
                rotulo: "Planilha do mês",
                descricao: "Excel, com colunas e fórmulas",
                aoEscolher: () =>
                  void exportar(
                    () => exportarPlanilhaDaFolha(cliente, folhaId),
                    `Planilha de ${mes} baixada`,
                  ),
              },
              {
                id: "ano",
                rotulo: `Planilha de ${folha.competencia.slice(0, 4)}`,
                descricao: "Excel, uma aba por mês",
                aoEscolher: () =>
                  void exportar(
                    () =>
                      exportarPlanilhaDoAno(
                        cliente,
                        Number(folha.competencia.slice(0, 4)),
                      ),
                    `Planilha de ${folha.competencia.slice(0, 4)} baixada`,
                  ),
              },
              {
                id: "resumo",
                rotulo: "Resumo para a contabilidade",
                descricao: "PDF, com totais e observações",
                aoEscolher: () =>
                  void exportar(async () => {
                    const { blob, nome } = await cliente.pdfDoResumo(folhaId);
                    baixarArquivo(blob, nome, "application/pdf");
                    return null;
                  }, `Resumo de ${mes} baixado`),
              },
            ]}
          />
          <Button variant="secondary" onClick={onColunas}>
            <IconePlanilha tamanho={16} />
            Colunas
          </Button>
          {editar ? (
            <>
              <Button
                variant="secondary"
                disabled={ocupado || folha.pessoas.length === 0}
                onClick={() => setJanela("calcular")}
              >
                <IconeCalculadora tamanho={16} />
                Calcular INSS e IRRF
              </Button>
              <Button
                variant="secondary"
                aria-busy={ocupado || undefined}
                disabled={ocupado}
                onClick={() =>
                  void agir(
                    () => cliente.sincronizar(folha.id, versao),
                    "Folha atualizada com o cadastro e Benefícios",
                    "Não foi possível atualizar a folha.",
                  )
                }
              >
                <IconeRepetir tamanho={16} />
                Atualizar com o cadastro
              </Button>
              <Button disabled={ocupado} onClick={() => setJanela("enviar")}>
                <IconeEnviar tamanho={16} />
                Enviar para conferência
              </Button>
            </>
          ) : null}
          {folha.situacao === "em_conferencia" && folha.permissoes.conduzir ? (
            <>
              <Button
                variant="secondary"
                disabled={ocupado}
                onClick={() => setJanela("devolver")}
              >
                Devolver para ajustes
              </Button>
              <Button disabled={ocupado} onClick={() => setJanela("fechar")}>
                <IconeSucesso tamanho={16} />
                Fechar folha
              </Button>
            </>
          ) : null}
          {folha.situacao === "fechada" && folha.permissoes.reabrir ? (
            <Button
              variant="secondary"
              disabled={ocupado}
              onClick={() => setJanela("reabrir")}
            >
              Reabrir
            </Button>
          ) : null}
        </div>
      </header>

      {folha.situacao === "em_conferencia" ? (
        <p className="folha__nota folha__nota--alerta">
          <IconeInformacao tamanho={16} />
          <span>
            Em conferência a folha fica só para leitura. Para corrigir algo,
            devolva para ajustes.
          </span>
        </p>
      ) : null}

      <NumerosDaFolha totais={folha.totais} pessoas={folha.pessoas.length} />

      <PaginaComSecoes secoes={SECOES} prefixo="folha" rotulo="Seções da folha">
        {/* ---------------------------------------------------- pessoas */}
        <section
          id="folha-pessoas"
          className="folha__secao"
          aria-labelledby="folha-pessoas-titulo"
        >
          <div className="folha__secao-titulo">
            <h2 id="folha-pessoas-titulo" tabIndex={-1}>
              Pessoas
            </h2>
            <span className="folha__suave">
              {pessoasNoTexto(folha.pessoas.length)}
            </span>
          </div>
          <PlanilhaDaFolha
            cliente={cliente}
            folhaId={folhaId}
            versao={folha.versao}
            atalho={atalho}
            onAtalho={setAtalho}
            onAbrirPessoa={onAbrirPessoa}
            onSalvo={() => void carregar()}
          />
        </section>

        {/* ------------------------------------------------ conferência */}
        <section
          id="folha-conferencia"
          className="folha__secao"
          aria-labelledby="folha-conferencia-titulo"
        >
          <div className="folha__secao-titulo">
            <h2 id="folha-conferencia-titulo" tabIndex={-1}>
              Conferência
            </h2>
            <span className="folha__suave">
              {`${plural(folha.conferencia.bloqueios, "bloqueio", "bloqueios")} · ${plural(folha.conferencia.alertas, "alerta", "alertas")}`}
            </span>
          </div>
          {codigos.length === 0 ? (
            <div className="folha__vazio">
              <strong>Nada a conferir</strong>
              <span>Nenhum bloqueio nem alerta nesta folha.</span>
            </div>
          ) : (
            <ul className="folha__lista" aria-label="Itens da conferência">
              {codigos.map((c) => (
                <ItemDaConferencia
                  key={c}
                  codigo={c}
                  quantidade={folha.conferencia.porCodigo[c] ?? 0}
                  onFiltrar={
                    c === "ativo_fora_da_folha"
                      ? null
                      : () => {
                          setAtalho(
                            NIVEL_DA_CONFERENCIA[c] === "bloqueia"
                              ? "bloqueio"
                              : "alerta",
                          );
                          document
                            .getElementById("folha-pessoas")
                            ?.scrollIntoView({ block: "start" });
                        }
                  }
                />
              ))}
            </ul>
          )}
          <p className="folha__suave">
            Bloqueios impedem o fechamento. Alertas pedem que quem fecha
            confirme que conferiu.
          </p>
        </section>

        {/* ------------------------------------------------ por rubrica */}
        <section
          id="folha-rubricas"
          className="folha__secao"
          aria-labelledby="folha-rubricas-titulo"
        >
          <div className="folha__secao-titulo">
            <h2 id="folha-rubricas-titulo" tabIndex={-1}>
              Por rubrica
            </h2>
          </div>
          {folha.porRubrica.length === 0 ? (
            <div className="folha__vazio">
              <strong>Nenhum lançamento ainda</strong>
            </div>
          ) : (
            <div className="folha__tabela-caixa">
              <table className="folha__tabela" aria-label="Totais por rubrica">
                <thead>
                  <tr>
                    <th scope="col">Rubrica</th>
                    <th scope="col">Natureza</th>
                    <th scope="col" className="folha__valor">
                      Pessoas
                    </th>
                    <th scope="col" className="folha__valor">
                      Total
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {folha.porRubrica.map((r) => (
                    <tr key={r.rubricaId}>
                      <td>
                        <span className="folha__pessoa">
                          <strong>{r.nome}</strong>
                          <span className="folha__suave">{r.codigo}</span>
                        </span>
                      </td>
                      <td>{NATUREZA_DA_RUBRICA[r.natureza]}</td>
                      <td className="folha__valor">{r.pessoas}</td>
                      <td className="folha__valor">
                        {formatarCentavos(r.centavos)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* --------------------------------------------- fora da folha */}
        <section
          id="folha-fora"
          className="folha__secao"
          aria-labelledby="folha-fora-titulo"
        >
          <div className="folha__secao-titulo">
            <h2 id="folha-fora-titulo" tabIndex={-1}>
              Fora da folha
            </h2>
            {editar && incluiveis.length > 1 ? (
              <Button
                variant="secondary"
                disabled={ocupado}
                onClick={() =>
                  void agir(
                    () =>
                      cliente.incluirPessoas(
                        folha.id,
                        versao,
                        incluiveis.map((p) => p.vinculoId),
                      ),
                    `${plural(incluiveis.length, "pessoa incluída", "pessoas incluídas")} na folha`,
                    "Não foi possível incluir as pessoas.",
                  )
                }
              >
                <IconeAdicionarPessoa tamanho={16} />
                {`Incluir as ${incluiveis.length}`}
              </Button>
            ) : null}
          </div>
          {folha.fora.length === 0 ? (
            <div className="folha__vazio">
              <strong>Ninguém de fora</strong>
              <span>
                Todos os vínculos da empresa ativos no mês estão na folha.
              </span>
            </div>
          ) : (
            <ul className="folha__lista" aria-label="Pessoas fora da folha">
              {folha.fora.map((p) => (
                <li key={p.vinculoId}>
                  <span className="folha__item">
                    <strong>{p.nome}</strong>
                    <span className="folha__suave">
                      {`${rotuloDoVinculo(p.tipoVinculo)} · ${MOTIVO_FORA_DA_FOLHA[p.motivo]}`}
                    </span>
                  </span>
                  {editar && p.podeIncluir ? (
                    <Button
                      variant="secondary"
                      disabled={ocupado}
                      aria-label={`Incluir ${p.nome}`}
                      onClick={() =>
                        void agir(
                          () =>
                            cliente.incluirPessoas(folha.id, versao, [
                              p.vinculoId,
                            ]),
                          `${p.nome} incluída na folha`,
                          "Não foi possível incluir a pessoa.",
                        )
                      }
                    >
                      Incluir
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* ------------------------------------------------- holerites */}
        <section
          id="folha-holerites"
          className="folha__secao"
          aria-labelledby="folha-holerites-titulo"
        >
          <div className="folha__secao-titulo">
            <h2 id="folha-holerites-titulo" tabIndex={-1}>
              Holerites
            </h2>
            <span className="folha__suave">
              {`${holerites.filter((h) => h.enviados > 0).length} de ${pessoasNoTexto(holerites.length)} com holerite`}
            </span>
          </div>
          <p className="folha__nota">
            <IconeInformacao tamanho={16} />
            <span>
              O Evolli não gera holerite. Aqui aparecem os holerites em PDF
              enviados na ficha de cada pessoa (Documentos, categoria Holerite)
              para este mês.
            </span>
          </p>
          {holerites.length > 0 ? (
            <ul className="folha__lista" aria-label="Holerites do mês">
              {holerites.map((h) => (
                <li key={h.folhaPessoaId}>
                  <span className="folha__item">
                    <strong>{h.nome}</strong>
                  </span>
                  {h.enviados > 0 ? (
                    <StatusBadge variant="success">
                      {plural(
                        h.enviados,
                        "holerite enviado",
                        "holerites enviados",
                      )}
                    </StatusBadge>
                  ) : (
                    <StatusBadge>Sem holerite</StatusBadge>
                  )}
                </li>
              ))}
            </ul>
          ) : null}
        </section>

        {/* ------------------------------------------------- histórico */}
        <section
          id="folha-historico"
          className="folha__secao"
          aria-labelledby="folha-historico-titulo"
        >
          <div className="folha__secao-titulo">
            <h2 id="folha-historico-titulo" tabIndex={-1}>
              Histórico
            </h2>
          </div>
          {historico.length === 0 ? (
            <div className="folha__vazio">
              <strong>Sem eventos</strong>
            </div>
          ) : (
            <ul className="folha__lista" aria-label="Histórico da folha">
              {historico.map((e, i) => (
                <li key={`${e.em}-${i}`}>
                  <span className="folha__item">
                    <strong>
                      {EVENTO_DA_FOLHA[e.tipo]}
                      {e.quantidade === null
                        ? ""
                        : e.tipo === "sincronizada"
                          ? ` · ${plural(e.quantidade, "mudança", "mudanças")}`
                          : ` · ${pessoasNoTexto(e.quantidade)}`}
                    </strong>
                    {e.justificativa ? (
                      <span className="folha__suave">{`“${e.justificativa}”`}</span>
                    ) : null}
                  </span>
                  <span className="folha__suave">
                    {`${formatarInstante(e.em)}${e.por ? ` · ${e.por}` : ""}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </PaginaComSecoes>

      {/* ----------------------------------------------------- janelas */}
      <Modal
        aberto={janela === "calcular"}
        titulo="Calcular INSS e IRRF"
        onFechar={() => setJanela(null)}
        bloqueado={ocupado}
        rodape={
          <>
            <Button
              variant="secondary"
              onClick={() => setJanela(null)}
              disabled={ocupado}
            >
              Cancelar
            </Button>
            <Button
              aria-busy={ocupado || undefined}
              disabled={ocupado}
              onClick={() =>
                void agir(
                  () => cliente.calcular(folha.id, { versao }),
                  (r) => textoDoCalculo(r as ResultadoDoCalculo),
                  "Não foi possível calcular.",
                )
              }
            >
              Calcular
            </Button>
          </>
        }
      >
        <div className="folha__janela-texto">
          <p className="folha__suave">
            {`Calcula o INSS e o IRRF de conferência de ${plural(folha.pessoas.length, "pessoa", "pessoas")}: o INSS pela tabela da competência e o IRRF pela tabela em vigor na data de pagamento. Estágio tem só IRRF; PJ e outros vínculos não entram.`}
          </p>
          <p className="folha__suave">
            Onde já há valor digitado ou informado pela contabilidade, nada
            muda: se ficar mais de 5 % longe do cálculo, vira alerta. O valor
            oficial é o da contabilidade.
          </p>
        </div>
      </Modal>

      <Modal
        aberto={janela === "enviar"}
        titulo="Enviar para conferência"
        onFechar={() => setJanela(null)}
        bloqueado={ocupado}
        rodape={
          <>
            <Button
              variant="secondary"
              onClick={() => setJanela(null)}
              disabled={ocupado}
            >
              Cancelar
            </Button>
            <Button
              aria-busy={ocupado || undefined}
              disabled={ocupado}
              onClick={() =>
                void agir(
                  () => cliente.enviarParaConferencia(folha.id, versao),
                  "Folha enviada para conferência",
                  "Não foi possível enviar a folha.",
                )
              }
            >
              Enviar
            </Button>
          </>
        }
      >
        <p className="folha__suave">
          {`A folha de ${mes} fica só para leitura enquanto é conferida. ${plural(folha.conferencia.bloqueios, "bloqueio", "bloqueios")} e ${plural(folha.conferencia.alertas, "alerta", "alertas")} no momento.`}
        </p>
      </Modal>

      <JanelaDeJustificativa
        key={`devolver-${janela === "devolver"}`}
        aberto={janela === "devolver"}
        titulo="Devolver para ajustes"
        descricao="A folha volta a ficar em preparação."
        rotulo="O que precisa de ajuste"
        confirmar="Devolver"
        obrigatoria={false}
        enviando={ocupado}
        erroDoServidor={erroDaJanela}
        onFechar={() => {
          setJanela(null);
          setErroDaJanela(null);
        }}
        onConfirmar={(j) =>
          void agir(
            () => cliente.devolverParaAjustes(folha.id, versao, j || undefined),
            "Folha devolvida para ajustes",
            "Não foi possível devolver a folha.",
            { emJanela: true },
          )
        }
      />

      <Modal
        aberto={janela === "fechar"}
        titulo={`Fechar a folha de ${mes}`}
        onFechar={() => {
          setJanela(null);
          setCiente(false);
          setErroDaJanela(null);
        }}
        bloqueado={ocupado}
        rodape={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setJanela(null);
                setCiente(false);
              }}
              disabled={ocupado}
            >
              Cancelar
            </Button>
            <Button
              aria-busy={ocupado || undefined}
              disabled={
                ocupado ||
                folha.conferencia.bloqueios > 0 ||
                (folha.conferencia.alertas > 0 && !ciente)
              }
              onClick={() =>
                void agir(
                  () => cliente.fechar(folha.id, versao, ciente),
                  "Folha fechada no Evolli",
                  "Não foi possível fechar a folha.",
                  { emJanela: true },
                )
              }
            >
              Fechar folha
            </Button>
          </>
        }
      >
        <div className="folha__formulario">
          <p className="folha__suave">
            Fechar trava os valores desta competência no Evolli. Não envia nada
            ao governo, ao banco nem às pessoas, e não substitui a folha
            oficial.
          </p>
          {folha.conferencia.bloqueios > 0 ? (
            <p className="folha__erro" role="alert">
              {`Há ${plural(folha.conferencia.bloqueios, "bloqueio", "bloqueios")}. Devolva para ajustes e resolva antes de fechar.`}
            </p>
          ) : folha.conferencia.alertas > 0 ? (
            <label className="folha__ciente">
              <input
                type="checkbox"
                checked={ciente}
                onChange={(e) => setCiente(e.target.checked)}
              />
              <span>
                {folha.conferencia.alertas === 1
                  ? "Conferi o alerta e quero fechar mesmo assim."
                  : `Conferi os ${folha.conferencia.alertas} alertas e quero fechar mesmo assim.`}
              </span>
            </label>
          ) : null}
          {erroDaJanela ? (
            <p className="folha__erro" role="alert">
              {erroDaJanela}
            </p>
          ) : null}
        </div>
      </Modal>

      <JanelaDeJustificativa
        key={`reabrir-${janela === "reabrir"}`}
        aberto={janela === "reabrir"}
        titulo={`Reabrir a folha de ${mes}`}
        descricao="A folha volta a ficar em preparação. A reabertura fica no histórico."
        rotulo="Motivo da reabertura"
        confirmar="Reabrir"
        obrigatoria
        enviando={ocupado}
        erroDoServidor={erroDaJanela}
        onFechar={() => {
          setJanela(null);
          setErroDaJanela(null);
        }}
        onConfirmar={(j) =>
          void agir(
            () => cliente.reabrir(folha.id, versao, j),
            "Folha reaberta",
            "Não foi possível reabrir a folha.",
            { emJanela: true },
          )
        }
      />
    </div>
  );
}

function ItemDaConferencia({
  codigo,
  quantidade,
  onFiltrar,
}: {
  readonly codigo: CodigoDeInconsistencia;
  readonly quantidade: number;
  readonly onFiltrar: (() => void) | null;
}) {
  const t = CONFERENCIA[codigo];
  const bloqueia = NIVEL_DA_CONFERENCIA[codigo] === "bloqueia";
  return (
    <li>
      <span className="folha__item">
        <strong>{t.titulo}</strong>
        <span className="folha__suave">{t.texto}</span>
      </span>
      <span className="folha__selos">
        <StatusBadge variant={bloqueia ? "danger" : "warning"}>
          {`${bloqueia ? "Bloqueio" : "Alerta"} · ${pessoasNoTexto(quantidade)}`}
        </StatusBadge>
        {onFiltrar ? (
          <Button variant="subtle" onClick={onFiltrar}>
            Ver pessoas
          </Button>
        ) : null}
      </span>
    </li>
  );
}

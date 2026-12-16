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
  GrupoDaColuna,
  ItemDoCalculo,
  LancamentoDaFolha,
  OcorrenciaDaPessoa,
  SugestaoDaEscala,
  PreviaDaPessoa,
  ResultadoDoCalculo,
  RubricaDaFolha,
} from "../../api/folhaClient";
import { Button, FormField, Modal, StatusBadge } from "../../components";
import {
  formatarCompetenciaPorExtenso,
  formatarDiaCivil,
} from "../../format/data";
import { formatarCentavos } from "../../format/moeda";
import { plural } from "../../format/plural";
import { IconeInformacao } from "../../ui/icones";
import { Esqueleto } from "../../ui/movimento";
import { rotuloDoTipoDeAusencia } from "../calendario/regrasDoCalendario";
import { rotuloDoVinculo } from "../portal/textosDoPortal";
import { MenuDeAcoes } from "../dashboard/MenuDeAcoes";
import { baixarArquivo } from "../dashboard/exportacao";
import {
  JanelaDeJustificativa,
  Voltar,
  exportarPreviaDaPessoa,
} from "./comunsDaFolha";
import {
  AlertasDaPessoa,
  Avatar,
  BlocoDoGrupo,
  CartaoDoLiquido,
  DadosDoCadastro,
  NavegacaoDasPessoas,
  ObservacaoDaPessoa,
  TOM_DO_VINCULO,
  UltimosMeses,
  maiorDesconto,
} from "./PartesDaPessoa";
import { DaEscalaDoMes } from "./DaEscalaDoMes";
import { BLOCOS, efeitoNoLiquido, rotuloDaColuna } from "./regrasDaPessoa";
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
  textoDoCalculo,
  valorParaApi,
} from "./textosDaFolha";

const AUTOMATICAS = new Set(["cadastro", "beneficio", "ausencia"]);

/** O que a ocorrência fez na folha. */
const DESCONTO_DA_OCORRENCIA: Readonly<
  Record<NonNullable<OcorrenciaDaPessoa["desconto"]>, string>
> = {
  na_folha: "descontada na folha",
  pendente: "desconto a atualizar",
  nao_desconta: "registrada sem desconto",
  sem_dia: "sem dia de trabalho a descontar",
};

type Janela =
  | { tipo: "novo"; grupo: GrupoDaColuna }
  | {
      tipo: "ajustar";
      lancamento: LancamentoDaFolha;
      valorInicial?: number | undefined;
    }
  | { tipo: "remover"; lancamento: LancamentoDaFolha }
  | { tipo: "tirar" }
  | null;

export function PreviaDaPessoaTela({
  cliente,
  folhaId,
  folhaPessoaId,
  onVoltar,
  onAbrirPessoa,
  onAbrirFolha,
  onAbrirFicha,
  onAviso,
}: {
  readonly cliente: ClienteDaFolha;
  readonly folhaId: string;
  readonly folhaPessoaId: string;
  readonly onVoltar: () => void;
  readonly onAbrirPessoa: (folhaPessoaId: string) => void;
  readonly onAbrirFolha: (folhaId: string) => void;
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
  // Entrega 5 — edição na linha: o que se digita, o último salvo (desfazer).
  const [digitando, setDigitando] = useState<{
    rubricaId: string;
    centavos: number;
  } | null>(null);
  const [salvo, setSalvo] = useState<{
    coluna: RubricaDaFolha;
    de: number;
    para: number;
  } | null>(null);
  const [gravando, setGravando] = useState(false);
  const [mensagem, setMensagem] = useState<string | null>(null);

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

  /** Grava uma célula (o valor visto vai junto) e recarrega a prévia. */
  async function gravar(
    c: RubricaDaFolha,
    de: number,
    para: number,
    desfazendo = false,
    sugestao?: SugestaoDaEscala["id"],
  ) {
    if (gravando) return;
    setGravando(true);
    setMensagem(null);
    try {
      const r = await cliente.gravarCelulas(folhaId, {
        celulas: [
          {
            folhaPessoaId,
            rubricaId: c.id,
            de,
            para,
            ...(sugestao ? { sugestao } : {}),
          },
        ],
      });
      if (r.ok) setSalvo(desfazendo ? null : { coluna: c, de, para });
      else {
        setSalvo(null);
        setMensagem(
          "O valor mudou em outra aba ou por outra pessoa. Os dados foram recarregados: confira e digite de novo.",
        );
      }
      await carregar();
    } catch (e) {
      setSalvo(null);
      setMensagem(mensagemDoErro(e, "Não foi possível salvar o valor."));
      await carregar();
    } finally {
      setGravando(false);
    }
  }

  async function usarCalculo(rubricaId: string) {
    if (!previa || gravando) return;
    setGravando(true);
    setMensagem(null);
    try {
      const r: ResultadoDoCalculo = await cliente.calcular(folhaId, {
        versao: previa.versao,
        folhaPessoaIds: [folhaPessoaId],
        usar: [{ folhaPessoaId, rubricaId }],
      });
      setSalvo(null);
      onAviso(textoDoCalculo(r));
      await carregar();
    } catch (e) {
      setMensagem(mensagemDoErro(e, "Não foi possível usar o cálculo."));
      await carregar();
    } finally {
      setGravando(false);
    }
  }

  async function baixarPdf() {
    try {
      const a = await cliente.pdfDaPessoa(folhaId, folhaPessoaId);
      baixarArquivo(a.blob, a.nome, "application/pdf");
    } catch {
      onAviso("Não foi possível gerar o PDF.", "erro");
    }
  }

  async function baixarExcel(p: PreviaDaPessoa) {
    const erro = await exportarPreviaDaPessoa(p);
    if (erro) onAviso(erro, "erro");
  }

  async function salvarObservacao(texto: string): Promise<boolean> {
    try {
      const r = await cliente.observacao(folhaId, folhaPessoaId, texto);
      setPrevia((x) => (x ? { ...x, observacao: r.observacao } : x));
      return true;
    } catch (e) {
      onAviso(
        mensagemDoErro(e, "Não foi possível salvar a observação."),
        "erro",
      );
      return false;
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
        <div className="folha__carregando">
          <Esqueleto rotulo="Carregando a prévia…" linhas={8} />
        </div>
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
  const efeito = efeitoNoLiquido(previa.colunas, previa.celulas, digitando);
  const maior = p.totais.liquido < 0 ? maiorDesconto(previa) : null;
  const salario = previa.lancamentos.find((l) => l.codigo === "SALARIO_BASE");
  // As que viraram cartão de alerta não se repetem na lista.
  const cobertas = new Set([
    "liquido_negativo",
    "encargo_divergente",
    "desligado_no_mes",
    ...(previa.proporcional ? ["admitido_no_mes"] : []),
  ]);
  const outras = p.inconsistencias.filter((i) => !cobertas.has(i.codigo));
  const acoesDoMenu = [
    {
      id: "pdf",
      rotulo: "Baixar prévia em PDF",
      descricao: "Conferência interna, com a observação",
      aoEscolher: () => void baixarPdf(),
    },
    {
      id: "excel",
      rotulo: "Baixar prévia em Excel",
      descricao: "Colunas, mês anterior e cálculo",
      aoEscolher: () => void baixarExcel(previa),
    },
    {
      id: "cadastro",
      rotulo: "Abrir cadastro da pessoa",
      descricao: "Salário, contrato e lotação",
      aoEscolher: () => onAbrirFicha(p.colaboradorId),
    },
    ...(editar
      ? [
          {
            id: "tirar",
            rotulo: "Tirar desta competência",
            descricao: `Só na folha de ${mes}`,
            aoEscolher: () => setJanela({ tipo: "tirar" }),
          },
        ]
      : []),
  ];

  return (
    <div className="folha">
      <header className="folha__cabecalho">
        <Voltar rotulo={`Folha de ${mes}`} onClick={onVoltar} />
        <div className="folha__titulos folha__titulos--pessoa">
          <Avatar nome={p.nome} />
          <div>
            <h1 id={FOLHA_TITULO_ID} className="folha__titulo" tabIndex={-1}>
              {p.nome}
              <StatusBadge variant={TOM_DO_VINCULO[p.tipoVinculo] ?? "neutral"}>
                {rotuloDoVinculo(p.tipoVinculo)}
              </StatusBadge>
              <StatusBadge variant={situacao.tom}>
                {situacao.rotulo}
              </StatusBadge>
            </h1>
            <p className="folha__subtitulo">
              {[
                p.cargo,
                p.departamento,
                p.matricula ? `Matrícula ${p.matricula}` : null,
                `Folha de ${mes}`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
        </div>
        <div className="folha__acoes">
          <span className="folha__salvo" aria-live="polite">
            {gravando ? (
              "Salvando…"
            ) : mensagem ? (
              <span className="folha__negativo" role="alert">
                {mensagem}
              </span>
            ) : salvo ? (
              <>
                {`Salvo: ${rotuloDaColuna(salvo.coluna, p.tipoVinculo)}`}
                {editar ? (
                  <Button
                    variant="subtle"
                    onClick={() =>
                      void gravar(salvo.coluna, salvo.para, salvo.de, true)
                    }
                  >
                    Desfazer
                  </Button>
                ) : null}
              </>
            ) : null}
          </span>
          <NavegacaoDasPessoas
            lista={previa.lista}
            atual={folhaPessoaId}
            onAbrir={onAbrirPessoa}
          />
          <MenuDeAcoes assunto={p.nome} nome="Mais ações" acoes={acoesDoMenu} />
        </div>
      </header>

      <div className="folha__pessoa-grade">
        <div className="folha__pessoa-principal">
          <AlertasDaPessoa
            previa={previa}
            editar={editar}
            ocupado={gravando || ocupado}
            acoes={{
              onCorrigirDesconto: () =>
                document
                  .querySelector<HTMLInputElement>(
                    '[data-maior-desconto="true"]',
                  )
                  ?.focus(),
              onUsarCalculo: (id) => void usarCalculo(id),
              onPagarMesCheio: () =>
                salario &&
                setJanela({
                  tipo: "ajustar",
                  lancamento: salario,
                  valorInicial: previa.proporcional?.cheio,
                }),
              onUsarSugerido: () =>
                salario &&
                setJanela({
                  tipo: "ajustar",
                  lancamento: salario,
                  valorInicial: previa.proporcional?.sugerido,
                }),
              onTirar: () => setJanela({ tipo: "tirar" }),
              onAbrirFolha: onVoltar,
            }}
          />

          {outras.length > 0 ? (
            <section
              className="folha__secao"
              aria-labelledby="previa-conferencia"
            >
              <div className="folha__secao-titulo">
                <h2 id="previa-conferencia">Conferência</h2>
              </div>
              <ul className="folha__lista">
                {outras.map((i) => (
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

          {BLOCOS.map((g) => (
            <BlocoDoGrupo
              key={g}
              grupo={g}
              previa={previa}
              editar={editar}
              ocupado={gravando || ocupado}
              digitando={digitando}
              maiorDesconto={maior?.id ?? null}
              acoes={{
                onDigitar: (rubricaId, centavos) =>
                  setDigitando(
                    centavos === null ? null : { rubricaId, centavos },
                  ),
                onGravar: (c, de, para) => void gravar(c, de, para),
                onAjustar: (l) => setJanela({ tipo: "ajustar", lancamento: l }),
                onRemover: (l) => setJanela({ tipo: "remover", lancamento: l }),
                onUsarCalculo: (id) => void usarCalculo(id),
                onIncluir: (grupo) => setJanela({ tipo: "novo", grupo }),
              }}
            />
          ))}

          <section
            className="folha__secao"
            aria-labelledby="previa-ocorrencias"
          >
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
                      {`${plural(o.diasNoMes, "dia", "dias")} no mês · ${o.desconto ? DESCONTO_DA_OCORRENCIA[o.desconto] : "sem valor na folha"}`}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <UltimosMeses previa={previa} onAbrirFolha={onAbrirFolha} />

          <details className="folha__secao folha__memoria-final">
            <summary>Memória de cálculo do líquido</summary>
            <ul className="folha__memoria">
              {previa.memoria.map((linha, i) => (
                <li key={i}>{linha}</li>
              ))}
            </ul>
            <p className="folha__nota">
              <IconeInformacao tamanho={16} />
              <span>
                Líquido = proventos − descontos. Informativos (como o FGTS) não
                mudam o líquido. O Evolli calcula INSS e IRRF só para
                conferência: o valor oficial é o da contabilidade.
              </span>
            </p>
          </details>
        </div>

        <aside className="folha__pessoa-lateral" aria-label="Resumo da pessoa">
          <CartaoDoLiquido
            previa={previa}
            efeito={efeito}
            digitando={digitando}
          />
          {p.calculo ? <ComoCalculou calculo={p.calculo} /> : null}
          <DaEscalaDoMes
            cliente={cliente}
            previa={previa}
            editar={editar}
            ocupado={gravando || ocupado}
            onUsar={(c, s) =>
              void gravar(
                c,
                previa.celulas[c.id]?.centavos ?? 0,
                s.centavos ?? 0,
                false,
                s.id,
              )
            }
            onAviso={onAviso}
          />
          <DadosDoCadastro
            previa={previa}
            editar={editar}
            onAbrirFicha={() => onAbrirFicha(p.colaboradorId)}
          />
          <ObservacaoDaPessoa
            key={`${folhaPessoaId}-${previa.observacao ?? ""}`}
            valor={previa.observacao}
            editar={editar}
            onSalvar={salvarObservacao}
          />
        </aside>
      </div>

      {/* ------------------------------------------------------ janelas */}
      {janela?.tipo === "novo" || janela?.tipo === "ajustar" ? (
        <JanelaDoLancamento
          key={janela.tipo === "ajustar" ? janela.lancamento.id : janela.grupo}
          rubricas={
            janela.tipo === "novo"
              ? disponiveis.filter((r) => r.grupo === janela.grupo)
              : disponiveis
          }
          lancamento={janela.tipo === "ajustar" ? janela.lancamento : null}
          {...(janela.tipo === "ajustar" && janela.valorInicial !== undefined
            ? { valorInicial: janela.valorInicial }
            : {})}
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
            descricao="O valor veio do cadastro, de Benefícios ou de Férias e ausências. A atualização com o cadastro não o traz de volta."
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
  valorInicial,
  ocupado,
  erro,
  campos,
  onFechar,
  onSalvar,
}: {
  readonly rubricas: readonly RubricaDaFolha[];
  readonly lancamento: LancamentoDaFolha | null;
  /** O valor sugerido no campo (ex.: o mês cheio da admissão). */
  readonly valorInicial?: number;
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
    valorInicial !== undefined
      ? centavosParaCampo(valorInicial)
      : lancamento
        ? centavosParaCampo(lancamento.centavos)
        : "",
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
              {rubrica.codigo === "FGTS"
                ? "O Evolli não calcula este valor."
                : "O cálculo do Evolli é só para conferência."}{" "}
              Lance o que a contabilidade informou: ele entra com essa origem.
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

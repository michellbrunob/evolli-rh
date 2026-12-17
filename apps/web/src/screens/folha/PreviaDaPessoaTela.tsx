/**
 * T258 — a prévia individual: lançamentos com origem, memória e histórico,
 * ocorrências do mês (férias e ausências, sem valor), conferência e o
 * líquido do mês anterior. Em preparação, RH e DP lançam, ajustam (com
 * justificativa no que veio do cadastro ou de Benefícios), removem e tiram
 * a pessoa da competência.
 */
import { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  ErroDaFolha,
  type CalculoDaPessoa,
  type ClienteDaFolha,
  type GrupoDaColuna,
  type ItemDoCalculo,
  type LancamentoDaFolha,
  type OcorrenciaDaPessoa,
  type SugestaoDaEscala,
  type PreviaDaPessoa,
  type ResultadoDoCalculo,
  type RubricaDaFolha,
} from "../../api/folhaClient";
import { useEdicaoEmAndamento } from "../../app/edicoesPendentes";
import { Button, FormField, Modal, StatusBadge } from "../../components";
import {
  formatarCompetenciaPorExtenso,
  formatarDiaCivil,
} from "../../format/data";
import { formatarCentavos } from "../../format/moeda";
import { plural } from "../../format/plural";
import { IconeAviso, IconeInformacao } from "../../ui/icones";
import { Esqueleto } from "../../ui/movimento";
import { rotuloDoTipoDeAusencia } from "../calendario/regrasDoCalendario";
import { rotuloDoVinculo } from "../portal/textosDoPortal";
import { MenuDeAcoes } from "../dashboard/MenuDeAcoes";
import { baixarArquivo } from "../dashboard/exportacao";
import {
  type Avisar,
  JanelaDeJustificativa,
  Voltar,
  exportarPreviaDaPessoa,
  useSairAposGravar,
  useSairDepoisDeSalvar,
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
  salarioProporcional,
} from "./PartesDaPessoa";
import { DaEscalaDoMes } from "./DaEscalaDoMes";
import { type AntesDaCelula, comoEstava } from "./regrasDaPlanilha";
import {
  BLOCOS,
  TITULO_DO_BLOCO,
  efeitoNoLiquido,
  rotuloDaColuna,
} from "./regrasDaPessoa";
import {
  CONFERENCIA,
  FOLHA_TITULO_ID,
  LIMITES_DA_FOLHA,
  NATUREZA_DA_RUBRICA,
  ORIGEM_DO_LANCAMENTO,
  SITUACAO_DA_FOLHA,
  centavosParaCampo,
  linhaDaMemoria,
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

/** Um valor a gravar, com o que a célula tinha antes (para desfazer). */
interface Gravacao {
  readonly coluna: RubricaDaFolha;
  readonly de: number;
  readonly para: number;
  readonly como: AntesDaCelula;
  readonly vazio?: boolean;
  readonly desfazendo?: boolean;
  readonly sugestao?: SugestaoDaEscala["id"];
}

type Janela =
  | { tipo: "novo"; grupo: GrupoDaColuna }
  | { tipo: "salario"; coluna: RubricaDaFolha }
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
  onVoltar: voltar,
  onAbrirPessoa: abrirPessoa,
  onAbrirFolha: abrirFolha,
  onAbrirFicha: abrirFicha,
  onColunas: abrirColunas,
  onAviso,
}: {
  readonly cliente: ClienteDaFolha;
  readonly folhaId: string;
  readonly folhaPessoaId: string;
  readonly onVoltar: () => void;
  readonly onAbrirPessoa: (folhaPessoaId: string) => void;
  readonly onAbrirFolha: (folhaId: string) => void;
  readonly onAbrirFicha: (colaboradorId: string) => void;
  readonly onColunas: () => void;
  readonly onAviso: Avisar;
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
  const [salvo, setSalvo] = useState<Gravacao | null>(null);
  // O que está indo para o servidor e o que não chegou lá (sem conexão).
  const [gravando, setGravando] = useState<ReadonlyMap<string, number>>(
    new Map(),
  );
  const [falhas, setFalhas] = useState<ReadonlyMap<string, Gravacao>>(
    new Map(),
  );
  const [calculando, setCalculando] = useState(false);
  const filaRef = useRef<Promise<void>>(Promise.resolve());
  const previaRef = useRef<PreviaDaPessoa | null>(null);
  const leitura = useRef(0);
  const [mensagem, setMensagem] = useState<string | null>(null);

  // Quem chama muda a cada render; a leitura não deve recomeçar por isso.
  const saidas = useRef({ voltar, onAviso });
  saidas.current = { voltar, onAviso };

  const carregar = useCallback(async () => {
    const minha = ++leitura.current;
    try {
      const [p, r] = await Promise.all([
        cliente.pessoa(folhaId, folhaPessoaId),
        cliente.rubricas(),
      ]);
      if (minha !== leitura.current) return;
      setFalhou(null);
      previaRef.current = p;
      setPrevia(p);
      setRubricas(r);
    } catch (e) {
      if (minha !== leitura.current) return;
      if (e instanceof ErroDaFolha && e.status === 404) {
        saidas.current.onAviso("Esta pessoa não está mais nesta folha", "erro");
        saidas.current.voltar();
        return;
      }
      setFalhou(mensagemDoErro(e, "Não foi possível carregar a prévia."));
    }
  }, [cliente, folhaId, folhaPessoaId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const salvando = gravando.size > 0 || calculando;
  const sair = useSairDepoisDeSalvar(salvando);
  const onVoltar = () => sair(voltar);
  const onAbrirPessoa = (id: string) => sair(() => abrirPessoa(id));
  const onAbrirFolha = (id: string) => sair(() => abrirFolha(id));
  const onAbrirFicha = (id: string) => sair(() => abrirFicha(id));
  const onColunas = () => sair(abrirColunas);
  useEdicaoEmAndamento("Valores da pessoa na folha", {
    pendente: falhas.size > 0 || digitando !== null,
    salvando,
  });
  const sairAposGravar = useSairAposGravar(ocupado || salvando);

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

  const vistoEm = (rubricaId: string) =>
    previaRef.current?.celulas[rubricaId]?.centavos ?? 0;
  const tirarDaGravacao = (rubricaId: string) =>
    setGravando((m) => {
      const n = new Map(m);
      n.delete(rubricaId);
      return n;
    });

  /**
   * Grava uma célula (o valor visto vai junto) e recarrega a prévia. Uma de
   * cada vez, na ordem: o resto da tela segue livre enquanto isso.
   */
  function gravar(g: Gravacao): void {
    setGravando((m) => new Map(m).set(g.coluna.id, g.para));
    setFalhas((m) => {
      const n = new Map(m);
      n.delete(g.coluna.id);
      return n;
    });
    setMensagem(null);
    filaRef.current = filaRef.current.then(() => gravarAgora(g));
  }

  async function gravarAgora(g: Gravacao): Promise<void> {
    try {
      const r = await cliente.gravarCelulas(folhaId, {
        celulas: [
          {
            folhaPessoaId,
            rubricaId: g.coluna.id,
            de: g.de,
            para: g.para,
            ...(g.vazio ? { vazio: true } : {}),
            ...(g.sugestao ? { sugestao: g.sugestao } : {}),
          },
        ],
      });
      if (r.ok) setSalvo(g.desfazendo ? null : g);
      else {
        setSalvo(null);
        const motivo = r.conflitos[0]?.motivo;
        setMensagem(
          motivo === "bloqueada"
            ? "Este valor não aceita mais digitação. Os dados foram recarregados."
            : motivo === "removido"
              ? "A pessoa saiu desta folha. O valor não foi salvo."
              : "O valor mudou em outra aba ou por outra pessoa. Os dados foram recarregados: confira e digite de novo.",
        );
      }
      await carregar();
    } catch (e) {
      setSalvo(null);
      const recusou =
        e instanceof ErroDaFolha && e.status >= 400 && e.status < 500;
      if (recusou) {
        setMensagem(mensagemDoErro(e, "Não foi possível salvar o valor."));
        await carregar();
      } else {
        // Sem conexão: o valor fica na tela, para tentar de novo.
        setFalhas((m) => new Map(m).set(g.coluna.id, g));
      }
    } finally {
      tirarDaGravacao(g.coluna.id);
    }
  }

  async function usarCalculo(rubricaId: string, desfazendo = false) {
    if (calculando) return;
    setCalculando(true);
    setMensagem(null);
    await filaRef.current;
    const atual = previaRef.current;
    const coluna = atual?.colunas.find((c) => c.id === rubricaId);
    const celula = atual?.celulas[rubricaId];
    try {
      if (!atual) return;
      const r: ResultadoDoCalculo = await cliente.calcular(folhaId, {
        versao: atual.versao,
        folhaPessoaIds: [folhaPessoaId],
        usar: [{ folhaPessoaId, rubricaId }],
      });
      const calculado = celula?.calculado ?? null;
      setSalvo(
        coluna && !desfazendo && calculado !== null
          ? {
              coluna,
              de: celula?.centavos ?? 0,
              para: calculado,
              como: comoEstava(coluna, celula, undefined),
            }
          : null,
      );
      onAviso(textoDoCalculo(r));
      await carregar();
    } catch (e) {
      setMensagem(mensagemDoErro(e, "Não foi possível usar o cálculo."));
      await carregar();
    } finally {
      setCalculando(false);
    }
  }

  /** Volta ao que estava: um valor, vazio ou o cálculo. */
  function desfazer(g: Gravacao) {
    if (g.como === "calculado") {
      void usarCalculo(g.coluna.id, true);
      return;
    }
    gravar({
      coluna: g.coluna,
      de: g.para,
      para: g.de,
      como: "valor",
      desfazendo: true,
      ...(g.como === "vazio" ? { vazio: true } : {}),
    });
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

  if (falhou && !previa) {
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
        <div className="folha__pessoa-grade">
          <div className="folha__carregando">
            <Esqueleto rotulo="Carregando a prévia…" linhas={10} />
          </div>
          <div className="folha__carregando">
            <Esqueleto rotulo="Carregando o resumo…" linhas={6} />
          </div>
        </div>
      </div>
    );
  }

  // O que se digitou já conta na tela enquanto vai (ou espera) gravar.
  const aGravar = new Map<string, number>(
    [...falhas].map(([k, g]) => [k, g.para] as const),
  );
  for (const [k, v] of gravando) aGravar.set(k, v);
  const vista: PreviaDaPessoa = comOsValores(previa, aGravar);
  const p = vista.pessoa;
  const mes = formatarCompetenciaPorExtenso(previa.competencia);
  const editar = previa.permissoes.editar && previa.situacao === "aberta";
  const versao = previa.versao;
  const situacao = SITUACAO_DA_FOLHA[previa.situacao];
  const disponiveis = rubricas.filter(
    (r) => r.ativa && !r.automatica && r.editavel !== false,
  );
  const efeito = efeitoNoLiquido(vista.colunas, vista.celulas, digitando);
  const maior = p.totais.liquido < 0 ? maiorDesconto(vista) : null;
  const salario = previa.lancamentos.find((l) => l.codigo === "SALARIO_BASE");
  const colunaDoSalario = previa.colunas.find(
    (c) => c.codigo === "SALARIO_BASE",
  );
  // As que viraram cartão de alerta não se repetem na lista.
  const cobertas = new Set([
    "liquido_negativo",
    "encargo_divergente",
    "desligado_no_mes",
    ...(salarioProporcional(previa) ? ["admitido_no_mes"] : []),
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
            {salvando ? (
              "Salvando…"
            ) : falhas.size > 0 ? (
              <span className="folha__negativo" role="alert">
                {`${plural(falhas.size, "valor não foi salvo", "valores não foram salvos")}: sem conexão com o servidor.`}
                <Button
                  variant="subtle"
                  onClick={() => [...falhas.values()].forEach(gravar)}
                >
                  Tentar de novo
                </Button>
                <Button
                  variant="subtle"
                  onClick={() => {
                    setFalhas(new Map());
                    void carregar();
                  }}
                >
                  Descartar
                </Button>
              </span>
            ) : mensagem ? (
              <span className="folha__negativo" role="alert">
                {mensagem}
              </span>
            ) : salvo ? (
              <>
                {`Salvo: ${rotuloDaColuna(salvo.coluna, p.tipoVinculo)}`}
                {editar ? (
                  <Button variant="subtle" onClick={() => desfazer(salvo)}>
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

      {falhou ? (
        <div className="folha__aviso-linha folha__aviso-fila" role="alert">
          <span>
            <strong>Os dados não foram atualizados.</strong> {falhou}
          </span>
          <Button variant="secondary" onClick={() => void carregar()}>
            Tentar novamente
          </Button>
        </div>
      ) : null}

      <div className="folha__pessoa-grade">
        <div className="folha__pessoa-principal">
          <AlertasDaPessoa
            previa={vista}
            editar={editar}
            ocupado={salvando || ocupado}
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
              onLancarSalario: colunaDoSalario
                ? () => setJanela({ tipo: "salario", coluna: colunaDoSalario })
                : null,
              onIncluirVerba: () =>
                setJanela({ tipo: "novo", grupo: "ganhos" }),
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
              previa={vista}
              editar={editar}
              ocupado={salvando || ocupado}
              salvando={new Set(gravando.keys())}
              digitando={digitando}
              maiorDesconto={maior?.id ?? null}
              acoes={{
                onDigitar: (rubricaId, centavos) =>
                  setDigitando(
                    centavos === null ? null : { rubricaId, centavos },
                  ),
                onGravar: (c, para) =>
                  gravar({
                    coluna: c,
                    de: vistoEm(c.id),
                    para,
                    como: comoEstava(c, previa.celulas[c.id], undefined),
                  }),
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
                <li key={i}>{linhaDaMemoria(linha)}</li>
              ))}
            </ul>
            <p className="folha__nota">
              <IconeInformacao tamanho={16} />
              <span>
                Líquido = ganhos + adicionais − descontos. O custo da empresa
                (como o FGTS) não muda o líquido.
              </span>
            </p>
          </details>
        </div>

        <aside className="folha__pessoa-lateral" aria-label="Resumo da pessoa">
          <CartaoDoLiquido
            previa={vista}
            efeito={efeito}
            digitando={digitando}
          />
          {p.calculo ? <ComoCalculou calculo={p.calculo} /> : null}
          <DaEscalaDoMes
            cliente={cliente}
            previa={previa}
            editar={editar}
            ocupado={salvando || ocupado}
            onUsar={(c, s) =>
              gravar({
                coluna: c,
                de: vistoEm(c.id),
                para: s.centavos ?? 0,
                como: comoEstava(c, previa.celulas[c.id], undefined),
                sugestao: s.id,
              })
            }
            onAviso={onAviso}
          />
          <DadosDoCadastro
            previa={previa}
            editar={editar}
            onAbrirFicha={() => onAbrirFicha(p.colaboradorId)}
          />
          <ObservacaoDaPessoa
            key={folhaPessoaId}
            valor={previa.observacao}
            editar={editar}
            onSalvar={salvarObservacao}
          />
        </aside>
      </div>

      {/* ------------------------------------------------------ janelas */}
      {janela?.tipo === "novo" &&
      !disponiveis.some((r) => r.grupo === janela.grupo) ? (
        <Modal
          aberto
          titulo="Nenhuma coluna para lançar"
          onFechar={fecharJanela}
          rodape={
            <>
              <Button variant="secondary" onClick={fecharJanela}>
                Fechar
              </Button>
              <Button onClick={onColunas}>Abrir as colunas</Button>
            </>
          }
        >
          <p className="folha__suave">
            {`A folha não tem coluna visível em ${TITULO_DO_BLOCO[janela.grupo]} que aceite valor digitado. Mostre ou crie uma em Colunas.`}
          </p>
        </Modal>
      ) : janela?.tipo === "novo" ||
        janela?.tipo === "ajustar" ||
        janela?.tipo === "salario" ? (
        <JanelaDoLancamento
          key={
            janela.tipo === "ajustar"
              ? janela.lancamento.id
              : janela.tipo === "salario"
                ? "salario"
                : janela.grupo
          }
          fixa={janela.tipo === "salario" ? janela.coluna : null}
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
            if (janela.tipo !== "ajustar") {
              void agir(
                () =>
                  cliente.lancar(folhaId, folhaPessoaId, versao, {
                    rubricaId: dados.rubricaId,
                    valor: dados.valor,
                    quantidade: dados.quantidade,
                    descricao: dados.descricao,
                    ...(dados.justificativa
                      ? { justificativa: dados.justificativa }
                      : {}),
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
              // Segue na conferência: a próxima, a anterior ou a folha.
              () => {
                const vai = previa.proxima ?? previa.anterior;
                sairAposGravar(() => (vai ? onAbrirPessoa(vai) : onVoltar()));
              },
            )
          }
        />
      ) : null}
    </div>
  );
}

/** A prévia com os valores que ainda vão gravar, já no líquido. */
function comOsValores(
  previa: PreviaDaPessoa,
  valores: ReadonlyMap<string, number>,
): PreviaDaPessoa {
  if (valores.size === 0) return previa;
  const celulas = { ...previa.celulas };
  let liquido = previa.pessoa.totais.liquido;
  for (const [rubricaId, centavos] of valores) {
    const c = celulas[rubricaId];
    if (!c) continue;
    liquido += efeitoNoLiquido(previa.colunas, previa.celulas, {
      rubricaId,
      centavos,
    });
    celulas[rubricaId] = { ...c, centavos, quantos: Math.max(1, c.quantos) };
  }
  return {
    ...previa,
    celulas,
    pessoa: {
      ...previa.pessoa,
      totais: { ...previa.pessoa.totais, liquido },
    },
  };
}

// ------------------------------------------------------- o lançamento

function JanelaDoLancamento({
  rubricas,
  fixa,
  lancamento,
  valorInicial,
  ocupado,
  erro,
  campos,
  onFechar,
  onSalvar,
}: {
  readonly rubricas: readonly RubricaDaFolha[];
  /** Só esta coluna, com justificativa (o salário que não veio). */
  readonly fixa: RubricaDaFolha | null;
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
  const [rubricaId, setRubricaId] = useState(
    fixa?.id ?? lancamento?.rubricaId ?? "",
  );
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
    fixa !== null ||
    (lancamento !== null && AUTOMATICAS.has(lancamento.origem));
  const rubrica = rubricas.find((r) => r.id === rubricaId);

  const valorApi = valorParaApi(valor);
  const quantidadeApi = quantidade.trim() ? valorParaApi(quantidade) : null;
  const j = justificativa.trim();
  const erros: Record<string, string> = {};
  if (tentou) {
    if (!lancamento && !rubricaId) erros.rubricaId = "Escolha a coluna.";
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
      titulo={
        lancamento
          ? `Ajustar ${lancamento.rubrica}`
          : fixa
            ? "Lançar o salário"
            : "Novo lançamento"
      }
      {...(lancamento
        ? {
            descricao: `Origem: ${ORIGEM_DO_LANCAMENTO[lancamento.origem]}. O histórico guarda o valor anterior.`,
          }
        : fixa
          ? {
              descricao: "Só nesta competência. O cadastro da pessoa não muda.",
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
        {!lancamento && !fixa ? (
          <FormField
            id={`${id}-rubrica`}
            label="Coluna"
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
            label={fixa ? "Justificativa" : "Justificativa do ajuste"}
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
  divergente: { rotulo: "Mais de 5% longe do cálculo", tom: "warning" },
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
      <p className="folha__suave">
        Só para conferência: o valor oficial é o da contabilidade.
      </p>
      {calculo.tabelaPrevista ? (
        <p className="folha__nota folha__nota--alerta" role="note">
          <IconeAviso tamanho={16} />
          <span>
            Previsão: a tabela oficial do INSS deste ano ainda não saiu. Os
            valores mudam quando ela entrar no Evolli.
          </span>
        </p>
      ) : null}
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
                  <li key={i}>{linhaDaMemoria(linha)}</li>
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

/**
 * T258 — a folha do mês (paridade P-16, P-23, P-43 e P-44): cabeçalho com a
 * situação (menu das mudanças permitidas), as datas, o indicador de
 * salvamento e as ações; a faixa de meses; os avisos; e a planilha. O resto
 * (incluir, conferência, totais, holerites, histórico, datas) abre em painel
 * lateral. A situação anda: em preparação → em conferência → fechada, com
 * devolução para ajustes e reabertura (só RH, com justificativa).
 */
import { useCallback, useEffect, useRef, useState } from "react";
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
  formatarCompetenciaPorExtenso,
  formatarDiaCivil,
  formatarInstante,
} from "../../format/data";
import { formatarCentavos } from "../../format/moeda";
import { plural } from "../../format/plural";
import {
  IconeAdicionarPessoa,
  IconeAviso,
  IconeCadeado,
  IconeCalendario,
  IconeDescer,
  IconeDocumento,
  IconeEnviar,
  IconeFechar,
  IconeFolha,
  IconeInformacao,
  IconeMaisAcoes,
  IconePlanilha,
  IconeRemover,
  IconeRepetir,
  IconeSecoes,
  IconeSucesso,
  IconeTempo,
} from "../../ui/icones";
import { Esqueleto } from "../../ui/movimento";
import { baixarArquivo } from "../dashboard/exportacao";
import {
  Avatares,
  type ItemDoMenu,
  JanelaDeJustificativa,
  MenuDaFolha,
  Voltar,
  exportarPlanilhaDaFolha,
  exportarPlanilhaDoAno,
  pessoasNoTexto,
} from "./comunsDaFolha";
import { MesesDaFolha } from "./MesesDaFolha";
import {
  ListaDaConferencia,
  PainelDaConferencia,
  PainelDasDatas,
  PainelDeHolerites,
  PainelDeIncluir,
  PainelDoHistorico,
  PainelDosTotais,
} from "./PaineisDaFolha";
import { type EstadoDaPlanilha, PlanilhaDaFolha } from "./PlanilhaDaFolha";
import type { ErrosDosCampos } from "./QuemFazEDatas";
import type { Atalho } from "./regrasDaPlanilha";
import { nomeDoMes } from "./regrasDoAno";
import {
  FOLHA_TITULO_ID,
  NIVEL_DA_CONFERENCIA,
  SITUACAO_DA_FOLHA,
  mensagemDoErro,
  textoDoCalculo,
} from "./textosDaFolha";

type Janela =
  | "enviar"
  | "devolver"
  | "fechar"
  | "reabrir"
  | "calcular"
  | "excluir"
  | "incluir"
  | "conferencia"
  | "totais"
  | "holerites"
  | "historico"
  | "datas"
  | null;

/** O aviso de pessoas fora, dispensado por folha e por conjunto de pessoas. */
const chaveDoAviso = (folhaId: string) => `evolli.folha.fora.${folhaId}`;
const lerDispensa = (folhaId: string): string | null => {
  try {
    return localStorage.getItem(chaveDoAviso(folhaId));
  } catch {
    return null;
  }
};

/** "Salvo sozinho", "Salvando…", "Salvo há 2 min" ou o que não foi salvo. */
function IndicadorDeSalvamento({
  estado,
}: {
  readonly estado: EstadoDaPlanilha | null;
}) {
  const [agora, setAgora] = useState(() => Date.now());
  const salvoEm = estado?.salvoEm ?? null;
  useEffect(() => {
    setAgora(Date.now());
    if (salvoEm === null) return undefined;
    const t = window.setInterval(() => setAgora(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, [salvoEm]);
  if (!estado) return null;
  if (estado.leitura)
    return (
      <span className="folha__salvamento">
        <IconeCadeado tamanho={14} />
        Somente leitura
      </span>
    );
  if (estado.estado === "salvando")
    return (
      <span className="folha__salvamento" role="status">
        <span className="folha__giro" aria-hidden="true" />
        Salvando…
      </span>
    );
  if (estado.pendentes > 0)
    return (
      <span className="folha__salvamento folha__salvamento--erro" role="status">
        <IconeAviso tamanho={14} />
        {plural(
          estado.pendentes,
          "alteração não salva",
          "alterações não salvas",
        )}
      </span>
    );
  const minutos =
    salvoEm === null ? null : Math.floor(Math.max(0, agora - salvoEm) / 60_000);
  return (
    <span className="folha__salvamento" role="status">
      <IconeSucesso tamanho={14} />
      {minutos === null
        ? "Salva sozinho"
        : minutos === 0
          ? "Salvo agora"
          : `Salvo há ${minutos} min`}
    </span>
  );
}

export function FolhaDaCompetenciaTela({
  cliente,
  folhaId,
  hoje,
  incluirAoAbrir = false,
  onVoltar,
  onAbrirFolha,
  onAbrirPessoa,
  onColunas,
  onAviso,
}: {
  readonly cliente: ClienteDaFolha;
  readonly folhaId: string;
  /** A competência de hoje (AAAA-MM). */
  readonly hoje: string;
  /** Vindo do êxito da primeira folha: abre quem ficou de fora. */
  readonly incluirAoAbrir?: boolean;
  readonly onVoltar: (ano: number | null) => void;
  readonly onAbrirFolha: (folhaId: string) => void;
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
  const [janela, setJanela] = useState<Janela>(
    incluirAoAbrir ? "incluir" : null,
  );
  const [atalho, setAtalho] = useState<Atalho>("todos");
  const [erroDaJanela, setErroDaJanela] = useState<string | null>(null);
  const [recusas, setRecusas] = useState<ErrosDosCampos>({});
  const [ciente, setCiente] = useState(false);
  const [estado, setEstado] = useState<EstadoDaPlanilha | null>(null);
  const [dispensado, setDispensado] = useState(() => lerDispensa(folhaId));
  const planilhaRef = useRef<HTMLDivElement>(null);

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

  const aoSalvar = useCallback(() => void carregar(), [carregar]);

  const fecharJanela = () => {
    setJanela(null);
    setCiente(false);
    setErroDaJanela(null);
    setRecusas({});
  };

  /** Executa uma ação; em recusa por versão, recarrega e avisa. */
  async function agir(
    acao: () => Promise<unknown>,
    sucesso: string | ((resultado: unknown) => string),
    padrao: string,
    {
      emJanela = false,
      depois = carregar,
    }: { emJanela?: boolean; depois?: () => unknown } = {},
  ): Promise<void> {
    if (ocupado) return;
    setOcupado(true);
    setErroDaJanela(null);
    try {
      const resultado = await acao();
      onAviso(typeof sucesso === "function" ? sucesso(resultado) : sucesso);
      fecharJanela();
      await depois();
    } catch (e) {
      const m = mensagemDoErro(e, padrao);
      const erro = e as {
        codigo?: string | null;
        campos?: Record<string, string>;
      };
      if (erro.codigo === "folha_mudou") {
        fecharJanela();
        await carregar();
        onAviso(m, "erro");
      } else if (emJanela) {
        setRecusas(erro.campos ?? {});
        setErroDaJanela(m);
      } else {
        onAviso(m, "erro");
      }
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

  if (falhou && !folha) {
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
  const ano = folha.competencia.slice(0, 4);
  const situacao = SITUACAO_DA_FOLHA[folha.situacao];
  const editar = folha.permissoes.editar && folha.situacao === "aberta";
  const conduzir = folha.permissoes.conduzir;
  const versao = folha.versao;
  const vazia = folha.pessoas.length === 0;
  const semSalvar = (estado?.pendentes ?? 0) > 0;
  const incluiveis = folha.fora.filter((p) => p.podeIncluir);
  const assinatura = incluiveis
    .map((p) => p.vinculoId)
    .sort()
    .join(",");
  const avisarFora =
    editar && !vazia && incluiveis.length > 0 && dispensado !== assinatura;

  const incluir = (ids: string[]) =>
    void agir(
      () => cliente.incluirPessoas(folha.id, versao, ids),
      ids.length === 1
        ? "1 pessoa incluída na folha"
        : `${ids.length} pessoas incluídas na folha`,
      "Não foi possível incluir.",
    );

  /** Da conferência para as pessoas do item. */
  const verPessoas = (c: CodigoDeInconsistencia) => {
    fecharJanela();
    if (c === "ativo_fora_da_folha") {
      setJanela("incluir");
      return;
    }
    setAtalho(NIVEL_DA_CONFERENCIA[c] === "bloqueia" ? "bloqueio" : "alerta");
    planilhaRef.current?.scrollIntoView?.({ block: "start" });
  };

  const situacoes: ItemDoMenu[] = [
    {
      id: "aberta",
      rotulo: "Em preparação",
      descricao:
        folha.situacao === "fechada"
          ? "Reabre a folha, com justificativa"
          : folha.situacao === "em_conferencia"
            ? "Devolve para ajustes"
            : "O RH está preenchendo e ajustando",
      marcado: folha.situacao === "aberta",
      desabilitado:
        folha.situacao === "fechada" ? !folha.permissoes.reabrir : false,
      aoEscolher: () => {
        if (folha.situacao === "fechada") setJanela("reabrir");
        else if (folha.situacao === "em_conferencia") setJanela("devolver");
      },
    },
    {
      id: "em_conferencia",
      rotulo: "Em conferência",
      descricao: "Só para leitura, enquanto alguém confere",
      marcado: folha.situacao === "em_conferencia",
      desabilitado:
        folha.situacao === "fechada" ||
        (folha.situacao === "aberta" && (vazia || semSalvar)),
      aoEscolher: () => {
        if (folha.situacao === "aberta") setJanela("enviar");
      },
    },
    {
      id: "fechada",
      rotulo: "Fechada",
      descricao:
        folha.situacao === "aberta"
          ? "Depois da conferência"
          : "Abre a revisão antes de travar os valores",
      marcado: folha.situacao === "fechada",
      desabilitado: folha.situacao === "aberta",
      aoEscolher: () => {
        if (folha.situacao === "em_conferencia") setJanela("fechar");
      },
    },
  ];

  const acoes: ItemDoMenu[] = [
    ...(editar
      ? [
          {
            id: "incluir",
            rotulo: "Incluir colaboradores",
            descricao: "Quem está ativo e ficou de fora",
            icone: <IconeAdicionarPessoa tamanho={18} />,
            aoEscolher: () => setJanela("incluir"),
          },
        ]
      : []),
    {
      id: "colunas",
      rotulo: "Colunas da planilha",
      descricao: "O que aparece e o que entra no INSS e no IRRF",
      icone: <IconePlanilha tamanho={18} />,
      aoEscolher: onColunas,
    },
    ...(conduzir && folha.situacao !== "fechada"
      ? [
          {
            id: "datas",
            rotulo: "Datas e responsável",
            descricao: "Fechamento, pagamento e quem faz",
            icone: <IconeCalendario tamanho={18} />,
            aoEscolher: () => setJanela("datas"),
          },
        ]
      : []),
    ...(editar
      ? [
          {
            id: "sincronizar",
            rotulo: "Atualizar com o cadastro",
            descricao: "Salário e benefícios que mudaram",
            icone: <IconeRepetir tamanho={18} />,
            desabilitado: ocupado || semSalvar,
            aoEscolher: () =>
              void agir(
                () => cliente.sincronizar(folha.id, versao),
                "Folha atualizada com o cadastro e Benefícios",
                "Não foi possível atualizar a folha.",
              ),
          },
        ]
      : []),
    {
      id: "conferencia",
      rotulo: "Conferência",
      descricao: "Bloqueios e alertas desta folha",
      icone: <IconeAviso tamanho={18} />,
      aoEscolher: () => setJanela("conferencia"),
    },
    {
      id: "totais",
      rotulo: "Totais por coluna",
      descricao: "Quanto soma cada coluna",
      icone: <IconeSecoes tamanho={18} />,
      aoEscolher: () => setJanela("totais"),
    },
    {
      id: "historico",
      rotulo: "Histórico",
      descricao: "Quem fez o quê, e quando",
      icone: <IconeTempo tamanho={18} />,
      aoEscolher: () => setJanela("historico"),
    },
    ...(folha.permissoes.excluir
      ? [
          {
            id: "excluir",
            rotulo: "Excluir folha",
            descricao: "Só desta competência",
            icone: <IconeRemover tamanho={18} />,
            perigo: true,
            aoEscolher: () => setJanela("excluir"),
          },
        ]
      : []),
  ];

  const exportacoes: ItemDoMenu[] = [
    {
      id: "mes",
      rotulo: "Planilha do mês",
      descricao: "Excel, com colunas e fórmulas",
      icone: <IconePlanilha tamanho={18} />,
      aoEscolher: () =>
        void exportar(
          () => exportarPlanilhaDaFolha(cliente, folhaId),
          `Planilha de ${mes} baixada`,
        ),
    },
    {
      id: "ano",
      rotulo: `Planilha de ${ano}`,
      descricao: "Excel, uma aba por mês",
      icone: <IconeCalendario tamanho={18} />,
      aoEscolher: () =>
        void exportar(
          () => exportarPlanilhaDoAno(cliente, Number(ano)),
          `Planilha de ${ano} baixada`,
        ),
    },
    {
      id: "resumo",
      rotulo: "Resumo para a contabilidade",
      descricao: "PDF, com totais e observações",
      icone: <IconeDocumento tamanho={18} />,
      aoEscolher: () =>
        void exportar(async () => {
          const { blob, nome } = await cliente.pdfDoResumo(folhaId);
          baixarArquivo(blob, nome, "application/pdf");
          return null;
        }, `Resumo de ${mes} baixado`),
    },
  ];

  return (
    <div className="folha folha--mes">
      <header className="folha__topo-do-mes">
        <Voltar
          rotulo="Folha de Pagamento"
          onClick={() => onVoltar(Number(ano))}
        />
        <span className="folha__topo-icone" aria-hidden="true">
          <IconeFolha tamanho={22} />
        </span>
        <div className="folha__titulos">
          <div className="folha__titulo-linha">
            <h1 id={FOLHA_TITULO_ID} className="folha__titulo" tabIndex={-1}>
              {nomeDoMes(folha.competencia)}
            </h1>
            {conduzir ? (
              <MenuDaFolha
                nome={`Situação: ${situacao.rotulo}`}
                classe={`folha__situacao folha__situacao--${folha.situacao}`}
                itens={situacoes}
                alinhar="start"
                desabilitado={ocupado}
              >
                <span
                  className={`folha__ponto folha__ponto--${folha.situacao}`}
                  aria-hidden="true"
                />
                {situacao.rotulo}
                <IconeDescer tamanho={12} />
              </MenuDaFolha>
            ) : (
              <StatusBadge variant={situacao.tom}>
                {situacao.rotulo}
              </StatusBadge>
            )}
          </div>
          <p className="folha__subtitulo">
            {[
              folha.empresa,
              folha.dataFechamento
                ? `Fecha em ${formatarDiaCivil(folha.dataFechamento)}`
                : null,
              folha.dataPagamento
                ? `Paga em ${formatarDiaCivil(folha.dataPagamento)}`
                : null,
              folha.reaberturas > 0
                ? plural(folha.reaberturas, "reabertura", "reaberturas")
                : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <div className="folha__topo-acoes">
          <MenuDaFolha
            nome="Mais ações da folha"
            classe="folha__botao-icone"
            itens={acoes}
          >
            <IconeMaisAcoes tamanho={18} />
          </MenuDaFolha>
          <Button variant="secondary" onClick={() => setJanela("holerites")}>
            Holerites
          </Button>
          <MenuDaFolha
            nome="Exportar"
            classe="evolli-button evolli-button--secondary"
            itens={exportacoes}
            desabilitado={exportando || vazia}
          >
            {exportando ? "Exportando…" : "Exportar"}
            <IconeDescer tamanho={14} />
          </MenuDaFolha>
          {editar ? (
            <Button
              disabled={ocupado || vazia || semSalvar}
              onClick={() => setJanela("enviar")}
            >
              <IconeEnviar tamanho={16} />
              Enviar para conferência
            </Button>
          ) : null}
          {folha.situacao === "em_conferencia" && conduzir ? (
            <>
              <Button
                variant="secondary"
                disabled={ocupado}
                onClick={() => setJanela("devolver")}
              >
                Devolver
              </Button>
              <Button disabled={ocupado} onClick={() => setJanela("fechar")}>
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
              Reabrir folha
            </Button>
          ) : null}
        </div>
      </header>

      <div className="folha__linha-dos-meses">
        <MesesDaFolha
          cliente={cliente}
          competencia={folha.competencia}
          hoje={hoje}
          podeCriar={conduzir}
          onAbrir={onAbrirFolha}
          onAno={onVoltar}
          onAviso={onAviso}
        />
        <IndicadorDeSalvamento estado={estado} />
      </div>

      {folha.situacao === "fechada" ? (
        <div className="folha__faixa folha__faixa--certo">
          <IconeSucesso tamanho={20} />
          <div>
            <strong>
              {`Folha fechada em ${formatarInstante(folha.fechadaEm)}${folha.fechadaPor ? ` por ${folha.fechadaPor}` : ""}`}
            </strong>
            <span>
              Os valores estão travados. Serve de conferência: não substitui a
              folha oficial.
            </span>
          </div>
        </div>
      ) : folha.situacao === "em_conferencia" ? (
        <div className="folha__faixa folha__faixa--info">
          <IconeInformacao tamanho={20} />
          <div>
            <strong>Folha em conferência</strong>
            <span>
              Em conferência a folha fica só para leitura. Para corrigir algo,
              devolva para ajustes.
            </span>
          </div>
        </div>
      ) : null}

      {avisarFora ? (
        <div className="folha__faixa folha__faixa--alerta">
          <IconeAviso tamanho={20} />
          <div>
            <strong>
              {incluiveis.length === 1
                ? "1 colaborador ativo não está nesta folha"
                : `${incluiveis.length} colaboradores ativos não estão nesta folha`}
            </strong>
            <span>
              {resumoDosMotivos(
                incluiveis.filter((p) => p.motivo === "removida").length,
                incluiveis.filter((p) => p.motivo !== "removida").length,
              )}
            </span>
          </div>
          <Avatares nomes={incluiveis.map((p) => p.nome)} maximo={5} />
          <Button variant="secondary" onClick={() => setJanela("incluir")}>
            Ver e incluir
          </Button>
          <button
            type="button"
            className="folha__dispensar"
            aria-label="Dispensar aviso"
            title="Dispensar aviso"
            onClick={() => {
              try {
                localStorage.setItem(chaveDoAviso(folhaId), assinatura);
              } catch {
                // Sem armazenamento: some só até recarregar.
              }
              setDispensado(assinatura);
            }}
          >
            <IconeFechar tamanho={18} />
          </button>
        </div>
      ) : null}

      <div ref={planilhaRef} className="folha__area-da-planilha">
        <PlanilhaDaFolha
          cliente={cliente}
          folhaId={folhaId}
          versao={versao}
          atalho={atalho}
          onAtalho={setAtalho}
          onAbrirPessoa={onAbrirPessoa}
          onSalvo={aoSalvar}
          onEstado={setEstado}
          onAviso={onAviso}
          onCalcular={editar ? () => setJanela("calcular") : null}
          onColunas={onColunas}
          onIncluir={() => setJanela("incluir")}
          foraDaFolha={incluiveis.length}
        />
      </div>

      {/* ------------------------------------------- painéis laterais */}
      {janela === "incluir" ? (
        <PainelDeIncluir
          folha={folha}
          editar={editar}
          ocupado={ocupado}
          onFechar={fecharJanela}
          onIncluir={incluir}
        />
      ) : null}
      {janela === "conferencia" ? (
        <PainelDaConferencia
          folha={folha}
          onFechar={fecharJanela}
          onVer={verPessoas}
        />
      ) : null}
      {janela === "totais" ? (
        <PainelDosTotais folha={folha} onFechar={fecharJanela} />
      ) : null}
      {janela === "holerites" ? (
        <PainelDeHolerites
          folha={folha}
          holerites={holerites}
          onFechar={fecharJanela}
        />
      ) : null}
      {janela === "historico" ? (
        <PainelDoHistorico historico={historico} onFechar={fecharJanela} />
      ) : null}
      {janela === "datas" ? (
        <PainelDasDatas
          folha={folha}
          ocupado={ocupado}
          recusas={recusas}
          onFechar={fecharJanela}
          onSalvar={(d) =>
            void agir(
              () => cliente.alterarDatas(folha.id, versao, d),
              "Dados da folha salvos",
              "Não foi possível salvar.",
              { emJanela: true },
            )
          }
        />
      ) : null}

      {/* ----------------------------------------------------- janelas */}
      <Modal
        aberto={janela === "calcular"}
        titulo="Calcular INSS e IRRF"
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
          <p>
            {`Calcula o INSS e o IRRF de conferência de ${pessoasNoTexto(folha.pessoas.length)}: o INSS pela tabela da competência e o IRRF pela tabela em vigor na data de pagamento. Estágio tem só IRRF; PJ e outros vínculos não entram.`}
          </p>
          <p>
            Onde já há valor digitado ou informado pela contabilidade, nada
            muda: se ficar mais de 5 % longe do cálculo, vira alerta. O valor
            oficial é o da contabilidade.
          </p>
        </div>
      </Modal>

      <Modal
        aberto={janela === "enviar"}
        titulo="Enviar para conferência"
        descricao={`A folha de ${mes} fica só para leitura enquanto é conferida.`}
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
        <Revisao folha={folha} onVer={verPessoas} />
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
        onFechar={fecharJanela}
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
              <IconeCadeado tamanho={16} />
              Fechar folha
            </Button>
          </>
        }
      >
        <div className="folha__painel">
          <p className="folha__suave">
            Fechar trava os valores desta competência no Evolli. Não envia nada
            ao governo, ao banco nem às pessoas, e não substitui a folha
            oficial.
          </p>
          <Revisao folha={folha} onVer={verPessoas} />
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
        onFechar={fecharJanela}
        onConfirmar={(j) =>
          void agir(
            () => cliente.reabrir(folha.id, versao, j),
            "Folha reaberta",
            "Não foi possível reabrir a folha.",
            { emJanela: true },
          )
        }
      />

      <Modal
        aberto={janela === "excluir"}
        titulo={`Excluir a folha de ${mes}?`}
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
              className="folha__botao-perigo"
              aria-busy={ocupado || undefined}
              disabled={ocupado}
              onClick={() =>
                void agir(
                  () => cliente.excluir(folha.id, versao),
                  `Folha de ${mes} excluída`,
                  "Não foi possível excluir a folha.",
                  { depois: () => onVoltar(Number(ano)) },
                )
              }
            >
              Excluir folha
            </Button>
          </>
        }
      >
        <div className="folha__janela-texto">
          <p>
            {`Os valores de ${pessoasNoTexto(folha.pessoas.length)} nesta folha deixam de valer e o mês volta a “não criada”. A ação não pode ser desfeita.`}
          </p>
          <p>
            O cadastro e as outras folhas não mudam. A exclusão fica registrada
            na trilha.
          </p>
        </div>
      </Modal>
    </div>
  );
}

function resumoDosMotivos(removidas: number, outras: number): string {
  return [
    outras > 0
      ? plural(outras, "ainda não incluído", "ainda não incluídos")
      : null,
    removidas > 0
      ? plural(removidas, "tirado desta folha", "tirados desta folha")
      : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Os três totais e a conferência, antes de enviar ou de fechar. */
function Revisao({
  folha,
  onVer,
}: {
  readonly folha: FolhaDaCompetencia;
  readonly onVer: (c: CodigoDeInconsistencia) => void;
}) {
  return (
    <div className="folha__painel">
      <dl className="folha__revisao-totais">
        <div>
          <dt>Ganhos</dt>
          <dd>{formatarCentavos(folha.totais.proventos)}</dd>
        </div>
        <div>
          <dt>Descontos</dt>
          <dd>{formatarCentavos(folha.totais.descontos)}</dd>
        </div>
        <div>
          <dt>Líquido</dt>
          <dd
            className={
              folha.totais.liquido < 0 ? "folha__negativo" : "folha__resultado"
            }
          >
            {formatarCentavos(folha.totais.liquido)}
          </dd>
        </div>
      </dl>
      <ListaDaConferencia folha={folha} onVer={onVer} />
    </div>
  );
}

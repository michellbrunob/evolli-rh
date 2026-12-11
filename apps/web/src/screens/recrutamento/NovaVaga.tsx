/**
 * T229 — R-04 a R-09 e R-11 (editar): a Nova vaga em 5 etapas (Sobre a
 * vaga, Descrição, Salário e benefícios, Perfil ideal, Revisão), o rascunho
 * no navegador (500 ms depois de cada mudança, por empresa e vaga), o
 * "Salvar rascunho" no servidor, publicar e a edição por seção da vaga já
 * publicada ou encerrada (as etapas viram seções livres e há um só "Salvar
 * alterações"). O Perfil ideal é só do RH: nunca vai à página pública.
 *
 * T232 — pente fino contra a referência: "Salvar rascunho" no cabeçalho,
 * mensagem agregada no topo da etapa ("Faltam N campos para seguir: …"),
 * Enter só avança na etapa 1, pular etapas adiante confere o caminho, o
 * rascunho do servidor reabre na primeira etapa incompleta, listas em
 * caixa com "Enter adiciona", benefícios numa lista só, interruptor da
 * faixa, competências com "como observar", revisão com o que falta em cada
 * cartão e, na edição, aviso de situação, "Última alteração", "Ver vaga",
 * contador de partes alteradas e "Ver" em cada mudança da saída.
 */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import {
  CadastroEmEtapas,
  LinhaDoCadastro,
  SecaoDoCadastro,
  type EtapaDoCadastro,
} from "../../components/cadastro/CadastroEmEtapas";
import { EmptyState, FormActions, StatusBadge } from "../../components";
import { Button, Dialog, IconButton, ListaDeEscolha } from "../../ui";
import { IconeMais, IconeRemover } from "../../ui/icones";
import { useEdicaoEmAndamento } from "../../app/edicoesPendentes";
import { useGuardaDeSaida } from "../../app/guardaDeSaida";
import {
  ErroDoRecrutamento,
  type BeneficioDaVaga,
  type ClienteDoRecrutamento,
  type CompetenciaDaVaga,
  type DadosDaVaga,
  type SituacaoDaVaga,
} from "../../api/recrutamentoClient";
import { useAvisar } from "../pesquisas/avisos";
import {
  completarReais,
  formatarInteiro,
  formatarReaisDoCampo,
  mascararReais,
} from "../../format/moeda";
import { formatarDiaDoInstante } from "../../format/data";
import { plural } from "../../format/plural";
import {
  apagarRascunhoLocal,
  AREAS,
  candidatos,
  chaveDoRascunho,
  dadosParaEnviar,
  errosDaEtapa,
  etapaComPendencia,
  etapaParaContinuar,
  etapaQueBarra,
  faixaSalarial,
  gravarRascunhoLocal,
  incluirItem,
  LIMITES,
  lerRascunhoLocal,
  MODELOS,
  moverItem,
  mudancasDaVaga,
  NIVEIS,
  REGIMES,
  resumoDosErros,
  UFS,
  usarRascunhoLocal,
  VAGA_VAZIA,
  valeGuardar,
  type ErrosDaVaga,
} from "./regrasDoRecrutamento";
import {
  enderecoDaVaga,
  linkCompleto,
  RECRUTAMENTO_TITULO_ID,
  type RotaDeRecrutamento,
} from "./rotasDeRecrutamento";
import {
  EditorDeTextoFormatado,
  TextoFormatado,
} from "./EditorDeTextoFormatado";
import { textoSemFormatacao } from "./textoFormatado";
import "./RecrutamentoVagas.css";
import { Esqueleto } from "../../ui/movimento";

/** Alça de arrastar: seis pontos. */
function IconeAlca() {
  return (
    <svg width="12" height="16" viewBox="0 0 12 16" aria-hidden="true">
      {[3, 8, 13].map((y) => (
        <g key={y}>
          <circle cx="3.5" cy={y} r="1.4" fill="currentColor" />
          <circle cx="8.5" cy={y} r="1.4" fill="currentColor" />
        </g>
      ))}
    </svg>
  );
}

const ETAPAS: readonly EtapaDoCadastro[] = [
  {
    titulo: "Sobre a vaga",
    subtitulo: "Cargo, local e contrato",
    descricao: "Como a vaga aparece na lista de vagas e na página pública.",
  },
  {
    titulo: "Descrição",
    subtitulo: "O que a pessoa vai fazer",
    descricao:
      "O que a pessoa vai fazer e o que precisa trazer. Listas curtas são lidas até o fim.",
  },
  {
    titulo: "Salário e benefícios",
    subtitulo: "Faixa e o que oferece",
    descricao:
      "A faixa salarial aparece na página da vaga, se você quiser mostrá-la.",
  },
  {
    titulo: "Perfil ideal",
    subtitulo: "Só o RH vê",
    descricao:
      "Um roteiro para a triagem e a entrevista. Nada desta etapa aparece na página da vaga.",
  },
  {
    titulo: "Revisão",
    subtitulo: "Conferir e publicar",
    descricao:
      "Leia a vaga do jeito que vai ser publicada. Ajuste qualquer parte antes de publicar.",
  },
];

const ROTULO_DA_EDICAO = "Vaga";

type Acao = "rascunho" | "publicar" | "alteracoes";
type CampoDeLista =
  "responsabilidades" | "requisitosObrigatorios" | "requisitosDesejaveis";

const opcoesDe = (mapa: Readonly<Record<string, string>>, vazio: string) => [
  { valor: "", rotulo: vazio },
  ...Object.entries(mapa).map(([valor, rotulo]) => ({ valor, rotulo })),
];

/** "1.500,50" → 1500.5; vazio → null; inválido → NaN. */
export function lerValor(texto: string): number | null {
  const t = texto.replace(/[R$\s]/g, "").trim();
  if (t === "") return null;
  const normal = t.includes(",")
    ? t.replace(/\./g, "").replace(",", ".")
    : t.replace(/\.(?=\d{3}(\D|$))/g, "");
  const n = Number(normal);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : Number.NaN;
}

const valorEmTexto = (n: number | null) =>
  n === null ? "" : formatarReaisDoCampo(n);

/** T232 — "a vaga continua publicada e os 2 candidatos continuam no processo." */
export function avisoDaSituacao(
  situacao: SituacaoDaVaga,
  totalCandidatos: number,
): string {
  const continua = situacao === "publicada" ? "publicada" : "encerrada";
  const quem =
    totalCandidatos === 0
      ? ""
      : totalCandidatos === 1
        ? " e o candidato continua no processo"
        : ` e os ${candidatos(totalCandidatos)} continuam no processo`;
  return `Salvar não muda a situação: a vaga continua ${continua}${quem}.`;
}

export function NovaVaga({
  cliente,
  empresaId,
  empresaNome,
  vagaId,
  secaoInicial = 1,
  onNavegar,
}: {
  readonly cliente: ClienteDoRecrutamento;
  readonly empresaId: string | null;
  readonly empresaNome: string;
  /** Editar uma vaga que já existe (rascunho, publicada ou encerrada). */
  readonly vagaId?: string;
  readonly secaoInicial?: number;
  readonly onNavegar: (
    rota: RotaDeRecrutamento,
    opcoes?: { substituir?: boolean },
  ) => void;
}) {
  const avisar = useAvisar();
  const guarda = useGuardaDeSaida();
  const [idDaVaga, setIdDaVaga] = useState<string | null>(vagaId ?? null);
  const [situacao, setSituacao] = useState<SituacaoDaVaga>("rascunho");
  const [totalCandidatos, setTotalCandidatos] = useState(0);
  const [ultimaAlteracao, setUltimaAlteracao] = useState<{
    em: string;
    por: string | null;
  } | null>(null);
  const [linkPublico, setLinkPublico] = useState<string | null>(null);
  const [dados, setDados] = useState<DadosDaVaga>(VAGA_VAZIA);
  const [salvo, setSalvo] = useState<DadosDaVaga>(VAGA_VAZIA);
  const [atual, setAtual] = useState(
    Math.min(4, Math.max(0, secaoInicial - 1)),
  );
  const [alcancada, setAlcancada] = useState(0);
  const [erros, setErros] = useState<ErrosDaVaga>({});
  const [mensagem, setMensagem] = useState("");
  const [acao, setAcao] = useState<Acao | null>(null);
  const [carregando, setCarregando] = useState(vagaId !== undefined);
  const [naoEncontrada, setNaoEncontrada] = useState(false);
  const [erroDeCarga, setErroDeCarga] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const [continuando, setContinuando] = useState(false);
  const [disponiveis, setDisponiveis] = useState<
    { id: string; nome: string; detalhe?: string | null }[] | null
  >(null);
  /** O item novo de cada lista (aberto quando não é `null`). */
  const [arrasto, setArrasto] = useState<{
    campo: CampoDeLista;
    de: number;
  } | null>(null);
  const [novoItem, setNovoItem] = useState<
    Partial<Record<CampoDeLista, string>>
  >({});
  const [beneficioAvulso, setBeneficioAvulso] = useState<string | null>(null);
  const [competenciaEmEdicao, setCompetenciaEmEdicao] = useState<{
    indice: number | null;
    nome: string;
    indicador: string;
  } | null>(null);
  const [textoMin, setTextoMin] = useState("");
  const [textoMax, setTextoMax] = useState("");
  /** R-116 — a pergunta da saída com algo não salvo. */
  const [perguntaSaida, setPerguntaSaida] = useState(false);

  const ocupado = acao !== null;
  const editandoPublicada = situacao !== "rascunho";
  const chave = chaveDoRascunho(empresaId, idDaVaga);
  const usaRascunhoLocal = !editandoPublicada;

  const pendente = useMemo(
    () => JSON.stringify(dados) !== JSON.stringify(salvo),
    [dados, salvo],
  );
  /**
   * T232 — como na referência: na vaga nova ou no rascunho, a saída só
   * pergunta quando já há o que guardar (título, descrição ou item de lista).
   */
  const perguntaAoSair = pendente && (editandoPublicada || valeGuardar(dados));
  useEdicaoEmAndamento(ROTULO_DA_EDICAO, {
    pendente: perguntaAoSair,
    salvando: ocupado,
    ...(usaRascunhoLocal && perguntaAoSair
      ? {
          aviso:
            "O rascunho fica guardado neste navegador e você continua de onde parou.",
        }
      : {}),
  });

  // Carregar: vaga existente do servidor; nova, do rascunho local.
  useEffect(() => {
    let vivo = true;
    cliente
      .beneficiosDisponiveis()
      .then((l) => vivo && setDisponiveis(l))
      .catch(() => vivo && setDisponiveis([]));
    if (!vagaId) {
      const r = lerRascunhoLocal(chaveDoRascunho(empresaId, null));
      if (r) {
        setDados(r.dados);
        setTextoMin(valorEmTexto(r.dados.salarioMinimo));
        setTextoMax(valorEmTexto(r.dados.salarioMaximo));
        setAtual(r.etapa - 1);
        setAlcancada(r.alcancada - 1);
        setContinuando(true);
      } else {
        // R-117 — a vaga nova já começa com a cidade e a UF da empresa.
        Promise.resolve()
          .then(() => cliente.localDaEmpresa())
          .then((l) => {
            if (!vivo || !l || (!l.cidade && !l.uf)) return;
            const comLocal = (d: DadosDaVaga): DadosDaVaga =>
              d.cidade || d.uf ? d : { ...d, cidade: l.cidade, uf: l.uf };
            setDados(comLocal);
            setSalvo(comLocal);
          })
          .catch(() => undefined);
      }
      return () => {
        vivo = false;
      };
    }
    cliente
      .vaga(vagaId)
      .then((d) => {
        if (!vivo) return;
        const v = d.vaga;
        const doServidor: DadosDaVaga = {
          titulo: v.titulo,
          area: v.area,
          nivel: v.nivel,
          modeloTrabalho: v.modeloTrabalho,
          modeloTrabalhoOutro: v.modeloTrabalhoOutro,
          cidade: v.cidade,
          uf: v.uf,
          regime: v.regime,
          regimeOutro: v.regimeOutro,
          descricao: v.descricao,
          responsabilidades: v.responsabilidades,
          requisitosObrigatorios: v.requisitosObrigatorios,
          requisitosDesejaveis: v.requisitosDesejaveis,
          formacaoMinima: v.formacaoMinima,
          salarioMinimo: v.salarioMinimo,
          salarioMaximo: v.salarioMaximo,
          mostrarSalario: v.mostrarSalario,
          beneficios: v.beneficios,
          perfilDesejado: v.perfilDesejado,
          competencias: v.competencias,
        };
        setSituacao(v.situacao);
        setTotalCandidatos(d.candidatos.total);
        setUltimaAlteracao(
          v.atualizadoEm
            ? { em: v.atualizadoEm, por: v.atualizadoPorNome ?? null }
            : null,
        );
        setLinkPublico(
          d.carreiras && v.codigo && v.slug
            ? linkCompleto(enderecoDaVaga(d.carreiras.slug, v.codigo, v.slug))
            : null,
        );
        setSalvo(doServidor);
        let inicial = doServidor;
        if (v.situacao === "rascunho") {
          // T232 — a cópia do navegador só vale se for mais nova que o
          // servidor; o rascunho reabre na primeira etapa incompleta e
          // todas as etapas ficam abertas.
          const chaveDaVaga = chaveDoRascunho(empresaId, vagaId);
          const local = lerRascunhoLocal(chaveDaVaga);
          const usar = usarRascunhoLocal(local, doServidor, v.atualizadoEm);
          if (local && !usar) apagarRascunhoLocal(chaveDaVaga);
          if (usar && local) inicial = local.dados;
          setContinuando(usar);
          setAtual(etapaParaContinuar(inicial) - 1);
        }
        setAlcancada(4);
        setDados(inicial);
        setTextoMin(valorEmTexto(inicial.salarioMinimo));
        setTextoMax(valorEmTexto(inicial.salarioMaximo));
        setErroDeCarga(false);
        setCarregando(false);
      })
      .catch((e) => {
        if (!vivo) return;
        const naoExiste = e instanceof ErroDoRecrutamento && e.status === 404;
        setNaoEncontrada(naoExiste);
        // T232 — falha de rede não abre o formulário vazio por cima da
        // vaga (salvar gravaria campos em branco): pede para tentar de novo.
        setErroDeCarga(!naoExiste);
        setCarregando(false);
      });
    return () => {
      vivo = false;
    };
  }, [cliente, vagaId, empresaId, tentativa]);

  // Nova vaga: os 15 primeiros benefícios ativos já vêm marcados (R-07).
  const marcouPadrao = useRef(false);
  useEffect(() => {
    if (vagaId || marcouPadrao.current || !disponiveis || continuando) return;
    marcouPadrao.current = true;
    if (disponiveis.length === 0) return;
    const padrao = disponiveis.slice(0, LIMITES.beneficios).map((b) => ({
      beneficioId: b.id,
      nome: b.nome,
      detalhe: b.detalhe ?? null,
    }));
    setDados((d) =>
      d.beneficios.length === 0 ? { ...d, beneficios: padrao } : d,
    );
    setSalvo((s) =>
      s.beneficios.length === 0 ? { ...s, beneficios: padrao } : s,
    );
  }, [disponiveis, vagaId, continuando]);

  // Rascunho local: 500 ms depois de cada mudança.
  useEffect(() => {
    if (!usaRascunhoLocal || carregando || !pendente || !valeGuardar(dados))
      return;
    const t = window.setTimeout(
      () =>
        gravarRascunhoLocal(chave, {
          dados,
          etapa: atual + 1,
          alcancada: alcancada + 1,
        }),
      500,
    );
    return () => window.clearTimeout(t);
  }, [dados, atual, alcancada, chave, usaRascunhoLocal, carregando, pendente]);

  const mudar = useCallback(
    <K extends keyof DadosDaVaga>(campo: K, valor: DadosDaVaga[K]) => {
      setDados((d) => ({ ...d, [campo]: valor }));
      setErros((e) => {
        if (!e[campo as string]) return e;
        const { [campo as string]: _fora, ...resto } = e;
        void _fora;
        return resto;
      });
    },
    [],
  );

  function comecarDoZero() {
    apagarRascunhoLocal(chave);
    setDados(salvo);
    setTextoMin(valorEmTexto(salvo.salarioMinimo));
    setTextoMax(valorEmTexto(salvo.salarioMaximo));
    setContinuando(false);
    setErros({});
    setMensagem("");
    if (!idDaVaga) {
      setAtual(0);
      setAlcancada(0);
    }
  }

  function irParaFora() {
    if (idDaVaga && editandoPublicada)
      onNavegar({
        tela: "vaga",
        vagaId: idDaVaga,
        aba: "sobre",
        vista: "quadro",
      });
    else
      onNavegar({
        tela: "lista",
        aba: idDaVaga ? "rascunhos" : "abertas",
      });
  }

  /**
   * R-116 — com algo não salvo, a própria tela pergunta: no rascunho,
   * manter o rascunho ou descartar; na vaga publicada, salvar e sair ou
   * sair sem salvar, com a lista do que mudou. Salvando, quem pergunta é a
   * guarda global.
   */
  function sair() {
    if (perguntaAoSair && !ocupado) {
      setPerguntaSaida(true);
      return;
    }
    guarda.solicitarSaida({ executar: irParaFora });
  }

  function sairMantendoRascunho() {
    if (valeGuardar(dados))
      gravarRascunhoLocal(chave, {
        dados,
        etapa: atual + 1,
        alcancada: alcancada + 1,
      });
    setPerguntaSaida(false);
    irParaFora();
  }

  function sairDescartando() {
    if (usaRascunhoLocal) apagarRascunhoLocal(chave);
    setPerguntaSaida(false);
    irParaFora();
  }

  async function salvarESair() {
    const ok = await salvarAlteracoes();
    setPerguntaSaida(false);
    if (ok) irParaFora();
  }

  /** Mostra os erros da etapa (índice 0 a 4) e a mensagem agregada. */
  function conferir(etapa: number): boolean {
    const e = errosDaEtapa(etapa + 1, dados);
    setErros(e);
    if (Object.keys(e).length > 0) {
      setMensagem(resumoDosErros(e));
      return false;
    }
    setMensagem("");
    return true;
  }

  /**
   * Trilha, "Editar" da revisão e "Ver" da saída. T232 — pular adiante na
   * vaga nova ou no rascunho confere as etapas do caminho e para na
   * primeira com pendência; voltar e a edição por seções vão direto.
   */
  function irPara(indice: number) {
    if (indice === atual) return;
    if (!editandoPublicada && indice > atual) {
      const barra = etapaQueBarra(atual + 1, indice + 1, dados);
      if (barra !== null) {
        setAtual(barra - 1);
        conferir(barra - 1);
        return;
      }
    }
    setMensagem("");
    setErros({});
    setAtual(indice);
    setAlcancada((a) => Math.max(a, indice));
  }

  function mensagemDoServidor(e: unknown, padrao: string): string {
    if (!(e instanceof ErroDoRecrutamento))
      return "Sem conexão com o servidor. Confira a internet e tente de novo.";
    if (e.status === 403) return "Você não tem permissão para editar vagas.";
    if (e.status === 404)
      return "Esta vaga não pertence à empresa selecionada no momento.";
    if (e.codigo === "titulo_obrigatorio")
      return "Dê um título para salvar o rascunho.";
    if (e.campos.length > 0)
      return "Algum campo passou do tamanho máximo ou ficou incompleto. Confira as etapas.";
    return padrao;
  }

  async function salvarRascunho() {
    if (dados.titulo.trim() === "") {
      setAtual(0);
      setErros({ titulo: "Dê um título para salvar o rascunho." });
      setMensagem("Dê um título para salvar o rascunho.");
      return;
    }
    setAcao("rascunho");
    setMensagem("");
    try {
      const enviar = dadosParaEnviar(dados);
      if (idDaVaga) await cliente.editarVaga(idDaVaga, enviar, alcancada + 1);
      else {
        const r = await cliente.criarVaga(enviar, false, alcancada + 1);
        apagarRascunhoLocal(chaveDoRascunho(empresaId, null));
        setIdDaVaga(r.id);
      }
      apagarRascunhoLocal(chave);
      setSalvo(dados);
      setContinuando(false);
      avisar("Rascunho salvo", {
        texto: "Ele fica em Vagas › Rascunhos. Continue quando quiser.",
      });
    } catch (e) {
      setMensagem(
        mensagemDoServidor(
          e,
          "Não foi possível salvar o rascunho. Suas mudanças continuam aqui.",
        ),
      );
    } finally {
      setAcao(null);
    }
  }

  async function salvarAlteracoes(): Promise<boolean> {
    if (!idDaVaga) return false;
    const pend = etapaComPendencia(dados);
    if (pend !== null) {
      setAtual(pend - 1);
      conferir(pend - 1);
      return false;
    }
    setAcao("alteracoes");
    setMensagem("");
    try {
      await cliente.editarVaga(idDaVaga, dadosParaEnviar(dados), 5);
      setSalvo(dados);
      avisar("Alterações salvas", {
        texto:
          situacao === "publicada"
            ? "Os candidatos já veem a vaga atualizada."
            : "A vaga continua encerrada.",
      });
      return true;
    } catch (e) {
      setMensagem(
        mensagemDoServidor(
          e,
          "Não foi possível salvar as alterações. Suas mudanças continuam aqui.",
        ),
      );
      return false;
    } finally {
      setAcao(null);
    }
  }

  async function publicar() {
    const pend = etapaComPendencia(dados);
    if (pend !== null) {
      setAtual(pend - 1);
      conferir(pend - 1);
      setMensagem(
        `Falta completar antes de publicar. ${resumoDosErros(errosDaEtapa(pend, dados))}`,
      );
      return;
    }
    setAcao("publicar");
    setMensagem("");
    try {
      const enviar = dadosParaEnviar(dados);
      let id = idDaVaga;
      if (id) {
        await cliente.editarVaga(id, enviar, 5);
        await cliente.publicar(id);
      } else {
        const r = await cliente.criarVaga(enviar, true, 5);
        id = r.id;
      }
      apagarRascunhoLocal(chaveDoRascunho(empresaId, null));
      apagarRascunhoLocal(chaveDoRascunho(empresaId, id));
      setSalvo(dados);
      onNavegar({ tela: "publicada", vagaId: id }, { substituir: true });
    } catch (e) {
      setMensagem(
        mensagemDoServidor(
          e,
          "Não foi possível publicar. Nada foi publicado e a vaga continua aqui.",
        ),
      );
    } finally {
      setAcao(null);
    }
  }

  function onSubmit(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    if (ocupado) return;
    if (editandoPublicada) {
      void salvarAlteracoes();
      return;
    }
    if (atual === 4) {
      void publicar();
      return;
    }
    if (!conferir(atual)) return;
    const proxima = atual + 1;
    setAtual(proxima);
    setAlcancada((a) => Math.max(a, proxima));
  }

  /**
   * T232 — Enter num campo só avança na etapa 1 da vaga nova ou do
   * rascunho; nas outras etapas e na edição por seções, não envia nada.
   */
  function teclaNoPainel(ev: KeyboardEvent<HTMLDivElement>) {
    if (ev.key !== "Enter" || ev.defaultPrevented) return;
    const alvo = ev.target as HTMLElement;
    if (alvo.tagName !== "INPUT") return;
    const tipo = (alvo as HTMLInputElement).type;
    if (tipo === "checkbox" || tipo === "radio") return;
    if (editandoPublicada || atual !== 0) ev.preventDefault();
  }

  if (naoEncontrada) {
    return (
      <div className="recrut">
        <h1
          id={RECRUTAMENTO_TITULO_ID}
          tabIndex={-1}
          className="recrut__so-leitor"
        >
          Editar vaga
        </h1>
        <EmptyState
          title="Vaga não encontrada nesta empresa"
          description="Ela pode ter sido excluída ou ser de outra empresa da conta. Confira a empresa escolhida no menu."
          action={
            <Button
              onClick={() => onNavegar({ tela: "lista", aba: "abertas" })}
            >
              Voltar para as vagas
            </Button>
          }
        />
      </div>
    );
  }
  if (erroDeCarga) {
    return (
      <div className="recrut">
        <h1
          id={RECRUTAMENTO_TITULO_ID}
          tabIndex={-1}
          className="recrut__so-leitor"
        >
          Editar vaga
        </h1>
        <EmptyState
          title="Não foi possível carregar a vaga"
          description="Pode ser a conexão. Nada foi alterado."
          action={
            <>
              <Button
                onClick={() => onNavegar({ tela: "lista", aba: "abertas" })}
              >
                Voltar para as vagas
              </Button>
              <Button
                variant="primary"
                onClick={() => {
                  setErroDeCarga(false);
                  setCarregando(true);
                  setTentativa((t) => t + 1);
                }}
              >
                Tentar de novo
              </Button>
            </>
          }
        />
      </div>
    );
  }
  if (carregando) {
    return (
      <div className="recrut" aria-busy="true">
        <h1 id={RECRUTAMENTO_TITULO_ID} tabIndex={-1}>
          Editar vaga
        </h1>
        <Esqueleto
          anunciar={false}
          rotulo="Carregando a vaga…"
          linhas={3}
          compacto
        />
      </div>
    );
  }

  const erro = (campo: string) =>
    erros[campo] ? (
      <span className="recrut__erro" id={`vaga-erro-${campo}`} role="alert">
        {erros[campo]}
      </span>
    ) : null;
  const invalido = (campo: string) =>
    erros[campo]
      ? {
          "aria-invalid": true as const,
          "aria-describedby": `vaga-erro-${campo}`,
        }
      : {};

  /**
   * T232 — a lista como na referência: uma caixa com uma linha por item
   * (editar, subir, descer, remover) e, embaixo, "Adicionar …" com o
   * contador; o item novo entra pelo Enter (Esc cancela), sem repetir.
   */
  const listaEditavel = (
    campo: CampoDeLista,
    rotulo: string,
    rotuloNovo: string,
    exemplo: string,
    botao: string,
  ) => {
    const lista = dados[campo];
    const limite = LIMITES[campo];
    const cheia = lista.length >= limite;
    const novo = novoItem[campo];
    const fechar = () =>
      setNovoItem((n) => {
        const { [campo]: _fora, ...resto } = n;
        void _fora;
        return resto;
      });
    const incluir = (manterAberto: boolean) => {
      const nova = incluirItem(lista, novo ?? "", limite);
      if (nova.length !== lista.length) mudar(campo, nova);
      if (!manterAberto || nova.length >= limite) fechar();
      else setNovoItem((n) => ({ ...n, [campo]: "" }));
    };
    const minusculo = rotulo.toLocaleLowerCase("pt-BR");
    const mover = (de: number, para: number) => {
      if (para < 0 || para >= lista.length || de === para) return;
      mudar(campo, moverItem(lista, de, para));
    };
    return (
      <div className="recrut__campo">
        <div
          className="recrut-vagas__lista"
          data-invalido={erros[campo] ? "true" : undefined}
        >
          {cheia ? null : (
            <div className="recrut-vagas__lista-nova">
              <span className="recrut-vagas__alca" aria-hidden="true">
                <IconeAlca />
              </span>
              <input
                className="recrut-vagas__lista-item-texto"
                aria-label={rotuloNovo}
                placeholder={exemplo}
                maxLength={LIMITES.itemDeLista}
                value={novo ?? ""}
                onChange={(e) =>
                  setNovoItem((n) => ({ ...n, [campo]: e.target.value }))
                }
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    incluir(true);
                  } else if (e.key === "Escape") {
                    e.preventDefault();
                    fechar();
                    e.currentTarget.blur();
                  }
                }}
                onBlur={() => {
                  if ((novo ?? "").trim()) incluir(true);
                }}
              />
              <span className="recrut-vagas__teclas" aria-hidden="true">
                <kbd>Enter</kbd> adiciona <kbd>Esc</kbd> cancela
              </span>
            </div>
          )}
          {lista.length > 0 ? (
            <ol className="recrut-vagas__lista-itens" aria-label={botao}>
              {lista.map((item, i) => (
                <li
                  className="recrut-vagas__lista-item"
                  key={i}
                  data-arrastando={
                    arrasto?.campo === campo && arrasto.de === i
                      ? "true"
                      : undefined
                  }
                  onDragOver={(e) => {
                    if (arrasto?.campo !== campo) return;
                    e.preventDefault();
                    if (arrasto.de !== i) {
                      mover(arrasto.de, i);
                      setArrasto({ campo, de: i });
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    setArrasto(null);
                  }}
                >
                  <span
                    className="recrut-vagas__alca recrut-vagas__alca--item"
                    draggable
                    title="Arraste para mudar a ordem"
                    aria-hidden="true"
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = "move";
                      setArrasto({ campo, de: i });
                    }}
                    onDragEnd={() => setArrasto(null)}
                  >
                    <IconeAlca />
                  </span>
                  <input
                    className="recrut-vagas__lista-item-texto"
                    aria-label={`${rotulo} ${i + 1}`}
                    aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
                    title="Alt + seta para cima ou para baixo muda a ordem"
                    value={item}
                    maxLength={LIMITES.itemDeLista}
                    onChange={(e) =>
                      mudar(
                        campo,
                        lista.map((x, j) => (j === i ? e.target.value : x)),
                      )
                    }
                    onKeyDown={(e) => {
                      if (!e.altKey) return;
                      if (e.key === "ArrowUp") {
                        e.preventDefault();
                        mover(i, i - 1);
                      } else if (e.key === "ArrowDown") {
                        e.preventDefault();
                        mover(i, i + 1);
                      }
                    }}
                  />
                  <IconButton
                    label={`Remover ${minusculo} ${i + 1}`}
                    icon={<IconeRemover tamanho={16} />}
                    variant="subtle"
                    onClick={() =>
                      mudar(
                        campo,
                        lista.filter((_, j) => j !== i),
                      )
                    }
                  />
                </li>
              ))}
            </ol>
          ) : null}
          <div className="recrut-vagas__lista-rodape">
            <span className="recrut__contador">
              {cheia
                ? `Limite atingido: ${limite} de ${limite}`
                : `${lista.length} de ${limite}`}
            </span>
          </div>
        </div>
        {erro(campo)}
      </div>
    );
  };

  const disponiveisIds = new Set((disponiveis ?? []).map((b) => b.id));
  const avulsos = dados.beneficios.filter(
    (b) => !b.beneficioId || !disponiveisIds.has(b.beneficioId),
  );
  const beneficiosCheios = dados.beneficios.length >= LIMITES.beneficios;
  const marcado = (id: string) =>
    dados.beneficios.some((b) => b.beneficioId === id);
  const alternarBeneficio = (b: {
    id: string;
    nome: string;
    detalhe?: string | null;
  }) =>
    mudar(
      "beneficios",
      marcado(b.id)
        ? dados.beneficios.filter((x) => x.beneficioId !== b.id)
        : [
            ...dados.beneficios,
            { beneficioId: b.id, nome: b.nome, detalhe: b.detalhe ?? null },
          ],
    );
  const incluirAvulso = (manterAberto: boolean) => {
    const nome = (beneficioAvulso ?? "").trim();
    const repetido = dados.beneficios.some(
      (b) =>
        b.nome.toLocaleLowerCase("pt-BR") === nome.toLocaleLowerCase("pt-BR"),
    );
    if (nome && !repetido && !beneficiosCheios) {
      const novo: BeneficioDaVaga = { beneficioId: null, nome, detalhe: null };
      mudar("beneficios", [...dados.beneficios, novo]);
    }
    setBeneficioAvulso(
      manterAberto && dados.beneficios.length + 1 < LIMITES.beneficios
        ? ""
        : null,
    );
  };

  const competenciasValidas = dados.competencias.filter((c) => c.nome.trim());
  const competenciasCheias = competenciasValidas.length >= LIMITES.competencias;
  const guardarCompetencia = () => {
    const c = competenciaEmEdicao;
    if (!c || !c.nome.trim()) return;
    const nova: CompetenciaDaVaga = {
      nome: c.nome.trim(),
      indicador: c.indicador.trim(),
    };
    mudar(
      "competencias",
      c.indice === null
        ? [...competenciasValidas, nova]
        : competenciasValidas.map((x, j) => (j === c.indice ? nova : x)),
    );
    setCompetenciaEmEdicao(null);
  };

  const etapa1 = (
    <>
      <SecaoDoCadastro
        titulo="Cargo"
        descricao="Use o nome que o candidato procuraria. Evite siglas internas."
      >
        <LinhaDoCadastro
          rotulo="Título da vaga"
          obrigatorio
          ajuda="Aparece no topo da página da vaga."
          paraId="vaga-titulo"
        >
          <div className="recrut__campo">
            <input
              id="vaga-titulo"
              className="recrut__campo-texto"
              placeholder="Ex.: Analista de RH Pleno"
              maxLength={LIMITES.titulo}
              value={dados.titulo}
              onChange={(e) => mudar("titulo", e.target.value)}
              {...invalido("titulo")}
            />
            <span className="recrut__contador recrut__contador--no-campo">
              {[...dados.titulo].length}/{LIMITES.titulo}
            </span>
            {erro("titulo")}
          </div>
        </LinhaDoCadastro>
        <LinhaDoCadastro
          rotulo="Área e nível"
          obrigatorio
          ajuda="Ajudam a filtrar a lista de vagas."
        >
          <div className="recrut-vagas__dupla">
            <div className="recrut__campo">
              <ListaDeEscolha
                className="recrut__filtro"
                aria-label="Área"
                opcoes={opcoesDe(AREAS, "Área")}
                valor={dados.area ?? ""}
                onMudar={(v) => mudar("area", v || null)}
                {...(erros.area
                  ? {
                      "aria-invalid": true,
                      "aria-describedby": "vaga-erro-area",
                    }
                  : {})}
              />
              {erro("area")}
            </div>
            <div className="recrut__campo">
              <ListaDeEscolha
                className="recrut__filtro"
                aria-label="Nível"
                opcoes={opcoesDe(NIVEIS, "Nível")}
                valor={dados.nivel ?? ""}
                onMudar={(v) => mudar("nivel", v || null)}
                {...(erros.nivel
                  ? {
                      "aria-invalid": true,
                      "aria-describedby": "vaga-erro-nivel",
                    }
                  : {})}
              />
              {erro("nivel")}
            </div>
          </div>
        </LinhaDoCadastro>
      </SecaoDoCadastro>
      <SecaoDoCadastro
        titulo="Local e contrato"
        descricao="O candidato vê esses dados no topo da vaga."
      >
        <LinhaDoCadastro rotulo="Modelo de trabalho" obrigatorio>
          <div className="recrut__campo">
            <div className="recrut__escolhas">
              {Object.entries(MODELOS).map(([valor, rotulo]) => (
                <button
                  key={valor}
                  type="button"
                  className="recrut__chip"
                  aria-pressed={dados.modeloTrabalho === valor}
                  onClick={() => mudar("modeloTrabalho", valor)}
                >
                  {rotulo}
                </button>
              ))}
            </div>
            {dados.modeloTrabalho === "outro" ? (
              <>
                <input
                  className="recrut__campo-texto"
                  aria-label="Descreva o modelo de trabalho"
                  placeholder="Ex.: Em campo, visitando clientes na região"
                  maxLength={LIMITES.outro}
                  value={dados.modeloTrabalhoOutro ?? ""}
                  onChange={(e) =>
                    mudar("modeloTrabalhoOutro", e.target.value || null)
                  }
                  {...invalido("modeloTrabalhoOutro")}
                />
                <span className="recrut__contador">
                  Em poucas palavras. Aparece assim na página da vaga.
                </span>
              </>
            ) : null}
            {erro("modeloTrabalhoOutro")}
          </div>
        </LinhaDoCadastro>
        <LinhaDoCadastro
          rotulo="Cidade"
          obrigatorio
          ajuda="Para vagas remotas, use a cidade da empresa."
        >
          <div className="recrut-vagas__dupla">
            <div className="recrut__campo">
              <input
                className="recrut__campo-texto"
                aria-label="Cidade"
                placeholder="Cidade"
                maxLength={LIMITES.cidade}
                value={dados.cidade ?? ""}
                onChange={(e) => mudar("cidade", e.target.value || null)}
                {...invalido("cidade")}
              />
              {erro("cidade")}
            </div>
            <div className="recrut__campo">
              <ListaDeEscolha
                aria-label="UF"
                opcoes={[
                  { valor: "", rotulo: "UF" },
                  ...UFS.map((u) => ({ valor: u, rotulo: u })),
                ]}
                valor={dados.uf ?? ""}
                onMudar={(v) => mudar("uf", v || null)}
                {...(erros.uf
                  ? { "aria-invalid": true, "aria-describedby": "vaga-erro-uf" }
                  : {})}
              />
              {erro("uf")}
            </div>
          </div>
        </LinhaDoCadastro>
        <LinhaDoCadastro
          rotulo="Tipo de contrato"
          obrigatorio
          ajuda="A contratação segue pela Nova admissão, com as regras deste tipo."
        >
          <div className="recrut__campo">
            <div className="recrut__escolhas">
              {Object.entries(REGIMES).map(([valor, rotulo]) => (
                <button
                  key={valor}
                  type="button"
                  className="recrut__chip"
                  aria-pressed={dados.regime === valor}
                  onClick={() => mudar("regime", valor)}
                >
                  {rotulo}
                </button>
              ))}
            </div>
            {dados.regime === "outro" ? (
              <>
                <input
                  className="recrut__campo-texto"
                  aria-label="Descreva o tipo de contrato"
                  placeholder="Ex.: Jovem Aprendiz, Trainee"
                  maxLength={LIMITES.outro}
                  value={dados.regimeOutro ?? ""}
                  onChange={(e) => mudar("regimeOutro", e.target.value || null)}
                  {...invalido("regimeOutro")}
                />
                <span className="recrut__contador">
                  Ex.: Jovem Aprendiz, Trainee, Intermitente. Aparece assim na
                  página da vaga.
                </span>
              </>
            ) : null}
            {erro("regimeOutro")}
          </div>
        </LinhaDoCadastro>
      </SecaoDoCadastro>
    </>
  );

  const etapa2 = (
    <>
      <SecaoDoCadastro
        titulo="Sobre a função"
        descricao="O papel, o time e o dia a dia."
      >
        <LinhaDoCadastro
          rotulo="Descrição"
          obrigatorio
          ajuda="Duas ou três frases sobre o papel e o time."
          paraId="vaga-descricao"
        >
          <div className="recrut__campo">
            <EditorDeTextoFormatado
              id="vaga-descricao"
              placeholder="Buscamos uma pessoa para…"
              valor={dados.descricao ?? ""}
              onMudar={(t) => mudar("descricao", t || null)}
              invalido={Boolean(erros.descricao)}
              descritoPor={erros.descricao ? "vaga-erro-descricao" : undefined}
            />
            <span className="recrut__contador">
              {formatarInteiro(
                [...textoSemFormatacao(dados.descricao ?? "")].length,
              )}{" "}
              de {formatarInteiro(LIMITES.descricao)} caracteres
            </span>
            {erro("descricao")}
          </div>
        </LinhaDoCadastro>
        <LinhaDoCadastro
          rotulo="Responsabilidades"
          obrigatorio
          ajuda="O dia a dia, em verbos."
        >
          {listaEditavel(
            "responsabilidades",
            "Responsabilidade",
            "Nova responsabilidade",
            "Ex.: Conduzir a integração de novos colaboradores",
            "Adicionar responsabilidade",
          )}
        </LinhaDoCadastro>
      </SecaoDoCadastro>
      <SecaoDoCadastro
        titulo="Requisitos"
        descricao="O que a pessoa precisa trazer."
      >
        <LinhaDoCadastro
          rotulo="Obrigatórios"
          obrigatorio
          ajuda="Sem isso, a pessoa não consegue fazer o trabalho."
        >
          {listaEditavel(
            "requisitosObrigatorios",
            "Requisito obrigatório",
            "Novo requisito obrigatório",
            "Ex.: 3 anos ou mais em rotinas de RH",
            "Adicionar requisito",
          )}
        </LinhaDoCadastro>
        <LinhaDoCadastro
          rotulo="Desejáveis"
          ajuda="Contam pontos, mas não eliminam."
        >
          {listaEditavel(
            "requisitosDesejaveis",
            "Requisito desejável",
            "Novo requisito desejável",
            "Ex.: Inglês intermediário",
            "Adicionar requisito",
          )}
        </LinhaDoCadastro>
        <LinhaDoCadastro rotulo="Formação mínima" paraId="vaga-formacao">
          <input
            id="vaga-formacao"
            className="recrut__campo-texto"
            placeholder="Ex.: Ensino superior em Administração ou Gestão de Pessoas"
            maxLength={LIMITES.formacaoMinima}
            value={dados.formacaoMinima ?? ""}
            onChange={(e) => mudar("formacaoMinima", e.target.value || null)}
          />
        </LinhaDoCadastro>
        {erros.listas ? (
          <p className="recrut__erro" role="alert">
            {erros.listas}
          </p>
        ) : null}
      </SecaoDoCadastro>
    </>
  );

  const campoDeValor = (
    rotulo: string,
    placeholder: string,
    texto: string,
    setTexto: (t: string) => void,
    campo: "salarioMinimo" | "salarioMaximo",
  ) => (
    <div className="cadastro-etapas__com-prefixo">
      <span aria-hidden="true">R$</span>
      <input
        inputMode="decimal"
        aria-label={rotulo}
        placeholder={placeholder}
        value={texto}
        onChange={(e) => {
          // T232 — máscara de reais: milhar com ponto, até 2 casas.
          const mascarado = mascararReais(e.target.value);
          setTexto(mascarado);
          const n = lerValor(mascarado);
          mudar(campo, n === null || Number.isNaN(n) ? null : n);
        }}
        onBlur={() => setTexto(completarReais(texto))}
        {...invalido("salario")}
      />
    </div>
  );

  const etapa3 = (
    <>
      <SecaoDoCadastro
        titulo="Faixa salarial"
        descricao="Basta preencher um dos dois valores."
      >
        <LinhaDoCadastro
          rotulo="Faixa mensal"
          obrigatorio
          ajuda="Valores brutos, por mês."
        >
          <div className="recrut__campo">
            <div className="recrut-vagas__dupla">
              {campoDeValor(
                "Salário mínimo em reais",
                "Mínimo",
                textoMin,
                setTextoMin,
                "salarioMinimo",
              )}
              {campoDeValor(
                "Salário máximo em reais",
                "Máximo",
                textoMax,
                setTextoMax,
                "salarioMaximo",
              )}
            </div>
            {erro("salario")}
          </div>
        </LinhaDoCadastro>
        <LinhaDoCadastro rotulo="Mostrar na vaga" grupo={false}>
          <div className="recrut-vagas__interruptor-linha">
            <button
              type="button"
              role="switch"
              aria-checked={dados.mostrarSalario}
              aria-label="Mostrar a faixa na página da vaga"
              className="recrut-vagas__interruptor"
              onClick={() => mudar("mostrarSalario", !dados.mostrarSalario)}
            >
              <span
                className="recrut-vagas__interruptor-trilho"
                aria-hidden="true"
              />
            </button>
            <span className="recrut-vagas__interruptor-texto">
              <span>Mostrar a faixa na página da vaga</span>
              <span className="recrut__mudo">
                Desligado, o candidato não vê valores. A faixa continua visível
                só para o RH.
              </span>
            </span>
          </div>
        </LinhaDoCadastro>
      </SecaoDoCadastro>
      <SecaoDoCadastro
        titulo="Benefícios"
        descricao="Vêm dos benefícios ativos da empresa. Marque o que vale para esta vaga."
      >
        <LinhaDoCadastro
          rotulo="Oferecidos"
          ajuda="Aparecem na página da vaga em forma de lista."
        >
          <div className="recrut__campo">
            <div className="recrut-vagas__lista">
              {disponiveis === null ? (
                <Esqueleto
                  anunciar={false}
                  rotulo="Carregando benefícios…"
                  linhas={3}
                  compacto
                />
              ) : (
                disponiveis.map((b) => (
                  <label
                    key={b.id}
                    className="recrut-vagas__lista-item recrut-vagas__marcavel"
                  >
                    <input
                      type="checkbox"
                      checked={marcado(b.id)}
                      disabled={!marcado(b.id) && beneficiosCheios}
                      onChange={() => alternarBeneficio(b)}
                    />
                    <span className="recrut-vagas__marcavel-texto">
                      {b.nome}
                      {b.detalhe ? (
                        <span className="recrut-vagas__detalhe">
                          {b.detalhe}
                        </span>
                      ) : null}
                    </span>
                  </label>
                ))
              )}
              {avulsos.map((b) => (
                <div
                  key={b.nome}
                  className="recrut-vagas__lista-item recrut-vagas__marcavel"
                >
                  <input
                    type="checkbox"
                    checked
                    aria-label={b.nome}
                    onChange={() =>
                      mudar(
                        "beneficios",
                        dados.beneficios.filter((x) => x !== b),
                      )
                    }
                  />
                  <span className="recrut-vagas__marcavel-texto">
                    {b.nome}
                    <span className="recrut-vagas__detalhe">
                      Só nesta vaga · não está no módulo Benefícios
                    </span>
                  </span>
                  <IconButton
                    label={`Remover ${b.nome}`}
                    icon={<IconeRemover tamanho={16} />}
                    variant="subtle"
                    onClick={() =>
                      mudar(
                        "beneficios",
                        dados.beneficios.filter((x) => x !== b),
                      )
                    }
                  />
                </div>
              ))}
              {disponiveis !== null &&
              disponiveis.length === 0 &&
              avulsos.length === 0 ? (
                <p className="recrut-vagas__lista-item recrut__mudo">
                  Nenhum benefício ativo no módulo Benefícios. Adicione abaixo
                  os que valem para esta vaga.
                </p>
              ) : null}
              {beneficioAvulso !== null ? (
                <div className="recrut-vagas__lista-item recrut-vagas__lista-item--nova">
                  <input
                    className="recrut-vagas__lista-item-texto"
                    aria-label="Benefício que não está no sistema"
                    placeholder="Ex.: Auxílio-creche"
                    maxLength={LIMITES.beneficioNome}
                    autoFocus
                    value={beneficioAvulso}
                    onChange={(e) => setBeneficioAvulso(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        if (beneficioAvulso.trim()) incluirAvulso(true);
                      } else if (e.key === "Escape") {
                        e.preventDefault();
                        setBeneficioAvulso(null);
                      }
                    }}
                    onBlur={() => incluirAvulso(false)}
                  />
                  <span className="recrut-vagas__tecla" aria-hidden="true">
                    Enter adiciona
                  </span>
                </div>
              ) : (
                <div className="recrut-vagas__lista-rodape">
                  <Button
                    variant="subtle"
                    disabled={beneficiosCheios}
                    onClick={() => setBeneficioAvulso("")}
                  >
                    <IconeMais tamanho={16} />
                    {beneficiosCheios
                      ? `Até ${LIMITES.beneficios} benefícios por vaga`
                      : "Adicionar benefício que não está no sistema"}
                  </Button>
                </div>
              )}
            </div>
            {erro("beneficios")}
          </div>
        </LinhaDoCadastro>
      </SecaoDoCadastro>
    </>
  );

  const etapa4 = (
    <>
      <p className="recrut-vagas__nota">
        Visível só para quem tem acesso ao Recrutamento da empresa. Não aparece
        na página da vaga nem na página de carreiras.
      </p>
      <SecaoDoCadastro
        titulo="Quem você procura"
        descricao="Um roteiro para a triagem e a entrevista."
      >
        <LinhaDoCadastro
          rotulo="Perfil desejado"
          ajuda="Como seria a pessoa ideal para o time, em poucas linhas."
          paraId="vaga-perfil"
        >
          <div className="recrut__campo">
            <textarea
              id="vaga-perfil"
              className="recrut__campo-texto"
              rows={5}
              placeholder="Pessoa organizada, com boa comunicação…"
              value={dados.perfilDesejado ?? ""}
              onChange={(e) => mudar("perfilDesejado", e.target.value || null)}
              {...invalido("perfilDesejado")}
            />
            <span className="recrut__contador">
              {formatarInteiro([...(dados.perfilDesejado ?? "")].length)} de{" "}
              {formatarInteiro(LIMITES.perfilDesejado)} caracteres
            </span>
            {erro("perfilDesejado")}
          </div>
        </LinhaDoCadastro>
        <LinhaDoCadastro
          rotulo="Competências comportamentais"
          ajuda="Cada uma com o que você observaria na entrevista."
        >
          <div className="recrut__campo">
            <div className="recrut-vagas__lista">
              {competenciasValidas.map((c, i) =>
                competenciaEmEdicao?.indice === i ? null : (
                  <div
                    key={`${c.nome}-${i}`}
                    className="recrut-vagas__lista-item"
                  >
                    <button
                      type="button"
                      className="recrut-vagas__competencia"
                      aria-label={`Editar competência ${c.nome}`}
                      onClick={() =>
                        setCompetenciaEmEdicao({
                          indice: i,
                          nome: c.nome,
                          indicador: c.indicador,
                        })
                      }
                    >
                      <span className="recrut-vagas__competencia-nome">
                        {c.nome}
                      </span>
                      <span className="recrut-vagas__detalhe">
                        {c.indicador
                          ? `Como observar: ${c.indicador}`
                          : "Sem “como observar”. Clique para completar."}
                      </span>
                    </button>
                    <IconButton
                      label={`Remover competência ${c.nome}`}
                      icon={<IconeRemover tamanho={16} />}
                      variant="subtle"
                      onClick={() =>
                        mudar(
                          "competencias",
                          competenciasValidas.filter((_, j) => j !== i),
                        )
                      }
                    />
                  </div>
                ),
              )}
              {competenciaEmEdicao ? (
                <div className="recrut-vagas__edicao">
                  <p className="recrut-vagas__edicao-titulo">
                    {competenciaEmEdicao.indice === null
                      ? "Nova competência"
                      : "Editar competência"}
                  </p>
                  <label className="recrut__campo">
                    <span>Nome</span>
                    <input
                      className="recrut__campo-texto"
                      autoFocus
                      maxLength={LIMITES.motivoNome}
                      placeholder="Ex.: Trabalho em equipe"
                      value={competenciaEmEdicao.nome}
                      onChange={(e) =>
                        setCompetenciaEmEdicao({
                          ...competenciaEmEdicao,
                          nome: e.target.value,
                        })
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Escape") {
                          e.preventDefault();
                          setCompetenciaEmEdicao(null);
                        }
                      }}
                    />
                  </label>
                  <label className="recrut__campo">
                    <span>Como observar na entrevista</span>
                    <textarea
                      className="recrut__campo-texto"
                      rows={2}
                      maxLength={LIMITES.itemDeLista}
                      placeholder="Um comportamento concreto que mostra a competência"
                      value={competenciaEmEdicao.indicador}
                      onChange={(e) =>
                        setCompetenciaEmEdicao({
                          ...competenciaEmEdicao,
                          indicador: e.target.value,
                        })
                      }
                    />
                  </label>
                  <div className="recrut-vagas__edicao-rodape">
                    <span className="recrut__contador">
                      {competenciasValidas.length +
                        (competenciaEmEdicao.indice === null ? 1 : 0)}{" "}
                      de {LIMITES.competencias} competências · só o RH vê
                    </span>
                    <Button
                      variant="secondary"
                      onClick={() => setCompetenciaEmEdicao(null)}
                    >
                      Cancelar
                    </Button>
                    <Button
                      variant="primary"
                      disabled={!competenciaEmEdicao.nome.trim()}
                      onClick={guardarCompetencia}
                    >
                      {competenciaEmEdicao.indice === null
                        ? "Adicionar"
                        : "Salvar"}
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="recrut-vagas__lista-rodape">
                  <Button
                    variant="subtle"
                    disabled={competenciasCheias}
                    onClick={() =>
                      setCompetenciaEmEdicao({
                        indice: null,
                        nome: "",
                        indicador: "",
                      })
                    }
                  >
                    <IconeMais tamanho={16} />
                    {competenciasCheias
                      ? "Limite de competências atingido"
                      : "Adicionar competência"}
                  </Button>
                  <span className="recrut__contador">
                    {competenciasValidas.length} de {LIMITES.competencias}
                  </span>
                </div>
              )}
            </div>
            {erro("competencias")}
          </div>
        </LinhaDoCadastro>
      </SecaoDoCadastro>
    </>
  );

  // ------------------------------------------------------------ revisão
  const pronta = etapaComPendencia(dados) === null;
  const temFaixa = dados.salarioMinimo !== null || dados.salarioMaximo !== null;
  const responsabilidades = dados.responsabilidades.filter((x) => x.trim());
  const obrigatorios = dados.requisitosObrigatorios.filter((x) => x.trim());
  const desejaveis = dados.requisitosDesejaveis.filter((x) => x.trim());
  const falta = (texto: string) => (
    <p className="recrut-vagas__falta">{texto}</p>
  );
  const listaSimples = (l: readonly string[]) => (
    <ul className="recrut-vagas__itens">
      {l.map((x, i) => (
        <li key={i}>{x}</li>
      ))}
    </ul>
  );
  const cartao = (
    titulo: string,
    etapa: number,
    completo: boolean,
    conteudo: ReactNode,
    extra?: ReactNode,
  ) => (
    <section className="recrut__revisao-cartao" aria-label={titulo}>
      <header>
        <h3 className="recrut-vagas__cartao-titulo">
          {titulo}
          {extra}
          {completo ? null : (
            <StatusBadge variant="warning">Falta completar</StatusBadge>
          )}
        </h3>
        <Button
          variant="subtle"
          aria-label={
            // O cartão do topo já é "Editar sobre a vaga" (etapa 1).
            etapa === 1 && titulo === "Sobre a vaga"
              ? "Editar a descrição"
              : `Editar ${titulo.toLocaleLowerCase("pt-BR")}`
          }
          onClick={() => irPara(etapa)}
        >
          Editar
        </Button>
      </header>
      {conteudo}
    </section>
  );
  const etapa5 = (
    <div className="recrut__revisao">
      <section
        className="recrut__revisao-cartao recrut-vagas__capa"
        aria-label="Resumo da vaga"
      >
        <header>
          <h3 className="recrut-vagas__cartao-titulo">
            {dados.titulo.trim() || "Vaga sem título"}
            <StatusBadge variant={pronta ? "success" : "warning"}>
              {pronta ? "Pronta para publicar" : "Falta completar"}
            </StatusBadge>
          </h3>
          <Button
            variant="subtle"
            aria-label="Editar sobre a vaga"
            onClick={() => irPara(0)}
          >
            Editar
          </Button>
        </header>
        <p className="recrut__mudo" style={{ marginTop: 0 }}>
          {[AREAS[dados.area ?? ""], NIVEIS[dados.nivel ?? ""], empresaNome]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <dl className="recrut-vagas__grade">
          <div>
            <dt>Local</dt>
            <dd>
              {[dados.cidade, dados.uf].filter(Boolean).join(", ") || "—"}
            </dd>
          </div>
          <div>
            <dt>Modelo</dt>
            <dd>
              {dados.modeloTrabalho === "outro"
                ? dados.modeloTrabalhoOutro || "Outro"
                : MODELOS[dados.modeloTrabalho]}
            </dd>
          </div>
          <div>
            <dt>Contrato</dt>
            <dd>
              {dados.regime === "outro"
                ? dados.regimeOutro || "Outro"
                : REGIMES[dados.regime]}
            </dd>
          </div>
          <div>
            <dt>Salário</dt>
            <dd>
              {!temFaixa
                ? "—"
                : dados.mostrarSalario
                  ? faixaSalarial(dados.salarioMinimo, dados.salarioMaximo)
                  : "Não exibido"}
            </dd>
          </div>
        </dl>
      </section>
      {cartao(
        "Sobre a vaga",
        1,
        Boolean(dados.descricao?.trim()),
        dados.descricao?.trim() ? (
          <TextoFormatado texto={dados.descricao} />
        ) : (
          falta("Falta escrever a descrição.")
        ),
      )}
      {cartao(
        "Responsabilidades",
        1,
        responsabilidades.length > 0,
        responsabilidades.length > 0
          ? listaSimples(responsabilidades)
          : falta("Adicione ao menos uma responsabilidade."),
        <span className="recrut__mudo">{responsabilidades.length}</span>,
      )}
      {cartao(
        "Requisitos",
        1,
        obrigatorios.length > 0,
        <>
          <div className="recrut-vagas__colunas">
            <div>
              <p className="recrut-vagas__sobretitulo">Obrigatórios</p>
              {obrigatorios.length > 0
                ? listaSimples(obrigatorios)
                : falta("Nenhum ainda.")}
            </div>
            <div>
              <p className="recrut-vagas__sobretitulo">Desejáveis</p>
              {desejaveis.length > 0 ? (
                listaSimples(desejaveis)
              ) : (
                <p className="recrut__mudo">Nenhum.</p>
              )}
            </div>
          </div>
          {dados.formacaoMinima?.trim() ? (
            <p className="recrut-vagas__formacao">
              Formação mínima: {dados.formacaoMinima.trim()}
            </p>
          ) : null}
        </>,
      )}
      {cartao(
        "Salário e benefícios",
        2,
        temFaixa,
        <>
          {temFaixa ? (
            <p className="recrut-vagas__faixa">
              <strong>
                {faixaSalarial(dados.salarioMinimo, dados.salarioMaximo)} por
                mês
              </strong>
              <StatusBadge variant="neutral">
                {dados.mostrarSalario ? "Visível na vaga" : "Só o RH vê"}
              </StatusBadge>
            </p>
          ) : (
            falta("Falta a faixa salarial.")
          )}
          {dados.beneficios.length > 0 ? (
            <ul className="recrut-vagas__chips" aria-label="Benefícios">
              {dados.beneficios.map((b) => (
                <li key={`${b.beneficioId ?? "avulso"}-${b.nome}`}>{b.nome}</li>
              ))}
            </ul>
          ) : null}
        </>,
      )}
      {cartao(
        "Perfil ideal",
        3,
        true,
        <>
          {dados.perfilDesejado?.trim() ? (
            <p style={{ margin: 0, whiteSpace: "pre-line" }}>
              {dados.perfilDesejado}
            </p>
          ) : (
            <p className="recrut__mudo" style={{ margin: 0 }}>
              Sem perfil descrito.
            </p>
          )}
          {competenciasValidas.length > 0 ? (
            <ul className="recrut-vagas__chips" aria-label="Competências">
              {competenciasValidas.map((c, i) => (
                <li key={`${c.nome}-${i}`} title={c.indicador || undefined}>
                  {c.nome}
                </li>
              ))}
            </ul>
          ) : null}
        </>,
        <StatusBadge variant="neutral">Só o RH vê</StatusBadge>,
      )}
    </div>
  );

  // ------------------------------------------------------------ moldura
  const notaDaSituacao = editandoPublicada ? (
    <p className="recrut-vagas__nota">
      {avisoDaSituacao(situacao, totalCandidatos)}
    </p>
  ) : null;
  const painel = (indice: number, conteudo: ReactNode) => (
    <div onKeyDown={teclaNoPainel}>
      {indice === atual && mensagem ? (
        <p className="recrut-vagas__alerta" role="alert">
          {mensagem}
        </p>
      ) : null}
      {indice < 4 ? notaDaSituacao : null}
      {conteudo}
    </div>
  );

  const titulo = editandoPublicada
    ? `Editar ${salvo.titulo}`
    : idDaVaga
      ? dados.titulo.trim() || "Rascunho"
      : "Nova vaga";
  const proximo =
    atual < 4 ? `Próximo: ${ETAPAS[atual + 1]!.titulo}` : undefined;
  const mudancas = mudancasDaVaga(salvo, dados);
  const alteracoes =
    mudancas.total > 0
      ? plural(mudancas.total, "alteração não salva", "alterações não salvas")
      : null;
  const seloDaEdicao = ultimaAlteracao
    ? `Última alteração: ${formatarDiaDoInstante(ultimaAlteracao.em).slice(0, 5)}${
        ultimaAlteracao.por ? ` por ${ultimaAlteracao.por}` : ""
      }`
    : null;

  const botaoSalvarRascunho = (rotulo: string) => (
    <Button
      variant="secondary"
      onClick={() => void salvarRascunho()}
      disabled={ocupado}
      aria-busy={acao === "rascunho"}
    >
      {acao === "rascunho" ? "Salvando…" : rotulo}
    </Button>
  );
  const acaoDoCabecalho = editandoPublicada ? (
    <>
      <StatusBadge variant={situacao === "publicada" ? "success" : "neutral"}>
        {situacao === "publicada" ? "Publicada" : "Encerrada"}
      </StatusBadge>
      {linkPublico ? (
        <Button
          variant="secondary"
          onClick={() =>
            window.open(linkPublico, "_blank", "noopener,noreferrer")
          }
        >
          Ver vaga
        </Button>
      ) : null}
    </>
  ) : (
    <>
      {idDaVaga ? <StatusBadge variant="warning">Rascunho</StatusBadge> : null}
      {botaoSalvarRascunho("Salvar rascunho")}
    </>
  );

  const janelaDeSaida = editandoPublicada ? (
    <Dialog
      aberto={perguntaSaida}
      titulo="Sair sem salvar as alterações?"
      descricao={`Você mudou ${plural(mudancas.total, "parte", "partes")} da vaga ${salvo.titulo}. Se sair agora, essas mudanças se perdem.`}
      bloqueado={ocupado}
      onFechar={() => setPerguntaSaida(false)}
      rodape={
        <FormActions>
          <Button
            variant="secondary"
            onClick={() => {
              setPerguntaSaida(false);
              irParaFora();
            }}
            disabled={ocupado}
          >
            Sair sem salvar
          </Button>
          <Button
            variant="secondary"
            onClick={() => setPerguntaSaida(false)}
            disabled={ocupado}
          >
            Continuar editando
          </Button>
          <Button
            variant="primary"
            onClick={() => void salvarESair()}
            disabled={ocupado}
            aria-busy={ocupado}
          >
            {ocupado ? "Salvando…" : "Salvar e sair"}
          </Button>
        </FormActions>
      }
    >
      {mudancas.itens.length > 0 ? (
        <div className="recrut-vagas__mudancas-caixa">
          <p className="recrut-vagas__mudancas-cabeca">
            <strong>O que mudou</strong>
            <span className="recrut__mudo">
              {plural(mudancas.total, "alteração", "alterações")}
            </span>
          </p>
          <ul className="recrut-vagas__mudancas">
            {mudancas.itens.map((m) => (
              <li key={`${m.secao}-${m.detalhe}`}>
                <span>
                  <strong>{m.secao}</strong> — {m.detalhe}
                </span>
                <Button
                  variant="subtle"
                  aria-label={`Ver ${m.secao.toLocaleLowerCase("pt-BR")}`}
                  onClick={() => {
                    setPerguntaSaida(false);
                    irPara(m.etapa - 1);
                  }}
                >
                  Ver
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {situacao === "publicada" ? (
        <p className="recrut__mudo">
          Ao salvar, a vaga continua publicada e as mudanças aparecem na hora
          para os candidatos.
        </p>
      ) : null}
    </Dialog>
  ) : (
    <Dialog
      aberto={perguntaSaida}
      titulo="Sair sem publicar a vaga?"
      descricao={
        idDaVaga
          ? "O que mudou desde o último “Salvar rascunho” fica guardado neste navegador."
          : "O rascunho fica guardado neste navegador e você continua de onde parou ao abrir “Nova vaga” de novo."
      }
      onFechar={() => setPerguntaSaida(false)}
      rodape={
        <FormActions>
          <Button variant="secondary" onClick={sairDescartando}>
            Descartar mudanças
          </Button>
          <Button variant="secondary" onClick={() => setPerguntaSaida(false)}>
            Continuar editando
          </Button>
          <Button variant="primary" onClick={sairMantendoRascunho}>
            Sair e manter rascunho
          </Button>
        </FormActions>
      }
    >
      {null}
    </Dialog>
  );

  const propsDaEdicao = editandoPublicada
    ? {
        semVoltar: true,
        rotuloDasEtapas: "Seções",
        seloDaEtapa: seloDaEdicao,
        rotuloDoProximo:
          acao === "alteracoes" ? "Salvando…" : "Salvar alterações",
        principalDesabilitado: !pendente,
        resumoDoRodape: alteracoes,
      }
    : {
        ...(proximo ? { rotuloDoProximo: proximo } : {}),
        ...(atual === 4
          ? {
              antesDoPrincipal: (
                <>
                  <span className="cadastro-etapas__rodape-resumo">
                    A vaga ganha um link próprio ao publicar.
                  </span>
                  {botaoSalvarRascunho("Salvar como rascunho")}
                </>
              ),
            }
          : {}),
      };

  return (
    <>
      {janelaDeSaida}
      <CadastroEmEtapas
        className="recrut-nova-vaga"
        tituloId={RECRUTAMENTO_TITULO_ID}
        titulo={titulo}
        descricao={
          editandoPublicada
            ? situacao === "publicada"
              ? "As mudanças aparecem para os candidatos assim que você salvar."
              : "A vaga está encerrada. Salvar não reabre a vaga."
            : "Preencha em 5 etapas. O rascunho fica guardado enquanto você preenche."
        }
        rotuloVoltar={
          editandoPublicada ? "Voltar para a vaga" : "Voltar para as vagas"
        }
        onVoltarDaPagina={sair}
        acaoDoCabecalho={acaoDoCabecalho}
        etapas={ETAPAS}
        atual={atual}
        alcancada={alcancada}
        onIrParaEtapa={irPara}
        onSubmit={onSubmit}
        rotuloConcluir={
          editandoPublicada
            ? acao === "alteracoes"
              ? "Salvando…"
              : "Salvar alterações"
            : acao === "publicar"
              ? "Publicando…"
              : "Publicar vaga"
        }
        ocupado={ocupado}
        rotuloDoFormulario={titulo}
        paineis={[
          painel(0, etapa1),
          painel(1, etapa2),
          painel(2, etapa3),
          painel(3, etapa4),
          painel(4, etapa5),
        ]}
        {...propsDaEdicao}
        {...(continuando
          ? {
              aposCabecalho: (
                <div className="recrut__aviso-rascunho" role="status">
                  <span>
                    <strong>Continuando de onde você parou.</strong>{" "}
                    {idDaVaga
                      ? "Havia mudanças guardadas neste navegador."
                      : "O rascunho desta vaga estava guardado neste navegador."}
                  </span>
                  <Button variant="secondary" onClick={comecarDoZero}>
                    {idDaVaga
                      ? "Descartar o que não foi salvo"
                      : "Começar do zero"}
                  </Button>
                </div>
              ),
            }
          : {})}
      />
    </>
  );
}

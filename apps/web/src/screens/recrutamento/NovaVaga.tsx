/**
 * T229 — R-04 a R-09 e R-11 (editar): a Nova vaga em 5 etapas (Sobre a
 * vaga, Descrição, Salário e benefícios, Perfil ideal, Revisão), o rascunho
 * no navegador (500 ms depois de cada mudança, por empresa e vaga), o
 * "Salvar rascunho" no servidor, publicar e a edição por seção da vaga já
 * publicada ou encerrada (as etapas viram seções livres e há um só "Salvar
 * alterações"). O Perfil ideal é só do RH: nunca vai à página pública.
 */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  CadastroEmEtapas,
  LinhaDoCadastro,
  SecaoDoCadastro,
  type EtapaDoCadastro,
} from "../../components/cadastro/CadastroEmEtapas";
import { EmptyState, FormActions, StatusBadge } from "../../components";
import { Button, Dialog, IconButton, ListaDeEscolha } from "../../ui";
import {
  IconeDescer,
  IconeMais,
  IconeRemover,
  IconeSubir,
} from "../../ui/icones";
import { useEdicaoEmAndamento } from "../../app/edicoesPendentes";
import { useGuardaDeSaida } from "../../app/guardaDeSaida";
import {
  ErroDoRecrutamento,
  type BeneficioDaVaga,
  type ClienteDoRecrutamento,
  type DadosDaVaga,
  type SituacaoDaVaga,
} from "../../api/recrutamentoClient";
import { useAvisar } from "../pesquisas/avisos";
import { formatarInteiro, formatarReaisDoCampo } from "../../format/moeda";
import { plural } from "../../format/plural";
import {
  apagarRascunhoLocal,
  AREAS,
  chaveDoRascunho,
  dadosParaEnviar,
  errosDaEtapa,
  etapaComPendencia,
  faixaSalarial,
  gravarRascunhoLocal,
  LIMITES,
  lerRascunhoLocal,
  MODELOS,
  moverItem,
  mudancasDaVaga,
  NIVEIS,
  REGIMES,
  resumoDosErros,
  UFS,
  VAGA_VAZIA,
  valeGuardar,
  type ErrosDaVaga,
} from "./regrasDoRecrutamento";
import {
  RECRUTAMENTO_TITULO_ID,
  type RotaDeRecrutamento,
} from "./rotasDeRecrutamento";
import "./RecrutamentoVagas.css";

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
  const [dados, setDados] = useState<DadosDaVaga>(VAGA_VAZIA);
  const [salvo, setSalvo] = useState<DadosDaVaga>(VAGA_VAZIA);
  const [atual, setAtual] = useState(
    Math.min(4, Math.max(0, secaoInicial - 1)),
  );
  const [alcancada, setAlcancada] = useState(0);
  const [erros, setErros] = useState<ErrosDaVaga>({});
  const [mensagem, setMensagem] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [carregando, setCarregando] = useState(vagaId !== undefined);
  const [naoEncontrada, setNaoEncontrada] = useState(false);
  const [continuando, setContinuando] = useState(false);
  const [disponiveis, setDisponiveis] = useState<
    { id: string; nome: string; detalhe?: string | null }[] | null
  >(null);
  const [beneficioAvulso, setBeneficioAvulso] = useState("");
  const [textoMin, setTextoMin] = useState("");
  const [textoMax, setTextoMax] = useState("");
  /** R-116 — a pergunta da saída com algo não salvo. */
  const [perguntaSaida, setPerguntaSaida] = useState(false);

  const editandoPublicada = situacao !== "rascunho";
  const chave = chaveDoRascunho(empresaId, idDaVaga);
  const usaRascunhoLocal = !editandoPublicada;

  const pendente = useMemo(
    () => JSON.stringify(dados) !== JSON.stringify(salvo),
    [dados, salvo],
  );
  useEdicaoEmAndamento(ROTULO_DA_EDICAO, {
    pendente,
    salvando: ocupado,
    ...(usaRascunhoLocal && pendente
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
        setSalvo(doServidor);
        const local =
          v.situacao === "rascunho"
            ? lerRascunhoLocal(chaveDoRascunho(empresaId, vagaId))
            : null;
        const inicial = local ? local.dados : doServidor;
        setDados(inicial);
        setTextoMin(valorEmTexto(inicial.salarioMinimo));
        setTextoMax(valorEmTexto(inicial.salarioMaximo));
        setContinuando(
          local !== null &&
            JSON.stringify(local.dados) !== JSON.stringify(doServidor),
        );
        setAlcancada(
          v.situacao === "rascunho"
            ? Math.max(0, Math.min(4, v.etapaAlcancada - 1))
            : 4,
        );
        setCarregando(false);
      })
      .catch((e) => {
        if (!vivo) return;
        setNaoEncontrada(e instanceof ErroDoRecrutamento && e.status === 404);
        setCarregando(false);
        if (!(e instanceof ErroDoRecrutamento && e.status === 404))
          setMensagem("Não foi possível carregar a vaga. Recarregue a página.");
      });
    return () => {
      vivo = false;
    };
  }, [cliente, vagaId, empresaId]);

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
    if (pendente && !ocupado) {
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

  function irPara(indice: number) {
    setMensagem("");
    setErros({});
    setAtual(indice);
  }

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
    setOcupado(true);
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
          "Não foi possível salvar o rascunho. Tente de novo.",
        ),
      );
    } finally {
      setOcupado(false);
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
    setOcupado(true);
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
          "Não foi possível salvar as alterações. Nada mudou; tente de novo.",
        ),
      );
      return false;
    } finally {
      setOcupado(false);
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
    setOcupado(true);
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
      setOcupado(false);
    }
  }

  function onSubmit(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    if (ocupado) return;
    if (atual === 4) {
      void (editandoPublicada ? salvarAlteracoes() : publicar());
      return;
    }
    if (!conferir(atual)) return;
    const proxima = atual + 1;
    setAtual(proxima);
    setAlcancada((a) => Math.max(a, proxima));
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
          title="Vaga não encontrada"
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
  if (carregando) {
    return (
      <div className="recrut" aria-busy="true">
        <h1 id={RECRUTAMENTO_TITULO_ID} tabIndex={-1}>
          Editar vaga
        </h1>
        <p className="recrut__mudo">Carregando a vaga…</p>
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

  const listaEditavel = (
    campo:
      "responsabilidades" | "requisitosObrigatorios" | "requisitosDesejaveis",
    rotulo: string,
    exemplo: string,
    botao: string,
  ) => {
    const lista = dados[campo];
    const limite = LIMITES[campo];
    return (
      <div className="recrut__lista-editavel">
        {lista.map((item, i) => (
          <div className="recrut__item-editavel" key={i}>
            <input
              className="recrut__campo-texto"
              aria-label={`${rotulo} ${i + 1}`}
              placeholder={exemplo}
              value={item}
              maxLength={LIMITES.itemDeLista}
              onChange={(e) =>
                mudar(
                  campo,
                  lista.map((x, j) => (j === i ? e.target.value : x)),
                )
              }
            />
            <span className="recrut-vagas__ordem">
              <IconButton
                label={`Subir ${rotulo.toLocaleLowerCase("pt-BR")} ${i + 1}`}
                icon={<IconeSubir tamanho={16} />}
                variant="subtle"
                disabled={i === 0}
                onClick={() => mudar(campo, moverItem(lista, i, i - 1))}
              />
              <IconButton
                label={`Descer ${rotulo.toLocaleLowerCase("pt-BR")} ${i + 1}`}
                icon={<IconeDescer tamanho={16} />}
                variant="subtle"
                disabled={i === lista.length - 1}
                onClick={() => mudar(campo, moverItem(lista, i, i + 1))}
              />
            </span>
            <IconButton
              label={`Remover ${rotulo.toLocaleLowerCase("pt-BR")} ${i + 1}`}
              icon={<IconeRemover tamanho={16} />}
              variant="subtle"
              onClick={() =>
                mudar(
                  campo,
                  lista.filter((_, j) => j !== i),
                )
              }
            />
          </div>
        ))}
        {lista.length < limite ? (
          <div>
            <Button
              variant="subtle"
              onClick={() => mudar(campo, [...lista, ""])}
            >
              <IconeMais tamanho={16} />
              {botao}
            </Button>
          </div>
        ) : null}
        <span className="recrut__contador">
          {lista.length} de {limite}
        </span>
        {erro(campo)}
      </div>
    );
  };

  const disponiveisIds = new Set((disponiveis ?? []).map((b) => b.id));
  const avulsos = dados.beneficios.filter(
    (b) => !b.beneficioId || !disponiveisIds.has(b.beneficioId),
  );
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
  const incluirAvulso = () => {
    const nome = beneficioAvulso.trim();
    if (!nome || dados.beneficios.length >= LIMITES.beneficios) return;
    const novo: BeneficioDaVaga = { beneficioId: null, nome, detalhe: null };
    mudar("beneficios", [...dados.beneficios, novo]);
    setBeneficioAvulso("");
  };

  const etapa1 = (
    <>
      <SecaoDoCadastro
        titulo="Cargo"
        descricao="Use o nome que o candidato procuraria. Evite siglas internas."
      >
        <LinhaDoCadastro
          rotulo="Título da vaga"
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
            <span className="recrut__contador">
              {[...dados.titulo].length}/{LIMITES.titulo}
            </span>
            {erro("titulo")}
          </div>
        </LinhaDoCadastro>
        <LinhaDoCadastro
          rotulo="Área e nível"
          ajuda="Ajudam a filtrar a lista de vagas."
        >
          <div className="recrut__filtros">
            <div className="recrut__campo">
              <ListaDeEscolha
                className="recrut__filtro"
                aria-label="Área"
                opcoes={opcoesDe(AREAS, "Escolha a área")}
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
                opcoes={opcoesDe(NIVEIS, "Escolha o nível")}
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
        <LinhaDoCadastro rotulo="Modelo de trabalho">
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
            ) : null}
            {erro("modeloTrabalhoOutro")}
          </div>
        </LinhaDoCadastro>
        <LinhaDoCadastro
          rotulo="Cidade e UF"
          ajuda="Para vagas remotas, use a cidade da empresa."
        >
          <div className="recrut__filtros">
            <div className="recrut__campo" style={{ flex: "1 1 220px" }}>
              <input
                className="recrut__campo-texto"
                aria-label="Cidade"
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
          ajuda="A contratação segue pela Nova admissão."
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
              <input
                className="recrut__campo-texto"
                aria-label="Descreva o tipo de contrato"
                placeholder="Ex.: Jovem Aprendiz, Trainee"
                maxLength={LIMITES.outro}
                value={dados.regimeOutro ?? ""}
                onChange={(e) => mudar("regimeOutro", e.target.value || null)}
                {...invalido("regimeOutro")}
              />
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
        titulo="Sobre a vaga"
        descricao="Duas ou três frases sobre o papel e o time."
      >
        <LinhaDoCadastro rotulo="Descrição" paraId="vaga-descricao">
          <div className="recrut__campo">
            <textarea
              id="vaga-descricao"
              className="recrut__campo-texto"
              rows={6}
              placeholder="Buscamos uma pessoa para…"
              value={dados.descricao ?? ""}
              onChange={(e) => mudar("descricao", e.target.value || null)}
              {...invalido("descricao")}
            />
            <span className="recrut__contador">
              {formatarInteiro([...(dados.descricao ?? "")].length)}/
              {formatarInteiro(LIMITES.descricao)}
            </span>
            {erro("descricao")}
          </div>
        </LinhaDoCadastro>
        <LinhaDoCadastro
          rotulo="Responsabilidades"
          ajuda="O dia a dia, em verbos."
        >
          {listaEditavel(
            "responsabilidades",
            "Responsabilidade",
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
          ajuda="Sem isso, a pessoa não consegue fazer o trabalho."
        >
          {listaEditavel(
            "requisitosObrigatorios",
            "Requisito obrigatório",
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

  const etapa3 = (
    <>
      <SecaoDoCadastro
        titulo="Faixa mensal"
        descricao="Valores brutos, por mês. Basta preencher um dos dois."
      >
        <LinhaDoCadastro rotulo="Mínimo e máximo">
          <div className="recrut__campo">
            <div className="recrut__filtros">
              <input
                className="recrut__campo-texto"
                style={{ maxWidth: 200 }}
                inputMode="decimal"
                aria-label="Salário mínimo em reais"
                placeholder="Mínimo (R$)"
                value={textoMin}
                onChange={(e) => {
                  setTextoMin(e.target.value);
                  const n = lerValor(e.target.value);
                  mudar(
                    "salarioMinimo",
                    n === null || Number.isNaN(n) ? null : n,
                  );
                }}
                {...invalido("salario")}
              />
              <input
                className="recrut__campo-texto"
                style={{ maxWidth: 200 }}
                inputMode="decimal"
                aria-label="Salário máximo em reais"
                placeholder="Máximo (R$)"
                value={textoMax}
                onChange={(e) => {
                  setTextoMax(e.target.value);
                  const n = lerValor(e.target.value);
                  mudar(
                    "salarioMaximo",
                    n === null || Number.isNaN(n) ? null : n,
                  );
                }}
                {...invalido("salario")}
              />
            </div>
            {erro("salario")}
          </div>
        </LinhaDoCadastro>
        <LinhaDoCadastro rotulo="Mostrar na vaga" grupo={false}>
          <label className="recrut__opcao">
            <input
              type="checkbox"
              checked={dados.mostrarSalario}
              onChange={(e) => mudar("mostrarSalario", e.target.checked)}
            />
            <span>
              Mostrar a faixa na página da vaga
              <br />
              <span className="recrut__mudo">
                Desligado, o candidato não vê valores. A faixa continua visível
                para o RH.
              </span>
            </span>
          </label>
        </LinhaDoCadastro>
      </SecaoDoCadastro>
      <SecaoDoCadastro
        titulo="Benefícios oferecidos"
        descricao="Aparecem na vaga pública em forma de lista. Até 15 por vaga."
      >
        <LinhaDoCadastro rotulo="Do módulo Benefícios">
          <div className="recrut__lista-editavel">
            {disponiveis === null ? (
              <span className="recrut__mudo">Carregando benefícios…</span>
            ) : disponiveis.length === 0 ? (
              <span className="recrut__mudo">
                Nenhum benefício ativo no módulo Benefícios. Adicione abaixo os
                que valem para esta vaga.
              </span>
            ) : (
              disponiveis.map((b) => (
                <label key={b.id} className="recrut__opcao">
                  <input
                    type="checkbox"
                    checked={marcado(b.id)}
                    disabled={
                      !marcado(b.id) &&
                      dados.beneficios.length >= LIMITES.beneficios
                    }
                    onChange={() => alternarBeneficio(b)}
                  />
                  <span>
                    {b.nome}
                    {b.detalhe ? (
                      <span className="recrut-vagas__detalhe">{b.detalhe}</span>
                    ) : null}
                  </span>
                </label>
              ))
            )}
          </div>
        </LinhaDoCadastro>
        <LinhaDoCadastro
          rotulo="Só nesta vaga"
          ajuda="Para o que não está no módulo Benefícios. Enter adiciona."
        >
          <div className="recrut__lista-editavel">
            {avulsos.map((b) => (
              <div key={b.nome} className="recrut__item-editavel">
                <span style={{ flex: 1 }}>{b.nome}</span>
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
            <div className="recrut__item-editavel">
              <input
                className="recrut__campo-texto"
                aria-label="Benefício que não está no sistema"
                placeholder="Ex.: Day off no aniversário"
                maxLength={LIMITES.beneficioNome}
                value={beneficioAvulso}
                onChange={(e) => setBeneficioAvulso(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    incluirAvulso();
                  }
                }}
              />
              <Button
                variant="secondary"
                onClick={incluirAvulso}
                disabled={
                  !beneficioAvulso.trim() ||
                  dados.beneficios.length >= LIMITES.beneficios
                }
              >
                Adicionar
              </Button>
            </div>
            <span className="recrut__contador">
              {dados.beneficios.length} de {LIMITES.beneficios}
            </span>
            {erro("beneficios")}
          </div>
        </LinhaDoCadastro>
      </SecaoDoCadastro>
    </>
  );

  const etapa4 = (
    <SecaoDoCadastro
      titulo="Perfil ideal"
      descricao="Visível só para quem tem acesso ao Recrutamento da empresa. Não aparece na página da vaga."
    >
      <LinhaDoCadastro rotulo="Perfil desejado" paraId="vaga-perfil">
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
            {formatarInteiro([...(dados.perfilDesejado ?? "")].length)}/
            {formatarInteiro(LIMITES.perfilDesejado)}
          </span>
          {erro("perfilDesejado")}
        </div>
      </LinhaDoCadastro>
      <LinhaDoCadastro
        rotulo="Competências comportamentais"
        ajuda="Até 6, cada uma com o que você observaria na entrevista."
      >
        <div className="recrut__lista-editavel">
          {dados.competencias.map((c, i) => (
            <div key={i} className="recrut__item-editavel">
              <input
                className="recrut__campo-texto"
                aria-label={`Competência ${i + 1}`}
                placeholder="Ex.: Comunicação"
                maxLength={LIMITES.motivoNome}
                value={c.nome}
                onChange={(e) =>
                  mudar(
                    "competencias",
                    dados.competencias.map((x, j) =>
                      j === i ? { ...x, nome: e.target.value } : x,
                    ),
                  )
                }
              />
              <input
                className="recrut__campo-texto"
                aria-label={`O que observar na competência ${i + 1}`}
                placeholder="O que observar"
                maxLength={LIMITES.itemDeLista}
                value={c.indicador}
                onChange={(e) =>
                  mudar(
                    "competencias",
                    dados.competencias.map((x, j) =>
                      j === i ? { ...x, indicador: e.target.value } : x,
                    ),
                  )
                }
              />
              <IconButton
                label={`Remover competência ${i + 1}`}
                icon={<IconeRemover tamanho={16} />}
                variant="subtle"
                onClick={() =>
                  mudar(
                    "competencias",
                    dados.competencias.filter((_, j) => j !== i),
                  )
                }
              />
            </div>
          ))}
          {dados.competencias.length < LIMITES.competencias ? (
            <div>
              <Button
                variant="subtle"
                onClick={() =>
                  mudar("competencias", [
                    ...dados.competencias,
                    { nome: "", indicador: "" },
                  ])
                }
              >
                <IconeMais tamanho={16} />
                Adicionar competência
              </Button>
            </div>
          ) : null}
          {erro("competencias")}
        </div>
      </LinhaDoCadastro>
    </SecaoDoCadastro>
  );

  const pronta = etapaComPendencia(dados) === null;
  const cartao = (
    titulo: string,
    etapa: number,
    conteudo: React.ReactNode,
    selo?: string,
  ) => (
    <section className="recrut__revisao-cartao" aria-label={titulo}>
      <header>
        <h3>
          {titulo}{" "}
          {selo ? <StatusBadge variant="neutral">{selo}</StatusBadge> : null}
        </h3>
        <Button variant="subtle" onClick={() => irPara(etapa)}>
          Editar
        </Button>
      </header>
      {conteudo}
    </section>
  );
  const listaOuVazio = (l: readonly string[]) =>
    l.filter((x) => x.trim()).length === 0 ? (
      <span className="recrut__mudo">Nada informado.</span>
    ) : (
      <ul style={{ margin: 0 }}>
        {l
          .filter((x) => x.trim())
          .map((x, i) => (
            <li key={i}>{x}</li>
          ))}
      </ul>
    );
  const etapa5 = (
    <div className="recrut__revisao">
      <div className="recrut__revisao-cartao">
        <header>
          <h3>
            {dados.titulo.trim() || "Sem título"}{" "}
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
        <dl className="recrut__dl">
          <dt>Local</dt>
          <dd>{[dados.cidade, dados.uf].filter(Boolean).join(" – ") || "—"}</dd>
          <dt>Modelo</dt>
          <dd>
            {dados.modeloTrabalho === "outro"
              ? dados.modeloTrabalhoOutro || "Outro"
              : MODELOS[dados.modeloTrabalho]}
          </dd>
          <dt>Contrato</dt>
          <dd>
            {dados.regime === "outro"
              ? dados.regimeOutro || "Outro"
              : REGIMES[dados.regime]}
          </dd>
          <dt>Salário</dt>
          <dd>
            {dados.mostrarSalario
              ? faixaSalarial(dados.salarioMinimo, dados.salarioMaximo)
              : "Não exibido"}
          </dd>
        </dl>
      </div>
      {cartao(
        "Sobre a vaga",
        1,
        <p style={{ margin: 0, whiteSpace: "pre-line" }}>
          {dados.descricao || "—"}
        </p>,
      )}
      {cartao(
        `Responsabilidades (${dados.responsabilidades.filter((x) => x.trim()).length})`,
        1,
        listaOuVazio(dados.responsabilidades),
      )}
      {cartao(
        "Requisitos",
        1,
        <dl className="recrut__dl">
          <dt>Obrigatórios</dt>
          <dd>{listaOuVazio(dados.requisitosObrigatorios)}</dd>
          <dt>Desejáveis</dt>
          <dd>{listaOuVazio(dados.requisitosDesejaveis)}</dd>
          <dt>Formação mínima</dt>
          <dd>{dados.formacaoMinima || "—"}</dd>
        </dl>,
      )}
      {cartao(
        "Salário e benefícios",
        2,
        <dl className="recrut__dl">
          <dt>Faixa</dt>
          <dd>
            {faixaSalarial(dados.salarioMinimo, dados.salarioMaximo)} por mês ·{" "}
            {dados.mostrarSalario ? "Visível na vaga" : "Só o RH vê"}
          </dd>
          <dt>Benefícios</dt>
          <dd>
            {dados.beneficios.length
              ? dados.beneficios
                  .map((b) => (b.detalhe ? `${b.nome} (${b.detalhe})` : b.nome))
                  .join(", ")
              : "—"}
          </dd>
        </dl>,
      )}
      {cartao(
        "Perfil ideal",
        3,
        <dl className="recrut__dl">
          <dt>Perfil desejado</dt>
          <dd>{dados.perfilDesejado || "—"}</dd>
          <dt>Competências</dt>
          <dd>
            {dados.competencias.filter((c) => c.nome.trim()).length
              ? dados.competencias
                  .filter((c) => c.nome.trim())
                  .map((c) =>
                    c.indicador ? `${c.nome}: ${c.indicador}` : c.nome,
                  )
                  .join("\n")
              : "—"}
          </dd>
        </dl>,
        "Só o RH vê",
      )}
    </div>
  );

  const titulo = editandoPublicada
    ? "Editar vaga"
    : idDaVaga
      ? "Rascunho da vaga"
      : "Nova vaga";
  const proximo =
    atual < 4 ? `Próximo: ${ETAPAS[atual + 1]!.titulo}` : undefined;
  const mudancas = mudancasDaVaga(salvo, dados);
  const alteracoes =
    mudancas.total > 0
      ? plural(mudancas.total, "alteração não salva", "alterações não salvas")
      : pendente
        ? "Há alterações não salvas"
        : "Tudo salvo";
  const janelaDeSaida = editandoPublicada ? (
    <Dialog
      aberto={perguntaSaida}
      titulo="Sair sem salvar as alterações?"
      descricao="O que mudou nesta vaga ainda não foi salvo. Os candidatos continuam vendo a versão anterior."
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
          <Button onClick={() => void salvarESair()} disabled={ocupado}>
            {ocupado ? "Salvando…" : "Salvar e sair"}
          </Button>
        </FormActions>
      }
    >
      {mudancas.itens.length > 0 ? (
        <>
          <p style={{ marginTop: 0 }}>
            <strong>O que mudou</strong>
          </p>
          <ul className="recrut-vagas__mudancas">
            {mudancas.itens.map((m) => (
              <li key={`${m.secao}-${m.detalhe}`}>
                <strong>{m.secao}</strong> — {m.detalhe}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </Dialog>
  ) : (
    <Dialog
      aberto={perguntaSaida}
      titulo="Sair sem publicar a vaga?"
      descricao={
        valeGuardar(dados)
          ? "O que você preencheu fica salvo neste navegador para continuar depois. Descartar apaga o que ainda não foi salvo."
          : "Ainda não há o que guardar como rascunho. Descartar apaga o que foi preenchido."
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
          {valeGuardar(dados) ? (
            <Button onClick={sairMantendoRascunho}>
              Sair e manter rascunho
            </Button>
          ) : null}
        </FormActions>
      }
    >
      {null}
    </Dialog>
  );

  return (
    <>
      {janelaDeSaida}
      <CadastroEmEtapas
        tituloId={RECRUTAMENTO_TITULO_ID}
        titulo={titulo}
        descricao={
          editandoPublicada
            ? `Salvar não muda a situação: a vaga continua ${situacao === "publicada" ? "publicada" : "encerrada"}${
                totalCandidatos > 0
                  ? " e os candidatos continuam no processo"
                  : ""
              }.`
            : "Descreva a vaga em 5 etapas. Ela ganha um link próprio ao publicar."
        }
        rotuloVoltar={
          editandoPublicada ? "Voltar para a vaga" : "Voltar para as vagas"
        }
        onVoltarDaPagina={sair}
        etapas={ETAPAS}
        atual={atual}
        alcancada={alcancada}
        onIrParaEtapa={irPara}
        onSubmit={onSubmit}
        rotuloConcluir={
          editandoPublicada ? "Salvar alterações" : "Publicar vaga"
        }
        {...(proximo ? { rotuloDoProximo: proximo } : {})}
        ocupado={ocupado}
        cancelarEmTodaEtapa
        rotuloDoFormulario={titulo}
        paineis={[etapa1, etapa2, etapa3, etapa4, etapa5]}
        {...(mensagem
          ? {
              mensagem: (
                <p className="recrut__erro" role="alert" style={{ margin: 0 }}>
                  {mensagem}
                </p>
              ),
            }
          : {})}
        {...(continuando
          ? {
              aposCabecalho: (
                <div className="recrut__aviso-rascunho" role="status">
                  <span>
                    <strong>Continuando de onde você parou.</strong> O rascunho
                    desta vaga estava guardado neste navegador.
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
        acoesDoProgresso={
          editandoPublicada ? (
            <>
              <span className="recrut__mudo">{alteracoes}</span>
              {atual < 4 ? (
                <Button
                  variant="secondary"
                  onClick={() => void salvarAlteracoes()}
                  disabled={ocupado || !pendente}
                >
                  Salvar alterações
                </Button>
              ) : null}
            </>
          ) : (
            <Button
              variant="secondary"
              onClick={() => void salvarRascunho()}
              disabled={ocupado}
            >
              Salvar rascunho
            </Button>
          )
        }
      />
    </>
  );
}

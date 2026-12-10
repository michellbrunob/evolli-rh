/**
 * T209 (Bloco C) — importação de colaboradores por planilha CSV, numa página
 * própria (`#/pessoas/importar`), em três passos: **modelo e arquivo**,
 * **conferência** e **resultado**.
 *
 * Ficha de tratamento (seção 29.2 do dossiê): o arquivo é lido só nesta aba e
 * nunca sai dela como arquivo nem é guardado; o que vai ao servidor é uma
 * admissão por linha válida, pelo `POST /v1/colaboradores` de sempre, com
 * `Idempotency-Key` própria da linha — gerada na conferência e mantida nas
 * novas tentativas, então reenviar nunca admite a mesma pessoa duas vezes.
 * Mensagens e relatório dizem linha, campo e motivo, nunca o valor.
 *
 * O envio é sequencial (C-7). Recusa do servidor fica na linha e a importação
 * segue; falha de rede ou do servidor vira "não confirmada" (reenvio seguro);
 * sessão expirada ou permissão negada param tudo, e o resto fica "não
 * enviada". Com planilha conferida e não importada, sair pergunta (T200);
 * durante o envio, a saída e a troca de empresa esperam.
 */
import { IconeVoltar } from "../../../ui/icones";
import { useEffect, useId, useRef, useState } from "react";
import { ApiError, enviarAdmissao } from "../../../api/colaboradoresClient";
import { criarCargo, listarCargos } from "../../../api/cargoClient";
import { comNovaTentativa, falhaPassageira } from "../../../api/novaTentativa";
import {
  consultarOrganograma,
  localizarGestorPorCpf,
} from "../../../api/organogramaClient";
import {
  criarDepartamento,
  listarAreas,
  listarCentrosCusto,
  listarDepartamentos,
  listarEmpresasMulti,
  listarUnidades,
  type EmpresaApi,
} from "../../../api/organizacaoClient";
import { useEdicaoEmAndamento } from "../../../app/edicoesPendentes";
import { useGuardaDeSaida } from "../../../app/guardaDeSaida";
import { formatarDiaCivil } from "../../../format/data";
import { PageHeader, Surface } from "../../../components";
import { baixarArquivo } from "../../dashboard/exportacao";
import { Button, Dialog, IconButton, Input } from "../../../ui";
import { ROTULO_TIPO_DE_VINCULO } from "../ColaboradoresScreen";
import {
  DEFINICAO_DAS_COLUNAS,
  LIMITE_DE_LINHAS,
  chaveDaLinha,
  conferirPlanilha,
  cpfDoGestor,
  gerarModelo,
  lerPlanilha,
  montarAdmissao,
  ordemDeEnvio,
  referenciasQueFaltam,
  relatorioDeErros,
  resolverGestoresDaPlanilha,
  verificarTamanho,
  type AdmissaoDaLinha,
  type GestorDaLinha,
  type ItemDoRelatorio,
  type LinhaConferida,
  type ReferenciaDoCatalogo,
  type ReferenciaQueFalta,
  type Referencias,
} from "./planilhaColaboradores";
import {
  NOME_DO_MODELO_XLSX,
  TIPO_MIME_XLSX,
  gerarModeloXlsx,
  lerPlanilhaXlsx,
  pareceXlsx,
} from "./planilhaXlsx";
import "./ImportarColaboradoresScreen.css";

export const IMPORTAR_COLABORADORES_TITULO_ID = "importar-colaboradores-titulo";

const TITULO = "Importar planilha de colaboradores";
const ROTULO_DO_ARQUIVO = "Arquivo da planilha (.xlsx ou .csv)";
/** T212 — o que o campo de arquivo aceita. */
const FORMATOS_ACEITOS = `.xlsx,.csv,${TIPO_MIME_XLSX},text/csv`;
const AVISO_NADA_IMPORTADO = "Nenhuma pessoa da planilha foi importada ainda.";

type Passo = "arquivo" | "conferencia" | "resultado";

const PASSOS: ReadonlyArray<readonly [Passo, string]> = [
  ["arquivo", "Modelo e arquivo"],
  ["conferencia", "Conferência"],
  ["resultado", "Resultado"],
];

type EstadoDoEnvio =
  "admitida" | "ja_importada" | "recusada" | "incerta" | "nao_enviada";

interface Envio {
  readonly estado: EstadoDoEnvio;
  readonly motivo?: string;
}

const ROTULO_DO_ESTADO: Readonly<Record<EstadoDoEnvio, string>> = {
  admitida: "Admitida",
  ja_importada: "Já importada antes",
  recusada: "Recusada",
  incerta: "Não confirmada",
  nao_enviada: "Não enviada",
};

/** Estados em que a pessoa está admitida (agora ou numa importação anterior). */
const ENTROU: ReadonlySet<EstadoDoEnvio> = new Set([
  "admitida",
  "ja_importada",
]);

/** A mesma pessoa (mesma chave) já admitida antes, com outros dados. */
const MOTIVO_DIVERGENTE =
  "Esta pessoa já foi importada antes com outros dados. Confira e corrija pela ficha.";

/**
 * T220 — o dado único que o servidor recusou (409), dito pelo campo — nunca
 * o valor enviado.
 */
const MOTIVO_EM_USO: Readonly<Record<string, string>> = {
  "perfilPessoal.cpf": "CPF já cadastrado nesta empresa.",
  matricula: "Matrícula já usada nesta empresa.",
  "contatos.emailPessoal": "E-mail pessoal já usado nesta empresa.",
};

/**
 * Linha pronta para enviar, com a chave fixada na conferência: determinística
 * pela identidade da pessoa na empresa (`chaveDaLinha`), então reimportar o
 * mesmo arquivo nunca admite de novo.
 */
interface LinhaPronta {
  readonly numero: number;
  readonly admissao: AdmissaoDaLinha;
  readonly chave: string;
}

/** Hoje no calendário de quem usa (o limite da data de nascimento). */
function hojeLocal(): string {
  const agora = new Date();
  const mes = String(agora.getMonth() + 1).padStart(2, "0");
  const dia = String(agora.getDate()).padStart(2, "0");
  return `${agora.getFullYear()}-${mes}-${dia}`;
}

/** Os bytes do arquivo, lidos só nesta aba. */
function lerBytes(arquivo: File): Promise<Uint8Array> {
  return new Promise((resolver, rejeitar) => {
    const leitor = new FileReader();
    leitor.onload = () =>
      resolver(new Uint8Array(leitor.result as ArrayBuffer));
    leitor.onerror = () => rejeitar(leitor.error);
    leitor.readAsArrayBuffer(arquivo);
  });
}

/**
 * T212 — `.xlsx` (pelo nome ou pela assinatura) vai à leitura da aba
 * Colaboradores; o resto, ao CSV em UTF-8 de sempre. As duas chegam à mesma
 * estrutura e à mesma conferência.
 */
async function lerArquivo(arquivo: File) {
  const bytes = await lerBytes(arquivo);
  return pareceXlsx(arquivo.name, bytes)
    ? lerPlanilhaXlsx(bytes)
    : lerPlanilha(new TextDecoder("utf-8").decode(bytes));
}

/** Todas as páginas de um catálogo ativo — sem o teto de 100 (T190). */
async function todosAtivos(
  listar: (query: {
    status: string;
    pagina: number;
    tamanhoPagina: number;
  }) => Promise<{
    itens: Array<
      ReferenciaDoCatalogo & { nome?: string; departamentoId?: string }
    >;
    total: number;
  }>,
): Promise<ReferenciaDoCatalogo[]> {
  const itens: ReferenciaDoCatalogo[] = [];
  for (let pagina = 1; ; pagina += 1) {
    // T247 (AJ-03) — só leitura: falha passageira do servidor é repetida.
    const resposta = await comNovaTentativa(() =>
      listar({
        status: "ativo",
        pagina,
        tamanhoPagina: 100,
      }),
    );
    itens.push(
      ...resposta.itens.map(({ id, codigo, nome, departamentoId }) => ({
        id,
        codigo,
        // T247 (AJ-01) — a planilha também pode trazer o nome.
        ...(nome ? { nome } : {}),
        // T220 — a área leva o seu departamento.
        ...(departamentoId ? { departamentoId } : {}),
      })),
    );
    if (resposta.itens.length === 0 || itens.length >= resposta.total) {
      return itens;
    }
  }
}

function plural(n: number, um: string, varios: string): string {
  return `${n} ${n === 1 ? um : varios}`;
}

function quantas(n: number, um: string, varios: string): string {
  return n === 0 ? `nenhuma ${um}` : plural(n, um, varios);
}

/** T247 (AJ-01) — um departamento ou cargo a criar antes de importar. */
interface ItemNovo extends ReferenciaQueFalta {
  readonly tipo: "departamento" | "cargo";
  readonly chave: string;
}

const SEM_FALTAS: readonly ItemNovo[] = [];

function itensNovos(faltam: {
  readonly departamentos: readonly ReferenciaQueFalta[];
  readonly cargos: readonly ReferenciaQueFalta[];
}): ItemNovo[] {
  const comTipo = (
    tipo: ItemNovo["tipo"],
    lista: readonly ReferenciaQueFalta[],
  ) =>
    lista.map((item) => ({
      ...item,
      tipo,
      chave: `${tipo}:${item.codigo ?? item.nome}`,
    }));
  return [
    ...comTipo("departamento", faltam.departamentos),
    ...comTipo("cargo", faltam.cargos),
  ];
}

/** "1 departamento e 2 cargos", "3 cargos". */
function resumoDosNovos(itens: readonly ItemNovo[]): string {
  const deps = itens.filter((i) => i.tipo === "departamento").length;
  const cargos = itens.length - deps;
  return [
    deps > 0 ? plural(deps, "departamento", "departamentos") : null,
    cargos > 0 ? plural(cargos, "cargo", "cargos") : null,
  ]
    .filter(Boolean)
    .join(" e ");
}

/** O motivo da recusa como o servidor o deu (nunca o valor enviado). */
function motivoDaRecusa(erro: ApiError): string {
  if (erro.codigo === "idempotencia_conteudo_divergente") {
    return MOTIVO_DIVERGENTE;
  }
  const primeiro = erro.erros?.[0];
  if (primeiro?.motivo === "em_uso" && MOTIVO_EM_USO[primeiro.campo]) {
    return (erro.erros ?? [])
      .map((e) => MOTIVO_EM_USO[e.campo] ?? e.motivo)
      .join(" ");
  }
  return primeiro?.motivo ?? erro.message;
}

export interface ImportarColaboradoresScreenProps {
  /** Voltar à listagem de Colaboradores. */
  readonly onSair: () => void;
  /**
   * T212 — arquivo já escolhido no painel "Adicionar colaborador": a página
   * o confere assim que a empresa ativa é conhecida.
   */
  readonly arquivoInicial?: File | null;
  /** Avisado depois de ler o arquivo inicial (o shell o esquece). */
  readonly onArquivoInicialLido?: () => void;
}

export function ImportarColaboradoresScreen({
  onSair,
  arquivoInicial = null,
  onArquivoInicialLido,
}: ImportarColaboradoresScreenProps) {
  const prefixo = useId();
  const [empresa, setEmpresa] = useState<EmpresaApi | null>(null);
  const [falhaDaEmpresa, setFalhaDaEmpresa] = useState(false);
  const [passo, setPasso] = useState<Passo>("arquivo");
  const [lendo, setLendo] = useState(false);
  const [erroDoArquivo, setErroDoArquivo] = useState<string | null>(null);
  const [nomeDoArquivo, setNomeDoArquivo] = useState<string | null>(null);
  const [conferidas, setConferidas] = useState<readonly LinhaConferida[]>([]);
  const [prontas, setProntas] = useState<readonly LinhaPronta[]>([]);
  // T230 — a coluna "Gestor direto": o gestor resolvido de cada linha e os
  // avisos (na conferência e, se o gestor da planilha não entrou, no envio).
  const [gestores, setGestores] = useState<ReadonlyMap<number, GestorDaLinha>>(
    new Map(),
  );
  const [avisosDoGestor, setAvisosDoGestor] = useState<
    ReadonlyMap<number, string>
  >(new Map());
  const [avisosDoEnvio, setAvisosDoEnvio] = useState<
    ReadonlyMap<number, string>
  >(new Map());
  /** O id de quem entrou, por linha (vale entre as tentativas). */
  const idsDasLinhasRef = useRef(new Map<number, string>());
  const [confirmando, setConfirmando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [progresso, setProgresso] = useState({ feitas: 0, total: 0 });
  const [envios, setEnvios] = useState<ReadonlyMap<number, Envio>>(new Map());
  const [interrupcao, setInterrupcao] = useState<string | null>(null);
  const enviandoRef = useRef(false);
  // T247 (AJ-01) — departamentos e cargos que a planilha usa e não existem.
  const arquivoRef = useRef<File | null>(null);
  const [novos, setNovos] = useState<readonly ItemNovo[]>(SEM_FALTAS);
  const [nomesDosNovos, setNomesDosNovos] = useState<
    ReadonlyMap<string, string>
  >(new Map());
  const criadosRef = useRef<Set<string>>(new Set());
  const [criandoNovos, setCriandoNovos] = useState(false);
  const [janelaDosNovos, setJanelaDosNovos] = useState(false);
  const [erroDosNovos, setErroDosNovos] = useState<string | null>(null);
  const tituloDoPassoRef = useRef<HTMLHeadingElement | null>(null);
  /** Pedido de foco no título do passo (conta, para valer no mesmo passo). */
  const [pedidoDeFoco, setPedidoDeFoco] = useState(0);

  useEffect(() => {
    let vigente = true;
    void (async () => {
      try {
        const resposta = await listarEmpresasMulti();
        if (!vigente) return;
        const unica =
          resposta.itens.length === 1 ? resposta.itens[0] : undefined;
        if (unica) setEmpresa(unica);
        else setFalhaDaEmpresa(true);
      } catch {
        if (vigente) setFalhaDaEmpresa(true);
      }
    })();
    return () => {
      vigente = false;
    };
  }, []);

  // O foco vai ao título do passo, depois de ele aparecer — também quando o
  // passo se repete (o resultado de uma nova tentativa).
  useEffect(() => {
    if (pedidoDeFoco > 0) tituloDoPassoRef.current?.focus();
  }, [pedidoDeFoco]);

  function irPara(novo: Passo) {
    setPasso(novo);
    setPedidoDeFoco((n) => n + 1);
  }

  const pendentes = prontas.filter((linha) => {
    const estado = envios.get(linha.numero)?.estado;
    return estado === undefined || !ENTROU.has(estado);
  });

  // T200 — planilha conferida e ainda não importada é edição pendente; o
  // envio, salvamento em andamento.
  useEdicaoEmAndamento("Importação de colaboradores", {
    pendente: passo === "conferencia" && prontas.length > 0,
    salvando: enviando,
    aviso: AVISO_NADA_IMPORTADO,
  });
  const guarda = useGuardaDeSaida();
  function sair() {
    guarda.solicitarSaida({ executar: onSair });
  }

  function recomecar() {
    arquivoRef.current = null;
    setNovos(SEM_FALTAS);
    setErroDoArquivo(null);
    setNomeDoArquivo(null);
    setConferidas([]);
    setProntas([]);
    setGestores(new Map());
    setAvisosDoGestor(new Map());
    setAvisosDoEnvio(new Map());
    idsDasLinhasRef.current = new Map();
    setEnvios(new Map());
    setInterrupcao(null);
    setProgresso({ feitas: 0, total: 0 });
    irPara("arquivo");
  }

  async function aoEscolherArquivo(
    evento: React.ChangeEvent<HTMLInputElement>,
  ) {
    const campo = evento.currentTarget;
    const arquivo = campo.files?.[0];
    // O mesmo arquivo pode ser escolhido de novo depois de corrigido.
    campo.value = "";
    if (arquivo) await processarArquivo(arquivo);
  }

  // T212 — o arquivo escolhido no painel é conferido uma vez, quando a
  // empresa ativa chega.
  const arquivoInicialLidoRef = useRef(false);
  useEffect(() => {
    if (!arquivoInicial || !empresa || arquivoInicialLidoRef.current) return;
    arquivoInicialLidoRef.current = true;
    void processarArquivo(arquivoInicial).finally(() =>
      onArquivoInicialLido?.(),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arquivoInicial, empresa]);

  async function processarArquivo(arquivo: File) {
    if (!empresa) return;
    setErroDoArquivo(null);
    const porTamanho = verificarTamanho(arquivo.size);
    if (porTamanho) {
      setErroDoArquivo(porTamanho);
      return;
    }
    setLendo(true);
    try {
      const lida = await lerArquivo(arquivo);
      if ("erro" in lida) {
        setErroDoArquivo(lida.erro);
        return;
      }
      const [departamentos, cargos, unidades, areas, centrosCusto] =
        await Promise.all([
          todosAtivos(listarDepartamentos),
          todosAtivos(listarCargos),
          todosAtivos(listarUnidades),
          // T220 — Área e Centro de custo, também só os ativos da empresa.
          todosAtivos(listarAreas),
          todosAtivos(listarCentrosCusto),
        ]);
      const referencias: Referencias = {
        departamentos,
        cargos,
        unidades,
        areas,
        centrosCusto,
      };
      const linhas = conferirPlanilha(lida, referencias, hojeLocal());
      const faltam = itensNovos(referenciasQueFaltam(lida, referencias));
      const gestoresResolvidos = await resolverGestores(linhas);
      arquivoRef.current = arquivo;
      criadosRef.current = new Set();
      setNovos(faltam);
      setNomesDosNovos(new Map(faltam.map((item) => [item.chave, item.nome])));
      setErroDosNovos(null);
      setNomeDoArquivo(arquivo.name);
      setConferidas(linhas);
      setProntas(
        await Promise.all(
          linhas.flatMap((linha) => {
            const admissao = linha.admissao;
            return admissao
              ? [
                  chaveDaLinha(empresa.id, admissao).then((chave) => ({
                    numero: linha.numero,
                    admissao,
                    chave,
                  })),
                ]
              : [];
          }),
        ),
      );
      setGestores(gestoresResolvidos.gestores);
      setAvisosDoGestor(gestoresResolvidos.avisos);
      setAvisosDoEnvio(new Map());
      idsDasLinhasRef.current = new Map();
      setEnvios(new Map());
      irPara("conferencia");
    } catch (erro) {
      setErroDoArquivo(
        falhaPassageira(erro)
          ? "O servidor não respondeu ao consultar os cadastros da empresa. A planilha não foi alterada: aguarde um instante e tente de novo."
          : "Não foi possível ler o arquivo ou consultar os cadastros da empresa agora. Tente de novo.",
      );
    } finally {
      setLendo(false);
    }
  }

  /**
   * T230 — a coluna "Gestor direto" das linhas prontas: quem já trabalha na
   * empresa vem do organograma (nome) e da consulta por CPF; quem está na
   * planilha, das próprias linhas. Sem nenhuma linha com gestor, nada é
   * consultado.
   */
  async function resolverGestores(linhas: readonly LinhaConferida[]) {
    const comGestor = linhas.flatMap((l) =>
      l.admissao
        ? [
            {
              numero: l.numero,
              nome: l.admissao.nome,
              ...(l.admissao.cpf ? { cpf: l.admissao.cpf } : {}),
              ...(l.gestorDireto ? { gestorDireto: l.gestorDireto } : {}),
            },
          ]
        : [],
    );
    if (!comGestor.some((l) => l.gestorDireto)) {
      return { gestores: new Map(), avisos: new Map() };
    }
    const cpfsDaPlanilha = new Set(comGestor.flatMap((l) => l.cpf ?? []));
    const cpfsDeFora = [
      ...new Set(
        comGestor.flatMap((l) => {
          const cpf = l.gestorDireto ? cpfDoGestor(l.gestorDireto) : null;
          return cpf !== null && !cpfsDaPlanilha.has(cpf) ? [cpf] : [];
        }),
      ),
    ];
    const [organograma, achados] = await Promise.all([
      consultarOrganograma(),
      Promise.all(
        cpfsDeFora.map(
          async (cpf) => [cpf, await localizarGestorPorCpf(cpf)] as const,
        ),
      ),
    ]);
    const porCpf = new Map<string, string>();
    for (const [cpf, id] of achados) if (id !== null) porCpf.set(cpf, id);
    return resolverGestoresDaPlanilha(
      comGestor,
      organograma.pessoas.map((p) => ({ id: p.id, nome: p.nome })),
      porCpf,
    );
  }

  /**
   * T247 (AJ-01) — cria, um por vez, os departamentos e cargos que faltam
   * (com o nome conferido) e confere a planilha de novo. Numa falha, para e
   * diz qual item; os já criados não se repetem na nova tentativa.
   */
  async function criarNovosEConferir() {
    if (!empresa || criandoNovos) return;
    const nomeDe = (item: ItemNovo) =>
      (nomesDosNovos.get(item.chave) ?? item.nome)
        .trim()
        .replace(/ {2,}/g, " ");
    if (novos.some((item) => nomeDe(item) === "")) {
      setErroDosNovos("Informe o nome de cada item.");
      return;
    }
    setErroDosNovos(null);
    setCriandoNovos(true);
    try {
      for (const item of novos) {
        if (criadosRef.current.has(item.chave)) continue;
        const dto = {
          ...(item.codigo ? { codigo: item.codigo } : {}),
          nome: nomeDe(item),
          empresaId: empresa.id,
        };
        try {
          if (item.tipo === "departamento") await criarDepartamento(dto);
          else await criarCargo(dto);
        } catch (erro) {
          const motivo =
            erro instanceof Error && erro.message
              ? erro.message
              : "tente de novo.";
          setErroDosNovos(
            `Não foi possível criar o ${item.tipo} ${nomeDe(item)}: ${motivo}`,
          );
          return;
        }
        criadosRef.current.add(item.chave);
      }
      setJanelaDosNovos(false);
      if (arquivoRef.current) await processarArquivo(arquivoRef.current);
    } finally {
      setCriandoNovos(false);
    }
  }

  async function enviar(linhasPedidas: readonly LinhaPronta[]) {
    // T230 — quem é gestor de outra linha entra antes (o id vai na admissão).
    const linhas = ordemDeEnvio(linhasPedidas, gestores);
    const avisosNovos = new Map(avisosDoEnvio);
    if (enviandoRef.current || !empresa || linhas.length === 0) return;
    enviandoRef.current = true;
    setConfirmando(false);
    setEnviando(true);
    setInterrupcao(null);
    setProgresso({ feitas: 0, total: linhas.length });
    const resultado = new Map(envios);
    let parada: string | null = null;
    for (const [indice, linha] of linhas.entries()) {
      if (parada !== null) {
        resultado.set(linha.numero, { estado: "nao_enviada" });
        continue;
      }
      setProgresso({ feitas: indice, total: linhas.length });
      try {
        const gestor = gestores.get(linha.numero);
        const gestorDiretoId =
          gestor?.tipo === "existente"
            ? gestor.id
            : gestor?.tipo === "linha"
              ? idsDasLinhasRef.current.get(gestor.numero)
              : undefined;
        if (gestor?.tipo === "linha" && gestorDiretoId === undefined) {
          avisosNovos.set(
            linha.numero,
            resultado.get(gestor.numero)?.estado === "incerta"
              ? `Gestor direto: a linha ${gestor.numero} (o gestor) ficou sem confirmação; a pessoa entrou sem gestor. Confira e ajuste no organograma.`
              : `Gestor direto: a linha ${gestor.numero} (o gestor) não entrou; a pessoa entrou sem gestor.`,
          );
        }
        const corpo = montarAdmissao(linha.admissao, empresa.id);
        const { admissao, reenvio } = await enviarAdmissao(
          gestorDiretoId
            ? { ...corpo, contrato: { ...corpo.contrato, gestorDiretoId } }
            : corpo,
          { chaveIdempotencia: linha.chave },
        );
        idsDasLinhasRef.current.set(linha.numero, admissao.id);
        // Reenvio devolve a admissão de antes, como estava: um gestor
        // incluído só agora na planilha não é aplicado.
        if (reenvio && gestorDiretoId) {
          avisosNovos.set(
            linha.numero,
            "Gestor direto: a linha já tinha sido importada e o gestor da planilha não foi aplicado. Se ela entrou sem gestor, ajuste no organograma.",
          );
        }
        resultado.set(linha.numero, {
          estado: reenvio ? "ja_importada" : "admitida",
        });
      } catch (erro: unknown) {
        if (
          erro instanceof ApiError &&
          (erro.status === 401 || erro.status === 403)
        ) {
          parada =
            erro.status === 401
              ? "Sua sessão expirou. Entre de novo e tente as que faltaram."
              : "Seu acesso não permite admitir nesta empresa. Nada mais foi enviado.";
          resultado.set(linha.numero, { estado: "nao_enviada" });
        } else if (erro instanceof ApiError && erro.status < 500) {
          resultado.set(linha.numero, {
            estado: "recusada",
            motivo: motivoDaRecusa(erro),
          });
        } else {
          resultado.set(linha.numero, {
            estado: "incerta",
            motivo:
              "Sem confirmação do servidor. Tentar de novo é seguro: a mesma linha nunca é admitida duas vezes.",
          });
        }
      }
    }
    setEnvios(resultado);
    setAvisosDoEnvio(avisosNovos);
    setInterrupcao(parada);
    setProgresso({ feitas: linhas.length, total: linhas.length });
    setEnviando(false);
    enviandoRef.current = false;
    irPara("resultado");
  }

  function baixarModeloXlsx() {
    baixarArquivo(gerarModeloXlsx(), NOME_DO_MODELO_XLSX, TIPO_MIME_XLSX);
  }

  function baixarModeloCsv() {
    baixarArquivo(gerarModelo(), "modelo-importacao-colaboradores.csv");
  }

  function baixarRelatorio() {
    const itens: ItemDoRelatorio[] = [
      ...conferidas.flatMap((linha) =>
        linha.erros.map((erro) => ({ numero: linha.numero, ...erro })),
      ),
      ...prontas.flatMap((linha) => {
        const envio = envios.get(linha.numero);
        if (!envio || ENTROU.has(envio.estado)) return [];
        return [
          {
            numero: linha.numero,
            campo: "Envio",
            motivo: `${ROTULO_DO_ESTADO[envio.estado]}${envio.motivo ? `: ${envio.motivo}` : ""}`,
          },
        ];
      }),
    ].sort((a, b) => a.numero - b.numero);
    baixarArquivo(
      relatorioDeErros(itens),
      "relatorio-importacao-colaboradores.csv",
    );
  }

  const comErro = conferidas.filter((linha) => linha.admissao === null);
  const admitidas = prontas.filter(
    (l) => envios.get(l.numero)?.estado === "admitida",
  ).length;
  const jaImportadas = prontas.filter(
    (l) => envios.get(l.numero)?.estado === "ja_importada",
  ).length;
  const contagem = (estado: EstadoDoEnvio) =>
    pendentes.filter((l) => envios.get(l.numero)?.estado === estado).length;
  const partesPendentes = (
    [
      ["recusada", "recusada", "recusadas"],
      ["incerta", "não confirmada", "não confirmadas"],
      ["nao_enviada", "não enviada", "não enviadas"],
    ] as const
  )
    .map(([estado, um, varios]) => [contagem(estado), um, varios] as const)
    .filter(([n]) => n > 0)
    .map(([n, um, varios]) => plural(n, um, varios));
  const resumoDoResultado = `${
    admitidas === 0
      ? "Nenhuma admitida"
      : plural(admitidas, "admitida", "admitidas")
  }, ${
    jaImportadas > 0
      ? `${plural(jaImportadas, "já importada antes", "já importadas antes")}, `
      : ""
  }${
    pendentes.length === 0
      ? "nenhuma pendente"
      : `${plural(pendentes.length, "pendente", "pendentes")}: ${partesPendentes.join(", ")}`
  }.`;
  const rotuloImportar = `Importar ${plural(prontas.length, "colaborador", "colaboradores")}`;
  const idTituloDoPasso = `${prefixo}-passo`;

  return (
    <div className="importar-colaboradores">
      {/* T209 — a trilha fica só na barra superior (sem repetição). */}
      <header className="importar-colaboradores__cabecalho">
        <IconButton
          label="Voltar para Colaboradores"
          icon={<IconeVoltar tamanho={18} />}
          onClick={sair}
        />
        <PageHeader
          headingLevel={1}
          titleId={IMPORTAR_COLABORADORES_TITULO_ID}
          title={TITULO}
          description="Traga várias pessoas de uma vez: cada linha válida vira uma admissão, como no cadastro individual."
        />
      </header>

      <ol
        className="importar-colaboradores__passos"
        aria-label="Passos da importação"
      >
        {PASSOS.map(([id, rotulo], i) => (
          <li
            key={id}
            className="importar-colaboradores__passo"
            data-estado={id === passo ? "atual" : undefined}
            {...(id === passo ? { "aria-current": "step" as const } : {})}
          >
            <span className="importar-colaboradores__numero">{i + 1}</span>
            {rotulo}
          </li>
        ))}
      </ol>

      {empresa ? (
        <p className="importar-colaboradores__empresa">
          Importando em{" "}
          <strong>
            {empresa.nome} ({empresa.codigo})
          </strong>
          .
        </p>
      ) : falhaDaEmpresa ? (
        <p className="importar-colaboradores__erro" role="alert">
          Não foi possível identificar a empresa ativa. Volte a Colaboradores e
          tente de novo.
        </p>
      ) : null}

      {passo === "arquivo" ? (
        <Surface as="section" padding="md" aria-labelledby={idTituloDoPasso}>
          <h2
            id={idTituloDoPasso}
            ref={tituloDoPassoRef}
            tabIndex={-1}
            className="importar-colaboradores__titulo-passo"
          >
            Modelo e arquivo
          </h2>
          <p className="importar-colaboradores__texto">
            O modelo é uma planilha .xlsx, com as colunas em blocos (pessoa,
            contatos, vínculo, lotação, contrato e endereço) e as abas
            Instruções, Exemplos e Listas. Um .csv em UTF-8 continua aceito, e o
            modelo anterior do Evolli também. Até {LIMITE_DE_LINHAS} linhas e 1
            MB. As pessoas entram sempre na empresa selecionada. O arquivo é
            lido só neste navegador — não é enviado nem guardado. Colunas fora
            do modelo recusam o arquivo inteiro.
          </p>
          <div className="importar-colaboradores__tabela-rolagem">
            <table className="importar-colaboradores__tabela">
              <caption>Colunas da planilha</caption>
              <thead>
                <tr>
                  <th scope="col">Coluna</th>
                  <th scope="col">Bloco</th>
                  <th scope="col">Uso</th>
                  <th scope="col">Formato</th>
                </tr>
              </thead>
              <tbody>
                {DEFINICAO_DAS_COLUNAS.map((coluna) => (
                  <tr key={coluna.chave}>
                    <th scope="row">{coluna.rotulo}</th>
                    <td>{coluna.bloco}</td>
                    <td>{coluna.obrigatoria ? "Obrigatória" : "Opcional"}</td>
                    <td>{coluna.formato}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="importar-colaboradores__acoes">
            <Button variant="secondary" onClick={baixarModeloXlsx}>
              Baixar modelo (.xlsx)
            </Button>
            <Button variant="subtle" onClick={baixarModeloCsv}>
              Baixar modelo em CSV
            </Button>
          </div>
          <div className="importar-colaboradores__arquivo">
            <label htmlFor={`${prefixo}-arquivo`}>{ROTULO_DO_ARQUIVO}</label>
            <input
              id={`${prefixo}-arquivo`}
              type="file"
              accept={FORMATOS_ACEITOS}
              disabled={!empresa || lendo}
              aria-describedby={
                erroDoArquivo ? `${prefixo}-erro-arquivo` : undefined
              }
              onChange={(evento) => void aoEscolherArquivo(evento)}
            />
            {lendo ? (
              <p className="importar-colaboradores__texto" role="status">
                Conferindo a planilha…
              </p>
            ) : null}
            {erroDoArquivo ? (
              <p
                id={`${prefixo}-erro-arquivo`}
                className="importar-colaboradores__erro"
                role="alert"
              >
                {erroDoArquivo}
              </p>
            ) : null}
          </div>
        </Surface>
      ) : null}

      {passo === "conferencia" ? (
        <Surface as="section" padding="md" aria-labelledby={idTituloDoPasso}>
          <h2
            id={idTituloDoPasso}
            ref={tituloDoPassoRef}
            tabIndex={-1}
            className="importar-colaboradores__titulo-passo"
          >
            Conferência
          </h2>
          {nomeDoArquivo ? (
            <p className="importar-colaboradores__texto">
              Arquivo <strong>{nomeDoArquivo}</strong>.
            </p>
          ) : null}
          <p className="importar-colaboradores__texto">
            {`${plural(conferidas.length, "linha lida", "linhas lidas")}: ${plural(prontas.length, "pronta", "prontas")} para importar, ${quantas(comErro.length, "com erro", "com erro")}.`}
          </p>
          {enviando ? (
            <div className="importar-colaboradores__progresso">
              <progress
                max={progresso.total}
                value={progresso.feitas}
                aria-label="Progresso da importação"
              />
              <p role="status">
                Importando {Math.min(progresso.feitas + 1, progresso.total)} de{" "}
                {progresso.total}…
              </p>
            </div>
          ) : null}
          {novos.length > 0 ? (
            <section
              className="importar-colaboradores__novos"
              aria-labelledby={`${prefixo}-novos`}
            >
              <h3
                id={`${prefixo}-novos`}
                className="importar-colaboradores__subtitulo"
              >
                Departamentos e cargos que ainda não existem
              </h3>
              <p className="importar-colaboradores__texto">
                {`A planilha usa ${resumoDosNovos(novos)} que ainda ${novos.length === 1 ? "não existe" : "não existem"} em ${empresa?.nome ?? "empresa ativa"}. Crie ${novos.length === 1 ? "o item" : "todos"} aqui para conferir a planilha de novo, sem sair da importação.`}
              </p>
              <TabelaDeNovos itens={novos} />
              <div className="importar-colaboradores__acoes">
                <Button
                  variant="primary"
                  onClick={() => {
                    setErroDosNovos(null);
                    setJanelaDosNovos(true);
                  }}
                  disabled={enviando}
                >
                  {`Criar ${resumoDosNovos(novos)}`}
                </Button>
              </div>
            </section>
          ) : null}
          {comErro.length > 0 ? <TabelaDeErros linhas={comErro} /> : null}
          {avisosDoGestor.size > 0 ? (
            <TabelaDeAvisos
              titulo="Avisos do gestor direto"
              avisos={avisosDoGestor}
            />
          ) : null}
          {prontas.length > 0 ? <TabelaDeProntas linhas={prontas} /> : null}
          <div className="importar-colaboradores__acoes">
            <Button variant="secondary" onClick={recomecar} disabled={enviando}>
              Escolher outro arquivo
            </Button>
            {comErro.length > 0 ? (
              <Button
                variant="secondary"
                onClick={baixarRelatorio}
                disabled={enviando}
              >
                Baixar relatório de erros
              </Button>
            ) : null}
            {prontas.length > 0 ? (
              <Button
                variant="primary"
                onClick={() => setConfirmando(true)}
                disabled={enviando}
              >
                {rotuloImportar}
              </Button>
            ) : null}
          </div>
        </Surface>
      ) : null}

      {passo === "resultado" ? (
        <Surface as="section" padding="md" aria-labelledby={idTituloDoPasso}>
          <h2
            id={idTituloDoPasso}
            ref={tituloDoPassoRef}
            tabIndex={-1}
            className="importar-colaboradores__titulo-passo"
          >
            Resultado
          </h2>
          <p className="importar-colaboradores__texto">{resumoDoResultado}</p>
          {interrupcao ? (
            <p className="importar-colaboradores__erro" role="alert">
              {interrupcao}
            </p>
          ) : null}
          {enviando ? (
            <div className="importar-colaboradores__progresso">
              <progress
                max={progresso.total}
                value={progresso.feitas}
                aria-label="Progresso da importação"
              />
              <p role="status">
                Importando {Math.min(progresso.feitas + 1, progresso.total)} de{" "}
                {progresso.total}…
              </p>
            </div>
          ) : null}
          {avisosDoEnvio.size > 0 ? (
            <TabelaDeAvisos
              titulo="Gestor direto a conferir no organograma"
              avisos={avisosDoEnvio}
            />
          ) : null}
          {pendentes.length > 0 ? (
            <div className="importar-colaboradores__tabela-rolagem">
              <table className="importar-colaboradores__tabela">
                <caption>Não entraram</caption>
                <thead>
                  <tr>
                    <th scope="col">Linha</th>
                    <th scope="col">Nome</th>
                    <th scope="col">Situação</th>
                    <th scope="col">Motivo</th>
                  </tr>
                </thead>
                <tbody>
                  {pendentes.map((linha) => {
                    const envio = envios.get(linha.numero);
                    return (
                      <tr key={linha.numero}>
                        <td>{linha.numero}</td>
                        <td>{linha.admissao.nome}</td>
                        <td>{envio ? ROTULO_DO_ESTADO[envio.estado] : "—"}</td>
                        <td>{envio?.motivo ?? "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : null}
          <div className="importar-colaboradores__acoes">
            {pendentes.length > 0 ? (
              <Button
                variant="primary"
                onClick={() => void enviar(pendentes)}
                disabled={enviando}
              >
                Tentar de novo as que não entraram ({pendentes.length})
              </Button>
            ) : null}
            {pendentes.length > 0 || comErro.length > 0 ? (
              <Button
                variant="secondary"
                onClick={baixarRelatorio}
                disabled={enviando}
              >
                Baixar relatório de erros
              </Button>
            ) : null}
            <Button variant="secondary" onClick={recomecar} disabled={enviando}>
              Importar outra planilha
            </Button>
            <Button variant="secondary" onClick={sair} disabled={enviando}>
              Ver colaboradores
            </Button>
          </div>
        </Surface>
      ) : null}

      <Dialog
        aberto={janelaDosNovos}
        titulo={`Criar ${resumoDosNovos(novos)}?`}
        descricao={`Entram ativos em ${empresa?.nome ?? "empresa ativa"}, com o código da planilha. Confira o nome de cada um.`}
        onFechar={() => setJanelaDosNovos(false)}
        bloqueado={criandoNovos}
        rodape={
          <>
            <Button
              variant="secondary"
              onClick={() => setJanelaDosNovos(false)}
              disabled={criandoNovos}
            >
              Cancelar
            </Button>
            <Button
              variant="primary"
              onClick={() => void criarNovosEConferir()}
              disabled={criandoNovos}
            >
              {criandoNovos ? "Criando…" : "Criar e conferir de novo"}
            </Button>
          </>
        }
      >
        <ul className="importar-colaboradores__lista-novos">
          {novos.map((item) => {
            const id = `${prefixo}-novo-${item.chave}`;
            const criado = criadosRef.current.has(item.chave);
            return (
              <li key={item.chave}>
                <label htmlFor={id}>
                  {`Nome do ${item.tipo} ${item.codigo ?? item.nome}`}
                </label>
                <Input
                  id={id}
                  value={nomesDosNovos.get(item.chave) ?? item.nome}
                  maxLength={160}
                  disabled={criandoNovos || criado}
                  onChange={(evento) => {
                    const valor = evento.currentTarget.value;
                    setNomesDosNovos((atual) =>
                      new Map(atual).set(item.chave, valor),
                    );
                  }}
                />
                {criado ? (
                  <span className="importar-colaboradores__texto">Criado</span>
                ) : null}
              </li>
            );
          })}
        </ul>
        {erroDosNovos ? (
          <p className="importar-colaboradores__erro" role="alert">
            {erroDosNovos}
          </p>
        ) : null}
      </Dialog>

      <Dialog
        aberto={confirmando}
        titulo={`${rotuloImportar}?`}
        descricao={`Cada linha pronta vira uma admissão em ${empresa?.nome ?? "empresa ativa"}, como no cadastro individual.`}
        onFechar={() => setConfirmando(false)}
        rodape={
          <>
            <Button variant="secondary" onClick={() => setConfirmando(false)}>
              Voltar
            </Button>
            <Button variant="primary" onClick={() => void enviar(prontas)}>
              Confirmar importação
            </Button>
          </>
        }
      >
        <p className="importar-colaboradores__texto">
          A importação não é desfeita por aqui: correções depois seguem pela
          ficha e pelo Histórico funcional. Linhas com erro não são enviadas.
        </p>
      </Dialog>
    </div>
  );
}

/** T230 — avisos que não impedem a linha de entrar (gestor direto). */
function TabelaDeAvisos({
  titulo,
  avisos,
}: {
  readonly titulo: string;
  readonly avisos: ReadonlyMap<number, string>;
}) {
  return (
    <div className="importar-colaboradores__tabela-rolagem">
      <table className="importar-colaboradores__tabela">
        <caption>{titulo}</caption>
        <thead>
          <tr>
            <th scope="col">Linha</th>
            <th scope="col">Aviso</th>
          </tr>
        </thead>
        <tbody>
          {[...avisos]
            .sort(([a], [b]) => a - b)
            .map(([numero, aviso]) => (
              <tr key={numero}>
                <td>{numero}</td>
                <td>{aviso}</td>
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  );
}

/** T247 (AJ-01) — o que a planilha usa e ainda não existe na empresa. */
function TabelaDeNovos({ itens }: { readonly itens: readonly ItemNovo[] }) {
  return (
    <div className="importar-colaboradores__tabela-rolagem">
      <table className="importar-colaboradores__tabela">
        <thead>
          <tr>
            <th scope="col">Tipo</th>
            <th scope="col">Código</th>
            <th scope="col">Nome</th>
            <th scope="col">Linhas</th>
          </tr>
        </thead>
        <tbody>
          {itens.map((item) => (
            <tr key={item.chave}>
              <td>{item.tipo === "departamento" ? "Departamento" : "Cargo"}</td>
              <td>{item.codigo ?? "Gerado pelo nome"}</td>
              <td>{item.nome}</td>
              <td>{item.linhas.join(", ")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TabelaDeErros({
  linhas,
}: {
  readonly linhas: readonly LinhaConferida[];
}) {
  return (
    <div className="importar-colaboradores__tabela-rolagem">
      <table className="importar-colaboradores__tabela">
        <caption>Linhas com erro</caption>
        <thead>
          <tr>
            <th scope="col">Linha</th>
            <th scope="col">Campo</th>
            <th scope="col">Motivo</th>
          </tr>
        </thead>
        <tbody>
          {linhas.flatMap((linha) =>
            linha.erros.map((erro, i) => (
              <tr key={`${linha.numero}-${i}`}>
                <td>{linha.numero}</td>
                <td>{erro.campo}</td>
                <td>{erro.motivo}</td>
              </tr>
            )),
          )}
        </tbody>
      </table>
    </div>
  );
}

function TabelaDeProntas({
  linhas,
}: {
  readonly linhas: readonly LinhaPronta[];
}) {
  return (
    <div className="importar-colaboradores__tabela-rolagem">
      <table className="importar-colaboradores__tabela">
        <caption>Prontas para importar</caption>
        <thead>
          <tr>
            <th scope="col">Linha</th>
            <th scope="col">Nome</th>
            <th scope="col">Tipo</th>
            <th scope="col">Admissão</th>
          </tr>
        </thead>
        <tbody>
          {linhas.map((linha) => (
            <tr key={linha.numero}>
              <td>{linha.numero}</td>
              <td>{linha.admissao.nome}</td>
              <td>{ROTULO_TIPO_DE_VINCULO[linha.admissao.tipo]}</td>
              <td>{formatarDiaCivil(linha.admissao.dataAdmissao)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

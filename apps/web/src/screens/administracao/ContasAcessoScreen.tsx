/**
 * Administração > Contas de acesso (T121) — interface web funcional sobre o
 * contrato já existente e testado de gestão de contas (T120): `GET
 * /v1/users/me`, `GET /v1/users`, `POST /v1/users`, `PATCH
 * /v1/users/:id/role` e `POST /v1/users/:id/disable`. Nenhum endpoint,
 * schema, migration, dependência ou regra de autorização nova — esta tela
 * só consome o que o backend já concede a cada papel.
 *
 * **O backend continua sendo a autoridade final.** `GET /v1/users/me` é lido
 * apenas para ORIENTAR quais controles esta tela oferece (criar, alterar
 * papel, desativar) — nunca para decidir sozinha se uma ação é permitida.
 * Toda mutação passa de novo pelo `AuthorizationGuard` no servidor,
 * independentemente do que esta tela decidiu mostrar; um 403 do servidor é
 * sempre a decisão que vale.
 *
 * **Diferença de interface por papel** (reflete exatamente `rbac.evaluator.ts`):
 * - `master_tecnico`: lista qualquer empresa (filtro opcional), cria conta,
 *   altera papel e desativa em qualquer empresa.
 * - `rh`: lista, cria, altera papel e desativa — só na própria empresa
 *   (nunca escolhida no navegador: vem sempre de `GET /v1/users/me`).
 * - `dp`: lista e desativa — só na própria empresa. NUNCA vê os controles de
 *   criar conta ou alterar papel (o backend nega isso a `dp` com 403; esta
 *   tela nem oferece o botão).
 * - Qualquer outro papel: a tela mostra "Sem permissão" e não chega a
 *   chamar `GET /v1/users` — `evaluatePermission("other_account","read")`
 *   negaria de qualquer forma, mas não há motivo para tentar.
 *
 * **Nunca oferecidos, por desenho** (não por validação de formulário):
 * - Alterar o próprio papel ou desativar a própria conta — a linha do ator
 *   autenticado não tem menu de ações (o backend também nega, mas esta tela
 *   nem propõe).
 * - Criar ou atribuir um papel privilegiado (`master_tecnico`,
 *   `admin_tecnico`, `dpo`, `auditor`) — as listas de papel só oferecem
 *   `PAPEIS_COMUNS`.
 * - Reativar ou excluir conta — nenhum dos dois endpoints existe no
 *   backend.
 * - Campo de ID digitado à mão — toda ação usa exclusivamente o `id` que já
 *   veio de `GET /v1/users` na própria listagem.
 * - Reset de senha ou sessão administrativa — fora do contrato desta tela. O
 *   MFA está implementado, porém OPCIONAL no lançamento inicial (T131): a
 *   ação "Redefinir MFA" só aparece quando o servidor informa `mfaAvailable`
 *   em `GET /v1/users/me` (nota fixa sob a lista).
 *
 * **Empresa no formulário de criação:** para `rh`, é sempre
 * `ator.companyId` (oculta, nunca um campo escolhido). Para
 * `master_tecnico`, usa `listarEmpresasMulti()` (já existente,
 * `organizacaoClient.ts`) — que o backend já escopa por ator (T037/ADR
 * 0006): um `rh` receberia dali só a própria empresa; só por isso o
 * `master_tecnico` (que recebe todas) precisa de uma lista.
 *
 * **T240 — apresentação nos padrões do sistema** (sem mudar regra nem API):
 * filtros numa barra (pílulas de situação + listas de escolha), tabela no
 * cartão com o menu "⋯" por linha, nova conta em painel lateral (`Sheet`),
 * alterar papel em janela (`Dialog`), desativar e redefinir MFA em
 * confirmação destrutiva, aviso flutuante depois de cada ação e contagem com
 * concordância. Ver `docs/decisions/t240-permissoes-de-acesso.md`.
 */
import { useCallback, useEffect, useId, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import {
  Button,
  DataTable,
  EmptyState,
  FormActions,
  FormField,
  PageHeader,
  StatusBadge,
} from "../../components";
import type { DataTableColumn, StatusVariant } from "../../components";
import {
  ApiError,
  PAPEIS_COMUNS,
  ROTULO_PAPEL,
  ROTULO_STATUS,
  type ListarUsuariosQuery,
  type PapelComum,
  type SafeAccessUserApi,
  type StatusContaApi,
  alterarPapel,
  criarConta,
  desativarConta,
  listarUsuarios,
  obterUsuarioAtual,
  reativarConta,
  reenviarConvite,
  resetarMfa,
} from "../../api/usersClient";
import {
  type EmpresaApi,
  listarEmpresasMulti,
} from "../../api/organizacaoClient";
import { formatarInstante } from "../../format/data";
import {
  AJUDA_DA_SENHA,
  faltasDaSenha,
  mensagemDasFaltas,
} from "../../format/senha";
import { plural } from "../../format/plural";
import {
  Dialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  ListaDeEscolha,
  Sheet,
  usePedirFechamentoJanela,
} from "../../ui";
import { AvisoFlutuante, type ConteudoDoAviso } from "../../ui/AvisoFlutuante";
import {
  IconeCadeado,
  IconeCancelar,
  IconeDesativar,
  IconeEditar,
  IconeEnviar,
  IconeInformacao,
  IconeMais,
  IconeMaisAcoes,
  IconePermissoes,
  IconeTentarDeNovo,
} from "../../ui/icones";
import "./ContasAcessoScreen.css";
import { Esqueleto } from "../../ui/movimento";

export const CONTAS_ACESSO_TITULO_ID = "contas-acesso-titulo";

const LIMITE_PAGINA = 25;

const VARIANTE_STATUS: Record<StatusContaApi, StatusVariant> = {
  active: "success",
  disabled: "neutral",
  locked: "warning",
};

type FiltroSituacao = StatusContaApi | "todos";

/** T240 — as pílulas de situação, na ordem da barra. */
const PILULAS_SITUACAO: readonly {
  readonly valor: FiltroSituacao;
  readonly rotulo: string;
}[] = [
  { valor: "todos", rotulo: "Todas" },
  { valor: "active", rotulo: "Ativas" },
  { valor: "disabled", rotulo: "Desativadas" },
  { valor: "locked", rotulo: "Bloqueadas" },
];

const OPCOES_PAPEL = PAPEIS_COMUNS.map((papel) => ({
  valor: papel,
  rotulo: ROTULO_PAPEL[papel] ?? papel,
}));

/** T244 — D2: o nome como a API grava (espaços simples, sem as pontas). */
function normalizarNome(valor: string): string {
  return valor.normalize("NFC").replace(/\s+/gu, " ").trim();
}

function ehPapelComum(role: string): role is PapelComum {
  return (PAPEIS_COMUNS as readonly string[]).includes(role);
}

function rotuloDoPapel(role: string): string {
  return ROTULO_PAPEL[role] ?? role;
}

interface FormularioErros {
  email?: string;
  nome?: string;
  password?: string;
  role?: string;
  empresaId?: string;
  geral?: string;
}

interface FormularioContaState {
  email: string;
  /** T244 — D2: nome opcional (nome de exibição e saudação das boas-vindas). */
  nome: string;
  /** T226 — D6: convite por e-mail (padrão) ou senha definida agora. */
  forma: "convite" | "senha";
  password: string;
  role: PapelComum | "";
  empresaId: string;
  precisaEscolherEmpresa: boolean;
  carregandoEmpresa: boolean;
  erros: FormularioErros;
  salvando: boolean;
}

interface EdicaoPapelState {
  id: string;
  email: string;
  papelAtual: string;
  novoPapel: PapelComum;
  salvando: boolean;
  erro: string | null;
}

interface ConfirmacaoState {
  id: string;
  email: string;
  enviando: boolean;
  erro: string | null;
  /** T245 (R-04) — desativar a conta pendente é "cancelar o convite". */
  convite?: boolean;
}

/** T242 (R-223) — reativação: convite por e-mail (padrão) ou senha inicial. */
interface ReativacaoState extends ConfirmacaoState {
  forma: "convite" | "senha";
  password: string;
  erroSenha: string | null;
}

/** T242 (R-222) — a recusa do servidor quando a conta é a última de RH ativa. */
const ULTIMO_RH = "conta_ultimo_responsavel";

function ehUltimoRh(err: unknown): boolean {
  return err instanceof ApiError && err.codigo === ULTIMO_RH;
}

/** T242 (R-221) — o DP só desativa contas destes papéis; o RH, qualquer uma. */
const PAPEIS_QUE_O_DP_DESATIVA: readonly string[] = ["colaborador", "gestor"];

/** As duas formas de a pessoa voltar a entrar (criação e reativação). */
const FORMAS_DE_ENTRAR = [
  [
    "convite",
    "Enviar convite por e-mail",
    "A pessoa recebe um link para criar a própria senha. O link vale por 7 dias.",
  ],
  [
    "senha",
    "Definir a senha agora",
    "Você informa a senha inicial e a passa para a pessoa.",
  ],
] as const;

export interface ContasAcessoScreenProps {
  /** Chamado quando qualquer chamada desta tela descobre (via 401) que a
   * sessão não é mais válida. A tela limpa só o próprio estado em memória —
   * quem decide voltar ao login é o `AutenticacaoApp`, pelo mesmo caminho já
   * usado por `SessoesAtivasPanel` (T117). */
  onSessaoAtualEncerrada?: () => void;
  /**
   * T215 — dentro do módulo Segurança, o `h1` é o do módulo: a tela vira o
   * painel "Permissões de acesso", com `h2`. Sem estas props, a tela segue
   * como sempre (`h1` "Contas de acesso").
   */
  nivelDoTitulo?: 1 | 2;
  titulo?: string;
}

/**
 * T240 — "Cancelar" de dentro da janela: pede o fechamento pelo mesmo
 * caminho do "Fechar" (respeita envio em andamento e alterações não salvas).
 */
function CancelarDaJanela({ disabled }: { readonly disabled?: boolean }) {
  const pedirFechamento = usePedirFechamentoJanela();
  return (
    <Button
      type="button"
      variant="secondary"
      data-acao-segura
      onClick={pedirFechamento}
      disabled={disabled}
    >
      Cancelar
    </Button>
  );
}

/** T240 — campo de lista de escolha com rótulo, erro e ajuda, como o FormField. */
function CampoDeEscolha({
  id,
  rotulo,
  obrigatorio = false,
  erro,
  children,
}: {
  readonly id: string;
  readonly rotulo: string;
  readonly obrigatorio?: boolean;
  readonly erro?: string | undefined;
  readonly children: (controle: {
    readonly "aria-labelledby": string;
    readonly "aria-invalid"?: true;
    readonly "aria-describedby"?: string;
  }) => ReactNode;
}) {
  const rotuloId = `${id}-rotulo`;
  const erroId = `${id}-erro`;
  return (
    <div className="evolli-field contas-acesso-screen__campo">
      <span id={rotuloId} className="evolli-field__label">
        {rotulo}
        {obrigatorio ? (
          <>
            <span className="evolli-field__required" aria-hidden="true">
              {" "}
              *
            </span>
            <span className="evolli-field__sr"> (obrigatório)</span>
          </>
        ) : null}
      </span>
      {children({
        "aria-labelledby": rotuloId,
        ...(erro ? { "aria-invalid": true, "aria-describedby": erroId } : {}),
      })}
      {erro ? (
        <p id={erroId} className="evolli-field__error" role="alert">
          <span className="evolli-field__error-icon" aria-hidden="true">
            !
          </span>
          <span>{erro}</span>
        </p>
      ) : null}
    </div>
  );
}

export function ContasAcessoScreen({
  onSessaoAtualEncerrada,
  nivelDoTitulo = 1,
  titulo = "Contas de acesso",
}: ContasAcessoScreenProps = {}) {
  const [statusAtor, setStatusAtor] = useState<
    "carregando" | "erro" | "pronto"
  >("carregando");
  const [ator, setAtor] = useState<SafeAccessUserApi | null>(null);

  const [empresasMaster, setEmpresasMaster] = useState<EmpresaApi[]>([]);

  const [filtroStatus, setFiltroStatus] = useState<FiltroSituacao>("todos");
  const [filtroRole, setFiltroRole] = useState<PapelComum | "todos">("todos");
  const [filtroEmpresaId, setFiltroEmpresaId] = useState("");

  const [statusLista, setStatusLista] = useState<
    "carregando" | "erro" | "dados"
  >("carregando");
  const [itens, setItens] = useState<SafeAccessUserApi[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [cursorAtual, setCursorAtual] = useState<string | null>(null);
  const [pilhaCursors, setPilhaCursors] = useState<(string | null)[]>([]);

  const [formulario, setFormulario] = useState<FormularioContaState | null>(
    null,
  );
  const [edicaoPapel, setEdicaoPapel] = useState<EdicaoPapelState | null>(null);
  const [confirmacaoDesativacao, setConfirmacaoDesativacao] =
    useState<ConfirmacaoState | null>(null);
  const [confirmacaoResetMfa, setConfirmacaoResetMfa] =
    useState<ConfirmacaoState | null>(null);
  const [reativacao, setReativacao] = useState<ReativacaoState | null>(null);
  // T245 (R-03) — reenvio do convite de uma conta pendente.
  const [reenvio, setReenvio] = useState<ConfirmacaoState | null>(null);
  // T240 — R-206: o resultado de cada ação concluída, no aviso flutuante.
  const [aviso, setAviso] = useState<ConteudoDoAviso | null>(null);

  const formId = useId();
  const idBase = useId();

  const podeVerTela =
    ator !== null &&
    (ator.role === "master_tecnico" ||
      ator.role === "rh" ||
      ator.role === "dp");
  const podeCriarOuAlterarPapel =
    ator !== null && (ator.role === "master_tecnico" || ator.role === "rh");
  const podeDesativar = podeVerTela;
  // T242 (R-223) — reativa quem pode criar a conta (RH e master técnico).
  const podeReativar = podeCriarOuAlterarPapel;
  // Redefinição administrativa de MFA: só master_tecnico e RH (contrato T125);
  // DP NÃO. Além disso (T131), só quando o SERVIDOR informa que o MFA está
  // disponível (`mfaAvailable`) — com o MFA desativado no lançamento inicial, a
  // ação some. O backend é a autoridade final: com MFA desativado a rota
  // responde 404, e se negar por papel/escopo, mostramos erro genérico.
  const podeResetarMfa = podeCriarOuAlterarPapel && ator?.mfaAvailable === true;

  function avisar(tituloDoAviso: string, texto?: string) {
    setAviso({
      id: Date.now(),
      titulo: tituloDoAviso,
      ...(texto ? { texto } : {}),
    });
  }

  const tratarErroSessao = useCallback(
    (err: unknown): boolean => {
      if (err instanceof ApiError && err.status === 401) {
        onSessaoAtualEncerrada?.();
        return true;
      }
      return false;
    },
    [onSessaoAtualEncerrada],
  );

  const carregarAtor = useCallback(async () => {
    setStatusAtor("carregando");
    try {
      const usuario = await obterUsuarioAtual();
      setAtor(usuario);
      setStatusAtor("pronto");
    } catch (err) {
      if (tratarErroSessao(err)) return;
      setStatusAtor("erro");
    }
  }, [tratarErroSessao]);

  useEffect(() => {
    void carregarAtor();
  }, [carregarAtor]);

  // Só o master_tecnico precisa de uma lista de empresas (filtro da
  // listagem + lista do formulário de criação): `GET /v1/empresas` já vem
  // escopado pelo backend (rh/dp recebem só a própria empresa) — por isso
  // não há necessidade de chamá-lo para eles.
  useEffect(() => {
    if (ator?.role !== "master_tecnico") return;
    let cancelado = false;
    (async () => {
      try {
        const resp = await listarEmpresasMulti();
        if (!cancelado) setEmpresasMaster(resp.itens);
      } catch {
        // Falha ao carregar empresas não impede a listagem de contas — só
        // o filtro e o formulário de criação ficam sem a lista amigável.
      }
    })();
    return () => {
      cancelado = true;
    };
  }, [ator]);

  const carregarLista = useCallback(
    async (cursor: string | null) => {
      if (ator === null || !podeVerTela) return;
      setStatusLista("carregando");
      try {
        const query: ListarUsuariosQuery = { limit: LIMITE_PAGINA };
        if (filtroStatus !== "todos") query.status = filtroStatus;
        if (filtroRole !== "todos") query.role = filtroRole;
        if (ator.role === "master_tecnico" && filtroEmpresaId !== "") {
          query.companyId = filtroEmpresaId;
        }
        if (cursor !== null) query.cursor = cursor;
        const resultado = await listarUsuarios(query);
        setItens(resultado.items);
        setNextCursor(resultado.nextCursor);
        setStatusLista("dados");
      } catch (err) {
        if (tratarErroSessao(err)) return;
        setStatusLista("erro");
      }
    },
    [
      ator,
      podeVerTela,
      filtroStatus,
      filtroRole,
      filtroEmpresaId,
      tratarErroSessao,
    ],
  );

  // Qualquer mudança de filtro reinicia a paginação (primeira página).
  useEffect(() => {
    if (ator === null || !podeVerTela) return;
    setCursorAtual(null);
    setPilhaCursors([]);
    void carregarLista(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ator, podeVerTela, filtroStatus, filtroRole, filtroEmpresaId]);

  function irParaProximaPagina() {
    if (nextCursor === null) return;
    setPilhaCursors((pilha) => [...pilha, cursorAtual]);
    setCursorAtual(nextCursor);
    void carregarLista(nextCursor);
  }

  function irParaPaginaAnterior() {
    setPilhaCursors((pilha) => {
      if (pilha.length === 0) return pilha;
      const anterior = pilha[pilha.length - 1] ?? null;
      setCursorAtual(anterior);
      void carregarLista(anterior);
      return pilha.slice(0, -1);
    });
  }

  async function abrirFormularioCriacao() {
    if (ator === null) return;
    setEdicaoPapel(null);
    setConfirmacaoDesativacao(null);
    setConfirmacaoResetMfa(null);

    if (ator.role === "master_tecnico") {
      setFormulario({
        email: "",
        nome: "",
        forma: "convite",
        password: "",
        role: "",
        empresaId: "",
        precisaEscolherEmpresa: true,
        carregandoEmpresa: empresasMaster.length === 0,
        erros: {},
        salvando: false,
      });
      if (empresasMaster.length > 0) return;
      try {
        const resp = await listarEmpresasMulti();
        setEmpresasMaster(resp.itens);
        setFormulario((prev) =>
          prev
            ? {
                ...prev,
                empresaId:
                  resp.itens.length === 1 ? (resp.itens[0]?.id ?? "") : "",
                carregandoEmpresa: false,
              }
            : prev,
        );
      } catch {
        setFormulario((prev) =>
          prev
            ? {
                ...prev,
                carregandoEmpresa: false,
                erros: {
                  geral:
                    "Não foi possível carregar as empresas. Feche e tente novamente.",
                },
              }
            : prev,
        );
      }
      return;
    }

    // rh: a empresa é sempre a própria — derivada de GET /v1/users/me,
    // nunca escolhida no navegador.
    setFormulario({
      email: "",
      nome: "",
      forma: "convite",
      password: "",
      role: "",
      empresaId: ator.companyId ?? "",
      precisaEscolherEmpresa: false,
      carregandoEmpresa: false,
      erros: {},
      salvando: false,
    });
  }

  function validarFormulario(f: FormularioContaState): FormularioErros {
    const erros: FormularioErros = {};
    if (!f.email.trim()) erros.email = "Informe o e-mail.";
    const nome = normalizarNome(f.nome);
    if (nome !== "" && (Array.from(nome).length < 2 || !/\p{L}/u.test(nome))) {
      erros.nome = "Informe um nome com pelo menos 2 caracteres e uma letra.";
    }
    // T243 — a regra única; o campo diz o que faltou.
    const faltas = f.forma === "senha" ? faltasDaSenha(f.password) : [];
    if (faltas.length > 0) erros.password = mensagemDasFaltas(faltas);
    if (f.role === "") erros.role = "Selecione um papel.";
    if (!f.empresaId) erros.empresaId = "Selecione a empresa.";
    return erros;
  }

  function mensagemErroCriacao(err: unknown): string {
    if (err instanceof ApiError) {
      if (err.status === 422) return mensagemDasFaltas(err.faltas);
      if (err.status === 403) {
        return "Você não tem permissão para criar esta conta.";
      }
      return "Não foi possível criar a conta. Tente novamente em instantes.";
    }
    return "Não foi possível criar a conta. Verifique sua conexão e tente novamente.";
  }

  async function handleSubmitCriacao(evento: FormEvent) {
    evento.preventDefault();
    if (formulario === null || formulario.salvando) return;

    const erros = validarFormulario(formulario);
    if (Object.keys(erros).length > 0) {
      setFormulario((prev) => (prev ? { ...prev, erros } : prev));
      return;
    }

    setFormulario((prev) =>
      prev ? { ...prev, salvando: true, erros: {} } : prev,
    );
    try {
      const email = formulario.email.trim();
      const convite = formulario.forma === "convite";
      const nome = normalizarNome(formulario.nome);
      await criarConta({
        email,
        ...(nome ? { nome } : {}),
        ...(convite ? {} : { password: formulario.password }),
        role: formulario.role as PapelComum,
        companyId: formulario.empresaId,
      });
      setFormulario(null);
      if (convite) {
        avisar(
          "Convite enviado",
          `A conta foi criada e o convite para criar a senha foi enviado para ${email}.`,
        );
      } else {
        avisar(
          "Conta criada",
          "A pessoa já pode entrar com a senha que você definiu.",
        );
      }
      setCursorAtual(null);
      setPilhaCursors([]);
      await carregarLista(null);
    } catch (err) {
      if (tratarErroSessao(err)) return;
      setFormulario((prev) =>
        prev
          ? {
              ...prev,
              salvando: false,
              erros: { geral: mensagemErroCriacao(err) },
            }
          : prev,
      );
    }
  }

  function abrirEdicaoPapel(usuario: SafeAccessUserApi) {
    setFormulario(null);
    setConfirmacaoDesativacao(null);
    setConfirmacaoResetMfa(null);
    setEdicaoPapel({
      id: usuario.id,
      email: usuario.email,
      papelAtual: usuario.role,
      novoPapel: ehPapelComum(usuario.role) ? usuario.role : "colaborador",
      salvando: false,
      erro: null,
    });
  }

  function mensagemErroPapel(err: unknown): string {
    if (ehUltimoRh(err)) {
      return "Esta é a única conta de RH ativa da empresa. Antes de mudar o papel dela, dê o papel de RH a outra conta.";
    }
    if (err instanceof ApiError) {
      if (err.status === 403) {
        return "Você não tem permissão para alterar o papel desta conta.";
      }
      if (err.status === 404) {
        return "Esta conta não foi encontrada. Atualize a lista e tente novamente.";
      }
      return "Não foi possível alterar o papel. Tente novamente em instantes.";
    }
    return "Não foi possível alterar o papel. Verifique sua conexão e tente novamente.";
  }

  async function handleSalvarPapel() {
    if (edicaoPapel === null || edicaoPapel.salvando) return;
    setEdicaoPapel((prev) =>
      prev ? { ...prev, salvando: true, erro: null } : prev,
    );
    try {
      await alterarPapel(edicaoPapel.id, edicaoPapel.novoPapel);
      setEdicaoPapel(null);
      avisar(
        "Papel alterado",
        `${edicaoPapel.email} agora é ${rotuloDoPapel(edicaoPapel.novoPapel)}.`,
      );
      await carregarLista(cursorAtual);
    } catch (err) {
      if (tratarErroSessao(err)) return;
      setEdicaoPapel((prev) =>
        prev
          ? { ...prev, salvando: false, erro: mensagemErroPapel(err) }
          : prev,
      );
    }
  }

  function abrirConfirmacaoDesativacao(
    usuario: SafeAccessUserApi,
    convite = false,
  ) {
    setFormulario(null);
    setEdicaoPapel(null);
    setConfirmacaoResetMfa(null);
    setReenvio(null);
    setConfirmacaoDesativacao({
      id: usuario.id,
      email: usuario.email,
      enviando: false,
      erro: null,
      convite,
    });
  }

  async function handleConfirmarDesativacao() {
    if (confirmacaoDesativacao === null || confirmacaoDesativacao.enviando) {
      return;
    }
    setConfirmacaoDesativacao((prev) =>
      prev ? { ...prev, enviando: true, erro: null } : prev,
    );
    try {
      await desativarConta(confirmacaoDesativacao.id);
      setConfirmacaoDesativacao(null);
      if (confirmacaoDesativacao.convite) {
        avisar(
          "Convite cancelado",
          `O convite de ${confirmacaoDesativacao.email} foi cancelado.`,
        );
      } else {
        avisar(
          "Conta desativada",
          `${confirmacaoDesativacao.email} não entra mais no Evolli.`,
        );
      }
      await carregarLista(cursorAtual);
    } catch (err) {
      if (tratarErroSessao(err)) return;
      setConfirmacaoDesativacao((prev) =>
        prev
          ? {
              ...prev,
              enviando: false,
              erro: ehUltimoRh(err)
                ? "Esta é a única conta de RH ativa da empresa. Antes de desativá-la, dê o papel de RH a outra conta."
                : prev.convite
                  ? "Não foi possível cancelar o convite. Tente novamente."
                  : "Não foi possível desativar a conta. Tente novamente.",
            }
          : prev,
      );
    }
  }

  function abrirReativacao(usuario: SafeAccessUserApi) {
    setFormulario(null);
    setEdicaoPapel(null);
    setConfirmacaoDesativacao(null);
    setConfirmacaoResetMfa(null);
    setReativacao({
      id: usuario.id,
      email: usuario.email,
      forma: "convite",
      password: "",
      erroSenha: null,
      enviando: false,
      erro: null,
    });
  }

  function mensagemErroReativacao(err: unknown): string {
    if (err instanceof ApiError) {
      if (err.codigo === "conta_nao_esta_desativada") {
        return "Esta conta já está ativa. Atualize a lista.";
      }
      if (err.codigo === "senha_fraca") return mensagemDasFaltas(err.faltas);
      if (err.status === 403) {
        return "Você não tem permissão para reativar esta conta.";
      }
      if (err.status === 404) {
        return "Esta conta não foi encontrada. Atualize a lista e tente novamente.";
      }
      return "Não foi possível reativar a conta. Tente novamente em instantes.";
    }
    return "Não foi possível reativar a conta. Verifique sua conexão e tente novamente.";
  }

  async function handleConfirmarReativacao() {
    if (reativacao === null || reativacao.enviando) return;
    const comSenha = reativacao.forma === "senha";
    const faltas = comSenha ? faltasDaSenha(reativacao.password) : [];
    if (faltas.length > 0) {
      setReativacao((prev) =>
        prev ? { ...prev, erroSenha: mensagemDasFaltas(faltas) } : prev,
      );
      return;
    }
    setReativacao((prev) =>
      prev ? { ...prev, enviando: true, erro: null, erroSenha: null } : prev,
    );
    try {
      await reativarConta(
        reativacao.id,
        comSenha ? { password: reativacao.password } : {},
      );
      setReativacao(null);
      avisar(
        "Conta reativada",
        comSenha
          ? "A pessoa já pode entrar com a senha que você definiu."
          : `O convite para criar a senha foi enviado para ${reativacao.email}.`,
      );
      await carregarLista(cursorAtual);
    } catch (err) {
      if (tratarErroSessao(err)) return;
      setReativacao((prev) =>
        prev
          ? { ...prev, enviando: false, erro: mensagemErroReativacao(err) }
          : prev,
      );
    }
  }

  function abrirReenvio(usuario: SafeAccessUserApi) {
    setFormulario(null);
    setEdicaoPapel(null);
    setConfirmacaoDesativacao(null);
    setConfirmacaoResetMfa(null);
    setReativacao(null);
    setReenvio({
      id: usuario.id,
      email: usuario.email,
      enviando: false,
      erro: null,
    });
  }

  function mensagemErroReenvio(err: unknown): string {
    if (err instanceof ApiError) {
      if (err.codigo === "conta_ja_acessou") {
        return "Esta pessoa já entrou no sistema. Atualize a lista.";
      }
      if (err.codigo === "conta_nao_esta_ativa") {
        return 'Esta conta está desativada. Use "Reativar conta".';
      }
      if (err.status === 403) {
        return "Você não tem permissão para reenviar este convite.";
      }
      if (err.status === 404) {
        return "Esta conta não foi encontrada. Atualize a lista e tente novamente.";
      }
      return "Não foi possível reenviar o convite. Tente novamente em instantes.";
    }
    return "Não foi possível reenviar o convite. Verifique sua conexão e tente novamente.";
  }

  async function handleConfirmarReenvio() {
    if (reenvio === null || reenvio.enviando) return;
    setReenvio((prev) =>
      prev ? { ...prev, enviando: true, erro: null } : prev,
    );
    try {
      await reenviarConvite(reenvio.id);
      setReenvio(null);
      avisar(
        "Convite reenviado",
        `Um novo convite para criar a senha foi enviado para ${reenvio.email}.`,
      );
      await carregarLista(cursorAtual);
    } catch (err) {
      if (tratarErroSessao(err)) return;
      setReenvio((prev) =>
        prev
          ? { ...prev, enviando: false, erro: mensagemErroReenvio(err) }
          : prev,
      );
    }
  }

  function abrirConfirmacaoResetMfa(usuario: SafeAccessUserApi) {
    setFormulario(null);
    setEdicaoPapel(null);
    setConfirmacaoDesativacao(null);
    setConfirmacaoResetMfa({
      id: usuario.id,
      email: usuario.email,
      enviando: false,
      erro: null,
    });
  }

  function mensagemErroResetMfa(err: unknown): string {
    if (err instanceof ApiError) {
      if (err.status === 403) {
        return "Você não tem permissão para redefinir o MFA desta conta.";
      }
      if (err.status === 404) {
        return "Esta conta não foi encontrada. Atualize a lista e tente novamente.";
      }
      return "Não foi possível redefinir o MFA. Tente novamente em instantes.";
    }
    return "Não foi possível redefinir o MFA. Verifique sua conexão e tente novamente.";
  }

  async function handleConfirmarResetMfa() {
    if (confirmacaoResetMfa === null || confirmacaoResetMfa.enviando) return;
    setConfirmacaoResetMfa((prev) =>
      prev ? { ...prev, enviando: true, erro: null } : prev,
    );
    try {
      await resetarMfa(confirmacaoResetMfa.id);
      setConfirmacaoResetMfa(null);
      avisar(
        "MFA redefinido",
        `${confirmacaoResetMfa.email} vai configurar o MFA de novo no próximo acesso.`,
      );
      await carregarLista(cursorAtual);
    } catch (err) {
      if (tratarErroSessao(err)) return;
      setConfirmacaoResetMfa((prev) =>
        prev
          ? { ...prev, enviando: false, erro: mensagemErroResetMfa(err) }
          : prev,
      );
    }
  }

  const nomeEmpresaPorId = new Map(
    empresasMaster.map((empresa) => [empresa.id, empresa.nome]),
  );

  const mostrarColunaEmpresa = ator?.role === "master_tecnico";
  const mostrarFiltroEmpresa =
    ator?.role === "master_tecnico" && empresasMaster.length > 1;
  const comFiltro =
    filtroStatus !== "todos" ||
    filtroRole !== "todos" ||
    filtroEmpresaId !== "";
  const haOutraPagina = pilhaCursors.length > 0 || nextCursor !== null;

  /** As ações que o papel do ator permite nesta linha (nunca a própria). */
  function acoesDaLinha(u: SafeAccessUserApi) {
    const acoes: {
      readonly id: string;
      readonly rotulo: string;
      readonly icone: ReactNode;
      readonly aoEscolher: () => void;
    }[] = [];
    if (podeCriarOuAlterarPapel) {
      acoes.push({
        id: "papel",
        rotulo: "Alterar papel",
        icone: <IconeEditar tamanho={18} />,
        aoEscolher: () => abrirEdicaoPapel(u),
      });
    }
    if (podeResetarMfa) {
      acoes.push({
        id: "mfa",
        rotulo: "Redefinir MFA",
        icone: <IconeCadeado tamanho={18} />,
        aoEscolher: () => abrirConfirmacaoResetMfa(u),
      });
    }
    const pendente = u.status === "active" && u.convitePendente === true;
    // T245 (R-03) — reenvia quem pode criar a conta (RH e master técnico).
    if (podeReativar && pendente) {
      acoes.push({
        id: "reenviar",
        rotulo: "Reenviar convite",
        icone: <IconeEnviar tamanho={18} />,
        aoEscolher: () => abrirReenvio(u),
      });
    }
    if (
      podeDesativar &&
      u.status === "active" &&
      (ator?.role !== "dp" || PAPEIS_QUE_O_DP_DESATIVA.includes(u.role))
    ) {
      // T245 (R-04) — na conta pendente, desativar é "cancelar o convite".
      acoes.push(
        pendente
          ? {
              id: "cancelar-convite",
              rotulo: "Cancelar convite",
              icone: <IconeCancelar tamanho={18} />,
              aoEscolher: () => abrirConfirmacaoDesativacao(u, true),
            }
          : {
              id: "desativar",
              rotulo: "Desativar conta",
              icone: <IconeDesativar tamanho={18} />,
              aoEscolher: () => abrirConfirmacaoDesativacao(u),
            },
      );
    }
    if (podeReativar && u.status === "disabled") {
      acoes.push({
        id: "reativar",
        rotulo: "Reativar conta",
        icone: <IconeTentarDeNovo tamanho={18} />,
        aoEscolher: () => abrirReativacao(u),
      });
    }
    return acoes;
  }

  const colunas: DataTableColumn<SafeAccessUserApi>[] = [
    {
      key: "conta",
      header: "Conta",
      cell: (u) => (
        <span className="contas-acesso-screen__conta">
          <span className="contas-acesso-screen__email">{u.email}</span>
          {ator !== null && u.id === ator.id ? (
            <StatusBadge variant="info">Sua conta</StatusBadge>
          ) : null}
        </span>
      ),
    },
    {
      key: "papel",
      header: "Papel",
      cell: (u) => rotuloDoPapel(u.role),
    },
    ...(mostrarColunaEmpresa
      ? [
          {
            key: "empresa",
            header: "Empresa",
            cell: (u: SafeAccessUserApi) =>
              u.companyId
                ? (nomeEmpresaPorId.get(u.companyId) ?? u.companyId)
                : "—",
          },
        ]
      : []),
    {
      key: "situacao",
      header: "Situação",
      cell: (u) =>
        // T245 (R-01) — conta ativa que nunca entrou.
        u.status === "active" && u.convitePendente === true ? (
          <StatusBadge variant="warning">Convite pendente</StatusBadge>
        ) : (
          <StatusBadge
            variant={VARIANTE_STATUS[u.status as StatusContaApi] ?? "neutral"}
          >
            {ROTULO_STATUS[u.status as StatusContaApi] ?? u.status}
          </StatusBadge>
        ),
    },
    {
      // T245 (R-02) — instante da sessão mais recente, em São Paulo.
      key: "ultimo-acesso",
      header: "Último acesso",
      cell: (u) =>
        u.ultimoAcessoEm === undefined
          ? "—"
          : u.ultimoAcessoEm === null
            ? "Nunca acessou"
            : formatarInstante(u.ultimoAcessoEm),
    },
    {
      // `AccessUser.createdAt` é INSTANTE (`DateTime` sem `@db.Date`), então
      // vai pelo `formatarInstante`, que converte para `America/Sao_Paulo`.
      key: "criada",
      header: "Criada em",
      cell: (u) => formatarInstante(u.createdAt),
    },
    {
      key: "acoes",
      header: <span className="contas-acesso-screen__oculto">Ações</span>,
      align: "end",
      cell: (u) => {
        // Nunca oferece alterar o próprio papel nem desativar a própria
        // conta — a linha do ator não tem menu nenhum.
        if (ator !== null && u.id === ator.id) return null;
        const acoes = acoesDaLinha(u);
        if (acoes.length === 0) return null;
        return (
          <DropdownMenu>
            <DropdownMenuTrigger
              className="contas-acesso-screen__botao-acoes"
              aria-label={`Ações: ${u.email}`}
            >
              <IconeMaisAcoes tamanho={18} />
            </DropdownMenuTrigger>
            <DropdownMenuContent aria-label={`Ações: ${u.email}`}>
              {acoes.map((a) => (
                <DropdownMenuItem key={a.id} onSelect={a.aoEscolher}>
                  {a.icone}
                  {a.rotulo}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        );
      },
    },
  ];

  function corpoDaLista() {
    if (statusLista === "erro") {
      return (
        <div className="contas-acesso-screen__falha" role="alert">
          <p>Não foi possível carregar as contas de acesso.</p>
          <Button
            variant="secondary"
            onClick={() => void carregarLista(cursorAtual)}
          >
            Tentar novamente
          </Button>
        </div>
      );
    }
    if (statusLista === "carregando" && itens.length === 0) {
      return <Esqueleto rotulo="Carregando contas…" linhas={3} compacto />;
    }
    if (statusLista === "dados" && itens.length === 0) {
      return (
        <EmptyState
          headingLevel={nivelDoTitulo === 1 ? 2 : 3}
          icon={<IconePermissoes tamanho={28} />}
          title="Nenhuma conta encontrada"
          description={
            comFiltro
              ? "Mude os filtros para ver outras contas."
              : "As contas criadas aparecem aqui, com o papel e a situação de cada uma."
          }
        />
      );
    }
    return (
      <div
        className="contas-acesso-screen__lista"
        aria-busy={statusLista === "carregando"}
      >
        <DataTable
          caption="Contas de acesso"
          captionVisible={false}
          columns={colunas}
          rows={itens}
          rowKey={(u) => u.id}
        />
        <div className="contas-acesso-screen__rodape-lista">
          <span className="contas-acesso-screen__contagem">
            {plural(itens.length, "conta", "contas")}
            {haOutraPagina ? " nesta página" : ""}
          </span>
          {haOutraPagina ? (
            <div className="contas-acesso-screen__paginacao">
              <Button
                variant="secondary"
                onClick={irParaPaginaAnterior}
                disabled={
                  pilhaCursors.length === 0 || statusLista === "carregando"
                }
              >
                Página anterior
              </Button>
              <Button
                variant="secondary"
                onClick={irParaProximaPagina}
                disabled={nextCursor === null || statusLista === "carregando"}
              >
                Próxima página
              </Button>
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  const formularioAlterado =
    formulario !== null &&
    (formulario.email.trim() !== "" ||
      formulario.nome.trim() !== "" ||
      formulario.password !== "" ||
      formulario.role !== "");

  return (
    <div className="contas-acesso-screen">
      <PageHeader
        headingLevel={nivelDoTitulo}
        titleId={CONTAS_ACESSO_TITULO_ID}
        title={titulo}
        description="Quem entra no Evolli e com qual papel. Convide pessoas, troque o papel ou desative contas."
        actions={
          podeCriarOuAlterarPapel ? (
            <Button onClick={() => void abrirFormularioCriacao()}>
              <IconeMais tamanho={16} />
              Nova conta
            </Button>
          ) : undefined
        }
      />

      {statusAtor === "carregando" ? (
        <Esqueleto rotulo="Carregando…" linhas={3} compacto />
      ) : statusAtor === "erro" ? (
        <div className="contas-acesso-screen__falha" role="alert">
          <p className="contas-acesso-screen__falha-titulo">
            Não foi possível identificar sua conta
          </p>
          <p>Verifique sua conexão e tente novamente.</p>
          <Button variant="secondary" onClick={() => void carregarAtor()}>
            Tentar novamente
          </Button>
        </div>
      ) : !podeVerTela ? (
        <EmptyState
          headingLevel={nivelDoTitulo === 1 ? 2 : 3}
          icon={<IconeCadeado tamanho={28} />}
          title="Sem permissão"
          description="Sua conta não tem permissão para gerenciar contas de acesso."
        />
      ) : (
        <>
          <div className="contas-acesso-screen__barra">
            <div
              className="contas-acesso-screen__pilulas"
              role="group"
              aria-label="Situação das contas"
            >
              {PILULAS_SITUACAO.map((p) => (
                <button
                  key={p.valor}
                  type="button"
                  className="contas-acesso-screen__pilula"
                  aria-pressed={filtroStatus === p.valor}
                  onClick={() => setFiltroStatus(p.valor)}
                >
                  {p.rotulo}
                </button>
              ))}
            </div>
            <div className="contas-acesso-screen__filtros">
              <ListaDeEscolha
                aria-label="Papel"
                className="contas-acesso-screen__filtro"
                direcao="abaixo"
                opcoes={[
                  { valor: "todos", rotulo: "Todos os papéis" },
                  ...OPCOES_PAPEL,
                ]}
                valor={filtroRole}
                onMudar={(v) => setFiltroRole(v as PapelComum | "todos")}
              />
              {mostrarFiltroEmpresa ? (
                <ListaDeEscolha
                  aria-label="Empresa"
                  className="contas-acesso-screen__filtro"
                  direcao="abaixo"
                  opcoes={[
                    { valor: "", rotulo: "Todas as empresas" },
                    ...empresasMaster.map((e) => ({
                      valor: e.id,
                      rotulo: e.nome,
                    })),
                  ]}
                  valor={filtroEmpresaId}
                  onMudar={setFiltroEmpresaId}
                />
              ) : null}
            </div>
          </div>

          {corpoDaLista()}

          <p className="contas-acesso-screen__nota">
            <IconeInformacao tamanho={16} />
            <span>
              A verificação em duas etapas (MFA) é opcional por enquanto. Quando
              ela estiver ligada, a opção “Redefinir MFA” aparece no menu de
              cada conta.
            </span>
          </p>
        </>
      )}

      <Sheet
        aberto={formulario !== null}
        titulo="Nova conta de acesso"
        descricao="A pessoa entra no Evolli com o papel que você escolher."
        onFechar={() => setFormulario(null)}
        bloqueado={formulario?.salvando === true}
        alterado={formularioAlterado}
        rodape={
          <FormActions>
            <CancelarDaJanela disabled={formulario?.salvando === true} />
            <Button
              type="submit"
              form={formId}
              disabled={
                formulario?.salvando === true ||
                formulario?.carregandoEmpresa === true
              }
              aria-busy={formulario?.salvando === true}
            >
              {formulario?.salvando ? "Criando…" : "Criar conta"}
            </Button>
          </FormActions>
        }
      >
        {formulario ? (
          <form
            id={formId}
            className="contas-acesso-screen__form"
            aria-label="Formulário de nova conta de acesso"
            noValidate
            onSubmit={(e) => void handleSubmitCriacao(e)}
          >
            <FormField
              id={`${idBase}-email`}
              label="E-mail"
              required
              {...(formulario.erros.email
                ? { error: formulario.erros.email }
                : {})}
            >
              {(control) => (
                <input
                  type="email"
                  autoComplete="off"
                  value={formulario.email}
                  onChange={(e) =>
                    setFormulario((prev) =>
                      prev
                        ? { ...prev, email: e.target.value, erros: {} }
                        : prev,
                    )
                  }
                  {...control}
                />
              )}
            </FormField>

            <FormField
              id={`${idBase}-nome`}
              label="Nome"
              help="Opcional. É usado na saudação do e-mail de boas-vindas e como nome de exibição da conta."
              {...(formulario.erros.nome
                ? { error: formulario.erros.nome }
                : {})}
            >
              {(control) => (
                <input
                  type="text"
                  autoComplete="off"
                  maxLength={80}
                  value={formulario.nome}
                  onChange={(e) =>
                    setFormulario((prev) =>
                      prev
                        ? { ...prev, nome: e.target.value, erros: {} }
                        : prev,
                    )
                  }
                  {...control}
                />
              )}
            </FormField>

            <fieldset className="contas-acesso-screen__forma">
              <legend className="evolli-field__label">
                Como a pessoa vai entrar
              </legend>
              {FORMAS_DE_ENTRAR.map(([valor, rotulo, ajuda]) => (
                <label
                  key={valor}
                  className="contas-acesso-screen__forma-opcao"
                >
                  <input
                    type="radio"
                    name={`${idBase}-forma`}
                    value={valor}
                    checked={formulario.forma === valor}
                    onChange={() =>
                      setFormulario((prev) =>
                        prev ? { ...prev, forma: valor, erros: {} } : prev,
                      )
                    }
                  />
                  <span>
                    <span className="contas-acesso-screen__forma-rotulo">
                      {rotulo}
                    </span>
                    <span className="contas-acesso-screen__forma-ajuda">
                      {ajuda}
                    </span>
                  </span>
                </label>
              ))}
            </fieldset>

            {formulario.forma === "senha" ? (
              <FormField
                id={`${idBase}-senha`}
                label="Senha inicial"
                required
                help={AJUDA_DA_SENHA}
                {...(formulario.erros.password
                  ? { error: formulario.erros.password }
                  : {})}
              >
                {(control) => (
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={formulario.password}
                    onChange={(e) =>
                      setFormulario((prev) =>
                        prev
                          ? { ...prev, password: e.target.value, erros: {} }
                          : prev,
                      )
                    }
                    {...control}
                  />
                )}
              </FormField>
            ) : null}

            <CampoDeEscolha
              id={`${idBase}-papel`}
              rotulo="Papel da nova conta"
              obrigatorio
              erro={formulario.erros.role}
            >
              {(controle) => (
                <ListaDeEscolha
                  {...controle}
                  direcao="abaixo"
                  opcoes={OPCOES_PAPEL}
                  valor={formulario.role}
                  vazio="Escolha o papel"
                  onMudar={(v) =>
                    setFormulario((prev) =>
                      prev
                        ? { ...prev, role: v as PapelComum, erros: {} }
                        : prev,
                    )
                  }
                />
              )}
            </CampoDeEscolha>

            {formulario.precisaEscolherEmpresa ? (
              formulario.carregandoEmpresa ? (
                <Esqueleto rotulo="Carregando empresas…" linhas={3} compacto />
              ) : (
                <CampoDeEscolha
                  id={`${idBase}-empresa`}
                  rotulo="Empresa da nova conta"
                  obrigatorio
                  erro={formulario.erros.empresaId}
                >
                  {(controle) => (
                    <ListaDeEscolha
                      {...controle}
                      direcao="abaixo"
                      opcoes={empresasMaster.map((e) => ({
                        valor: e.id,
                        rotulo: e.nome,
                      }))}
                      valor={formulario.empresaId}
                      vazio="Escolha a empresa"
                      onMudar={(v) =>
                        setFormulario((prev) =>
                          prev ? { ...prev, empresaId: v, erros: {} } : prev,
                        )
                      }
                    />
                  )}
                </CampoDeEscolha>
              )
            ) : null}

            {formulario.erros.geral ? (
              <p className="contas-acesso-screen__erro" role="alert">
                {formulario.erros.geral}
              </p>
            ) : null}
          </form>
        ) : null}
      </Sheet>

      <Dialog
        aberto={edicaoPapel !== null}
        titulo="Alterar papel"
        {...(edicaoPapel ? { subtitulo: edicaoPapel.email } : {})}
        descricao="Só o papel muda. Empresa, unidade e equipe continuam as mesmas. A pessoa sai na hora de todas as sessões e entra de novo já com o papel novo."
        onFechar={() => setEdicaoPapel(null)}
        bloqueado={edicaoPapel?.salvando === true}
        alterado={
          edicaoPapel !== null &&
          edicaoPapel.novoPapel !== edicaoPapel.papelAtual
        }
        rodape={
          <FormActions>
            <CancelarDaJanela disabled={edicaoPapel?.salvando === true} />
            <Button
              type="button"
              onClick={() => void handleSalvarPapel()}
              disabled={edicaoPapel?.salvando === true}
              aria-busy={edicaoPapel?.salvando === true}
            >
              {edicaoPapel?.salvando ? "Salvando…" : "Salvar papel"}
            </Button>
          </FormActions>
        }
      >
        {edicaoPapel ? (
          <div className="contas-acesso-screen__form">
            <CampoDeEscolha
              id={`${idBase}-novo-papel`}
              rotulo="Novo papel"
              obrigatorio
            >
              {(controle) => (
                <ListaDeEscolha
                  {...controle}
                  direcao="abaixo"
                  opcoes={OPCOES_PAPEL}
                  valor={edicaoPapel.novoPapel}
                  onMudar={(v) =>
                    setEdicaoPapel((prev) =>
                      prev ? { ...prev, novoPapel: v as PapelComum } : prev,
                    )
                  }
                />
              )}
            </CampoDeEscolha>
            {edicaoPapel.erro ? (
              <p className="contas-acesso-screen__erro" role="alert">
                {edicaoPapel.erro}
              </p>
            ) : null}
          </div>
        ) : null}
      </Dialog>

      <Dialog
        aberto={confirmacaoDesativacao !== null}
        titulo={
          confirmacaoDesativacao?.convite
            ? "Cancelar convite?"
            : "Desativar conta?"
        }
        {...(confirmacaoDesativacao
          ? { subtitulo: confirmacaoDesativacao.email }
          : {})}
        descricao={
          confirmacaoDesativacao?.convite
            ? "O link enviado deixa de valer e a conta fica desativada. Você pode reativá-la depois."
            : "A pessoa perde o acesso e o sistema encerra na hora todas as sessões abertas desta conta. Você pode reativá-la depois."
        }
        onFechar={() => setConfirmacaoDesativacao(null)}
        bloqueado={confirmacaoDesativacao?.enviando === true}
        destrutiva
        papel="alertdialog"
        rodape={
          <FormActions>
            <CancelarDaJanela
              disabled={confirmacaoDesativacao?.enviando === true}
            />
            <Button
              type="button"
              onClick={() => void handleConfirmarDesativacao()}
              disabled={confirmacaoDesativacao?.enviando === true}
              aria-busy={confirmacaoDesativacao?.enviando === true}
            >
              {confirmacaoDesativacao?.convite
                ? confirmacaoDesativacao.enviando
                  ? "Cancelando…"
                  : "Cancelar convite"
                : confirmacaoDesativacao?.enviando
                  ? "Desativando…"
                  : "Desativar conta"}
            </Button>
          </FormActions>
        }
      >
        {confirmacaoDesativacao?.erro ? (
          <p className="contas-acesso-screen__erro" role="alert">
            {confirmacaoDesativacao.erro}
          </p>
        ) : null}
      </Dialog>

      <Dialog
        aberto={reenvio !== null}
        titulo="Reenviar convite?"
        {...(reenvio ? { subtitulo: reenvio.email } : {})}
        descricao="Um novo link para criar a senha, válido por 7 dias, será enviado. O link anterior deixa de valer."
        onFechar={() => setReenvio(null)}
        bloqueado={reenvio?.enviando === true}
        rodape={
          <FormActions>
            <CancelarDaJanela disabled={reenvio?.enviando === true} />
            <Button
              type="button"
              onClick={() => void handleConfirmarReenvio()}
              disabled={reenvio?.enviando === true}
              aria-busy={reenvio?.enviando === true}
            >
              {reenvio?.enviando ? "Reenviando…" : "Reenviar convite"}
            </Button>
          </FormActions>
        }
      >
        {reenvio?.erro ? (
          <p className="contas-acesso-screen__erro" role="alert">
            {reenvio.erro}
          </p>
        ) : null}
      </Dialog>

      <Dialog
        aberto={confirmacaoResetMfa !== null}
        titulo="Redefinir MFA?"
        {...(confirmacaoResetMfa
          ? { subtitulo: confirmacaoResetMfa.email }
          : {})}
        descricao="Remove a verificação em duas etapas desta conta e encerra na hora todas as sessões abertas dela. A pessoa configura o MFA de novo no próximo acesso. Nenhum segredo ou código aparece aqui."
        onFechar={() => setConfirmacaoResetMfa(null)}
        bloqueado={confirmacaoResetMfa?.enviando === true}
        destrutiva
        papel="alertdialog"
        rodape={
          <FormActions>
            <CancelarDaJanela
              disabled={confirmacaoResetMfa?.enviando === true}
            />
            <Button
              type="button"
              onClick={() => void handleConfirmarResetMfa()}
              disabled={confirmacaoResetMfa?.enviando === true}
              aria-busy={confirmacaoResetMfa?.enviando === true}
            >
              {confirmacaoResetMfa?.enviando ? "Redefinindo…" : "Redefinir MFA"}
            </Button>
          </FormActions>
        }
      >
        {confirmacaoResetMfa?.erro ? (
          <p className="contas-acesso-screen__erro" role="alert">
            {confirmacaoResetMfa.erro}
          </p>
        ) : null}
      </Dialog>

      <Dialog
        aberto={reativacao !== null}
        titulo="Reativar conta"
        {...(reativacao ? { subtitulo: reativacao.email } : {})}
        descricao="A conta volta com o mesmo papel e a mesma empresa. Escolha como a pessoa vai entrar de novo."
        onFechar={() => setReativacao(null)}
        bloqueado={reativacao?.enviando === true}
        alterado={reativacao !== null && reativacao.password !== ""}
        rodape={
          <FormActions>
            <CancelarDaJanela disabled={reativacao?.enviando === true} />
            <Button
              type="button"
              onClick={() => void handleConfirmarReativacao()}
              disabled={reativacao?.enviando === true}
              aria-busy={reativacao?.enviando === true}
            >
              {reativacao?.enviando ? "Reativando…" : "Reativar conta"}
            </Button>
          </FormActions>
        }
      >
        {reativacao ? (
          <div className="contas-acesso-screen__form">
            <fieldset className="contas-acesso-screen__forma">
              <legend className="evolli-field__label">
                Como a pessoa vai entrar
              </legend>
              {FORMAS_DE_ENTRAR.map(([valor, rotulo, ajuda]) => (
                <label
                  key={valor}
                  className="contas-acesso-screen__forma-opcao"
                >
                  <input
                    type="radio"
                    name={`${idBase}-reativar-forma`}
                    value={valor}
                    checked={reativacao.forma === valor}
                    onChange={() =>
                      setReativacao((prev) =>
                        prev
                          ? {
                              ...prev,
                              forma: valor,
                              erroSenha: null,
                              erro: null,
                            }
                          : prev,
                      )
                    }
                  />
                  <span>
                    <span className="contas-acesso-screen__forma-rotulo">
                      {rotulo}
                    </span>
                    <span className="contas-acesso-screen__forma-ajuda">
                      {ajuda}
                    </span>
                  </span>
                </label>
              ))}
            </fieldset>

            {reativacao.forma === "senha" ? (
              <FormField
                id={`${idBase}-reativar-senha`}
                label="Senha inicial"
                required
                help={AJUDA_DA_SENHA}
                {...(reativacao.erroSenha
                  ? { error: reativacao.erroSenha }
                  : {})}
              >
                {(control) => (
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={reativacao.password}
                    onChange={(e) =>
                      setReativacao((prev) =>
                        prev
                          ? {
                              ...prev,
                              password: e.target.value,
                              erroSenha: null,
                            }
                          : prev,
                      )
                    }
                    {...control}
                  />
                )}
              </FormField>
            ) : null}

            {reativacao.erro ? (
              <p className="contas-acesso-screen__erro" role="alert">
                {reativacao.erro}
              </p>
            ) : null}
          </div>
        ) : null}
      </Dialog>

      <AvisoFlutuante aviso={aviso} onFechar={() => setAviso(null)} />
    </div>
  );
}

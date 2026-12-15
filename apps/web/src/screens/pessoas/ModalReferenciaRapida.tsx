/**
 * T180 — cadastro rápido de Departamento, Cargo e Unidade na Nova admissão,
 * sem sair do formulário (decisão da proprietária de 2026-10-23).
 *
 * Um modal curto, só com o **nome** (até 160 caracteres). T247 (AJ-06): o
 * código saiu da tela, como no cadastro simples da referência; o servidor o
 * gera a partir do nome e recusa nome repetido na empresa (T197). Nada de
 * CBO, salário, descrição, atividades, hierarquia ou responsáveis. A empresa é sempre a ativa, que a página já recebeu do
 * servidor; o servidor a confere contra a sessão.
 *
 * O modal não conhece a admissão: só avisa a página do que aconteceu
 * (`onCriada`, `onFechar`, `onRecarregar`). Quem atualiza o seletor, escolhe
 * a referência nova e devolve o foco ao seletor é a página. Toda recusa fica
 * DENTRO do modal, sem fechá-lo e sem tocar na admissão.
 */
import { useEffect, useRef, useState } from "react";
import { Button, FormActions, FormField, Modal } from "../../components";
import {
  type DepartamentoApi,
  type UnidadeOrganizacionalApi,
  criarDepartamento,
  criarUnidade,
} from "../../api/organizacaoClient";
import { type CargoApi, criarCargo } from "../../api/cargoClient";
import { useEdicaoEmAndamento } from "../../app/edicoesPendentes";
import {
  falhaPorSessaoExpirada,
  falhaPorTokenDesatualizado,
} from "../../api/csrfClient";

/** T180 — as três referências com cadastro rápido. */
export type TipoReferenciaRapida = "departamento" | "cargo" | "unidade";

/** T180 — o que o servidor devolve no 201, de qualquer das três. */
export type ReferenciaCriada =
  DepartamentoApi | CargoApi | UnidadeOrganizacionalApi;

interface DefinicaoDaReferencia {
  readonly titulo: string;
  /** "departamento", "unidade"… — o nome do tipo no meio da frase. */
  readonly singular: string;
  readonly feminino: boolean;
  /** Plural da mensagem de permissão ("cadastrar departamentos"). */
  readonly plural: string;
  readonly criar: (dto: {
    nome: string;
    empresaId: string;
  }) => Promise<ReferenciaCriada>;
}

const REFERENCIAS: Readonly<
  Record<TipoReferenciaRapida, DefinicaoDaReferencia>
> = {
  departamento: {
    titulo: "Cadastrar departamento",
    singular: "departamento",
    feminino: false,
    plural: "departamentos",
    criar: criarDepartamento,
  },
  cargo: {
    titulo: "Cadastrar cargo",
    singular: "cargo",
    feminino: false,
    plural: "cargos",
    criar: criarCargo,
  },
  unidade: {
    titulo: "Cadastrar unidade",
    singular: "unidade",
    feminino: true,
    plural: "unidades",
    criar: criarUnidade,
  },
};

const NOME_MAXIMO = 160;

export const ID_NOME_REFERENCIA = "nova-admissao-referencia-nome";
const ID_FORM_REFERENCIA = "nova-admissao-referencia-form";

/** T180 — textos da recusa, um por situação do contrato. */
export const MENSAGENS_REFERENCIA = {
  codigoIndisponivel:
    "Não há código automático livre para este nome, e nada foi criado. Use outro nome.",
  recusada: "O servidor recusou os dados. Revise o nome.",
  paginaDesatualizada:
    "Esta página ficou desatualizada. Cadastre novamente; seus dados foram mantidos.",
  sessaoExpirada:
    "Sua sessão expirou. Entre de novo para continuar; os dados digitados foram mantidos nesta página.",
  empresaNaoConfirmada:
    "A empresa ativa não pôde ser confirmada. Feche este cadastro e abra a página de novo.",
  // T180 (revisão) — rede ou 5xx: a mensagem acompanha a recarga da lista e
  // só diz que ela foi atualizada depois que isso de fato aconteceu.
  incerto:
    "Não foi possível confirmar se o cadastro foi feito. Atualizando a lista para você conferir…",
  incertoListaAtualizada:
    "Não foi possível confirmar se o cadastro foi feito. A lista foi atualizada: confira se a referência já aparece antes de tentar de novo.",
  incertoListaNaoAtualizada:
    "Não foi possível confirmar se o cadastro foi feito, e a lista não pôde ser atualizada. Confira o seletor antes de tentar de novo: se o nome já estiver em uso, o aviso aparece no campo.",
} as const;

/**
 * T247 (AJ-06) — 409 por nome: a referência com esse nome já existe na
 * empresa (ativa ou inativa); nada foi criado.
 */
export function mensagemNomeEmUso(
  tipo: TipoReferenciaRapida,
  inativa: boolean,
): string {
  const { singular, feminino } = REFERENCIAS[tipo];
  const um = feminino ? "uma" : "um";
  if (inativa) {
    return `Já existe ${um} ${singular} ${feminino ? "inativa" : "inativo"} com este nome, e nada foi criado. A reativação é feita na Estrutura.`;
  }
  return `Já existe ${um} ${singular} ${feminino ? "ativa" : "ativo"} com este nome. Escolha ${feminino ? "a existente" : "o existente"} no seletor.`;
}

/** T180 — 403 sem `codigo`: o perfil não escreve na estrutura (o DP só lê). */
export function mensagemSemPermissao(tipo: TipoReferenciaRapida): string {
  return `Seu perfil não tem permissão para cadastrar ${REFERENCIAS[tipo].plural}.`;
}

interface ErrosDaReferencia {
  nome?: string;
  geral?: string;
}

/** Limpa o erro do campo em correção e preserva os demais. */
function semErroDe(
  erros: ErrosDaReferencia,
  campo: keyof ErrosDaReferencia,
): ErrosDaReferencia {
  const restante = { ...erros };
  delete restante[campo];
  return restante;
}

/** Validação local, com as mensagens de Estrutura e de Funções e cargos. */
function validar(nome: string): ErrosDaReferencia {
  const erros: ErrosDaReferencia = {};
  if (!nome) erros.nome = "Nome é obrigatório.";
  else if (nome.length > NOME_MAXIMO) {
    erros.nome = "Nome deve ter no máximo 160 caracteres.";
  }
  return erros;
}

/** `status` numérico do erro, lido por forma; `null` quando não há resposta. */
function statusDe(erro: unknown): number | null {
  return typeof erro === "object" &&
    erro !== null &&
    typeof (erro as { status?: unknown }).status === "number"
    ? (erro as { status: number }).status
    : null;
}

/** Código estável da recusa (`nome_em_uso`, `csrf_invalido`…), quando vem. */
function codigoDaRecusa(erro: unknown): string | undefined {
  const codigo =
    typeof erro === "object" && erro !== null
      ? (erro as { codigo?: unknown }).codigo
      : undefined;
  return typeof codigo === "string" ? codigo : undefined;
}

/**
 * T180 — traduz a recusa. `incerto` é rede sem resposta ou 5xx: o servidor
 * pode ter gravado, e a página recarrega a lista daquela referência.
 */
function errosDaRecusa(
  erro: unknown,
  tipo: TipoReferenciaRapida,
): { erros: ErrosDaReferencia; incerto: boolean } {
  if (falhaPorTokenDesatualizado(erro)) {
    return {
      erros: { geral: MENSAGENS_REFERENCIA.paginaDesatualizada },
      incerto: false,
    };
  }
  if (falhaPorSessaoExpirada(erro)) {
    return {
      erros: { geral: MENSAGENS_REFERENCIA.sessaoExpirada },
      incerto: false,
    };
  }
  const status = statusDe(erro);
  if (status === null || status >= 500) {
    return { erros: { geral: MENSAGENS_REFERENCIA.incerto }, incerto: true };
  }
  switch (status) {
    case 409: {
      const motivo = codigoDaRecusa(erro);
      if (motivo === "codigo_indisponivel") {
        return {
          erros: { nome: MENSAGENS_REFERENCIA.codigoIndisponivel },
          incerto: false,
        };
      }
      return {
        erros: { nome: mensagemNomeEmUso(tipo, motivo === "nome_inativo") },
        incerto: false,
      };
    }
    case 403:
      return { erros: { geral: mensagemSemPermissao(tipo) }, incerto: false };
    case 404:
      return {
        erros: { geral: MENSAGENS_REFERENCIA.empresaNaoConfirmada },
        incerto: false,
      };
    // 400 e qualquer outra recusa 4xx: os dados não foram aceitos.
    default:
      return {
        erros: { geral: MENSAGENS_REFERENCIA.recusada },
        incerto: false,
      };
  }
}

export interface ModalReferenciaRapidaProps {
  /** Referência em cadastro; `null` com o modal fechado. */
  readonly tipo: TipoReferenciaRapida | null;
  /** Empresa ativa que o servidor informou à página. */
  readonly empresaId: string;
  /** Escape, "Fechar" ou "Cancelar": nada foi gravado por este modal. */
  readonly onFechar: () => void;
  /** 201: a referência que o SERVIDOR criou. */
  readonly onCriada: (
    tipo: TipoReferenciaRapida,
    criada: ReferenciaCriada,
  ) => void;
  /**
   * Rede ou 5xx: a página recarrega a lista daquela referência e responde se
   * a lista foi de fato atualizada.
   */
  readonly onRecarregar: (tipo: TipoReferenciaRapida) => Promise<boolean>;
}

export function ModalReferenciaRapida({
  tipo,
  empresaId,
  onFechar,
  onCriada,
  onRecarregar,
}: ModalReferenciaRapidaProps) {
  const [nome, setNome] = useState("");
  const [erros, setErros] = useState<ErrosDaReferencia>({});
  const [enviando, setEnviando] = useState(false);
  /** Trava síncrona contra envio duplicado (cliques no mesmo quadro). */
  const enviandoRef = useRef(false);

  // T189 (B1) — nome digitado são edição pendente. Sem isto, uma
  // troca de empresa feita em outra aba recriava a tela e descartava o que
  // foi digitado aqui sem perguntar: a Nova admissão vazia não conta como
  // alterada, e o `Modal` não recebe `alterado` deste formulário (o fechar
  // dele continua como sempre foi). Modal aberto e vazio não é pendência.
  useEdicaoEmAndamento(tipo ? REFERENCIAS[tipo].titulo : "Cadastro rápido", {
    pendente: tipo !== null && nome !== "",
    salvando: tipo !== null && enviando,
  });
  /**
   * T180 (revisão) — tentativa em curso. O resultado de uma recarga só muda a
   * mensagem se ainda for da tentativa atual: nem um novo envio nem um novo
   * cadastro (fechar e abrir de novo) herdam o aviso da tentativa anterior.
   */
  const tentativaRef = useRef(0);

  // T247 (AJ-06) — foco inicial no Nome, o único campo. Este efeito roda DEPOIS do efeito do
  // `Modal` (filho), que leva o foco ao título ao abrir.
  useEffect(() => {
    if (tipo) document.getElementById(ID_NOME_REFERENCIA)?.focus();
  }, [tipo]);

  /** Volta ao estado vazio: o próximo cadastro começa do zero. */
  function limpar() {
    tentativaRef.current += 1;
    setNome("");
    setErros({});
  }

  function fechar() {
    if (enviandoRef.current) return;
    limpar();
    onFechar();
  }

  async function cadastrar(evento?: React.FormEvent) {
    evento?.preventDefault();
    if (!tipo || enviandoRef.current) return;
    const nomeLimpo = nome.trim();
    const novos = validar(nomeLimpo);
    if (novos.nome) {
      setErros(novos);
      document.getElementById(ID_NOME_REFERENCIA)?.focus();
      return;
    }
    enviandoRef.current = true;
    const tentativa = ++tentativaRef.current;
    setEnviando(true);
    setErros({});
    try {
      const criada = await REFERENCIAS[tipo].criar({
        nome: nomeLimpo,
        empresaId,
      });
      limpar();
      onCriada(tipo, criada);
    } catch (erro: unknown) {
      // O que foi digitado no modal fica: só as mensagens mudam.
      const recusa = errosDaRecusa(erro, tipo);
      setErros(recusa.erros);
      if (recusa.erros.nome) {
        document.getElementById(ID_NOME_REFERENCIA)?.focus();
      }
      if (recusa.incerto) {
        void onRecarregar(tipo)
          .catch(() => false)
          .then((atualizada) => {
            if (tentativa !== tentativaRef.current) return;
            setErros((prev) => ({
              ...prev,
              geral: atualizada
                ? MENSAGENS_REFERENCIA.incertoListaAtualizada
                : MENSAGENS_REFERENCIA.incertoListaNaoAtualizada,
            }));
          });
      }
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
    }
  }

  return (
    <Modal
      aberto={tipo !== null}
      titulo={tipo ? REFERENCIAS[tipo].titulo : ""}
      descricao="Só o nome, na empresa ativa. A admissão em edição continua como está."
      onFechar={fechar}
      bloqueado={enviando}
      rodape={
        <FormActions>
          <Button
            type="button"
            variant="secondary"
            onClick={fechar}
            disabled={enviando}
          >
            Cancelar
          </Button>
          {/* `aria-disabled`, e não `disabled`: o botão em foco não perde o
              foco durante o envio; a trava é `enviandoRef`. */}
          <Button
            type="submit"
            form={ID_FORM_REFERENCIA}
            variant="primary"
            aria-disabled={enviando}
            aria-busy={enviando}
          >
            {enviando ? "Cadastrando…" : "Cadastrar"}
          </Button>
        </FormActions>
      }
    >
      <form
        id={ID_FORM_REFERENCIA}
        className="nova-admissao__referencia-form"
        noValidate
        onSubmit={(e) => void cadastrar(e)}
      >
        <FormField
          id={ID_NOME_REFERENCIA}
          label="Nome"
          required
          help="Até 160 caracteres."
          {...(erros.nome ? { error: erros.nome } : {})}
        >
          {(control) => (
            <input
              type="text"
              maxLength={NOME_MAXIMO}
              autoComplete="off"
              value={nome}
              onChange={(e) => {
                setNome(e.target.value);
                setErros((prev) => semErroDe(prev, "nome"));
              }}
              {...control}
            />
          )}
        </FormField>
        {erros.geral ? (
          <p className="nova-admissao__erro-geral" role="alert">
            {erros.geral}
          </p>
        ) : null}
        {enviando ? (
          <p className="nova-admissao__texto" role="status">
            Cadastrando… Aguarde a confirmação do servidor.
          </p>
        ) : null}
      </form>
    </Modal>
  );
}

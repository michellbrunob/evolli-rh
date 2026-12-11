/**
 * T233 — as janelas da Estrutura organizacional: criar ou editar (R-07) e
 * inativar ou reativar (R-11, R-13).
 *
 * Janelas estáveis: ficam montadas e, ao fechar, mostram o item que estava
 * aberto até sumirem, sem trocar o conteúdo no meio da animação.
 *
 * A criação manda só o nome (e o departamento, na área): o código é gerado no
 * servidor, que também recusa nome repetido (T197, T233). O código não muda
 * depois de criado e não aparece no formulário.
 */
import { useEffect, useId, useState, type FormEvent } from "react";
import { Button, FormActions, FormField } from "../../../components";
import { Dialog, ListaDeEscolha } from "../../../ui";
import { plural } from "../../../format/plural";
import {
  type DefinicaoDoTipo,
  type ItemDaEstrutura,
  g,
  rotuloDeNovo,
} from "./tiposDaEstrutura";

/** Limite do nome, o mesmo do servidor. */
const NOME_MAXIMO = 160;

function statusDe(erro: unknown): number | null {
  const s = (erro as { status?: unknown } | null)?.status;
  return typeof s === "number" ? s : null;
}

function codigoDe(erro: unknown): string | undefined {
  const c = (erro as { codigo?: unknown } | null)?.codigo;
  return typeof c === "string" ? c : undefined;
}

/** A recusa da criação ou da edição, em português, sem inventar causa. */
export function mensagemDaGravacao(
  def: DefinicaoDoTipo,
  erro: unknown,
): string {
  const status = statusDe(erro);
  const codigo = codigoDe(erro);
  if (status === null || status >= 500) {
    return "Não foi possível falar com o servidor. Verifique a conexão e tente de novo.";
  }
  if (status === 409 && codigo === "nome_em_uso") {
    return `Já existe ${g(def, "um", "uma")} ${def.singular} ${g(def, "ativo", "ativa")} com este nome.`;
  }
  if (status === 409 && codigo === "nome_inativo") {
    return `Já existe ${g(def, "um", "uma")} ${def.singular} ${g(def, "inativo", "inativa")} com este nome. Reative ${g(def, "o", "a")} da lista em vez de criar outr${g(def, "o", "a")}.`;
  }
  if (status === 409 && codigo === "codigo_indisponivel") {
    return "Não há código livre para este nome. Use outro nome.";
  }
  if (status === 403) return "Seu perfil não tem permissão para esta ação.";
  if (status === 404) {
    return "Registro não encontrado. Feche a janela e atualize a lista.";
  }
  if (status === 400 || status === 422) {
    return "O servidor recusou o nome. Revise e tente de novo.";
  }
  return "Não foi possível salvar. Tente de novo.";
}

/** A recusa da mudança de situação (o 409 do servidor é genérico de propósito). */
export function mensagemDaSituacao(inativando: boolean, erro: unknown): string {
  const status = statusDe(erro);
  if (status === null || status >= 500) {
    return "Não foi possível falar com o servidor. Verifique a conexão e tente de novo.";
  }
  if (status === 403) return "Seu perfil não tem permissão para esta ação.";
  if (status === 404) {
    return "Registro não encontrado. Feche a janela e atualize a lista.";
  }
  if (status === 409) {
    return inativando
      ? "O servidor recusou a inativação: a situação já mudou ou ainda há colaborador ou área ativa ligada a este item. Atualize a lista e confira."
      : "O servidor recusou a reativação: a situação já mudou. Atualize a lista e confira.";
  }
  if (status === 422 && !inativando) {
    return "Reative primeiro o departamento desta área.";
  }
  return "Não foi possível concluir. Tente de novo.";
}

/** Um departamento ou uma empresa, como as janelas os mostram. */
export interface OpcaoDeVinculo {
  readonly id: string;
  readonly nome: string;
  readonly status: string;
}

/** O item exibido: o atual ou, enquanto a janela fecha, o último aberto. */
function useExibido<T>(atual: T | null): T | null {
  const [exibido, setExibido] = useState(atual);
  useEffect(() => {
    if (atual !== null) setExibido(atual);
  }, [atual]);
  return atual ?? exibido;
}

/** Pedido para a janela do item: criar (`item` nulo) ou editar. */
export interface PedidoDoItem {
  readonly item: ItemDaEstrutura | null;
}

export function JanelaDoItem({
  def,
  pedido,
  departamentos,
  empresas,
  onSalvar,
  onFechar,
}: {
  readonly def: DefinicaoDoTipo;
  readonly pedido: PedidoDoItem | null;
  /**
   * Departamentos (para a área); `null` quando a leitura falhou e `undefined`
   * enquanto carrega.
   */
  readonly departamentos: readonly OpcaoDeVinculo[] | null | undefined;
  /**
   * Empresas em que o perfil cria; `null` quando a leitura falhou. Com mais de
   * uma, a criação pede a empresa (a área herda a do departamento).
   * `undefined` enquanto carrega.
   */
  readonly empresas: readonly OpcaoDeVinculo[] | null | undefined;
  readonly onSalvar: (dados: {
    readonly nome: string;
    readonly departamentoId: string;
    readonly empresaId: string;
  }) => Promise<void>;
  readonly onFechar: () => void;
}) {
  const exibido = useExibido(pedido);
  const editando = exibido?.item ?? null;
  const [nome, setNome] = useState("");
  const [departamentoId, setDepartamentoId] = useState("");
  const [empresaId, setEmpresaId] = useState("");
  const [erroNome, setErroNome] = useState<string | null>(null);
  const [erroDepartamento, setErroDepartamento] = useState<string | null>(null);
  const [erroEmpresa, setErroEmpresa] = useState<string | null>(null);
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const idBase = useId();
  const rotuloDepartamentoId = `${idBase}-departamento-rotulo`;
  const rotuloEmpresaId = `${idBase}-empresa-rotulo`;

  useEffect(() => {
    if (!pedido) return;
    setNome(pedido.item?.nome ?? "");
    setDepartamentoId(pedido.item?.departamentoId ?? "");
    setEmpresaId("");
    setErroNome(null);
    setErroDepartamento(null);
    setErroEmpresa(null);
    setErroGeral(null);
    setSalvando(false);
  }, [pedido]);

  const nomeLimpo = nome.trim().replace(/\s+/g, " ");
  // A área herda a empresa do departamento; os demais tipos pedem a empresa
  // só quando o perfil cria em mais de uma.
  const criando = pedido !== null && pedido.item === null;
  const pedeEmpresa =
    !editando && !def.pedeDepartamento && (empresas?.length ?? 0) > 1;
  const empresaEscolhida =
    empresas && empresas.length === 1 ? empresas[0]!.id : empresaId;
  const semEmpresa =
    !editando &&
    !def.pedeDepartamento &&
    empresas !== undefined &&
    (empresas?.length ?? 0) === 0;
  const semDepartamentos =
    !editando && def.pedeDepartamento && departamentos === null;
  // Enquanto as listas chegam, Criar espera (sem aviso: é rápido).
  const aguardando =
    !editando &&
    (def.pedeDepartamento
      ? departamentos === undefined
      : empresas === undefined);
  const alterado =
    pedido !== null &&
    (nomeLimpo !== (editando?.nome ?? "") ||
      (criando && def.pedeDepartamento && departamentoId !== "") ||
      (criando && pedeEmpresa && empresaId !== ""));

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (salvando) return;
    let invalido = false;
    if (!nomeLimpo) {
      setErroNome("Informe o nome.");
      invalido = true;
    }
    if (!editando && def.pedeDepartamento && !departamentoId) {
      setErroDepartamento("Escolha o departamento.");
      invalido = true;
    }
    if (pedeEmpresa && !empresaId) {
      setErroEmpresa("Escolha a empresa.");
      invalido = true;
    }
    if (invalido || semEmpresa || semDepartamentos || aguardando) return;
    setSalvando(true);
    setErroGeral(null);
    try {
      await onSalvar({
        nome: nomeLimpo,
        departamentoId,
        empresaId: empresaEscolhida,
      });
    } catch (erro) {
      setErroGeral(mensagemDaGravacao(def, erro));
    } finally {
      setSalvando(false);
    }
  }

  const formId = `${idBase}-form`;
  const departamentoDoItem = editando?.departamentoId
    ? departamentos?.find((d) => d.id === editando.departamentoId)?.nome
    : undefined;
  const departamentosAtivos = (departamentos ?? []).filter(
    (d) => d.status === "ativo",
  );

  return (
    <Dialog
      aberto={pedido !== null}
      titulo={editando ? `Editar ${def.singular}` : rotuloDeNovo(def)}
      {...(editando
        ? {}
        : {
            descricao: `O código é gerado pelo sistema a partir do nome.`,
          })}
      onFechar={onFechar}
      bloqueado={salvando}
      alterado={alterado}
      className="estrutura-janela"
      rodape={
        <FormActions>
          <Button
            variant="secondary"
            data-acao-segura
            onClick={onFechar}
            disabled={salvando}
          >
            Cancelar
          </Button>
          <Button
            type="submit"
            form={formId}
            disabled={salvando || semEmpresa || semDepartamentos || aguardando}
            aria-busy={salvando}
          >
            {salvando ? "Salvando…" : editando ? "Salvar" : "Criar"}
          </Button>
        </FormActions>
      }
    >
      <form
        id={formId}
        className="estrutura-janela__form"
        noValidate
        onSubmit={(e) => void salvar(e)}
      >
        <FormField
          id={`${idBase}-nome`}
          label="Nome"
          required
          {...(erroNome ? { error: erroNome } : {})}
        >
          {(control) => (
            <input
              type="text"
              maxLength={NOME_MAXIMO}
              autoComplete="off"
              value={nome}
              onChange={(e) => {
                setNome(e.target.value);
                setErroNome(null);
                setErroGeral(null);
              }}
              {...control}
            />
          )}
        </FormField>

        {def.pedeDepartamento ? (
          editando ? (
            <div className="estrutura-janela__leitura">
              <span className="estrutura-janela__rotulo">Departamento</span>
              <span>{departamentoDoItem ?? "—"}</span>
            </div>
          ) : (
            <div className="evolli-field estrutura-janela__campo">
              <span
                id={rotuloDepartamentoId}
                className="estrutura-janela__rotulo"
              >
                Departamento <span aria-hidden="true">*</span>
              </span>
              <ListaDeEscolha
                aria-labelledby={rotuloDepartamentoId}
                opcoes={departamentosAtivos.map((d) => ({
                  valor: d.id,
                  rotulo: d.nome,
                }))}
                valor={departamentoId}
                vazio="Escolha o departamento"
                direcao="abaixo"
                {...(erroDepartamento
                  ? {
                      "aria-invalid": true,
                      "aria-describedby": `${idBase}-departamento-erro`,
                    }
                  : {})}
                onMudar={(v) => {
                  setDepartamentoId(v);
                  setErroDepartamento(null);
                  setErroGeral(null);
                }}
              />
              {erroDepartamento ? (
                <p
                  id={`${idBase}-departamento-erro`}
                  className="estrutura-janela__erro-campo"
                >
                  {erroDepartamento}
                </p>
              ) : semDepartamentos ? (
                <p role="alert" className="estrutura-janela__erro-campo">
                  Não foi possível carregar os departamentos. Feche a janela e
                  tente de novo.
                </p>
              ) : departamentos !== undefined &&
                departamentosAtivos.length === 0 ? (
                <p className="estrutura-janela__ajuda">
                  Nenhum departamento ativo. Crie um na aba Departamentos.
                </p>
              ) : null}
            </div>
          )
        ) : null}

        {pedeEmpresa ? (
          <div className="evolli-field estrutura-janela__campo">
            <span id={rotuloEmpresaId} className="estrutura-janela__rotulo">
              Empresa <span aria-hidden="true">*</span>
            </span>
            <ListaDeEscolha
              aria-labelledby={rotuloEmpresaId}
              opcoes={(empresas ?? []).map((e) => ({
                valor: e.id,
                rotulo: e.nome,
              }))}
              valor={empresaId}
              vazio="Escolha a empresa"
              direcao="abaixo"
              {...(erroEmpresa
                ? {
                    "aria-invalid": true,
                    "aria-describedby": `${idBase}-empresa-erro`,
                  }
                : {})}
              onMudar={(v) => {
                setEmpresaId(v);
                setErroEmpresa(null);
                setErroGeral(null);
              }}
            />
            {erroEmpresa ? (
              <p
                id={`${idBase}-empresa-erro`}
                className="estrutura-janela__erro-campo"
              >
                {erroEmpresa}
              </p>
            ) : null}
          </div>
        ) : null}

        {semEmpresa ? (
          <p role="alert" className="estrutura-janela__erro">
            {empresas === null
              ? "Não foi possível carregar as empresas. Feche a janela e tente de novo."
              : "Nenhuma empresa disponível para o seu perfil."}
          </p>
        ) : null}

        {editando ? (
          <div className="estrutura-janela__leitura">
            <span className="estrutura-janela__rotulo">Código</span>
            <code>{editando.codigo}</code>
          </div>
        ) : null}

        {erroGeral ? (
          <p role="alert" className="estrutura-janela__erro">
            {erroGeral}
          </p>
        ) : null}
      </form>
    </Dialog>
  );
}

export function JanelaDaSituacao({
  def,
  item,
  colaboradores,
  equipes = 0,
  onConfirmar,
  onFechar,
}: {
  readonly def: DefinicaoDoTipo;
  readonly item: ItemDaEstrutura | null;
  /** Colaboradores ativos lotados no item; `null` quando não se sabe. */
  readonly colaboradores: number | null;
  /** Equipes ativas que o servidor inativa junto (T233, D2). */
  readonly equipes?: number;
  readonly onConfirmar: (item: ItemDaEstrutura) => Promise<void>;
  readonly onFechar: () => void;
}) {
  const exibido = useExibido(item);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!item) return;
    setEnviando(false);
    setErro(null);
  }, [item]);

  const inativando = exibido?.status === "ativo";
  const bloqueadoPorPessoas =
    inativando && colaboradores !== null && colaboradores > 0;
  const artigo = g(def, "o", "a");
  const verbo = inativando ? "Inativar" : "Reativar";

  async function confirmar() {
    if (!exibido || enviando) return;
    setEnviando(true);
    setErro(null);
    try {
      await onConfirmar(exibido);
    } catch (e) {
      setErro(mensagemDaSituacao(inativando, e));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Dialog
      aberto={item !== null}
      titulo={`${verbo} ${def.singular}?`}
      descricao={
        bloqueadoPorPessoas
          ? `${exibido?.nome ?? ""} tem ${plural(colaboradores ?? 0, "colaborador ativo lotado", "colaboradores ativos lotados")}. Mude a lotação ${colaboradores === 1 ? "dele" : "deles"} antes de inativar.`
          : inativando
            ? `${exibido?.nome ?? ""} deixa de aparecer nas listas de escolha. Nada é excluído: ${artigo} ${def.singular} continua aqui e pode ser ${g(def, "reativado", "reativada")}.${equipes > 0 ? ` Também inativa ${plural(equipes, "equipe ligada", "equipes ligadas")}.` : ""}`
            : `${exibido?.nome ?? ""} volta a aparecer nas listas de escolha.`
      }
      onFechar={onFechar}
      bloqueado={enviando}
      destrutiva={inativando}
      papel={inativando ? "alertdialog" : "dialog"}
      className="estrutura-janela"
      rodape={
        <FormActions>
          <Button
            variant="secondary"
            data-acao-segura
            onClick={onFechar}
            disabled={enviando}
          >
            {bloqueadoPorPessoas ? "Entendi" : "Cancelar"}
          </Button>
          {bloqueadoPorPessoas ? null : (
            <Button
              onClick={() => void confirmar()}
              disabled={enviando}
              aria-busy={enviando}
            >
              {enviando ? "Aplicando…" : verbo}
            </Button>
          )}
        </FormActions>
      }
    >
      {erro ? (
        <p role="alert" className="estrutura-janela__erro">
          {erro}
        </p>
      ) : null}
    </Dialog>
  );
}

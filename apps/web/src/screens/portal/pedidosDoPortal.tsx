/**
 * T224 (paridade) — as abas Dados bancários, Dados acadêmicos e Dependentes
 * de Meus dados. Cada inclusão é um PEDIDO ao RH (`fazerPedido`): só entra
 * no cadastro depois da aprovação. Erros por campo vêm da tela e, de novo,
 * do servidor (`ErroDoPortal.campos`). Remover ou corrigir um registro é com
 * o RH.
 */
import { useId, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { Button, FormField, StatusBadge } from "../../components";
import { ListaDeEscolha, Sheet } from "../../ui";
import {
  anexarDocumento,
  cancelarMeuPedido,
  ErroDoPortal,
  fazerPedido,
  type CampoRecusado,
  type DadosDoPortal,
  type PedidoAoRh,
  type TipoDePedidoDoPortal,
} from "../../api/portalClient";
import { diaCivilDeHoje, formatarDiaCivil } from "../../format/data";
import {
  dataDigitadaParaIso,
  diaNoFuturo,
  mascararDataDigitada,
  NASCIMENTO_NO_FUTURO,
} from "../../format/dataDigitada";
import { mascararTelefone, somenteDigitos } from "../../format/mascaras";
import { plural } from "../../format/plural";
import { IconeBanco, IconeFormacao, IconeMais } from "../../ui/icones";
import { Cartao } from "./componentesDoPortal";
import { iniciais } from "./contextoDoPortal";
import { formatarCpf, ROTULO_DO_PARENTESCO } from "./textosDoPortal";

// ---------------------------------------------------------------- textos

export const ROTULO_DO_TIPO_DE_CONTA: Readonly<Record<string, string>> = {
  corrente: "Corrente",
  poupanca: "Poupança",
  salario: "Salário",
  pagamento: "Pagamento",
};

export const TIPOS_DE_FORMACAO: readonly { valor: string; rotulo: string }[] = [
  { valor: "graduacao", rotulo: "Graduação" },
  { valor: "pos", rotulo: "Pós-graduação" },
  { valor: "mba", rotulo: "MBA" },
  { valor: "mestrado", rotulo: "Mestrado" },
  { valor: "doutorado", rotulo: "Doutorado" },
  { valor: "tecnico", rotulo: "Técnico" },
  { valor: "tecnologo", rotulo: "Tecnólogo" },
  { valor: "ensino_medio", rotulo: "Ensino médio" },
  { valor: "curso_livre", rotulo: "Curso livre" },
  { valor: "certificacao", rotulo: "Certificação" },
  { valor: "outro", rotulo: "Outro" },
];

export function rotuloDaFormacao(tipo: string): string {
  return TIPOS_DE_FORMACAO.find((t) => t.valor === tipo)?.rotulo ?? tipo;
}

const PARENTESCOS: readonly { valor: string; rotulo: string }[] = [
  { valor: "filho", rotulo: "Filho(a)" },
  { valor: "conjuge", rotulo: "Cônjuge" },
  { valor: "pai_mae", rotulo: "Pai / Mãe" },
  { valor: "outro", rotulo: "Outro" },
];

const ABERTOS = ["pendente", "aguardando_gestor"];

/** Mensagens por campo (as da tela e as que voltam do servidor). */
const MENSAGENS: Readonly<
  Record<string, Partial<Record<CampoRecusado["motivo"], string>>>
> = {
  banco: { obrigatorio: "Informe o banco.", invalido: "Confira o banco." },
  tipo: {
    obrigatorio: "Escolha o tipo.",
    invalido: "Escolha o tipo.",
  },
  agencia: {
    obrigatorio: "Confira a agência.",
    invalido: "Confira a agência.",
  },
  conta: {
    obrigatorio: "Confira o número da conta.",
    invalido: "Confira o número da conta.",
  },
  pix: { invalido: "Confira a chave PIX." },
  instituicao: {
    obrigatorio: "Informe a instituição.",
    invalido: "Confira a instituição.",
  },
  curso: {
    obrigatorio: "Informe o nome do curso.",
    invalido: "Confira o nome do curso.",
  },
  cargaHoraria: { invalido: "Informe a carga horária em horas." },
  inicio: { invalido: "Use o formato dd/mm/aaaa." },
  conclusao: {
    invalido: "Use o formato dd/mm/aaaa, depois do início.",
  },
  nome: {
    obrigatorio: "Informe o nome completo.",
    invalido: "Confira o nome completo.",
  },
  parentesco: {
    obrigatorio: "Escolha o parentesco.",
    invalido: "Escolha o parentesco.",
  },
  dataNascimento: {
    obrigatorio: "Informe a data de nascimento.",
    invalido: "Informe a data de nascimento no formato dd/mm/aaaa.",
    futura: NASCIMENTO_NO_FUTURO,
  },
  cpf: { invalido: "Confira o CPF." },
  telefone: { invalido: "Confira o telefone com DDD." },
  email: { invalido: "Confira o e-mail." },
};

export function mensagemDoCampo(
  campo: string,
  motivo: CampoRecusado["motivo"],
): string {
  return MENSAGENS[campo]?.[motivo] ?? "Confira este campo.";
}

type Erros = Partial<Record<string, string>>;

function errosDoServidor(e: unknown): Erros | null {
  if (!(e instanceof ErroDoPortal) || e.campos.length === 0) return null;
  const r: Erros = {};
  for (const c of e.campos) r[c.campo] = mensagemDoCampo(c.campo, c.motivo);
  return r;
}

// ---------------------------------------------------------------- validação da tela

export function conferirConta(v: {
  banco: string;
  tipo: string;
  agencia: string;
  conta: string;
}): Erros {
  const e: Erros = {};
  if (!v.banco.trim()) e.banco = MENSAGENS.banco!.obrigatorio;
  if (!v.tipo) e.tipo = MENSAGENS.tipo!.obrigatorio;
  if (!/^\d{1,6}(-[\dXx])?$/.test(v.agencia.replace(/\s/g, "")))
    e.agencia = MENSAGENS.agencia!.obrigatorio;
  if (!/^\d{1,15}-?[\dXx]$/.test(v.conta.replace(/\s/g, "")))
    e.conta = MENSAGENS.conta!.obrigatorio;
  return e;
}

export function conferirFormacao(v: {
  tipo: string;
  instituicao: string;
  curso: string;
  cargaHoraria: string;
  inicio: string;
  conclusao: string;
}): Erros {
  const e: Erros = {};
  if (!v.tipo) e.tipo = MENSAGENS.tipo!.obrigatorio;
  if (!v.instituicao.trim()) e.instituicao = MENSAGENS.instituicao!.obrigatorio;
  if (!v.curso.trim()) e.curso = MENSAGENS.curso!.obrigatorio;
  if (v.cargaHoraria && !/^\d{1,5}$/.test(v.cargaHoraria))
    e.cargaHoraria = MENSAGENS.cargaHoraria!.invalido;
  const ini = v.inicio ? dataDigitadaParaIso(v.inicio) : null;
  const fim = v.conclusao ? dataDigitadaParaIso(v.conclusao) : null;
  if (v.inicio && !ini) e.inicio = MENSAGENS.inicio!.invalido;
  if (v.conclusao && (!fim || (ini !== null && fim < ini)))
    e.conclusao = MENSAGENS.conclusao!.invalido;
  return e;
}

export function conferirDependente(
  v: {
    nome: string;
    parentesco: string;
    nascimento: string;
    cpf: string;
    telefone: string;
    email: string;
  },
  hoje: string = diaCivilDeHoje(),
): Erros {
  const e: Erros = {};
  if (!v.nome.trim()) e.nome = MENSAGENS.nome!.obrigatorio;
  if (!v.parentesco) e.parentesco = MENSAGENS.parentesco!.obrigatorio;
  const nascimento = dataDigitadaParaIso(v.nascimento);
  if (!v.nascimento) e.dataNascimento = MENSAGENS.dataNascimento!.obrigatorio;
  else if (!nascimento) e.dataNascimento = MENSAGENS.dataNascimento!.invalido;
  else if (diaNoFuturo(nascimento, hoje))
    e.dataNascimento = MENSAGENS.dataNascimento!.futura;
  if (v.cpf && somenteDigitos(v.cpf).length !== 11)
    e.cpf = MENSAGENS.cpf!.invalido;
  const tel = somenteDigitos(v.telefone);
  if (tel && tel.length < 10) e.telefone = MENSAGENS.telefone!.invalido;
  if (v.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email.trim()))
    e.email = MENSAGENS.email!.invalido;
  return e;
}

/** `000.000.000-00` enquanto digita. */
export function mascararCpf(texto: string): string {
  const d = somenteDigitos(texto).slice(0, 11);
  return [d.slice(0, 3), d.slice(3, 6), d.slice(6, 9)]
    .filter(Boolean)
    .join(".")
    .concat(d.length > 9 ? `-${d.slice(9)}` : "");
}

// ---------------------------------------------------------------- pedidos em aberto

export function PedidosDoTipo({
  tipo,
  pedidos,
  onMudou,
  descrever,
}: {
  readonly tipo: TipoDePedidoDoPortal;
  readonly pedidos: readonly PedidoAoRh[];
  readonly onMudou: () => void;
  readonly descrever: (p: PedidoAoRh) => string;
}) {
  const [cancelando, setCancelando] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const doTipo = pedidos.filter((p) => p.tipo === tipo);
  const abertos = doTipo.filter((p) => ABERTOS.includes(p.situacao));
  const recusado = doTipo.find((p) => p.situacao === "recusada");
  if (abertos.length === 0 && !recusado) return null;

  async function cancelar(id: string) {
    setCancelando(id);
    setErro(null);
    try {
      await cancelarMeuPedido(id);
      onMudou();
    } catch {
      setErro("Não foi possível cancelar agora. Tente de novo.");
    } finally {
      setCancelando(null);
    }
  }

  return (
    <div className="meus-dados__pedidos-tipo">
      {abertos.length > 0 ? (
        <ul className="portal-lista">
          {abertos.map((p) => (
            <li key={p.id} className="portal-lista__item">
              <div className="portal-lista__texto">
                <p className="portal-lista__titulo">{descrever(p)}</p>
                <p className="portal-lista__sub">
                  Pedido em {formatarDiaCivil(p.pedidoEm.slice(0, 10))}
                </p>
              </div>
              <StatusBadge variant="warning">
                {p.situacao === "aguardando_gestor"
                  ? "Aguardando o gestor"
                  : "Aguardando o RH"}
              </StatusBadge>
              <Button
                type="button"
                variant="subtle"
                disabled={cancelando === p.id}
                onClick={() => void cancelar(p.id)}
              >
                {cancelando === p.id ? "Cancelando…" : "Cancelar"}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {recusado && abertos.length === 0 ? (
        <p className="meus-dados__decisao meus-dados__decisao--recusada">
          <StatusBadge variant="danger">Recusado</StatusBadge>
          <span>
            Seu último pedido ({descrever(recusado)}) foi recusado
            {recusado.motivoRecusa ? `: ${recusado.motivoRecusa}` : "."}
          </span>
        </p>
      ) : null}
      {erro ? (
        <p className="meus-dados__erro" role="alert">
          {erro}
        </p>
      ) : null}
    </div>
  );
}

function Vazio({
  titulo,
  texto,
  acao,
}: {
  readonly titulo: string;
  readonly texto: string;
  readonly acao?: ReactNode;
}) {
  return (
    <div className="portal-vazio">
      <p className="portal-vazio__titulo">{titulo}</p>
      <p>{texto}</p>
      {acao}
    </div>
  );
}

function Pilulas({
  rotulo,
  opcoes,
  valor,
  onMudar,
  erro,
  idErro,
}: {
  readonly rotulo: string;
  readonly opcoes: readonly { valor: string; rotulo: string }[];
  readonly valor: string;
  readonly onMudar: (v: string) => void;
  readonly erro?: string | undefined;
  readonly idErro: string;
}) {
  const id = useId();
  return (
    <div className="meus-dados__campo">
      <p className="meus-dados__rotulo" id={id}>
        {rotulo} <span aria-hidden="true">*</span>
      </p>
      <div
        className="portal-pilulas meus-dados__pilulas"
        role="radiogroup"
        aria-labelledby={id}
        aria-required="true"
        {...(erro ? { "aria-describedby": idErro, "aria-invalid": true } : {})}
      >
        {opcoes.map((o) => (
          <button
            key={o.valor}
            type="button"
            role="radio"
            aria-checked={valor === o.valor}
            aria-pressed={valor === o.valor}
            className="portal-pilula"
            onClick={() => onMudar(o.valor)}
          >
            {o.rotulo}
          </button>
        ))}
      </div>
      {erro ? (
        <p id={idErro} className="meus-dados__erro-campo">
          {erro}
        </p>
      ) : null}
    </div>
  );
}

function Entrada({
  id,
  rotulo,
  valor,
  onMudar,
  erro,
  ajuda,
  obrigatorio = false,
  tipo = "text",
  modo,
  placeholder,
  sufixo,
  maximo,
}: {
  readonly id: string;
  readonly rotulo: string;
  readonly valor: string;
  readonly onMudar: (v: string) => void;
  readonly erro?: string | undefined;
  readonly ajuda?: string;
  readonly obrigatorio?: boolean;
  readonly tipo?: string;
  readonly modo?: "text" | "numeric" | "tel" | "email";
  readonly placeholder?: string;
  readonly sufixo?: string;
  /** Limite de caracteres do campo (R-149..R-151). */
  readonly maximo?: number;
}) {
  return (
    <FormField
      id={id}
      label={rotulo}
      required={obrigatorio}
      {...(erro ? { error: erro } : {})}
      {...(ajuda ? { help: ajuda } : {})}
    >
      {(c) => {
        const campo = (
          <input
            {...c}
            type={tipo}
            inputMode={modo}
            placeholder={placeholder}
            {...(maximo ? { maxLength: maximo } : {})}
            value={valor}
            onChange={(e) => onMudar(e.target.value)}
          />
        );
        return sufixo ? (
          <span className="meus-dados__com-sufixo">
            {campo}
            <span className="meus-dados__sufixo">{sufixo}</span>
          </span>
        ) : (
          campo
        );
      }}
    </FormField>
  );
}

function Enviado() {
  return (
    <p className="meus-dados__enviado" role="status">
      Enviado ao RH para aprovação. Você acompanha o pedido aqui.
    </p>
  );
}

// ---------------------------------------------------------------- dados bancários

export function AbaDadosBancarios({
  dados,
  pedidos,
  onMudou,
}: {
  readonly dados: DadosDoPortal;
  readonly pedidos: readonly PedidoAoRh[];
  readonly onMudou: () => void;
}) {
  const [aberta, setAberta] = useState(false);
  const [enviado, setEnviado] = useState(false);
  const contas = dados.contasBancarias;
  const acao = (
    <Button
      type="button"
      variant="secondary"
      onClick={() => {
        setEnviado(false);
        setAberta(true);
      }}
    >
      <IconeMais tamanho={16} />
      Adicionar conta
    </Button>
  );
  return (
    <Cartao
      titulo="Seus dados bancários"
      rotuloId="meus-dados-bancarios"
      acao={contas.length > 0 ? acao : undefined}
    >
      <p className="meus-dados__nota">
        A conta principal é a usada para o seu pagamento. Uma conta nova vale
        depois que o RH aprovar, e você recebe a resposta aqui. Para remover uma
        conta, fale com o RH.
      </p>
      {enviado ? <Enviado /> : null}
      <PedidosDoTipo
        tipo="conta_bancaria"
        pedidos={pedidos}
        onMudou={onMudou}
        descrever={(p) =>
          `${String(p.conteudo.banco ?? "Conta")} · ${ROTULO_DO_TIPO_DE_CONTA[String(p.conteudo.tipo)] ?? ""}`
        }
      />
      {contas.length === 0 ? (
        <Vazio
          titulo="Nenhuma conta cadastrada"
          texto="Cadastre a conta em que você quer receber o salário."
          acao={acao}
        />
      ) : (
        <ul className="portal-lista">
          {contas.map((c) => (
            <li key={c.id} className="portal-lista__item">
              <span className="portal-icone-quadro" aria-hidden="true">
                <IconeBanco tamanho={20} />
              </span>
              <div className="portal-lista__texto">
                <p className="portal-lista__titulo">
                  {c.banco}{" "}
                  {c.principal ? (
                    <StatusBadge variant="success">Principal</StatusBadge>
                  ) : null}
                </p>
                <p className="portal-lista__sub">
                  {[
                    `Conta ${ROTULO_DO_TIPO_DE_CONTA[c.tipo]?.toLowerCase() ?? c.tipo}`,
                    `Agência ${c.agencia}`,
                    `Conta ${c.conta}`,
                    c.pix ? `PIX ${c.pix}` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
      <GavetaDeConta
        aberta={aberta}
        semContas={contas.length === 0}
        onFechar={() => setAberta(false)}
        onEnviado={() => {
          setAberta(false);
          setEnviado(true);
          onMudou();
        }}
      />
    </Cartao>
  );
}

function GavetaDeConta({
  aberta,
  semContas,
  onFechar,
  onEnviado,
}: {
  readonly aberta: boolean;
  readonly semContas: boolean;
  readonly onFechar: () => void;
  readonly onEnviado: () => void;
}) {
  const id = useId();
  const vazio = {
    banco: "",
    tipo: "corrente",
    agencia: "",
    conta: "",
    pix: "",
  };
  const [v, setV] = useState(vazio);
  const [principal, setPrincipal] = useState(true);
  const [erros, setErros] = useState<Erros>({});
  const [enviando, setEnviando] = useState(false);
  const [falha, setFalha] = useState<string | null>(null);
  const mudar = (campo: keyof typeof vazio, valor: string) => {
    setV((a) => ({ ...a, [campo]: valor }));
    setErros((e) => ({ ...e, [campo]: undefined }));
  };
  const alterado = JSON.stringify(v) !== JSON.stringify(vazio);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const locais = conferirConta(v);
    setErros(locais);
    setFalha(null);
    if (Object.keys(locais).length > 0) return;
    setEnviando(true);
    try {
      await fazerPedido("conta_bancaria", {
        banco: v.banco.trim(),
        tipo: v.tipo,
        agencia: v.agencia.trim(),
        conta: v.conta.trim(),
        ...(v.pix.trim() ? { pix: v.pix.trim() } : {}),
        principal,
      });
      setV(vazio);
      onEnviado();
    } catch (x) {
      const porCampo = errosDoServidor(x);
      if (porCampo) setErros(porCampo);
      else setFalha("Não foi possível enviar agora. Tente de novo.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Sheet
      aberto={aberta}
      titulo="Adicionar conta"
      descricao="A conta vale depois que o RH aprovar. Você acompanha o pedido aqui."
      onFechar={onFechar}
      bloqueado={enviando}
      alterado={alterado}
      rodape={
        <>
          <Button type="button" variant="secondary" onClick={onFechar}>
            Cancelar
          </Button>
          <Button type="submit" form={`${id}-form`} disabled={enviando}>
            {enviando ? "Enviando…" : "Adicionar conta"}
          </Button>
        </>
      }
    >
      <form
        id={`${id}-form`}
        className="meus-dados__form"
        onSubmit={(e) => void enviar(e)}
        noValidate
      >
        <Entrada
          id={`${id}-banco`}
          rotulo="Banco"
          obrigatorio
          valor={v.banco}
          onMudar={(x) => mudar("banco", x)}
          erro={erros.banco}
          placeholder="Ex.: nome ou código do banco"
          maximo={80}
        />
        <Pilulas
          rotulo="Tipo de conta"
          opcoes={Object.entries(ROTULO_DO_TIPO_DE_CONTA).map(
            ([valor, rotulo]) => ({ valor, rotulo }),
          )}
          valor={v.tipo}
          onMudar={(x) => mudar("tipo", x)}
          erro={erros.tipo}
          idErro={`${id}-tipo-erro`}
        />
        <Entrada
          id={`${id}-agencia`}
          rotulo="Agência"
          obrigatorio
          modo="numeric"
          valor={v.agencia}
          onMudar={(x) => mudar("agencia", x)}
          erro={erros.agencia}
          placeholder="0000"
          maximo={8}
        />
        <Entrada
          id={`${id}-conta`}
          rotulo="Conta com dígito"
          obrigatorio
          modo="numeric"
          maximo={22}
          valor={v.conta}
          onMudar={(x) => mudar("conta", x)}
          erro={erros.conta}
          placeholder="00000-0"
        />
        <Entrada
          id={`${id}-pix`}
          rotulo="Chave PIX (opcional)"
          valor={v.pix}
          onMudar={(x) => mudar("pix", x)}
          erro={erros.pix}
          placeholder="CPF, e-mail, telefone ou chave aleatória"
          maximo={140}
        />
        <label className="meus-dados__marcar">
          <input
            type="checkbox"
            checked={principal}
            onChange={(e) => setPrincipal(e.target.checked)}
          />
          {semContas
            ? "Esta é a sua conta principal (a do salário)"
            : "Usar como conta principal (a do salário)"}
        </label>
        {falha ? (
          <p className="meus-dados__erro" role="alert">
            {falha}
          </p>
        ) : null}
      </form>
    </Sheet>
  );
}

// ---------------------------------------------------------------- dados acadêmicos

export function AbaDadosAcademicos({
  dados,
  pedidos,
  onMudou,
  formAberto: formInicial = false,
}: {
  readonly dados: DadosDoPortal;
  readonly pedidos: readonly PedidoAoRh[];
  readonly onMudou: () => void;
  readonly formAberto?: boolean;
}) {
  const [aberto, setAberto] = useState(formInicial);
  const [enviado, setEnviado] = useState(false);
  const formacoes = dados.formacoes;
  const acao = aberto ? undefined : (
    <Button
      type="button"
      variant="secondary"
      onClick={() => {
        setEnviado(false);
        setAberto(true);
      }}
    >
      <IconeMais tamanho={16} />
      Adicionar formação
    </Button>
  );
  return (
    <Cartao
      titulo="Sua formação"
      rotuloId="meus-dados-academicos"
      acao={formacoes.length > 0 ? acao : undefined}
    >
      <p className="meus-dados__nota">
        Graduação, pós e cursos complementares. O que você cadastrar aqui
        aparece para o RH da empresa depois da aprovação.
      </p>
      {enviado ? <Enviado /> : null}
      {aberto ? (
        <FormularioDeFormacao
          onDescartar={() => setAberto(false)}
          onEnviado={() => {
            setAberto(false);
            setEnviado(true);
            onMudou();
          }}
        />
      ) : null}
      <PedidosDoTipo
        tipo="formacao"
        pedidos={pedidos}
        onMudou={onMudou}
        descrever={(p) =>
          `${rotuloDaFormacao(String(p.conteudo.tipo))} · ${String(p.conteudo.curso ?? "")}`
        }
      />
      {formacoes.length === 0 && !aberto ? (
        <Vazio
          titulo="Nenhuma formação cadastrada"
          texto="Adicione sua graduação, pós ou cursos complementares e anexe os certificados. O RH da empresa vê o que você cadastrar."
          acao={acao}
        />
      ) : (
        <ul className="portal-lista">
          {formacoes.map((f) => (
            <li key={f.id} className="portal-lista__item">
              <span className="portal-icone-quadro" aria-hidden="true">
                <IconeFormacao tamanho={20} />
              </span>
              <div className="portal-lista__texto">
                <p className="portal-lista__titulo">{f.curso}</p>
                <p className="portal-lista__sub">
                  {[
                    rotuloDaFormacao(f.tipo),
                    f.instituicao,
                    f.cargaHoraria
                      ? plural(f.cargaHoraria, "hora", "horas")
                      : null,
                    f.conclusao
                      ? `concluída em ${formatarDiaCivil(f.conclusao)}`
                      : "cursando",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Cartao>
  );
}

function FormularioDeFormacao({
  onDescartar,
  onEnviado,
}: {
  readonly onDescartar: () => void;
  readonly onEnviado: () => void;
}) {
  const id = useId();
  const [v, setV] = useState({
    tipo: "",
    instituicao: "",
    curso: "",
    cargaHoraria: "",
    inicio: "",
    conclusao: "",
  });
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [erros, setErros] = useState<Erros>({});
  const [enviando, setEnviando] = useState(false);
  const [falha, setFalha] = useState<string | null>(null);
  const mudar = (campo: keyof typeof v, valor: string) => {
    setV((a) => ({ ...a, [campo]: valor }));
    setErros((e) => ({ ...e, [campo]: undefined }));
  };

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const locais = conferirFormacao(v);
    if (arquivo && !/\.(pdf|jpe?g|png)$/i.test(arquivo.name)) {
      locais.certificado = "O certificado precisa ser PDF, JPG ou PNG.";
    } else if (arquivo && arquivo.size > 10 * 1024 * 1024) {
      locais.certificado = "O certificado pode ter até 10 MB.";
    }
    setErros(locais);
    setFalha(null);
    if (Object.keys(locais).length > 0) return;
    setEnviando(true);
    try {
      let documentoId: string | undefined;
      if (arquivo) {
        const doc = await anexarDocumento({
          categoria: "diploma_certificado",
          nome: v.curso.trim().slice(0, 60),
          arquivo,
        });
        documentoId = doc.id;
      }
      const ini = v.inicio ? dataDigitadaParaIso(v.inicio) : null;
      const fim = v.conclusao ? dataDigitadaParaIso(v.conclusao) : null;
      await fazerPedido(
        "formacao",
        {
          tipo: v.tipo,
          instituicao: v.instituicao.trim(),
          curso: v.curso.trim(),
          ...(v.cargaHoraria ? { cargaHoraria: Number(v.cargaHoraria) } : {}),
          ...(ini ? { inicio: ini } : {}),
          ...(fim ? { conclusao: fim } : {}),
        },
        documentoId,
      );
      onEnviado();
    } catch (x) {
      const porCampo = errosDoServidor(x);
      if (porCampo) setErros(porCampo);
      else
        setFalha(
          "Não foi possível enviar agora. Confira o certificado e tente de novo.",
        );
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form
      className="meus-dados__form meus-dados__form--embutido meus-dados__form--linhas"
      aria-labelledby={`${id}-titulo`}
      onSubmit={(e) => void enviar(e)}
      noValidate
    >
      <div className="meus-dados__form-topo">
        <div>
          <h3 id={`${id}-titulo`} className="meus-dados__form-titulo">
            Nova formação
          </h3>
          <p className="meus-dados__nota">
            Preencha os dados do curso e anexe o certificado.
          </p>
        </div>
        <Button type="button" variant="subtle" onClick={onDescartar}>
          Descartar
        </Button>
      </div>
      <FormField
        id={`${id}-tipo`}
        label="Tipo"
        required
        {...(erros.tipo ? { error: erros.tipo } : {})}
      >
        {(c) => (
          <ListaDeEscolha
            id={c.id}
            opcoes={TIPOS_DE_FORMACAO}
            valor={v.tipo}
            vazio="Selecione o tipo"
            aria-label="Tipo"
            {...(c["aria-describedby"]
              ? { "aria-describedby": c["aria-describedby"] }
              : {})}
            {...(c["aria-invalid"] ? { "aria-invalid": true } : {})}
            onMudar={(x) => mudar("tipo", x)}
          />
        )}
      </FormField>
      <Entrada
        id={`${id}-instituicao`}
        rotulo="Instituição"
        obrigatorio
        valor={v.instituicao}
        onMudar={(x) => mudar("instituicao", x)}
        erro={erros.instituicao}
        placeholder="Ex.: nome da universidade ou escola"
        maximo={150}
      />
      <Entrada
        id={`${id}-curso`}
        rotulo="Curso"
        obrigatorio
        valor={v.curso}
        onMudar={(x) => mudar("curso", x)}
        erro={erros.curso}
        placeholder="Ex.: Administração"
        maximo={150}
      />
      <Entrada
        id={`${id}-carga`}
        rotulo="Carga horária"
        modo="numeric"
        sufixo="horas"
        placeholder="0"
        valor={v.cargaHoraria}
        onMudar={(x) => mudar("cargaHoraria", x.replace(/\D/g, "").slice(0, 5))}
        erro={erros.cargaHoraria}
      />
      <div className="meus-dados__duas">
        <Entrada
          id={`${id}-inicio`}
          rotulo="Início"
          modo="numeric"
          placeholder="dd/mm/aaaa"
          valor={v.inicio}
          onMudar={(x) => mudar("inicio", mascararDataDigitada(x))}
          erro={erros.inicio}
        />
        <Entrada
          id={`${id}-conclusao`}
          rotulo="Conclusão"
          modo="numeric"
          placeholder="dd/mm/aaaa"
          ajuda="Conclusão vazia se ainda estiver cursando."
          valor={v.conclusao}
          onMudar={(x) => mudar("conclusao", mascararDataDigitada(x))}
          erro={erros.conclusao}
        />
      </div>
      <FormField
        id={`${id}-certificado`}
        label="Certificado"
        help="Diploma ou certificado. PDF, JPG ou PNG."
        {...(erros.certificado ? { error: erros.certificado } : {})}
      >
        {(c) => (
          <input
            {...c}
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
            onChange={(e) => {
              setArquivo(e.target.files?.[0] ?? null);
              setErros((x) => ({ ...x, certificado: undefined }));
            }}
          />
        )}
      </FormField>
      {falha ? (
        <p className="meus-dados__erro" role="alert">
          {falha}
        </p>
      ) : null}
      <div className="meus-dados__form-acoes">
        <Button type="submit" disabled={enviando}>
          {enviando ? "Enviando…" : "Enviar para aprovação"}
        </Button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------- dependentes

export function AbaDependentes({
  dados,
  pedidos,
  onMudou,
}: {
  readonly dados: DadosDoPortal;
  readonly pedidos: readonly PedidoAoRh[];
  readonly onMudou: () => void;
}) {
  const [aberta, setAberta] = useState(false);
  const [enviado, setEnviado] = useState(false);
  const deps = dados.dependentes;
  const acao = (
    <Button
      type="button"
      variant="secondary"
      onClick={() => {
        setEnviado(false);
        setAberta(true);
      }}
    >
      <IconeMais tamanho={16} />
      Adicionar dependente
    </Button>
  );
  return (
    <Cartao
      titulo="Seus dependentes"
      rotuloId="meus-dados-dependentes"
      acao={deps.length > 0 ? acao : undefined}
    >
      <p className="meus-dados__nota">
        Usados pelo RH em benefícios como plano de saúde. Um dependente novo
        entra depois que o RH aprovar. Para remover alguém, fale com o RH.
      </p>
      {enviado ? <Enviado /> : null}
      <PedidosDoTipo
        tipo="dependente"
        pedidos={pedidos}
        onMudou={onMudou}
        descrever={(p) => String(p.conteudo.nome ?? "Dependente")}
      />
      {deps.length === 0 ? (
        <Vazio
          titulo="Nenhum dependente cadastrado"
          texto="Adicione filhos ou cônjuge para o RH incluir nos seus benefícios."
          acao={acao}
        />
      ) : (
        <ul className="portal-lista">
          {deps.map((dep) => (
            <li key={dep.id} className="portal-lista__item">
              <span className="portal-avatar" aria-hidden="true">
                {iniciais(dep.nome)}
              </span>
              <div className="portal-lista__texto">
                <p className="portal-lista__titulo">{dep.nome}</p>
                <p className="portal-lista__sub">
                  {[
                    ROTULO_DO_PARENTESCO[dep.parentesco] ?? dep.parentesco,
                    dep.dataNascimento
                      ? `nascimento em ${formatarDiaCivil(dep.dataNascimento)}`
                      : null,
                    dep.cpf ? `CPF ${formatarCpf(dep.cpf)}` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
      <GavetaDeDependente
        aberta={aberta}
        onFechar={() => setAberta(false)}
        onEnviado={() => {
          setAberta(false);
          setEnviado(true);
          onMudou();
        }}
      />
    </Cartao>
  );
}

function GavetaDeDependente({
  aberta,
  onFechar,
  onEnviado,
}: {
  readonly aberta: boolean;
  readonly onFechar: () => void;
  readonly onEnviado: () => void;
}) {
  const id = useId();
  const vazio = {
    nome: "",
    parentesco: "",
    nascimento: "",
    cpf: "",
    telefone: "",
    email: "",
  };
  const [v, setV] = useState(vazio);
  const [erros, setErros] = useState<Erros>({});
  const [enviando, setEnviando] = useState(false);
  const [falha, setFalha] = useState<string | null>(null);
  const mudar = (campo: keyof typeof vazio, valor: string) => {
    setV((a) => ({ ...a, [campo]: valor }));
    setErros((e) => ({
      ...e,
      [campo === "nascimento" ? "dataNascimento" : campo]: undefined,
    }));
  };
  const alterado = JSON.stringify(v) !== JSON.stringify(vazio);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const locais = conferirDependente(v);
    setErros(locais);
    setFalha(null);
    if (Object.keys(locais).length > 0) return;
    setEnviando(true);
    try {
      const tel = somenteDigitos(v.telefone);
      await fazerPedido("dependente", {
        nome: v.nome.trim(),
        parentesco: v.parentesco,
        dataNascimento: dataDigitadaParaIso(v.nascimento),
        ...(v.cpf ? { cpf: somenteDigitos(v.cpf) } : {}),
        ...(tel ? { telefone: tel } : {}),
        ...(v.email.trim() ? { email: v.email.trim() } : {}),
      });
      setV(vazio);
      onEnviado();
    } catch (x) {
      const porCampo = errosDoServidor(x);
      if (porCampo) setErros(porCampo);
      else setFalha("Não foi possível enviar agora. Tente de novo.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Sheet
      aberto={aberta}
      titulo="Adicionar dependente"
      descricao="Informe os dados do seu dependente. O RH confere, aprova e decide em quais benefícios incluir."
      onFechar={onFechar}
      bloqueado={enviando}
      alterado={alterado}
      rodape={
        <>
          <Button type="button" variant="secondary" onClick={onFechar}>
            Cancelar
          </Button>
          <Button type="submit" form={`${id}-form`} disabled={enviando}>
            {enviando ? "Enviando…" : "Adicionar dependente"}
          </Button>
        </>
      }
    >
      <form
        id={`${id}-form`}
        className="meus-dados__form"
        onSubmit={(e) => void enviar(e)}
        noValidate
      >
        <Entrada
          id={`${id}-nome`}
          rotulo="Nome completo"
          obrigatorio
          valor={v.nome}
          onMudar={(x) => mudar("nome", x)}
          erro={erros.nome}
          maximo={150}
        />
        <Pilulas
          rotulo="Parentesco"
          opcoes={PARENTESCOS}
          valor={v.parentesco}
          onMudar={(x) => mudar("parentesco", x)}
          erro={erros.parentesco}
          idErro={`${id}-parentesco-erro`}
        />
        <Entrada
          id={`${id}-nascimento`}
          rotulo="Data de nascimento"
          obrigatorio
          modo="numeric"
          placeholder="dd/mm/aaaa"
          valor={v.nascimento}
          onMudar={(x) => mudar("nascimento", mascararDataDigitada(x))}
          erro={erros.dataNascimento}
        />
        <Entrada
          id={`${id}-cpf`}
          rotulo="CPF (opcional)"
          modo="numeric"
          placeholder="000.000.000-00"
          valor={v.cpf}
          onMudar={(x) => mudar("cpf", mascararCpf(x))}
          erro={erros.cpf}
        />
        <fieldset className="meus-dados__grupo">
          <legend>Contato</legend>
          <p className="meus-dados__nota">
            Opcional. Útil para dependentes adultos.
          </p>
          <Entrada
            id={`${id}-telefone`}
            rotulo="Telefone"
            tipo="tel"
            modo="tel"
            placeholder="(00) 00000-0000"
            valor={v.telefone}
            onMudar={(x) => mudar("telefone", mascararTelefone(x))}
            erro={erros.telefone}
          />
          <Entrada
            id={`${id}-email`}
            rotulo="E-mail"
            tipo="email"
            modo="email"
            placeholder="email@exemplo.com"
            valor={v.email}
            onMudar={(x) => mudar("email", x)}
            erro={erros.email}
          />
        </fieldset>
        {falha ? (
          <p className="meus-dados__erro" role="alert">
            {falha}
          </p>
        ) : null}
      </form>
    </Sheet>
  );
}

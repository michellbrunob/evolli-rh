/**
 * T221 — Administração do Sistema, só do `master_tecnico` (o menu e a rota
 * somem para os demais; o servidor recusa com 403 todas as rotas).
 *
 * Padrão de página longa de configuração (docs/DESIGN-SYSTEM-EVOLLI.md):
 * `PaginaComSecoes` (menu de seções), linhas de formulário (rótulo e ajuda à
 * esquerda, campo à direita), rodapé fixo com o estado, Cancelar e Salvar, e
 * a guarda de edição não salva (`useEdicaoEmAndamento`). Cada seção tem a
 * própria rota (`#/sistema/<secao>`), que abre a página já nela.
 *
 * Seções: Integrações (todas "Em desenvolvimento"), E-mail (configuração,
 * estado e envio de teste), Armazenamento e Operação (estado pelos NOMES das
 * variáveis) e Contas internas (só leitura). Nada aqui finge funcionar: o
 * que não existe aparece como "Em desenvolvimento" e nenhum botão salva ou
 * testa sem executar a ação de verdade. A senha do SMTP só se escreve.
 */
import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  servicoDoSistemaDoServidor,
  type AndamentoDoTeste,
  type Antivirus,
  type Armazenamento,
  type ContaInterna,
  type EstadoDoEmail,
  type EstadoDoServico,
  type Integracao,
  type Operacao,
  type SegurancaSmtp,
  type ServicoDoSistema,
  type VariavelDeAmbiente,
} from "../../api/sistemaClient";
import { ApiError } from "../../api/colaboradoresClient";
import { useEdicaoEmAndamento } from "../../app/edicoesPendentes";
import { Button, FormActions, PageHeader, StatusBadge } from "../../components";
import { Dialog } from "../../ui";
import { GarantirAvisos, useAvisar } from "../../ui/avisos";
import type { StatusVariant } from "../../components";
import {
  PaginaComSecoes,
  type SecaoDaPagina,
} from "../../components/PaginaComSecoes";
import { plural } from "../../format/plural";
import { formatarInstante } from "../../format/data";
import {
  IconeAviso,
  IconeCadeado,
  IconeConta,
  IconeEmail,
  IconeEnviar,
  IconeEstrutura,
  IconeLink,
  IconeStatus,
  IconeSuporte,
} from "../../ui/icones";
import { ErroDoSuporte, type ContatoDoSuporte } from "../../api/suporteClient";
import "../configuracoes/MeuPerfilScreen.css";
import "./AdministracaoDoSistema.css";
import { Esqueleto } from "../../ui/movimento";

export const ADMINISTRACAO_TITULO_ID = "administracao-sistema-titulo";

export type SecaoDaAdministracao =
  | "integracoes"
  | "email"
  | "armazenamento"
  | "antivirus"
  | "operacao"
  | "contas-internas";

const PREFIXO = "sistema";

const SECOES: readonly SecaoDaPagina[] = [
  { id: "integracoes", rotulo: "Integrações", Icone: IconeLink },
  { id: "email", rotulo: "E-mail", Icone: IconeEmail },
  { id: "teste", rotulo: "Teste de e-mail", Icone: IconeEnviar },
  { id: "armazenamento", rotulo: "Armazenamento", Icone: IconeEstrutura },
  { id: "antivirus", rotulo: "Antivírus", Icone: IconeCadeado },
  { id: "suporte", rotulo: "Suporte", Icone: IconeSuporte },
  { id: "operacao", rotulo: "Operação", Icone: IconeStatus },
  { id: "contas-internas", rotulo: "Contas internas", Icone: IconeConta },
];

export function rotaDaSecao(s: SecaoDaAdministracao): string {
  return `#/sistema/${s}`;
}

/** "30/11/2026 às 09:00" (formatador central). */
const dataHora = (iso: string) => formatarInstante(iso);
/** "30/11". */
const diaMes = (iso: string) => formatarInstante(iso).slice(0, 5);

const ROTULO_DO_SERVICO: Record<EstadoDoServico, [string, StatusVariant]> = {
  ok: ["Funcionando", "success"],
  falha: ["Com falha", "danger"],
  configurado: ["Configurado", "success"],
  nao_configurado: ["Não configurado", "warning"],
  memoria: ["Em memória (só teste)", "warning"],
  falso: ["Simulado (só teste)", "warning"],
  desabilitado: ["Desligado", "danger"],
};

function Estado({ valor }: { readonly valor: EstadoDoServico }) {
  const [rotulo, tom] = ROTULO_DO_SERVICO[valor];
  return <StatusBadge variant={tom}>{rotulo}</StatusBadge>;
}

/** Linha de leitura: rótulo à esquerda, valor à direita. */
function Linha({
  rotulo,
  children,
}: {
  readonly rotulo: string;
  readonly children: ReactNode;
}) {
  return (
    <div className="configuracoes__linha configuracoes__dado">
      <dt>{rotulo}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** Linha de formulário: rótulo e ajuda à esquerda, campo à direita. */
function Campo({
  id,
  rotulo,
  ajuda,
  children,
}: {
  readonly id: string;
  readonly rotulo: string;
  readonly ajuda?: string;
  readonly children: ReactNode;
}) {
  return (
    <div className="configuracoes__linha configuracoes__linha--campo evolli-field">
      <div className="configuracoes__rotulo">
        <label className="configuracoes__rotulo-texto" htmlFor={id}>
          {rotulo}
        </label>
        {ajuda ? (
          <p className="configuracoes__ajuda" id={`${id}-ajuda`}>
            {ajuda}
          </p>
        ) : null}
      </div>
      <div className="configuracoes__valor">{children}</div>
    </div>
  );
}

function Variaveis({
  lista,
}: {
  readonly lista: readonly VariavelDeAmbiente[];
}) {
  return (
    <dl className="configuracoes__dados">
      {lista.map((v) => (
        <Linha key={v.nome} rotulo={v.nome}>
          <StatusBadge variant={v.presente ? "success" : "neutral"}>
            {v.presente ? "Presente" : "Ausente"}
          </StatusBadge>
        </Linha>
      ))}
    </dl>
  );
}

function Falha({
  texto,
  onTentar,
}: {
  readonly texto: string;
  readonly onTentar: () => void;
}) {
  return (
    <div className="configuracoes__falha" role="alert">
      <p className="configuracoes__falha-texto">{texto}</p>
      <Button variant="secondary" onClick={onTentar}>
        Tentar de novo
      </Button>
    </div>
  );
}

function Carregando() {
  return <Esqueleto rotulo="Carregando…" linhas={3} compacto />;
}

/** Carrega uma leitura da seção, com estado de carregando e de falha. */
function useLeitura<T>(ler: () => Promise<T>) {
  const [valor, setValor] = useState<T | null>(null);
  const [falhou, setFalhou] = useState(false);
  const carregar = useCallback(() => {
    setFalhou(false);
    ler()
      .then(setValor)
      .catch(() => setFalhou(true));
  }, [ler]);
  useEffect(carregar, [carregar]);
  return { valor, setValor, falhou, carregar };
}

/** Uma seção da página: título focável (o menu leva o foco a ele). */
function Secao({
  id,
  titulo,
  texto,
  children,
}: {
  readonly id: string;
  readonly titulo: string;
  readonly texto: string;
  readonly children: ReactNode;
}) {
  return (
    <section
      id={`${PREFIXO}-${id}`}
      className="configuracoes__secao"
      aria-labelledby={`${PREFIXO}-${id}-titulo`}
    >
      <h2
        id={`${PREFIXO}-${id}-titulo`}
        className="configuracoes__titulo"
        tabIndex={-1}
      >
        {titulo}
      </h2>
      <p className="configuracoes__secao-texto">{texto}</p>
      {children}
    </section>
  );
}

// ---------------------------------------------------------------------------
// E-mail: o formulário (o estado fica na página, para o rodapé fixo)

interface FormularioDoEmail {
  host: string;
  porta: string;
  seguranca: SegurancaSmtp;
  usuario: string;
  senha: string;
  removerSenha: boolean;
  remetenteNome: string;
  remetenteEndereco: string;
  urlDoSistema: string;
  destinos: string;
  limite24h: string;
}

function formularioDe(e: EstadoDoEmail): FormularioDoEmail {
  const t = e.tela;
  return {
    host: t?.host ?? "",
    porta: t?.porta ? String(t.porta) : "",
    seguranca: t?.seguranca ?? "starttls",
    usuario: t?.usuario ?? "",
    senha: "",
    removerSenha: false,
    remetenteNome: t?.remetenteNome ?? "",
    remetenteEndereco: t?.remetenteEndereco ?? "",
    urlDoSistema: t?.urlDoSistema ?? "",
    destinos: (t?.destinosPermitidos ?? []).join("\n"),
    limite24h: t?.limite24h ? String(t.limite24h) : "",
  };
}

const ROTULO_DO_CAMPO: Record<string, string> = {
  host: "Servidor",
  porta: "Porta",
  seguranca: "Segurança",
  usuario: "Usuário",
  senha: "Senha",
  remetenteNome: "Nome do remetente",
  remetenteEndereco: "Endereço do remetente",
  urlDoSistema: "Endereço do sistema",
  destinosPermitidos: "Lista permitida",
  limite24h: "Limite em 24 horas",
  destinatario: "Destinatário",
};

const SITUACAO_DO_TESTE: Record<AndamentoDoTeste["situacao"], string> = {
  pendente: "Na fila, aguardando o envio.",
  enviando: "Enviando…",
  enviado: "Enviado. Confira a caixa de entrada.",
  falhou: "Não foi enviado depois de várias tentativas.",
  bloqueado_teste:
    "Bloqueado pelo modo de teste: o destino não está na lista permitida.",
  expirado: "Não foi enviado a tempo.",
};

function useFormularioDoEmail(servico: ServicoDoSistema) {
  const ler = useCallback(() => servico.email(), [servico]);
  const leitura = useLeitura<EstadoDoEmail>(ler);
  const { valor: estado, setValor } = leitura;
  const [form, setForm] = useState<FormularioDoEmail | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const avisar = useAvisar();

  useEffect(() => {
    if (estado && form === null) setForm(formularioDe(estado));
  }, [estado, form]);

  const original = estado ? formularioDe(estado) : null;
  const alterado =
    form !== null &&
    original !== null &&
    JSON.stringify(original) !== JSON.stringify(form);

  const mudar = (x: Partial<FormularioDoEmail>) => {
    setForm((f) => (f ? { ...f, ...x } : f));
    setErro(null);
  };

  const cancelar = () => {
    if (original) setForm(original);
    setErro(null);
  };

  async function salvar() {
    if (!form) return;
    setSalvando(true);
    setErro(null);
    try {
      const novo = await servico.salvarEmail({
        host: form.host.trim(),
        porta: form.porta.trim() === "" ? null : Number(form.porta),
        seguranca: form.seguranca,
        usuario: form.usuario.trim(),
        senha: form.senha,
        removerSenha: form.removerSenha,
        remetenteNome: form.remetenteNome.trim(),
        remetenteEndereco: form.remetenteEndereco.trim(),
        urlDoSistema: form.urlDoSistema.trim(),
        destinosPermitidos: form.destinos
          .split(/[\s,;]+/)
          .map((x) => x.trim())
          .filter(Boolean),
        limite24h: form.limite24h.trim() === "" ? null : Number(form.limite24h),
      });
      setValor(novo);
      setForm(formularioDe(novo));
      avisar("Configuração salva.");
    } catch (e) {
      if (e instanceof ApiError && e.codigo === "chave_de_segredos_ausente") {
        setErro(
          "A senha não foi gravada: falta a chave EVOLLI_CHAVE_SEGREDOS no servidor.",
        );
      } else if (e instanceof ApiError && e.erros?.length) {
        const nomes = [
          ...new Set(e.erros.map((x) => ROTULO_DO_CAMPO[x.campo] ?? x.campo)),
        ];
        setErro(`Confira: ${nomes.join(", ")}.`);
      } else {
        setErro("Não foi possível salvar. Tente de novo.");
      }
    } finally {
      setSalvando(false);
      // A senha digitada nunca fica no estado depois da tentativa.
      setForm((f) => (f ? { ...f, senha: "" } : f));
    }
  }

  return {
    ...leitura,
    form,
    mudar,
    alterado,
    salvando,
    erro,
    salvar,
    cancelar,
  };
}

type FormularioEmUso = ReturnType<typeof useFormularioDoEmail>;

function SecaoEmail({ f }: { readonly f: FormularioEmUso }) {
  const base = useId();
  const id = (s: string) => `${base}-${s}`;
  const { valor: estado, form } = f;
  let corpo: ReactNode;
  if (f.falhou) {
    corpo = (
      <Falha
        texto="Não foi possível carregar o e-mail."
        onTentar={f.carregar}
      />
    );
  } else if (!estado || !form) {
    corpo = <Carregando />;
  } else {
    const origem =
      estado.origem === "tela"
        ? "Configuração desta tela"
        : estado.origem === "ambiente"
          ? "Variáveis de ambiente do servidor"
          : "Nenhuma";
    corpo = (
      <>
        <dl className="configuracoes__dados">
          <Linha rotulo="Envio">
            <StatusBadge variant={estado.configurado ? "success" : "warning"}>
              {estado.configurado ? "Configurado" : "Não configurado"}
            </StatusBadge>
            {!estado.configurado && estado.faltas.length > 0 ? (
              <p className="configuracoes__ajuda">
                {`Falta: ${estado.faltas.map((x) => ROTULO_DO_CAMPO[x] ?? x).join(", ")}. Enquanto isso, os e-mails ficam pendentes.`}
              </p>
            ) : null}
          </Linha>
          <Linha rotulo="Origem">{origem}</Linha>
          <Linha rotulo="Modo de teste">
            {estado.modoTeste
              ? "Ligado: só a lista permitida recebe."
              : "Desligado (produção)."}
          </Linha>
          <Linha rotulo="Uso nas últimas 24 horas">
            {`${estado.usados24h} de ${plural(estado.limite24h, "e-mail", "e-mails")}`}
          </Linha>
          <Linha rotulo="Na fila">
            {plural(estado.pendentes, "e-mail pendente", "e-mails pendentes")}
          </Linha>
          <Linha rotulo="Nas últimas 24 horas">
            {`${plural(estado.falhas24h, "falha", "falhas")} · ${plural(estado.bloqueados24h, "bloqueado", "bloqueados")} pelo modo de teste`}
          </Linha>
        </dl>
        <form
          className="configuracoes__formulario"
          aria-label="Servidor de e-mail"
          onSubmit={(e) => {
            e.preventDefault();
            if (f.alterado) void f.salvar();
          }}
        >
          <Campo
            id={id("host")}
            rotulo="Servidor"
            ajuda="Ex.: smtp.seuprovedor.com.br. Vazio: valem as variáveis de ambiente."
          >
            <input
              id={id("host")}
              value={form.host}
              maxLength={255}
              autoComplete="off"
              onChange={(e) => f.mudar({ host: e.target.value })}
            />
          </Campo>
          <Campo id={id("porta")} rotulo="Porta">
            <input
              id={id("porta")}
              inputMode="numeric"
              value={form.porta}
              maxLength={5}
              onChange={(e) =>
                f.mudar({ porta: e.target.value.replace(/\D/g, "") })
              }
            />
          </Campo>
          <Campo
            id={id("seguranca")}
            rotulo="Segurança"
            ajuda="SSL/TLS direto (porta 465) ou STARTTLS (porta 587)."
          >
            <select
              id={id("seguranca")}
              value={form.seguranca}
              onChange={(e) =>
                f.mudar({ seguranca: e.target.value as SegurancaSmtp })
              }
            >
              <option value="ssl">SSL/TLS</option>
              <option value="starttls">STARTTLS</option>
              <option value="nenhuma">Sem criptografia</option>
            </select>
          </Campo>
          <Campo id={id("usuario")} rotulo="Usuário">
            <input
              id={id("usuario")}
              value={form.usuario}
              maxLength={255}
              autoComplete="off"
              onChange={(e) => f.mudar({ usuario: e.target.value })}
            />
          </Campo>
          <Campo
            id={id("senha")}
            rotulo="Senha"
            ajuda={
              !estado.chaveDeSegredos
                ? "A senha não pode ser gravada: falta a chave EVOLLI_CHAVE_SEGREDOS no servidor."
                : estado.tela?.senhaDefinidaEm
                  ? `Definida em ${diaMes(estado.tela.senhaDefinidaEm)}. Ela nunca é mostrada; digite só para trocar.`
                  : "Nunca é mostrada depois de gravada."
            }
          >
            <input
              id={id("senha")}
              type="password"
              autoComplete="new-password"
              value={form.senha}
              maxLength={512}
              disabled={!estado.chaveDeSegredos || form.removerSenha}
              aria-describedby={`${id("senha")}-ajuda`}
              onChange={(e) => f.mudar({ senha: e.target.value })}
            />
            {estado.tela?.senhaDefinida ? (
              <label className="configuracoes__ajuda">
                <input
                  type="checkbox"
                  checked={form.removerSenha}
                  onChange={(e) =>
                    f.mudar({ removerSenha: e.target.checked, senha: "" })
                  }
                />{" "}
                Remover a senha gravada
              </label>
            ) : null}
          </Campo>
          <Campo id={id("remetente-nome")} rotulo="Nome do remetente">
            <input
              id={id("remetente-nome")}
              value={form.remetenteNome}
              maxLength={120}
              onChange={(e) => f.mudar({ remetenteNome: e.target.value })}
            />
          </Campo>
          <Campo id={id("remetente")} rotulo="Endereço do remetente">
            <input
              id={id("remetente")}
              type="email"
              value={form.remetenteEndereco}
              maxLength={320}
              onChange={(e) => f.mudar({ remetenteEndereco: e.target.value })}
            />
          </Campo>
          <Campo
            id={id("url")}
            rotulo="Endereço do sistema"
            ajuda="O endereço que abre o Evolli, usado nos botões dos e-mails."
          >
            <input
              id={id("url")}
              type="url"
              value={form.urlDoSistema}
              maxLength={255}
              onChange={(e) => f.mudar({ urlDoSistema: e.target.value })}
            />
          </Campo>
          <Campo
            id={id("destinos")}
            rotulo="Lista permitida"
            ajuda="Fora da produção, só estes recebem. Um por linha: endereço ou @domínio."
          >
            <textarea
              id={id("destinos")}
              rows={4}
              value={form.destinos}
              onChange={(e) => f.mudar({ destinos: e.target.value })}
            />
          </Campo>
          <Campo
            id={id("limite")}
            rotulo="Limite em 24 horas"
            ajuda="Máximo de e-mails em qualquer janela de 24 horas. Vazio: 100."
          >
            <input
              id={id("limite")}
              inputMode="numeric"
              value={form.limite24h}
              maxLength={5}
              onChange={(e) =>
                f.mudar({ limite24h: e.target.value.replace(/\D/g, "") })
              }
            />
          </Campo>
        </form>
        <h3 className="configuracoes__secao-titulo">Variáveis de ambiente</h3>
        <p className="configuracoes__secao-texto">
          Só se cada uma existe no servidor — nunca o valor.
        </p>
        <Variaveis lista={estado.ambiente} />
      </>
    );
  }
  return (
    <Secao
      id="email"
      titulo="E-mail"
      texto="Envio de e-mails do sistema (SMTP). A configuração desta tela vale sobre as variáveis de ambiente do servidor."
    >
      {corpo}
    </Secao>
  );
}

function SecaoTeste({
  f,
  servico,
}: {
  readonly f: FormularioEmUso;
  readonly servico: ServicoDoSistema;
}) {
  const base = useId();
  const [destinatario, setDestinatario] = useState("");
  const [teste, setTeste] = useState<AndamentoDoTeste | null>(null);
  const [testando, setTestando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const espera = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (espera.current) clearTimeout(espera.current);
    },
    [],
  );
  const configurado = f.valor?.configurado ?? false;

  function acompanhar(id: string, vezes: number) {
    espera.current = setTimeout(() => {
      servico
        .andamentoDoTeste(id)
        .then((a) => {
          setTeste(a);
          if (
            (a.situacao === "pendente" || a.situacao === "enviando") &&
            vezes > 1
          ) {
            acompanhar(id, vezes - 1);
          } else {
            f.carregar();
          }
        })
        .catch(() => undefined);
    }, 2000);
  }

  async function testar() {
    setTestando(true);
    setErro(null);
    setTeste(null);
    try {
      const a = await servico.testarEmail(destinatario.trim());
      setTeste(a);
      acompanhar(a.id, 15);
    } catch (e) {
      setErro(
        e instanceof ApiError && e.erros?.length
          ? "Confira o destinatário."
          : "Não foi possível enviar o teste. Tente de novo.",
      );
    } finally {
      setTestando(false);
    }
  }

  return (
    <Secao
      id="teste"
      titulo="Teste de e-mail"
      texto="Manda um e-mail de teste pela fila, com prioridade. Ele conta no limite de 24 horas."
    >
      <Campo
        id={`${base}-destinatario`}
        rotulo="Destinatário"
        ajuda="Vazio: o e-mail da sua conta."
      >
        <input
          id={`${base}-destinatario`}
          type="email"
          value={destinatario}
          maxLength={320}
          onChange={(e) => setDestinatario(e.target.value)}
        />
      </Campo>
      <div className="configuracoes__rodape-acoes">
        <Button
          variant="secondary"
          disabled={!configurado || f.alterado || testando}
          aria-describedby={`${base}-motivo`}
          onClick={() => void testar()}
          aria-busy={testando}
        >
          {testando ? "Enviando…" : "Enviar e-mail de teste"}
        </Button>
      </div>
      <p className="configuracoes__ajuda" id={`${base}-motivo`}>
        {!configurado
          ? "Disponível quando o e-mail estiver configurado."
          : f.alterado
            ? "Salve as alterações antes de testar."
            : "Pronto para testar."}
      </p>
      {erro ? (
        <p className="configuracoes__falha" role="alert">
          {erro}
        </p>
      ) : null}
      <p className="configuracoes__anuncio" role="status">
        {teste
          ? `${SITUACAO_DO_TESTE[teste.situacao]}${teste.ultimoErro ? ` Código: ${teste.ultimoErro}.` : ""}`
          : ""}
      </p>
    </Secao>
  );
}

// ---------------------------------------------------------------------------
// Integrações, Armazenamento, Operação e Contas internas (só leitura)

function SecaoIntegracoes({ servico }: { readonly servico: ServicoDoSistema }) {
  const ler = useCallback(() => servico.integracoes(), [servico]);
  const { valor, falhou, carregar } = useLeitura<readonly Integracao[]>(ler);
  return (
    <Secao
      id="integracoes"
      titulo="Integrações"
      texto="Conexões com outros sistemas. Cada integração aparece aqui quando estiver pronta."
    >
      {falhou ? (
        <Falha
          texto="Não foi possível carregar as integrações."
          onTentar={carregar}
        />
      ) : valor === null ? (
        <Carregando />
      ) : (
        <dl className="configuracoes__dados">
          {valor.map((i) => (
            <Linha key={i.id} rotulo={`${i.nome} · ${i.descricao}`}>
              <StatusBadge variant="neutral">Em desenvolvimento</StatusBadge>
            </Linha>
          ))}
          <Linha rotulo="Outras APIs">
            <StatusBadge variant="neutral">Em desenvolvimento</StatusBadge>
          </Linha>
        </dl>
      )}
    </Secao>
  );
}

interface FormularioDoArmazenamento {
  endpoint: string;
  regiao: string;
  bucket: string;
  chaveDeAcesso: string;
  segredo: string;
  removerSegredo: boolean;
}

function formularioDoArmazenamento(
  a: Armazenamento,
): FormularioDoArmazenamento {
  const t = a.tela;
  return {
    endpoint: t?.endpoint ?? "",
    regiao: t?.regiao ?? "",
    bucket: t?.bucket ?? "",
    chaveDeAcesso: t?.chaveDeAcesso ?? "",
    segredo: "",
    removerSegredo: false,
  };
}

const ROTULO_DO_CAMPO_DO_ARMAZENAMENTO: Record<string, string> = {
  endpoint: "Endpoint",
  regiao: "Região",
  bucket: "Bucket",
  chaveDeAcesso: "ID da chave de acesso",
  segredo: "Chave secreta",
};

function useFormularioDoArmazenamento(servico: ServicoDoSistema) {
  const ler = useCallback(() => servico.armazenamento(), [servico]);
  const leitura = useLeitura<Armazenamento>(ler);
  const { valor: estado, setValor } = leitura;
  const [form, setForm] = useState<FormularioDoArmazenamento | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (estado && form === null) setForm(formularioDoArmazenamento(estado));
  }, [estado, form]);

  const original = estado ? formularioDoArmazenamento(estado) : null;
  const alterado =
    form !== null &&
    original !== null &&
    JSON.stringify(original) !== JSON.stringify(form);

  const mudar = (x: Partial<FormularioDoArmazenamento>) => {
    setForm((f) => (f ? { ...f, ...x } : f));
    setErro(null);
  };
  const cancelar = () => {
    if (original) setForm(original);
    setErro(null);
  };

  /** `true` se salvou (ou não havia o que salvar). */
  async function salvar(): Promise<boolean> {
    if (!form || !alterado) return true;
    setSalvando(true);
    setErro(null);
    try {
      const novo = await servico.salvarArmazenamento({
        endpoint: form.endpoint.trim(),
        regiao: form.regiao.trim(),
        bucket: form.bucket.trim(),
        chaveDeAcesso: form.chaveDeAcesso.trim(),
        segredo: form.segredo,
        removerSegredo: form.removerSegredo,
      });
      setValor(novo);
      setForm(formularioDoArmazenamento(novo));
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.codigo === "chave_de_segredos_ausente") {
        setErro(
          "A chave secreta não foi gravada: falta a chave EVOLLI_CHAVE_SEGREDOS no servidor.",
        );
      } else if (e instanceof ApiError && e.erros?.length) {
        const nomes = [
          ...new Set(
            e.erros.map(
              (x) => ROTULO_DO_CAMPO_DO_ARMAZENAMENTO[x.campo] ?? x.campo,
            ),
          ),
        ];
        setErro(`Confira no armazenamento: ${nomes.join(", ")}.`);
      } else {
        setErro("Não foi possível salvar o armazenamento. Tente de novo.");
      }
      return false;
    } finally {
      setSalvando(false);
      // A chave secreta digitada nunca fica no estado depois da tentativa.
      setForm((f) => (f ? { ...f, segredo: "" } : f));
    }
  }

  return {
    ...leitura,
    form,
    mudar,
    alterado,
    salvando,
    erro,
    salvar,
    cancelar,
  };
}

type ArmazenamentoEmUso = ReturnType<typeof useFormularioDoArmazenamento>;

function SecaoArmazenamento({
  a,
  servico,
}: {
  readonly a: ArmazenamentoEmUso;
  readonly servico: ServicoDoSistema;
}) {
  const base = useId();
  const id = (s: string) => `${base}-${s}`;
  const [testando, setTestando] = useState(false);
  const [resultado, setResultado] = useState<string | null>(null);
  const { valor, form } = a;

  async function testar() {
    setTestando(true);
    setResultado(null);
    try {
      const r = await servico.testarArmazenamento();
      setResultado(
        r.ok
          ? "Conexão funcionando: o bucket respondeu."
          : `A conexão não funcionou (código ${r.codigo}).`,
      );
    } catch {
      setResultado("Não foi possível testar a conexão. Tente de novo.");
    } finally {
      setTestando(false);
    }
  }

  let corpo: ReactNode;
  if (a.falhou) {
    corpo = (
      <Falha
        texto="Não foi possível carregar o armazenamento."
        onTentar={a.carregar}
      />
    );
  } else if (!valor || !form) {
    corpo = <Carregando />;
  } else {
    const chave = valor.chaveDeSegredos ?? false;
    corpo = (
      <>
        <dl className="configuracoes__dados">
          <Linha rotulo="Estado">
            <Estado valor={valor.estado} />
          </Linha>
          <Linha rotulo="Origem">
            {valor.origem === "tela"
              ? "Configuração desta tela"
              : "Variáveis de ambiente do servidor"}
          </Linha>
        </dl>
        <form
          className="configuracoes__formulario"
          aria-label="Armazenamento de arquivos"
          onSubmit={(e) => e.preventDefault()}
        >
          <Campo
            id={id("endpoint")}
            rotulo="Endpoint"
            ajuda="Ex.: https://<conta>.r2.cloudflarestorage.com. Vazio: valem as variáveis de ambiente."
          >
            <input
              id={id("endpoint")}
              type="url"
              value={form.endpoint}
              maxLength={255}
              autoComplete="off"
              onChange={(e) => a.mudar({ endpoint: e.target.value })}
            />
          </Campo>
          <Campo id={id("regiao")} rotulo="Região" ajuda="No R2: auto.">
            <input
              id={id("regiao")}
              value={form.regiao}
              maxLength={40}
              autoComplete="off"
              onChange={(e) => a.mudar({ regiao: e.target.value })}
            />
          </Campo>
          <Campo id={id("bucket")} rotulo="Bucket">
            <input
              id={id("bucket")}
              value={form.bucket}
              maxLength={120}
              autoComplete="off"
              onChange={(e) => a.mudar({ bucket: e.target.value })}
            />
          </Campo>
          <Campo id={id("chave")} rotulo="ID da chave de acesso">
            <input
              id={id("chave")}
              value={form.chaveDeAcesso}
              maxLength={255}
              autoComplete="off"
              onChange={(e) => a.mudar({ chaveDeAcesso: e.target.value })}
            />
          </Campo>
          <Campo
            id={id("segredo")}
            rotulo="Chave secreta"
            ajuda={
              !chave
                ? "A chave secreta não pode ser gravada: falta a chave EVOLLI_CHAVE_SEGREDOS no servidor."
                : valor.tela?.segredoDefinidoEm
                  ? `Definida em ${diaMes(valor.tela.segredoDefinidoEm)}. Ela nunca é mostrada; digite só para trocar.`
                  : "Nunca é mostrada depois de gravada."
            }
          >
            <input
              id={id("segredo")}
              type="password"
              autoComplete="new-password"
              value={form.segredo}
              maxLength={512}
              disabled={!chave || form.removerSegredo}
              aria-describedby={`${id("segredo")}-ajuda`}
              onChange={(e) => a.mudar({ segredo: e.target.value })}
            />
            {valor.tela?.segredoDefinido ? (
              <label className="configuracoes__ajuda">
                <input
                  type="checkbox"
                  checked={form.removerSegredo}
                  onChange={(e) =>
                    a.mudar({ removerSegredo: e.target.checked, segredo: "" })
                  }
                />{" "}
                Remover a chave secreta gravada
              </label>
            ) : null}
          </Campo>
        </form>
        <div className="configuracoes__rodape-acoes">
          <Button
            variant="secondary"
            disabled={testando || a.alterado}
            aria-describedby={id("teste-motivo")}
            onClick={() => void testar()}
            aria-busy={testando}
          >
            {testando ? "Testando…" : "Testar conexão"}
          </Button>
        </div>
        <p className="configuracoes__ajuda" id={id("teste-motivo")}>
          {a.alterado
            ? "Salve as alterações antes de testar."
            : "Consulta o bucket sem ler nem gravar arquivo."}
        </p>
        <p className="configuracoes__anuncio" role="status">
          {resultado ?? ""}
        </p>
        <h3 className="configuracoes__secao-titulo">Variáveis de ambiente</h3>
        <p className="configuracoes__secao-texto">
          Só se cada uma existe no servidor — nunca o valor.
        </p>
        <Variaveis lista={valor.variaveis} />
      </>
    );
  }
  return (
    <Secao
      id="armazenamento"
      titulo="Armazenamento"
      texto="Onde ficam os arquivos (documentos, fotos e anexos): o R2 privado. A configuração desta tela vale sobre as variáveis de ambiente e entra em uso sem reiniciar. O antivírus só mostra o estado, em Operação."
    >
      {corpo}
    </Secao>
  );
}

interface FormularioDoAntivirus {
  habilitado: boolean;
  host: string;
  porta: string;
  /** Em segundos, na tela. */
  tempoLimite: string;
}

function formularioDoAntivirus(v: Antivirus): FormularioDoAntivirus {
  const t = v.tela;
  return {
    habilitado: t ? t.habilitado : !v.desabilitado,
    host: t?.host ?? "",
    porta: t?.porta ? String(t.porta) : "",
    tempoLimite: t?.tempoLimiteMs
      ? String(Math.round(t.tempoLimiteMs / 1000))
      : "",
  };
}

const ROTULO_DO_CAMPO_DO_ANTIVIRUS: Record<string, string> = {
  habilitado: "Habilitado",
  host: "Host",
  porta: "Porta",
  tempoLimiteMs: "Tempo limite",
};

function useFormularioDoAntivirus(servico: ServicoDoSistema) {
  const ler = useCallback(() => servico.antivirus(), [servico]);
  const leitura = useLeitura<Antivirus>(ler);
  const { valor: estado, setValor } = leitura;
  const [form, setForm] = useState<FormularioDoAntivirus | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (estado && form === null) setForm(formularioDoAntivirus(estado));
  }, [estado, form]);

  const original = estado ? formularioDoAntivirus(estado) : null;
  const alterado =
    form !== null &&
    original !== null &&
    JSON.stringify(original) !== JSON.stringify(form);
  /** Desligar pede confirmação explícita antes de salvar. */
  const vaiDesligar =
    alterado &&
    form !== null &&
    original !== null &&
    !form.habilitado &&
    original.habilitado;

  const mudar = (x: Partial<FormularioDoAntivirus>) => {
    setForm((f) => (f ? { ...f, ...x } : f));
    setErro(null);
  };
  const cancelar = () => {
    if (original) setForm(original);
    setErro(null);
  };

  async function salvar(confirmarDesabilitar = false): Promise<boolean> {
    if (!form || !alterado) return true;
    setSalvando(true);
    setErro(null);
    try {
      const novo = await servico.salvarAntivirus({
        habilitado: form.habilitado,
        host: form.host.trim(),
        porta: form.porta.trim() === "" ? null : Number(form.porta),
        tempoLimiteMs:
          form.tempoLimite.trim() === ""
            ? null
            : Number(form.tempoLimite) * 1000,
        ...(confirmarDesabilitar ? { confirmarDesabilitar: true } : {}),
      });
      setValor(novo);
      setForm(formularioDoAntivirus(novo));
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.erros?.length) {
        const nomes = [
          ...new Set(
            e.erros.map(
              (x) => ROTULO_DO_CAMPO_DO_ANTIVIRUS[x.campo] ?? x.campo,
            ),
          ),
        ];
        setErro(`Confira no antivírus: ${nomes.join(", ")}.`);
      } else {
        setErro("Não foi possível salvar o antivírus. Tente de novo.");
      }
      return false;
    } finally {
      setSalvando(false);
    }
  }

  async function restaurar() {
    setSalvando(true);
    setErro(null);
    try {
      const novo = await servico.restaurarAntivirus();
      setValor(novo);
      setForm(formularioDoAntivirus(novo));
    } catch {
      setErro("Não foi possível voltar à configuração do servidor.");
    } finally {
      setSalvando(false);
    }
  }

  return {
    ...leitura,
    form,
    mudar,
    alterado,
    vaiDesligar,
    salvando,
    erro,
    salvar,
    cancelar,
    restaurar,
  };
}

type AntivirusEmUso = ReturnType<typeof useFormularioDoAntivirus>;

function SecaoAntivirus({
  v,
  servico,
}: {
  readonly v: AntivirusEmUso;
  readonly servico: ServicoDoSistema;
}) {
  const base = useId();
  const id = (s: string) => `${base}-${s}`;
  const [testando, setTestando] = useState(false);
  const [resultado, setResultado] = useState<string | null>(null);
  const { valor, form } = v;

  async function testar() {
    setTestando(true);
    setResultado(null);
    try {
      const r = await servico.testarAntivirus();
      setResultado(
        r.ok
          ? "Conexão funcionando: o ClamAV respondeu."
          : `A conexão não funcionou (código ${r.codigo}).`,
      );
    } catch {
      setResultado("Não foi possível testar a conexão. Tente de novo.");
    } finally {
      setTestando(false);
    }
  }

  let corpo: ReactNode;
  if (v.falhou) {
    corpo = (
      <Falha
        texto="Não foi possível carregar o antivírus."
        onTentar={v.carregar}
      />
    );
  } else if (!valor || !form) {
    corpo = <Carregando />;
  } else {
    corpo = (
      <>
        <dl className="configuracoes__dados">
          <Linha rotulo="Estado">
            {valor.estado === "desabilitado" ? (
              <StatusBadge variant="danger">Desligado</StatusBadge>
            ) : (
              <Estado valor={valor.estado} />
            )}
          </Linha>
          <Linha rotulo="Origem">
            {valor.origem === "tela"
              ? "Configuração desta tela"
              : "Variáveis de ambiente do servidor"}
          </Linha>
        </dl>
        <form
          className="configuracoes__formulario"
          aria-label="Antivírus"
          onSubmit={(e) => e.preventDefault()}
        >
          <Campo
            id={id("habilitado")}
            rotulo="Habilitado"
            ajuda="Desligado, os arquivos entram sem verificação de vírus e ficam como não verificados."
          >
            <label className="configuracoes__ajuda">
              <input
                id={id("habilitado")}
                type="checkbox"
                checked={form.habilitado}
                onChange={(e) => v.mudar({ habilitado: e.target.checked })}
              />{" "}
              Verificar todo arquivo enviado
            </label>
          </Campo>
          <Campo
            id={id("host")}
            rotulo="Host"
            ajuda="Endereço do ClamAV (clamd)."
          >
            <input
              id={id("host")}
              value={form.host}
              maxLength={255}
              autoComplete="off"
              onChange={(e) => v.mudar({ host: e.target.value })}
            />
          </Campo>
          <Campo id={id("porta")} rotulo="Porta" ajuda="Padrão do clamd: 3310.">
            <input
              id={id("porta")}
              inputMode="numeric"
              value={form.porta}
              maxLength={5}
              onChange={(e) =>
                v.mudar({ porta: e.target.value.replace(/\D/g, "") })
              }
            />
          </Campo>
          <Campo
            id={id("tempo")}
            rotulo="Tempo limite (segundos)"
            ajuda="Quanto esperar a resposta de cada verificação. Vazio: 30."
          >
            <input
              id={id("tempo")}
              inputMode="numeric"
              value={form.tempoLimite}
              maxLength={3}
              onChange={(e) =>
                v.mudar({ tempoLimite: e.target.value.replace(/\D/g, "") })
              }
            />
          </Campo>
        </form>
        <div className="configuracoes__rodape-acoes">
          <Button
            variant="secondary"
            disabled={testando || v.alterado}
            aria-describedby={id("teste-motivo")}
            onClick={() => void testar()}
            aria-busy={testando}
          >
            {testando ? "Testando…" : "Testar conexão"}
          </Button>
          {valor.origem === "tela" ? (
            <Button
              variant="subtle"
              disabled={v.salvando || v.alterado}
              onClick={() => void v.restaurar()}
            >
              Voltar à configuração do servidor
            </Button>
          ) : null}
        </div>
        <p className="configuracoes__ajuda" id={id("teste-motivo")}>
          {v.alterado
            ? "Salve as alterações antes de testar."
            : "Envia um PING ao ClamAV, sem verificar arquivo."}
        </p>
        <p className="configuracoes__anuncio" role="status">
          {resultado ?? ""}
        </p>
        <h3 className="configuracoes__secao-titulo">Variáveis de ambiente</h3>
        <p className="configuracoes__secao-texto">
          Só se cada uma existe no servidor — nunca o valor.
        </p>
        <Variaveis lista={valor.variaveis} />
      </>
    );
  }
  return (
    <Secao
      id="antivirus"
      titulo="Antivírus (ClamAV)"
      texto="Verifica cada arquivo enviado antes de guardá-lo. A configuração desta tela vale sobre a do servidor e entra em uso sem reiniciar."
    >
      {corpo}
    </Secao>
  );
}

// ---------------------------------------------------------------------------
// T238 — R-194: o contato do Suporte (WhatsApp e tutoriais; não são segredos)

interface FormularioDoSuporte {
  whatsapp: string;
  tutoriaisUrl: string;
}

const formularioDoSuporte = (c: ContatoDoSuporte): FormularioDoSuporte => ({
  whatsapp: c.whatsapp ?? "",
  tutoriaisUrl: c.tutoriaisUrl ?? "",
});

const ROTULO_DO_CAMPO_DO_SUPORTE: Readonly<Record<string, string>> = {
  whatsapp: "WhatsApp do suporte",
  tutoriaisUrl: "Link dos tutoriais",
};

function useFormularioDoSuporte(servico: ServicoDoSistema) {
  const ler = useCallback(() => servico.suporte(), [servico]);
  const leitura = useLeitura<ContatoDoSuporte>(ler);
  const { valor: estado, setValor } = leitura;
  const [form, setForm] = useState<FormularioDoSuporte | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (estado && form === null) setForm(formularioDoSuporte(estado));
  }, [estado, form]);

  const original = estado ? formularioDoSuporte(estado) : null;
  const alterado =
    form !== null &&
    original !== null &&
    JSON.stringify(original) !== JSON.stringify(form);

  const mudar = (x: Partial<FormularioDoSuporte>) => {
    setForm((f) => (f ? { ...f, ...x } : f));
    setErro(null);
  };
  const cancelar = () => {
    if (original) setForm(original);
    setErro(null);
  };

  async function salvar(): Promise<boolean> {
    if (!form || !alterado) return true;
    setSalvando(true);
    setErro(null);
    try {
      const novo = await servico.salvarSuporte({
        whatsapp: form.whatsapp.trim(),
        tutoriaisUrl: form.tutoriaisUrl.trim(),
      });
      setValor(novo);
      setForm(formularioDoSuporte(novo));
      return true;
    } catch (e) {
      const campos = e instanceof ErroDoSuporte ? Object.keys(e.campos) : [];
      setErro(
        campos.length > 0
          ? `Confira no Suporte: ${campos.map((c) => ROTULO_DO_CAMPO_DO_SUPORTE[c] ?? c).join(", ")}.`
          : "Não foi possível salvar o Suporte. Tente de novo.",
      );
      return false;
    } finally {
      setSalvando(false);
    }
  }

  return {
    ...leitura,
    form,
    mudar,
    alterado,
    salvando,
    erro,
    salvar,
    cancelar,
  };
}

type SuporteEmUso = ReturnType<typeof useFormularioDoSuporte>;

function SecaoSuporte({ s }: { readonly s: SuporteEmUso }) {
  const base = useId();
  const id = (x: string) => `${base}-${x}`;
  const { form } = s;
  return (
    <Secao
      id="suporte"
      titulo="Suporte"
      texto="Os atalhos da tela Suporte. Vazio, o botão correspondente não aparece."
    >
      {s.falhou ? (
        <Falha
          texto="Não foi possível carregar o Suporte."
          onTentar={s.carregar}
        />
      ) : !form ? (
        <Carregando />
      ) : (
        <form
          className="configuracoes__formulario"
          aria-label="Contato do suporte"
          onSubmit={(e) => e.preventDefault()}
        >
          <Campo
            id={id("whatsapp")}
            rotulo="WhatsApp do suporte"
            ajuda="Número com DDD. A conversa por lá não fica no histórico do chamado."
          >
            <input
              id={id("whatsapp")}
              type="tel"
              inputMode="tel"
              value={form.whatsapp}
              maxLength={20}
              autoComplete="off"
              aria-describedby={`${id("whatsapp")}-ajuda`}
              onChange={(e) => s.mudar({ whatsapp: e.target.value })}
            />
          </Campo>
          <Campo
            id={id("tutoriais")}
            rotulo="Link dos tutoriais"
            ajuda="Endereço completo (https://…). Abre em nova aba."
          >
            <input
              id={id("tutoriais")}
              type="url"
              value={form.tutoriaisUrl}
              maxLength={300}
              autoComplete="off"
              aria-describedby={`${id("tutoriais")}-ajuda`}
              onChange={(e) => s.mudar({ tutoriaisUrl: e.target.value })}
            />
          </Campo>
        </form>
      )}
    </Secao>
  );
}

function SecaoOperacao({ servico }: { readonly servico: ServicoDoSistema }) {
  const ler = useCallback(() => servico.operacao(), [servico]);
  const { valor, falhou, carregar } = useLeitura<Operacao>(ler);
  const servicos: [keyof Operacao["servicos"], string][] = [
    ["api", "API"],
    ["banco", "Banco de dados"],
    ["email", "E-mail"],
    ["armazenamento", "Armazenamento"],
    ["antivirus", "Antivírus"],
  ];
  return (
    <Secao
      id="operacao"
      titulo="Operação"
      texto="Versão e diagnóstico básico dos serviços, no momento da consulta."
    >
      {falhou ? (
        <Falha
          texto="Não foi possível carregar o diagnóstico."
          onTentar={carregar}
        />
      ) : !valor ? (
        <Carregando />
      ) : (
        <>
          <dl className="configuracoes__dados">
            <Linha rotulo="Versão">{valor.versao}</Linha>
            <Linha rotulo="Ambiente">{valor.ambiente}</Linha>
            <Linha rotulo="No ar desde">{dataHora(valor.iniciadaEm)}</Linha>
            {servicos.map(([k, rotulo]) => (
              <Linha key={k} rotulo={rotulo}>
                <Estado valor={valor.servicos[k]} />
              </Linha>
            ))}
          </dl>
          <div className="configuracoes__rodape-acoes">
            <Button variant="secondary" onClick={carregar}>
              Atualizar
            </Button>
          </div>
        </>
      )}
    </Secao>
  );
}

function SecaoContasInternas({
  servico,
}: {
  readonly servico: ServicoDoSistema;
}) {
  const ler = useCallback(() => servico.contasInternas(), [servico]);
  const { valor, falhou, carregar } = useLeitura<readonly ContaInterna[]>(ler);
  return (
    <Secao
      id="contas-internas"
      titulo="Contas internas"
      texto="As contas master técnico. Ficam ocultas para os demais papéis e só são criadas pelo comando de servidor. Somente leitura."
    >
      {falhou ? (
        <Falha
          texto="Não foi possível carregar as contas."
          onTentar={carregar}
        />
      ) : !valor ? (
        <Carregando />
      ) : (
        <dl className="configuracoes__dados">
          {valor.map((c) => (
            <Linha key={c.id} rotulo={c.nome ?? c.email}>
              {`${c.email} · ${c.ultimoAcesso ? `último acesso em ${dataHora(c.ultimoAcesso)}` : "sem acesso"}${c.ativa ? "" : " · desativada"}`}
            </Linha>
          ))}
        </dl>
      )}
    </Secao>
  );
}

// ---------------------------------------------------------------------------

interface PropsDaAdministracao {
  readonly secao: SecaoDaAdministracao;
  readonly servico?: ServicoDoSistema;
}

/** T247 (AJ-24): o êxito de salvar vai para o aviso flutuante do sistema. */
export function AdministracaoDoSistema(props: PropsDaAdministracao) {
  return (
    <GarantirAvisos>
      <TelaDaAdministracao {...props} />
    </GarantirAvisos>
  );
}

function TelaDaAdministracao({
  secao,
  servico = servicoDoSistemaDoServidor,
}: PropsDaAdministracao) {
  const f = useFormularioDoEmail(servico);
  const a = useFormularioDoArmazenamento(servico);
  const v = useFormularioDoAntivirus(servico);
  const s = useFormularioDoSuporte(servico);
  const [confirmarDesligar, setConfirmarDesligar] = useState(false);
  const alterado = f.alterado || a.alterado || v.alterado || s.alterado;
  const salvando = f.salvando || a.salvando || v.salvando || s.salvando;
  const erro = f.erro ?? a.erro ?? v.erro ?? s.erro;
  // A guarda de saída: alteração não salva pergunta antes de sair.
  useEdicaoEmAndamento("Administração do Sistema", {
    pendente: alterado,
    salvando,
  });
  const salvarTudo = async (confirmarDesabilitar: boolean) => {
    if (f.alterado) await f.salvar();
    await a.salvar();
    await v.salvar(confirmarDesabilitar);
    await s.salvar();
  };
  const salvar = async () => {
    // Desligar o antivírus pede confirmação explícita.
    if (v.vaiDesligar) {
      setConfirmarDesligar(true);
      return;
    }
    await salvarTudo(false);
  };
  const cancelar = () => {
    f.cancelar();
    a.cancelar();
    v.cancelar();
    s.cancelar();
  };
  return (
    <div className="sistema">
      <PageHeader
        headingLevel={1}
        titleId={ADMINISTRACAO_TITULO_ID}
        title="Administração do Sistema"
        description="Integrações, e-mail, armazenamento e operação. Só para o master técnico."
      />
      {v.valor?.desabilitado ? (
        <p className="configuracoes__falha" role="alert">
          Arquivos enviados sem verificação de vírus. O antivírus está desligado
          na Administração do Sistema.
        </p>
      ) : null}
      <PaginaComSecoes
        secoes={SECOES}
        prefixo={PREFIXO}
        rotulo="Seções da Administração do Sistema"
        secaoInicial={secao}
      >
        <SecaoIntegracoes servico={servico} />
        <SecaoEmail f={f} />
        <SecaoTeste f={f} servico={servico} />
        <SecaoArmazenamento a={a} servico={servico} />
        <SecaoAntivirus v={v} servico={servico} />
        <SecaoSuporte s={s} />
        <SecaoOperacao servico={servico} />
        <SecaoContasInternas servico={servico} />
      </PaginaComSecoes>
      <Dialog
        aberto={confirmarDesligar}
        titulo="Desligar o antivírus?"
        icone={<IconeAviso tamanho={20} />}
        descricao="Enquanto estiver desligado, os arquivos enviados entram sem verificação de vírus e ficam como não verificados. A mudança fica na trilha de auditoria."
        destrutiva
        bloqueado={salvando}
        onFechar={() => setConfirmarDesligar(false)}
        rodape={
          <FormActions>
            <Button
              data-acao-segura
              onClick={() => setConfirmarDesligar(false)}
              disabled={salvando}
            >
              Manter ligado
            </Button>
            <Button
              variant="primary"
              disabled={salvando}
              onClick={() => {
                setConfirmarDesligar(false);
                void salvarTudo(true);
              }}
            >
              Desligar o antivírus
            </Button>
          </FormActions>
        }
      >
        <p className="configuracoes__ajuda">
          Ligue de novo assim que possível.
        </p>
      </Dialog>
      <footer className="pagina-secoes__rodape">
        <p className="configuracoes__rodape-texto" role="status">
          {erro ??
            (alterado ? "Alterações não salvas." : "Ainda sem alterações.")}
        </p>
        <Button
          type="button"
          variant="subtle"
          disabled={!alterado || salvando}
          onClick={cancelar}
        >
          Cancelar
        </Button>
        <Button
          type="button"
          variant="primary"
          disabled={!alterado || salvando}
          onClick={() => void salvar()}
          aria-busy={salvando}
        >
          {salvando ? "Salvando…" : "Salvar"}
        </Button>
      </footer>
    </div>
  );
}

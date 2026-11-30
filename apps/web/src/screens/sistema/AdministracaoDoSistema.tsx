/**
 * T221 — Administração do Sistema, só do `master_tecnico` (o menu e a rota
 * somem para os demais; o servidor recusa com 403 todas as rotas). Mesma
 * moldura de Configurações e Segurança: título do módulo (`h1`), navegação
 * interna e o painel da seção.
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
import { Button, PageHeader, StatusBadge } from "../../components";
import type { StatusVariant } from "../../components";
import { plural } from "../../format/plural";
import { formatarInstante } from "../../format/data";
import {
  IconeConta,
  IconeEmail,
  IconeEstrutura,
  IconeLink,
  IconeStatus,
} from "../../ui/icones";
import "../configuracoes/MeuPerfilScreen.css";
import "../configuracoes/NavegacaoConfiguracoes.css";
import "../seguranca/PaginaDeSeguranca.css";

export const ADMINISTRACAO_TITULO_ID = "administracao-sistema-titulo";

export type SecaoDaAdministracao =
  "integracoes" | "email" | "armazenamento" | "operacao" | "contas-internas";

const SECOES: readonly {
  id: SecaoDaAdministracao;
  rotulo: string;
  icone: ReactNode;
}[] = [
  { id: "integracoes", rotulo: "Integrações", icone: <IconeLink /> },
  { id: "email", rotulo: "E-mail", icone: <IconeEmail /> },
  { id: "armazenamento", rotulo: "Armazenamento", icone: <IconeEstrutura /> },
  { id: "operacao", rotulo: "Operação", icone: <IconeStatus /> },
  { id: "contas-internas", rotulo: "Contas internas", icone: <IconeConta /> },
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
};

function Estado({ valor }: { readonly valor: EstadoDoServico }) {
  const [rotulo, tom] = ROTULO_DO_SERVICO[valor];
  return <StatusBadge variant={tom}>{rotulo}</StatusBadge>;
}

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

function Painel({
  titulo,
  texto,
  children,
}: {
  readonly titulo: string;
  readonly texto: string;
  readonly children: ReactNode;
}) {
  const id = useId();
  return (
    <section className="configuracoes__painel" aria-labelledby={id}>
      <h2 className="configuracoes__titulo" id={id}>
        {titulo}
      </h2>
      <p className="configuracoes__texto">{texto}</p>
      {children}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Integrações

function SecaoIntegracoes({ servico }: { readonly servico: ServicoDoSistema }) {
  const ler = useCallback(() => servico.integracoes(), [servico]);
  const { valor, falhou, carregar } = useLeitura<readonly Integracao[]>(ler);
  return (
    <Painel
      titulo="Integrações"
      texto="Conexões com outros sistemas. Cada integração aparece aqui quando estiver pronta."
    >
      {falhou ? (
        <Falha
          texto="Não foi possível carregar as integrações."
          onTentar={carregar}
        />
      ) : valor === null ? (
        <p className="configuracoes__ajuda" role="status">
          Carregando…
        </p>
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
    </Painel>
  );
}

// ---------------------------------------------------------------------------
// E-mail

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

function SecaoEmail({ servico }: { readonly servico: ServicoDoSistema }) {
  const base = useId();
  const ler = useCallback(() => servico.email(), [servico]);
  const {
    valor: estado,
    setValor,
    falhou,
    carregar,
  } = useLeitura<EstadoDoEmail>(ler);
  const [form, setForm] = useState<FormularioDoEmail | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [anuncio, setAnuncio] = useState("");
  const [destinatario, setDestinatario] = useState("");
  const [teste, setTeste] = useState<AndamentoDoTeste | null>(null);
  const [testando, setTestando] = useState(false);
  const [erroDoTeste, setErroDoTeste] = useState<string | null>(null);
  const espera = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (estado && form === null) setForm(formularioDe(estado));
  }, [estado, form]);
  useEffect(
    () => () => {
      if (espera.current) clearTimeout(espera.current);
    },
    [],
  );

  if (falhou) {
    return (
      <Painel titulo="E-mail" texto="Envio de e-mails do sistema (SMTP).">
        <Falha
          texto="Não foi possível carregar o e-mail."
          onTentar={carregar}
        />
      </Painel>
    );
  }
  if (!estado || !form) {
    return (
      <Painel titulo="E-mail" texto="Envio de e-mails do sistema (SMTP).">
        <p className="configuracoes__ajuda" role="status">
          Carregando…
        </p>
      </Painel>
    );
  }

  const original = formularioDe(estado);
  const alterado = JSON.stringify(original) !== JSON.stringify(form);
  const mudar = (x: Partial<FormularioDoEmail>) => {
    setForm({ ...form, ...x });
    setErro(null);
    setAnuncio("");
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
      setAnuncio("Configuração salva.");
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
            void servico
              .email()
              .then(setValor)
              .catch(() => undefined);
          }
        })
        .catch(() => undefined);
    }, 2000);
  }

  async function testar() {
    setTestando(true);
    setErroDoTeste(null);
    setTeste(null);
    try {
      const a = await servico.testarEmail(destinatario.trim());
      setTeste(a);
      acompanhar(a.id, 15);
    } catch (e) {
      setErroDoTeste(
        e instanceof ApiError && e.erros?.length
          ? "Confira o destinatário."
          : "Não foi possível enviar o teste. Tente de novo.",
      );
    } finally {
      setTestando(false);
    }
  }

  const id = (s: string) => `${base}-${s}`;
  const origem =
    estado.origem === "tela"
      ? "Configuração desta tela"
      : estado.origem === "ambiente"
        ? "Variáveis de ambiente do servidor"
        : "Nenhuma";

  return (
    <Painel
      titulo="E-mail"
      texto="Envio de e-mails do sistema (SMTP). A configuração desta tela vale sobre as variáveis de ambiente do servidor."
    >
      <div className="configuracoes__formulario">
        <section
          className="configuracoes__secao"
          aria-labelledby={id("estado")}
        >
          <h3 className="configuracoes__secao-titulo" id={id("estado")}>
            Estado
          </h3>
          <dl className="configuracoes__dados">
            <Linha rotulo="Envio">
              <StatusBadge variant={estado.configurado ? "success" : "warning"}>
                {estado.configurado ? "Configurado" : "Não configurado"}
              </StatusBadge>
              {!estado.configurado && estado.faltas.length > 0 ? (
                <p className="configuracoes__ajuda">
                  {`Falta: ${estado.faltas.map((f) => ROTULO_DO_CAMPO[f] ?? f).join(", ")}. Enquanto isso, os e-mails ficam pendentes.`}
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
        </section>

        <form
          className="configuracoes__secao"
          aria-labelledby={id("servidor")}
          onSubmit={(e) => {
            e.preventDefault();
            void salvar();
          }}
        >
          <h3 className="configuracoes__secao-titulo" id={id("servidor")}>
            Servidor de e-mail
          </h3>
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
              onChange={(e) => mudar({ host: e.target.value })}
            />
          </Campo>
          <Campo id={id("porta")} rotulo="Porta">
            <input
              id={id("porta")}
              inputMode="numeric"
              value={form.porta}
              maxLength={5}
              onChange={(e) =>
                mudar({ porta: e.target.value.replace(/\D/g, "") })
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
                mudar({ seguranca: e.target.value as SegurancaSmtp })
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
              onChange={(e) => mudar({ usuario: e.target.value })}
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
              onChange={(e) => mudar({ senha: e.target.value })}
            />
            {estado.tela?.senhaDefinida ? (
              <label className="configuracoes__ajuda">
                <input
                  type="checkbox"
                  checked={form.removerSenha}
                  onChange={(e) =>
                    mudar({ removerSenha: e.target.checked, senha: "" })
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
              onChange={(e) => mudar({ remetenteNome: e.target.value })}
            />
          </Campo>
          <Campo id={id("remetente")} rotulo="Endereço do remetente">
            <input
              id={id("remetente")}
              type="email"
              value={form.remetenteEndereco}
              maxLength={320}
              onChange={(e) => mudar({ remetenteEndereco: e.target.value })}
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
              onChange={(e) => mudar({ urlDoSistema: e.target.value })}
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
              onChange={(e) => mudar({ destinos: e.target.value })}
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
                mudar({ limite24h: e.target.value.replace(/\D/g, "") })
              }
            />
          </Campo>
          {erro ? (
            <p className="configuracoes__falha" role="alert">
              {erro}
            </p>
          ) : null}
          <p className="configuracoes__anuncio" role="status">
            {anuncio}
          </p>
          {alterado ? (
            <div className="configuracoes__rodape">
              <p className="configuracoes__rodape-texto">
                Alterações não salvas.
              </p>
              <div className="configuracoes__rodape-acoes">
                <Button
                  type="button"
                  variant="subtle"
                  disabled={salvando}
                  onClick={() => setForm(original)}
                >
                  Descartar
                </Button>
                <Button type="submit" variant="primary" disabled={salvando}>
                  {salvando ? "Salvando…" : "Salvar"}
                </Button>
              </div>
            </div>
          ) : null}
        </form>

        <section className="configuracoes__secao" aria-labelledby={id("teste")}>
          <h3 className="configuracoes__secao-titulo" id={id("teste")}>
            Enviar e-mail de teste
          </h3>
          <Campo
            id={id("destinatario")}
            rotulo="Destinatário"
            ajuda="Vazio: o e-mail da sua conta."
          >
            <input
              id={id("destinatario")}
              type="email"
              value={destinatario}
              maxLength={320}
              onChange={(e) => setDestinatario(e.target.value)}
            />
          </Campo>
          <div className="configuracoes__rodape-acoes">
            <Button
              variant="secondary"
              disabled={!estado.configurado || alterado || testando}
              aria-describedby={id("teste-motivo")}
              onClick={() => void testar()}
            >
              {testando ? "Enviando…" : "Enviar e-mail de teste"}
            </Button>
          </div>
          <p className="configuracoes__ajuda" id={id("teste-motivo")}>
            {!estado.configurado
              ? "Disponível quando o e-mail estiver configurado."
              : alterado
                ? "Salve as alterações antes de testar."
                : "O teste entra na fila com prioridade e conta no limite de 24 horas."}
          </p>
          {erroDoTeste ? (
            <p className="configuracoes__falha" role="alert">
              {erroDoTeste}
            </p>
          ) : null}
          <p className="configuracoes__anuncio" role="status">
            {teste
              ? `${SITUACAO_DO_TESTE[teste.situacao]}${teste.ultimoErro ? ` Código: ${teste.ultimoErro}.` : ""}`
              : ""}
          </p>
        </section>

        <section
          className="configuracoes__secao"
          aria-labelledby={id("ambiente")}
        >
          <h3 className="configuracoes__secao-titulo" id={id("ambiente")}>
            Variáveis de ambiente
          </h3>
          <p className="configuracoes__secao-texto">
            Só se cada uma existe no servidor — nunca o valor.
          </p>
          <Variaveis lista={estado.ambiente} />
        </section>
      </div>
    </Painel>
  );
}

// ---------------------------------------------------------------------------
// Armazenamento, Operação e Contas internas

function SecaoArmazenamento({
  servico,
}: {
  readonly servico: ServicoDoSistema;
}) {
  const ler = useCallback(() => servico.armazenamento(), [servico]);
  const { valor, falhou, carregar } = useLeitura<Armazenamento>(ler);
  return (
    <Painel
      titulo="Armazenamento"
      texto="Onde ficam os arquivos (documentos, fotos e anexos): o R2 privado. Só se cada variável existe — nunca o valor."
    >
      {falhou ? (
        <Falha
          texto="Não foi possível carregar o armazenamento."
          onTentar={carregar}
        />
      ) : !valor ? (
        <p className="configuracoes__ajuda" role="status">
          Carregando…
        </p>
      ) : (
        <>
          <dl className="configuracoes__dados">
            <Linha rotulo="Estado">
              <Estado valor={valor.estado} />
            </Linha>
          </dl>
          <Variaveis lista={valor.variaveis} />
        </>
      )}
    </Painel>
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
    <Painel
      titulo="Operação"
      texto="Versão e diagnóstico básico dos serviços, no momento em que a página abriu."
    >
      {falhou ? (
        <Falha
          texto="Não foi possível carregar o diagnóstico."
          onTentar={carregar}
        />
      ) : !valor ? (
        <p className="configuracoes__ajuda" role="status">
          Carregando…
        </p>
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
    </Painel>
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
    <Painel
      titulo="Contas internas"
      texto="As contas master técnico. Ficam ocultas para os demais papéis e só são criadas pelo comando de servidor. Somente leitura."
    >
      {falhou ? (
        <Falha
          texto="Não foi possível carregar as contas."
          onTentar={carregar}
        />
      ) : !valor ? (
        <p className="configuracoes__ajuda" role="status">
          Carregando…
        </p>
      ) : (
        <dl className="configuracoes__dados">
          {valor.map((c) => (
            <Linha key={c.id} rotulo={c.nome ?? c.email}>
              {`${c.email} · ${c.ultimoAcesso ? `último acesso em ${dataHora(c.ultimoAcesso)}` : "sem acesso"}${c.ativa ? "" : " · desativada"}`}
            </Linha>
          ))}
        </dl>
      )}
    </Painel>
  );
}

// ---------------------------------------------------------------------------

export function AdministracaoDoSistema({
  secao,
  servico = servicoDoSistemaDoServidor,
}: {
  readonly secao: SecaoDaAdministracao;
  readonly servico?: ServicoDoSistema;
}) {
  const grupo = useId();
  return (
    <div className="configuracoes">
      <PageHeader
        headingLevel={1}
        titleId={ADMINISTRACAO_TITULO_ID}
        title="Administração do Sistema"
        description="Integrações, e-mail, armazenamento e operação. Só para o master técnico."
      />
      <div className="configuracoes__corpo">
        <nav
          className="configuracoes__navegacao"
          aria-label="Administração do Sistema"
        >
          <p className="configuracoes__grupo" id={grupo}>
            Sistema
          </p>
          <ul className="configuracoes__itens" aria-labelledby={grupo}>
            {SECOES.map((s) => (
              <li key={s.id}>
                <a
                  className={
                    s.id === secao
                      ? "configuracoes__item configuracoes__item--atual"
                      : "configuracoes__item"
                  }
                  href={rotaDaSecao(s.id)}
                  {...(s.id === secao
                    ? { "aria-current": "page" as const }
                    : {})}
                >
                  <span className="configuracoes__item-icone">{s.icone}</span>
                  {s.rotulo}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="seguranca__painel">
          {secao === "integracoes" ? (
            <SecaoIntegracoes servico={servico} />
          ) : null}
          {secao === "email" ? <SecaoEmail servico={servico} /> : null}
          {secao === "armazenamento" ? (
            <SecaoArmazenamento servico={servico} />
          ) : null}
          {secao === "operacao" ? <SecaoOperacao servico={servico} /> : null}
          {secao === "contas-internas" ? (
            <SecaoContasInternas servico={servico} />
          ) : null}
        </div>
      </div>
    </div>
  );
}

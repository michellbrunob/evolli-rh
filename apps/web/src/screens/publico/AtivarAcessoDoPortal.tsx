/**
 * T224 — D3: a ativação do acesso ao Portal, aberta pelo link do convite
 * (`#/portal/ativar?token=...`). Pública, fora do shell, em duas etapas:
 *
 * 1. **Confirmar identidade** — o CPF da pessoa convidada (o servidor
 *    confere com o cadastro; 5 erros revogam o link).
 * 2. **Criar acesso** — e-mail para avisos e celular (se mudarem, vão ao RH
 *    aprovar), senha com medidor e regras ao vivo, confirmação e aceite dos
 *    termos. "Criar conta e entrar" só se habilita com tudo certo; a nota
 *    abaixo diz o primeiro motivo pendente.
 *
 * O token sai do endereço assim que a tela abre e fica só em memória. Senha e
 * CPF nunca vão para URL, armazenamento do navegador ou log.
 */
import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import {
  abrirConvite,
  avisarQueNaoSou,
  concluirAtivacao,
  confirmarIdentidade,
  ErroDoPortal,
} from "../../api/portalClient";
import { MarcaEvolli } from "../../app/marca/MarcaEvolli";
import { tokenDaAtivacao } from "../../app/rotaPublica";
import { Button, Modal } from "../../components";
import { plural } from "../../format/plural";
import {
  IconeAviso,
  IconeCadeado,
  IconeEmail,
  IconeInformacao,
  IconeMostrarSenha,
  IconeOcultarSenha,
  IconeTelefone,
  IconeVoltar,
  IconeAvancar,
  IconeVisto,
} from "../../ui/icones";
import { RodapePublico } from "./RodapePublico";
import "./AcessoDoPortal.css";

// ---------------------------------------------------------------- regras

/** As regras da senha do Portal (as mesmas do servidor). */
export function regrasDaSenha(senha: string, confirmacao: string) {
  const tamanho = Array.from(senha).length;
  return {
    tamanho: tamanho >= 8 && tamanho <= 256,
    letraENumero: /\p{L}/u.test(senha) && /\d/.test(senha),
    iguais: senha.length > 0 && senha === confirmacao,
  };
}

/** Força de 0 a 4 (o medidor de 4 segmentos). */
export function forcaDaSenha(senha: string): 0 | 1 | 2 | 3 | 4 {
  if (senha.length === 0) return 0;
  let pontos = 0;
  if (senha.length >= 8) pontos += 1;
  if (senha.length >= 12) pontos += 1;
  if (/[a-z]/.test(senha) && /[A-Z]/.test(senha)) pontos += 1;
  if (/\d/.test(senha) && /[^\p{L}\d]/u.test(senha)) pontos += 1;
  if (!/\d/.test(senha) || !/\p{L}/u.test(senha)) pontos = Math.min(pontos, 1);
  return Math.max(1, Math.min(4, pontos)) as 1 | 2 | 3 | 4;
}

const ROTULO_DA_FORCA = ["", "Fraca", "Razoável", "Boa", "Forte"] as const;

/** "000.000.000-00" enquanto digita; letras são descartadas. */
export function mascararCpf(texto: string): string {
  const d = texto.replace(/\D/g, "").slice(0, 11);
  return [d.slice(0, 3), d.slice(3, 6), d.slice(6, 9)]
    .filter(Boolean)
    .join(".")
    .concat(d.length > 9 ? `-${d.slice(9)}` : "");
}

/** "(00) 00000-0000" enquanto digita; letras são descartadas. */
export function mascararTelefone(texto: string): string {
  let d = texto.replace(/\D/g, "");
  if (d.startsWith("55") && d.length > 11) d = d.slice(2);
  d = d.slice(0, 11);
  if (d.length <= 2) return d.length ? `(${d}` : "";
  const ddd = d.slice(0, 2);
  const resto = d.slice(2);
  const meio = resto.length > 8 ? 5 : 4;
  return resto.length > meio
    ? `(${ddd}) ${resto.slice(0, meio)}-${resto.slice(meio)}`
    : `(${ddd}) ${resto}`;
}

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

// ---------------------------------------------------------------- tela

type Etapa =
  | { tipo: "carregando" }
  | { tipo: "invalido"; motivo: "invalido" | "expirado" | "usado" | "falha" }
  | { tipo: "identidade" }
  | { tipo: "acesso"; emailLogin: string }
  | { tipo: "pronto" }
  /** "Não é <nome>?": o link foi cancelado e o RH avisado. */
  | { tipo: "contestado" };

function motivoDoErro(e: unknown): "invalido" | "expirado" | "usado" | "falha" {
  if (e instanceof ErroDoPortal) {
    if (e.codigo === "convite_expirado") return "expirado";
    if (e.codigo === "convite_usado") return "usado";
    if (e.codigo === "convite_invalido") return "invalido";
  }
  return "falha";
}

export function AtivarAcessoDoPortal({
  hashInicial = window.location.hash,
}: {
  readonly hashInicial?: string;
}) {
  const [token] = useState(() => tokenDaAtivacao(hashInicial));
  const [etapa, setEtapa] = useState<Etapa>(() =>
    token ? { tipo: "carregando" } : { tipo: "invalido", motivo: "invalido" },
  );
  const [convite, setConvite] = useState<{
    primeiroNome: string;
    empresa: string;
  } | null>(null);
  const [cpf, setCpf] = useState("");
  const [telefone, setTelefone] = useState("");
  const [emailAvisos, setEmailAvisos] = useState("");

  // O token sai do endereço (e do histórico): fica só em memória.
  useEffect(() => {
    if (token) window.history.replaceState(null, "", "#/portal/ativar");
  }, [token]);

  useEffect(() => {
    if (!token) return;
    let vivo = true;
    abrirConvite(token).then(
      (c) => {
        if (!vivo) return;
        setConvite(c);
        setEtapa({ tipo: "identidade" });
      },
      (e) => {
        if (vivo) setEtapa({ tipo: "invalido", motivo: motivoDoErro(e) });
      },
    );
    return () => {
      vivo = false;
    };
  }, [token]);

  useEffect(() => {
    document.title = "Ativar acesso ao Portal · Evolli";
  }, []);

  const voltar =
    etapa.tipo === "acesso" ? (
      <button
        type="button"
        className="acesso-portal__voltar"
        onClick={() => setEtapa({ tipo: "identidade" })}
      >
        <IconeVoltar tamanho={16} />
        Voltar
      </button>
    ) : (
      <a className="acesso-portal__voltar" href="#/">
        Voltar para o login
      </a>
    );

  let conteudo: ReactNode;
  if (etapa.tipo === "carregando") {
    conteudo = (
      <p className="acesso-portal__estado" role="status">
        Abrindo o convite…
      </p>
    );
  } else if (etapa.tipo === "invalido") {
    conteudo = <LinkInvalido motivo={etapa.motivo} />;
  } else if (etapa.tipo === "identidade" && convite && token) {
    conteudo = (
      <EtapaIdentidade
        token={token}
        convite={convite}
        cpf={cpf}
        onCpf={setCpf}
        onConfirmada={(r) => {
          setTelefone(r.telefone ? mascararTelefone(r.telefone) : "");
          setEmailAvisos((atual) => atual || r.emailLogin);
          setEtapa({ tipo: "acesso", emailLogin: r.emailLogin });
        }}
        onLinkInvalido={(m) => setEtapa({ tipo: "invalido", motivo: m })}
        onContestado={() => setEtapa({ tipo: "contestado" })}
      />
    );
  } else if (etapa.tipo === "contestado") {
    conteudo = (
      <section
        className="acesso-portal__invalido"
        aria-labelledby="ativar-contestado"
        role="status"
      >
        <span className="acesso-portal__selo acesso-portal__selo--ok">
          <IconeVisto tamanho={28} />
        </span>
        <h1 id="ativar-contestado" className="acesso-portal__titulo">
          Avisamos o RH
        </h1>
        <p className="acesso-portal__texto">
          Este link foi cancelado e ninguém mais consegue usá-lo. O RH da
          empresa vai conferir o cadastro. Você pode fechar esta página.
        </p>
      </section>
    );
  } else if (etapa.tipo === "acesso" && token) {
    conteudo = (
      <EtapaAcesso
        token={token}
        cpf={cpf}
        emailLogin={etapa.emailLogin}
        emailAvisos={emailAvisos}
        onEmailAvisos={setEmailAvisos}
        telefone={telefone}
        onTelefone={setTelefone}
        onPronto={() => setEtapa({ tipo: "pronto" })}
        onLinkInvalido={(m) => setEtapa({ tipo: "invalido", motivo: m })}
      />
    );
  } else {
    conteudo = (
      <div className="acesso-portal__pronto" role="status">
        <span className="acesso-portal__selo acesso-portal__selo--ok">
          <IconeVisto tamanho={28} />
        </span>
        <h1 className="acesso-portal__titulo">Acesso criado</h1>
        <p className="acesso-portal__texto">Abrindo o Portal…</p>
      </div>
    );
  }

  return (
    <div className="acesso-portal">
      <header className="acesso-portal__topo">
        <MarcaEvolli altura={28} />
        {etapa.tipo === "pronto" ? null : voltar}
      </header>
      <main className="acesso-portal__area">{conteudo}</main>
      <RodapePublico />
    </div>
  );
}

/** Os 2 cartões de ajuda do convite (etapa 1 e link inválido). */
function AjudasDoConvite() {
  return (
    <div className="acesso-portal__ajudas">
      <p className="acesso-portal__ajuda">
        <IconeInformacao tamanho={20} />
        <span>
          <strong>Já criou sua senha?</strong> Entre normalmente pela{" "}
          <a href="#/">tela de login</a>.
        </span>
      </p>
      <p className="acesso-portal__ajuda">
        <IconeInformacao tamanho={20} />
        <span>
          <strong>Não precisa criar outra conta.</strong> O acesso ao Portal
          nasce deste convite, ligado ao seu cadastro na empresa.
        </span>
      </p>
    </div>
  );
}

function LinkInvalido({
  motivo,
}: {
  readonly motivo: "invalido" | "expirado" | "usado" | "falha";
}) {
  const titulo =
    motivo === "expirado"
      ? "Este link venceu"
      : motivo === "usado"
        ? "Este link já foi usado"
        : motivo === "falha"
          ? "Não foi possível abrir o convite"
          : "Este link não vale";
  const texto =
    motivo === "expirado"
      ? "O convite vale por 7 dias. Peça um link novo: ele chega no mesmo e-mail."
      : motivo === "usado"
        ? "O acesso já foi criado com este convite. Entre com o seu e-mail e a senha que você criou."
        : motivo === "falha"
          ? "Verifique a sua conexão e abra o link de novo."
          : "Confira se você abriu o link completo do e-mail, ou peça um link novo.";
  return (
    <section
      className="acesso-portal__invalido"
      aria-labelledby="ativar-titulo"
    >
      <span className="acesso-portal__selo acesso-portal__selo--aviso">
        <IconeAviso tamanho={28} />
      </span>
      <h1 id="ativar-titulo" className="acesso-portal__titulo" tabIndex={-1}>
        {titulo}
      </h1>
      <p className="acesso-portal__texto">{texto}</p>
      <div className="acesso-portal__acoes">
        {motivo === "usado" ? null : (
          <a
            className="evolli-button evolli-button--primary"
            href="#/portal/primeiro-acesso"
          >
            Pedir um link novo
          </a>
        )}
        <a
          className={
            motivo === "usado"
              ? "evolli-button evolli-button--primary"
              : "evolli-button evolli-button--secondary"
          }
          href="#/"
        >
          Entrar com e-mail e senha
        </a>
      </div>
      <AjudasDoConvite />
    </section>
  );
}

function Etapas({ atual }: { readonly atual: 1 | 2 }) {
  const nome = atual === 1 ? "Confirmar identidade" : "Criar acesso";
  return (
    <div
      className="acesso-portal__etapas"
      role="group"
      aria-label={`Etapa ${atual} de 2: ${nome}`}
    >
      <div className="acesso-portal__etapas-texto" aria-hidden="true">
        <span className="acesso-portal__etapas-numero">Etapa {atual} de 2</span>
        <span>{nome}</span>
      </div>
      <div className="acesso-portal__barras" aria-hidden="true">
        <span className="acesso-portal__barra acesso-portal__barra--cheia" />
        <span
          className={
            atual === 2
              ? "acesso-portal__barra acesso-portal__barra--cheia"
              : "acesso-portal__barra"
          }
        />
      </div>
    </div>
  );
}

function iniciaisDaEmpresa(nome: string): string {
  const p = nome.trim().split(/\s+/).filter(Boolean);
  return (
    (p[0]?.[0] ?? "") + (p.length > 1 ? (p[p.length - 1]![0] ?? "") : "")
  ).toUpperCase();
}

function EtapaIdentidade({
  token,
  convite,
  cpf,
  onCpf,
  onConfirmada,
  onLinkInvalido,
  onContestado,
}: {
  readonly token: string;
  readonly convite: { primeiroNome: string; empresa: string };
  readonly cpf: string;
  readonly onCpf: (v: string) => void;
  readonly onConfirmada: (r: {
    emailLogin: string;
    telefone: string | null;
  }) => void;
  readonly onLinkInvalido: (
    m: "invalido" | "expirado" | "usado" | "falha",
  ) => void;
  readonly onContestado: () => void;
}) {
  const id = useId();
  const dicaId = `${id}-dica`;
  const [confirmarAviso, setConfirmarAviso] = useState(false);
  const [avisando, setAvisando] = useState(false);
  const [erroDoAviso, setErroDoAviso] = useState<string | null>(null);

  async function avisarRh() {
    if (avisando) return;
    setAvisando(true);
    setErroDoAviso(null);
    try {
      await avisarQueNaoSou(token);
      onContestado();
    } catch (x) {
      if (x instanceof ErroDoPortal && x.codigo?.startsWith("convite_")) {
        onLinkInvalido(motivoDoErro(x));
        return;
      }
      setErroDoAviso("Não foi possível avisar agora. Tente de novo.");
    } finally {
      setAvisando(false);
    }
  }
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const campoRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    campoRef.current?.focus();
  }, []);

  async function continuar(e: FormEvent) {
    e.preventDefault();
    if (enviando) return;
    const digitos = cpf.replace(/\D/g, "");
    if (digitos.length !== 11) {
      setErro("Digite os 11 números do seu CPF.");
      campoRef.current?.focus();
      return;
    }
    setEnviando(true);
    setErro(null);
    try {
      onConfirmada(await confirmarIdentidade(token, digitos));
    } catch (x) {
      if (x instanceof ErroDoPortal && x.codigo === "cpf_nao_confere") {
        if (x.restantes === 0) {
          onLinkInvalido("invalido");
          return;
        }
        setErro(
          `O CPF não confere com o cadastro. ${
            x.restantes === null
              ? ""
              : `${x.restantes === 1 ? "Resta" : "Restam"} ${plural(x.restantes, "tentativa", "tentativas")}.`
          }`.trim(),
        );
      } else if (x instanceof ErroDoPortal && x.codigo === "cpf_ausente") {
        setErro(
          "Seu cadastro ainda não tem CPF. Fale com o RH da sua empresa para completar.",
        );
      } else if (
        x instanceof ErroDoPortal &&
        x.codigo?.startsWith("convite_")
      ) {
        onLinkInvalido(motivoDoErro(x));
        return;
      } else if (x instanceof ErroDoPortal && x.status === 429) {
        setErro("Muitas tentativas. Aguarde alguns minutos e tente de novo.");
      } else {
        setErro("Não foi possível conferir agora. Tente de novo.");
      }
      campoRef.current?.focus();
    } finally {
      setEnviando(false);
    }
  }

  return (
    <>
      <Etapas atual={1} />
      <p className="acesso-portal__pilula">
        <span className="acesso-portal__monograma" aria-hidden="true">
          {iniciaisDaEmpresa(convite.empresa)}
        </span>
        {convite.empresa} convidou você
      </p>
      <h1 className="acesso-portal__titulo">Olá, {convite.primeiroNome}!</h1>
      <p className="acesso-portal__texto">
        Para começar, confirme que é você: informe o seu CPF.
      </p>
      <form
        className="acesso-portal__form"
        onSubmit={(e) => void continuar(e)}
        noValidate
      >
        <div className="acesso-portal__campo">
          <label htmlFor={id}>CPF</label>
          <input
            id={id}
            ref={campoRef}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            placeholder="000.000.000-00"
            value={cpf}
            aria-invalid={erro ? true : undefined}
            aria-describedby={dicaId}
            onChange={(e) => {
              onCpf(mascararCpf(e.target.value));
              setErro(null);
            }}
          />
          {erro ? (
            <p id={dicaId} className="acesso-portal__erro" role="alert">
              {erro}
            </p>
          ) : (
            <p id={dicaId} className="acesso-portal__dica">
              Só números. O CPF serve apenas para conferir o seu cadastro na
              empresa.
            </p>
          )}
        </div>
        <Button type="submit" variant="primary" disabled={enviando}>
          {enviando ? "Conferindo…" : "Continuar"}
          {enviando ? null : <IconeAvancar tamanho={16} />}
        </Button>
      </form>
      <div className="acesso-portal__nao-sou">
        {confirmarAviso ? (
          <div role="group" aria-label="Confirmar o aviso ao RH">
            <p>
              Vamos cancelar este link e avisar o RH da empresa para conferir o
              cadastro. Confirma?
            </p>
            <div className="acesso-portal__acoes acesso-portal__acoes--centro">
              <Button
                type="button"
                variant="primary"
                disabled={avisando}
                onClick={() => void avisarRh()}
              >
                {avisando ? "Avisando…" : "Sim, avisar o RH"}
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={avisando}
                onClick={() => setConfirmarAviso(false)}
              >
                Voltar
              </Button>
            </div>
            {erroDoAviso ? (
              <p className="acesso-portal__erro" role="alert">
                {erroDoAviso}
              </p>
            ) : null}
          </div>
        ) : (
          <p>
            Não é {convite.primeiroNome}?{" "}
            <button
              type="button"
              className="acesso-portal__link"
              onClick={() => setConfirmarAviso(true)}
            >
              Avise o RH
            </button>
          </p>
        )}
      </div>
      <AjudasDoConvite />
    </>
  );
}

function CampoDeSenha({
  id,
  rotulo,
  valor,
  onValor,
  placeholder,
  descritoPor,
}: {
  readonly id: string;
  readonly rotulo: string;
  readonly valor: string;
  readonly onValor: (v: string) => void;
  readonly placeholder: string;
  readonly descritoPor?: string;
}) {
  const [mostrar, setMostrar] = useState(false);
  return (
    <div className="acesso-portal__campo">
      <label htmlFor={id}>{rotulo}</label>
      <div className="acesso-portal__com-icone">
        <IconeCadeado tamanho={18} />
        <input
          id={id}
          type={mostrar ? "text" : "password"}
          autoComplete="new-password"
          placeholder={placeholder}
          value={valor}
          {...(descritoPor ? { "aria-describedby": descritoPor } : {})}
          onChange={(e) => onValor(e.target.value)}
        />
        <button
          type="button"
          className="acesso-portal__olho"
          aria-label={mostrar ? "Ocultar senha" : "Mostrar senha"}
          onClick={() => setMostrar((m) => !m)}
        >
          {mostrar ? (
            <IconeOcultarSenha tamanho={18} />
          ) : (
            <IconeMostrarSenha tamanho={18} />
          )}
        </button>
      </div>
    </div>
  );
}

const TEXTO_DOS_TERMOS = {
  termos: {
    titulo: "Termos de uso",
    paragrafos: [
      "O Portal do colaborador é o canal da sua empresa para você consultar os seus dados e fazer pedidos ao RH.",
      "O acesso é pessoal: não compartilhe a sua senha. Tudo o que é feito com a sua conta fica registrado.",
      "Pedidos de férias, ausências e alterações de dados só valem depois da resposta do RH.",
    ],
  },
  privacidade: {
    titulo: "Política de privacidade",
    paragrafos: [
      "Você vê só as suas informações. Ninguém do Portal vê os seus dados, salvo o RH da sua empresa.",
      "Usamos o seu CPF apenas para confirmar a sua identidade na ativação, e o e-mail e o celular para avisos do Portal.",
      "Os seus dados seguem a LGPD. Para dúvidas ou pedidos sobre eles, fale com o RH da sua empresa.",
    ],
  },
} as const;

function EtapaAcesso({
  token,
  cpf,
  emailLogin,
  emailAvisos,
  onEmailAvisos,
  telefone,
  onTelefone,
  onPronto,
  onLinkInvalido,
}: {
  readonly token: string;
  readonly cpf: string;
  readonly emailLogin: string;
  readonly emailAvisos: string;
  readonly onEmailAvisos: (v: string) => void;
  readonly telefone: string;
  readonly onTelefone: (v: string) => void;
  readonly onPronto: () => void;
  readonly onLinkInvalido: (
    m: "invalido" | "expirado" | "usado" | "falha",
  ) => void;
}) {
  const id = useId();
  const [senha, setSenha] = useState("");
  const [confirmacao, setConfirmacao] = useState("");
  const [aceite, setAceite] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [termos, setTermos] = useState<"termos" | "privacidade" | null>(null);
  const tituloRef = useRef<HTMLHeadingElement | null>(null);

  useEffect(() => {
    tituloRef.current?.focus();
  }, []);

  const regras = regrasDaSenha(senha, confirmacao);
  const forca = forcaDaSenha(senha);
  const digitosTelefone = telefone.replace(/\D/g, "");
  const telefoneOk =
    digitosTelefone.length === 0 || digitosTelefone.length >= 10;
  const pendencia = !EMAIL.test(emailAvisos.trim())
    ? "Informe um e-mail válido para os avisos."
    : !telefoneOk
      ? "Confira o celular: DDD e número."
      : !regras.tamanho || !regras.letraENumero
        ? "Crie uma senha que siga as regras."
        : !regras.iguais
          ? "Confirme a senha para continuar."
          : !aceite
            ? "Aceite os termos de uso e a política de privacidade."
            : null;

  async function criar(e: FormEvent) {
    e.preventDefault();
    if (pendencia || enviando) return;
    setEnviando(true);
    setErro(null);
    try {
      await concluirAtivacao({
        token,
        cpf: cpf.replace(/\D/g, ""),
        senha,
        emailAvisos: emailAvisos.trim(),
        ...(digitosTelefone ? { telefone: digitosTelefone } : {}),
      });
      setSenha("");
      setConfirmacao("");
      onPronto();
      // A sessão já existe: o Portal abre pelo portão de sessão de sempre.
      window.location.hash = "#/portal/inicio";
    } catch (x) {
      if (x instanceof ErroDoPortal) {
        if (x.codigo?.startsWith("convite_")) {
          onLinkInvalido(motivoDoErro(x));
          return;
        }
        setErro(
          x.codigo === "senha_fraca"
            ? "Essa senha é fácil de adivinhar. Escolha outra."
            : x.codigo === "email_em_uso"
              ? "Este e-mail já é o login de outra conta. Fale com o RH da sua empresa."
              : x.codigo === "dados_recusados"
                ? "Confira o e-mail e o celular informados."
                : x.status === 429
                  ? "Muitas tentativas. Aguarde alguns minutos e tente de novo."
                  : "Não foi possível criar o acesso agora. Tente de novo.",
        );
      } else {
        setErro("Não foi possível criar o acesso agora. Tente de novo.");
      }
    } finally {
      setEnviando(false);
    }
  }

  const Regra = ({ ok, children }: { ok: boolean; children: ReactNode }) => (
    <li
      className={
        ok
          ? "acesso-portal__regra acesso-portal__regra--ok"
          : "acesso-portal__regra"
      }
    >
      <span className="acesso-portal__regra-marca" aria-hidden="true">
        {ok ? <IconeVisto tamanho={14} /> : null}
      </span>
      {children}
      <span className="acesso-portal__so-leitor">
        {ok ? " (atendida)" : " (pendente)"}
      </span>
    </li>
  );

  return (
    <>
      <Etapas atual={2} />
      <h1 className="acesso-portal__titulo" ref={tituloRef} tabIndex={-1}>
        Crie seu acesso
      </h1>
      <p className="acesso-portal__texto">
        Confira os seus contatos e escolha uma senha.
      </p>
      <form
        className="acesso-portal__form"
        onSubmit={(e) => void criar(e)}
        noValidate
      >
        <div className="acesso-portal__campo">
          <label htmlFor={`${id}-email`}>E-mail pessoal</label>
          <div className="acesso-portal__com-icone">
            <IconeEmail tamanho={18} />
            <input
              id={`${id}-email`}
              type="email"
              autoComplete="email"
              placeholder="voce@email.com"
              value={emailAvisos}
              aria-describedby={`${id}-email-dica`}
              onChange={(e) => onEmailAvisos(e.target.value)}
            />
          </div>
          <p id={`${id}-email-dica`} className="acesso-portal__dica">
            Para os avisos do Portal. Seu login é <strong>{emailLogin}</strong>.
          </p>
        </div>
        <div className="acesso-portal__campo">
          <label htmlFor={`${id}-tel`}>Telefone</label>
          <div className="acesso-portal__com-icone">
            <IconeTelefone tamanho={18} />
            <input
              id={`${id}-tel`}
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              placeholder="(00) 00000-0000"
              value={telefone}
              aria-describedby={`${id}-tel-dica`}
              onChange={(e) => onTelefone(mascararTelefone(e.target.value))}
            />
          </div>
          <p id={`${id}-tel-dica`} className="acesso-portal__dica">
            Se você mudar o e-mail ou o celular, o RH confere antes de gravar no
            cadastro.
          </p>
        </div>
        <hr className="acesso-portal__divisor" />
        <CampoDeSenha
          id={`${id}-senha`}
          rotulo="Senha"
          valor={senha}
          onValor={setSenha}
          placeholder="Mínimo de 8 caracteres"
          descritoPor={`${id}-regras`}
        />
        {senha.length > 0 ? (
          <div className="acesso-portal__forca">
            <div className="acesso-portal__forca-barras" aria-hidden="true">
              {[1, 2, 3, 4].map((n) => (
                <span
                  key={n}
                  className={
                    n <= forca
                      ? `acesso-portal__forca-barra acesso-portal__forca-barra--${forca}`
                      : "acesso-portal__forca-barra"
                  }
                />
              ))}
            </div>
            <span className="acesso-portal__forca-rotulo">
              <span className="acesso-portal__so-leitor">Força da senha: </span>
              {ROTULO_DA_FORCA[forca]}
            </span>
          </div>
        ) : null}
        <CampoDeSenha
          id={`${id}-confirmacao`}
          rotulo="Confirmar senha"
          valor={confirmacao}
          onValor={setConfirmacao}
          placeholder="Repita a senha"
          descritoPor={`${id}-regras`}
        />
        <ul
          id={`${id}-regras`}
          className="acesso-portal__regras"
          aria-live="polite"
        >
          <Regra ok={regras.tamanho}>Pelo menos 8 caracteres</Regra>
          <Regra ok={regras.letraENumero}>Uma letra e um número</Regra>
          <Regra ok={regras.iguais}>As duas senhas são iguais</Regra>
        </ul>
        <div className="acesso-portal__aceite">
          <input
            id={`${id}-aceite`}
            type="checkbox"
            checked={aceite}
            onChange={(e) => setAceite(e.target.checked)}
          />
          <label htmlFor={`${id}-aceite`}>
            Li e aceito os{" "}
            <button
              type="button"
              className="acesso-portal__link"
              onClick={() => setTermos("termos")}
            >
              Termos de uso
            </button>{" "}
            e a{" "}
            <button
              type="button"
              className="acesso-portal__link"
              onClick={() => setTermos("privacidade")}
            >
              Política de privacidade
            </button>
            .
          </label>
        </div>
        {erro ? (
          <p className="acesso-portal__erro" role="alert">
            {erro}
          </p>
        ) : null}
        <Button
          type="submit"
          variant="primary"
          disabled={pendencia !== null || enviando}
        >
          {enviando ? "Criando…" : "Criar conta e entrar"}
        </Button>
        {pendencia ? (
          <p className="acesso-portal__pendencia" aria-live="polite">
            {pendencia}
          </p>
        ) : null}
      </form>
      <Modal
        aberto={termos !== null}
        titulo={termos ? TEXTO_DOS_TERMOS[termos].titulo : ""}
        onFechar={() => setTermos(null)}
      >
        {termos
          ? TEXTO_DOS_TERMOS[termos].paragrafos.map((p) => (
              <p key={p} className="acesso-portal__texto">
                {p}
              </p>
            ))
          : null}
      </Modal>
    </>
  );
}

/**
 * T224 — "Convidar o time para o Portal" (`#/portal-do-colaborador/convidar`):
 * os números do convite, a cobertura de e-mail (com a ação de completar os
 * e-mails por planilha), como o convite funciona (4 cartões com miniaturas
 * próprias), o que cada pessoa vê e não vê, as regras e a chamada final. Sem
 * lista de pessoas: ela fica na gaveta da página inicial. A trilha fica só na
 * barra do topo.
 */
import type { ReactNode } from "react";
import type { ResumoDosConvites } from "../../api/portalClient";
import { MarcaEvolli } from "../../app/marca/MarcaEvolli";
import { Button } from "../../components";
import { plural } from "../../format/plural";
import {
  IconeAvancar,
  IconeAviao,
  IconeBeneficios,
  IconeCadeado,
  IconeCancelar,
  IconeEmail,
  IconeEnviar,
  IconeEquipe,
  IconeEscudoNr1,
  IconePerfil,
  IconePesquisas,
  IconePessoas,
  IconeRelogio,
  IconeSucesso,
  IconeTentarDeNovo,
  IconeVer,
} from "../../ui/icones";
import { AtualizarEmails } from "./AtualizarEmails";
import { loteDosProntos } from "./regrasDoPortalRh";
import { PORTAL_RH_TITULO_ID } from "./tituloDoPortalRh";
import "./ConvidarOTime.css";

/** Nome fictício e neutro das miniaturas (nunca uma pessoa real). */
const NOME_DA_MINIATURA = "Alex";
const INICIAIS_DA_MINIATURA = "AL";

/** A nota do indicador "Com e-mail" (quem pode receber agora). */
export function notaDoComEmail(comEmail: number, convidados: number): string {
  if (convidados > 0) {
    return `Mais ${plural(convidados, "já convidado", "já convidados")}`;
  }
  return comEmail === 1 ? "Recebe o convite agora" : "Recebem o convite agora";
}

/** O texto da faixa final, com o plural dos sem e-mail. */
export function textoDaChamada(semEmail: number): string {
  const base = "Cada pessoa recebe um e-mail com link válido por 7 dias.";
  if (semEmail <= 0) return base;
  return semEmail === 1
    ? `${base} A pessoa sem e-mail pode ser convidada depois.`
    : `${base} As ${semEmail} pessoas sem e-mail podem ser convidadas depois.`;
}

const VE = [
  "Os próprios dados cadastrais",
  "Os próprios benefícios",
  "As pesquisas enviadas pela empresa",
  "Os próprios pedidos, férias e documentos",
];
const NAO_VE = [
  "Dados de outros colaboradores",
  "Salários e documentos do time",
  "Painéis e relatórios do RH",
  "Configurações da empresa",
];
const REGRAS: readonly { icone: ReactNode; titulo: string; texto: string }[] = [
  {
    icone: <IconeRelogio tamanho={18} />,
    titulo: "O link vale 7 dias",
    texto: "Depois disso, é só reenviar o convite.",
  },
  {
    icone: <IconeEmail tamanho={18} />,
    titulo: "E-mail é obrigatório",
    texto: "Quem está sem e-mail pode ser convidado depois.",
  },
  {
    icone: <IconeTentarDeNovo tamanho={18} />,
    titulo: "Dá para reenviar",
    texto: "Pela lista ou pela ficha de cada pessoa.",
  },
];

// ---------------------------------------------------------------- miniaturas

/** Envelope em contorno (decorativo). */
function Envelope({ className }: { readonly className: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 40 28"
      width="40"
      height="28"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <rect x="1" y="1" width="38" height="26" rx="4" />
      <path d="M2.5 3 20 16 37.5 3" />
    </svg>
  );
}

/** Ponteiro do mouse (decorativo). */
function Cursor() {
  return (
    <svg
      className="convidar-cena__cursor"
      viewBox="0 0 20 24"
      width="20"
      height="24"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M2 2v17l4.6-4.3 3 7 3-1.3-3-6.9H16L2 2Z"
        fill="var(--surface-canvas)"
        stroke="var(--color-ink)"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function CenaConvidar({ n }: { readonly n: number }) {
  return (
    <div
      className="convidar-passo__cena convidar-cena--convidar"
      aria-hidden="true"
    >
      <Envelope className="convidar-cena__envelope convidar-cena__envelope--1" />
      <Envelope className="convidar-cena__envelope convidar-cena__envelope--2" />
      <span className="convidar-cena__botao">
        <IconeEnviar tamanho={14} />
        {n > 0 ? `Convidar ${n}` : "Convidar"}
      </span>
      <Cursor />
    </div>
  );
}

function CenaEmail() {
  return (
    <div
      className="convidar-passo__cena convidar-cena--email"
      aria-hidden="true"
    >
      <div className="convidar-cena__papel">
        <div className="convidar-cena__papel-topo">
          <MarcaEvolli altura={12} decorativa />
          <span className="convidar-cena__avatar">{INICIAIS_DA_MINIATURA}</span>
        </div>
        <span className="convidar-cena__linha" />
        <span className="convidar-cena__linha convidar-cena__linha--media" />
        <span className="convidar-cena__linha convidar-cena__linha--curta" />
        <span className="convidar-cena__botao convidar-cena__botao--pequeno">
          Confirmar meu e-mail
        </span>
      </div>
    </div>
  );
}

function CenaSenha() {
  return (
    <div
      className="convidar-passo__cena convidar-cena--senha"
      aria-hidden="true"
    >
      <div className="convidar-cena__celular">
        <span className="convidar-cena__cadeado">
          <IconeCadeado tamanho={12} />
        </span>
        <span className="convidar-cena__rotulo">CPF</span>
        <span className="convidar-cena__campo">•••.456.789-••</span>
        <span className="convidar-cena__rotulo">Senha</span>
        <span className="convidar-cena__campo">••••••••</span>
        <span className="convidar-cena__botao convidar-cena__botao--pequeno">
          Criar conta
        </span>
      </div>
    </div>
  );
}

function CenaPortal() {
  return (
    <div
      className="convidar-passo__cena convidar-cena--portal"
      aria-hidden="true"
    >
      <div className="convidar-cena__tela">
        <span className="convidar-cena__ok">
          <IconeSucesso tamanho={14} />
        </span>
        <strong className="convidar-cena__ola">{`Olá, ${NOME_DA_MINIATURA}`}</strong>
        <span className="convidar-cena__atalho">
          <IconeBeneficios tamanho={12} /> Benefícios
        </span>
        <span className="convidar-cena__atalho">
          <IconePesquisas tamanho={12} /> Pesquisas
        </span>
        <span className="convidar-cena__atalho">
          <IconeAviao tamanho={12} /> Férias e holerite
        </span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- tela

export function ConvidarOTime({
  dados,
  enviando,
  onConvidar,
  onVerPrevia,
  onVoltar,
  onRecarregar,
}: {
  readonly dados: ResumoDosConvites;
  readonly enviando: boolean;
  readonly onConvidar: (ids: string[]) => void;
  readonly onVerPrevia: () => void;
  readonly onVoltar: () => void;
  readonly onRecarregar: () => void;
}) {
  const r = dados.resumo;
  const prontos = loteDosProntos(dados.pessoas);
  const convidar = `Convidar ${plural(prontos.length, "colaborador", "colaboradores")}`;
  const cobertura =
    r.ativos === 0 ? 0 : Math.round((r.comEmailNoCadastro / r.ativos) * 100);
  const semCobertura = r.ativos === 0 ? 0 : 100 - cobertura;

  const passos: readonly { titulo: string; texto: string; cena: ReactNode }[] =
    [
      {
        titulo: "Você envia o convite",
        texto: "Com um clique, para todas as pessoas que têm e-mail.",
        cena: <CenaConvidar n={prontos.length} />,
      },
      {
        titulo: "O time recebe o e-mail",
        texto: "Com o convite para o Portal do colaborador.",
        cena: <CenaEmail />,
      },
      {
        titulo: "Informa o CPF e cria a senha",
        texto: "Leva menos de 2 minutos, pelo celular ou computador.",
        cena: <CenaSenha />,
      },
      {
        titulo: "Acessa o Portal",
        texto: "Os próprios dados, benefícios e pesquisas num só lugar.",
        cena: <CenaPortal />,
      },
    ];

  return (
    <div className="portal-rh portal-rh-convidar">
      <header className="portal-rh-convidar__cabecalho">
        <div>
          <h1 id={PORTAL_RH_TITULO_ID} className="portal-rh__titulo">
            Convidar o time para o Portal
          </h1>
          <p className="portal-rh__subtitulo">
            Veja quem já pode receber o convite, quem ainda precisa de e-mail e
            como o acesso funciona.
          </p>
        </div>
        <div className="portal-rh-convidar__acoes">
          <Button type="button" variant="secondary" onClick={onVerPrevia}>
            Ver prévia do e-mail
          </Button>
          <Button
            type="button"
            disabled={prontos.length === 0 || enviando}
            onClick={() => onConvidar(prontos)}
          >
            <IconeEnviar tamanho={16} />
            {convidar}
          </Button>
        </div>
      </header>

      <ul className="portal-rh__indicadores" aria-label="Números do Portal">
        <Indicador
          tom="info"
          icone={<IconePessoas tamanho={18} />}
          rotulo="Colaboradores ativos"
          valor={r.ativos}
          nota="Base para o convite"
        />
        <Indicador
          tom="sucesso"
          icone={<IconeEmail tamanho={18} />}
          rotulo="Com e-mail"
          valor={r.comEmail}
          nota={notaDoComEmail(r.comEmail, r.convidados)}
        />
        <Indicador
          tom="atencao"
          icone={<IconeEquipe tamanho={18} />}
          rotulo="Sem e-mail"
          valor={r.semEmail}
          nota={
            r.semEmail === 1
              ? "Precisa de cadastro antes"
              : "Precisam de cadastro antes"
          }
        />
        <Indicador
          tom="neutro"
          icone={<IconePerfil tamanho={18} />}
          rotulo="No Portal"
          valor={r.noPortal}
          nota={r.noPortal === 1 ? "Já criou a conta" : "Já criaram a conta"}
        />
      </ul>

      <section
        className="portal-rh__cartao"
        aria-labelledby="portal-rh-cobertura"
      >
        <div className="portal-rh-cobertura__topo">
          <div>
            <h2 id="portal-rh-cobertura" className="portal-rh__cartao-titulo">
              {`${cobertura}% do time já tem e-mail cadastrado`}
            </h2>
            <p className="portal-rh__pessoa-sub">
              Quanto mais e-mails, mais gente recebe o convite de uma vez.
            </p>
          </div>
          <AtualizarEmails onConcluido={onRecarregar} />
        </div>
        <div
          className="convidar-barra"
          role="img"
          aria-label={`${plural(r.comEmailNoCadastro, "pessoa com e-mail", "pessoas com e-mail")} e ${plural(r.semEmail, "pessoa sem e-mail", "pessoas sem e-mail")}`}
        >
          {cobertura > 0 ? (
            <span
              className="convidar-barra__com"
              style={{ width: `${cobertura}%` }}
            />
          ) : null}
          {semCobertura > 0 ? (
            <span
              className="convidar-barra__sem"
              style={{ width: `${semCobertura}%` }}
            />
          ) : null}
        </div>
        <ul className="portal-rh__legenda-bolinhas">
          <li>
            <span
              className="portal-rh__bolinha portal-rh__bolinha--sucesso"
              aria-hidden="true"
            />
            {`${r.comEmailNoCadastro} com e-mail`}
          </li>
          <li>
            <span
              className="portal-rh__bolinha convidar-barra__bolinha-sem"
              aria-hidden="true"
            />
            {`${r.semEmail} sem e-mail`}
          </li>
        </ul>
      </section>

      <section className="portal-rh__cartao" aria-labelledby="portal-rh-como">
        <div className="portal-rh-cobertura__topo">
          <div>
            <h2 id="portal-rh-como" className="portal-rh__cartao-titulo">
              Como funciona o convite
            </h2>
            <p className="portal-rh__pessoa-sub">
              Em 4 passos, o time passa a acessar o Portal do colaborador.
            </p>
          </div>
          <button
            type="button"
            className="portal-rh__link"
            onClick={onVerPrevia}
          >
            <IconeVer tamanho={16} />
            Ver prévia do e-mail
          </button>
        </div>
        <ol className="convidar-passos">
          {passos.map((p, i) => (
            <li key={p.titulo} className="convidar-passo">
              {p.cena}
              <div className="convidar-passo__texto">
                <span className="convidar-passo__selo">{`Passo ${i + 1}`}</span>
                <strong className="convidar-passo__titulo">{p.titulo}</strong>
                <span className="portal-rh__pessoa-sub">{p.texto}</span>
              </div>
              {i < passos.length - 1 ? (
                <span className="convidar-passo__seta" aria-hidden="true">
                  <IconeAvancar tamanho={14} />
                </span>
              ) : null}
            </li>
          ))}
        </ol>
      </section>

      <section
        className="portal-rh__cartao"
        aria-labelledby="portal-rh-privacidade"
      >
        <h2 id="portal-rh-privacidade" className="portal-rh__cartao-titulo">
          Privacidade e regras
        </h2>
        <p className="portal-rh__pessoa-sub">
          O que cada pessoa vê no Portal e o que é bom saber antes de enviar.
        </p>
        <div className="convidar-privacidade">
          <div className="convidar-privacidade__faixa">
            <span className="convidar-privacidade__escudo" aria-hidden="true">
              <IconeEscudoNr1 tamanho={20} />
            </span>
            <div>
              <h3 className="convidar-privacidade__titulo">
                Acesso individual e seguro
              </h3>
              <p className="convidar-privacidade__texto">
                Cada pessoa entra com o próprio CPF e senha e vê só as próprias
                informações — nunca dados de outras pessoas nem informações
                sensíveis da empresa.
              </p>
            </div>
          </div>
          <div className="convidar-ve">
            <div className="convidar-ve__coluna">
              <h3 className="convidar-ve__titulo convidar-ve__titulo--ve">
                O colaborador vê
              </h3>
              <ul className="convidar-ve__lista convidar-ve__lista--ve">
                {VE.map((t) => (
                  <li key={t}>
                    <IconeSucesso tamanho={16} />
                    {t}
                  </li>
                ))}
              </ul>
            </div>
            <div className="convidar-ve__coluna">
              <h3 className="convidar-ve__titulo convidar-ve__titulo--nao">
                O colaborador não vê
              </h3>
              <ul className="convidar-ve__lista convidar-ve__lista--nao">
                {NAO_VE.map((t) => (
                  <li key={t}>
                    <IconeCancelar tamanho={16} />
                    {t}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
        <ul className="convidar-regras">
          {REGRAS.map((g) => (
            <li key={g.titulo} className="convidar-regra">
              <span className="convidar-regra__icone" aria-hidden="true">
                {g.icone}
              </span>
              <span className="convidar-regra__texto">
                <strong>{g.titulo}</strong>
                <span className="portal-rh__pessoa-sub">{g.texto}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section
        className="portal-rh-chamada"
        aria-labelledby="portal-rh-chamada-titulo"
      >
        <div>
          <h2
            id="portal-rh-chamada-titulo"
            className="portal-rh__cartao-titulo"
          >
            {prontos.length > 0
              ? `Tudo pronto para convidar ${plural(prontos.length, "pessoa", "pessoas")}`
              : "Ninguém para convidar agora"}
          </h2>
          <p className="portal-rh__pessoa-sub">{textoDaChamada(r.semEmail)}</p>
        </div>
        <div className="portal-rh-convidar__acoes">
          <Button type="button" variant="secondary" onClick={onVoltar}>
            Agora não
          </Button>
          <Button
            type="button"
            disabled={prontos.length === 0 || enviando}
            onClick={() => onConvidar(prontos)}
          >
            <IconeEnviar tamanho={16} />
            {convidar}
          </Button>
        </div>
      </section>
    </div>
  );
}

function Indicador({
  tom,
  icone,
  rotulo,
  valor,
  nota,
}: {
  readonly tom: "info" | "sucesso" | "atencao" | "neutro";
  readonly icone: ReactNode;
  readonly rotulo: string;
  readonly valor: number;
  readonly nota: string;
}) {
  return (
    <li className="portal-rh__indicador">
      <span className="portal-rh__indicador-rotulo">
        <span
          className={`portal-rh__icone-quadro portal-rh__icone-quadro--${tom}`}
          aria-hidden="true"
        >
          {icone}
        </span>
        {rotulo}
      </span>
      <span className="portal-rh__indicador-valor">{valor}</span>
      <span className="portal-rh__indicador-nota">{nota}</span>
    </li>
  );
}

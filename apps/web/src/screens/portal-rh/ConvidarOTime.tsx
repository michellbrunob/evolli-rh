/**
 * T224 — "Convidar o time para o Portal" (`#/portal-do-colaborador/convidar`):
 * os números do convite, a cobertura de e-mail (com a ação de completar os
 * e-mails por planilha), como o convite funciona, o que cada pessoa vê e não
 * vê, as regras e a chamada final. Sem lista de pessoas: ela fica na gaveta
 * da página inicial.
 */
import type { ReactNode } from "react";
import type { ResumoDosConvites } from "../../api/portalClient";
import { Button } from "../../components";
import { plural } from "../../format/plural";
import {
  IconeAvancar,
  IconeCadeado,
  IconeCancelar,
  IconeEmail,
  IconeEnviar,
  IconeEscudoNr1,
  IconePessoas,
  IconeRelogio,
  IconeSucesso,
  IconeTentarDeNovo,
  IconeVer,
} from "../../ui/icones";
import { AtualizarEmails } from "./AtualizarEmails";
import { loteDosProntos } from "./regrasDoPortalRh";
import { PORTAL_RH_TITULO_ID } from "./tituloDoPortalRh";

const PASSOS: readonly {
  titulo: string;
  texto: string;
  ilustracao: ReactNode;
}[] = [
  {
    titulo: "Você envia o convite",
    texto: "Com um clique, para todas as pessoas que têm e-mail.",
    ilustracao: (
      <span className="portal-rh-passo__mini portal-rh-passo__mini--botao">
        <IconeEnviar tamanho={14} /> Convidar
      </span>
    ),
  },
  {
    titulo: "A pessoa recebe o e-mail",
    texto: "Com o convite para o Portal e um link de uso único.",
    ilustracao: (
      <span className="portal-rh-passo__mini">
        <IconeEmail tamanho={18} /> Confirmar meu e-mail
      </span>
    ),
  },
  {
    titulo: "Confirma o CPF e cria a senha",
    texto: "Leva menos de 2 minutos, no celular ou no computador.",
    ilustracao: (
      <span className="portal-rh-passo__mini">
        <IconeCadeado tamanho={16} /> ***.***.***-**
      </span>
    ),
  },
  {
    titulo: "Entra no Portal",
    texto: "Os próprios dados, benefícios e pesquisas num só lugar.",
    ilustracao: (
      <span className="portal-rh-passo__mini portal-rh-passo__mini--ok">
        <IconeSucesso tamanho={16} /> Tudo certo
      </span>
    ),
  },
];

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
    texto: "Pela lista de quem ainda não está no Portal ou pela ficha.",
  },
];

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

  return (
    <div className="portal-rh portal-rh-convidar">
      <nav className="portal-rh__trilha" aria-label="Trilha">
        <a
          href="#/portal-do-colaborador"
          onClick={(e) => {
            e.preventDefault();
            onVoltar();
          }}
        >
          Portal
        </a>
        <span aria-hidden="true">/</span>
        <span aria-current="page">Convidar o time</span>
      </nav>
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
            <IconeVer tamanho={16} />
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
          nota={
            r.convidados > 0
              ? `Mais ${plural(r.convidados, "já convidado", "já convidados")}`
              : "Recebem o convite agora"
          }
        />
        <Indicador
          tom="atencao"
          icone={<IconeCancelar tamanho={18} />}
          rotulo="Sem e-mail"
          valor={r.semEmail}
          nota="Precisam de cadastro antes"
        />
        <Indicador
          tom="neutro"
          icone={<IconeSucesso tamanho={18} />}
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
          className="portal-rh__barra portal-rh__barra--dupla"
          role="img"
          aria-label={`${plural(r.comEmailNoCadastro, "pessoa com e-mail", "pessoas com e-mail")} e ${plural(r.semEmail, "pessoa sem e-mail", "pessoas sem e-mail")}`}
        >
          <span
            className="portal-rh__barra-com"
            style={{ width: `${cobertura}%` }}
          />
          <span
            className="portal-rh__barra-sem"
            style={{ width: `${r.ativos === 0 ? 0 : 100 - cobertura}%` }}
          />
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
              className="portal-rh__bolinha portal-rh__bolinha--atencao"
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
        <ol className="portal-rh-passo__lista">
          {PASSOS.map((p, i) => (
            <li key={p.titulo} className="portal-rh-passo">
              <div className="portal-rh-passo__ilustracao" aria-hidden="true">
                {p.ilustracao}
              </div>
              <span className="portal-rh-passo__selo">{`Passo ${i + 1}`}</span>
              <strong className="portal-rh-passo__titulo">{p.titulo}</strong>
              <span className="portal-rh__pessoa-sub">{p.texto}</span>
              {i < PASSOS.length - 1 ? (
                <span className="portal-rh-passo__seta" aria-hidden="true">
                  <IconeAvancar tamanho={16} />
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
        <p className="portal-rh-regras__faixa">
          <IconeEscudoNr1 tamanho={20} />
          <span>
            <strong>Acesso individual e seguro.</strong> Cada pessoa entra com o
            próprio CPF e senha e vê só as próprias informações, nunca dados de
            outras pessoas nem informações sensíveis da empresa.
          </span>
        </p>
        <div className="portal-rh__ve">
          <div>
            <h3 className="portal-rh__ve-titulo">O colaborador vê</h3>
            <ul className="portal-rh-regras__lista">
              {VE.map((t) => (
                <li key={t}>
                  <IconeSucesso tamanho={16} />
                  {t}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="portal-rh__ve-titulo">O colaborador não vê</h3>
            <ul className="portal-rh-regras__lista portal-rh-regras__lista--nao">
              {NAO_VE.map((t) => (
                <li key={t}>
                  <IconeCancelar tamanho={16} />
                  {t}
                </li>
              ))}
            </ul>
          </div>
        </div>
        <ul className="portal-rh-regras__cartoes">
          {REGRAS.map((g) => (
            <li key={g.titulo} className="portal-rh-regras__cartao">
              <span className="portal-rh__icone-quadro" aria-hidden="true">
                {g.icone}
              </span>
              <strong>{g.titulo}</strong>
              <span className="portal-rh__pessoa-sub">{g.texto}</span>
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
          <p className="portal-rh__pessoa-sub">
            {`Cada pessoa recebe um e-mail com link válido por 7 dias.${
              r.semEmail > 0
                ? ` ${r.semEmail === 1 ? "A pessoa sem e-mail pode ser convidada" : `As ${r.semEmail} pessoas sem e-mail podem ser convidadas`} depois.`
                : ""
            }`}
          </p>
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

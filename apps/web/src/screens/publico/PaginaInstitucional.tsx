/**
 * T224 — páginas públicas simples: Termos de uso (`#/termos`), Privacidade
 * (`#/privacidade`) e Central de ajuda (`#/ajuda`). Textos próprios e curtos;
 * a Central de ajuda completa (FAQ e tutoriais) é entrega futura.
 */
import { useEffect } from "react";
import { MarcaEvolli } from "../../app/marca/MarcaEvolli";
import { RodapePublico } from "./RodapePublico";
import "./AcessoDoPortal.css";

export type PaginaPublica = "termos" | "privacidade" | "ajuda" | "ajuda-portal";

interface Conteudo {
  readonly titulo: string;
  readonly secoes: readonly { titulo: string; paragrafos: readonly string[] }[];
}

const CONTEUDO: Record<PaginaPublica, Conteudo> = {
  "ajuda-portal": {
    titulo: "Central de ajuda",
    secoes: [
      {
        titulo: "Um dado está errado",
        paragrafos: [
          "Em “Meus dados”, use “Editar meus dados”. O RH confere e aprova a mudança. Cargo, contrato e documentos oficiais só o RH altera.",
        ],
      },
      {
        titulo: "Férias e ausências",
        paragrafos: [
          "Em “Férias e ausências”, escolha as datas e envie o pedido. Você acompanha a resposta ali mesmo e em “Solicitações”.",
        ],
      },
      {
        titulo: "Holerite e documentos",
        paragrafos: [
          "O holerite do mês fica em “Holerite”. Os seus documentos ficam na aba “Documentos” de “Meus dados”, onde você também anexa os seus.",
        ],
      },
      {
        titulo: "Trocar a senha",
        paragrafos: [
          "No menu da sua conta (a sua foto ou as suas iniciais, no alto), use “Alterar senha”.",
        ],
      },
      {
        titulo: "Ainda com dúvida?",
        paragrafos: ["Fale com o RH da sua empresa."],
      },
    ],
  },
  termos: {
    titulo: "Termos de uso",
    secoes: [
      {
        titulo: "Para que serve o Evolli",
        paragrafos: [
          "O Evolli é o sistema de RH da sua empresa. O painel é usado pela equipe de RH e o Portal do colaborador, por cada pessoa, para consultar os próprios dados e fazer pedidos.",
        ],
      },
      {
        titulo: "Sua conta",
        paragrafos: [
          "O acesso é pessoal e intransferível. Não compartilhe a senha. Tudo o que é feito com a sua conta fica registrado.",
          "Se perceber um acesso que não reconhece, troque a senha e avise o RH da sua empresa.",
        ],
      },
      {
        titulo: "Pedidos e informações",
        paragrafos: [
          "Pedidos de férias, ausências e mudanças de cadastro só valem depois da resposta do RH. As informações exibidas são as que a sua empresa mantém no sistema.",
        ],
      },
    ],
  },
  privacidade: {
    titulo: "Privacidade",
    secoes: [
      {
        titulo: "O que você vê",
        paragrafos: [
          "No Portal, você vê só as suas informações. Dados de outras pessoas, salários do time e painéis do RH ficam fora.",
        ],
      },
      {
        titulo: "Como seus dados são usados",
        paragrafos: [
          "O CPF confirma a sua identidade na ativação do acesso. O e-mail e o celular servem para os avisos do Portal.",
          "Os registros de uso guardam identificadores técnicos, nunca a sua senha.",
        ],
      },
      {
        titulo: "Seus direitos",
        paragrafos: [
          "Os dados seguem a LGPD. Para pedir acesso, correção ou tirar dúvidas sobre o tratamento, fale com o RH da sua empresa.",
        ],
      },
    ],
  },
  ajuda: {
    titulo: "Central de ajuda",
    secoes: [
      {
        titulo: "Primeiro acesso",
        paragrafos: [
          "Use o link do convite que chegou no seu e-mail. Ele vale por 7 dias. Se venceu, peça um novo em “Primeiro acesso”, na tela de entrada.",
        ],
      },
      {
        titulo: "Esqueci a senha",
        paragrafos: [
          "Na tela de entrada, use “Esqueci minha senha”. O link chega no e-mail da sua conta e vale por 20 minutos.",
        ],
      },
      {
        titulo: "Um dado está errado",
        paragrafos: [
          "Em “Meus dados”, use “Editar meus dados”. O RH confere e aprova a mudança. Cargo, contrato e documentos oficiais só o RH altera.",
        ],
      },
      {
        titulo: "Ainda com dúvida?",
        paragrafos: ["Fale com o RH da sua empresa."],
      },
    ],
  },
};

export function PaginaInstitucional({
  pagina,
}: {
  readonly pagina: PaginaPublica;
}) {
  const conteudo = CONTEUDO[pagina];
  useEffect(() => {
    document.title = `${conteudo.titulo} · Evolli`;
  }, [conteudo.titulo]);
  return (
    <div className="acesso-portal">
      <header className="acesso-portal__topo">
        <MarcaEvolli altura={28} />
        {pagina === "ajuda-portal" ? (
          <a className="acesso-portal__voltar" href="#/portal/inicio">
            Voltar ao Portal
          </a>
        ) : (
          <a className="acesso-portal__voltar" href="#/">
            Ir para a entrada
          </a>
        )}
      </header>
      <main
        className="acesso-portal__area acesso-portal__area--texto"
        aria-labelledby="pagina-publica-titulo"
      >
        <h1 id="pagina-publica-titulo" className="acesso-portal__titulo">
          {conteudo.titulo}
        </h1>
        {conteudo.secoes.map((s) => (
          <section key={s.titulo} className="acesso-portal__secao">
            <h2 className="acesso-portal__subtitulo">{s.titulo}</h2>
            {s.paragrafos.map((p) => (
              <p key={p} className="acesso-portal__texto">
                {p}
              </p>
            ))}
          </section>
        ))}
      </main>
      <RodapePublico />
    </div>
  );
}

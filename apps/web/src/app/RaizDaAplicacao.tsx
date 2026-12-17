/**
 * T216 — a raiz montada por `main.tsx`. Decide, pelo endereço, entre a página
 * pública (sem sessão) e o portão de sessão de sempre (`AutenticacaoApp`).
 *
 * Acompanha a troca do hash: colar outro link de pesquisa, ou sair dela para
 * o sistema, troca a árvore inteira — a página pública e o shell nunca
 * convivem.
 */
// T247 (AJ-24) — um só aviso flutuante de êxito para todo o sistema.
import { ProvedorDeAvisos } from "../ui/avisos";
import { Suspense, useEffect, useState } from "react";
import { telaSobDemanda } from "../versao/telaSobDemanda";
import {
  ehRedefinicaoDeSenha,
  paginaInstitucional,
  telaPublicaDoPortal,
  tokenDaAvaliacao,
  tokenDaPesquisaPublica,
} from "./rotaPublica";
import {
  rotaPublicaDeRecrutamento,
  type RotaPublicaDeRecrutamento,
} from "../screens/recrutamento/rotasDeRecrutamento";
// Os tokens valem para todas as páginas, públicas também (Termos,
// Privacidade, Ajuda, ativação): sem eles, abertas direto, vinham sem estilo.
import "./tokens.css";
import { TelaDeAbertura } from "./abertura/TelaDeAbertura";
import { BarraNoTopo } from "../ui/movimento";

// T216 — cada lado num pacote próprio: o link público baixa só a página de
// resposta (leve), sem o shell autenticado e as telas do sistema.
const AutenticacaoApp = telaSobDemanda(() =>
  import("./AutenticacaoApp").then((m) => ({ default: m.AutenticacaoApp })),
);
// T221 — R-05: a tela de redefinição de senha (link do e-mail).
const RedefinirSenha = telaSobDemanda(() =>
  import("./RedefinirSenha").then((m) => ({ default: m.RedefinirSenha })),
);
// T224 — a ativação do acesso ao Portal e o "Primeiro acesso" (públicas).
const AtivarAcessoDoPortal = telaSobDemanda(() =>
  import("../screens/publico/AtivarAcessoDoPortal").then((m) => ({
    default: m.AtivarAcessoDoPortal,
  })),
);
const PrimeiroAcessoDoPortal = telaSobDemanda(() =>
  import("../screens/publico/PrimeiroAcessoDoPortal").then((m) => ({
    default: m.PrimeiroAcessoDoPortal,
  })),
);
// T238 — R-189: a avaliação do atendimento pelo link do e-mail.
const AvaliarAtendimento = telaSobDemanda(() =>
  import("../screens/publico/AvaliarAtendimento").then((m) => ({
    default: m.AvaliarAtendimento,
  })),
);
// T224 — Termos de uso, Privacidade e Central de ajuda (públicas).
const PaginaInstitucional = telaSobDemanda(() =>
  import("../screens/publico/PaginaInstitucional").then((m) => ({
    default: m.PaginaInstitucional,
  })),
);
// T229 — Recrutamento público: carreiras, vaga, candidatura e cadastro no
// banco de talentos (um pacote leve, sem o shell).
const RecrutamentoPublico = telaSobDemanda(() =>
  import("../screens/publico/RecrutamentoPublico").then((m) => ({
    default: function PaginaPublicaDoRecrutamento({
      rota,
    }: {
      readonly rota: RotaPublicaDeRecrutamento;
    }) {
      if (rota.tela === "carreiras")
        return <m.CarreirasDaEmpresa codigo={rota.codigo} />;
      if (rota.tela === "cadastro")
        return <m.CadastroNoBancoDeTalentos codigo={rota.codigo} />;
      // T231 — o atalho com o endereço escolhido pela empresa.
      if (rota.tela === "endereco")
        return <m.CarreirasPorEndereco slug={rota.slug} />;
      // T232 — "Ver um exemplo": empresa e vagas fictícias, sem servidor.
      if (rota.tela === "exemplo") return <m.CarreirasDeExemplo />;
      if (rota.tela !== "vaga") return null;
      return (
        <m.VagaPublicaDaEmpresa
          codigoVaga={rota.codigoVaga}
          candidatura={rota.candidatura}
        />
      );
    },
  })),
);
// T231 — a pesquisa enviada ao candidato (pacote próprio).
const PesquisaDoCandidato = telaSobDemanda(() =>
  import("../screens/publico/PesquisaDoCandidato").then((m) => ({
    default: m.PesquisaDoCandidato,
  })),
);
const ResponderPesquisa = telaSobDemanda(() =>
  import("../screens/publico/ResponderPesquisa").then((m) => ({
    default: m.ResponderPesquisa,
  })),
);

export function RaizDaAplicacao() {
  const [token, setToken] = useState(() =>
    tokenDaPesquisaPublica(window.location.hash),
  );
  const [redefinicao, setRedefinicao] = useState(() =>
    ehRedefinicaoDeSenha(window.location.hash),
  );
  const [portal, setPortal] = useState(() =>
    telaPublicaDoPortal(window.location.hash),
  );
  const [institucional, setInstitucional] = useState(() =>
    paginaInstitucional(window.location.hash),
  );
  const [recrutamento, setRecrutamento] = useState(() =>
    rotaPublicaDeRecrutamento(window.location.hash),
  );
  const [avaliacao, setAvaliacao] = useState(() =>
    tokenDaAvaliacao(window.location.hash),
  );

  useEffect(() => {
    const aoMudar = () => {
      setToken(tokenDaPesquisaPublica(window.location.hash));
      setRedefinicao(ehRedefinicaoDeSenha(window.location.hash));
      setPortal(telaPublicaDoPortal(window.location.hash));
      setInstitucional(paginaInstitucional(window.location.hash));
      setRecrutamento(rotaPublicaDeRecrutamento(window.location.hash));
      setAvaliacao(tokenDaAvaliacao(window.location.hash));
    };
    // Colar o link na barra troca só o fragmento: o navegador avisa com
    // `popstate` e `hashchange` (a ordem varia); os dois valem.
    window.addEventListener("popstate", aoMudar);
    window.addEventListener("hashchange", aoMudar);
    return () => {
      window.removeEventListener("popstate", aoMudar);
      window.removeEventListener("hashchange", aoMudar);
    };
  }, []);

  // T252 — enquanto o código da tela chega, a abertura (nunca a tela em
  // branco); e a barra do topo das esperas com esqueleto, uma só.
  return (
    <ProvedorDeAvisos>
      <>
        <BarraNoTopo esqueleto />
        <Suspense fallback={<TelaDeAbertura mensagem="Carregando…" />}>
          {avaliacao !== null ? (
            <AvaliarAtendimento key={avaliacao} token={avaliacao} />
          ) : recrutamento?.tela === "pesquisa" ? (
            <PesquisaDoCandidato
              key={recrutamento.token}
              token={recrutamento.token}
            />
          ) : recrutamento !== null ? (
            <RecrutamentoPublico
              key={JSON.stringify(recrutamento)}
              rota={recrutamento}
            />
          ) : institucional !== null ? (
            <PaginaInstitucional pagina={institucional} />
          ) : portal === "ativar" ? (
            <AtivarAcessoDoPortal />
          ) : portal === "primeiro-acesso" ? (
            <PrimeiroAcessoDoPortal />
          ) : redefinicao ? (
            <RedefinirSenha />
          ) : token !== null ? (
            <ResponderPesquisa key={token} token={token} />
          ) : (
            <AutenticacaoApp />
          )}
        </Suspense>
      </>
    </ProvedorDeAvisos>
  );
}

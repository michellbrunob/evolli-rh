/**
 * T258 — módulo Folha de Pagamento (Remuneração › Folha de Pagamento),
 * docs/decisions/t258-folha-de-pagamento.md.
 *
 * Sete páginas, pelo endereço (`rotasDaFolha.ts`): o ano, a primeira folha, a
 * folha da competência, a prévia individual, os holerites, a configuração e as
 * colunas. Os valores
 * vêm do cadastro (linha do tempo salarial), de Benefícios e do que a
 * equipe lança; o Evolli calcula INSS e IRRF só para conferência, não
 * calcula FGTS e não transmite nada. RH, DP e o master técnico operam; o financeiro só consulta e
 * exporta; o servidor decide cada requisição.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { type ClienteDaFolha, folhaClient } from "../../api/folhaClient";
import {
  type ClienteDosHolerites,
  holeritesClient,
} from "../../api/holeritesClient";
import { useGuardaDeSaida } from "../../app/guardaDeSaida";
import { diaCivilDeHoje } from "../../format/data";
import { AvisoFlutuante, type ConteudoDoAviso } from "../../ui/AvisoFlutuante";
import { AnoDaFolhaTela } from "./AnoDaFolhaTela";
import { ColunasDaFolhaTela } from "./ColunasDaFolhaTela";
import { ConfiguracaoDaFolhaTela } from "./ConfiguracaoDaFolhaTela";
import { FolhaDaCompetenciaTela } from "./FolhaDaCompetenciaTela";
import { HoleritesTela } from "./holerites/HoleritesTela";
import { PreviaDaPessoaTela } from "./PreviaDaPessoaTela";
import { PrimeiraFolhaTela } from "./PrimeiraFolhaTela";
import {
  type RotaDaFolha,
  fragmentoDaRotaDaFolha,
  rotaDaFolhaDoFragmento,
} from "./rotasDaFolha";
import { FOLHA_TITULO_ID } from "./textosDaFolha";
import "./Folha.css";

export { FOLHA_TITULO_ID };

/** O mês corrente (AAAA-MM) no fuso de negócio. */
function competenciaDeHoje(agora: Date = new Date()): string {
  return diaCivilDeHoje(agora).slice(0, 7);
}

/** O dia de hoje; em outra competência (testes), o dia 1º dela. */
function diaDeHoje(competencia: string): string {
  const dia = diaCivilDeHoje();
  return dia.startsWith(competencia) ? dia : `${competencia}-01`;
}

export function FolhaModulo({
  cliente = folhaClient,
  holerites = holeritesClient,
  onAbrirFicha,
  semEmpresa = false,
  hoje = competenciaDeHoje(),
}: {
  readonly cliente?: ClienteDaFolha;
  readonly holerites?: ClienteDosHolerites;
  readonly onAbrirFicha: (colaboradorId: string) => void;
  /** Acesso global sem empresa ativa: pede a escolha, sem consultar nada. */
  readonly semEmpresa?: boolean;
  /** Para testes: a competência de hoje. */
  readonly hoje?: string;
}) {
  const [rota, setRota] = useState<RotaDaFolha>(
    () =>
      rotaDaFolhaDoFragmento(window.location.hash) ?? {
        tela: "ano",
        ano: null,
      },
  );
  const [aviso, setAviso] = useState<ConteudoDoAviso | null>(null);
  // Do êxito da primeira folha direto para quem ficou de fora.
  const [incluirNa, setIncluirNa] = useState<string | null>(null);

  useEffect(() => {
    const aoMudar = () => {
      const r = rotaDaFolhaDoFragmento(window.location.hash);
      if (r) setRota(r);
    };
    window.addEventListener("hashchange", aoMudar);
    return () => window.removeEventListener("hashchange", aoMudar);
  }, []);

  const guarda = useGuardaDeSaida();
  const guardaRef = useRef(guarda);
  guardaRef.current = guarda;

  const ir = useCallback((r: RotaDaFolha, trocar = false) => {
    setIncluirNa(null);
    setRota(r);
    const fragmento = fragmentoDaRotaDaFolha(r);
    if (window.location.hash !== fragmento) {
      if (trocar) window.history.replaceState(null, "", fragmento);
      else window.location.hash = fragmento;
    }
    // Página nova: do começo (sem animação); trocar só o ano fica onde está.
    if (!trocar || r.tela !== "ano") document.documentElement.scrollTop = 0;
  }, []);

  /** Sair de uma tela com edição pendente pede a confirmação de sempre. */
  const irPara = useCallback(
    (r: RotaDaFolha, trocar = false) =>
      guardaRef.current.solicitarSaida({ executar: () => ir(r, trocar) }),
    [ir],
  );

  const avisar = useCallback(
    (
      titulo: string,
      tom: "sucesso" | "erro" = "sucesso",
      texto?: string,
      acao?: ConteudoDoAviso["acao"],
    ) =>
      setAviso({
        id: Date.now(),
        titulo,
        tom,
        ...(texto ? { texto } : {}),
        ...(acao ? { acao } : {}),
      }),
    [],
  );

  if (semEmpresa)
    return (
      <div className="folha">
        <h1 id={FOLHA_TITULO_ID} className="folha__titulo" tabIndex={-1}>
          Folha de Pagamento
        </h1>
        <p className="folha__suave" role="status">
          Escolha uma empresa ativa no menu para ver a folha.
        </p>
      </div>
    );

  let pagina;
  if (rota.tela === "configuracao") {
    pagina = (
      <ConfiguracaoDaFolhaTela
        cliente={cliente}
        onVoltar={() => irPara({ tela: "ano", ano: null })}
        onColunas={() => irPara({ tela: "colunas", folhaId: null })}
        onAviso={avisar}
      />
    );
  } else if (rota.tela === "colunas") {
    const deFolha = rota.folhaId;
    pagina = (
      <ColunasDaFolhaTela
        key={deFolha ?? "empresa"}
        cliente={cliente}
        folhaId={deFolha}
        onVoltar={() =>
          irPara(
            deFolha
              ? { tela: "folha", folhaId: deFolha }
              : { tela: "configuracao" },
          )
        }
        onAviso={avisar}
      />
    );
  } else if (rota.tela === "primeira") {
    pagina = (
      <PrimeiraFolhaTela
        cliente={cliente}
        hoje={hoje}
        onVoltar={() => irPara({ tela: "ano", ano: null })}
        onAbrir={(folhaId) => ir({ tela: "folha", folhaId })}
        onVerFora={(folhaId) => {
          ir({ tela: "folha", folhaId });
          setIncluirNa(folhaId);
        }}
        onCadastrar={() => {
          window.location.hash = "#/pessoas/colaboradores";
        }}
        onAviso={avisar}
      />
    );
  } else if (rota.tela === "folha") {
    pagina = (
      <FolhaDaCompetenciaTela
        key={rota.folhaId}
        cliente={cliente}
        folhaId={rota.folhaId}
        hoje={hoje}
        incluirAoAbrir={incluirNa === rota.folhaId}
        onVoltar={(ano) => irPara({ tela: "ano", ano })}
        onAbrirFolha={(folhaId) => irPara({ tela: "folha", folhaId })}
        onAbrirPessoa={(folhaPessoaId) =>
          irPara({ tela: "pessoa", folhaId: rota.folhaId, folhaPessoaId })
        }
        onColunas={() => irPara({ tela: "colunas", folhaId: rota.folhaId })}
        onHolerites={() =>
          irPara({
            tela: "holerites",
            folhaId: rota.folhaId,
            parte: "lista",
            tipo: "mensal",
            colaboradorId: null,
          })
        }
        onAviso={avisar}
      />
    );
  } else if (rota.tela === "holerites") {
    pagina = (
      <HoleritesTela
        key={rota.folhaId}
        cliente={holerites}
        rota={rota}
        onIr={irPara}
        onVoltar={() => irPara({ tela: "folha", folhaId: rota.folhaId })}
        onAviso={avisar}
      />
    );
  } else if (rota.tela === "pessoa") {
    pagina = (
      <PreviaDaPessoaTela
        key={rota.folhaPessoaId}
        cliente={cliente}
        folhaId={rota.folhaId}
        folhaPessoaId={rota.folhaPessoaId}
        onVoltar={() => irPara({ tela: "folha", folhaId: rota.folhaId })}
        // Passar de pessoa em pessoa não enche o histórico: voltar vai à folha.
        onAbrirPessoa={(folhaPessoaId) =>
          irPara({ tela: "pessoa", folhaId: rota.folhaId, folhaPessoaId }, true)
        }
        onAbrirFolha={(folhaId) => irPara({ tela: "folha", folhaId })}
        onColunas={() => irPara({ tela: "colunas", folhaId: rota.folhaId })}
        onAbrirFicha={onAbrirFicha}
        onAviso={avisar}
      />
    );
  } else {
    pagina = (
      <AnoDaFolhaTela
        cliente={cliente}
        ano={rota.ano ?? Number(hoje.slice(0, 4))}
        hoje={hoje}
        dia={diaDeHoje(hoje)}
        onAno={(ano) => ir({ tela: "ano", ano }, true)}
        onAbrir={(folhaId) => irPara({ tela: "folha", folhaId })}
        onConfigurar={() => irPara({ tela: "configuracao" })}
        onPrimeiraFolha={() => irPara({ tela: "primeira" })}
        onAviso={avisar}
      />
    );
  }

  return (
    <>
      {pagina}
      <AvisoFlutuante aviso={aviso} onFechar={() => setAviso(null)} />
    </>
  );
}

/**
 * T224 — Portal do colaborador, lado do RH (D2, D5).
 *
 * Duas páginas e uma gaveta:
 * - **Página inicial** (`#/portal-do-colaborador`): a saudação, o cartão
 *   "Primeiros passos", as aprovações que chegam pelo Portal (alterações de
 *   dados e pedidos) e, ao lado, "Convites do Portal";
 * - **Convidar o time** (`#/portal-do-colaborador/convidar`): números,
 *   cobertura de e-mail, como funciona, privacidade e regras;
 * - **gaveta** "Quem ainda não está no Portal" (de "Ver todos").
 *
 * O envio em lote confirma antes; quem já tem convite enviado recebe de novo
 * (o servidor espera 5 minutos entre dois envios e respeita a cota de
 * e-mails). Revogar e reenviar um convite só ficam na ficha da pessoa.
 *
 * O servidor decide cada requisição (`portal_convite`,
 * `portal_alteracao_dados`): RH, DP e o master técnico.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  enviarConvites,
  obterConvites,
  type ResumoDosConvites,
} from "../../api/portalClient";
import { obterUsuarioAtual } from "../../api/usersClient";
import {
  ROTA_DO_CONVIDAR_O_TIME,
  paginaDoPortalRh,
  rotaDoDestino,
  type PaginaDoPortalRh,
} from "../../app/rotasDoShell";
import { Button } from "../../components";
import { plural } from "../../format/plural";
import { useTrilhaComplementar } from "../../app/trilhaComplementar";
import { Dialog } from "../../ui";
import { IconeEnviar, IconePortal, IconeTentarDeNovo } from "../../ui/icones";
import { GarantirAvisos, useAvisar } from "../../ui/avisos";
import { ConvidarOTime } from "./ConvidarOTime";
import { GavetaQuemFalta } from "./GavetaQuemFalta";
import { InicioDoPortalRh } from "./InicioDoPortalRh";
import { PreviaDoConviteJanela } from "./PreviaDoConviteJanela";
import { primeiroNomeDe, resumoDoEnvio } from "./regrasDoPortalRh";
import { PORTAL_RH_TITULO_ID } from "./tituloDoPortalRh";
import "./PortalRh.css";
import { Esqueleto } from "../../ui/movimento";

export { PORTAL_RH_TITULO_ID } from "./tituloDoPortalRh";
export { prazoDoConvite } from "./regrasDoPortalRh";

const ROTA_DO_INICIO = rotaDoDestino("portal-colaborador") ?? "";

function paginaAtual(): PaginaDoPortalRh {
  return paginaDoPortalRh(window.location.hash) ?? "inicio";
}

export function PortalRhScreen(props: {
  readonly onTituloIdChange?: (id: string) => void;
}) {
  // T247 (AJ-24): a tela montada sozinha (testes) ganha o próprio provedor.
  return (
    <GarantirAvisos>
      <PortalRhScreenInterno {...props} />
    </GarantirAvisos>
  );
}

function PortalRhScreenInterno({
  onTituloIdChange,
}: {
  readonly onTituloIdChange?: (id: string) => void;
}) {
  const [pagina, setPagina] = useState<PaginaDoPortalRh>(paginaAtual);
  const paginaRef = useRef(pagina);
  paginaRef.current = pagina;
  const [dados, setDados] = useState<ResumoDosConvites | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [vez, setVez] = useState(0);
  const [primeiroNome, setPrimeiroNome] = useState<string | null>(null);
  const [gavetaAberta, setGavetaAberta] = useState(false);
  const [previaAberta, setPreviaAberta] = useState(false);
  const [confirmar, setConfirmar] = useState<string[] | null>(null);
  const [enviando, setEnviando] = useState(false);
  // T247 (AJ-24): êxito no aviso flutuante.
  const avisar = useAvisar();
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    onTituloIdChange?.(PORTAL_RH_TITULO_ID);
  }, [onTituloIdChange]);

  // A página vem do endereço: voltar e avançar do navegador trocam a página.
  // F-05 — trocar de página fecha a gaveta e volta ao topo.
  useEffect(() => {
    const aoMudar = () => {
      const p = paginaDoPortalRh(window.location.hash);
      if (!p) return;
      if (p !== paginaRef.current) {
        setGavetaAberta(false);
        window.scrollTo?.(0, 0);
      }
      setPagina(p);
    };
    window.addEventListener("popstate", aoMudar);
    window.addEventListener("hashchange", aoMudar);
    return () => {
      window.removeEventListener("popstate", aoMudar);
      window.removeEventListener("hashchange", aoMudar);
    };
  }, []);

  useEffect(() => {
    let vivo = true;
    obterConvites().then(
      (d) => {
        if (!vivo) return;
        setDados(d);
        setFalhou(false);
      },
      () => vivo && setFalhou(true),
    );
    return () => {
      vivo = false;
    };
  }, [vez]);

  useEffect(() => {
    let vivo = true;
    obterUsuarioAtual().then(
      (u) => vivo && setPrimeiroNome(primeiroNomeDe(u.nomeExibicao)),
      () => undefined,
    );
    return () => {
      vivo = false;
    };
  }, []);

  const irPara = useCallback((destino: PaginaDoPortalRh) => {
    const rota =
      destino === "convidar" ? ROTA_DO_CONVIDAR_O_TIME : ROTA_DO_INICIO;
    if (window.location.hash !== rota) {
      window.history.pushState(
        window.history.state,
        "",
        `${window.location.pathname}${window.location.search}${rota}`,
      );
    }
    setPagina(destino);
    window.scrollTo?.(0, 0);
  }, []);

  // F-03 — a trilha fica só na barra do topo: "Portal" no início e
  // "Portal / Convidar o time" na outra página (o "Portal" volta ao início).
  useTrilhaComplementar(pagina === "convidar" ? "Convidar o time" : null, () =>
    irPara("inicio"),
  );

  // F-04 — o título da aba do navegador acompanha a página.
  useEffect(() => {
    const antes = document.title;
    document.title =
      pagina === "convidar"
        ? "Convidar o time para o Portal · Evolli"
        : "Portal · Evolli";
    return () => {
      document.title = antes;
    };
  }, [pagina]);

  async function enviar(ids: string[]) {
    setEnviando(true);
    setErro(null);
    try {
      const res = await enviarConvites(ids);
      avisar(resumoDoEnvio(res.enviados, res.resultados));
      setConfirmar(null);
      setGavetaAberta(false);
      setVez((v) => v + 1);
    } catch {
      setErro("Não foi possível enviar os convites agora. Tente de novo.");
    } finally {
      setEnviando(false);
    }
  }

  const avisos = (
    <div className="portal-rh__avisos" aria-live="polite">
      {erro && confirmar === null ? (
        <p className="portal-rh__erro" role="alert">
          {erro}
        </p>
      ) : null}
    </div>
  );

  if (falhou && !dados) {
    return (
      <div className="portal-rh">
        <h1 id={PORTAL_RH_TITULO_ID} className="portal-rh__titulo">
          Portal do colaborador
        </h1>
        <div className="portal-rh__estado" role="alert">
          <p>Não foi possível carregar o Portal agora.</p>
          <Button
            type="button"
            variant="secondary"
            onClick={() => setVez((v) => v + 1)}
          >
            <IconeTentarDeNovo tamanho={16} />
            Tentar de novo
          </Button>
        </div>
      </div>
    );
  }
  if (!dados) {
    return (
      <div className="portal-rh">
        <h1 id={PORTAL_RH_TITULO_ID} className="portal-rh__titulo">
          Portal do colaborador
        </h1>
        <Esqueleto rotulo="Carregando…" linhas={3} compacto />
      </div>
    );
  }

  return (
    <>
      {pagina === "convidar" ? (
        <>
          {avisos}
          <ConvidarOTime
            dados={dados}
            enviando={enviando}
            onConvidar={setConfirmar}
            onVerPrevia={() => setPreviaAberta(true)}
            onVoltar={() => irPara("inicio")}
            onRecarregar={() => setVez((v) => v + 1)}
          />
        </>
      ) : (
        <>
          {avisos}
          <InicioDoPortalRh
            dados={dados}
            primeiroNome={primeiroNome}
            enviando={enviando}
            onConvidar={setConfirmar}
            onAbrirGaveta={() => setGavetaAberta(true)}
            onComoFunciona={() => irPara("convidar")}
          />
        </>
      )}

      <GavetaQuemFalta
        aberta={gavetaAberta}
        pessoas={dados.pessoas}
        enviando={enviando}
        onFechar={() => setGavetaAberta(false)}
        onConvidar={setConfirmar}
      />

      <Dialog
        aberto={confirmar !== null}
        titulo={
          confirmar
            ? `Enviar ${plural(confirmar.length, "convite", "convites")}?`
            : "Enviar convites?"
        }
        bloqueado={enviando}
        onFechar={() => setConfirmar(null)}
        icone={<IconePortal tamanho={24} />}
        rodape={
          <>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setConfirmar(null)}
              disabled={enviando}
            >
              Agora não
            </Button>
            <Button
              type="button"
              disabled={enviando || !confirmar}
              onClick={() => confirmar && void enviar(confirmar)}
              aria-busy={enviando}
            >
              <IconeEnviar tamanho={16} />
              {enviando
                ? "Enviando…"
                : confirmar
                  ? `Enviar ${plural(confirmar.length, "convite", "convites")}`
                  : "Enviar"}
            </Button>
          </>
        }
      >
        <p>
          Cada pessoa recebe um e-mail com um link de uso único, válido por 7
          dias. Quem já tinha um convite aberto recebe um link novo, e o
          anterior deixa de valer. Quem recebeu um convite há menos de 5 minutos
          fica para o próximo envio.
        </p>
        {erro ? (
          <p className="portal-rh__erro" role="alert">
            {erro}
          </p>
        ) : null}
      </Dialog>

      <PreviaDoConviteJanela
        aberto={previaAberta}
        onFechar={() => setPreviaAberta(false)}
      />
    </>
  );
}

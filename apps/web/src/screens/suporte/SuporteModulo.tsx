/**
 * T238 — o módulo Suporte (docs/decisions/t238-suporte.md). A página vem do
 * endereço (`#/suporte`, `#/suporte/novo`, `#/suporte/<n>`): recarregar,
 * voltar e avançar do navegador funcionam.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  type ClienteDoSuporte,
  type ContatoDoSuporte,
  type ListaDeChamados as Lista,
  suporteClient,
} from "../../api/suporteClient";
import { AvisoFlutuante, type ConteudoDoAviso } from "../../ui/AvisoFlutuante";
import { AbrirChamado } from "./AbrirChamado";
import { ChamadoAberto } from "./ChamadoAberto";
import { JanelaDoWhatsapp } from "./JanelaDoWhatsapp";
import { ListaDeChamados } from "./ListaDeChamados";
import {
  fragmentoDoChamado,
  ROTA_DO_NOVO_CHAMADO,
  ROTA_DO_SUPORTE,
  type RotaDeSuporte,
  rotaDeSuporteDoFragmento,
} from "./rotasDeSuporte";
import "./Suporte.css";
import { Esqueleto } from "../../ui/movimento";

export { SUPORTE_TITULO_ID } from "./ListaDeChamados";

const rotaAtual = (): RotaDeSuporte =>
  rotaDeSuporteDoFragmento(window.location.hash) ?? { tela: "lista" };

export function SuporteModulo({
  cliente = suporteClient,
}: {
  readonly cliente?: ClienteDoSuporte;
}) {
  const [rota, setRota] = useState<RotaDeSuporte>(rotaAtual);
  const [lista, setLista] = useState<Lista | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [contato, setContato] = useState<ContatoDoSuporte | null>(null);
  const [whatsapp, setWhatsapp] = useState(false);
  const [aviso, setAviso] = useState<ConteudoDoAviso | null>(null);
  const sujaRef = useRef(false);

  // A página vem do endereço.
  useEffect(() => {
    const aoMudar = () => {
      const r = rotaDeSuporteDoFragmento(window.location.hash);
      if (!r) return;
      setRota(r);
      window.scrollTo?.(0, 0);
    };
    window.addEventListener("hashchange", aoMudar);
    window.addEventListener("popstate", aoMudar);
    return () => {
      window.removeEventListener("hashchange", aoMudar);
      window.removeEventListener("popstate", aoMudar);
    };
  }, []);

  const carregar = useCallback(() => {
    setFalhou(false);
    setLista(null);
    cliente.listar().then(
      (l) => {
        setLista(l);
        sujaRef.current = false;
      },
      () => setFalhou(true),
    );
  }, [cliente]);

  useEffect(carregar, [carregar]);

  useEffect(() => {
    let vivo = true;
    cliente.contato().then(
      (c) => vivo && setContato(c),
      () => undefined,
    );
    return () => {
      vivo = false;
    };
  }, [cliente]);

  // Voltar à lista depois de mexer num chamado recarrega a lista.
  useEffect(() => {
    if (rota.tela === "lista" && sujaRef.current) carregar();
  }, [rota, carregar]);

  const ir = (fragmento: string) => {
    window.location.hash = fragmento;
  };
  const voltar = () => ir(ROTA_DO_SUPORTE);
  const novo = () => ir(ROTA_DO_NOVO_CHAMADO);
  const marcarSuja = useCallback(() => {
    sujaRef.current = true;
  }, []);

  let tela;
  if (rota.tela === "novo") {
    tela =
      lista === null && !falhou ? (
        <Esqueleto rotulo="Carregando…" linhas={3} compacto />
      ) : lista?.equipe ? (
        // A equipe atende; não abre chamado (R-191).
        <ListaDeChamados
          lista={lista}
          falhou={falhou}
          contato={contato}
          onAtualizar={carregar}
          onAbrirChamado={(n) => ir(fragmentoDoChamado(n))}
          onNovo={novo}
          onWhatsapp={() => setWhatsapp(true)}
        />
      ) : (
        <AbrirChamado
          cliente={cliente}
          preenchimento={rota.preenchimento}
          email={lista?.email ?? ""}
          telefoneSugerido={lista?.telefoneSugerido ?? null}
          onCancelar={voltar}
          onAberto={(numero) => {
            marcarSuja();
            setAviso({
              id: Date.now(),
              titulo: `Chamado #${numero} aberto.`,
              texto: "Enviamos a confirmação para o seu e-mail.",
              tom: "sucesso",
            });
            ir(fragmentoDoChamado(numero));
          }}
        />
      );
  } else if (rota.tela === "chamado") {
    tela = (
      <ChamadoAberto
        key={rota.numero}
        numero={rota.numero}
        cliente={cliente}
        contato={contato}
        onVoltar={voltar}
        onNovo={novo}
        onWhatsapp={() => setWhatsapp(true)}
        onMudou={marcarSuja}
      />
    );
  } else {
    tela = (
      <ListaDeChamados
        lista={lista}
        falhou={falhou}
        contato={contato}
        onAtualizar={carregar}
        onAbrirChamado={(n) => ir(fragmentoDoChamado(n))}
        onNovo={novo}
        onWhatsapp={() => setWhatsapp(true)}
      />
    );
  }

  return (
    <>
      {tela}
      <JanelaDoWhatsapp
        aberta={whatsapp}
        contato={contato}
        onFechar={() => setWhatsapp(false)}
      />
      <AvisoFlutuante aviso={aviso} onFechar={() => setAviso(null)} />
    </>
  );
}

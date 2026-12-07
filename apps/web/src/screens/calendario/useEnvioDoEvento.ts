/**
 * T234 (R-10, R-12, R-14) — o envio do formulário do evento, o mesmo na
 * criação rápida e na janela completa: confere na tela (mesmos textos da
 * API), pergunta Só este / Este e os seguintes / Todos quando a série muda,
 * segura "Toda a empresa" no limite do Mural e traz de volta as recusas do
 * servidor para os campos.
 */
import { useState } from "react";
import {
  ErroDoCalendario,
  type EventoDoCalendarioApi,
  type MuralNoCalendarioApi,
} from "../../api/calendarioClient";
import {
  ehSerie,
  errosDoServidor,
  escolhasDaSerie,
  mensagemDoErro,
  muralNoLimite,
  pedidoDeCriacao,
  pedidoDeEdicao,
  validarRascunho,
  type EscolhaDaSerie,
  type ErrosDoEvento,
  type OpcaoDaSerie,
  type PedidoDoCalendario,
  type RascunhoDoEvento,
} from "./regrasDoEvento";

export interface EnvioDoEventoProps {
  /** O evento editado (`null`: novo ou duplicado). */
  readonly evento: EventoDoCalendarioApi | null;
  /** O rascunho como abriu (para saber o que mudou). */
  readonly original: RascunhoDoEvento;
  readonly mural: MuralNoCalendarioApi;
  /** Grava e fecha; recusa com `ErroDoCalendario`. */
  readonly onGravar: (pedido: PedidoDoCalendario) => Promise<void>;
}

const FALHA = "Não foi possível salvar o evento. Tente de novo.";

export function useEnvioDoEvento({
  evento,
  original,
  mural,
  onGravar,
}: EnvioDoEventoProps) {
  const [erros, setErros] = useState<ErrosDoEvento>({});
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [limiteDoServidor, setLimiteDoServidor] = useState(false);
  const [aEscolher, setAEscolher] = useState<RascunhoDoEvento | null>(null);

  const noLimite = (r: RascunhoDoEvento) =>
    r.visibilidade === "empresa" &&
    (limiteDoServidor || muralNoLimite(mural, evento?.publicacaoId ?? null));

  const gravar = async (pedido: PedidoDoCalendario) => {
    setEnviando(true);
    setErroGeral(null);
    try {
      await onGravar(pedido);
    } catch (e) {
      if (e instanceof ErroDoCalendario) {
        if (e.campos.length > 0) setErros(errosDoServidor(e.campos));
        if (e.codigo === "mural_limite") setLimiteDoServidor(true);
      }
      setErroGeral(mensagemDoErro(e, FALHA));
    } finally {
      setEnviando(false);
    }
  };

  const enviar = (r: RascunhoDoEvento) => {
    const v = validarRascunho(r);
    setErros(v);
    setErroGeral(null);
    if (Object.keys(v).length > 0 || noLimite(r)) return;
    if (evento === null) {
      void gravar(pedidoDeCriacao(r));
      return;
    }
    // Também para "Toda a empresa": a pergunta diz o que sai da série.
    if (ehSerie(evento)) {
      setAEscolher(r);
      return;
    }
    void gravar(pedidoDeEdicao(evento, original, r, null));
  };

  const escolher = (escolha: EscolhaDaSerie | null) => {
    const r = aEscolher;
    if (r === null || evento === null) return;
    setAEscolher(null);
    void gravar(pedidoDeEdicao(evento, original, r, escolha));
  };

  const opcoesDaSerie: readonly OpcaoDaSerie[] =
    aEscolher === null ? [] : escolhasDaSerie(aEscolher, original);

  return {
    erros,
    erroGeral,
    enviando,
    noLimite,
    enviar,
    escolhendo: aEscolher !== null,
    opcoesDaSerie,
    escolher,
    cancelarEscolha: () => setAEscolher(null),
    /** Depois de excluir do Mural pela lista do limite, tenta de novo. */
    limparLimite: () => setLimiteDoServidor(false),
  };
}

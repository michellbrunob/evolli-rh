/**
 * T235 — Configurações › Meu perfil › Avisos por e-mail: ligar ou desligar
 * o resumo diário de prazos (só contas RH e DP o recebem). Grava na hora,
 * como o tema: a caixa muda, a tela avisa e, se falhar, volta ao que era.
 */
import { useId, useRef, useState } from "react";
import {
  atualizarAvisosPorEmail,
  type SafeAccessUserApi,
} from "../../api/usersClient";
import { falhaPorSessaoExpirada } from "../../api/csrfClient";

export interface AvisosPorEmailProps {
  readonly ligado: boolean;
  readonly onContaAtualizada?: ((ator: SafeAccessUserApi) => void) | undefined;
  /** O anúncio de sucesso vai para a região `status` da própria tela. */
  readonly onAnuncio: (mensagem: string) => void;
}

export const MENSAGEM_LIGADO =
  "Resumo diário ligado. Ele chega a partir das 7h, nos dias com prazo.";
export const MENSAGEM_DESLIGADO =
  "Resumo diário desligado. Os prazos continuam no Calendário.";
export const MENSAGEM_FALHA =
  "Não foi possível salvar a preferência. Nada foi alterado; tente de novo.";
export const MENSAGEM_SESSAO =
  "A sua sessão terminou. Entre de novo para salvar; nada foi alterado.";

export function AvisosPorEmail({
  ligado,
  onContaAtualizada,
  onAnuncio,
}: AvisosPorEmailProps) {
  const tituloId = useId();
  const caixaId = useId();
  const [marcado, setMarcado] = useState(ligado);
  const [gravando, setGravando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const gravandoRef = useRef(false);

  async function trocar(novo: boolean) {
    if (gravandoRef.current) return;
    gravandoRef.current = true;
    const anterior = marcado;
    setMarcado(novo);
    setGravando(true);
    setErro(null);
    try {
      const ator = await atualizarAvisosPorEmail(novo);
      const gravado = ator.receberResumoDiario !== false;
      setMarcado(gravado);
      onAnuncio(gravado ? MENSAGEM_LIGADO : MENSAGEM_DESLIGADO);
      onContaAtualizada?.(ator);
    } catch (e) {
      setMarcado(anterior);
      setErro(falhaPorSessaoExpirada(e) ? MENSAGEM_SESSAO : MENSAGEM_FALHA);
    } finally {
      gravandoRef.current = false;
      setGravando(false);
    }
  }

  return (
    <section className="configuracoes__secao" aria-labelledby={tituloId}>
      <div className="configuracoes__secao-topo">
        <h3 className="configuracoes__secao-titulo" id={tituloId}>
          Avisos por e-mail
        </h3>
        <p className="configuracoes__secao-texto">
          Um e-mail por dia, só quando houver prazo: fim de experiência, férias,
          estágio, exame periódico e reajuste.
        </p>
      </div>
      <div className="configuracoes__linha configuracoes__opcao">
        <label htmlFor={caixaId}>
          <input
            id={caixaId}
            type="checkbox"
            checked={marcado}
            disabled={gravando}
            onChange={(e) => void trocar(e.target.checked)}
          />{" "}
          Receber o resumo diário de prazos
        </label>
      </div>
      {erro ? (
        <p className="configuracoes__falha" role="alert">
          {erro}
        </p>
      ) : null}
    </section>
  );
}

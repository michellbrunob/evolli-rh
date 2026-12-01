/**
 * T222 — D3: na ficha, aba Desenvolvimento, o cartão da última 1:1 e da
 * situação, com o atalho para o histórico de 1:1 da pessoa. Sem acesso às
 * 1:1 (403/404), o cartão não aparece.
 */
import { useEffect, useId, useState } from "react";
import {
  historicoDe1a1,
  type HistoricoDe1a1,
} from "../../../../api/reunioes1a1Client";
import { StatusBadge } from "../../../../components/StatusBadge";
import { Button } from "../../../../components/Button";
import { plural } from "../../../../format/plural";
import {
  dataCurta,
  ROTULO_DA_SITUACAO,
  textoHaDias,
  TOM_DA_SITUACAO,
} from "../../../desenvolvimento/reunioes/regrasDas1a1";

export const enderecoDoHistoricoDe1a1 = (colaboradorId: string) =>
  `#/desenvolvimento/1a1/pessoas/${encodeURIComponent(colaboradorId)}`;
export const enderecoDaNova1a1 = (colaboradorId: string) =>
  `#/desenvolvimento/1a1/nova?colaborador=${encodeURIComponent(colaboradorId)}`;

export function CartaoDa1a1({
  colaboradorId,
  carregar = historicoDe1a1,
  navegar,
}: {
  readonly colaboradorId: string;
  readonly carregar?: (colaboradorId: string) => Promise<HistoricoDe1a1>;
  readonly navegar: (endereco: string) => void;
}) {
  const idTitulo = useId();
  const [h, setH] = useState<HistoricoDe1a1 | null>(null);
  useEffect(() => {
    let vivo = true;
    setH(null);
    // A falha (ou uma resposta vazia) só esconde o cartão.
    Promise.resolve()
      .then(() => carregar(colaboradorId))
      .then((d) => {
        if (vivo && d) setH(d);
      })
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [carregar, colaboradorId]);
  if (!h) return null;
  return (
    <section
      className="ficha-ref__cartao pdi-cartao"
      aria-labelledby={idTitulo}
    >
      <div className="pdi-cartao__cabeca">
        <h2 id={idTitulo} className="pdi-cartao__titulo">
          Reuniões 1:1
        </h2>
        <StatusBadge variant={TOM_DA_SITUACAO[h.situacao]}>
          {ROTULO_DA_SITUACAO[h.situacao]}
        </StatusBadge>
      </div>
      <p className="pdi-cartao__apoio">
        {h.ultima
          ? `Última 1:1 em ${dataCurta(h.ultima)} (${textoHaDias(h.diasDesde)}), com ${h.reunioes[0]?.gestor?.nome ?? "o RH"}. Total de 1:1: ${h.total}; ${plural(h.entregaveisAbertos, "entregável aberto", "entregáveis abertos")}.`
          : "Nenhuma 1:1 registrada ainda."}
      </p>
      <div className="pdi-cartao__cabeca">
        <Button
          type="button"
          variant="secondary"
          onClick={() => navegar(enderecoDoHistoricoDe1a1(colaboradorId))}
        >
          Ver histórico de 1:1
        </Button>
        {h.podeRegistrar ? (
          <Button
            type="button"
            variant="secondary"
            onClick={() => navegar(enderecoDaNova1a1(colaboradorId))}
          >
            Registrar 1:1
          </Button>
        ) : null}
      </div>
    </section>
  );
}

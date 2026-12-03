/**
 * T224 — gaveta "Quem ainda não está no Portal" (aberta por "Ver todos"):
 * quem ainda não criou a conta, em ordem alfabética, com o estado em texto.
 * A linha inteira abre a ficha da pessoa. Sem seleção, busca ou paginação:
 * o envio é um botão só, no rodapé, para todos com e-mail (inclusive quem já
 * tem convite enviado, que recebe de novo).
 */
import { useState } from "react";
import type { PessoaDoConvite } from "../../api/portalClient";
import { rotaDaFicha } from "../../app/rotasDoShell";
import { Button } from "../../components";
import { plural } from "../../format/plural";
import { Sheet } from "../../ui";
import { IconeAviao, IconeEnviar } from "../../ui/icones";
import {
  FILTROS_DA_GAVETA,
  cargoEDepartamento,
  classeDoAvatar,
  estadoDaLinha,
  loteDaGaveta,
  noFiltro,
  pessoasDaGaveta,
  type FiltroDaGaveta,
} from "./regrasDoPortalRh";
import { iniciaisDe } from "./situacaoNoPortal";

export function GavetaQuemFalta({
  aberta,
  pessoas,
  enviando,
  onFechar,
  onConvidar,
}: {
  readonly aberta: boolean;
  readonly pessoas: readonly PessoaDoConvite[];
  readonly enviando: boolean;
  readonly onFechar: () => void;
  readonly onConvidar: (ids: string[]) => void;
}) {
  const [filtro, setFiltro] = useState<FiltroDaGaveta>("todos");
  const todas = pessoasDaGaveta(pessoas);
  const visiveis = todas.filter((p) => noFiltro(p, filtro));
  const lote = loteDaGaveta(pessoas);
  const semEmail = todas.filter((p) => p.situacao === "sem_email").length;

  return (
    <Sheet
      aberto={aberta}
      titulo="Quem ainda não está no Portal"
      subtitulo={`${plural(todas.length, "pessoa ainda não criou", "pessoas ainda não criaram")} a conta`}
      icone={
        <span
          className="portal-rh__icone-quadro portal-rh-gaveta__icone"
          aria-hidden="true"
        >
          <IconeAviao tamanho={20} />
        </span>
      }
      onFechar={onFechar}
      className="portal-rh-gaveta"
      rodape={
        <div className="portal-rh-gaveta__rodape">
          {semEmail > 0 ? (
            <p className="portal-rh-gaveta__nota">
              {`${semEmail === 1 ? "A pessoa sem e-mail fica" : `As ${semEmail} pessoas sem e-mail ficam`} de fora do envio. Cadastre o e-mail na ficha para convidar.`}
            </p>
          ) : null}
          <Button
            type="button"
            className="portal-rh-gaveta__enviar"
            disabled={lote.length === 0 || enviando}
            onClick={() => onConvidar(lote)}
          >
            <IconeEnviar tamanho={16} />
            {`Convidar ${plural(lote.length, "pessoa", "pessoas")}`}
          </Button>
        </div>
      }
    >
      <div
        className="portal-rh-gaveta__filtros"
        role="group"
        aria-label="Filtrar quem ainda não está no Portal"
      >
        {FILTROS_DA_GAVETA.map(([f, rotulo]) => (
          <button
            key={f}
            type="button"
            className="portal-rh-gaveta__filtro"
            aria-pressed={filtro === f}
            onClick={() => setFiltro(f)}
          >
            {`${rotulo} · ${todas.filter((p) => noFiltro(p, f)).length}`}
          </button>
        ))}
      </div>
      {visiveis.length === 0 ? (
        <p className="portal-rh__vazio">
          {todas.length === 0
            ? "Todas as pessoas ativas já estão no Portal."
            : "Ninguém neste filtro."}
        </p>
      ) : (
        <ul className="portal-rh-gaveta__lista">
          {visiveis.map((p) => (
            <li key={p.colaboradorId}>
              <a
                className="portal-rh-gaveta__linha"
                href={rotaDaFicha({
                  colaboradorId: p.colaboradorId,
                  aba: "dados",
                })}
                onClick={onFechar}
              >
                <span
                  className={classeDoAvatar(p.colaboradorId)}
                  aria-hidden="true"
                >
                  {iniciaisDe(p.nome)}
                </span>
                <span className="portal-rh-gaveta__texto">
                  <span className="portal-rh-gaveta__nome">{p.nome}</span>
                  <span className="portal-rh-gaveta__sub">
                    {cargoEDepartamento(p)}
                  </span>
                </span>
                <span className="portal-rh-gaveta__estado">
                  {estadoDaLinha(p)}
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}

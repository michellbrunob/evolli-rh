/**
 * T224 (D-06) — cartão "Aniversariantes" da coluna lateral do Portal no RH:
 * os próximos aniversariantes ativos da empresa, com iniciais, nome e a data
 * curta ("10 dez"). A API devolve só o dia e o mês — nunca o ano. Carrega
 * sozinho; a falha fica no próprio cartão, sem derrubar a página.
 */
import { useEffect, useId, useState } from "react";
import {
  obterAniversariantesDoPortal,
  type AniversarianteDoPortal,
} from "../../api/portalClient";
import { diaCivilDeHoje, diaEMesAbreviado } from "../../format/data";
import { proximosAniversariantes } from "../mural/regrasDoMural";
import { IconeBolo } from "../../ui/icones";
import { iniciaisDe } from "../pessoas/iniciais";
import { classeDoAvatar } from "./regrasDoPortalRh";
import "./AniversariantesDoPortal.css";
import { Esqueleto } from "../../ui/movimento";

/** "12-10" → "10 dez". */
export function dataCurtaDoAniversario(mesDia: string): string {
  const d = diaEMesAbreviado(`2000-${mesDia}`);
  return d ? `${Number(d.dia)} ${d.mes}` : "";
}

export function AniversariantesDoPortal() {
  const tituloId = useId();
  const [lista, setLista] = useState<AniversarianteDoPortal[] | null>(null);
  const [falhou, setFalhou] = useState(false);

  useEffect(() => {
    let vivo = true;
    obterAniversariantesDoPortal().then(
      (r) => vivo && setLista(r.aniversariantes),

      () => vivo && setFalhou(true),
    );
    return () => {
      vivo = false;
    };
  }, []);

  // V-21 — até 4, nos próximos 30 dias.
  const proximos = lista
    ? proximosAniversariantes(lista, diaCivilDeHoje())
    : [];

  return (
    <section className="aniversariantes-rh" aria-labelledby={tituloId}>
      <div className="aniversariantes-rh__topo">
        <span className="aniversariantes-rh__icone" aria-hidden="true">
          <IconeBolo tamanho={18} />
        </span>
        <div className="aniversariantes-rh__cabeca">
          <h2 id={tituloId} className="aniversariantes-rh__titulo">
            Aniversariantes
          </h2>
          <span className="aniversariantes-rh__sub">Próximos</span>
        </div>
      </div>
      {falhou ? (
        <p className="aniversariantes-rh__nota" role="status">
          Não foi possível carregar os aniversariantes.
        </p>
      ) : lista === null ? (
        <Esqueleto rotulo="Carregando…" linhas={3} compacto />
      ) : lista.length === 0 ? (
        <p className="aniversariantes-rh__nota">
          Nenhuma data de nascimento cadastrada nas pessoas ativas.
        </p>
      ) : proximos.length === 0 ? (
        <p className="aniversariantes-rh__nota">
          Ninguém faz aniversário nos próximos 30 dias.
        </p>
      ) : (
        <ul className="aniversariantes-rh__lista">
          {proximos.map((p) => (
            <li key={p.colaboradorId} className="aniversariantes-rh__item">
              <span
                className={classeDoAvatar(
                  p.colaboradorId,
                  "aniversariantes-rh__avatar",
                )}
                aria-hidden="true"
              >
                {iniciaisDe(p.nome) || "?"}
              </span>
              <span className="aniversariantes-rh__nome">{p.nome}</span>
              <span className="aniversariantes-rh__data aniversariantes-rh__pilula">
                {dataCurtaDoAniversario(p.mesDia)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

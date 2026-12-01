/**
 * T224 — Holerite (D5). O Evolli ainda não gera a folha, então não há fonte
 * de holerites: a lista vem vazia e a tela diz que eles aparecem aqui quando
 * o RH passar a enviá-los. Se um dia vierem itens, a lista os mostra.
 */
import { listarHolerites } from "../../api/portalClient";
import { formatarCompetenciaPorExtenso } from "../../format/data";
import { IconeFolha } from "../../ui/icones";
import {
  CabecalhoDaTela,
  Carregando,
  Cartao,
  FalhaAoCarregar,
  useCarga,
} from "./componentesDoPortal";

export function HoleritePortal() {
  const { dados, estado, recarregar } = useCarga(listarHolerites);
  return (
    <div className="portal-holerite">
      <CabecalhoDaTela
        tela="holerite"
        subtitulo="Seus holerites, mês a mês, como o RH enviar."
      />
      {estado === "falha" && !dados ? (
        <FalhaAoCarregar onTentar={recarregar} />
      ) : !dados ? (
        <Carregando />
      ) : dados.itens.length === 0 ? (
        <Cartao>
          <div className="portal-vazio">
            <IconeFolha tamanho={32} />
            <p className="portal-vazio__titulo">Nenhum holerite ainda</p>
            <p>
              Quando o RH enviar os seus holerites, eles aparecem aqui, mês a
              mês.
            </p>
          </div>
        </Cartao>
      ) : (
        <Cartao>
          <ul className="portal-lista">
            {dados.itens.map((h) => (
              <li key={h.id} className="portal-lista__item">
                <span className="portal-icone-quadro" aria-hidden="true">
                  <IconeFolha tamanho={20} />
                </span>
                <span className="portal-lista__texto">
                  <p className="portal-lista__titulo">
                    {formatarCompetenciaPorExtenso(h.competencia)}
                  </p>
                </span>
              </li>
            ))}
          </ul>
        </Cartao>
      )}
    </div>
  );
}

/**
 * T224 — Holerite (D5): o RH anexa o holerite de cada mês (Documentos, tipo
 * "Holerite", com a competência). Aqui, mês a mês, do mais recente: "Ver"
 * abre o arquivo numa aba nova e "Baixar" salva. Enquanto o arquivo passa
 * pela verificação, ele aparece sem as ações.
 */
import { usePortal } from "./contextoDoPortal";
import { useState } from "react";
import { listarHolerites, urlDoDocumento } from "../../api/portalClient";
import { StatusBadge } from "../../components";
import { formatarCompetenciaPorExtenso } from "../../format/data";
import { plural } from "../../format/plural";
import { IconeBaixarArquivo, IconeFolha, IconeVer } from "../../ui/icones";
import { verArquivo } from "./arquivosDoPortal";
import {
  CabecalhoDaTela,
  Carregando,
  Cartao,
  FalhaAoCarregar,
  useCarga,
  VazioDoPortal,
} from "./componentesDoPortal";
import "./HoleritePortal.css";

export function HoleritePortal() {
  const { perfil } = usePortal();
  const { dados, estado, recarregar } = useCarga(listarHolerites);
  const [aviso, setAviso] = useState("");
  return (
    <div className="portal-holerite">
      <CabecalhoDaTela
        tela="holerite"
        subtitulo={`Seus holerites mês a mês, do jeito que o RH da ${perfil.empresa.nome} enviou.`}
      />
      <p className="portal-so-leitor" role="status">
        {aviso}
      </p>
      {estado === "falha" && !dados ? (
        <FalhaAoCarregar onTentar={recarregar} />
      ) : !dados ? (
        <Carregando />
      ) : dados.itens.length === 0 ? (
        <Cartao>
          {/* P-37 — sem promessa de e-mail: o aviso de holerite por e-mail
              ainda não existe. */}
          <VazioDoPortal
            icone={<IconeFolha tamanho={22} />}
            titulo="Nenhum holerite ainda"
            texto={`Quando o RH da ${perfil.empresa.nome} disponibilizar o seu holerite, ele aparece aqui.`}
          />
        </Cartao>
      ) : (
        <Cartao
          titulo={plural(dados.itens.length, "holerite", "holerites")}
          rotuloId="portal-holerite-lista"
        >
          <ul className="portal-lista">
            {dados.itens.map((h) => {
              const mes = formatarCompetenciaPorExtenso(h.competencia);
              const url = urlDoDocumento(h.id);
              return (
                <li
                  key={h.id}
                  className="portal-lista__item portal-holerite__item"
                >
                  <span className="portal-icone-quadro" aria-hidden="true">
                    <IconeFolha tamanho={20} />
                  </span>
                  <span className="portal-lista__texto">
                    <p className="portal-lista__titulo">{mes}</p>
                    <p className="portal-lista__sub">
                      {h.formato ? String(h.formato).toUpperCase() : "Arquivo"}
                    </p>
                  </span>
                  {h.disponivel ? (
                    <span className="portal-holerite__acoes">
                      <button
                        type="button"
                        className="portal-holerite__acao"
                        aria-label={`Ver holerite de ${mes}`}
                        onClick={() =>
                          void verArquivo(url).then((ok) => {
                            if (!ok)
                              setAviso(
                                "Não foi possível abrir o holerite agora.",
                              );
                          })
                        }
                      >
                        <IconeVer tamanho={18} />
                        <span>Ver</span>
                      </button>
                      <a
                        className="portal-holerite__acao"
                        href={url}
                        download
                        aria-label={`Baixar holerite de ${mes}`}
                      >
                        <IconeBaixarArquivo tamanho={18} />
                        <span>Baixar</span>
                      </a>
                    </span>
                  ) : (
                    <StatusBadge variant="info">Em verificação</StatusBadge>
                  )}
                </li>
              );
            })}
          </ul>
        </Cartao>
      )}
    </div>
  );
}

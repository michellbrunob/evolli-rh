/**
 * T224 — Holerite (D5): o RH anexa o holerite de cada mês (Documentos, tipo
 * "Holerite", com a competência). Aqui, mês a mês, do mais recente: "Ver"
 * abre o arquivo numa aba nova e "Baixar" salva. Enquanto o arquivo passa
 * pela verificação, ele aparece sem as ações.
 * T258 — o que a Folha publica tem tipo (mensal, férias, 13º…) e, quando o RH
 * pede, o botão de confirmar o recebimento.
 */
import { usePortal } from "./contextoDoPortal";
import { useState } from "react";
import {
  type HoleriteDoPortal,
  type TipoDoHoleriteNoPortal,
  confirmarHolerite,
  listarHolerites,
  urlDoDocumento,
} from "../../api/portalClient";
import { Button, StatusBadge } from "../../components";
import {
  formatarCompetenciaPorExtenso,
  formatarInstante,
} from "../../format/data";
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

const TIPO: Readonly<Record<TipoDoHoleriteNoPortal, string>> = {
  mensal: "Salário do mês",
  adiantamento: "Adiantamento",
  decimo_primeira: "13º salário, 1ª parcela",
  decimo_segunda: "13º salário, 2ª parcela",
  ferias: "Férias",
  plr: "Participação nos lucros (PLR)",
};

export function HoleritePortal() {
  const { perfil } = usePortal();
  const { dados, estado, recarregar } = useCarga(listarHolerites);
  const [aviso, setAviso] = useState("");
  const [confirmando, setConfirmando] = useState<string | null>(null);
  const [naoConfirmou, setNaoConfirmou] = useState<string | null>(null);

  async function confirmar(h: HoleriteDoPortal) {
    if (confirmando) return;
    setConfirmando(h.id);
    setNaoConfirmou(null);
    try {
      await confirmarHolerite(h.id);
      setAviso("Recebimento confirmado.");
      recarregar();
    } catch {
      setNaoConfirmou(h.id);
    } finally {
      setConfirmando(null);
    }
  }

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
              // No mesmo mês, o leitor de tela precisa saber qual é qual.
              const nome =
                h.tipo === "mensal"
                  ? `holerite de ${mes}`
                  : `holerite de ${mes} (${TIPO[h.tipo]})`;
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
                      {`${TIPO[h.tipo]} · ${h.formato ? String(h.formato).toUpperCase() : "Arquivo"}`}
                    </p>
                    {h.confirmadoEm ? (
                      <p className="portal-lista__sub">
                        {`Recebimento confirmado em ${formatarInstante(h.confirmadoEm)}`}
                      </p>
                    ) : null}
                  </span>
                  {h.disponivel ? (
                    <span className="portal-holerite__acoes">
                      <button
                        type="button"
                        className="portal-holerite__acao"
                        aria-label={`Ver ${nome}`}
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
                        aria-label={`Baixar ${nome}`}
                      >
                        <IconeBaixarArquivo tamanho={18} />
                        <span>Baixar</span>
                      </a>
                    </span>
                  ) : (
                    <StatusBadge variant="info">Em verificação</StatusBadge>
                  )}
                  {h.disponivel && h.pedeConfirmacao && !h.confirmadoEm ? (
                    <div className="portal-holerite__confirmar">
                      <p className="portal-lista__sub">
                        {naoConfirmou === h.id ? (
                          <span role="alert">
                            Não foi possível confirmar agora. Tente de novo.
                          </span>
                        ) : (
                          "O RH pediu a confirmação de que você recebeu este holerite."
                        )}
                      </p>
                      <Button
                        variant="secondary"
                        disabled={confirmando !== null}
                        aria-busy={confirmando === h.id || undefined}
                        aria-label={`Confirmar o recebimento do ${nome}`}
                        onClick={() => void confirmar(h)}
                      >
                        Confirmar recebimento
                      </Button>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </Cartao>
      )}
    </div>
  );
}

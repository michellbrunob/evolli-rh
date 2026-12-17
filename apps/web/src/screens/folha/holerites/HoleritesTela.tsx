/**
 * T258 (entrega 7, P-47 a P-52) — os holerites do mês: a contabilidade gera o
 * PDF, o navegador do RH separa por pessoa, o RH confere e publica no Portal.
 * O Evolli não gera holerite. O financeiro só acompanha a situação.
 */
import { useCallback, useEffect, useState } from "react";
import type {
  ClienteDosHolerites,
  HoleritesDaFolha,
} from "../../../api/holeritesClient";
import { Button } from "../../../components";
import { Esqueleto } from "../../../ui/movimento";
import { Voltar } from "../comunsDaFolha";
import type { RotaDosHolerites } from "../rotasDaFolha";
import { FOLHA_TITULO_ID, mensagemDoErro } from "../textosDaFolha";
import { ConferirHolerite } from "./ConferirHolerite";
import { EnviarHolerites } from "./EnviarHolerites";
import { ListaDeHolerites } from "./ListaDeHolerites";
import "./Holerites.css";

export type Avisar = (
  titulo: string,
  tom?: "sucesso" | "erro",
  texto?: string,
) => void;

export function HoleritesTela({
  cliente,
  rota,
  onIr,
  onVoltar,
  onAviso,
}: {
  readonly cliente: ClienteDosHolerites;
  readonly rota: RotaDosHolerites;
  readonly onIr: (r: RotaDosHolerites) => void;
  readonly onVoltar: () => void;
  readonly onAviso: Avisar;
}) {
  const { folhaId } = rota;
  const [dados, setDados] = useState<HoleritesDaFolha | null>(null);
  const [falhou, setFalhou] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    setFalhou(null);
    try {
      setDados(await cliente.lista(folhaId));
    } catch (e) {
      setFalhou(mensagemDoErro(e, "Não foi possível carregar os holerites."));
    }
  }, [cliente, folhaId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const paraLista = (tipo = rota.tipo) =>
    onIr({ ...rota, parte: "lista", tipo, colaboradorId: null });

  if (!dados)
    return (
      <div className="folha">
        <header className="folha__topo-do-mes">
          <Voltar rotulo="Voltar para a folha" onClick={onVoltar} />
          <div className="folha__titulos">
            <h1 id={FOLHA_TITULO_ID} className="folha__titulo" tabIndex={-1}>
              Holerites
            </h1>
          </div>
        </header>
        {falhou ? (
          <div className="folha__erro" role="alert">
            <span>{falhou}</span>
            <Button variant="secondary" onClick={() => void carregar()}>
              Tentar novamente
            </Button>
          </div>
        ) : (
          <Esqueleto rotulo="Carregando os holerites…" linhas={6} />
        )}
      </div>
    );

  if (rota.parte === "enviar" && dados.permissoes.operar)
    return (
      <EnviarHolerites
        cliente={cliente}
        folhaId={folhaId}
        dados={dados}
        tipoInicial={rota.tipo}
        onVoltar={() => paraLista()}
        onEnviado={carregar}
        onVerLista={paraLista}
        onAviso={onAviso}
      />
    );

  if (
    rota.parte === "conferir" &&
    rota.colaboradorId &&
    dados.permissoes.operar
  )
    return (
      <ConferirHolerite
        cliente={cliente}
        folhaId={folhaId}
        dados={dados}
        tipo={rota.tipo}
        colaboradorId={rota.colaboradorId}
        onIrPara={(colaboradorId) => onIr({ ...rota, colaboradorId })}
        onVoltar={() => paraLista()}
        onMudou={carregar}
        onAviso={onAviso}
      />
    );

  return (
    <ListaDeHolerites
      cliente={cliente}
      folhaId={folhaId}
      dados={dados}
      tipo={rota.tipo}
      falhou={falhou}
      onTipo={paraLista}
      onEnviar={() => onIr({ ...rota, parte: "enviar", colaboradorId: null })}
      onConferir={(colaboradorId) =>
        onIr({ ...rota, parte: "conferir", colaboradorId })
      }
      onVoltar={onVoltar}
      onMudou={carregar}
      onAviso={onAviso}
    />
  );
}

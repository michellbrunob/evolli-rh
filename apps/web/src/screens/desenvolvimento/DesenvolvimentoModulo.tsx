/**
 * T218 — o módulo Colaboradores › Desenvolvimento: recebe a rota do shell
 * (`#/desenvolvimento…`) e mostra a tela dela. A lista de PDIs e os modelos
 * (frente W2) e o assistente Novo PDI e a página do PDI (frente W1, em
 * `./pdi`) moram aqui (apêndice B.10 e B.12 da decisão).
 */
import { useEffect } from "react";
import { Button } from "../../ui";
import {
  useTrilhaComplementar,
  type NivelDaTrilha,
} from "../../app/trilhaComplementar";
import { GarantirAvisos } from "../pesquisas/avisos";
import { voltarAoTopo } from "../pesquisas/voltarAoTopo";
import { DESENVOLVIMENTO_TITULO_ID, ListaDePdis } from "./ListaDePdis";
import { ModelosDePdi } from "./ModelosDePdi";
import { PaginaDoModelo } from "./PaginaDoModelo";
import { EditorDeModelo } from "./EditorDeModelo";
import type { ServicoDeDesenvolvimento } from "./servicoDeDesenvolvimento";
import type { RotaDeDesenvolvimento } from "./rotasDeDesenvolvimento";
import { AssistenteDoPdi } from "./pdi/AssistenteDoPdi";
import { PaginaDoPdi } from "./pdi/PaginaDoPdi";
import { enderecoDaFicha } from "./pdi/enderecosDoPdi";
import "./Desenvolvimento.css";

export { DESENVOLVIMENTO_TITULO_ID };

export interface OpcoesDaNavegacaoDeDesenvolvimento {
  /** Troca a entrada do histórico em vez de criar outra (abas, correções). */
  readonly substituir?: boolean;
}

export function DesenvolvimentoModulo({
  servico,
  rota,
  podeEditar,
  semEmpresa = false,
  onNavegar,
}: {
  readonly servico: ServicoDeDesenvolvimento;
  readonly rota: RotaDeDesenvolvimento;
  /** RH e DP criam e editam modelos (o servidor decide cada pedido). */
  readonly podeEditar: boolean;
  /** Acesso global sem empresa ativa: pede a escolha. */
  readonly semEmpresa?: boolean;
  readonly onNavegar: (
    rota: RotaDeDesenvolvimento,
    opcoes?: OpcoesDaNavegacaoDeDesenvolvimento,
  ) => void;
}) {
  // A trilha ganha o nível da tela ("Modelos", "Novo modelo"...).
  useTrilhaComplementar(niveisDaTrilha(rota, onNavegar), () =>
    onNavegar({ tela: "lista" }),
  );
  // Trocar de tela leva ao topo (as telas são longas).
  const chave = JSON.stringify(rota);
  useEffect(() => {
    voltarAoTopo();
  }, [chave]);

  if (semEmpresa) {
    return (
      <div className="desenvolvimento">
        <h1
          id={DESENVOLVIMENTO_TITULO_ID}
          className="desenvolvimento__titulo"
          tabIndex={-1}
        >
          Desenvolvimento
        </h1>
        <p className="desenvolvimento__nota" role="status">
          Escolha uma empresa ativa no menu para ver os PDIs.
        </p>
      </div>
    );
  }

  return (
    <GarantirAvisos>
      <Tela
        servico={servico}
        rota={rota}
        podeEditar={podeEditar}
        onNavegar={onNavegar}
      />
    </GarantirAvisos>
  );
}

/** Os níveis da trilha depois de "Desenvolvimento", por tela. */
export function niveisDaTrilha(
  rota: RotaDeDesenvolvimento,
  onNavegar: (rota: RotaDeDesenvolvimento) => void,
): readonly NivelDaTrilha[] | null {
  const modelos: NivelDaTrilha = {
    rotulo: "Modelos",
    onSelecionar: () => onNavegar({ tela: "modelos", origem: "sistema" }),
  };
  switch (rota.tela) {
    case "lista":
      return null;
    case "modelos":
      return [{ rotulo: "Modelos" }];
    case "modelo":
      return [modelos, { rotulo: "Modelo de PDI" }];
    case "novoModelo":
      return [modelos, { rotulo: "Novo modelo" }];
    case "editarModelo":
      return [modelos, { rotulo: "Editar modelo" }];
    case "novoPdi":
    case "rascunho":
      return [{ rotulo: "Novo PDI" }];
    case "pdi":
      return [{ rotulo: "PDI" }];
  }
}

function Tela({
  servico,
  rota,
  podeEditar,
  onNavegar,
}: {
  readonly servico: ServicoDeDesenvolvimento;
  readonly rota: RotaDeDesenvolvimento;
  readonly podeEditar: boolean;
  readonly onNavegar: (
    rota: RotaDeDesenvolvimento,
    opcoes?: OpcoesDaNavegacaoDeDesenvolvimento,
  ) => void;
}) {
  /** Sair do assistente: volta para onde a pessoa estava (ficha ou lista). */
  const voltar = () => {
    if (window.history.length > 1) window.history.back();
    else onNavegar({ tela: "lista" });
  };
  switch (rota.tela) {
    case "lista":
      return <ListaDePdis servico={servico} onNavegar={onNavegar} />;
    case "modelos":
      return (
        <ModelosDePdi
          servico={servico}
          origem={rota.origem}
          podeEditar={podeEditar}
          onNavegar={onNavegar}
        />
      );
    case "modelo":
      return (
        <PaginaDoModelo
          key={rota.id}
          servico={servico}
          modeloId={rota.id}
          podeEditar={podeEditar}
          onNavegar={onNavegar}
        />
      );
    case "novoModelo":
    case "editarModelo":
      if (!podeEditar) {
        return (
          <TelaIndisponivel
            titulo="Modelo de PDI"
            texto="Quem cria e edita modelos é o RH ou o DP."
            onVoltar={() => onNavegar({ tela: "modelos", origem: "sistema" })}
          />
        );
      }
      return rota.tela === "novoModelo" ? (
        <EditorDeModelo key="novo" servico={servico} onNavegar={onNavegar} />
      ) : (
        <EditorDeModelo
          key={rota.id}
          servico={servico}
          modeloId={rota.id}
          onNavegar={onNavegar}
        />
      );
    // Frente W1: o assistente Novo PDI (do zero, de um modelo, para uma
    // pessoa) e o rascunho reaberto. Os dois ramos devolvem o MESMO
    // assistente (sem chave por rota): quando o rascunho nasce, a URL troca
    // para a dele sem remontar a tela nem perder a etapa.
    case "novoPdi":
    case "rascunho":
      return (
        <AssistenteDoPdi
          tituloId={DESENVOLVIMENTO_TITULO_ID}
          colaboradorId={
            rota.tela === "novoPdi" ? rota.colaboradorId : undefined
          }
          modeloId={rota.tela === "novoPdi" ? rota.modeloId : undefined}
          rascunhoId={rota.tela === "rascunho" ? rota.id : undefined}
          onRascunhoCriado={(id) =>
            onNavegar({ tela: "rascunho", id }, { substituir: true })
          }
          onAbrirPdi={(id) => onNavegar({ tela: "pdi", id })}
          onVoltar={voltar}
          onCriarOutro={() => onNavegar({ tela: "novoPdi" })}
          onVerLista={() => onNavegar({ tela: "lista" })}
        />
      );
    // Frente W1: a página do PDI.
    case "pdi":
      return (
        <PaginaDoPdi
          key={rota.id}
          tituloId={DESENVOLVIMENTO_TITULO_ID}
          pdiId={rota.id}
          onVoltar={() => onNavegar({ tela: "lista" })}
          onAbrirPdi={(id) => onNavegar({ tela: "pdi", id })}
          onAbrirRascunho={(id) => onNavegar({ tela: "rascunho", id })}
          onAbrirFicha={(colaboradorId) => {
            window.location.hash = enderecoDaFicha(colaboradorId);
          }}
        />
      );
  }
}

function TelaIndisponivel({
  titulo,
  texto,
  onVoltar,
}: {
  readonly titulo: string;
  readonly texto: string;
  readonly onVoltar: () => void;
}) {
  return (
    <div className="desenvolvimento">
      <h1
        id={DESENVOLVIMENTO_TITULO_ID}
        className="desenvolvimento__titulo"
        tabIndex={-1}
      >
        {titulo}
      </h1>
      <p className="desenvolvimento__nota" role="status">
        {texto}
      </p>
      <div>
        <Button onClick={onVoltar}>Voltar</Button>
      </div>
    </div>
  );
}

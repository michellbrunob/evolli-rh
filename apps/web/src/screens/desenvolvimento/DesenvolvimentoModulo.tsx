/**
 * T218 — o módulo Colaboradores › Desenvolvimento: recebe a rota do shell
 * (`#/desenvolvimento…`) e mostra a tela dela. A lista de PDIs e os modelos
 * (frente W2) e o assistente Novo PDI e a página do PDI (frente W1, em
 * `./pdi`) moram aqui (apêndice B.10 e B.12 da decisão).
 */
import {
  Component,
  useEffect,
  useState,
  type ErrorInfo,
  type ReactNode,
} from "react";
import { Button } from "../../ui";
import {
  useTrilhaComplementar,
  type NivelDaTrilha,
} from "../../app/trilhaComplementar";
import { GarantirAvisos } from "../pesquisas/avisos";
import { voltarAoTopo } from "../pesquisas/voltarAoTopo";
import { DESENVOLVIMENTO_TITULO_ID, ListaDePdis } from "./ListaDePdis";
import { IndicadoresDePdi } from "./IndicadoresDePdi";
import { ModelosDePdi } from "./ModelosDePdi";
import { PaginaDoModelo } from "./PaginaDoModelo";
import { EditorDeModelo } from "./EditorDeModelo";
import type { ServicoDeDesenvolvimento } from "./servicoDeDesenvolvimento";
import type { RotaDeDesenvolvimento } from "./rotasDeDesenvolvimento";
import { AssistenteDoPdi } from "./pdi/AssistenteDoPdi";
import { PaginaDoPdi } from "./pdi/PaginaDoPdi";
import { enderecoDaFicha } from "./pdi/enderecosDoPdi";
import { ListaDe1a1 } from "./reunioes/ListaDe1a1";
import { AssistenteDa1a1 } from "./reunioes/AssistenteDa1a1";
import { EscolhaDaPessoa1a1 } from "./reunioes/EscolhaDaPessoa1a1";
import { PaginaDa1a1 } from "./reunioes/PaginaDa1a1";
import { HistoricoDa1a1 } from "./reunioes/HistoricoDa1a1";
import { LembreteAosGestores } from "./reunioes/LembreteAosGestores";
import {
  servicoDas1a1DoServidor,
  type ServicoDas1a1,
} from "./reunioes/servicoDas1a1";
import "./Desenvolvimento.css";

export { DESENVOLVIMENTO_TITULO_ID };

export interface OpcoesDaNavegacaoDeDesenvolvimento {
  /** Troca a entrada do histórico em vez de criar outra (abas, correções). */
  readonly substituir?: boolean;
}

export function DesenvolvimentoModulo({
  servico,
  servicoDas1a1 = servicoDas1a1DoServidor,
  rota,
  podeEditar,
  semEmpresa = false,
  onNavegar,
}: {
  readonly servico: ServicoDeDesenvolvimento;
  /** T222 — as chamadas das Reuniões 1:1 (os testes passam um falso). */
  readonly servicoDas1a1?: ServicoDas1a1;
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
  // "Criar outro" abre um assistente novo (os demais trocam de tela).
  const [geracaoDoAssistente, setGeracaoDoAssistente] = useState(0);
  const chave = chaveDaTela(rota, geracaoDoAssistente);
  // Trocar de tela leva ao topo (as telas são longas).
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
      {/* P1-01: a falha de uma tela fica nela (o shell e o menu seguem). */}
      <LimiteDeFalha key={chave} onVoltar={() => onNavegar({ tela: "lista" })}>
        <Tela
          servico={servico}
          servicoDas1a1={servicoDas1a1}
          rota={rota}
          podeEditar={podeEditar}
          onNavegar={onNavegar}
          onCriarOutroPdi={() => {
            setGeracaoDoAssistente((g) => g + 1);
            onNavegar({ tela: "novoPdi" });
          }}
        />
      </LimiteDeFalha>
    </GarantirAvisos>
  );
}

/**
 * A chave da tela (P2-01): o Novo PDI e o rascunho que nasce dele são a
 * MESMA tela — trocar a URL para a do rascunho não pode remontar o
 * assistente (voltaria à etapa 1). As demais rotas remontam a cada troca.
 */
export function chaveDaTela(
  rota: RotaDeDesenvolvimento,
  geracaoDoAssistente = 0,
): string {
  if (rota.tela === "novoPdi" || rota.tela === "rascunho")
    return `assistente:${geracaoDoAssistente}`;
  return JSON.stringify(rota);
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
  const reunioes: NivelDaTrilha = {
    rotulo: "Reuniões 1:1",
    onSelecionar: () => onNavegar({ tela: "reunioes" }),
  };
  switch (rota.tela) {
    case "lista":
      return null;
    case "indicadores":
      return [{ rotulo: "Indicadores" }];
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
    case "reunioes":
      return [{ rotulo: "Reuniões 1:1" }];
    case "novaReuniao":
      return [reunioes, { rotulo: "Registrar 1:1" }];
    case "lembrete1a1":
      return [reunioes, { rotulo: "Lembrar gestores" }];
    case "historico1a1":
      return [reunioes, { rotulo: "Histórico" }];
    case "reuniao":
      return [reunioes, { rotulo: "1:1" }];
  }
}

function Tela({
  servico,
  servicoDas1a1,
  rota,
  podeEditar,
  onNavegar,
  onCriarOutroPdi,
}: {
  readonly servico: ServicoDeDesenvolvimento;
  readonly servicoDas1a1: ServicoDas1a1;
  readonly rota: RotaDeDesenvolvimento;
  readonly podeEditar: boolean;
  readonly onNavegar: (
    rota: RotaDeDesenvolvimento,
    opcoes?: OpcoesDaNavegacaoDeDesenvolvimento,
  ) => void;
  readonly onCriarOutroPdi: () => void;
}) {
  /** Sair do assistente: volta para onde a pessoa estava (ficha ou lista). */
  const voltar = () => {
    if (window.history.length > 1) window.history.back();
    else onNavegar({ tela: "lista" });
  };
  switch (rota.tela) {
    case "lista":
      return <ListaDePdis servico={servico} onNavegar={onNavegar} />;
    case "indicadores":
      return <IndicadoresDePdi servico={servico} onNavegar={onNavegar} />;
    case "modelos":
      return (
        <ModelosDePdi
          servico={servico}
          origem={rota.origem}
          colaboradorId={rota.colaboradorId}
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
          colaboradorId={rota.colaboradorId}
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
    // assistente (a chave da tela é a mesma, `chaveDaTela`): quando o rascunho nasce, a URL troca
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
          anteriorId={rota.tela === "novoPdi" ? rota.anteriorId : undefined}
          comecar={rota.tela === "novoPdi" ? rota.comecar : undefined}
          copiaDeId={rota.tela === "novoPdi" ? rota.copiaDeId : undefined}
          rascunhoId={rota.tela === "rascunho" ? rota.id : undefined}
          onRascunhoCriado={(id) =>
            onNavegar({ tela: "rascunho", id }, { substituir: true })
          }
          onAbrirPdi={(id) => onNavegar({ tela: "pdi", id })}
          onEscolherModelo={() =>
            onNavegar({ tela: "modelos", origem: "sistema" })
          }
          onVoltar={voltar}
          onCriarOutro={onCriarOutroPdi}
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
          {...(rota.concluir ? { janelaInicial: "concluir" as const } : {})}
          onVoltar={() => onNavegar({ tela: "lista" })}
          onAbrirPdi={(id) => onNavegar({ tela: "pdi", id })}
          onAbrirRascunho={(id) => onNavegar({ tela: "rascunho", id })}
          onDuplicar={(copiaDeId) => onNavegar({ tela: "novoPdi", copiaDeId })}
          onCriarProximo={(anteriorId, colaboradorId) =>
            onNavegar({ tela: "novoPdi", colaboradorId, anteriorId })
          }
          onAbrirFicha={(colaboradorId) => {
            window.location.hash = enderecoDaFicha(colaboradorId);
          }}
        />
      );
    // T222 — Reuniões 1:1.
    case "reunioes":
      return <ListaDe1a1 servico={servicoDas1a1} onNavegar={onNavegar} />;
    case "novaReuniao":
      // Revisão T222 (item 10): sem pessoa, primeiro a escolha de quem.
      return rota.colaboradorId ? (
        <AssistenteDa1a1
          key={rota.colaboradorId}
          servico={servicoDas1a1}
          tituloId={DESENVOLVIMENTO_TITULO_ID}
          colaboradorId={rota.colaboradorId}
          onVoltar={voltar}
          onAbrir={(id) =>
            onNavegar({ tela: "reuniao", id }, { substituir: true })
          }
          onTrocarPessoa={() => onNavegar({ tela: "novaReuniao" })}
        />
      ) : (
        <EscolhaDaPessoa1a1
          servico={servicoDas1a1}
          tituloId={DESENVOLVIMENTO_TITULO_ID}
          onVoltar={voltar}
          onRegistrar={(colaboradorId) =>
            onNavegar({ tela: "novaReuniao", colaboradorId })
          }
        />
      );
    case "lembrete1a1":
      return (
        <LembreteAosGestores
          servico={servicoDas1a1}
          tituloId={DESENVOLVIMENTO_TITULO_ID}
          onVoltar={voltar}
          onConcluir={() => onNavegar({ tela: "reunioes" })}
        />
      );
    case "historico1a1":
      return (
        <HistoricoDa1a1
          servico={servicoDas1a1}
          tituloId={DESENVOLVIMENTO_TITULO_ID}
          colaboradorId={rota.colaboradorId}
          onAbrir={(id) => onNavegar({ tela: "reuniao", id })}
          onRegistrar={(colaboradorId) =>
            onNavegar({ tela: "novaReuniao", colaboradorId })
          }
          onAbrirFicha={(colaboradorId) => {
            window.location.hash = enderecoDaFicha(colaboradorId);
          }}
        />
      );
    case "reuniao":
      return (
        <PaginaDa1a1
          servico={servicoDas1a1}
          tituloId={DESENVOLVIMENTO_TITULO_ID}
          reuniaoId={rota.id}
          onAbrir={(id) => onNavegar({ tela: "reuniao", id })}
          onHistorico={(colaboradorId) =>
            onNavegar({ tela: "historico1a1", colaboradorId })
          }
          onExcluida={(colaboradorId) =>
            onNavegar(
              { tela: "historico1a1", colaboradorId },
              { substituir: true },
            )
          }
        />
      );
  }
}

class LimiteDeFalha extends Component<
  { readonly children: ReactNode; readonly onVoltar: () => void },
  { readonly falhou: boolean }
> {
  override state = { falhou: false };

  static getDerivedStateFromError(): { falhou: boolean } {
    return { falhou: true };
  }

  override componentDidCatch(erro: Error, info: ErrorInfo): void {
    // Só o registro técnico no console; a tela mostra a saída.
    console.error("Desenvolvimento: falha ao mostrar a tela", erro, info);
  }

  override render() {
    if (!this.state.falhou) return this.props.children;
    return (
      <TelaIndisponivel
        titulo="Não foi possível mostrar esta tela"
        texto="Algo inesperado aconteceu ao carregar. Volte à lista e tente de novo; se continuar, recarregue a página."
        rotuloVoltar="Voltar à lista"
        onVoltar={() => {
          this.setState({ falhou: false });
          this.props.onVoltar();
        }}
      />
    );
  }
}

function TelaIndisponivel({
  titulo,
  texto,
  rotuloVoltar = "Voltar",
  onVoltar,
}: {
  readonly titulo: string;
  readonly texto: string;
  readonly rotuloVoltar?: string;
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
        <Button onClick={onVoltar}>{rotuloVoltar}</Button>
      </div>
    </div>
  );
}

/**
 * T229 — o módulo Recrutamento: recebe a rota do shell (`#/recrutamento…`)
 * e mostra a tela dela (vagas, nova vaga, divulgação, detalhe e funil,
 * ficha do candidato, contratar, banco de talentos e perfil). Só RH e
 * master; quem grava ou recusa é sempre o servidor.
 */
import { useCallback, useEffect, useState } from "react";
import {
  useTrilhaComplementar,
  type NivelDaTrilha,
} from "../../app/trilhaComplementar";
import type { NovaAdmissaoScreenProps } from "../pessoas/NovaAdmissaoScreen";
import { GarantirAvisos } from "../pesquisas/avisos";
import { voltarAoTopo } from "../pesquisas/voltarAoTopo";
import {
  recrutamentoClient,
  type ClienteDoRecrutamento,
} from "../../api/recrutamentoClient";
import { ListaDeVagas } from "./ListaDeVagas";
import { NovaVaga } from "./NovaVaga";
import { VagaPublicada } from "./VagaPublicada";
import { DetalheDaVaga } from "./DetalheDaVaga";
import { FichaDoCandidato } from "./FichaDoCandidato";
import { ContratarCandidato } from "./ContratarCandidato";
import { BancoDeTalentos, PerfilDoTalento } from "./BancoDeTalentos";
import { PaginaDeCarreiras } from "./PaginaDeCarreiras";
import { ImportarCurriculos } from "./ImportarCurriculos";
import {
  RECRUTAMENTO_TITULO_ID,
  type RotaDeRecrutamento,
} from "./rotasDeRecrutamento";
import "./Recrutamento.css";

export { RECRUTAMENTO_TITULO_ID };

export interface OpcoesDaNavegacaoDeRecrutamento {
  /** Troca a entrada do histórico em vez de criar outra (abas, correções). */
  readonly substituir?: boolean;
}

export function RecrutamentoModulo({
  rota,
  onNavegar,
  semEmpresa = false,
  empresaId,
  empresaNome,
  papel,
  onAbrirAdmitido,
  cliente = recrutamentoClient,
}: {
  readonly rota: RotaDeRecrutamento;
  readonly onNavegar: (
    rota: RotaDeRecrutamento,
    opcoes?: OpcoesDaNavegacaoDeRecrutamento,
  ) => void;
  /** Acesso global sem empresa ativa: pede a escolha. */
  readonly semEmpresa?: boolean;
  readonly empresaId: string | null;
  readonly empresaNome: string;
  readonly papel: string | null;
  readonly onAbrirAdmitido: NovaAdmissaoScreenProps["onAbrirAdmitido"];
  /** As chamadas ao servidor (os testes passam um falso). */
  readonly cliente?: ClienteDoRecrutamento;
}) {
  // R-124 — o título de cada vaga vista, para a trilha ("Vagas / {título}").
  const [titulos, setTitulos] = useState<Readonly<Record<string, string>>>({});
  const anotarTitulo = useCallback(
    (vagaId: string, titulo: string) =>
      setTitulos((m) =>
        m[vagaId] === titulo ? m : { ...m, [vagaId]: titulo },
      ),
    [],
  );
  useTrilhaComplementar(niveisDaTrilha(rota, onNavegar, titulos), () =>
    onNavegar(
      rota.tela === "banco" ||
        rota.tela === "talento" ||
        (rota.tela === "importar" && rota.vagaId === null)
        ? { tela: "banco" }
        : { tela: "lista", aba: "abertas" },
    ),
  );
  // T232 — R-25: trocar a aba do perfil não recarrega a pessoa (nem a da
  // ficha do candidato, R-15).
  const chave =
    rota.tela === "lista" || rota.tela === "vaga"
      ? `${rota.tela}:${"vagaId" in rota ? rota.vagaId : ""}`
      : rota.tela === "talento"
        ? `talento:${rota.talentoId}`
        : rota.tela === "candidato"
          ? `candidato:${rota.candidaturaId}`
          : JSON.stringify(rota);
  useEffect(() => {
    voltarAoTopo();
  }, [chave]);

  if (semEmpresa) {
    return (
      <div className="recrut">
        <h1 id={RECRUTAMENTO_TITULO_ID} tabIndex={-1}>
          Recrutamento
        </h1>
        <p className="recrut__mudo" role="status">
          Escolha uma empresa ativa no menu para ver as vagas e o banco de
          talentos.
        </p>
      </div>
    );
  }

  return (
    <GarantirAvisos>
      <Tela
        key={chave}
        rota={rota}
        cliente={cliente}
        empresaId={empresaId}
        empresaNome={empresaNome}
        papel={papel}
        onAbrirAdmitido={onAbrirAdmitido}
        onTitulo={anotarTitulo}
        onNavegar={onNavegar}
      />
    </GarantirAvisos>
  );
}

/** Os níveis da trilha depois de "Recrutamento", por tela. */
export function niveisDaTrilha(
  rota: RotaDeRecrutamento,
  onNavegar: (rota: RotaDeRecrutamento) => void,
  /** R-124 — os títulos já conhecidos, por vaga ("Vaga" enquanto carrega). */
  titulos: Readonly<Record<string, string>> = {},
): readonly NivelDaTrilha[] | null {
  const tituloDa = (vagaId: string) => titulos[vagaId] ?? "Vaga";
  // O menu já põe "Vagas" na trilha: aqui só os níveis abaixo dele.
  switch (rota.tela) {
    case "lista":
      return null;
    case "banco":
      return null;
    case "novaVaga":
      return [{ rotulo: "Nova vaga" }];
    case "publicada":
      return [{ rotulo: "Vaga publicada" }];
    case "editar":
      return [{ rotulo: "Editar vaga" }];
    case "vaga":
      return [{ rotulo: tituloDa(rota.vagaId) }];
    case "candidato":
    case "contratar": {
      const vaga: NivelDaTrilha = {
        rotulo: tituloDa(rota.vagaId),
        onSelecionar: () =>
          onNavegar({
            tela: "vaga",
            vagaId: rota.vagaId,
            aba: "candidatos",
            vista: "quadro",
          }),
      };
      return rota.tela === "candidato"
        ? [vaga, { rotulo: "Candidato" }]
        : [vaga, { rotulo: "Contratar" }];
    }
    case "talento":
      return [{ rotulo: "Perfil" }];
    case "carreiras":
      // T232 — item próprio do menu: o menu já põe o nome na trilha.
      return null;
    case "importar":
      return rota.vagaId
        ? [
            {
              rotulo: tituloDa(rota.vagaId!),
              onSelecionar: () =>
                onNavegar({
                  tela: "vaga",
                  vagaId: rota.vagaId!,
                  aba: "candidatos",
                  vista: "quadro",
                }),
            },
            { rotulo: "Importar currículos" },
          ]
        : [{ rotulo: "Importar currículos" }];
  }
}

function Tela({
  rota,
  cliente,
  empresaId,
  empresaNome,
  papel,
  onAbrirAdmitido,
  onTitulo,
  onNavegar,
}: {
  readonly rota: RotaDeRecrutamento;
  readonly onTitulo: (vagaId: string, titulo: string) => void;
  readonly cliente: ClienteDoRecrutamento;
  readonly empresaId: string | null;
  readonly empresaNome: string;
  readonly papel: string | null;
  readonly onAbrirAdmitido: NovaAdmissaoScreenProps["onAbrirAdmitido"];
  readonly onNavegar: (
    rota: RotaDeRecrutamento,
    opcoes?: OpcoesDaNavegacaoDeRecrutamento,
  ) => void;
}) {
  switch (rota.tela) {
    case "lista":
      return (
        <ListaDeVagas cliente={cliente} aba={rota.aba} onNavegar={onNavegar} />
      );
    case "novaVaga":
      return (
        <NovaVaga
          cliente={cliente}
          empresaId={empresaId}
          empresaNome={empresaNome}
          onNavegar={onNavegar}
        />
      );
    case "editar":
      return (
        <NovaVaga
          cliente={cliente}
          empresaId={empresaId}
          empresaNome={empresaNome}
          vagaId={rota.vagaId}
          secaoInicial={rota.secao}
          onNavegar={onNavegar}
        />
      );
    case "publicada":
      return (
        <VagaPublicada
          cliente={cliente}
          vagaId={rota.vagaId}
          empresaNome={empresaNome}
          onNavegar={onNavegar}
        />
      );
    case "vaga":
      return (
        <DetalheDaVaga
          cliente={cliente}
          vagaId={rota.vagaId}
          aba={rota.aba}
          vista={rota.vista}
          ordem={rota.ordem ?? "recentes"}
          etapa={rota.etapa ?? null}
          abrirMeta={rota.meta === true}
          empresaNome={empresaNome}
          onTitulo={onTitulo}
          onNavegar={onNavegar}
        />
      );
    case "candidato":
      return (
        <FichaDoCandidato
          cliente={cliente}
          vagaId={rota.vagaId}
          candidaturaId={rota.candidaturaId}
          aba={rota.aba ?? null}
          onTitulo={onTitulo}
          onNavegar={onNavegar}
        />
      );
    case "contratar":
      return (
        <ContratarCandidato
          cliente={cliente}
          vagaId={rota.vagaId}
          candidaturaId={rota.candidaturaId}
          papel={papel}
          onAbrirAdmitido={onAbrirAdmitido}
          onNavegar={onNavegar}
        />
      );
    case "banco":
      return <BancoDeTalentos cliente={cliente} onNavegar={onNavegar} />;
    case "talento":
      return (
        <PerfilDoTalento
          cliente={cliente}
          talentoId={rota.talentoId}
          aba={rota.aba ?? "resumo"}
          onNavegar={onNavegar}
        />
      );
    case "carreiras":
      return <PaginaDeCarreiras cliente={cliente} onNavegar={onNavegar} />;
    case "importar":
      return (
        <ImportarCurriculos
          cliente={cliente}
          vagaId={rota.vagaId}
          onNavegar={onNavegar}
        />
      );
  }
}

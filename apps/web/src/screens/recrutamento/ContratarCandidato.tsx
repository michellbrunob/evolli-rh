/**
 * T229 — R-16 (contratar): abre a Nova admissão que já existe, preenchida
 * com nome, e-mail, telefone e CPF da candidatura (tudo editável). Quando o
 * servidor cria o colaborador, a candidatura e o talento ficam ligados a ele
 * (o servidor confere empresa e CPF). Sem admissão digital nesta fatia.
 */
import { useEffect, useRef, useState } from "react";
import { EmptyState } from "../../components";
import { Button } from "../../ui";
import { IconeVoltar } from "../../ui/icones";
import {
  ErroDoRecrutamento,
  type ClienteDoRecrutamento,
  type FichaDoCandidato,
} from "../../api/recrutamentoClient";
import {
  NovaAdmissaoScreen,
  type NovaAdmissaoScreenProps,
} from "../pessoas/NovaAdmissaoScreen";
import { useAvisar } from "../pesquisas/avisos";
import { nomeCompleto } from "./regrasDoRecrutamento";
import {
  RECRUTAMENTO_TITULO_ID,
  type RotaDeRecrutamento,
} from "./rotasDeRecrutamento";
import { Esqueleto } from "../../ui/movimento";

export function ContratarCandidato({
  cliente,
  vagaId,
  candidaturaId,
  papel,
  onAbrirAdmitido,
  onNavegar,
}: {
  readonly cliente: ClienteDoRecrutamento;
  readonly vagaId: string;
  readonly candidaturaId: string;
  readonly papel: string | null;
  readonly onAbrirAdmitido: NovaAdmissaoScreenProps["onAbrirAdmitido"];
  readonly onNavegar: (
    rota: RotaDeRecrutamento,
    opcoes?: { substituir?: boolean },
  ) => void;
}) {
  const avisar = useAvisar();
  const [f, setF] = useState<FichaDoCandidato | null>(null);
  const [falha, setFalha] = useState(false);
  const [ligacao, setLigacao] = useState<"ok" | "falhou" | null>(null);
  const admitido = useRef<string | null>(null);

  useEffect(() => {
    cliente
      .ficha(candidaturaId)
      .then(setF)
      .catch(() => setFalha(true));
  }, [cliente, candidaturaId]);

  async function ligar(colaboradorId: string) {
    admitido.current = colaboradorId;
    try {
      await cliente.registrarContratacao(candidaturaId, colaboradorId);
      setLigacao("ok");
      avisar("Contratação registrada na vaga", {
        texto: "A candidatura ficou ligada à ficha do novo colaborador.",
      });
    } catch (e) {
      // Já ligada (repetição) conta como feita.
      if (e instanceof ErroDoRecrutamento && e.codigo === "ja_contratada") {
        setLigacao("ok");
        return;
      }
      setLigacao("falhou");
      avisar(
        "O colaborador foi criado, mas a vaga não registrou a contratação.",
        {
          tom: "erro",
          texto: "Tente de novo pelo aviso no topo da página.",
        },
      );
    }
  }

  const voltarParaFicha = () =>
    onNavegar({ tela: "candidato", vagaId, candidaturaId });

  const indisponivel = (titulo: string, texto: string) => (
    <div className="recrut">
      <button
        type="button"
        className="recrut__voltar"
        onClick={voltarParaFicha}
      >
        <IconeVoltar tamanho={16} />
        Voltar para o candidato
      </button>
      <h1
        id={RECRUTAMENTO_TITULO_ID}
        tabIndex={-1}
        className="recrut__so-leitor"
      >
        Contratar
      </h1>
      <EmptyState title={titulo} description={texto} />
    </div>
  );

  if (falha)
    return indisponivel(
      "Candidato não encontrado",
      "A candidatura pode ter sido excluída.",
    );
  if (!f) {
    return (
      <div className="recrut" aria-busy="true">
        <h1 id={RECRUTAMENTO_TITULO_ID} tabIndex={-1}>
          Contratar
        </h1>
        <Esqueleto anunciar={false} rotulo="Carregando…" linhas={3} compacto />
      </div>
    );
  }
  const c = f.candidatura;
  if (c.colaboradorId && ligacao === null) {
    return indisponivel(
      `${nomeCompleto(c)} já é colaborador`,
      "A contratação desta candidatura já foi registrada.",
    );
  }
  if (c.etapa !== "aprovados" && ligacao === null) {
    return indisponivel(
      `${nomeCompleto(c)} ainda não está em Aprovados`,
      "A contratação começa quando o candidato vai para a etapa Aprovados da vaga.",
    );
  }
  // T231 — D-38: quem veio do RH sem CPF não tem como ser ligado.
  if (!c.cpf && ligacao === null) {
    return indisponivel(
      `Falta o CPF de ${nomeCompleto(c)}`,
      "A contratação liga a candidatura ao colaborador pelo CPF. Informe o CPF em Corrigir dados, na ficha do candidato, e volte aqui.",
    );
  }

  return (
    <div className="recrut">
      {ligacao === "falhou" ? (
        <div className="recrut__aviso-rascunho" role="alert">
          <span>
            O colaborador foi criado, mas a vaga ainda não registrou a
            contratação.
          </span>
          <Button
            variant="secondary"
            onClick={() => admitido.current && void ligar(admitido.current)}
          >
            Registrar de novo
          </Button>
        </div>
      ) : null}
      <NovaAdmissaoScreen
        papelDoAtor={papel}
        preenchimento={{
          nome: nomeCompleto(c),
          email: c.email,
          telefone: c.telefone ?? "",
          cpf: c.cpf ?? "",
        }}
        onAdmitido={(id) => void ligar(id)}
        onSair={voltarParaFicha}
        onAbrirAdmitido={onAbrirAdmitido}
      />
    </div>
  );
}

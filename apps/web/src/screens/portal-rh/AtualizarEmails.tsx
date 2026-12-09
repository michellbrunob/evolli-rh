/**
 * T224 — D-20: ação "Atualizar e-mails" do cartão de cobertura. Abre uma
 * janela com os três passos: baixar o modelo (as pessoas ativas, com o
 * e-mail atual), enviar a planilha preenchida e conferir a prévia ("N
 * e-mails novos, N alterados, N com erro") antes de gravar. Só o e-mail
 * pessoal do cadastro muda; célula vazia não apaga nada.
 */
import { useRef, useState } from "react";
import {
  conferirEmailsDoTime,
  gravarEmailsDoTime,
  listarEmailsDoTime,
  type LinhaDaPlanilhaDeEmails,
  type PreviaDosEmails,
} from "../../api/portalClient";
import { Button } from "../../components";
import { Dialog } from "../../ui";
import { plural } from "../../format/plural";
import {
  IconeBaixarArquivo,
  IconeEmail,
  IconeEnviarArquivo,
} from "../../ui/icones";
import { registrarExportacao } from "../../api/exportacoesClient";
import { baixarArquivo } from "../dashboard/exportacao";
import { TIPO_MIME_XLSX } from "../pessoas/importacao/planilhaXlsx";
import {
  lerPlanilhaDeEmails,
  montarModeloDeEmails,
  NOME_DO_MODELO_DE_EMAILS,
  textoDaPrevia,
  textoDoMotivo,
} from "./planilhaDeEmails";
import "./AtualizarEmails.css";

type Etapa =
  | { tipo: "inicio" }
  | { tipo: "conferindo" }
  | {
      tipo: "previa";
      linhas: LinhaDaPlanilhaDeEmails[];
      previa: PreviaDosEmails;
    }
  | { tipo: "gravando" }
  | { tipo: "gravado"; gravados: number };

export function AtualizarEmails({
  onConcluido,
}: {
  readonly onConcluido: () => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [etapa, setEtapa] = useState<Etapa>({ tipo: "inicio" });
  const [erro, setErro] = useState<string | null>(null);
  const [baixando, setBaixando] = useState(false);
  const campo = useRef<HTMLInputElement | null>(null);

  function fechar() {
    setAberto(false);
    setEtapa({ tipo: "inicio" });
    setErro(null);
  }

  async function baixarModelo() {
    setErro(null);
    setBaixando(true);
    try {
      const pessoas = await listarEmailsDoTime();
      // T242 (R-227): a planilha leva nome, matrícula e e-mail de cada
      // pessoa; registrada na trilha antes de sair.
      await registrarExportacao("colaboradores");
      baixarArquivo(
        montarModeloDeEmails(pessoas),
        NOME_DO_MODELO_DE_EMAILS,
        TIPO_MIME_XLSX,
      );
    } catch {
      setErro("Não foi possível montar o modelo agora. Tente de novo.");
    } finally {
      setBaixando(false);
    }
  }

  async function receber(arquivo: File | undefined) {
    if (!arquivo) return;
    setErro(null);
    setEtapa({ tipo: "conferindo" });
    const lida = await lerPlanilhaDeEmails(arquivo);
    if ("erro" in lida) {
      setErro(lida.erro);
      setEtapa({ tipo: "inicio" });
      return;
    }
    try {
      const previa = await conferirEmailsDoTime(lida.linhas);
      setEtapa({ tipo: "previa", linhas: lida.linhas, previa });
    } catch {
      setErro("Não foi possível conferir a planilha agora. Tente de novo.");
      setEtapa({ tipo: "inicio" });
    }
  }

  async function gravar(linhas: LinhaDaPlanilhaDeEmails[]) {
    setErro(null);
    setEtapa({ tipo: "gravando" });
    try {
      const r = await gravarEmailsDoTime(linhas);
      setEtapa({ tipo: "gravado", gravados: r.gravados });
      onConcluido();
    } catch {
      setErro(
        "Nada foi gravado: alguém mudou um destes e-mails agora. Confira a planilha de novo.",
      );
      setEtapa({ tipo: "inicio" });
    }
  }

  const aGravar =
    etapa.tipo === "previa" ? etapa.previa.novos + etapa.previa.alterados : 0;
  const ocupado = etapa.tipo === "conferindo" || etapa.tipo === "gravando";

  return (
    <>
      {/* F-23: ação discreta do cartão de cobertura (link de texto). */}
      <button
        type="button"
        className="portal-rh__link"
        onClick={() => setAberto(true)}
      >
        <IconeEmail tamanho={14} />
        Atualizar e-mails
      </button>
      <Dialog
        aberto={aberto}
        titulo="Atualizar e-mails do time"
        descricao="Complete os e-mails numa planilha e envie de volta. Só o e-mail muda no cadastro."
        onFechar={fechar}
        bloqueado={ocupado}
        rodape={
          etapa.tipo === "previa" ? (
            <>
              <Button type="button" variant="secondary" onClick={fechar}>
                Cancelar
              </Button>
              <Button
                type="button"
                disabled={aGravar === 0}
                onClick={() => void gravar(etapa.linhas)}
              >
                {aGravar === 0
                  ? "Nada a gravar"
                  : `Gravar ${plural(aGravar, "e-mail", "e-mails")}`}
              </Button>
            </>
          ) : (
            <Button
              type="button"
              variant="secondary"
              onClick={fechar}
              disabled={ocupado}
            >
              {etapa.tipo === "gravado" ? "Fechar" : "Cancelar"}
            </Button>
          )
        }
      >
        <ol className="atualizar-emails__passos">
          <li className="atualizar-emails__passo">
            <span className="atualizar-emails__numero" aria-hidden="true">
              1
            </span>
            <div className="atualizar-emails__texto">
              <p className="atualizar-emails__titulo">Baixe o modelo</p>
              <p className="atualizar-emails__ajuda">
                Vem com as pessoas ativas e o e-mail de quem já tem. Não mude a
                coluna do ID.
              </p>
            </div>
            <Button
              type="button"
              variant="secondary"
              disabled={baixando}
              onClick={() => void baixarModelo()}
            >
              <IconeBaixarArquivo tamanho={16} />
              Baixar o modelo
            </Button>
          </li>
          <li className="atualizar-emails__passo">
            <span className="atualizar-emails__numero" aria-hidden="true">
              2
            </span>
            <div className="atualizar-emails__texto">
              <p className="atualizar-emails__titulo">Envie a planilha</p>
              <p className="atualizar-emails__ajuda">
                Arquivo .xlsx, até 5 MB. Célula vazia não apaga o e-mail.
              </p>
            </div>
            <input
              ref={campo}
              type="file"
              hidden
              accept=".xlsx"
              aria-label="Planilha de e-mails"
              onChange={(e) => {
                const f = e.currentTarget.files?.[0];
                e.currentTarget.value = "";
                void receber(f);
              }}
            />
            <Button
              type="button"
              variant="secondary"
              disabled={ocupado}
              onClick={() => campo.current?.click()}
            >
              <IconeEnviarArquivo tamanho={16} />
              Enviar planilha
            </Button>
          </li>
        </ol>

        <div className="atualizar-emails__estado" role="status">
          {etapa.tipo === "conferindo"
            ? "Conferindo a planilha…"
            : etapa.tipo === "gravando"
              ? "Gravando os e-mails…"
              : etapa.tipo === "gravado"
                ? `${plural(etapa.gravados, "e-mail gravado", "e-mails gravados")}.`
                : null}
        </div>

        {etapa.tipo === "previa" ? (
          <section
            className="atualizar-emails__previa"
            aria-label="Prévia da planilha"
          >
            <p className="atualizar-emails__resumo">
              {textoDaPrevia(etapa.previa)}
            </p>
            {etapa.previa.erros.length > 0 ? (
              <>
                <p className="atualizar-emails__ajuda">
                  As linhas com erro ficam de fora. Corrija e envie de novo, se
                  quiser.
                </p>
                <ul className="atualizar-emails__erros">
                  {etapa.previa.erros.map((e) => (
                    <li key={`${e.linha}-${e.motivo}`}>
                      {`Linha ${e.linha}: ${textoDoMotivo(e.motivo)}`}
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
          </section>
        ) : null}

        {erro ? (
          <p className="atualizar-emails__erro" role="alert">
            {erro}
          </p>
        ) : null}
      </Dialog>
    </>
  );
}

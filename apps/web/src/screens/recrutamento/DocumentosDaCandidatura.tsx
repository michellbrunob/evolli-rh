/**
 * T232 — R-15: a seção "Documentos" da ficha. Os arquivos da pessoa nesta
 * candidatura (o currículo e os documentos que o RH anexa, com "Que
 * documento é?"). O documento passa pela mesma conferência e antivírus do
 * currículo; o anterior do mesmo tipo continua guardado. Os documentos da
 * admissão ficam na Nova admissão (a admissão digital fica fora).
 */
import { useMemo, useRef, useState } from "react";
import { StatusBadge } from "../../components";
import { Button, ListaDeEscolha } from "../../ui";
import {
  IconeBaixarArquivo,
  IconeDocumento,
  IconeInformacao,
  IconeVer,
} from "../../ui/icones";
import {
  ErroDoRecrutamento,
  type ClienteDoRecrutamento,
  type DocumentoDaCandidatura,
} from "../../api/recrutamentoClient";
import { useAvisar } from "../pesquisas/avisos";
import {
  dataCurta,
  mensagemDoArquivo,
  tamanhoLegivel,
} from "./regrasDoRecrutamento";
import { Esqueleto } from "../../ui/movimento";

const ACEITOS = ".pdf,.doc,.docx,.png,.jpg,.jpeg,.webp";
const DEZ_MB = 10 * 1024 * 1024;

/** "Que documento é?" — a mesma lista da API; `outro` pede um nome. */
export const TIPOS_DE_DOCUMENTO: readonly { valor: string; rotulo: string }[] =
  [
    { valor: "ctps_digital", rotulo: "Carteira de Trabalho Digital" },
    { valor: "identidade", rotulo: "Documento de identidade" },
    { valor: "cpf", rotulo: "CPF" },
    { valor: "pis", rotulo: "PIS/PASEP ou NIS" },
    { valor: "titulo_eleitor", rotulo: "Título de eleitor" },
    { valor: "reservista", rotulo: "Certificado de reservista" },
    { valor: "comprovante_residencia", rotulo: "Comprovante de residência" },
    { valor: "certidao_civil", rotulo: "Certidão de nascimento ou casamento" },
    { valor: "foto_3x4", rotulo: "Foto 3x4" },
    { valor: "escolaridade", rotulo: "Comprovante de escolaridade" },
    { valor: "exame_admissional", rotulo: "Exame admissional (ASO)" },
    { valor: "dados_bancarios", rotulo: "Dados bancários" },
    { valor: "certidao_filhos", rotulo: "Certidão de nascimento dos filhos" },
    { valor: "vacinacao_filhos", rotulo: "Caderneta de vacinação dos filhos" },
    { valor: "outro", rotulo: "Outro (dar um nome)" },
  ];

/** O erro da escolha antes de abrir o seletor de arquivo. */
export function erroDaEscolha(tipo: string, rotulo: string): string | null {
  if (!tipo) return "Escolha qual documento é.";
  if (tipo === "outro" && [...rotulo.trim()].length < 2)
    return "Dê um nome ao arquivo.";
  return null;
}

/** Os documentos agrupados por tipo (o mais novo primeiro, com as versões). */
export function documentosAgrupados(
  docs: readonly DocumentoDaCandidatura[],
): { atual: DocumentoDaCandidatura; anteriores: number }[] {
  const grupos = new Map<string, DocumentoDaCandidatura[]>();
  for (const d of [...docs].sort((a, b) =>
    b.criadoEm.localeCompare(a.criadoEm),
  )) {
    const chave = d.tipo === "outro" ? `outro:${d.rotulo}` : d.tipo;
    grupos.set(chave, [...(grupos.get(chave) ?? []), d]);
  }
  return [...grupos.values()].map((g) => ({
    atual: g[0]!,
    anteriores: g.length - 1,
  }));
}

export function DocumentosDaCandidatura({
  cliente,
  candidaturaId,
  primeiroNome,
  documentos,
  curriculoEm,
  contratado,
  aprovado,
  onVerCurriculo,
  onMudou,
}: {
  readonly cliente: ClienteDoRecrutamento;
  readonly candidaturaId: string;
  readonly primeiroNome: string;
  /** `null` enquanto carrega. */
  readonly documentos: readonly DocumentoDaCandidatura[] | null;
  /** Data do currículo atual (ou `null` sem currículo). */
  readonly curriculoEm: string | null;
  readonly contratado: boolean;
  readonly aprovado: boolean;
  readonly onVerCurriculo: () => void;
  readonly onMudou: () => void;
}) {
  const avisar = useAvisar();
  const [anexando, setAnexando] = useState(false);
  const [tipo, setTipo] = useState("");
  const [rotulo, setRotulo] = useState("");
  const [tentou, setTentou] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const arquivo = useRef<HTMLInputElement>(null);
  const grupos = useMemo(
    () => documentosAgrupados(documentos ?? []),
    [documentos],
  );
  const erro = tentou ? erroDaEscolha(tipo, rotulo) : null;

  function fechar() {
    setAnexando(false);
    setTipo("");
    setRotulo("");
    setTentou(false);
  }

  async function enviar(f: File | undefined) {
    if (!f) return;
    if (f.size > DEZ_MB) {
      avisar("O arquivo passa de 10 MB.", {
        tom: "erro",
        texto: "Comprima ou envie uma foto menor.",
      });
      return;
    }
    setEnviando(true);
    try {
      const r = await cliente.anexarDocumento(
        candidaturaId,
        tipo,
        tipo === "outro" ? rotulo.trim() : "",
        f,
      );
      avisar(
        `${r.rotulo} anexado`,
        r.situacao === "aprovado"
          ? undefined
          : { texto: "Ele fica em verificação até o antivírus responder." },
      );
      fechar();
      onMudou();
    } catch (e) {
      avisar(
        mensagemDoArquivo(e instanceof ErroDoRecrutamento ? e.codigo : null),
        { tom: "erro" },
      );
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="recrut">
      {contratado ? (
        <section className="recrut__secao" aria-labelledby="ficha-doc-admissao">
          <h2 id="ficha-doc-admissao">Documentos da admissão</h2>
          <p className="recrut__mudo" style={{ margin: 0 }}>
            {primeiroNome} já é colaborador. Os documentos da admissão ficam na
            ficha em Colaboradores.
          </p>
        </section>
      ) : null}
      <section className="recrut__secao" aria-labelledby="ficha-documentos">
        <div className="recrut__cabecalho">
          <div>
            <h2 id="ficha-documentos">
              {aprovado || contratado ? "Arquivos do candidato" : "Documentos"}
            </h2>
            <p className="recrut__mudo" style={{ margin: 0 }}>
              Arquivos de {primeiroNome} nesta candidatura. Só o RH vê.
            </p>
          </div>
          {!anexando ? (
            <Button variant="secondary" onClick={() => setAnexando(true)}>
              + Anexar arquivo
            </Button>
          ) : null}
        </div>
        {anexando ? (
          <div className="recrut-ficha__anexar">
            <label className="recrut__campo">
              <span>Que documento é?</span>
              <ListaDeEscolha
                aria-label="Que documento é?"
                vazio="Escolha o documento"
                opcoes={TIPOS_DE_DOCUMENTO}
                valor={tipo}
                onMudar={setTipo}
                {...(erro && !tipo ? { "aria-invalid": true } : {})}
              />
            </label>
            {tipo === "outro" ? (
              <label className="recrut__campo">
                <span>Nome do arquivo</span>
                <input
                  className="recrut__campo-texto"
                  maxLength={80}
                  placeholder="Ex.: Carta de recomendação"
                  value={rotulo}
                  onChange={(e) => setRotulo(e.target.value)}
                />
              </label>
            ) : null}
            {erro ? (
              <p className="recrut__erro" role="alert">
                {erro}
              </p>
            ) : null}
            <div className="recrut__acoes">
              <Button variant="secondary" onClick={fechar} disabled={enviando}>
                Cancelar
              </Button>
              <Button
                variant="primary"
                disabled={enviando}
                onClick={() => {
                  setTentou(true);
                  if (!erroDaEscolha(tipo, rotulo)) arquivo.current?.click();
                }}
                aria-busy={enviando}
              >
                {enviando ? "Enviando…" : "Escolher arquivo"}
              </Button>
              <input
                ref={arquivo}
                type="file"
                accept={ACEITOS}
                className="recrut__so-leitor"
                tabIndex={-1}
                aria-hidden="true"
                onChange={(e) => {
                  void enviar(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </div>
          </div>
        ) : null}
        {documentos === null ? (
          <Esqueleto
            anunciar={false}
            rotulo="Carregando…"
            linhas={3}
            compacto
          />
        ) : (
          <ul className="recrut-ficha__arquivos">
            {curriculoEm ? (
              <li>
                <IconeDocumento tamanho={16} />
                <div>
                  <strong>Currículo</strong>
                  <span className="recrut__mudo">
                    Enviado na candidatura em {dataCurta(curriculoEm)}
                  </span>
                </div>
                <Button variant="secondary" onClick={onVerCurriculo}>
                  <IconeVer tamanho={16} />
                  Ver
                </Button>
              </li>
            ) : null}
            {grupos.map(({ atual: d, anteriores }) => (
              <li key={d.id}>
                <IconeDocumento tamanho={16} />
                <div>
                  <strong>{d.rotulo}</strong>
                  <span className="recrut__mudo">
                    {[
                      d.nomeOriginal,
                      tamanhoLegivel(d.tamanhoBytes),
                      `anexado em ${dataCurta(d.criadoEm)}`,
                      anteriores === 0
                        ? null
                        : anteriores === 1
                          ? "1 versão anterior guardada"
                          : `${anteriores} versões anteriores guardadas`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </div>
                {d.situacao === "aprovado" ? (
                  <a
                    className="evolli-button evolli-button--secondary"
                    href={cliente.urlDoDocumento(d.id)}
                  >
                    <IconeBaixarArquivo tamanho={16} /> Baixar
                  </a>
                ) : (
                  <StatusBadge
                    variant={d.situacao === "reprovado" ? "danger" : "warning"}
                  >
                    {d.situacao === "reprovado"
                      ? "Bloqueado pelo antivírus"
                      : "Em verificação"}
                  </StatusBadge>
                )}
              </li>
            ))}
            {!curriculoEm && grupos.length === 0 ? (
              <li className="recrut__mudo">
                Nenhum arquivo nesta candidatura.
              </li>
            ) : null}
          </ul>
        )}
        {!aprovado && !contratado ? (
          <p className="recrut__alerta recrut-ficha__aviso-legal">
            <IconeInformacao tamanho={16} />
            <span>
              <strong>Os documentos da admissão vêm depois.</strong> Quando{" "}
              {primeiroNome} for aprovado, a contratação segue pela Nova
              admissão, que pede os documentos do colaborador.
            </span>
          </p>
        ) : null}
      </section>
    </div>
  );
}

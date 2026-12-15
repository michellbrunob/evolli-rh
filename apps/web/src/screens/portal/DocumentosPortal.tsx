/**
 * T224 — Documentos (D5), aba de Meus dados: os da própria pessoa, os que o RH
 * enviou e os que ela anexou pelo Portal (que entram aguardando a revisão do
 * RH). Filtros Todos / Enviados por você / Pelo RH; baixar só o que passou
 * pela verificação. Remover fica com o RH.
 */
import { useId, useRef, useState } from "react";
import {
  anexarDocumento,
  ErroDoPortal,
  listarDocumentos,
  urlDoDocumento,
  type DocumentoDoPortal,
} from "../../api/portalClient";
import { Button, StatusBadge, type StatusVariant } from "../../components";
import { formatarInstante } from "../../format/data";
import { plural } from "../../format/plural";
import { ListaDeEscolha, Sheet } from "../../ui";
import { GarantirAvisos, useAvisar } from "../../ui/avisos";
import {
  IconeBaixarArquivo,
  IconeCadeado,
  IconeDocumento,
  IconeEnviar,
  IconeEnviarArquivo,
  IconeInformacao,
  IconeVer,
} from "../../ui/icones";
import { verArquivo } from "./arquivosDoPortal";
import { ROTULO_DA_CATEGORIA } from "../pessoas/documentos/documentosDoColaborador";
import { Carregando, FalhaAoCarregar, useCarga } from "./componentesDoPortal";
import "./DocumentosPortal.css";

export type FiltroDeDocumentos = "todos" | "voce" | "rh";

const FILTROS: readonly { valor: FiltroDeDocumentos; rotulo: string }[] = [
  { valor: "todos", rotulo: "Todos" },
  { valor: "voce", rotulo: "Enviados por você" },
  { valor: "rh", rotulo: "Pelo RH" },
];

/** Os tipos que a pessoa pode anexar pelo Portal. */
export const TIPOS_DO_PORTAL = [
  "rg",
  "cpf",
  "cnh",
  "comprovante_endereco",
  "carteira_trabalho",
  "certidoes",
  "diploma_certificado",
  "comprovante_escolaridade",
  "atestado_medico",
  "exame_medico",
  "outros",
] as const;

/** T224 — tipos do Portal que a lista da ficha ainda não nomeia. */
const ROTULOS_DO_PORTAL: Readonly<Record<string, string>> = {
  cnh: "CNH",
  diploma_certificado: "Diploma ou certificado",
  atestado_medico: "Atestado médico",
  holerite: "Holerite",
};

export function rotuloDaCategoria(categoria: string): string {
  return (
    ROTULOS_DO_PORTAL[categoria] ??
    ROTULO_DA_CATEGORIA[categoria as keyof typeof ROTULO_DA_CATEGORIA] ??
    "Documento"
  );
}

export const LIMITE_DO_ARQUIVO = 10 * 1024 * 1024;
const ACEITOS =
  ".pdf,.doc,.docx,.jpg,.jpeg,.png,.webp,.heic,.heif,application/pdf,image/jpeg,image/png,image/webp,image/heic,image/heif,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const EXTENSOES = /\.(pdf|docx?|jpe?g|png|webp|heic|heif)$/i;
const FORMATOS_ACEITOS = "PDF, DOC, DOCX, JPG, PNG, WebP ou HEIC";

export function filtrar(
  docs: readonly DocumentoDoPortal[],
  filtro: FiltroDeDocumentos,
): DocumentoDoPortal[] {
  if (filtro === "todos") return [...docs];
  return docs.filter((d) =>
    filtro === "voce" ? d.origem === "portal" : d.origem === "rh",
  );
}

function rotuloDoTipo(d: DocumentoDoPortal): string {
  const base = rotuloDaCategoria(d.categoria);
  return d.nome ? `${base} · ${d.nome}` : base;
}

/** O selo do documento: verificação do arquivo e, no seu, a revisão do RH. */
export function seloDoDocumento(
  d: DocumentoDoPortal,
): { variante: StatusVariant; rotulo: string } | null {
  if (d.estado === "em_verificacao") {
    return { variante: "info", rotulo: "Em verificação" };
  }
  if (d.estado === "reprovado") {
    return { variante: "danger", rotulo: "Arquivo recusado" };
  }
  if (d.origem !== "portal") return null;
  switch (d.revisao?.situacao) {
    case "aguardando_revisao":
      return { variante: "warning", rotulo: "Aguardando o RH" };
    case "correcao_pedida":
      return { variante: "warning", rotulo: "Correção pedida" };
    case "reprovado":
      return { variante: "danger", rotulo: "Recusado" };
    case "aprovado":
      return { variante: "success", rotulo: "Aprovado" };
    default:
      return null;
  }
}

/** A aba "Documentos" de Meus dados (`#/portal/dados?aba=documentos`). */
export interface DocumentosPortalProps {
  /** Depois de anexar (Meus dados recarrega o contador da aba). */
  readonly onMudou?: () => void;
}

export function DocumentosPortal(props: DocumentosPortalProps = {}) {
  // T247 (AJ-24): a tela montada sozinha (testes) ganha o próprio provedor.
  return (
    <GarantirAvisos>
      <DocumentosPortalInterno {...props} />
    </GarantirAvisos>
  );
}

function DocumentosPortalInterno({ onMudou }: DocumentosPortalProps) {
  const { dados, estado, recarregar } = useCarga(listarDocumentos);
  const [filtro, setFiltro] = useState<FiltroDeDocumentos>("todos");
  const [anexando, setAnexando] = useState(false);
  // Só a falha ao abrir, para o leitor de tela; o êxito vai ao aviso
  // flutuante.
  const [aviso, setAviso] = useState("");
  const avisar = useAvisar();
  const lista = dados ? filtrar(dados, filtro) : [];

  const anexar = (
    <Button type="button" onClick={() => setAnexando(true)}>
      <IconeEnviarArquivo tamanho={16} />
      Anexar documento
    </Button>
  );
  return (
    <section
      className="portal-documentos"
      aria-labelledby="portal-documentos-titulo"
    >
      <div className="portal-documentos__cabecalho">
        <div className="portal-documentos__titulos">
          <h2
            id="portal-documentos-titulo"
            className="portal-documentos__titulo"
          >
            Seus documentos
          </h2>
          <p className="portal-documentos__subtitulo">
            Envie quantos arquivos precisar. Os documentos enviados pelo RH só o
            RH pode remover.
          </p>
        </div>
        <div className="portal-documentos__barra">
          <div
            className="portal-segmentado portal-documentos__filtros"
            role="group"
            aria-label="Filtrar documentos"
          >
            {FILTROS.map((f) => (
              <button
                key={f.valor}
                type="button"
                className="portal-segmentado__opcao"
                aria-pressed={filtro === f.valor}
                onClick={() => setFiltro(f.valor)}
              >
                {f.rotulo}
              </button>
            ))}
          </div>
          {anexar}
        </div>
      </div>
      <div className="portal-documentos__conteudo">
        <p className="portal-so-leitor" role="status">
          {aviso}
        </p>
        {estado === "falha" && !dados ? (
          <FalhaAoCarregar onTentar={recarregar} />
        ) : !dados ? (
          <Carregando />
        ) : lista.length === 0 ? (
          <div className="portal-vazio">
            <IconeDocumento tamanho={32} />
            <p className="portal-vazio__titulo">
              {dados.length === 0
                ? "Nenhum documento ainda"
                : "Nenhum documento neste filtro"}
            </p>
            <p>
              {dados.length === 0
                ? "Os documentos que o RH guardar e os que você anexar aparecem aqui."
                : "Troque o filtro para ver os demais."}
            </p>
          </div>
        ) : (
          <>
            <p className="portal-documentos__total">
              {plural(lista.length, "documento", "documentos")}
            </p>
            <table className="portal-documentos__tabela">
              <caption className="portal-so-leitor">Seus documentos</caption>
              <thead>
                <tr>
                  <th scope="col">Documento</th>
                  <th scope="col">Enviado por</th>
                  <th scope="col">Data</th>
                  <th scope="col" className="portal-documentos__col-acoes">
                    Ações
                  </th>
                </tr>
              </thead>
              <tbody>
                {lista.map((d) => {
                  const selo = seloDoDocumento(d);
                  const baixavel = d.estado === "aprovado" && d.formato;
                  const rotulo = rotuloDoTipo(d);
                  return (
                    <tr key={d.id} className="portal-documentos__linha">
                      <td className="portal-documentos__celula-doc">
                        <div className="portal-documentos__doc">
                          <span className="portal-documentos__formato">
                            {d.formato ? String(d.formato).toUpperCase() : "—"}
                          </span>
                          <span className="portal-documentos__texto">
                            <span
                              className="portal-documentos__tipo"
                              title={rotulo}
                            >
                              {rotulo}
                            </span>
                            {d.nomeArquivo ? (
                              <span
                                className="portal-documentos__arquivo"
                                title={d.nomeArquivo}
                              >
                                {d.nomeArquivo}
                              </span>
                            ) : null}
                            {selo ? (
                              <StatusBadge variant={selo.variante}>
                                {selo.rotulo}
                              </StatusBadge>
                            ) : null}
                            {d.revisao?.motivo ? (
                              <span className="portal-documentos__motivo">
                                Motivo do RH: {d.revisao.motivo}
                              </span>
                            ) : null}
                          </span>
                        </div>
                      </td>
                      <td className="portal-documentos__por">
                        <span className="portal-documentos__rotulo-celular">
                          Enviado por{" "}
                        </span>
                        <span
                          className={
                            d.origem === "rh"
                              ? "portal-documentos__quem portal-documentos__quem--rh"
                              : "portal-documentos__quem"
                          }
                        >
                          {d.origem === "rh" ? "RH" : "Você"}
                        </span>
                      </td>
                      <td className="portal-documentos__data">
                        {d.enviadoEm ? formatarInstante(d.enviadoEm) : "—"}
                      </td>
                      <td className="portal-documentos__acoes">
                        {baixavel ? (
                          <>
                            <button
                              type="button"
                              className="portal-documentos__icone"
                              aria-label={`Ver ${rotulo}`}
                              title="Ver"
                              onClick={() =>
                                void verArquivo(urlDoDocumento(d.id)).then(
                                  (ok) => {
                                    if (!ok) {
                                      setAviso(
                                        "Não foi possível abrir o documento agora.",
                                      );
                                    }
                                  },
                                )
                              }
                            >
                              <IconeVer tamanho={18} />
                            </button>
                            <a
                              className="portal-documentos__icone"
                              href={urlDoDocumento(d.id)}
                              download
                              aria-label={`Baixar ${rotulo}`}
                              title="Baixar"
                            >
                              <IconeBaixarArquivo tamanho={18} />
                            </a>
                          </>
                        ) : null}
                        {d.origem === "rh" ? (
                          // R-146 — cadeado (não é botão): só o RH remove.
                          <span
                            className="portal-documentos__cadeado"
                            title="Só o RH pode remover este documento"
                          >
                            <IconeCadeado tamanho={16} />
                            <span className="portal-so-leitor">
                              Só o RH pode remover este documento
                            </span>
                          </span>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </>
        )}
      </div>
      <p className="portal-faixa">
        <IconeInformacao tamanho={18} />
        {FORMATOS_ACEITOS}, até 10 MB por arquivo. O que você anexa passa pela
        revisão do RH; documentos enviados pelo RH só o RH remove.
      </p>
      <JanelaDeAnexo
        aberto={anexando}
        onFechar={() => setAnexando(false)}
        onEnviado={() => {
          setAnexando(false);
          setFiltro("todos");
          // T247 (AJ-24): êxito no aviso flutuante.
          setAviso("");
          avisar("Documento enviado.", {
            texto: "Ele aguarda a revisão do RH.",
          });
          recarregar();
          onMudou?.();
        }}
      />
    </section>
  );
}

function mensagemDoErro(e: unknown): string {
  if (e instanceof ErroDoPortal) {
    if (e.status === 409) {
      return "Já existe um documento desse tipo. Fale com o RH para trocá-lo.";
    }
    if (e.status === 413) return "O arquivo passa de 10 MB.";
    if (e.status === 415 || e.status === 422) {
      return `Não foi possível aceitar este arquivo. Envie ${FORMATOS_ACEITOS}.`;
    }
    if (e.status === 503) {
      return "A verificação de arquivos está fora do ar. Tente de novo mais tarde.";
    }
  }
  return "Não foi possível enviar agora. Tente de novo.";
}

export function JanelaDeAnexo({
  aberto,
  onFechar,
  onEnviado,
}: {
  readonly aberto: boolean;
  readonly onFechar: () => void;
  readonly onEnviado: () => void;
}) {
  const tipoId = useId();
  const nomeId = useId();
  const arquivoId = useId();
  const dicaId = useId();
  const [tipo, setTipo] = useState("");
  const [nome, setNome] = useState("");
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [sobre, setSobre] = useState(false);
  const entradaRef = useRef<HTMLInputElement | null>(null);

  const limpar = () => {
    setTipo("");
    setNome("");
    setArquivo(null);
    setErro(null);
  };
  const fechar = () => {
    limpar();
    onFechar();
  };
  const precisaNome = tipo === "outros";
  const pronto =
    tipo !== "" && arquivo !== null && (!precisaNome || nome.trim() !== "");

  const escolher = (f: File | null) => {
    setErro(null);
    if (!f) {
      setArquivo(null);
      return;
    }
    if (!EXTENSOES.test(f.name)) {
      setArquivo(null);
      setErro(`Envie ${FORMATOS_ACEITOS}.`);
      return;
    }
    if (f.size > LIMITE_DO_ARQUIVO) {
      setArquivo(null);
      setErro("O arquivo passa de 10 MB.");
      return;
    }
    setArquivo(f);
  };

  const enviar = async () => {
    if (!pronto || !arquivo || enviando) return;
    setEnviando(true);
    setErro(null);
    try {
      await anexarDocumento({
        categoria: tipo,
        ...(nome.trim() ? { nome: nome.trim() } : {}),
        arquivo,
      });
      limpar();
      onEnviado();
    } catch (e) {
      setErro(mensagemDoErro(e));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Sheet
      aberto={aberto}
      titulo="Anexar documento"
      subtitulo="Até 10 MB por arquivo; o RH confere antes de valer."
      icone={<IconeEnviarArquivo tamanho={20} />}
      onFechar={fechar}
      bloqueado={enviando}
      alterado={tipo !== "" || arquivo !== null}
      rodape={
        <div className="portal-documentos__rodape">
          <Button
            type="button"
            variant="secondary"
            onClick={fechar}
            disabled={enviando}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            onClick={() => void enviar()}
            disabled={!pronto || enviando}
            aria-busy={enviando}
          >
            <IconeEnviar tamanho={16} />
            {enviando ? "Enviando…" : "Enviar arquivo"}
          </Button>
        </div>
      }
    >
      <div className="portal-documentos__form">
        <div className="portal-documentos__campo">
          <label id={`${tipoId}-rotulo`} htmlFor={tipoId}>
            Tipo de documento <span aria-hidden="true">*</span>
          </label>
          <ListaDeEscolha
            id={tipoId}
            aria-labelledby={`${tipoId}-rotulo`}
            valor={tipo}
            vazio="Escolha o tipo"
            onMudar={setTipo}
            opcoes={TIPOS_DO_PORTAL.map((t) => ({
              valor: t,
              rotulo: rotuloDaCategoria(t),
            }))}
          />
        </div>
        <div className="portal-documentos__campo">
          <label htmlFor={nomeId}>
            Nome do documento{" "}
            {precisaNome ? (
              <span aria-hidden="true">*</span>
            ) : (
              <span className="portal-documentos__opcional">(opcional)</span>
            )}
          </label>
          <input
            id={nomeId}
            type="text"
            maxLength={60}
            placeholder="Ex.: Certificado do curso de planilhas"
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            required={precisaNome}
          />
          <p className="portal-documentos__dica">
            Aparece assim na sua lista de documentos.
          </p>
        </div>
        <div className="portal-documentos__campo">
          <label htmlFor={arquivoId}>
            Arquivos <span aria-hidden="true">*</span>
          </label>
          <div
            role="button"
            tabIndex={0}
            className={
              sobre
                ? "portal-documentos__soltar portal-documentos__soltar--sobre"
                : "portal-documentos__soltar"
            }
            aria-describedby={dicaId}
            onClick={() => entradaRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                entradaRef.current?.click();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setSobre(true);
            }}
            onDragLeave={() => setSobre(false)}
            onDrop={(e) => {
              e.preventDefault();
              setSobre(false);
              escolher(e.dataTransfer?.files?.[0] ?? null);
            }}
          >
            <span className="portal-documentos__soltar-icone">
              <IconeEnviarArquivo tamanho={22} />
            </span>
            <span className="portal-documentos__soltar-texto">
              <strong>Solte o arquivo aqui</strong>
              <span>ou clique para escolher do seu aparelho</span>
            </span>
          </div>
          <input
            ref={entradaRef}
            id={arquivoId}
            type="file"
            className="portal-documentos__entrada"
            accept={ACEITOS}
            aria-describedby={dicaId}
            onChange={(e) => escolher(e.target.files?.[0] ?? null)}
          />
          <p id={dicaId} className="portal-documentos__dica">
            {arquivo
              ? `Escolhido: ${arquivo.name}`
              : `${FORMATOS_ACEITOS}, até 10 MB.`}
          </p>
        </div>
        {erro ? (
          <p className="portal-documentos__erro" role="alert">
            {erro}
          </p>
        ) : null}
      </div>
    </Sheet>
  );
}

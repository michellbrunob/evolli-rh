/**
 * T224 — Documentos (D5): os documentos da própria pessoa, os que o RH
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
import { Dialog, ListaDeEscolha } from "../../ui";
import {
  IconeBaixarArquivo,
  IconeDocumento,
  IconeEnviarArquivo,
  IconeInformacao,
} from "../../ui/icones";
import { ROTULO_DA_CATEGORIA } from "../pessoas/documentos/documentosDoColaborador";
import {
  CabecalhoDaTela,
  Carregando,
  Cartao,
  FalhaAoCarregar,
  useCarga,
} from "./componentesDoPortal";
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
  "comprovante_endereco",
  "carteira_trabalho",
  "certidoes",
  "comprovante_escolaridade",
  "exame_medico",
  "outros",
] as const;

export const LIMITE_DO_ARQUIVO = 10 * 1024 * 1024;
const ACEITOS = ".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png";
const EXTENSOES = /\.(pdf|jpe?g|png)$/i;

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
  const base =
    ROTULO_DA_CATEGORIA[d.categoria as keyof typeof ROTULO_DA_CATEGORIA] ??
    "Documento";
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

export function DocumentosPortal() {
  const { dados, estado, recarregar } = useCarga(listarDocumentos);
  const [filtro, setFiltro] = useState<FiltroDeDocumentos>("todos");
  const [anexando, setAnexando] = useState(false);
  const [aviso, setAviso] = useState("");
  const lista = dados ? filtrar(dados, filtro) : [];

  return (
    <div className="portal-documentos">
      <CabecalhoDaTela
        tela="documentos"
        subtitulo="Os seus documentos: os que o RH guardou e os que você anexou."
        acoes={
          <Button type="button" onClick={() => setAnexando(true)}>
            <IconeEnviarArquivo tamanho={16} />
            Anexar documento
          </Button>
        }
      />
      <p className="portal-so-leitor" role="status">
        {aviso}
      </p>
      <div
        className="portal-pilulas"
        role="group"
        aria-label="Filtrar documentos"
      >
        {FILTROS.map((f) => (
          <button
            key={f.valor}
            type="button"
            className="portal-pilula"
            aria-pressed={filtro === f.valor}
            onClick={() => setFiltro(f.valor)}
          >
            {f.rotulo}
          </button>
        ))}
      </div>
      {estado === "falha" && !dados ? (
        <FalhaAoCarregar onTentar={recarregar} />
      ) : !dados ? (
        <Carregando />
      ) : (
        <Cartao
          titulo={plural(lista.length, "documento", "documentos")}
          rotuloId="portal-documentos-lista"
        >
          {lista.length === 0 ? (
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
            <ul className="portal-lista">
              {lista.map((d) => {
                const selo = seloDoDocumento(d);
                const baixavel = d.estado === "aprovado" && d.formato;
                return (
                  <li
                    key={d.id}
                    className="portal-lista__item portal-documentos__item"
                  >
                    <span className="portal-icone-quadro" aria-hidden="true">
                      <IconeDocumento tamanho={20} />
                    </span>
                    <span className="portal-lista__texto">
                      <p className="portal-lista__titulo">{rotuloDoTipo(d)}</p>
                      <p className="portal-lista__sub">
                        {[
                          d.origem === "rh"
                            ? "Enviado pelo RH"
                            : "Enviado por você",
                          d.enviadoEm ? formatarInstante(d.enviadoEm) : null,
                          d.formato ? String(d.formato).toUpperCase() : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                      {d.revisao?.motivo ? (
                        <p className="portal-lista__sub">
                          Motivo do RH: {d.revisao.motivo}
                        </p>
                      ) : null}
                    </span>
                    <span className="portal-documentos__acoes">
                      {selo ? (
                        <StatusBadge variant={selo.variante}>
                          {selo.rotulo}
                        </StatusBadge>
                      ) : null}
                      {baixavel ? (
                        <a
                          className="portal-documentos__baixar"
                          href={urlDoDocumento(d.id)}
                          download
                          aria-label={`Baixar ${rotuloDoTipo(d)}`}
                        >
                          <IconeBaixarArquivo tamanho={18} />
                          <span>Baixar</span>
                        </a>
                      ) : null}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </Cartao>
      )}
      <p className="portal-faixa">
        <IconeInformacao tamanho={18} />
        PDF, JPG ou PNG, até 10 MB por arquivo. O que você anexa passa pela
        revisão do RH; documentos enviados pelo RH só o RH remove.
      </p>
      <JanelaDeAnexo
        aberto={anexando}
        onFechar={() => setAnexando(false)}
        onEnviado={() => {
          setAnexando(false);
          setFiltro("todos");
          setAviso("Documento enviado. Ele aguarda a revisão do RH.");
          recarregar();
        }}
      />
    </div>
  );
}

function mensagemDoErro(e: unknown): string {
  if (e instanceof ErroDoPortal) {
    if (e.status === 409) {
      return "Já existe um documento desse tipo. Fale com o RH para trocá-lo.";
    }
    if (e.status === 413) return "O arquivo passa de 10 MB.";
    if (e.status === 415 || e.status === 422) {
      return "Não foi possível aceitar este arquivo. Envie um PDF, JPG ou PNG.";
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
      setErro("Envie um arquivo PDF, JPG ou PNG.");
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
        ...(precisaNome ? { nome: nome.trim() } : {}),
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
    <Dialog
      aberto={aberto}
      titulo="Anexar documento"
      descricao="O RH confere o documento antes de ele valer no seu cadastro."
      onFechar={fechar}
      bloqueado={enviando}
      alterado={tipo !== "" || arquivo !== null}
      rodape={
        <>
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
          >
            {enviando ? "Enviando…" : "Enviar arquivo"}
          </Button>
        </>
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
              rotulo: ROTULO_DA_CATEGORIA[t],
            }))}
          />
        </div>
        {precisaNome ? (
          <div className="portal-documentos__campo">
            <label htmlFor={nomeId}>
              Nome do documento <span aria-hidden="true">*</span>
            </label>
            <input
              id={nomeId}
              type="text"
              maxLength={60}
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              required
            />
          </div>
        ) : null}
        <div className="portal-documentos__campo">
          <label htmlFor={arquivoId}>
            Arquivo <span aria-hidden="true">*</span>
          </label>
          <input
            ref={entradaRef}
            id={arquivoId}
            type="file"
            accept={ACEITOS}
            aria-describedby={dicaId}
            onChange={(e) => escolher(e.target.files?.[0] ?? null)}
          />
          <p id={dicaId} className="portal-documentos__dica">
            {arquivo
              ? `Escolhido: ${arquivo.name}`
              : "PDF, JPG ou PNG, até 10 MB."}
          </p>
        </div>
        {erro ? (
          <p className="portal-documentos__erro" role="alert">
            {erro}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}

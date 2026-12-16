/**
 * T258 (entrega 7, P-52) — o PDF de uma pessoa só: enviar o que falta ou
 * trocar o que ela já tem. O do Portal só sai quando o novo for conferido e
 * publicado. PDF de outra pessoa, ou de várias, não passa.
 */
import { useEffect, useRef, useState } from "react";
import type {
  CadastroParaLeitura,
  ClienteDosHolerites,
  PessoaDosHolerites,
  TipoDeHolerite,
} from "../../../api/holeritesClient";
import { Button, Modal } from "../../../components";
import { formatarCompetenciaPorExtenso } from "../../../format/data";
import { plural } from "../../../format/plural";
import {
  IconeAviso,
  IconeEnviarArquivo,
  IconeSucesso,
} from "../../../ui/icones";
import { mensagemDoErro } from "../textosDaFolha";
import { SenhaDoArquivo } from "./PartesDoEnvio";
import {
  type ArquivoDoEnvio,
  receberArquivos,
  verificarArquivo,
} from "./arquivosDoEnvio";
import { guardarHolerites } from "./guardarHolerites";
import { type HoleriteLido, separarHolerites } from "./leituraDoPdf";
import { MontadorDeHolerites, lerPaginas } from "./pdfNoNavegador";
import {
  AVISO_DA_LEITURA,
  SITUACAO_DO_ARQUIVO,
  TIPO_DE_HOLERITE,
} from "./textosDosHolerites";

interface Lido {
  readonly arquivo: ArquivoDoEnvio;
  readonly holerites: readonly HoleriteLido[];
  readonly donos: readonly string[];
}

export function JanelaDeUmHolerite({
  cliente,
  folhaId,
  pessoa,
  tipo,
  competencia,
  jaNoPortal,
  onFechar,
  onFeito,
}: {
  readonly cliente: ClienteDosHolerites;
  readonly folhaId: string;
  readonly pessoa: PessoaDosHolerites;
  readonly tipo: TipoDeHolerite;
  readonly competencia: string;
  readonly jaNoPortal: boolean;
  readonly onFechar: () => void;
  readonly onFeito: (titulo: string, texto?: string) => void;
}) {
  const [arquivo, setArquivo] = useState<ArquivoDoEnvio | null>(null);
  const [lido, setLido] = useState<Lido | null>(null);
  const [cadastro, setCadastro] = useState<CadastroParaLeitura | null>(null);
  const [ocupado, setOcupado] = useState<"lendo" | "guardando" | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [conferi, setConferi] = useState(false);
  const campo = useRef<HTMLInputElement>(null);
  const aberto = useRef<ArquivoDoEnvio | null>(null);
  const vivo = useRef(true);
  useEffect(() => {
    vivo.current = true;
    return () => {
      vivo.current = false;
      aberto.current?.pdf?.fechar();
    };
  }, []);

  async function abrir(a: ArquivoDoEnvio, senha?: string) {
    setOcupado("lendo");
    setErro(null);
    setLido(null);
    setConferi(false);
    aberto.current?.pdf?.fechar();
    aberto.current = null;
    try {
      const pronto =
        a.situacao === "verificando"
          ? await verificarArquivo(a, new Map(), new Map(), senha)
          : a;
      if (!vivo.current) return pronto.pdf?.fechar();
      aberto.current = pronto;
      setArquivo(pronto);
      if (pronto.situacao !== "pronto") return;
      const base = cadastro ?? (await cliente.cadastro(folhaId));
      const { holerites } = separarHolerites(
        [await lerPaginas(pronto.pdf!, undefined, () => !vivo.current)],
        base,
        tipo,
      );
      if (!vivo.current) return;
      setCadastro(base);
      setLido({
        arquivo: pronto,
        holerites,
        donos: [
          ...new Set(
            holerites.flatMap((h) =>
              h.colaboradorId ? [h.colaboradorId] : [],
            ),
          ),
        ],
      });
    } catch (e) {
      if (vivo.current)
        setErro(mensagemDoErro(e, "Não foi possível ler o PDF."));
    } finally {
      if (vivo.current) setOcupado(null);
    }
  }

  async function escolher(f: File | undefined) {
    if (!f) return;
    const [a] = await receberArquivos([f]);
    if (a && vivo.current) await abrir(a);
  }

  const nomeDe = (id: string) =>
    cadastro?.pessoas.find((p) => p.colaboradorId === id)?.nome ??
    "outra pessoa";
  const id = pessoa.colaboradorId;
  const listagem = lido?.holerites.some((h) =>
    ["listagem", "varias_pessoas_na_pagina"].includes(
      h.leitura.motivoSemDono ?? "",
    ),
  );
  const varias = lido !== null && (lido.donos.length > 1 || listagem === true);
  const deOutra =
    lido !== null && !varias && lido.donos.length === 1 && lido.donos[0] !== id;
  const semDono = lido !== null && !varias && lido.donos.length === 0;
  const certo = lido?.holerites.find((h) => h.colaboradorId === id) ?? null;
  const avisos = (certo?.leitura.avisos ?? []).filter((a) =>
    ["outra_competencia", "outro_cnpj", "outra_filial", "outro_tipo"].includes(
      a,
    ),
  );
  const pode =
    lido !== null &&
    lido.holerites.length > 0 &&
    !varias &&
    !deOutra &&
    (!semDono || conferi);

  /** `para`: a pessoa desta janela ou a que o PDF diz que é a dona. */
  async function guardar(para = id) {
    if (!lido || ocupado || !(para === id ? pode : deOutra)) return;
    setOcupado("guardando");
    setErro(null);
    const dela = lido.holerites.find((h) => h.colaboradorId === para) ?? null;
    const base = dela ?? lido.holerites[0]!;
    const { arquivo: a } = lido;
    const pdf = a.pdf!;
    try {
      const montador = new MontadorDeHolerites([pdf]);
      const r = await guardarHolerites({
        cliente,
        folhaId,
        tipo,
        origem: "individual",
        arquivos: [
          {
            nome: a.nome,
            paginas: pdf.paginas,
            tamanho: a.tamanho,
            impressao: a.impressao!,
          },
        ],
        itens: [
          {
            id: crypto.randomUUID(),
            colaboradorId: para,
            // O PDF inteiro é desta pessoa.
            partes: Array.from({ length: pdf.paginas }, (_, i) => ({
              arquivo: 0,
              pagina: i + 1,
              recorte: null,
            })),
            leitura: {
              ...base.leitura,
              via: dela ? base.leitura.via : "rh",
              motivoSemDono: null,
              sugestoes: [],
            },
          },
        ],
        montar: (item) => montador.montar(item),
      });
      if (r.falhas[0]) {
        setErro(r.falhas[0].motivo);
        setOcupado(null);
        return;
      }
      onFeito(
        `Holerite de ${para === id ? pessoa.nome : nomeDe(para)} em conferência`,
        para !== id
          ? `Falta ainda o de ${pessoa.nome}.`
          : jaNoPortal
            ? "O que está no Portal continua lá até você publicar o novo."
            : undefined,
      );
    } catch (e) {
      setErro(mensagemDoErro(e, "Não foi possível enviar o PDF."));
      setOcupado(null);
    }
  }

  const pedeSenha =
    arquivo?.situacao === "senha" || arquivo?.situacao === "senha_incorreta";
  return (
    <Modal
      aberto
      titulo={
        jaNoPortal
          ? `Substituir o holerite de ${pessoa.nome}`
          : `Enviar o holerite de ${pessoa.nome}`
      }
      descricao={`${TIPO_DE_HOLERITE[tipo].rotulo} de ${formatarCompetenciaPorExtenso(competencia)}${jaNoPortal ? ". O atual continua no Portal até você conferir e publicar o novo" : ""}.`}
      onFechar={onFechar}
      bloqueado={ocupado === "guardando"}
      rodape={
        <>
          <Button
            variant="secondary"
            disabled={ocupado === "guardando"}
            onClick={onFechar}
          >
            Cancelar
          </Button>
          <Button
            disabled={!pode || ocupado !== null}
            aria-busy={ocupado === "guardando" || undefined}
            onClick={() => void guardar()}
          >
            Enviar para conferência
          </Button>
        </>
      }
    >
      <div className="folha__formulario">
        <div className="holerites__soltar">
          <span className="holerites__soltar-icone" aria-hidden="true">
            <IconeEnviarArquivo tamanho={22} />
          </span>
          <strong className="holerites__nome-do-arquivo">
            {arquivo?.nome ?? "Escolha o PDF desta pessoa"}
          </strong>
          <span className="folha__suave" role="status">
            {ocupado === "lendo"
              ? "Lendo o PDF…"
              : arquivo?.pdf
                ? plural(arquivo.pdf.paginas, "página", "páginas")
                : "Um PDF, até 10 MB"}
          </span>
          <input
            ref={campo}
            type="file"
            hidden
            accept=".pdf,application/pdf"
            aria-label="PDF do holerite"
            onChange={(e) => {
              const f = e.currentTarget.files?.[0];
              e.currentTarget.value = "";
              void escolher(f);
            }}
          />
          <Button
            variant="secondary"
            disabled={ocupado !== null}
            onClick={() => campo.current?.click()}
          >
            {arquivo ? "Escolher outro" : "Escolher arquivo"}
          </Button>
        </div>
        {arquivo && !["pronto", "verificando"].includes(arquivo.situacao) ? (
          <p className="holerites__problema" role="alert">
            {SITUACAO_DO_ARQUIVO[arquivo.situacao]}
          </p>
        ) : null}
        {arquivo && pedeSenha ? (
          <SenhaDoArquivo
            nome={arquivo.nome}
            onAbrir={(senha) =>
              void abrir({ ...arquivo, situacao: "verificando" }, senha)
            }
          />
        ) : null}
        {varias ? (
          <p className="folha__nota folha__nota--alerta" role="alert">
            <IconeAviso tamanho={16} />
            <span>
              Este PDF tem mais de uma pessoa. Use “Enviar PDFs” para separar.
            </span>
          </p>
        ) : deOutra ? (
          <div className="folha__nota folha__nota--alerta" role="alert">
            <IconeAviso tamanho={16} />
            <span>
              {`Este PDF é de ${nomeDe(lido!.donos[0]!)}. Escolha o de ${pessoa.nome} ou mande este para a conferência de quem ele é. Se já houver um lá, este entra no lugar.`}
            </span>
            <Button
              variant="secondary"
              disabled={ocupado !== null}
              onClick={() => void guardar(lido!.donos[0]!)}
            >
              {`Ligar a ${nomeDe(lido!.donos[0]!)}`}
            </Button>
          </div>
        ) : lido && lido.holerites.length === 0 ? (
          <p className="folha__nota folha__nota--alerta" role="alert">
            <IconeAviso tamanho={16} />
            <span>As páginas deste PDF estão em branco.</span>
          </p>
        ) : semDono ? (
          <label className="folha__opcao">
            <input
              type="checkbox"
              checked={conferi}
              onChange={(e) => setConferi(e.target.checked)}
            />
            <span>
              {`Conferi: este PDF é de ${pessoa.nome}`}
              <span className="folha__suave">
                Não encontramos o CPF, a matrícula nem o nome completo na
                página.
              </span>
            </span>
          </label>
        ) : certo ? (
          <p className="folha__nota folha__nota--certo">
            <IconeSucesso tamanho={16} />
            <span>
              {certo.leitura.via === "cpf"
                ? "O CPF confere."
                : certo.leitura.via === "matricula"
                  ? "A matrícula confere."
                  : "O nome completo confere."}
            </span>
          </p>
        ) : null}
        {pode && avisos.length > 0 ? (
          <p className="folha__nota folha__nota--alerta">
            <IconeAviso tamanho={16} />
            <span>
              {avisos.map((a) => AVISO_DA_LEITURA[a].texto).join(" ")}
            </span>
          </p>
        ) : null}
        {erro ? (
          <p className="folha__erro" role="alert">
            {erro}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}

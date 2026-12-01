/**
 * T223 — "Relatório do ano em PDF" (menu Exportar do Dashboard).
 *
 * Uma janela só (o `Modal` do design system não empilha), com dois estados:
 *
 * - **opções** (R-02 a R-05): o ano no título, o período (1º/jan até hoje
 *   ou até 31/dez no ano encerrado), a empresa ativa e o CNPJ, os capítulos
 *   01 a 05 com o selo que o servidor calculou, e o rodapé com o número real
 *   de páginas (paginação a seco no servidor), A4 deitado e o tempo
 *   estimado. "Cancelar" e "Gerar PDF"; gerando, o botão fica ocupado e
 *   fechar pede confirmação (a geração é cancelada só se a pessoa confirmar);
 * - **pronto** (R-06): o nome do arquivo, as páginas e o tamanho; "Baixar de
 *   novo" usa o arquivo já gerado (não gera outro) e "Abrir" mostra o PDF
 *   numa aba nova.
 *
 * A altura fica estável: enquanto a prévia carrega, o conteúdo anterior
 * fica esmaecido.
 */
import { useEffect, useRef, useState } from "react";
import {
  Button,
  Modal,
  StatusBadge,
  usePedirFechamentoModal,
  type StatusVariant,
} from "../../components";
import {
  baixarRelatorioAnual,
  obterPreviaDoRelatorioAnual,
  type PreviaDoRelatorioApi,
  type SeloDoCapitulo,
} from "../../api/relatorioAnualClient";
import { baixarArquivo } from "./exportacao";
import { formatarDiaCivil } from "../../format/data";
import { plural } from "../../format/plural";
import "./RelatorioDoAno.css";

export interface RelatorioDoAnoProps {
  readonly aberto: boolean;
  readonly ano: number;
  readonly onFechar: () => void;
  /** Anúncio na região de status do Dashboard. */
  readonly anunciar?: (texto: string) => void;
}

type Previa =
  | { readonly tipo: "lendo"; readonly anterior: PreviaDoRelatorioApi | null }
  | { readonly tipo: "pronta"; readonly dados: PreviaDoRelatorioApi }
  | { readonly tipo: "erro"; readonly anterior: PreviaDoRelatorioApi | null };

interface Pronto {
  readonly blob: Blob;
  readonly nome: string;
  readonly paginas: number;
}

const VARIANTE: Readonly<Record<SeloDoCapitulo["tipo"], StatusVariant>> = {
  completo: "success",
  parcial: "warning",
  aguardando: "neutral",
  pesquisas: "danger",
};

export { plural };

/** 320_512 → "313 KB"; 1_500_000 → "1,4 MB". */
export function tamanhoDoArquivo(bytes: number): string {
  if (bytes < 1024) return plural(bytes, "byte", "bytes");
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}

function textoDoPeriodo(p: PreviaDoRelatorioApi["periodo"]): string {
  return p.ateHoje
    ? `De 1º de janeiro até hoje (${formatarDiaCivil(p.fim)})`
    : `De 1º de janeiro a 31 de dezembro de ${p.fim.slice(0, 4)}`;
}

function paginasDoCapitulo(c: PreviaDoRelatorioApi["capitulos"][number]) {
  const n = (x: number) => String(x).padStart(2, "0");
  return c.paginaInicial === c.paginaFinal
    ? `pág. ${n(c.paginaInicial)}`
    : `págs. ${n(c.paginaInicial)}–${n(c.paginaFinal)}`;
}

const DESCRICAO_DO_CAPITULO: Readonly<Record<string, string>> = {
  "01": "Quadro, entradas e saídas, distribuição e tempo de casa",
  "02": "Idade, gerações, escolaridade, gestão e cadastro",
  "03": "Turnover, quando as pessoas saem e retenção",
  "04": "Salário mediano, faixas, benefícios e promoções",
  "05": "Férias, ausências e pesquisas de clima, eNPS e NR-1",
};

export function RelatorioDoAno({
  aberto,
  ano,
  onFechar,
  anunciar,
}: RelatorioDoAnoProps) {
  const [previa, setPrevia] = useState<Previa>({
    tipo: "lendo",
    anterior: null,
  });
  const [gerando, setGerando] = useState(false);
  const [erroAoGerar, setErroAoGerar] = useState<string | null>(null);
  const [pronto, setPronto] = useState<Pronto | null>(null);
  const [leitura, setLeitura] = useState(0);
  const geracaoRef = useRef<AbortController | null>(null);
  const urlRef = useRef<string | null>(null);

  // A prévia: a cada abertura (ou nova tentativa), do ano aberto.
  useEffect(() => {
    if (!aberto) return undefined;
    const controle = new AbortController();
    setPrevia((p) => ({
      tipo: "lendo",
      anterior: p.tipo === "pronta" ? p.dados : p.anterior,
    }));
    obterPreviaDoRelatorioAnual(ano, controle.signal).then(
      (dados) => {
        if (!controle.signal.aborted) setPrevia({ tipo: "pronta", dados });
      },
      () => {
        if (controle.signal.aborted) return;
        setPrevia((p) => ({
          tipo: "erro",
          anterior: p.tipo === "lendo" ? p.anterior : null,
        }));
      },
    );
    return () => controle.abort();
  }, [aberto, ano, leitura]);

  // Ao fechar: nada de geração pendente nem de endereço do arquivo aberto.
  useEffect(() => {
    if (aberto) return undefined;
    geracaoRef.current?.abort();
    geracaoRef.current = null;
    setGerando(false);
    setErroAoGerar(null);
    setPronto(null);
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    }
    return undefined;
  }, [aberto]);
  useEffect(
    () => () => {
      geracaoRef.current?.abort();
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    },
    [],
  );

  const dados =
    previa.tipo === "pronta" ? previa.dados : (previa.anterior ?? null);

  async function gerar() {
    if (gerando || !dados) return;
    const controle = new AbortController();
    geracaoRef.current = controle;
    setGerando(true);
    setErroAoGerar(null);
    anunciar?.("Gerando o relatório do ano…");
    try {
      const r = await baixarRelatorioAnual(ano, controle.signal);
      if (controle.signal.aborted) return;
      const feito = {
        blob: r.blob,
        nome: r.nome,
        paginas: r.paginas ?? dados.paginas,
      };
      setPronto(feito);
      baixarArquivo(feito.blob, feito.nome, "application/pdf");
      anunciar?.(`Relatório pronto: ${feito.nome}.`);
    } catch {
      if (controle.signal.aborted) return;
      setErroAoGerar(
        "Não foi possível gerar o relatório. Tente de novo em instantes.",
      );
    } finally {
      if (geracaoRef.current === controle) geracaoRef.current = null;
      if (!controle.signal.aborted) setGerando(false);
    }
  }

  function abrirPdf() {
    if (!pronto) return;
    if (!urlRef.current) urlRef.current = URL.createObjectURL(pronto.blob);
    window.open(urlRef.current, "_blank", "noopener");
  }

  if (pronto) {
    return (
      <Modal
        aberto={aberto}
        titulo="Relatório pronto"
        descricao="O download começou. Se ele não apareceu, baixe de novo."
        onFechar={onFechar}
        rodape={
          <>
            <Button variant="secondary" onClick={abrirPdf}>
              Abrir
            </Button>
            <Button
              onClick={() => {
                baixarArquivo(pronto.blob, pronto.nome, "application/pdf");
                anunciar?.(`Arquivo ${pronto.nome} baixado de novo.`);
              }}
            >
              Baixar de novo
            </Button>
          </>
        }
      >
        <div className="relatorio-do-ano relatorio-do-ano--pronto">
          <p className="relatorio-do-ano__arquivo">{pronto.nome}</p>
          <p className="relatorio-do-ano__detalhe">
            {`${plural(pronto.paginas, "página", "páginas")} · ${tamanhoDoArquivo(pronto.blob.size)} · A4 deitado`}
          </p>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      aberto={aberto}
      titulo={`Relatório do ano ${ano}`}
      descricao="Os números do ano da empresa ativa, em PDF, sem nomes de pessoas."
      onFechar={() => {
        geracaoRef.current?.abort();
        onFechar();
      }}
      alterado={gerando}
      confirmacao={{
        texto: "O relatório ainda está sendo gerado. Cancelar a geração?",
        continuar: "Continuar gerando",
        sair: "Cancelar geração",
      }}
      rodape={
        <div className="relatorio-do-ano__rodape">
          <p className="relatorio-do-ano__resumo" aria-live="polite">
            {dados
              ? `${plural(dados.paginas, "página", "páginas")} · A4 deitado · cerca de ${plural(dados.segundosEstimados, "segundo", "segundos")}`
              : "Contando as páginas…"}
          </p>
          <div className="relatorio-do-ano__acoes">
            <CancelarDaJanela />
            <Button
              onClick={() => void gerar()}
              disabled={!dados || previa.tipo === "lendo"}
              aria-disabled={gerando || undefined}
              aria-busy={gerando || undefined}
              className={gerando ? "relatorio-do-ano__ocupado" : undefined}
            >
              {gerando ? "Gerando…" : "Gerar PDF"}
            </Button>
          </div>
        </div>
      }
    >
      <div
        className={
          previa.tipo === "lendo" && dados
            ? "relatorio-do-ano relatorio-do-ano--atualizando"
            : "relatorio-do-ano"
        }
        aria-busy={previa.tipo === "lendo" || undefined}
      >
        {previa.tipo === "erro" ? (
          <div role="alert" className="relatorio-do-ano__erro">
            <p>Não foi possível ler os dados do ano.</p>
            <Button
              variant="secondary"
              onClick={() => setLeitura((n) => n + 1)}
            >
              Tentar de novo
            </Button>
          </div>
        ) : null}
        {dados ? (
          <>
            <dl className="relatorio-do-ano__dados">
              <div>
                <dt>Período</dt>
                <dd>{textoDoPeriodo(dados.periodo)}</dd>
              </div>
              <div>
                <dt>Empresa</dt>
                <dd>
                  {dados.empresa.nome}
                  <span className="relatorio-do-ano__cnpj">
                    {dados.empresa.cnpj
                      ? `CNPJ ${dados.empresa.cnpj}`
                      : "CNPJ não cadastrado"}
                  </span>
                </dd>
              </div>
            </dl>
            <h3 className="relatorio-do-ano__subtitulo">O que entra</h3>
            <ol className="relatorio-do-ano__capitulos">
              {dados.capitulos.map((c) => (
                <li key={c.numero} className="relatorio-do-ano__capitulo">
                  <span className="relatorio-do-ano__numero" aria-hidden="true">
                    {c.numero}
                  </span>
                  <span className="relatorio-do-ano__texto">
                    <span className="relatorio-do-ano__titulo">
                      <span className="relatorio-do-ano__so-leitor">
                        Capítulo {c.numero}:{" "}
                      </span>
                      {c.titulo}
                    </span>
                    <span className="relatorio-do-ano__descricao">
                      {DESCRICAO_DO_CAPITULO[c.numero] ?? ""}
                    </span>
                  </span>
                  <span className="relatorio-do-ano__lado">
                    <StatusBadge variant={VARIANTE[c.selo.tipo]}>
                      {c.selo.texto}
                    </StatusBadge>
                    <span className="relatorio-do-ano__paginas">
                      {paginasDoCapitulo(c)}
                    </span>
                  </span>
                </li>
              ))}
            </ol>
            <p className="relatorio-do-ano__nota">
              Sem nomes de pessoas: grupos com menos de 3 pessoas aparecem
              juntos, e o que não tem dado aparece como “—”, com o motivo.
            </p>
          </>
        ) : previa.tipo === "lendo" ? (
          <p className="relatorio-do-ano__lendo">Lendo os dados do ano…</p>
        ) : null}
        {erroAoGerar ? (
          <p role="alert" className="relatorio-do-ano__erro">
            {erroAoGerar}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}

/** "Cancelar" pelo mesmo caminho do fechar (respeita a confirmação). */
function CancelarDaJanela() {
  const pedir = usePedirFechamentoModal();
  return (
    <Button variant="secondary" onClick={pedir}>
      Cancelar
    </Button>
  );
}

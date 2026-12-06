/**
 * T231 — R-108 e R-114: paginação "Mostrando a–b de N" com Anterior e
 * Próxima (banco de talentos e tabela de reprovações dos indicadores).
 */
import { Button } from "../../ui";
import { formatarInteiro } from "../../format/moeda";

/** "Mostrando 21–40 de 53" (vazio quando não há ninguém). */
export function faixaMostrada(
  pagina: number,
  porPagina: number,
  total: number,
): string {
  if (total <= 0) return "";
  const inicio = (pagina - 1) * porPagina + 1;
  const fim = Math.min(total, pagina * porPagina);
  return `Mostrando ${formatarInteiro(inicio)}–${formatarInteiro(fim)} de ${formatarInteiro(total)}`;
}

export function PaginacaoMostrando({
  rotulo,
  pagina,
  porPagina,
  total,
  onIrPara,
}: {
  readonly rotulo: string;
  readonly pagina: number;
  readonly porPagina: number;
  readonly total: number;
  readonly onIrPara: (pagina: number) => void;
}) {
  if (total <= 0) return null;
  const paginas = Math.max(1, Math.ceil(total / porPagina));
  return (
    <nav className="recrut__paginacao" aria-label={rotulo}>
      <span role="status">{faixaMostrada(pagina, porPagina, total)}</span>
      {paginas > 1 ? (
        <span className="recrut__acoes">
          <Button
            variant="subtle"
            disabled={pagina <= 1}
            onClick={() => onIrPara(pagina - 1)}
          >
            Anterior
          </Button>
          <Button
            variant="subtle"
            disabled={pagina >= paginas}
            onClick={() => onIrPara(pagina + 1)}
          >
            Próxima
          </Button>
        </span>
      ) : null}
    </nav>
  );
}

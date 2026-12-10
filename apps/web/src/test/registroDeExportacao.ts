/**
 * T242 (R-227) — nos testes das telas: a exportação foi registrada na trilha
 * (com o tipo e o recurso certos) ANTES de o arquivo sair.
 */
import { expect, vi } from "vitest";
import {
  registrarExportacao,
  type TipoDeExportacao,
} from "../api/exportacoesClient";

export function esperarRegistroAntesDe(
  saida: unknown,
  tipo: TipoDeExportacao,
  recursoId?: string,
): void {
  const registro = vi.mocked(registrarExportacao);
  if (recursoId === undefined) {
    expect(registro).toHaveBeenCalledWith(tipo);
  } else {
    expect(registro).toHaveBeenCalledWith(tipo, recursoId);
  }
  if (!vi.isMockFunction(saida)) throw new Error("saída sem mock");
  const ordemDaSaida = saida.mock.invocationCallOrder;
  expect(ordemDaSaida.length).toBeGreaterThan(0);
  expect(registro.mock.invocationCallOrder[0]).toBeLessThan(
    ordemDaSaida[ordemDaSaida.length - 1]!,
  );
}

/** A próxima exportação não consegue ser registrada. */
export function falharORegistroDaExportacao(): void {
  vi.mocked(registrarExportacao).mockRejectedValueOnce(
    new Error("registro indisponível"),
  );
}

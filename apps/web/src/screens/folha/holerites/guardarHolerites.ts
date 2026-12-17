/**
 * T258 (entrega 7, P-48) — monta o PDF de cada pessoa e guarda no Evolli,
 * quatro por vez e com novas tentativas quando a conexão falha. O id de cada
 * holerite nasce aqui: repetir não duplica.
 */
import { ErroDaFolha } from "../../../api/folhaClient";
import type {
  ClienteDosHolerites,
  LeituraDoHolerite,
  TipoDeHolerite,
} from "../../../api/holeritesClient";
import { mensagemDoErro } from "../textosDaFolha";
import type { ParteDoHolerite } from "./leituraDoPdf";

/** Limite do servidor para o PDF de uma pessoa. */
export const LIMITE_POR_PESSOA = 10 * 1024 * 1024;

export interface ParaGuardar {
  readonly id: string;
  readonly colaboradorId: string | null;
  readonly partes: readonly ParteDoHolerite[];
  readonly leitura: LeituraDoHolerite;
  readonly troca?: readonly string[];
}

export interface OrigemDoEnvio {
  readonly nome: string;
  readonly paginas: number;
  readonly tamanho: number;
  readonly impressao: string;
}

export interface FalhaAoGuardar {
  readonly item: ParaGuardar;
  readonly motivo: string;
}

const esperar = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

/** Conexão, servidor ocupado ou fora do ar: vale tentar de novo. */
const passageiro = (e: unknown) =>
  !(e instanceof ErroDaFolha) || e.status >= 500 || e.status === 429;

async function comTentativas<T>(
  fazer: () => Promise<T>,
  esperas: readonly number[],
): Promise<T> {
  for (let n = 0; ; n += 1) {
    try {
      return await fazer();
    } catch (e) {
      const espera = esperas[n];
      if (espera === undefined || !passageiro(e)) throw e;
      await esperar(espera);
    }
  }
}

export async function guardarHolerites(p: {
  readonly cliente: ClienteDosHolerites;
  readonly folhaId: string;
  readonly tipo: TipoDeHolerite;
  readonly origem: "contabilidade" | "individual";
  readonly arquivos: readonly OrigemDoEnvio[];
  readonly itens: readonly ParaGuardar[];
  readonly montar: (item: ParaGuardar) => Promise<Uint8Array>;
  /** Nova tentativa do mesmo envio. */
  readonly envioId?: string | null;
  readonly aoAvancar?: (feitos: number) => void;
  readonly esperas?: readonly number[];
}): Promise<{
  readonly envioId: string;
  readonly guardados: number;
  readonly falhas: readonly FalhaAoGuardar[];
}> {
  const esperas = p.esperas ?? [600, 2000];
  const envioId =
    p.envioId ??
    (
      await comTentativas(
        () =>
          p.cliente.iniciarEnvio(p.folhaId, {
            tipo: p.tipo,
            origem: p.origem,
            arquivos: p.arquivos,
          }),
        esperas,
      )
    ).envioId;
  const fila = [...p.itens];
  const falhas: FalhaAoGuardar[] = [];
  let guardados = 0;
  const trabalhar = async () => {
    for (let item = fila.shift(); item; item = fila.shift()) {
      const atual = item;
      try {
        const bytes = await p.montar(atual);
        if (bytes.length > LIMITE_POR_PESSOA)
          throw new ErroDaFolha(413, { codigo: "holerite_grande" });
        await comTentativas(
          () =>
            p.cliente.enviarItem(p.folhaId, envioId, atual.id, bytes, {
              colaboradorId: atual.colaboradorId,
              paginas: atual.partes.map((x) => x.pagina),
              arquivo: p.arquivos[atual.partes[0]!.arquivo]!.nome,
              leitura: atual.leitura,
              ...(atual.troca ? { troca: atual.troca } : {}),
            }),
          esperas,
        );
        guardados += 1;
      } catch (e) {
        falhas.push({
          item: atual,
          motivo: mensagemDoErro(
            e,
            // A resposta 5xx não traz código: é o servidor, não a internet.
            e instanceof ErroDaFolha
              ? e.status >= 500
                ? "O servidor não conseguiu guardar. Tente de novo em instantes."
                : "O servidor recusou este PDF."
              : "A conexão caiu antes de terminar.",
          ),
        });
      }
      p.aoAvancar?.(guardados + falhas.length);
    }
  };
  await Promise.all(Array.from({ length: 4 }, trabalhar));
  return { envioId, guardados, falhas };
}

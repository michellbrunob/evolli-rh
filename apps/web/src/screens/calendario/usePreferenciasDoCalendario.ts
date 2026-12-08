/**
 * T234 (D13) — preferências do Calendário por usuário e empresa: visão,
 * camadas, fim de semana e início da semana. Valem na hora (guardadas no
 * navegador, por empresa) e vão ao servidor 2 s depois da última mudança;
 * sair da tela antes disso envia na hora. O servidor manda ao carregar,
 * salvo se a pessoa já mexeu.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type {
  ClienteDoCalendario,
  PreferenciasDoCalendarioApi,
} from "../../api/calendarioClient";
import {
  conferirPreferencias,
  guardarPreferenciasLocais,
  lerPreferenciasLocais,
  PREFERENCIAS_PADRAO,
} from "./regrasDoCalendario";

/** Espera depois da última mudança antes de gravar no servidor. */
export const ESPERA_PARA_SALVAR_MS = 2000;

type Cliente = Pick<ClienteDoCalendario, "preferencias" | "salvarPreferencias">;

export function usePreferenciasDoCalendario(
  cliente: Cliente,
  empresa: string | null,
): readonly [
  PreferenciasDoCalendarioApi,
  (parcial: Partial<PreferenciasDoCalendarioApi>) => void,
] {
  const [preferencias, setPreferencias] = useState(
    () => lerPreferenciasLocais(empresa) ?? PREFERENCIAS_PADRAO,
  );
  const atualRef = useRef(preferencias);
  const mexeuRef = useRef(false);
  const temporizadorRef = useRef<number | null>(null);
  const pendenteRef = useRef<PreferenciasDoCalendarioApi | null>(null);

  useEffect(() => {
    let vivo = true;
    Promise.resolve()
      .then(() => cliente.preferencias())
      .then((doServidor) => {
        if (!vivo || doServidor === null || mexeuRef.current) return;
        const conferidas = conferirPreferencias(doServidor);
        atualRef.current = conferidas;
        setPreferencias(conferidas);
        guardarPreferenciasLocais(empresa, conferidas);
      })
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [cliente, empresa]);

  const enviar = useCallback(
    (valor: PreferenciasDoCalendarioApi) => {
      void Promise.resolve()
        .then(() => cliente.salvarPreferencias(valor))
        .catch(() => undefined);
    },
    [cliente],
  );

  // Sair da tela com gravação pendente: envia na hora.
  useEffect(
    () => () => {
      if (temporizadorRef.current !== null) {
        window.clearTimeout(temporizadorRef.current);
        temporizadorRef.current = null;
        if (pendenteRef.current) enviar(pendenteRef.current);
      }
    },
    [enviar],
  );

  const mudar = useCallback(
    (parcial: Partial<PreferenciasDoCalendarioApi>) => {
      mexeuRef.current = true;
      const nova = { ...atualRef.current, ...parcial };
      atualRef.current = nova;
      setPreferencias(nova);
      guardarPreferenciasLocais(empresa, nova);
      pendenteRef.current = nova;
      if (temporizadorRef.current !== null) {
        window.clearTimeout(temporizadorRef.current);
      }
      temporizadorRef.current = window.setTimeout(() => {
        temporizadorRef.current = null;
        pendenteRef.current = null;
        enviar(nova);
      }, ESPERA_PARA_SALVAR_MS);
    },
    [empresa, enviar],
  );

  return [preferencias, mudar] as const;
}

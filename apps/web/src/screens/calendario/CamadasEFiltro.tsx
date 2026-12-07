/**
 * T234 (R-04) — as seis chaves de camada, cada uma com a cor dela, e o
 * Filtrar: departamentos (com o número de ativos) e Quem vê (só a Agenda),
 * com Aplicar e Limpar. Os filtros ativos viram fichas removíveis e o botão
 * mostra quantos são.
 */
import { useEffect, useState } from "react";
import type {
  CamadaDoCalendario,
  DepartamentoDoQuadroApi,
  VisibilidadeDoEvento,
} from "../../api/calendarioClient";
import { FormActions } from "../../components";
import { plural } from "../../format/plural";
import { Button, Sheet } from "../../ui";
import { IconeFechar, IconeFiltrar } from "../../ui/icones";
import {
  CAMADAS,
  contarFiltros,
  ROTULO_DE_QUEM_VE,
  SEM_FILTROS,
  type FiltrosDoCalendario,
} from "./regrasDoCalendario";

const QUEM_VE: readonly VisibilidadeDoEvento[] = [
  "privado",
  "equipe",
  "empresa",
];

export interface CamadasEFiltroProps {
  readonly camadas: readonly CamadaDoCalendario[];
  readonly onCamadas: (camadas: readonly CamadaDoCalendario[]) => void;
  readonly filtros: FiltrosDoCalendario;
  readonly onFiltros: (filtros: FiltrosDoCalendario) => void;
  readonly departamentos: readonly DepartamentoDoQuadroApi[];
}

function alternar<T>(lista: readonly T[], item: T): T[] {
  return lista.includes(item)
    ? lista.filter((x) => x !== item)
    : [...lista, item];
}

export function CamadasEFiltro({
  camadas,
  onCamadas,
  filtros,
  onFiltros,
  departamentos,
}: CamadasEFiltroProps) {
  const [aberto, setAberto] = useState(false);
  const [rascunho, setRascunho] = useState(filtros);
  useEffect(() => {
    if (aberto) setRascunho(filtros);
  }, [aberto, filtros]);
  const n = contarFiltros(filtros);

  const fichas = [
    ...filtros.departamentos.map((d) => ({
      chave: `d:${d}`,
      texto: d,
      sem: {
        ...filtros,
        departamentos: filtros.departamentos.filter((x) => x !== d),
      },
    })),
    ...filtros.quemVe.map((v) => ({
      chave: `v:${v}`,
      texto: `Quem vê: ${ROTULO_DE_QUEM_VE[v]}`,
      sem: { ...filtros, quemVe: filtros.quemVe.filter((x) => x !== v) },
    })),
  ];

  return (
    <div className="calendario-camadas">
      <div className="calendario-camadas__linha">
        <div
          className="calendario-camadas__chaves"
          role="group"
          aria-label="Camadas do calendário"
        >
          {CAMADAS.map((c) => {
            const ligada = camadas.includes(c.id);
            return (
              <button
                key={c.id}
                type="button"
                role="switch"
                aria-checked={ligada}
                className={`calendario-chave calendario-chave--${c.id}`}
                onClick={() =>
                  onCamadas(
                    // Mantém a ordem das camadas, qualquer que seja o clique.
                    CAMADAS.map((x) => x.id).filter((id) =>
                      id === c.id ? !ligada : camadas.includes(id),
                    ),
                  )
                }
              >
                <span className="calendario-chave__cor" aria-hidden="true" />
                {c.rotulo}
              </button>
            );
          })}
        </div>
        <Button aria-haspopup="dialog" onClick={() => setAberto(true)}>
          <IconeFiltrar tamanho={16} />
          Filtrar
          {n > 0 ? (
            <span className="calendario__contador">
              <span aria-hidden="true">{n}</span>
              <span className="calendario-oculto">
                {` (${plural(n, "filtro ativo", "filtros ativos")})`}
              </span>
            </span>
          ) : null}
        </Button>
      </div>

      {fichas.length > 0 ? (
        <div
          className="calendario-camadas__fichas"
          role="group"
          aria-label="Filtros ativos"
        >
          {fichas.map((f) => (
            <button
              key={f.chave}
              type="button"
              className="calendario-ficha"
              aria-label={`Remover o filtro ${f.texto}`}
              onClick={() => onFiltros(f.sem)}
            >
              {f.texto}
              <IconeFechar tamanho={12} />
            </button>
          ))}
          <Button variant="subtle" onClick={() => onFiltros(SEM_FILTROS)}>
            Limpar filtros
          </Button>
        </div>
      ) : null}

      <Sheet
        aberto={aberto}
        titulo="Filtrar o calendário"
        subtitulo="Departamentos valem para ausências, prazos e aniversários."
        onFechar={() => setAberto(false)}
        rodape={
          <FormActions>
            <Button
              variant="subtle"
              onClick={() => {
                onFiltros(SEM_FILTROS);
                setAberto(false);
              }}
            >
              Limpar
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                onFiltros(rascunho);
                setAberto(false);
              }}
            >
              Aplicar filtros
            </Button>
          </FormActions>
        }
      >
        <div className="calendario-filtro">
          <fieldset className="calendario-filtro__grupo">
            <legend>Departamentos</legend>
            {departamentos.length === 0 ? (
              <p className="calendario__suave">
                Nenhum departamento com pessoas ativas.
              </p>
            ) : (
              departamentos.map((d) => (
                <label key={d.nome} className="calendario-filtro__opcao">
                  <input
                    type="checkbox"
                    checked={rascunho.departamentos.includes(d.nome)}
                    onChange={() =>
                      setRascunho((r) => ({
                        ...r,
                        departamentos: alternar(r.departamentos, d.nome),
                      }))
                    }
                  />
                  <span className="calendario-filtro__rotulo">{d.nome}</span>
                  <span className="calendario__suave">
                    {plural(d.ativos, "ativo", "ativos")}
                  </span>
                </label>
              ))
            )}
          </fieldset>
          <fieldset className="calendario-filtro__grupo">
            <legend>Quem vê</legend>
            <p className="calendario__suave">Vale só para a Agenda.</p>
            {QUEM_VE.map((v) => (
              <label key={v} className="calendario-filtro__opcao">
                <input
                  type="checkbox"
                  checked={rascunho.quemVe.includes(v)}
                  onChange={() =>
                    setRascunho((r) => ({
                      ...r,
                      quemVe: alternar(r.quemVe, v),
                    }))
                  }
                />
                <span className="calendario-filtro__rotulo">
                  {ROTULO_DE_QUEM_VE[v]}
                </span>
              </label>
            ))}
          </fieldset>
        </div>
      </Sheet>
    </div>
  );
}

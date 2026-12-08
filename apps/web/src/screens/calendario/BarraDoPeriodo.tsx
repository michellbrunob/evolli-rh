/**
 * T234 (R-03) — a barra do período: selo de hoje, título e resumo do
 * período, busca que abre no lugar do botão (Esc limpa e fecha), anterior /
 * Hoje / próximo, o seletor Mês · Semana · Lista · Ausências e as opções da
 * visão (fim de semana na Semana; início da semana).
 */
import { useRef, useState, type KeyboardEvent } from "react";
import type {
  FimDeSemanaDaVisao,
  VisaoDoCalendario,
} from "../../api/calendarioClient";
import { diaEMesAbreviado, formatarDiaCivil } from "../../format/data";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  IconButton,
} from "../../ui";
import {
  IconeAvancar,
  IconeBuscar,
  IconeFechar,
  IconeMaisAcoes,
  IconeSaude,
  IconeVisto,
  IconeVoltar,
} from "../../ui/icones";
import { VISOES, type ResumoDoPeriodo } from "./regrasDoCalendario";

const OPCOES_DO_FIM_DE_SEMANA: readonly {
  readonly valor: FimDeSemanaDaVisao;
  readonly rotulo: string;
}[] = [
  { valor: "auto", rotulo: "Automático" },
  { valor: "sempre", rotulo: "Sempre" },
  { valor: "esconder", rotulo: "Esconder" },
];

export interface BarraDoPeriodoProps {
  readonly hoje: string;
  readonly titulo: string;
  readonly resumo: ResumoDoPeriodo;
  readonly visao: VisaoDoCalendario;
  /** Celular: sempre a Lista, sem seletor nem opções. */
  readonly compacta: boolean;
  readonly busca: string;
  readonly onBusca: (texto: string) => void;
  readonly onAnterior: () => void;
  readonly onHoje: () => void;
  readonly onProximo: () => void;
  readonly onVisao: (visao: VisaoDoCalendario) => void;
  readonly fimDeSemana: FimDeSemanaDaVisao;
  readonly onFimDeSemana: (valor: FimDeSemanaDaVisao) => void;
  readonly inicioSemana: 0 | 1;
  readonly onInicioSemana: (valor: 0 | 1) => void;
}

export function BarraDoPeriodo({
  hoje,
  titulo,
  resumo,
  visao,
  compacta,
  busca,
  onBusca,
  onAnterior,
  onHoje,
  onProximo,
  onVisao,
  fimDeSemana,
  onFimDeSemana,
  inicioSemana,
  onInicioSemana,
}: BarraDoPeriodoProps) {
  const selo = diaEMesAbreviado(hoje);
  const [buscaAberta, setBuscaAberta] = useState(busca !== "");
  const botaoDaBuscaRef = useRef<HTMLButtonElement | null>(null);
  const visoesRef = useRef<(HTMLButtonElement | null)[]>([]);

  const fecharBusca = () => {
    onBusca("");
    setBuscaAberta(false);
    // O botão volta no próximo quadro; o foco vai a ele.
    window.requestAnimationFrame(() => botaoDaBuscaRef.current?.focus());
  };

  const teclaNaVisao = (evento: KeyboardEvent, i: number) => {
    const passo =
      evento.key === "ArrowRight" || evento.key === "ArrowDown"
        ? 1
        : evento.key === "ArrowLeft" || evento.key === "ArrowUp"
          ? -1
          : 0;
    if (passo === 0) return;
    evento.preventDefault();
    const j = (i + passo + VISOES.length) % VISOES.length;
    onVisao(VISOES[j]!.id);
    visoesRef.current[j]?.focus();
  };

  return (
    <div className="calendario-barra">
      <div className="calendario-barra__periodo">
        {selo ? (
          <span
            className="calendario-barra__selo"
            title={`Hoje, ${formatarDiaCivil(hoje)}`}
            aria-hidden="true"
          >
            <span className="calendario-barra__selo-mes">{selo.mes}</span>
            <span className="calendario-barra__selo-dia">
              {Number(selo.dia)}
            </span>
          </span>
        ) : null}
        <div className="calendario-barra__textos">
          <h2 className="calendario-barra__titulo" aria-live="polite">
            {titulo}
          </h2>
          {resumo.partes.length > 0 || resumo.campanha ? (
            <p className="calendario-barra__resumo">
              {resumo.partes.length > 0 ? (
                <span>{resumo.partes.join(" · ")}</span>
              ) : null}
              {resumo.campanha ? (
                <span className="calendario-barra__campanha">
                  <IconeSaude tamanho={14} />
                  <span className="calendario-oculto">Campanha do mês: </span>
                  {resumo.campanha}
                </span>
              ) : null}
            </p>
          ) : null}
        </div>
      </div>

      <div className="calendario-barra__controles">
        {buscaAberta ? (
          <label className="calendario-barra__busca">
            <IconeBuscar tamanho={16} />
            <span className="calendario-oculto">Buscar no calendário</span>
            <input
              type="search"
              // A busca abre a pedido de quem clicou: o foco vai ao campo.
              autoFocus
              placeholder="Buscar no calendário"
              value={busca}
              onChange={(e) => onBusca(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Escape") return;
                e.preventDefault();
                e.stopPropagation();
                fecharBusca();
              }}
            />
            <button
              type="button"
              className="calendario-barra__fechar-busca"
              aria-label="Limpar e fechar a busca"
              onClick={fecharBusca}
            >
              <IconeFechar tamanho={16} />
            </button>
          </label>
        ) : (
          <IconButton
            ref={botaoDaBuscaRef}
            label="Buscar no calendário"
            icon={<IconeBuscar tamanho={18} />}
            onClick={() => setBuscaAberta(true)}
          />
        )}

        <div className="calendario-barra__navegacao">
          <IconButton
            label="Período anterior"
            icon={<IconeVoltar tamanho={18} />}
            onClick={onAnterior}
          />
          <Button onClick={onHoje}>Hoje</Button>
          <IconButton
            label="Próximo período"
            icon={<IconeAvancar tamanho={18} />}
            onClick={onProximo}
          />
        </div>

        {compacta ? null : (
          <>
            <div
              role="radiogroup"
              aria-label="Visão do calendário"
              className="calendario-segmentado"
            >
              {VISOES.map((v, i) => (
                <button
                  key={v.id}
                  ref={(no) => {
                    visoesRef.current[i] = no;
                  }}
                  type="button"
                  role="radio"
                  aria-checked={visao === v.id}
                  tabIndex={visao === v.id ? 0 : -1}
                  onClick={() => onVisao(v.id)}
                  onKeyDown={(e) => teclaNaVisao(e, i)}
                >
                  {v.rotulo}
                </button>
              ))}
            </div>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <IconButton
                  label="Opções da visão"
                  icon={<IconeMaisAcoes tamanho={18} />}
                />
              </DropdownMenuTrigger>
              <DropdownMenuContent aria-label="Opções da visão">
                <p className="calendario-menu__titulo" aria-hidden="true">
                  Fim de semana na Semana
                </p>
                {OPCOES_DO_FIM_DE_SEMANA.map((o) => (
                  <DropdownMenuItem
                    key={o.valor}
                    role="menuitemradio"
                    aria-checked={fimDeSemana === o.valor}
                    aria-label={`Fim de semana na Semana: ${o.rotulo}`}
                    icone={
                      fimDeSemana === o.valor ? (
                        <IconeVisto tamanho={16} />
                      ) : undefined
                    }
                    onSelect={() => onFimDeSemana(o.valor)}
                  >
                    {o.rotulo}
                  </DropdownMenuItem>
                ))}
                <DropdownMenuSeparator />
                <p className="calendario-menu__titulo" aria-hidden="true">
                  A semana começa
                </p>
                {(
                  [
                    [0, "No domingo"],
                    [1, "Na segunda"],
                  ] as const
                ).map(([valor, rotulo]) => (
                  <DropdownMenuItem
                    key={valor}
                    role="menuitemradio"
                    aria-checked={inicioSemana === valor}
                    aria-label={`A semana começa ${rotulo.toLowerCase()}`}
                    icone={
                      inicioSemana === valor ? (
                        <IconeVisto tamanho={16} />
                      ) : undefined
                    }
                    onSelect={() => onInicioSemana(valor)}
                  >
                    {rotulo}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        )}
      </div>
    </div>
  );
}

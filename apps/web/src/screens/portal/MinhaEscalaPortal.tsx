/**
 * T224 — Minha escala e ponto (D5), só leitura. "Escala": os dias que o RH
 * PUBLICOU (o rascunho nunca aparece), quatro semanas por vez, e o padrão
 * atual. "Ponto": as próprias marcações do mês.
 */
import { usePortal } from "./contextoDoPortal";
import { useState } from "react";
import {
  obterEscala,
  obterPonto,
  type EscalaDoPortal,
} from "../../api/portalClient";
import { Button } from "../../components";
import {
  diaCivilDeHoje,
  diaPorExtensoComSemana,
  formatarCompetenciaPorExtenso,
  intervaloCurtoDeDias,
} from "../../format/data";
import { plural } from "../../format/plural";
import {
  IconeAvancar,
  IconeCalendario,
  IconeInformacao,
  IconeRelogio,
  IconeVoltar,
} from "../../ui/icones";
import {
  CabecalhoDaTela,
  Carregando,
  Cartao,
  FalhaAoCarregar,
  useCarga,
  VazioDoPortal,
} from "./componentesDoPortal";
import { somarMes } from "./CalendarioPortal";
import { codigoLegivel, rotuloDoModeloDeEscala } from "./textosDoPortal";
import { PedidosDeTroca } from "./TrocaDeEscala";
import "./MinhaEscalaPortal.css";

const SEMANAS = 4;
const dois = (n: number) => String(n).padStart(2, "0");

/** Dia civil somado de `n` dias. */
export function somarDiasCivis(dia: string, n: number): string {
  const [a, m, d] = dia.split("-").map(Number) as [number, number, number];
  const data = new Date(Date.UTC(a, m - 1, d + n));
  return `${data.getUTCFullYear()}-${dois(data.getUTCMonth() + 1)}-${dois(data.getUTCDate())}`;
}

const ROTULO_DO_DIA: Readonly<Record<string, string>> = {
  trabalho: "Trabalho",
  folga: "Folga",
  dsr: "Descanso semanal",
  sobreaviso: "Sobreaviso",
};

const ROTULO_DA_MARCACAO: Readonly<Record<string, string>> = {
  entrada: "Entrada",
  saida: "Saída",
  inicio_pausa: "Início da pausa",
  fim_pausa: "Fim da pausa",
};

/** "08:00 às 12:00 · 13:00 às 17:00" dos períodos gravados no dia. */
export function horariosDoDia(periodos: unknown): string | null {
  if (!Array.isArray(periodos)) return null;
  const validos = periodos.filter(
    (p): p is { inicio: string; fim: string } =>
      typeof p === "object" &&
      p !== null &&
      typeof (p as { inicio?: unknown }).inicio === "string" &&
      typeof (p as { fim?: unknown }).fim === "string",
  );
  if (validos.length === 0) return null;
  return validos.map((p) => `${p.inicio} às ${p.fim}`).join(" · ");
}

export function MinhaEscalaPortal() {
  const { perfil } = usePortal();
  const [aba, setAba] = useState<"escala" | "ponto">("escala");
  return (
    <div className="portal-escala">
      <CabecalhoDaTela
        tela="escala"
        subtitulo={`Seus turnos, do jeito que o RH da ${perfil.empresa.nome} publicou, e as suas marcações de ponto.`}
      />
      <div className="portal-abas" role="tablist" aria-label="Escala e ponto">
        <button
          type="button"
          role="tab"
          id="portal-escala-aba-escala"
          aria-selected={aba === "escala"}
          aria-controls="portal-escala-painel"
          onClick={() => setAba("escala")}
        >
          Escala
        </button>
        <button
          type="button"
          role="tab"
          id="portal-escala-aba-ponto"
          aria-selected={aba === "ponto"}
          aria-controls="portal-escala-painel"
          onClick={() => setAba("ponto")}
        >
          Ponto
        </button>
      </div>
      <div
        role="tabpanel"
        id="portal-escala-painel"
        aria-labelledby={`portal-escala-aba-${aba}`}
      >
        {aba === "escala" ? <Escala /> : <Ponto />}
      </div>
    </div>
  );
}

function Escala() {
  const { perfil } = usePortal();
  const hoje = diaCivilDeHoje();
  const [inicio, setInicio] = useState(hoje);
  const fim = somarDiasCivis(inicio, SEMANAS * 7 - 1);
  const { dados, estado, recarregar } = useCarga(
    () => obterEscala(inicio, fim),
    inicio,
  );
  // Sem nada publicado a partir de hoje, não há período para navegar.
  const vazia = dados !== null && dados.dias.length === 0 && inicio === hoje;
  return (
    <>
      {vazia ? null : (
        <div className="portal-escala__barra">
          <p className="portal-escala__periodo" aria-live="polite">
            {intervaloCurtoDeDias(inicio, fim)}
          </p>
          <div className="portal-escala__navegacao">
            <button
              type="button"
              className="portal-escala__seta"
              aria-label="Quatro semanas antes"
              onClick={() => setInicio((d) => somarDiasCivis(d, -SEMANAS * 7))}
            >
              <IconeVoltar tamanho={18} />
            </button>
            <Button
              type="button"
              variant="secondary"
              disabled={inicio === hoje}
              onClick={() => setInicio(hoje)}
            >
              Hoje
            </Button>
            <button
              type="button"
              className="portal-escala__seta"
              aria-label="Quatro semanas depois"
              onClick={() => setInicio((d) => somarDiasCivis(d, SEMANAS * 7))}
            >
              <IconeAvancar tamanho={18} />
            </button>
          </div>
        </div>
      )}
      {estado === "falha" && !dados ? (
        <FalhaAoCarregar onTentar={recarregar} />
      ) : !dados ? (
        <Carregando />
      ) : (
        <>
          <PedidosDeTroca podePedir={dados.dias.length > 0} />
          <ConteudoDaEscala escala={dados} />
        </>
      )}
      <p className="portal-faixa portal-escala__pe">
        <IconeInformacao tamanho={18} />A escala é publicada pelo RH da{" "}
        {perfil.empresa.nome}. Para trocar um turno ou pedir folga, use "Pedir
        troca" ou fale com o RH.
      </p>
    </>
  );
}

function ConteudoDaEscala({ escala }: { readonly escala: EscalaDoPortal }) {
  // P-01 — o nome legível do modelo, nunca o código do banco.
  const padrao = escala.padrao
    ? [rotuloDoModeloDeEscala(escala.padrao.modelo), escala.padrao.turno]
        .filter(Boolean)
        .join(" · ")
    : null;
  return (
    <>
      {padrao && escala.dias.length > 0 ? (
        <p className="portal-escala__padrao">
          <IconeRelogio tamanho={18} />
          <span>
            Seu padrão hoje é <strong>{padrao}</strong>.
          </span>
        </p>
      ) : null}
      {escala.dias.length === 0 ? (
        <Cartao>
          <VazioDoPortal
            icone={<IconeCalendario tamanho={22} />}
            titulo="Sua escala ainda não foi publicada"
            texto={
              <>
                Assim que o RH publicar, ela aparece aqui e você recebe um aviso
                por e-mail.
                {padrao ? (
                  <span className="portal-escala__padrao-vazio">
                    {`Seu padrão hoje é ${padrao}.`}
                  </span>
                ) : null}
              </>
            }
          />
        </Cartao>
      ) : (
        <Cartao>
          <ul className="portal-lista">
            {escala.dias.map((d) => {
              const horarios = horariosDoDia(d.periodos);
              return (
                <li key={d.dia} className="portal-lista__item">
                  <span className="portal-lista__texto">
                    <p className="portal-lista__titulo">
                      {diaPorExtensoComSemana(d.dia)}
                    </p>
                    <p className="portal-lista__sub">
                      {[
                        ROTULO_DO_DIA[d.tipo] ?? codigoLegivel(d.tipo),
                        d.turno,
                        horarios,
                        d.intervaloMinutos > 0
                          ? `intervalo de ${d.intervaloMinutos} min`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    {d.observacao ? (
                      <p className="portal-lista__sub">{d.observacao}</p>
                    ) : null}
                  </span>
                </li>
              );
            })}
          </ul>
        </Cartao>
      )}
    </>
  );
}

function Ponto() {
  const mesDeHoje = diaCivilDeHoje().slice(0, 7);
  const [mes, setMes] = useState(mesDeHoje);
  const { dados, estado, recarregar } = useCarga(() => obterPonto(mes), mes);
  const atual = dados && dados.mes === mes ? dados : null;
  const nome = formatarCompetenciaPorExtenso(mes);
  return (
    <>
      <div className="portal-escala__barra">
        <p className="portal-escala__periodo" aria-live="polite">
          {nome.charAt(0).toUpperCase() + nome.slice(1)}
        </p>
        <div className="portal-escala__navegacao">
          <button
            type="button"
            className="portal-escala__seta"
            aria-label="Mês anterior"
            onClick={() => setMes((m) => somarMes(m, -1))}
          >
            <IconeVoltar tamanho={18} />
          </button>
          <button
            type="button"
            className="portal-escala__seta"
            aria-label="Próximo mês"
            disabled={mes >= mesDeHoje}
            onClick={() => setMes((m) => somarMes(m, 1))}
          >
            <IconeAvancar tamanho={18} />
          </button>
        </div>
      </div>
      {estado === "falha" && !atual ? (
        <FalhaAoCarregar onTentar={recarregar} />
      ) : !atual ? (
        <Carregando />
      ) : atual.dias.length === 0 ? (
        <Cartao>
          <div className="portal-vazio">
            <IconeRelogio tamanho={32} />
            <p className="portal-vazio__titulo">Nenhuma marcação neste mês</p>
            <p>As suas marcações de ponto do mês aparecem aqui.</p>
          </div>
        </Cartao>
      ) : (
        <Cartao
          titulo={plural(
            atual.dias.length,
            "dia com marcação",
            "dias com marcação",
          )}
        >
          <ul className="portal-lista">
            {atual.dias.map((d) => (
              <li key={d.dia} className="portal-lista__item">
                <span className="portal-lista__texto">
                  <p className="portal-lista__titulo">
                    {diaPorExtensoComSemana(d.dia)}
                  </p>
                  <ul className="portal-escala__marcacoes">
                    {d.marcacoes.map((m, i) => (
                      <li key={i}>
                        <span className="portal-escala__hora">{m.hora}</span>{" "}
                        {ROTULO_DA_MARCACAO[m.tipo] ?? codigoLegivel(m.tipo)}
                      </li>
                    ))}
                  </ul>
                </span>
              </li>
            ))}
          </ul>
        </Cartao>
      )}
    </>
  );
}

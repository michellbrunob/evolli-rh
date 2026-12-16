/**
 * T258 — a faixa de ano e meses da folha (paridade P-23): troca de mês sem
 * voltar à lista. O mês com folha abre; até o mês que vem, o que falta é
 * criado a partir da folha mais recente; o resto do futuro fica apagado.
 */
import { useEffect, useRef, useState } from "react";
import type {
  ClienteDaFolha,
  MesDoAno,
  SituacaoDaFolha,
} from "../../api/folhaClient";
import { formatarCompetenciaPorExtenso } from "../../format/data";
import { IconeCadeado, IconeMais, IconeVisto } from "../../ui/icones";
import { mesCurto, proximaCompetencia } from "./regrasDoAno";
import { SITUACAO_DA_FOLHA, mensagemDoErro } from "./textosDaFolha";

const comMaiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

export function MesesDaFolha({
  cliente,
  competencia,
  situacao,
  hoje,
  podeCriar,
  onAbrir,
  onAno,
  onAviso,
}: {
  readonly cliente: ClienteDaFolha;
  /** A competência da folha aberta. */
  readonly competencia: string;
  /** A situação da folha aberta: ao mudar, a faixa se atualiza. */
  readonly situacao: SituacaoDaFolha;
  readonly hoje: string;
  readonly podeCriar: boolean;
  readonly onAbrir: (folhaId: string) => void;
  /** Ano sem nenhuma folha: a lista dele. */
  readonly onAno: (ano: number) => void;
  readonly onAviso: (titulo: string, tom?: "sucesso" | "erro") => void;
}) {
  const ano = Number(competencia.slice(0, 4));
  // Dá para criar até o mês que vem.
  const limite = proximaCompetencia(hoje);
  const [meses, setMeses] = useState<readonly MesDoAno[]>([]);
  const [anos, setAnos] = useState<readonly number[]>([ano]);
  const [ocupado, setOcupado] = useState(false);
  const listaRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    let vivo = true;
    Promise.all([cliente.ano(ano), cliente.configuracao()])
      .then(([m, c]) => {
        if (!vivo) return;
        setMeses(m);
        setAnos(
          [
            ...new Set([
              ...c.anosComFolha,
              ano,
              ...(podeCriar ? [Number(limite.slice(0, 4))] : []),
            ]),
          ].sort((a, b) => b - a),
        );
      })
      .catch(() => {
        // Sem a faixa, a folha continua inteira: a lista do ano leva a todas.
      });
    return () => {
      vivo = false;
    };
  }, [cliente, ano, limite, podeCriar, situacao]);

  // Em tela estreita a faixa rola: o mês aberto fica sempre à vista.
  useEffect(() => {
    const lista = listaRef.current;
    const atual = lista?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!lista || !atual) return undefined;
    const mostrar = () => {
      lista.scrollLeft =
        atual.offsetLeft - (lista.clientWidth - atual.offsetWidth) / 2;
    };
    mostrar();
    if (typeof ResizeObserver === "undefined") return undefined;
    const observador = new ResizeObserver(mostrar);
    observador.observe(lista);
    return () => observador.disconnect();
  }, [meses]);

  async function trocarAno(novo: number) {
    if (ocupado || novo === ano) return;
    setOcupado(true);
    try {
      const doAno = await cliente.ano(novo);
      const alvo =
        doAno.find(
          (m) => m.folhaId && m.competencia.slice(5) === competencia.slice(5),
        ) ?? doAno.find((m) => m.folhaId);
      if (alvo?.folhaId) onAbrir(alvo.folhaId);
      else onAno(novo);
    } catch (e) {
      onAviso(mensagemDoErro(e, "Não foi possível abrir o ano."), "erro");
    } finally {
      setOcupado(false);
    }
  }

  async function criar(m: MesDoAno) {
    if (ocupado) return;
    setOcupado(true);
    try {
      const r = await cliente.abrir(m.competencia, m.baseFolhaId ?? undefined);
      const mes = formatarCompetenciaPorExtenso(m.competencia);
      onAviso(
        r.criada ? `Folha de ${mes} criada` : `A folha de ${mes} já existia`,
      );
      onAbrir(r.folhaId);
    } catch (e) {
      onAviso(mensagemDoErro(e, "Não foi possível criar a folha."), "erro");
    } finally {
      setOcupado(false);
    }
  }

  if (meses.length === 0) return <div className="folha__meses" aria-hidden />;
  return (
    <nav className="folha__meses" aria-label="Folhas do ano">
      <select
        aria-label="Ano"
        value={ano}
        disabled={ocupado}
        onChange={(e) => void trocarAno(Number(e.target.value))}
      >
        {anos.map((a) => (
          <option key={a} value={a}>
            {a}
          </option>
        ))}
      </select>
      <ul ref={listaRef}>
        {meses.map((m) => {
          const curto = comMaiuscula(mesCurto(m.competencia));
          const extenso = formatarCompetenciaPorExtenso(m.competencia);
          if (m.folhaId && m.situacao) {
            const atual = m.competencia === competencia;
            return (
              <li key={m.competencia}>
                <button
                  type="button"
                  className={`folha__chip-mes folha__chip-mes--folha${atual ? " folha__chip-mes--atual" : ""}`}
                  aria-current={atual ? "page" : undefined}
                  aria-label={`Folha de ${extenso} · ${SITUACAO_DA_FOLHA[m.situacao].rotulo}`}
                  onClick={() => {
                    if (!atual) onAbrir(m.folhaId!);
                  }}
                >
                  {m.situacao === "fechada" ? (
                    atual ? (
                      <IconeCadeado tamanho={14} />
                    ) : (
                      <IconeVisto tamanho={14} />
                    )
                  ) : (
                    <span
                      className={`folha__ponto folha__ponto--${m.situacao}`}
                      aria-hidden="true"
                    />
                  )}
                  {curto}
                </button>
              </li>
            );
          }
          const pode = podeCriar && m.competencia <= limite;
          return (
            <li key={m.competencia}>
              <button
                type="button"
                className={`folha__chip-mes${pode ? " folha__chip-mes--criar" : ""}`}
                aria-label={
                  pode ? `Criar a folha de ${extenso}` : `${extenso}, sem folha`
                }
                disabled={!pode || ocupado}
                onClick={() => void criar(m)}
              >
                {curto}
                {pode ? <IconeMais tamanho={14} /> : null}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

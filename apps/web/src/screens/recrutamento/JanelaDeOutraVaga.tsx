/**
 * T231 — R-104: "Adicionar a outra vaga". Quem está selecionado (no funil,
 * em lote, ou na ficha) entra em Inscritos na vaga aberta escolhida e
 * continua nesta. Busca sem acento entre as vagas abertas (menos esta);
 * quem já está na vaga escolhida não é duplicado (o servidor confere).
 * Janela de altura estável: a lista tem altura fixa.
 *
 * T232 — como na referência: cada vaga mostra área · cidade · quantos
 * candidatos já tem; o botão diz quantos entram ("Adicionar 3") ou pede a
 * escolha; o vazio diferencia "não há outra vaga" de "a busca não achou".
 */
import { useEffect, useMemo, useState } from "react";
import { FormActions } from "../../components";
import { Button, Dialog } from "../../ui";
import { IconeBuscar } from "../../ui/icones";
import type { ClienteDoRecrutamento } from "../../api/recrutamentoClient";
import { AREAS, candidatos, local, semAcento } from "./regrasDoRecrutamento";
import "./RecrutamentoVagas.css";

export interface ResultadoDaOutraVaga {
  readonly adicionados: number;
  readonly jaEstavam: number;
  readonly vagaId: string;
  readonly vagaTitulo: string;
}

interface VagaAberta {
  readonly id: string;
  readonly titulo: string;
  readonly detalhe: string;
}

/** "2 candidatos entraram em Vaga X." + "1 já estava lá." */
export function resumoDaOutraVaga(r: ResultadoDaOutraVaga): {
  titulo: string;
  texto?: string;
} {
  const titulo =
    r.adicionados === 0
      ? `Ninguém novo entrou em ${r.vagaTitulo}`
      : `${candidatos(r.adicionados)} ${r.adicionados === 1 ? "entrou" : "entraram"} em ${r.vagaTitulo}`;
  return r.jaEstavam > 0
    ? {
        titulo,
        texto:
          r.jaEstavam === 1
            ? "1 pessoa já estava nessa vaga e não foi duplicada."
            : `${r.jaEstavam} pessoas já estavam nessa vaga e não foram duplicadas.`,
      }
    : { titulo };
}

export function JanelaDeOutraVaga({
  cliente,
  vagaAtualId,
  talentoIds,
  onFechar,
  onFeito,
}: {
  readonly cliente: ClienteDoRecrutamento;
  /** A vaga de onde se parte (fica fora da lista). */
  readonly vagaAtualId: string;
  /** `null`: fechada. Os talentos (pessoas) a levar. */
  readonly talentoIds: readonly string[] | null;
  readonly onFechar: () => void;
  readonly onFeito: (r: ResultadoDaOutraVaga) => void;
}) {
  const aberta = talentoIds !== null && talentoIds.length > 0;
  const [vagas, setVagas] = useState<VagaAberta[] | null>(null);
  const [busca, setBusca] = useState("");
  const [escolhida, setEscolhida] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");

  useEffect(() => {
    if (!aberta) return;
    setBusca("");
    setEscolhida("");
    setErro("");
    let vivo = true;
    cliente
      .listarVagas()
      .then((l) => {
        if (!vivo) return;
        setVagas(
          l.vagas
            .filter((v) => v.situacao === "publicada" && v.id !== vagaAtualId)
            .sort((a, b) => a.titulo.localeCompare(b.titulo, "pt-BR"))
            .map((v) => ({
              id: v.id,
              titulo: v.titulo,
              detalhe: [
                AREAS[v.area ?? ""],
                local(v),
                candidatos(v.candidatos.total),
              ]
                .filter(Boolean)
                .join(" · "),
            })),
        );
      })
      .catch(
        () => vivo && setErro("Não foi possível carregar as vagas abertas."),
      );
    return () => {
      vivo = false;
    };
  }, [aberta, cliente, vagaAtualId]);

  const visiveis = useMemo(() => {
    const termo = semAcento(busca.trim());
    return (vagas ?? []).filter(
      (v) => !termo || semAcento(`${v.titulo} ${v.detalhe}`).includes(termo),
    );
  }, [vagas, busca]);

  async function confirmar() {
    const v = vagas?.find((x) => x.id === escolhida);
    if (!v || !talentoIds) return;
    setOcupado(true);
    setErro("");
    try {
      const r = await cliente.adicionarDoBanco(v.id, [...new Set(talentoIds)]);
      onFeito({ ...r, vagaId: v.id, vagaTitulo: v.titulo });
    } catch {
      setErro(
        "Não foi possível adicionar. Confira se a vaga continua aberta e tente de novo.",
      );
    } finally {
      setOcupado(false);
    }
  }

  const n = new Set(talentoIds ?? []).size;
  return (
    <Dialog
      aberto={aberta}
      titulo="Adicionar a outra vaga"
      descricao={`${candidatos(n)} ${n === 1 ? "entra" : "entram"} em Inscritos na vaga escolhida e ${n === 1 ? "continua" : "continuam"} nesta.`}
      bloqueado={ocupado}
      onFechar={onFechar}
      rodape={
        <FormActions>
          <Button variant="secondary" onClick={onFechar} disabled={ocupado}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            onClick={() => void confirmar()}
            disabled={ocupado || !escolhida}
          >
            {escolhida ? `Adicionar ${n}` : "Escolha a vaga"}
          </Button>
        </FormActions>
      }
    >
      <div className="recrut__grupo-motivos" style={{ maxHeight: "none" }}>
        <label className="recrut__busca">
          <span className="recrut__so-leitor">Buscar vaga aberta</span>
          <IconeBuscar tamanho={16} />
          <input
            type="search"
            placeholder="Buscar vaga aberta"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        </label>
        <fieldset style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
          <legend className="recrut__contador">Vaga de destino</legend>
          <ul className="recrut-vagas__destinos" aria-busy={vagas === null}>
            {vagas === null && !erro ? (
              <li className="recrut-vagas__destinos-vazio">
                Carregando vagas abertas…
              </li>
            ) : vagas && vagas.length === 0 ? (
              <li className="recrut-vagas__destinos-vazio">
                Não há outra vaga aberta nesta empresa.
              </li>
            ) : vagas && visiveis.length === 0 ? (
              <li className="recrut-vagas__destinos-vazio">
                Nenhuma vaga aberta com “{busca.trim()}”.
              </li>
            ) : (
              visiveis.map((v) => (
                <li key={v.id}>
                  <label>
                    <input
                      type="radio"
                      name="outra-vaga"
                      checked={escolhida === v.id}
                      onChange={() => setEscolhida(v.id)}
                    />
                    <span>
                      {v.titulo}
                      {v.detalhe ? (
                        <>
                          <br />
                          <span className="recrut__mudo">{v.detalhe}</span>
                        </>
                      ) : null}
                    </span>
                  </label>
                </li>
              ))
            )}
          </ul>
        </fieldset>
        <p className="recrut__contador" style={{ margin: 0 }}>
          Quem já participa da vaga escolhida fica como está.
        </p>
        {erro ? (
          <p className="recrut__erro" role="alert">
            {erro}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}

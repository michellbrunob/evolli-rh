/**
 * T258 (entrega 7, P-50) — a conferência de uma pessoa: o PDF de um lado e,
 * do outro, o que ele diz contra a folha do mês. Diferença não impede, mas
 * pede uma confirmação à parte; a folha nunca muda sozinha.
 */
import { useCallback, useState } from "react";
import type {
  ClienteDosHolerites,
  HoleritesDaFolha,
  TipoDeHolerite,
} from "../../../api/holeritesClient";
import { Button, StatusBadge } from "../../../components";
import { formatarInstante } from "../../../format/data";
import { formatarCentavos } from "../../../format/moeda";
import { IconeAviso, IconeInformacao, IconeSucesso } from "../../../ui/icones";
import { baixarArquivo } from "../../dashboard/exportacao";
import { Voltar } from "../comunsDaFolha";
import { FOLHA_TITULO_ID, mensagemDoErro } from "../textosDaFolha";
import type { Avisar } from "./HoleritesTela";
import { VisorDePdf } from "./VisorDePdf";
import {
  avisosDeAtencao,
  emConferencia,
  filaDaConferencia,
  linhasDaLista,
  nomeParaArquivo,
  proximaPorConferir,
} from "./regrasDosHolerites";
import {
  AVISO_DA_LEITURA,
  LIGADO_POR,
  SITUACAO_DA_VERSAO,
  TIPO_DE_HOLERITE,
  doMes,
  paginasNoTexto,
  seloDaLinha,
} from "./textosDosHolerites";

const TOLERANCIA = 5;

export function ConferirHolerite({
  cliente,
  folhaId,
  dados,
  tipo,
  colaboradorId,
  onIrPara,
  onVoltar,
  onMudou,
  onAviso,
}: {
  readonly cliente: ClienteDosHolerites;
  readonly folhaId: string;
  readonly dados: HoleritesDaFolha;
  readonly tipo: TipoDeHolerite;
  readonly colaboradorId: string;
  readonly onIrPara: (colaboradorId: string) => void;
  readonly onVoltar: () => void;
  readonly onMudou: () => Promise<void>;
  readonly onAviso: Avisar;
}) {
  const [ocupado, setOcupado] = useState(false);
  const linha = linhasDaLista(dados, tipo).find(
    (l) => l.pessoa.colaboradorId === colaboradorId,
  );
  const h = linha?.atual ?? null;
  const holeriteId = h?.id ?? null;
  const ler = useCallback(
    () => cliente.arquivo(folhaId, holeriteId!),
    [cliente, folhaId, holeriteId],
  );

  const fila = filaDaConferencia(dados, tipo);
  const i = fila.findIndex((l) => l.pessoa.colaboradorId === colaboradorId);
  const anterior = i > 0 ? fila[i - 1]! : null;
  const proxima = i >= 0 ? (fila[i + 1] ?? null) : null;
  const porConferir = proximaPorConferir(fila, colaboradorId);

  const topo = (subtitulo: string, nome: string) => (
    <header className="folha__topo-do-mes">
      <Voltar rotulo="Voltar para os holerites" onClick={onVoltar} />
      <div className="folha__titulos">
        <div className="folha__titulo-linha">
          <h1 id={FOLHA_TITULO_ID} className="folha__titulo" tabIndex={-1}>
            {nome}
          </h1>
          {linha && h ? (
            <StatusBadge variant={seloDaLinha(linha).tom}>
              {seloDaLinha(linha).rotulo}
            </StatusBadge>
          ) : null}
        </div>
        <p className="folha__subtitulo">{subtitulo}</p>
      </div>
      {i >= 0 ? (
        <nav className="folha__acoes" aria-label="Conferência">
          <span className="folha__suave">{`${i + 1} de ${fila.length}`}</span>
          <Button
            variant="secondary"
            disabled={!anterior}
            onClick={() => anterior && onIrPara(anterior.pessoa.colaboradorId)}
          >
            Anterior
          </Button>
          <Button
            variant="secondary"
            disabled={!proxima}
            onClick={() => proxima && onIrPara(proxima.pessoa.colaboradorId)}
          >
            Próximo
          </Button>
        </nav>
      ) : null}
    </header>
  );

  if (!linha || !h)
    return (
      <div className="folha holerites">
        {topo("Esta pessoa não tem holerite deste tipo no mês.", "Conferência")}
        <div className="folha__acoes">
          <Button variant="secondary" onClick={onVoltar}>
            Ver os holerites
          </Button>
        </div>
      </div>
    );

  const { pessoa } = linha;
  const { leitura } = h;

  async function mudar(acao: "conferir" | "desconferir", comDiferenca = false) {
    if (ocupado) return;
    setOcupado(true);
    try {
      const r = await cliente.mudarSituacao(folhaId, {
        ids: [h!.id],
        acao,
        ...(comDiferenca ? { comDiferenca } : {}),
      });
      await onMudou();
      if (acao === "conferir" && r.alterados === 0) {
        onAviso(
          "O holerite mudou em outra aba",
          "erro",
          "Os dados foram recarregados: confira de novo.",
        );
      } else if (acao === "conferir") {
        if (porConferir) onIrPara(porConferir);
        else {
          onAviso(
            "Tudo conferido",
            "sucesso",
            "Agora é só publicar no Portal.",
          );
          onVoltar();
        }
      }
    } catch (e) {
      onAviso(mensagemDoErro(e, "Não foi possível salvar."), "erro");
    } finally {
      setOcupado(false);
    }
  }

  async function baixar() {
    try {
      baixarArquivo(
        await ler(),
        `holerite-${nomeParaArquivo(pessoa.nome)}-${dados.competencia}.pdf`,
        "application/pdf",
      );
    } catch (e) {
      onAviso(mensagemDoErro(e, "Não foi possível baixar o PDF."), "erro");
    }
  }

  const compara = tipo === "mensal" && pessoa.liquido !== null;
  const linhasDeValor = [
    { rotulo: "Proventos", pdf: leitura.proventos, folha: pessoa.proventos },
    { rotulo: "Descontos", pdf: leitura.descontos, folha: pessoa.descontos },
    {
      rotulo: "Líquido a receber",
      pdf: leitura.liquido,
      folha: pessoa.liquido,
    },
  ];
  const valor = (v: number | null) => (v === null ? "—" : formatarCentavos(v));
  const avisos = avisosDeAtencao(h);

  return (
    <div className="folha holerites">
      {topo(
        `${TIPO_DE_HOLERITE[tipo].rotulo} · folha ${doMes(dados.competencia)}`,
        pessoa.nome,
      )}
      <div className="holerites__conferencia">
        <VisorDePdf nome={`Holerite de ${pessoa.nome}`} ler={ler} />

        <div className="holerites__lado">
          <section
            className="folha__secao"
            aria-labelledby="holerites-comparacao"
          >
            <div className="folha__secao-titulo">
              <h2 id="holerites-comparacao">
                {compara ? "Comparação com a folha" : "Valores do holerite"}
              </h2>
            </div>
            <div className="folha__tabela-caixa">
              <table
                className="folha__tabela"
                aria-labelledby="holerites-comparacao"
              >
                <thead>
                  <tr>
                    <th scope="col">Valor</th>
                    <th scope="col" className="folha__valor">
                      Holerite
                    </th>
                    {compara ? (
                      <th scope="col" className="folha__valor">
                        Folha
                      </th>
                    ) : null}
                  </tr>
                </thead>
                <tbody>
                  {linhasDeValor.map((v) => {
                    const difere =
                      compara &&
                      v.pdf !== null &&
                      v.folha !== null &&
                      Math.abs(v.pdf - v.folha) > TOLERANCIA;
                    return (
                      <tr
                        key={v.rotulo}
                        className={difere ? "holerites__difere" : undefined}
                      >
                        <td>
                          {v.rotulo}
                          {difere ? (
                            <span className="folha__so-leitor">
                              {" (diferente)"}
                            </span>
                          ) : null}
                        </td>
                        <td className="folha__valor">{valor(v.pdf)}</td>
                        {compara ? (
                          <td className="folha__valor">{valor(v.folha)}</td>
                        ) : null}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {h.diferenca ? (
              <p className="folha__nota folha__nota--alerta">
                <IconeAviso tamanho={16} />
                <span>
                  {`O líquido do holerite é ${formatarCentavos(Math.abs(leitura.liquido! - pessoa.liquido!))} ${leitura.liquido! > pessoa.liquido! ? "maior" : "menor"} que o da folha. Confirme com a contabilidade: a folha não muda sozinha.`}
                </span>
              </p>
            ) : compara && leitura.liquido !== null ? (
              <p className="folha__nota folha__nota--certo">
                <IconeSucesso tamanho={16} />
                <span>O líquido confere com o da folha.</span>
              </p>
            ) : linha.foraDaFolha ? (
              <p className="folha__nota">
                <IconeInformacao tamanho={16} />
                <span>
                  A pessoa não está na folha deste mês: não há com o que
                  comparar.
                </span>
              </p>
            ) : tipo !== "mensal" ? (
              <p className="folha__nota">
                <IconeInformacao tamanho={16} />
                <span>
                  Só o holerite mensal é comparado com a folha. Confira os
                  valores pelo PDF.
                </span>
              </p>
            ) : null}
          </section>

          {avisos.length > 0 ? (
            <section
              className="folha__secao"
              aria-labelledby="holerites-avisos"
            >
              <div className="folha__secao-titulo">
                <h2 id="holerites-avisos">O que olhar</h2>
              </div>
              <ul className="folha__lista" aria-labelledby="holerites-avisos">
                {avisos.map((a) => (
                  <li key={a}>
                    <span className="folha__item">
                      <strong>{AVISO_DA_LEITURA[a].rotulo}</strong>
                      <span className="folha__suave">
                        {AVISO_DA_LEITURA[a].texto}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section className="folha__secao" aria-labelledby="holerites-sobre">
            <div className="folha__secao-titulo">
              <h2 id="holerites-sobre">Sobre este holerite</h2>
              <Button variant="subtle" onClick={() => void baixar()}>
                Baixar PDF
              </Button>
            </div>
            <dl className="holerites__dados">
              <div>
                <dt>Origem</dt>
                <dd>
                  {leitura.avisos.includes("pagina_juntada")
                    ? "Páginas juntadas pelo RH"
                    : h.origem === "individual"
                      ? "Enviado à parte"
                      : "Envio da contabilidade"}
                </dd>
              </div>
              <div>
                <dt>Arquivo</dt>
                <dd>{paginasNoTexto(h)}</dd>
              </div>
              <div>
                <dt>Ligado por</dt>
                <dd>{leitura.via ? LIGADO_POR[leitura.via] : "—"}</dd>
              </div>
              <div>
                <dt>Enviado em</dt>
                <dd>{formatarInstante(h.enviadoEm)}</dd>
              </div>
              <div>
                <dt>Versão</dt>
                <dd>{h.versao ?? 1}</dd>
              </div>
              <div>
                <dt>Situação</dt>
                <dd>
                  {SITUACAO_DA_VERSAO[h.situacao]}
                  {h.conferidoEm
                    ? ` em ${formatarInstante(h.conferidoEm)}${h.conferidoComDiferenca ? ", com diferença" : ""}`
                    : ""}
                </dd>
              </div>
            </dl>
          </section>

          {emConferencia(h) ? (
            <div className="folha__acoes holerites__decisao">
              {h.situacao === "conferido" ? (
                <Button
                  variant="secondary"
                  disabled={ocupado}
                  onClick={() => void mudar("desconferir")}
                >
                  Desmarcar conferido
                </Button>
              ) : (
                <Button
                  disabled={ocupado}
                  aria-busy={ocupado || undefined}
                  onClick={() => void mudar("conferir", h.diferenca)}
                >
                  {h.diferenca
                    ? "Conferido mesmo assim"
                    : porConferir
                      ? "Conferido e próximo"
                      : "Conferido"}
                </Button>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

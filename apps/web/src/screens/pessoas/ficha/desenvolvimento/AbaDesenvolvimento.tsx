/**
 * T218 — ficha › aba Desenvolvimento: o PDI da pessoa.
 *
 * Estados (apêndice B.6): nunca teve PDI (os dois caminhos para começar),
 * já teve (quando o último terminou, os dois caminhos e o histórico) e com o
 * PDI vigente (cartão "PDI atual", resumo por categoria e histórico). A aba
 * é leitura e atalho: o trabalho acontece no assistente e na página do PDI,
 * no módulo Desenvolvimento. Rascunho no histórico reabre o assistente; os
 * demais abrem a página do PDI.
 *
 * Desligado (D4): o histórico continua visível, só para leitura, e não há
 * caminho para criar. Sem permissão de criar (`podeCriar`), também não.
 */
import { useCallback, useEffect, useId, useState } from "react";
import {
  pdisDoColaborador,
  type PdisDoColaborador,
  type ResumoDaCategoria,
  type ResumoDoPdi,
} from "../../../../api/pdiClient";
import { StatusBadge } from "../../../../components/StatusBadge";
import { Button } from "../../../../components/Button";
import { plural } from "../../../../format/plural";
import {
  IconeAvancar,
  IconeEditar,
  IconeFormacao,
  IconeModelo,
  IconeTempo,
} from "../../../../ui/icones";
import { Esqueleto } from "../../../../ui/movimento";
import {
  AnelDeProgresso,
  BarraDeProgresso,
  SeloDoEstado,
} from "../../../desenvolvimento/pdi/componentesDoPdi";
import {
  enderecoDoItem,
  enderecoDoNovoPdi,
  enderecoDoPdi,
  enderecoDosModelos,
  irPara,
} from "../../../desenvolvimento/pdi/enderecosDoPdi";
import {
  dataCompleta,
  diaDaSemanaPorExtenso,
  diaDoInstante,
  diaEMes,
  ROTULO_DA_CADENCIA,
  ROTULO_DO_FOCO,
  textoDaOrigem,
} from "../../../desenvolvimento/pdi/regrasDoPdi";
import { diaCivilDeHoje } from "../../../../format/data";
import { IconeDaCategoria } from "../../../desenvolvimento/pdi/EditorDoPlano";
import "../../../desenvolvimento/pdi/Pdi.css";
import { CartaoDa1a1 } from "./CartaoDa1a1";
import type { HistoricoDe1a1 } from "../../../../api/reunioes1a1Client";

type Falha = "sem-acesso" | "erro";

export function AbaDesenvolvimento({
  colaboradorId,
  carregar = pdisDoColaborador,
  navegar = irPara,
  hoje = diaCivilDeHoje(),
  carregar1a1,
}: {
  readonly colaboradorId: string;
  readonly carregar?: (colaboradorId: string) => Promise<PdisDoColaborador>;
  readonly navegar?: (endereco: string) => void;
  readonly hoje?: string;
  /** T222 — o histórico de 1:1 (os testes passam um falso). */
  readonly carregar1a1?: (colaboradorId: string) => Promise<HistoricoDe1a1>;
}) {
  const [dados, setDados] = useState<PdisDoColaborador | null>(null);
  const [falha, setFalha] = useState<Falha | null>(null);
  const [versao, setVersao] = useState(0);

  useEffect(() => {
    let vivo = true;
    setDados(null);
    setFalha(null);
    carregar(colaboradorId)
      .then((d) => {
        if (vivo) setDados(d);
      })
      .catch((erro: unknown) => {
        if (!vivo) return;
        const status = (erro as { status?: unknown } | null)?.status;
        setFalha(status === 403 || status === 404 ? "sem-acesso" : "erro");
      });
    return () => {
      vivo = false;
    };
  }, [carregar, colaboradorId, versao]);

  const tentarDeNovo = useCallback(() => setVersao((v) => v + 1), []);

  if (falha === "sem-acesso") {
    return (
      <p className="ficha-ref__em-breve-texto" role="status">
        Você não tem acesso aos PDIs desta pessoa.
      </p>
    );
  }
  if (falha === "erro") {
    return (
      <div className="pdi-falha" role="alert">
        <p>Não foi possível carregar os PDIs.</p>
        <Button type="button" variant="secondary" onClick={tentarDeNovo}>
          Tentar de novo
        </Button>
      </div>
    );
  }
  if (!dados) return <Esqueleto rotulo="Carregando os PDIs…" linhas={4} />;

  const nome = dados.colaborador.primeiroNome || dados.colaborador.nome;
  const ativo = dados.colaborador.ativo;

  return (
    <div className="pdi-aba-ficha">
      {/* T222 — D3: a última 1:1 e a situação, com atalho ao histórico. */}
      <CartaoDa1a1
        colaboradorId={colaboradorId}
        navegar={navegar}
        {...(carregar1a1 ? { carregar: carregar1a1 } : {})}
      />
      {dados.atual ? (
        <>
          <CartaoDoAtual pdi={dados.atual} hoje={hoje} navegar={navegar} />
          {dados.atual.resumoPorCategoria.length > 0 ? (
            <ResumoPorCategoria
              pdi={dados.atual}
              categorias={dados.atual.resumoPorCategoria}
            />
          ) : null}
        </>
      ) : (
        <ComoComecar
          nome={nome}
          ativo={ativo}
          podeCriar={dados.podeCriar && ativo}
          ultimoTerminoEm={dados.ultimoTerminoEm}
          onDoZero={() =>
            navegar(enderecoDoNovoPdi({ colaboradorId, doZero: true }))
          }
          // A galeria de modelos, com a pessoa já escolhida.
          onModelo={() => navegar(enderecoDosModelos(colaboradorId))}
        />
      )}
      {dados.historico.length > 0 ? (
        <HistoricoDePdis
          nome={nome}
          historico={dados.historico}
          navegar={navegar}
        />
      ) : null}
    </div>
  );
}

// ---- sem PDI vigente --------------------------------------------------------

function ComoComecar({
  nome,
  ativo,
  podeCriar,
  ultimoTerminoEm,
  onDoZero,
  onModelo,
}: {
  readonly nome: string;
  readonly ativo: boolean;
  readonly podeCriar: boolean;
  readonly ultimoTerminoEm: string | null;
  readonly onDoZero: () => void;
  readonly onModelo: () => void;
}) {
  const idTitulo = useId();
  const terminou = diaDoInstante(ultimoTerminoEm);
  const subtitulo = !ativo
    ? `${nome} não tem vínculo ativo. O histórico de PDIs fica disponível só para leitura.`
    : terminou
      ? `O último PDI terminou em ${dataCompleta(terminou)}. Escolha como começar o próximo.`
      : "Escolha como começar.";
  return (
    <section
      className="ficha-ref__cartao pdi-comecar"
      aria-labelledby={idTitulo}
    >
      <span className="pdi-comecar__icone" aria-hidden="true">
        <IconeFormacao tamanho={20} />
      </span>
      <div className="pdi-comecar__textos">
        <h2 id={idTitulo} className="pdi-comecar__titulo">
          {nome} não tem PDI em andamento
        </h2>
        <p className="pdi-comecar__subtitulo">{subtitulo}</p>
      </div>
      {podeCriar ? (
        <div className="pdi-comecar__opcoes">
          <button type="button" className="pdi-opcao" onClick={onDoZero}>
            <span className="pdi-opcao__icone" aria-hidden="true">
              <IconeEditar tamanho={16} />
            </span>
            <span className="pdi-opcao__titulo">Do zero</span>
            <span className="pdi-opcao__texto">
              Monte as categorias, os pontos e os entregáveis com o gestor.
            </span>
            <span className="pdi-opcao__rodape">Começa em branco</span>
          </button>
          <button type="button" className="pdi-opcao" onClick={onModelo}>
            <span className="pdi-opcao__icone" aria-hidden="true">
              <IconeModelo tamanho={16} />
            </span>
            <span className="pdi-opcao__titulo">Usar um modelo</span>
            <span className="pdi-opcao__texto">
              Parta de um modelo do Evolli ou da empresa e ajuste para {nome}.
            </span>
            <span className="pdi-opcao__rodape">
              Modelos do Evolli e da empresa
            </span>
          </button>
        </div>
      ) : ativo ? (
        <p className="pdi-comecar__nota">Só o RH e o DP criam PDI.</p>
      ) : null}
    </section>
  );
}

// ---- PDI vigente -----------------------------------------------------------

function linhaDoFoco(pdi: ResumoDoPdi): string[] {
  const partes: string[] = [];
  if (pdi.foco)
    partes.push(
      pdi.cargoAlvo
        ? `${ROTULO_DO_FOCO[pdi.foco]} → ${pdi.cargoAlvo.nome}`
        : ROTULO_DO_FOCO[pdi.foco],
    );
  if (pdi.gestorResponsavel)
    partes.push(`Gestor: ${pdi.gestorResponsavel.nome}`);
  if (pdi.modeloOrigem)
    partes.push(`criado do modelo ${pdi.modeloOrigem.nome}`);
  return partes;
}

function CartaoDoAtual({
  pdi,
  hoje,
  navegar,
}: {
  readonly pdi: ResumoDoPdi & { readonly pausaMotivo: string | null };
  readonly hoje: string;
  readonly navegar: (endereco: string) => void;
}) {
  const idTitulo = useId();
  const proxima = pdi.proximaConversa;
  return (
    <section className="ficha-ref__cartao pdi-atual" aria-labelledby={idTitulo}>
      <header className="ficha-ref__cartao-cabeca">
        <span className="ficha-ref__cartao-icone" aria-hidden="true">
          <IconeFormacao tamanho={18} />
        </span>
        <span className="ficha-ref__cartao-textos pdi-atual__cabeca">
          <h3 id={idTitulo} className="ficha-ref__cartao-titulo">
            PDI atual
          </h3>
          <span className="pdi-selos">
            <SeloDoEstado estado={pdi.estado} />
            {pdi.alertas.pontoVencido ? (
              <StatusBadge variant="danger">
                {pdi.alertas.pontosVencidos > 1
                  ? plural(
                      pdi.alertas.pontosVencidos,
                      "ponto vencido",
                      "pontos vencidos",
                    )
                  : "Ponto vencido"}
              </StatusBadge>
            ) : null}
            {pdi.alertas.semAcompanhamento ? (
              <StatusBadge variant="warning">Sem acompanhamento</StatusBadge>
            ) : null}
            {pdi.alertas.prazoVencido ? (
              <StatusBadge variant="danger">Prazo do PDI vencido</StatusBadge>
            ) : null}
          </span>
        </span>
        <Button
          type="button"
          variant="secondary"
          className="pdi-atual__abrir"
          onClick={() => navegar(enderecoDoPdi(pdi.id))}
        >
          Abrir PDI
          <IconeAvancar tamanho={14} />
        </Button>
      </header>
      <div className="pdi-atual__corpo">
        <p className="pdi-atual__titulo">{pdi.titulo || "PDI sem título"}</p>
        {linhaDoFoco(pdi).length > 0 ? (
          <p className="pdi-atual__linha">{linhaDoFoco(pdi).join(" · ")}</p>
        ) : null}
        {pdi.estado === "pausado" && pdi.pausaMotivo ? (
          <p className="pdi-atual__pausa">Pausado: {pdi.pausaMotivo}</p>
        ) : null}
        <dl className="pdi-atual__caixa">
          <div className="pdi-atual__bloco">
            <dt>Período</dt>
            <dd>
              <span className="pdi-atual__valor">
                {dataCompleta(pdi.inicio)} → {dataCompleta(pdi.fim)}
              </span>
              {pdi.duracaoMeses ? (
                <span className="pdi-atual__apoio">
                  {plural(pdi.duracaoMeses, "mês", "meses")}
                </span>
              ) : null}
            </dd>
          </div>
          <div className="pdi-atual__bloco">
            <dt>Conversas</dt>
            <dd>
              <span className="pdi-atual__valor">
                {pdi.cadencia ? `${ROTULO_DA_CADENCIA[pdi.cadencia]} · ` : ""}
                {plural(pdi.conversas.total, "conversa", "conversas")}
              </span>
              <span className="pdi-atual__apoio">
                {plural(pdi.conversas.realizadas, "realizada", "realizadas")}
              </span>
            </dd>
          </div>
        </dl>
      </div>
      <footer className="pdi-atual__rodape">
        <AnelDeProgresso
          valor={pdi.progresso}
          tamanho={44}
          espessura={4}
          rotulo="Progresso do PDI"
        />
        <span className="pdi-atual__entregas">
          {pdi.entregaveis.concluidos} de{" "}
          {plural(pdi.entregaveis.total, "entregável", "entregáveis")}
        </span>
        {proxima ? (
          <span
            className={
              proxima.atrasada
                ? "pdi-atual__proxima pdi-atual__proxima--atrasada"
                : "pdi-atual__proxima"
            }
          >
            <IconeTempo tamanho={14} />
            {proxima.atrasada ? "Conversa atrasada: " : "Próxima conversa: "}
            {diaEMes(proxima.data)} · {diaDaSemanaPorExtenso(proxima.data)}
            {proxima.data === hoje ? " (hoje)" : ""}
          </span>
        ) : null}
      </footer>
    </section>
  );
}

function ResumoPorCategoria({
  pdi,
  categorias,
}: {
  readonly pdi: ResumoDoPdi;
  readonly categorias: readonly ResumoDaCategoria[];
}) {
  const idTitulo = useId();
  return (
    <section className="ficha-ref__cartao" aria-labelledby={idTitulo}>
      <header className="ficha-ref__cartao-cabeca">
        <span className="ficha-ref__cartao-textos">
          <h3 id={idTitulo} className="ficha-ref__cartao-titulo">
            Resumo por categoria
          </h3>
          <span className="ficha-ref__cartao-subtitulo">
            <span>
              {plural(pdi.pontos, "ponto", "pontos")} em{" "}
              {plural(pdi.categoriasComPontos, "categoria", "categorias")}
            </span>
            {" · o progresso do ponto é a soma dos pesos concluídos"}
          </span>
        </span>
      </header>
      <ul className="pdi-categorias">
        {categorias.map((c) => (
          <li key={c.id} className="pdi-categorias__item">
            <IconeDaCategoria chave={c.chave} />
            <span className="pdi-categorias__nome">
              <span className="pdi-categorias__titulo">{c.nome}</span>
              <span className="pdi-categorias__apoio">
                {plural(c.pontos, "ponto", "pontos")} ·{" "}
                {c.entregaveisConcluidos} de{" "}
                {plural(c.entregaveisTotal, "entregável", "entregáveis")}
              </span>
            </span>
            {c.prazo ? (
              <span
                className={
                  c.prazo.vencido ? "pdi-prazo pdi-prazo--vencido" : "pdi-prazo"
                }
              >
                {c.prazo.vencido
                  ? `venceu ${diaEMes(c.prazo.data)}`
                  : `até ${diaEMes(c.prazo.data)}`}
              </span>
            ) : (
              <span className="pdi-prazo" />
            )}
            <BarraDeProgresso
              valor={c.progresso}
              rotulo={`Progresso de ${c.nome}`}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

// ---- histórico ---------------------------------------------------------------

function resultadoDoItem(pdi: ResumoDoPdi): {
  principal: string;
  apoio: string | null;
} {
  // P2-11: o arquivado mostra o resultado e, abaixo, quando foi arquivado.
  if (pdi.arquivado && pdi.arquivadoEm)
    return {
      principal: `${pdi.progresso}% · ${pdi.entregaveis.concluidos} de ${plural(pdi.entregaveis.total, "entregável", "entregáveis")}`,
      apoio: `Arquivado em ${dataCompleta(diaDoInstante(pdi.arquivadoEm))}`,
    };
  if (pdi.estado === "rascunho")
    return {
      principal: "—",
      apoio: pdi.pontos > 0 ? plural(pdi.pontos, "ponto", "pontos") : null,
    };
  return {
    principal: `${pdi.progresso}% · ${pdi.entregaveis.concluidos} de ${plural(pdi.entregaveis.total, "entregável", "entregáveis")}`,
    apoio: plural(pdi.pontos, "ponto", "pontos"),
  };
}

function HistoricoDePdis({
  nome,
  historico,
  navegar,
}: {
  readonly nome: string;
  readonly historico: readonly ResumoDoPdi[];
  readonly navegar: (endereco: string) => void;
}) {
  const idTitulo = useId();
  return (
    <section className="ficha-ref__cartao" aria-labelledby={idTitulo}>
      <header className="ficha-ref__cartao-cabeca">
        <span className="ficha-ref__cartao-icone" aria-hidden="true">
          <IconeTempo tamanho={18} />
        </span>
        <span className="ficha-ref__cartao-textos">
          <h3 id={idTitulo} className="ficha-ref__cartao-titulo">
            Histórico de PDIs
          </h3>
          <span className="ficha-ref__cartao-subtitulo">
            Todos os PDIs de {nome}, inclusive os arquivados
          </span>
        </span>
      </header>
      <table className="pdi-historico" aria-labelledby={idTitulo}>
        <thead>
          <tr>
            <th scope="col">PDI</th>
            <th scope="col">Período</th>
            <th scope="col">Resultado</th>
            <th scope="col">Status</th>
            <th scope="col">
              <span className="pdi-so-leitor">Abrir</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {historico.map((pdi) => {
            const titulo = pdi.titulo || "PDI sem título";
            const r = resultadoDoItem(pdi);
            const apoio = [
              pdi.foco ? ROTULO_DO_FOCO[pdi.foco] : null,
              textoDaOrigem(pdi),
            ]
              .filter(Boolean)
              .join(" · ");
            return (
              <tr
                key={pdi.id}
                className="pdi-historico__linha"
                onClick={() => navegar(enderecoDoItem(pdi))}
              >
                <td data-rotulo="PDI">
                  <span className="pdi-historico__titulo">{titulo}</span>
                  {apoio ? (
                    <span className="pdi-historico__apoio">{apoio}</span>
                  ) : null}
                </td>
                <td data-rotulo="Período">
                  {pdi.inicio
                    ? `${dataCompleta(pdi.inicio)} → ${dataCompleta(pdi.fim)}`
                    : "—"}
                </td>
                <td data-rotulo="Resultado">
                  <span className="pdi-historico__titulo pdi-historico__titulo--normal">
                    {r.principal}
                  </span>
                  {r.apoio ? (
                    <span className="pdi-historico__apoio">{r.apoio}</span>
                  ) : null}
                </td>
                <td data-rotulo="Status">
                  <SeloDoEstado estado={pdi.estado} />
                  {pdi.canceladoPorDesligamento ? (
                    <span className="pdi-historico__apoio">
                      Cancelado no desligamento
                    </span>
                  ) : null}
                </td>
                <td className="pdi-historico__acao">
                  <button
                    type="button"
                    className="pdi-icone-botao"
                    aria-label={`Abrir ${titulo}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      navegar(enderecoDoItem(pdi));
                    }}
                  >
                    <IconeAvancar tamanho={16} />
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

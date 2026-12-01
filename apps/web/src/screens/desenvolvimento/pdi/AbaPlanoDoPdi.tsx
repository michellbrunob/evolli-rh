/**
 * T218 — página do PDI › aba Plano: "Sobre este PDI", o quadro de dados, o
 * progresso e a próxima conversa ao lado, e o plano por categoria e ponto.
 *
 * Entregável: a caixa conclui (ou reabre), a seta abre os comentários, o
 * "Pedir ajuste" (texto obrigatório) volta o entregável a pendente e vira
 * comentário. "Para conferir" nasce do Portal do colaborador (futuro); RH e
 * gestor confirmam ou pedem ajuste. Cada ação aparece só quando `acoes` a
 * traz (estado ∩ permissão ∩ só leitura do desligado).
 */
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import type {
  AnexoDoPdi,
  ComentarioDoEntregavel,
  EntregavelDoPdi,
  PdiDetalhe,
  PontoDoPdi,
} from "../../../api/pdiClient";
import { enderecoDoAnexo } from "../../../api/pdiClient";
import { Button } from "../../../components/Button";
import { StatusBadge } from "../../../components/StatusBadge";
import { plural } from "../../../format/plural";
import {
  IconeAviso,
  IconeComentario,
  IconeDescer,
  IconeDocumento,
  IconeEditar,
  IconeEnviar,
  IconeLink,
  IconeMais,
  IconeMaisAcoes,
  IconeRemover,
  IconeTempo,
  IconeVisto,
} from "../../../ui/icones";
import type { ConteudoDoAviso } from "../../../ui/AvisoFlutuante";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../../../ui/DropdownMenu";
import {
  AnelDeProgresso,
  Avatar,
  BarraDeProgresso,
  Dado,
} from "./componentesDoPdi";
import { IconeDaCategoria } from "./EditorDoPlano";
import {
  dataCompleta,
  diaDaSemanaPorExtenso,
  diaDoInstante,
  diaEMes,
  horaDoInstante,
  LIMITES,
  primeiroNome,
  ROTULO_DA_CADENCIA,
  ROTULO_DO_ENTREGAVEL,
  ROTULO_DO_FOCO,
  ROTULO_DO_RESULTADO,
  textoDoPrazo,
  textoDoTamanho,
  VARIANTE_DO_RESULTADO,
} from "./regrasDoPdi";
import type { ServicoDoPdi } from "./servicoDoPdi";
import { TextoFormatado } from "./TextoFormatado";

type Filtro = "todos" | "para_conferir" | "pendentes" | "concluidos";

const ROTULO_DO_FILTRO: Readonly<Record<Filtro, string>> = {
  todos: "Todos",
  para_conferir: "Para conferir",
  pendentes: "Pendentes",
  concluidos: "Concluídos",
};

function passaNoFiltro(e: EntregavelDoPdi, f: Filtro): boolean {
  if (f === "todos") return true;
  if (f === "para_conferir") return e.estado === "para_conferir";
  if (f === "pendentes") return e.estado === "pendente";
  return e.estado === "concluido";
}

export interface AbaPlanoProps {
  readonly pdi: PdiDetalhe;
  readonly servico: ServicoDoPdi;
  readonly hoje: string;
  readonly onAtualizar: (pdi: PdiDetalhe) => void;
  readonly onAviso: (aviso: Omit<ConteudoDoAviso, "id">) => void;
  readonly onAnexar: (ponto: PontoDoPdi) => void;
  readonly onRemoverAnexo: (anexo: AnexoDoPdi) => void;
  readonly onEditarPlano: () => void;
  readonly onExcluirPonto: (ponto: PontoDoPdi) => void;
  readonly onEditarDados: () => void;
}

export function AbaPlanoDoPdi(props: AbaPlanoProps) {
  const { pdi, hoje } = props;
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [recolhidas, setRecolhidas] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const alternar = (id: string) =>
    setRecolhidas((r) => {
      const n = new Set(r);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const todos = pdi.categorias.flatMap((c) =>
    c.pontos.flatMap((p) => p.entregaveis),
  );
  const conta = (f: Filtro) => todos.filter((e) => passaNoFiltro(e, f)).length;
  const comPontos = pdi.categorias.filter((c) => c.pontos.length > 0);
  const encerrado = pdi.estado === "concluido" || pdi.estado === "cancelado";

  return (
    <div className="pdi-aba-plano">
      <div className="pdi-aba-plano__topo">
        <div className="pdi-aba-plano__principal">
          <SobreOPdi {...props} />
          <QuadroDeDados pdi={pdi} />
        </div>
        <aside className="pdi-aba-plano__lateral" aria-label="Resumo do PDI">
          <CartaoDeProgresso pdi={pdi} />
          {pdi.resultado ? (
            <CartaoDeResultado pdi={pdi} />
          ) : pdi.proximaConversa ? (
            <CartaoDaProximaConversa pdi={pdi} hoje={hoje} />
          ) : null}
        </aside>
      </div>

      <section className="pdi-plano-pagina" aria-labelledby="pdi-plano-titulo">
        <header className="pdi-plano-pagina__cabeca">
          <span>
            <h2 id="pdi-plano-titulo" className="pdi-secao-titulo">
              Plano
            </h2>
            <span className="pdi-secao-apoio">
              {plural(pdi.pontos, "ponto", "pontos")} em{" "}
              {plural(comPontos.length, "categoria", "categorias")} ·{" "}
              {plural(todos.length, "entregável", "entregáveis")}
            </span>
          </span>
          <div
            className="pdi-segmentos pdi-segmentos--compacto"
            role="group"
            aria-label="Filtrar entregáveis"
          >
            {(Object.keys(ROTULO_DO_FILTRO) as Filtro[]).map((f) => (
              <button
                key={f}
                type="button"
                className={
                  filtro === f
                    ? "pdi-segmento pdi-segmento--marcado"
                    : "pdi-segmento"
                }
                aria-pressed={filtro === f}
                onClick={() => setFiltro(f)}
              >
                {ROTULO_DO_FILTRO[f]}
                <span className="pdi-segmento__qtd">{conta(f)}</span>
              </button>
            ))}
          </div>
        </header>
        {comPontos.length === 0 ? (
          <p className="pdi-vazio">
            O plano ainda não tem pontos.
            {pdi.acoes.includes("editar_plano") ? (
              <>
                {" "}
                <button
                  type="button"
                  className="pdi-link"
                  onClick={props.onEditarPlano}
                >
                  Montar o plano
                </button>
              </>
            ) : null}
          </p>
        ) : (
          comPontos.map((c) => (
            <section key={c.id} className="pdi-cat-pagina" aria-label={c.nome}>
              <header className="pdi-cat-pagina__cabeca">
                <button
                  type="button"
                  className="pdi-cat-pagina__alternar"
                  aria-expanded={!recolhidas.has(c.id)}
                  aria-controls={`pdi-cat-${c.id}`}
                  onClick={() => alternar(c.id)}
                >
                  <span className="pdi-cat-pagina__seta" aria-hidden="true">
                    <IconeDescer tamanho={14} />
                  </span>
                  <IconeDaCategoria chave={c.chave} />
                  <span className="pdi-cat__textos">
                    <span className="pdi-cat__nome">{c.nome}</span>
                    <span className="pdi-cat__resumo">
                      {plural(c.pontos.length, "ponto", "pontos")} ·{" "}
                      {c.pontos.reduce(
                        (t, p) => t + p.entregaveisConcluidos,
                        0,
                      )}{" "}
                      de{" "}
                      {plural(
                        c.pontos.reduce((t, p) => t + p.entregaveisTotal, 0),
                        "entregável concluído",
                        "entregáveis concluídos",
                      )}
                    </span>
                  </span>
                </button>
                <BarraDeProgresso
                  valor={c.progresso}
                  rotulo={`Progresso de ${c.nome}`}
                  largura={64}
                />
              </header>
              <div
                id={`pdi-cat-${c.id}`}
                className="pdi-cat-pagina__corpo"
                hidden={recolhidas.has(c.id)}
              >
                {c.pontos.map((p) => (
                  <CartaoDoPontoNaPagina
                    key={p.id}
                    {...props}
                    ponto={p}
                    filtro={filtro}
                    encerrado={encerrado}
                  />
                ))}
              </div>
            </section>
          ))
        )}
      </section>
    </div>
  );
}

function SobreOPdi({ pdi, onEditarDados }: AbaPlanoProps) {
  return (
    <section className="pdi-cartao" aria-labelledby="pdi-sobre-titulo">
      <header className="pdi-cartao__cabeca">
        <span className="pdi-cartao__icone" aria-hidden="true">
          <IconeDocumento tamanho={16} />
        </span>
        <h2 id="pdi-sobre-titulo" className="pdi-cartao__titulo">
          Sobre este PDI
        </h2>
        <span className="pdi-cartao__apoio">
          {pdi.criadoPor ? `Escrito por ${pdi.criadoPor}` : ""}
          {pdi.criadoEm
            ? ` · criado em ${diaEMes(diaDoInstante(pdi.criadoEm))}`
            : ""}
        </span>
        {pdi.acoes.includes("editar_dados") ? (
          <button
            type="button"
            className="pdi-icone-botao"
            aria-label="Editar os dados do PDI"
            onClick={onEditarDados}
          >
            <IconeEditar tamanho={14} />
          </button>
        ) : null}
      </header>
      <TextoFormatado
        texto={pdi.descricao}
        vazio="Sem descrição. O contexto e os combinados podem ficar aqui."
      />
    </section>
  );
}

function QuadroDeDados({ pdi }: { readonly pdi: PdiDetalhe }) {
  const realizadas = pdi.conversas.filter(
    (c) => c.situacao === "realizada",
  ).length;
  return (
    <dl className="pdi-cartao pdi-quadro">
      <Dado rotulo="Gestor responsável">
        {pdi.gestorResponsavel ? (
          <span className="pdi-com-avatar">
            <Avatar nome={pdi.gestorResponsavel.nome} tamanho="sm" />
            {pdi.gestorResponsavel.nome}
          </span>
        ) : (
          "Sem gestor responsável"
        )}
      </Dado>
      <Dado
        rotulo="Período"
        apoio={
          pdi.duracaoMeses
            ? plural(pdi.duracaoMeses, "mês", "meses")
            : undefined
        }
      >
        {pdi.inicio
          ? `${dataCompleta(pdi.inicio)} → ${dataCompleta(pdi.fim)}`
          : "—"}
      </Dado>
      <Dado
        rotulo="Foco"
        apoio={pdi.cargoAlvo ? `Cargo-alvo: ${pdi.cargoAlvo.nome}` : undefined}
      >
        {pdi.foco ? ROTULO_DO_FOCO[pdi.foco] : "—"}
      </Dado>
      <Dado rotulo="Origem">
        {pdi.copiaDe
          ? `Cópia de “${pdi.copiaDe.titulo?.trim() || "PDI sem título"}”`
          : pdi.modeloOrigem
            ? `Modelo ${pdi.modeloOrigem.nome}`
            : pdi.pdiAnteriorId
              ? "Próximo PDI do anterior"
              : "Do zero"}
      </Dado>
      <Dado rotulo="Conversas">
        {pdi.cadencia ? `${ROTULO_DA_CADENCIA[pdi.cadencia]} · ` : ""}
        {realizadas} de {pdi.conversas.length}{" "}
        {pdi.conversas.length === 1 ? "feita" : "feitas"}
      </Dado>
      <Dado
        rotulo="Criado por"
        apoio={dataCompleta(diaDoInstante(pdi.criadoEm))}
      >
        {pdi.criadoPor ?? "—"}
      </Dado>
    </dl>
  );
}

function CartaoDeProgresso({ pdi }: { readonly pdi: PdiDetalhe }) {
  const encerrado = pdi.estado === "concluido" || pdi.estado === "cancelado";
  const e = pdi.entregaveis;
  return (
    <section className="pdi-cartao pdi-progresso" aria-label="Progresso do PDI">
      <div className="pdi-progresso__topo">
        <AnelDeProgresso
          valor={pdi.progresso}
          tamanho={56}
          rotulo="Progresso do PDI"
        />
        <span className="pdi-progresso__textos">
          <span className="pdi-cartao__apoio">Progresso do PDI</span>
          <strong>
            {e.concluidos} de {plural(e.total, "entregável", "entregáveis")}
          </strong>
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
        </span>
      </div>
      <dl className="pdi-progresso__contagens">
        <div>
          <dt>
            <span className="pdi-ponto pdi-ponto--sucesso" aria-hidden="true" />
            Concluídos
          </dt>
          <dd>{e.concluidos}</dd>
        </div>
        <div>
          <dt>
            <span className="pdi-ponto pdi-ponto--atencao" aria-hidden="true" />
            Para conferir
          </dt>
          <dd>{e.paraConferir}</dd>
        </div>
        <div>
          <dt>
            <span className="pdi-ponto pdi-ponto--neutro" aria-hidden="true" />
            {encerrado ? "Não entregues" : "Pendentes"}
          </dt>
          <dd>{encerrado ? e.naoEntregues + e.pendentes : e.pendentes}</dd>
        </div>
      </dl>
    </section>
  );
}

function CartaoDaProximaConversa({
  pdi,
  hoje,
}: {
  readonly pdi: PdiDetalhe;
  readonly hoje: string;
}) {
  const p = pdi.proximaConversa!;
  return (
    <section className="pdi-cartao pdi-proxima" aria-label="Próxima conversa">
      <header className="pdi-proxima__cabeca">
        <span className="pdi-cartao__titulo">Próxima conversa</span>
        <span className="pdi-cartao__apoio">
          {p.numero}ª de {p.total}
        </span>
      </header>
      <p className="pdi-proxima__data">
        <strong>{diaEMes(p.data)}</strong> {diaDaSemanaPorExtenso(p.data)}
        {p.data === hoje ? " · hoje" : ""}
      </p>
      {p.atrasada ? (
        <StatusBadge variant="warning">
          Atrasada há {plural(p.diasDeAtraso, "dia", "dias")}
        </StatusBadge>
      ) : null}
      <p className="pdi-cartao__apoio">
        {pdi.gestorResponsavel
          ? `Com ${pdi.gestorResponsavel.nome}`
          : "Gestor a definir"}
      </p>
      <span className="pdi-proxima__marcas" aria-hidden="true">
        {Array.from({ length: p.total }, (_, i) => (
          <span
            key={i}
            className={
              i < p.numero - 1
                ? "pdi-proxima__marca pdi-proxima__marca--feita"
                : i === p.numero - 1
                  ? "pdi-proxima__marca pdi-proxima__marca--atual"
                  : "pdi-proxima__marca"
            }
          />
        ))}
      </span>
    </section>
  );
}

function CartaoDeResultado({ pdi }: { readonly pdi: PdiDetalhe }) {
  const r = pdi.resultado!;
  return (
    <section className="pdi-cartao pdi-resultado" aria-label="Resultado">
      <header className="pdi-proxima__cabeca">
        <span className="pdi-cartao__titulo">Resultado</span>
        <span className="pdi-cartao__apoio">
          {plural(r.totalPontos, "ponto", "pontos")}
        </span>
      </header>
      <p className="pdi-proxima__data">
        <strong>
          {r.atingidos} de {r.totalPontos}
        </strong>{" "}
        {r.totalPontos === 1 ? "ponto atingido" : "pontos atingidos"}
      </p>
      <dl className="pdi-progresso__contagens">
        <div>
          <dt>
            <span className="pdi-ponto pdi-ponto--sucesso" aria-hidden="true" />
            Atingidos
          </dt>
          <dd>{r.atingidos}</dd>
        </div>
        <div>
          <dt>
            <span className="pdi-ponto pdi-ponto--atencao" aria-hidden="true" />
            Parciais
          </dt>
          <dd>{r.parciais}</dd>
        </div>
        <div>
          <dt>
            <span className="pdi-ponto pdi-ponto--perigo" aria-hidden="true" />
            Não atingidos
          </dt>
          <dd>{r.naoAtingidos}</dd>
        </div>
        <div>
          <dt>Entregáveis não entregues</dt>
          <dd>{r.naoEntregues}</dd>
        </div>
      </dl>
    </section>
  );
}

function CartaoDoPontoNaPagina({
  pdi,
  ponto,
  filtro,
  encerrado,
  servico,
  onAtualizar,
  onAviso,
  onAnexar,
  onRemoverAnexo,
  onEditarPlano,
  onExcluirPonto,
}: AbaPlanoProps & {
  readonly ponto: PontoDoPdi;
  readonly filtro: Filtro;
  readonly encerrado: boolean;
}) {
  const visiveis = ponto.entregaveis.filter((e) => passaNoFiltro(e, filtro));
  // P2-11: no PDI encerrado, o prazo fica neutro ("Até dd/mm/aaaa"); P3-08:
  // no pausado também (os prazos param).
  const prazoNeutro = encerrado || pdi.estado === "pausado";
  const prazoTexto = prazoNeutro ? null : textoDoPrazo(ponto.situacaoPrazo);
  const podeAnexar = pdi.acoes.includes("anexar");
  const podeEditar = pdi.acoes.includes("editar_plano");
  if (filtro !== "todos" && visiveis.length === 0) return null;
  return (
    <article
      className="pdi-ponto-plano"
      aria-label={`Ponto ${ponto.numero}: ${ponto.titulo}`}
    >
      <header className="pdi-ponto__cabeca">
        <span className="pdi-numero" aria-hidden="true">
          {ponto.numero}
        </span>
        <span className="pdi-ponto__textos">
          <span className="pdi-ponto__titulo">{ponto.titulo}</span>
          <span className="pdi-ponto__meta">
            <span
              className={
                !prazoNeutro && ponto.situacaoPrazo.estado === "vencido"
                  ? "pdi-prazo pdi-prazo--vencido"
                  : "pdi-prazo"
              }
            >
              <IconeTempo tamanho={13} />
              {ponto.prazo ? `Até ${dataCompleta(ponto.prazo)}` : "Sem prazo"}
              {prazoTexto ? ` · ${prazoTexto}` : ""}
            </span>
            <span>
              · {plural(ponto.entregaveisTotal, "entregável", "entregáveis")}
            </span>
            {ponto.resultado ? (
              <StatusBadge variant={VARIANTE_DO_RESULTADO[ponto.resultado]}>
                {ROTULO_DO_RESULTADO[ponto.resultado]}
              </StatusBadge>
            ) : null}
          </span>
          {ponto.descricao ? (
            <TextoFormatado
              texto={ponto.descricao}
              className="pdi-ponto__descricao"
            />
          ) : null}
          {ponto.anexos.length > 0 || podeAnexar ? (
            <span className="pdi-anexos">
              {ponto.anexos.map((a) => (
                <ChipDoAnexo
                  key={a.id}
                  pdiId={pdi.id}
                  anexo={a}
                  podeBaixar={pdi.permissoes.baixarAnexos}
                  {...(podeAnexar
                    ? { onRemover: () => onRemoverAnexo(a) }
                    : {})}
                />
              ))}
              {podeAnexar ? (
                <button
                  type="button"
                  className="pdi-link"
                  onClick={() => onAnexar(ponto)}
                >
                  <IconeMais tamanho={12} />
                  Anexar
                </button>
              ) : null}
            </span>
          ) : null}
        </span>
        <span className="pdi-ponto__lado">
          <span className="pdi-ponto__progresso">
            <span className="pdi-cartao__apoio">
              {ponto.entregaveisConcluidos} de {ponto.entregaveisTotal}{" "}
              {ponto.entregaveisTotal === 1 ? "concluído" : "concluídos"}
            </span>
            <BarraDeProgresso
              valor={ponto.progresso}
              rotulo={`Progresso do ponto ${ponto.numero}`}
              largura={56}
            />
          </span>
          {podeEditar || podeAnexar ? (
            // Revisão T222 (menus, item 9): as ações do ponto num ⋯.
            <span className="pdi-ponto__acoes">
              <DropdownMenu>
                <DropdownMenuTrigger
                  className="pdi-icone-botao"
                  aria-label={`Ações do ponto ${ponto.titulo}`}
                >
                  <IconeMaisAcoes tamanho={16} />
                </DropdownMenuTrigger>
                <DropdownMenuContent className="desenvolvimento__menu">
                  {podeAnexar ? (
                    <DropdownMenuItem
                      icone={<IconeLink tamanho={16} />}
                      onSelect={() => onAnexar(ponto)}
                    >
                      Anexar arquivo ou link
                    </DropdownMenuItem>
                  ) : null}
                  {podeEditar ? (
                    <>
                      <DropdownMenuItem
                        icone={<IconeEditar tamanho={16} />}
                        onSelect={onEditarPlano}
                      >
                        Editar no plano
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        className="desenvolvimento__menu-perigo"
                        icone={<IconeRemover tamanho={16} />}
                        onSelect={() => onExcluirPonto(ponto)}
                      >
                        Excluir ponto
                      </DropdownMenuItem>
                    </>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            </span>
          ) : null}
        </span>
      </header>
      <ul className="pdi-entregaveis">
        {visiveis.map((e) => (
          <LinhaDoEntregavel
            key={e.id}
            pdi={pdi}
            entregavel={e}
            encerrado={encerrado}
            servico={servico}
            onAtualizar={onAtualizar}
            onAviso={onAviso}
            {...(pdi.acoes.includes("anexar")
              ? { onAnexar: () => onAnexar(ponto) }
              : {})}
          />
        ))}
      </ul>
    </article>
  );
}

export function ChipDoAnexo({
  pdiId,
  anexo,
  podeBaixar,
  onRemover,
}: {
  readonly pdiId: string;
  readonly anexo: AnexoDoPdi;
  readonly podeBaixar: boolean;
  readonly onRemover?: () => void;
}) {
  const href =
    anexo.tipo === "link"
      ? anexo.url
      : podeBaixar
        ? enderecoDoAnexo(pdiId, anexo.id)
        : null;
  const conteudo = (
    <>
      {anexo.tipo === "link" ? (
        <IconeLink tamanho={13} />
      ) : (
        <IconeDocumento tamanho={13} />
      )}
      <span className="pdi-chip-anexo__nome">{anexo.nome}</span>
      {anexo.tamanhoBytes ? (
        <span className="pdi-chip-anexo__apoio">
          {textoDoTamanho(anexo.tamanhoBytes)}
        </span>
      ) : null}
    </>
  );
  return (
    <span className="pdi-chip-anexo">
      {href ? (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="pdi-chip-anexo__abrir"
        >
          {conteudo}
        </a>
      ) : (
        <span className="pdi-chip-anexo__abrir">{conteudo}</span>
      )}
      {onRemover ? (
        <button
          type="button"
          className="pdi-chip-anexo__remover"
          aria-label={`Remover ${anexo.nome}`}
          onClick={onRemover}
        >
          <IconeRemover tamanho={12} />
        </button>
      ) : null}
    </span>
  );
}

function textoDoEstado(e: EntregavelDoPdi, pdi?: PdiDetalhe): string {
  // P2-11: o que ficou sem entrega segue para o próximo PDI, quando houve.
  if (e.estado === "nao_entregue")
    return pdi?.proximoPdiId
      ? "Não entregue · vai para o próximo PDI"
      : "Não entregue";
  if (e.estado === "concluido") {
    const dia = diaDoInstante(e.concluidoEm);
    return `Concluído${dia ? ` em ${diaEMes(dia)}` : ""}${e.concluidoPor ? ` por ${e.concluidoPor}` : ""}`;
  }
  // P1-14: o pendente que voltou por um pedido de ajuste diz quando.
  const ajuste =
    e.estado === "pendente" ? diaDoInstante(e.ajustePedidoEm) : null;
  if (ajuste) return `Ajuste pedido em ${diaEMes(ajuste)}`;
  return ROTULO_DO_ENTREGAVEL[e.estado];
}

function LinhaDoEntregavel({
  pdi,
  entregavel: e,
  encerrado,
  servico,
  onAtualizar,
  onAviso,
  onAnexar,
}: {
  readonly pdi: PdiDetalhe;
  readonly entregavel: EntregavelDoPdi;
  readonly encerrado: boolean;
  readonly servico: ServicoDoPdi;
  readonly onAtualizar: (pdi: PdiDetalhe) => void;
  readonly onAviso: (aviso: Omit<ConteudoDoAviso, "id">) => void;
  /** Anexo pela caixa de comentário: vai para o ponto do entregável. */
  readonly onAnexar?: () => void;
}) {
  const id = useId();
  const [aberto, setAberto] = useState(false);
  const caixaRef = useRef<HTMLInputElement | null>(null);
  const [comentarios, setComentarios] = useState<
    ComentarioDoEntregavel[] | null
  >(null);
  const [falhaComentarios, setFalhaComentarios] = useState(false);
  const [texto, setTexto] = useState("");
  const [ajuste, setAjuste] = useState<string | null>(null);
  const [erroAjuste, setErroAjuste] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const conduz = pdi.acoes.includes("conduzir");
  const comenta = pdi.acoes.includes("comentar");
  const pessoa = primeiroNome(pdi.colaborador.nome);

  useEffect(() => {
    if (!aberto || comentarios !== null) return;
    let vivo = true;
    servico
      .comentariosDoEntregavel(pdi.id, e.id)
      .then((c) => vivo && setComentarios(c))
      .catch(() => vivo && setFalhaComentarios(true));
    return () => {
      vivo = false;
    };
  }, [aberto, comentarios, servico, pdi.id, e.id]);

  const executar = async (acao: () => Promise<void>, falha: string) => {
    setOcupado(true);
    try {
      await acao();
    } catch {
      onAviso({ titulo: falha, tom: "erro" });
    } finally {
      setOcupado(false);
    }
  };

  const mudar = (acao: "concluir" | "reabrir") =>
    executar(
      async () => {
        const r = await servico.mudarEntregavel(pdi.id, e.id, acao);
        onAtualizar(r);
        onAviso({
          titulo:
            acao === "concluir"
              ? "Entregável concluído"
              : "Entregável reaberto",
        });
      },
      acao === "concluir"
        ? "Não foi possível concluir o entregável."
        : "Não foi possível reabrir o entregável.",
    );

  const comentar = () => {
    const t = texto.trim();
    if (!t || ocupado) return;
    void executar(async () => {
      const lista = await servico.comentarEntregavel(pdi.id, e.id, t);
      setComentarios(lista);
      setTexto("");
      // P1-07: depois de enviar, o foco continua na caixa.
      caixaRef.current?.focus();
      onAtualizar({
        ...pdi,
        categorias: pdi.categorias.map((c) => ({
          ...c,
          pontos: c.pontos.map((p) => ({
            ...p,
            entregaveis: p.entregaveis.map((x) =>
              x.id === e.id ? { ...x, comentarios: lista.length } : x,
            ),
          })),
        })),
      });
    }, "Não foi possível enviar o comentário.");
  };

  const enviarAjuste = () => {
    const t = (ajuste ?? "").trim();
    if (!t) {
      setErroAjuste("Diga o que precisa ser ajustado.");
      return;
    }
    void executar(async () => {
      const r = await servico.pedirAjuste(pdi.id, e.id, t);
      onAtualizar(r);
      setAjuste(null);
      setComentarios(null);
      onAviso({
        titulo: "Ajuste pedido",
        texto: "O entregável voltou para pendente.",
      });
    }, "Não foi possível pedir o ajuste.");
  };

  const aoTeclar = (ev: KeyboardEvent<HTMLInputElement>) => {
    if (ev.key === "Enter") {
      ev.preventDefault();
      comentar();
    }
  };

  const concluido = e.estado === "concluido";
  const podeMarcar =
    conduz &&
    (e.estado === "pendente" || e.estado === "para_conferir" || concluido);

  return (
    <li
      className={
        concluido
          ? "pdi-entregavel pdi-entregavel--concluido"
          : "pdi-entregavel"
      }
    >
      <div className="pdi-entregavel__linha">
        {podeMarcar ? (
          <input
            type="checkbox"
            className="pdi-entregavel__caixa"
            checked={concluido}
            disabled={ocupado}
            aria-label={
              concluido ? `Reabrir ${e.titulo}` : `Concluir ${e.titulo}`
            }
            onChange={() => void mudar(concluido ? "reabrir" : "concluir")}
          />
        ) : (
          <span
            className={
              concluido
                ? "pdi-entregavel__marca pdi-entregavel__marca--feita"
                : "pdi-entregavel__marca"
            }
            aria-hidden="true"
          >
            {concluido ? <IconeVisto tamanho={12} /> : null}
          </span>
        )}
        <span className="pdi-entregavel__textos">
          <span className="pdi-entregavel__titulo">{e.titulo}</span>
          <span
            className={
              e.estado === "para_conferir" ||
              (e.estado === "pendente" && e.ajustePedidoEm)
                ? "pdi-entregavel__estado pdi-entregavel__estado--conferir"
                : e.estado === "nao_entregue"
                  ? "pdi-entregavel__estado pdi-entregavel__estado--falta"
                  : "pdi-entregavel__estado"
            }
          >
            {textoDoEstado(e, pdi)}
          </span>
          {e.estado === "nao_entregue" && pdi.conclusao ? (
            <span className="pdi-entregavel__marcado">
              {`Marcado${pdi.conclusao.concluidoPor ? ` por ${pdi.conclusao.concluidoPor}` : ""} na conclusão, em ${diaEMes(diaDoInstante(pdi.conclusao.concluidoEm))}`}
            </span>
          ) : null}
        </span>
        {e.comentarios > 0 ? (
          <span
            className="pdi-entregavel__comentarios"
            aria-label={plural(e.comentarios, "comentário", "comentários")}
          >
            <IconeComentario tamanho={13} />
            {e.comentarios}
          </span>
        ) : null}
        <span className="pdi-peso">{e.peso}%</span>
        {(conduz && !encerrado) || onAnexar || comenta ? (
          // Revisão T222 (menus, item 9): as ações do entregável num ⋯.
          <DropdownMenu>
            <DropdownMenuTrigger
              className="pdi-icone-botao"
              aria-label={`Ações do entregável ${e.titulo}`}
            >
              <IconeMaisAcoes tamanho={16} />
            </DropdownMenuTrigger>
            <DropdownMenuContent className="desenvolvimento__menu">
              {conduz && !encerrado && podeMarcar ? (
                <DropdownMenuItem
                  icone={<IconeVisto tamanho={16} />}
                  disabled={ocupado}
                  onSelect={() =>
                    void mudar(concluido ? "reabrir" : "concluir")
                  }
                >
                  {concluido ? "Reabrir" : "Concluir"}
                </DropdownMenuItem>
              ) : null}
              {conduz &&
              !encerrado &&
              (e.estado === "pendente" || e.estado === "para_conferir") ? (
                <DropdownMenuItem
                  icone={<IconeAviso tamanho={16} />}
                  onSelect={() => {
                    setAberto(true);
                    setAjuste("");
                  }}
                >
                  Pedir ajuste
                </DropdownMenuItem>
              ) : null}
              {comenta ? (
                <DropdownMenuItem
                  icone={<IconeComentario tamanho={16} />}
                  onSelect={() => setAberto(true)}
                >
                  Comentar
                </DropdownMenuItem>
              ) : null}
              {onAnexar ? (
                <DropdownMenuItem
                  icone={<IconeLink tamanho={16} />}
                  onSelect={onAnexar}
                >
                  Anexar ao ponto
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
        <button
          type="button"
          className={
            aberto
              ? "pdi-icone-botao pdi-icone-botao--aberto"
              : "pdi-icone-botao"
          }
          aria-expanded={aberto}
          aria-controls={`${id}-detalhe`}
          aria-label={
            aberto
              ? `Fechar os detalhes de ${e.titulo}`
              : `Abrir os detalhes de ${e.titulo}`
          }
          onClick={() => setAberto((a) => !a)}
        >
          <IconeDescer tamanho={14} />
        </button>
      </div>
      {aberto ? (
        <div id={`${id}-detalhe`} className="pdi-entregavel__detalhe">
          <p className="pdi-entregavel__subtitulo">
            Comentários ({comentarios?.length ?? e.comentarios})
          </p>
          {falhaComentarios ? (
            <p className="pdi-erro">
              Não foi possível carregar os comentários.
            </p>
          ) : comentarios === null ? (
            <p className="pdi-ajuda">Carregando os comentários…</p>
          ) : comentarios.length === 0 ? null : (
            <ul className="pdi-comentarios">
              {comentarios.map((c) => (
                <li
                  key={c.id}
                  className={
                    c.pedidoAjuste
                      ? "pdi-comentario pdi-comentario--ajuste"
                      : "pdi-comentario"
                  }
                >
                  <Avatar nome={c.autor ?? "?"} tamanho="sm" />
                  <span className="pdi-comentario__corpo">
                    <span className="pdi-comentario__autor">
                      {c.autor ?? "Conta removida"}
                      <span className="pdi-cartao__apoio">
                        {diaEMes(diaDoInstante(c.criadoEm))} às{" "}
                        {horaDoInstante(c.criadoEm)}
                      </span>
                      {c.pedidoAjuste ? (
                        <StatusBadge variant="warning">
                          Ajuste pedido
                        </StatusBadge>
                      ) : null}
                    </span>
                    <span className="pdi-comentario__texto">{c.texto}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
          {comenta ? (
            <div className="pdi-comentar pdi-comentar--caixa">
              <input
                ref={caixaRef}
                className="pdi-campo"
                value={texto}
                maxLength={LIMITES.comentario}
                placeholder={`Escrever para ${pessoa}`}
                aria-label={`Comentário sobre ${e.titulo}`}
                aria-busy={ocupado || undefined}
                onChange={(ev) => setTexto(ev.target.value)}
                onKeyDown={aoTeclar}
              />
              <button
                type="button"
                className="pdi-icone-botao"
                aria-label="Enviar comentário"
                disabled={ocupado || !texto.trim()}
                onClick={comentar}
              >
                <IconeEnviar tamanho={14} />
              </button>
            </div>
          ) : null}
          {ajuste !== null ? (
            <div className="pdi-ajuste">
              <label htmlFor={`${id}-ajuste`} className="pdi-rotulo">
                O que precisa ser ajustado
              </label>
              <textarea
                id={`${id}-ajuste`}
                className="pdi-campo"
                rows={3}
                value={ajuste}
                maxLength={LIMITES.comentario}
                autoFocus
                aria-invalid={erroAjuste ? true : undefined}
                aria-describedby={`${id}-ajuste-ajuda`}
                onChange={(ev) => {
                  setAjuste(ev.target.value);
                  setErroAjuste(null);
                }}
              />
              <p
                id={`${id}-ajuste-ajuda`}
                className={erroAjuste ? "pdi-erro" : "pdi-ajuda"}
              >
                {erroAjuste ??
                  `${pessoa} recebe o comentário e o entregável volta para pendente.`}
              </p>
              <div className="pdi-acoes-linha">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={ocupado}
                  onClick={() => setAjuste(null)}
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  disabled={ocupado}
                  onClick={enviarAjuste}
                >
                  Pedir ajuste
                </Button>
              </div>
            </div>
          ) : conduz && !encerrado ? (
            <div className="pdi-acoes-linha">
              {concluido ? (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={ocupado}
                  onClick={() => void mudar("reabrir")}
                >
                  Reabrir
                </Button>
              ) : e.estado === "pendente" || e.estado === "para_conferir" ? (
                <>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={ocupado}
                    onClick={() => setAjuste("")}
                  >
                    <IconeAviso tamanho={14} />
                    Pedir ajuste
                  </Button>
                  <Button
                    type="button"
                    variant="primary"
                    disabled={ocupado}
                    onClick={() => void mudar("concluir")}
                  >
                    <IconeVisto tamanho={14} />
                    Marcar como concluído
                  </Button>
                </>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

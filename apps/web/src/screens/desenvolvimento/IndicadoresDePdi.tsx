/**
 * T218 (P2-05) — a página "Indicadores de PDI" (Colaboradores ›
 * Desenvolvimento › Indicadores): abas Visão geral e Eficácia, "Filtrar"
 * (departamento e gestor) e "Exportar" (Excel; o PDF fica para a etapa do
 * PDF, D6). Com poucos PDIs em andamento, mostra só os 4 números e a partir
 * de quando cada leitura aparece. Sem IA: a evolução na avaliação fica como
 * "ainda sem dados".
 */
import { useEffect, useId, useState } from "react";
import { FormActions } from "../../components";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  IconButton,
  Sheet,
  TabsList,
  TabsTrigger,
} from "../../ui";
import {
  IconeAbrir,
  IconeAviso,
  IconeBaixarArquivo,
  IconeComentario,
  IconeDocumento,
  IconeFiltrar,
  IconeInformacao,
  IconeMediaGeral,
  IconeModelo,
  IconePlanilha,
  IconeVisto,
  IconeVoltar,
} from "../../ui/icones";
import { diaCivilDeHoje } from "../../format/data";
import { plural } from "../../format/plural";
import type {
  EstadoDaListaPdi,
  ItemDaListaDePdis,
  ListaDePdisApi,
  OpcaoDaFaceta,
} from "../../api/listaDePdisClient";
import {
  MENSAGEM_EXPORTACAO_NAO_REGISTRADA,
  registrarExportacao,
} from "../../api/exportacoesClient";
import { baixarArquivo } from "../dashboard/exportacao";
import { TIPO_MIME_XLSX, montarXlsx } from "../pessoas/importacao/planilhaXlsx";
import { useAvisar } from "../pesquisas/avisos";
import { DESENVOLVIMENTO_TITULO_ID } from "./ListaDePdis";
import { ROTULO_DO_ESTADO } from "./regrasDeDesenvolvimento";
import type { ServicoDeDesenvolvimento } from "./servicoDeDesenvolvimento";
import type { RotaDeDesenvolvimento } from "./rotasDeDesenvolvimento";
import { Esqueleto } from "../../ui/movimento";

/** A partir de quantos PDIs em andamento as médias por grupo aparecem. */
export const MINIMO_PARA_GRUPOS = 3;

const TODOS_OS_ESTADOS: readonly EstadoDaListaPdi[] = [
  "rascunho",
  "em_andamento",
  "pausado",
  "concluido",
  "cancelado",
  "arquivado",
];

export interface GrupoDoIndicador {
  readonly id: string;
  readonly nome: string;
  readonly pdis: number;
  readonly progressoMedio: number;
  readonly semAcompanhamento: number;
}

export interface Indicadores {
  readonly emAndamento: number;
  readonly ativos: number;
  readonly percentualDoTime: number;
  readonly progressoMedio: number;
  /** % dos PDIs em andamento com conversa prevista que estão em dia. */
  readonly conversasEmDia: number | null;
  readonly comConversas: number;
  readonly paraConferir: number;
  readonly entregaveis: number;
  readonly situacao: Readonly<Record<EstadoDaListaPdi, number>>;
  readonly porGestor: readonly GrupoDoIndicador[];
  readonly gestoresOcultos: number;
  readonly eficacia: {
    readonly concluidos: number;
    readonly pontos: number;
    readonly atingidos: number;
    readonly parciais: number;
    readonly naoAtingidos: number;
    readonly entregaveis: number;
    readonly entregaveisConcluidos: number;
    readonly inicio: string | null;
    readonly fim: string | null;
  };
}

const media = (n: readonly number[]) =>
  n.length ? Math.round(n.reduce((s, x) => s + x, 0) / n.length) : 0;

/** As contas da página (puras: testáveis sem tela). */
export function calcularIndicadores(
  itens: readonly ItemDaListaDePdis[],
  base: ListaDePdisApi["indicadores"],
): Indicadores {
  const vivos = itens.filter((i) => !i.arquivado);
  const emAndamento = vivos.filter((i) => i.estado === "em_andamento");
  const comConversas = emAndamento.filter((i) => i.conversas.total > 0);
  const emDia = comConversas.filter(
    (i) => !i.proximaConversa?.atrasada && !i.alertas.semAcompanhamento,
  );
  const situacao = Object.fromEntries(
    TODOS_OS_ESTADOS.map((e) => [
      e,
      itens.filter((i) => (i.arquivado ? "arquivado" : i.estado) === e).length,
    ]),
  ) as Record<EstadoDaListaPdi, number>;
  const grupos = new Map<string, ItemDaListaDePdis[]>();
  for (const i of emAndamento) {
    const id = i.gestorResponsavel?.id ?? "";
    grupos.set(id, [...(grupos.get(id) ?? []), i]);
  }
  const todosOsGrupos = [...grupos.entries()].map(([id, lista]) => ({
    id,
    nome: lista[0]!.gestorResponsavel?.nome ?? "Sem gestor",
    pdis: lista.length,
    progressoMedio: media(lista.map((i) => i.progresso)),
    semAcompanhamento: lista.filter((i) => i.alertas.semAcompanhamento).length,
  }));
  const porGestor = todosOsGrupos
    .filter((g) => g.pdis >= MINIMO_PARA_GRUPOS)
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const concluidos = itens.filter((i) => i.estado === "concluido");
  const soma = (f: (i: ItemDaListaDePdis) => number) =>
    concluidos.reduce((s, i) => s + f(i), 0);
  const inicios = concluidos.map((i) => i.inicio).filter(Boolean) as string[];
  const terminos = concluidos
    .map((i) => i.terminoEm?.slice(0, 10) ?? i.fim)
    .filter(Boolean) as string[];
  return {
    emAndamento: emAndamento.length,
    ativos: base.ativos,
    percentualDoTime: base.percentualDoTime,
    progressoMedio: media(emAndamento.map((i) => i.progresso)),
    conversasEmDia: comConversas.length
      ? Math.round((emDia.length / comConversas.length) * 100)
      : null,
    comConversas: comConversas.length,
    paraConferir: emAndamento.reduce(
      (s, i) => s + i.entregaveis.paraConferir,
      0,
    ),
    entregaveis: emAndamento.reduce((s, i) => s + i.entregaveis.total, 0),
    situacao,
    porGestor,
    gestoresOcultos: todosOsGrupos.length - porGestor.length,
    eficacia: {
      concluidos: concluidos.length,
      pontos: soma((i) => i.resultado?.totalPontos ?? i.pontos),
      atingidos: soma((i) => i.resultado?.atingidos ?? 0),
      parciais: soma((i) => i.resultado?.parciais ?? 0),
      naoAtingidos: soma((i) => i.resultado?.naoAtingidos ?? 0),
      entregaveis: soma((i) => i.entregaveis.total),
      entregaveisConcluidos: soma((i) => i.entregaveis.concluidos),
      inicio: inicios.sort()[0] ?? null,
      fim: terminos.sort().at(-1) ?? null,
    },
  };
}

const pct = (parte: number, todo: number) =>
  todo > 0 ? Math.round((parte / todo) * 100) : 0;

/** A planilha dos indicadores: uma aba por leitura. */
export function planilhaDosIndicadores(i: Indicadores): Uint8Array {
  return montarXlsx([
    {
      nome: "Visão geral",
      cabecalho: true,
      larguras: [36, 14],
      linhas: [
        ["Indicador", "Valor"],
        ["PDIs em andamento", i.emAndamento],
        ["Pessoas ativas", i.ativos],
        ["% do time com PDI em andamento", i.percentualDoTime],
        ["Progresso médio (%)", i.progressoMedio],
        [
          "Conversas em dia (%)",
          i.conversasEmDia === null ? "—" : i.conversasEmDia,
        ],
        ["Entregáveis para conferir", i.paraConferir],
        ...TODOS_OS_ESTADOS.map((e) => [
          `Situação: ${ROTULO_DO_ESTADO[e]}`,
          i.situacao[e],
        ]),
      ],
    },
    {
      nome: "Por gestor",
      cabecalho: true,
      larguras: [32, 10, 18, 22],
      linhas: [
        ["Gestor", "PDIs", "Progresso médio (%)", "Sem acompanhamento"],
        ...i.porGestor.map((g) => [
          g.nome,
          g.pdis,
          g.progressoMedio,
          g.semAcompanhamento,
        ]),
      ],
    },
    {
      nome: "Eficácia",
      cabecalho: true,
      larguras: [36, 14],
      linhas: [
        ["Indicador", "Valor"],
        ["PDIs concluídos", i.eficacia.concluidos],
        ["Pontos", i.eficacia.pontos],
        ["Pontos atingidos", i.eficacia.atingidos],
        ["Pontos parcialmente atingidos", i.eficacia.parciais],
        ["Pontos não atingidos", i.eficacia.naoAtingidos],
        ["Entregáveis", i.eficacia.entregaveis],
        ["Entregáveis concluídos", i.eficacia.entregaveisConcluidos],
      ],
    },
  ]);
}

type Aba = "geral" | "eficacia";

interface FiltroDosIndicadores {
  readonly departamentoId: string;
  readonly gestorId: string;
}

const SEM_FILTRO: FiltroDosIndicadores = { departamentoId: "", gestorId: "" };

export function IndicadoresDePdi({
  servico,
  onNavegar,
}: {
  readonly servico: ServicoDeDesenvolvimento;
  readonly onNavegar: (rota: RotaDeDesenvolvimento) => void;
}) {
  const base = useId();
  const avisar = useAvisar();
  const [aba, setAba] = useState<Aba>("geral");
  const [filtro, setFiltro] = useState<FiltroDosIndicadores>(SEM_FILTRO);
  const [dados, setDados] = useState<{
    itens: ItemDaListaDePdis[];
    primeira: ListaDePdisApi;
    categorias: readonly OpcaoDaFaceta[];
  } | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [versao, setVersao] = useState(0);

  useEffect(() => {
    let vivo = true;
    setFalhou(false);
    const consulta = {
      ...(filtro.gestorId ? { gestorId: [filtro.gestorId] } : {}),
      ...(filtro.departamentoId
        ? { departamentoId: [filtro.departamentoId] }
        : {}),
    };
    (async () => {
      const itens: ItemDaListaDePdis[] = [];
      let primeira: ListaDePdisApi | null = null;
      for (let pagina = 1; pagina <= 50; pagina += 1) {
        const r = await servico.listarPdis({
          ...consulta,
          estado: TODOS_OS_ESTADOS,
          pagina,
          tamanhoPagina: 100,
        });
        primeira ??= r;
        itens.push(...r.itens);
        if (itens.length >= r.total || r.itens.length === 0) break;
      }
      const ativos = await servico.listarPdis({
        ...consulta,
        estado: ["em_andamento"],
        pagina: 1,
        tamanhoPagina: 1,
      });
      return {
        itens,
        primeira: primeira!,
        categorias: ativos.facetas.categorias,
      };
    })()
      .then((d) => {
        if (vivo) setDados(d);
      })
      .catch(() => {
        if (vivo) setFalhou(true);
      });
    return () => {
      vivo = false;
    };
  }, [servico, filtro, versao]);

  const ind = dados
    ? calcularIndicadores(dados.itens, dados.primeira.indicadores)
    : null;
  const idAba = (a: Aba) => `${base}-aba-${a}`;
  const idPainel = (a: Aba) => `${base}-painel-${a}`;

  return (
    <div className="desenvolvimento pdi-pagina-indicadores">
      <header className="desenvolvimento__cabecalho">
        <div className="pdi-indicadores__titulos">
          <IconButton
            label="Voltar à lista de PDIs"
            icon={<IconeVoltar tamanho={18} />}
            onClick={() => onNavegar({ tela: "lista" })}
          />
          <div className="desenvolvimento__titulos">
            <h1
              id={DESENVOLVIMENTO_TITULO_ID}
              className="desenvolvimento__titulo"
              tabIndex={-1}
            >
              Indicadores de PDI
            </h1>
            <p className="desenvolvimento__subtitulo">
              Cobertura, ritmo das conversas, entregas e resultados dos PDIs.
            </p>
          </div>
        </div>
        <div className="desenvolvimento__acoes-topo">
          <FiltroDosIndicadoresBotao
            filtro={filtro}
            opcoes={dados?.primeira.facetas ?? null}
            onAplicar={setFiltro}
          />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button disabled={!ind}>
                <IconeBaixarArquivo tamanho={16} />
                Exportar
                <IconeAbrir tamanho={12} />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent className="desenvolvimento__menu">
              <DropdownMenuItem
                icone={<IconePlanilha tamanho={16} />}
                onSelect={() => {
                  if (!ind) return;
                  void (async () => {
                    // T242 (R-227): registrado na trilha antes de sair.
                    try {
                      await registrarExportacao("indicadores_de_pdi");
                    } catch {
                      avisar(MENSAGEM_EXPORTACAO_NAO_REGISTRADA, {
                        tom: "erro",
                      });
                      return;
                    }
                    baixarArquivo(
                      planilhaDosIndicadores(ind),
                      `indicadores-de-pdi-${diaCivilDeHoje()}.xlsx`,
                      TIPO_MIME_XLSX,
                    );
                    avisar("Planilha dos indicadores gerada.");
                  })();
                }}
              >
                <span className="desenvolvimento__menu-texto">
                  <span>Dados em Excel</span>
                  <span className="desenvolvimento__suave">
                    Uma aba por leitura, com os números de cada grupo
                  </span>
                </span>
              </DropdownMenuItem>
              <DropdownMenuItem
                icone={<IconeDocumento tamanho={16} />}
                disabled
              >
                <span className="desenvolvimento__menu-texto">
                  <span>Relatório em PDF</span>
                  <span className="desenvolvimento__suave">
                    Chega numa próxima etapa do Evolli
                  </span>
                </span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <p className="desenvolvimento__menu-nota">
                <IconeInformacao tamanho={12} />
                Usa os filtros desta tela
              </p>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      <TabsList label="Leituras dos indicadores" className="pdi-abas">
        {(
          [
            ["geral", "Visão geral"],
            ["eficacia", "Eficácia"],
          ] as const
        ).map(([a, rotulo]) => (
          <TabsTrigger
            key={a}
            id={idAba(a)}
            selected={aba === a}
            controls={idPainel(a)}
            className="pdi-aba"
            onClick={() => setAba(a)}
          >
            {rotulo}
          </TabsTrigger>
        ))}
      </TabsList>

      <div
        id={idPainel(aba)}
        role="tabpanel"
        aria-labelledby={idAba(aba)}
        className="pdi-indicadores__painel"
      >
        {falhou ? (
          <div className="desenvolvimento__caixa-erro" role="alert">
            <p>Não foi possível carregar os indicadores.</p>
            <Button onClick={() => setVersao((v) => v + 1)}>
              Tentar novamente
            </Button>
          </div>
        ) : !ind || !dados ? (
          <Esqueleto rotulo="Carregando os indicadores…" linhas={3} compacto />
        ) : aba === "geral" ? (
          <VisaoGeral
            ind={ind}
            itens={dados.itens}
            categorias={dados.categorias}
            onAbrir={(id) => onNavegar({ tela: "pdi", id })}
            onLista={() => onNavegar({ tela: "lista" })}
          />
        ) : (
          <Eficacia ind={ind} />
        )}
      </div>
    </div>
  );
}

function Numero({
  icone,
  rotulo,
  valor,
  sufixo,
  nota,
}: {
  readonly icone: React.ReactNode;
  readonly rotulo: string;
  readonly valor: string;
  readonly sufixo?: string;
  readonly nota: string;
}) {
  return (
    <div className="desenvolvimento__indicador">
      <span className="desenvolvimento__indicador-rotulo">
        {icone}
        {rotulo}
      </span>
      <span className="desenvolvimento__indicador-valor">
        {valor}
        {sufixo ? (
          <span className="desenvolvimento__indicador-sufixo">{sufixo}</span>
        ) : null}
      </span>
      <span className="desenvolvimento__suave">{nota}</span>
    </div>
  );
}

function Barra({
  rotulo,
  valor,
  total,
}: {
  readonly rotulo: string;
  readonly valor: number;
  readonly total: number;
}) {
  const p = pct(valor, total);
  return (
    <li className="pdi-indicadores__barra">
      <span className="pdi-indicadores__barra-rotulo">{rotulo}</span>
      <span
        className="desenvolvimento__barra-progresso"
        role="img"
        aria-label={`${rotulo}: ${valor} de ${total} (${p}%)`}
      >
        <span style={{ width: `${p}%` }} />
      </span>
      <span className="pdi-indicadores__barra-valor">{valor}</span>
    </li>
  );
}

function VisaoGeral({
  ind,
  itens,
  categorias,
  onAbrir,
  onLista,
}: {
  readonly ind: Indicadores;
  readonly itens: readonly ItemDaListaDePdis[];
  readonly categorias: readonly OpcaoDaFaceta[];
  readonly onAbrir: (id: string) => void;
  readonly onLista: () => void;
}) {
  const poucos = ind.emAndamento < MINIMO_PARA_GRUPOS;
  const faltam = MINIMO_PARA_GRUPOS - ind.emAndamento;
  const emAndamento = itens.filter(
    (i) => i.estado === "em_andamento" && !i.arquivado,
  );
  return (
    <>
      <section className="desenvolvimento__indicadores" aria-label="Números">
        <Numero
          icone={<IconeModelo tamanho={16} />}
          rotulo="PDIs em andamento"
          valor={String(ind.emAndamento)}
          sufixo={`de ${plural(ind.ativos, "ativo", "ativos")}`}
          nota={
            ind.emAndamento === 0
              ? "Nenhum PDI em andamento ainda"
              : `${ind.percentualDoTime}% do time tem um PDI em andamento`
          }
        />
        <Numero
          icone={<IconeMediaGeral tamanho={16} />}
          rotulo="Progresso médio"
          valor={`${ind.progressoMedio}%`}
          nota={`Média de ${plural(ind.emAndamento, "PDI", "PDIs")} em andamento`}
        />
        <Numero
          icone={<IconeComentario tamanho={16} />}
          rotulo="Conversas em dia"
          valor={ind.conversasEmDia === null ? "—" : `${ind.conversasEmDia}%`}
          nota={
            ind.conversasEmDia === null
              ? "Nenhuma conversa prevista ainda"
              : `Dos ${plural(ind.comConversas, "PDI com conversas", "PDIs com conversas")}`
          }
        />
        <Numero
          icone={<IconeAviso tamanho={16} />}
          rotulo="Entregáveis para conferir"
          valor={String(ind.paraConferir)}
          nota={`De ${plural(ind.entregaveis, "entregável", "entregáveis")}`}
        />
      </section>

      {poucos ? (
        <div className="pdi-indicadores__colunas">
          <section
            className="pdi-cartao pdi-indicadores__poucos"
            aria-labelledby="pdi-indicadores-poucos"
          >
            <h2 id="pdi-indicadores-poucos" className="pdi-cartao__titulo">
              Ainda há poucos dados
            </h2>
            <p className="desenvolvimento__suave">
              {`Com menos de ${MINIMO_PARA_GRUPOS} PDIs em andamento, médias por gestor ou categoria apontariam pessoas. As leituras aparecem conforme os PDIs avançam.`}
            </p>
            <ul className="pdi-indicadores__marcos">
              <li data-feito="">
                <IconeVisto tamanho={14} />
                <span>
                  <strong>Números do topo</strong>
                  <span className="desenvolvimento__suave">Já aparecem.</span>
                </span>
              </li>
              <li>
                <span className="pdi-indicadores__marco-vazio" />
                <span>
                  <strong>Cobertura, situação e categorias</strong>
                  <span className="desenvolvimento__suave">
                    {`A partir de ${MINIMO_PARA_GRUPOS} PDIs em andamento. ${faltam === 1 ? "Falta 1" : `Faltam ${faltam}`}.`}
                  </span>
                </span>
              </li>
              <li>
                <span className="pdi-indicadores__marco-vazio" />
                <span>
                  <strong>Ritmo por gestor</strong>
                  <span className="desenvolvimento__suave">
                    {`Com ${MINIMO_PARA_GRUPOS} PDIs ou mais com o mesmo gestor.`}
                  </span>
                </span>
              </li>
              <li>
                <span className="pdi-indicadores__marco-vazio" />
                <span>
                  <strong>Eficácia</strong>
                  <span className="desenvolvimento__suave">
                    Depois dos primeiros PDIs concluídos.
                  </span>
                </span>
              </li>
            </ul>
          </section>
          <section
            className="pdi-cartao"
            aria-labelledby="pdi-indicadores-lista"
          >
            <h2 id="pdi-indicadores-lista" className="pdi-cartao__titulo">
              PDIs em andamento
            </h2>
            <p className="desenvolvimento__suave">
              Enquanto há poucos dados, veja cada PDI direto.
            </p>
            {emAndamento.length === 0 ? (
              <p className="desenvolvimento__suave">
                Nenhum PDI em andamento ainda.
              </p>
            ) : (
              <ul className="pdi-indicadores__pdis">
                {emAndamento.map((i) => (
                  <li key={i.id}>
                    <button
                      type="button"
                      className="desenvolvimento__abrir"
                      onClick={() => onAbrir(i.id)}
                    >
                      <span className="desenvolvimento__forte">
                        {i.colaborador.nome}
                      </span>
                      <span className="desenvolvimento__suave">
                        {`${i.titulo ?? "PDI sem título"} · ${i.progresso}%`}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <Button variant="subtle" onClick={onLista}>
              Ver na lista de PDIs
            </Button>
          </section>
        </div>
      ) : (
        <div className="pdi-indicadores__colunas">
          <section className="pdi-cartao" aria-labelledby="pdi-ind-situacao">
            <h2 id="pdi-ind-situacao" className="pdi-cartao__titulo">
              Situação dos PDIs
            </h2>
            <ul className="pdi-indicadores__barras">
              {TODOS_OS_ESTADOS.map((e) => (
                <Barra
                  key={e}
                  rotulo={ROTULO_DO_ESTADO[e]}
                  valor={ind.situacao[e]}
                  total={itens.length}
                />
              ))}
            </ul>
          </section>
          <section className="pdi-cartao" aria-labelledby="pdi-ind-categorias">
            <h2 id="pdi-ind-categorias" className="pdi-cartao__titulo">
              Categorias trabalhadas
            </h2>
            <p className="desenvolvimento__suave">
              Quantos PDIs em andamento têm pontos em cada categoria.
            </p>
            <ul className="pdi-indicadores__barras">
              {categorias.map((c) => (
                <Barra
                  key={c.id}
                  rotulo={c.nome}
                  valor={c.total}
                  total={ind.emAndamento}
                />
              ))}
            </ul>
          </section>
          <section className="pdi-cartao" aria-labelledby="pdi-ind-gestores">
            <h2 id="pdi-ind-gestores" className="pdi-cartao__titulo">
              Ritmo por gestor
            </h2>
            {ind.porGestor.length === 0 ? (
              <p className="desenvolvimento__suave">
                {`Nenhum gestor conduz ${MINIMO_PARA_GRUPOS} PDIs ou mais.`}
              </p>
            ) : (
              <table className="pdi-indicadores__tabela">
                <thead>
                  <tr>
                    <th scope="col">Gestor</th>
                    <th scope="col">PDIs</th>
                    <th scope="col">Progresso médio</th>
                    <th scope="col">Sem acompanhamento</th>
                  </tr>
                </thead>
                <tbody>
                  {ind.porGestor.map((g) => (
                    <tr key={g.id}>
                      <td>{g.nome}</td>
                      <td>{g.pdis}</td>
                      <td>{`${g.progressoMedio}%`}</td>
                      <td>{g.semAcompanhamento}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {ind.gestoresOcultos > 0 ? (
              <p className="desenvolvimento__suave">
                {`${plural(ind.gestoresOcultos, "gestor com menos", "gestores com menos")} de ${MINIMO_PARA_GRUPOS} PDIs não ${ind.gestoresOcultos === 1 ? "aparece" : "aparecem"}.`}
              </p>
            ) : null}
          </section>
        </div>
      )}
    </>
  );
}

function Eficacia({ ind }: { readonly ind: Indicadores }) {
  const e = ind.eficacia;
  if (e.concluidos === 0) {
    return (
      <section className="pdi-cartao" aria-labelledby="pdi-ind-eficacia-vazia">
        <h2 id="pdi-ind-eficacia-vazia" className="pdi-cartao__titulo">
          Ainda sem PDIs concluídos
        </h2>
        <p className="desenvolvimento__suave">
          A eficácia mostra o resultado dos pontos e das entregas dos PDIs
          concluídos. Ela aparece quando o primeiro PDI for concluído.
        </p>
      </section>
    );
  }
  return (
    <>
      <section className="desenvolvimento__indicadores" aria-label="Eficácia">
        <Numero
          icone={<IconeModelo tamanho={16} />}
          rotulo="PDIs concluídos"
          valor={String(e.concluidos)}
          sufixo={e.concluidos === 1 ? "PDI" : "PDIs"}
          nota={`${plural(e.pontos, "ponto", "pontos")} · ${plural(e.entregaveis, "entregável", "entregáveis")}`}
        />
        <Numero
          icone={<IconeVisto tamanho={16} />}
          rotulo="Pontos atingidos"
          valor={`${pct(e.atingidos, e.pontos)}%`}
          nota={`${plural(e.atingidos, "atingido", "atingidos")} · ${plural(e.parciais, "parcial", "parciais")} · ${plural(e.naoAtingidos, "não atingido", "não atingidos")}`}
        />
        <Numero
          icone={<IconeMediaGeral tamanho={16} />}
          rotulo="Evolução na avaliação"
          valor="—"
          nota="Ainda sem dados: precisa de duas avaliações com as mesmas pessoas"
        />
      </section>
      <div className="pdi-indicadores__colunas">
        <section className="pdi-cartao" aria-labelledby="pdi-ind-resultado">
          <h2 id="pdi-ind-resultado" className="pdi-cartao__titulo">
            Resultado dos pontos
          </h2>
          <p className="desenvolvimento__suave">
            {`${plural(e.pontos, "ponto", "pontos")} de ${plural(e.concluidos, "PDI concluído", "PDIs concluídos")}`}
          </p>
          <ul className="pdi-indicadores__barras">
            <Barra rotulo="Atingidos" valor={e.atingidos} total={e.pontos} />
            <Barra rotulo="Parcialmente" valor={e.parciais} total={e.pontos} />
            <Barra
              rotulo="Não atingidos"
              valor={e.naoAtingidos}
              total={e.pontos}
            />
          </ul>
        </section>
        <section className="pdi-cartao" aria-labelledby="pdi-ind-entregas">
          <h2 id="pdi-ind-entregas" className="pdi-cartao__titulo">
            Entregáveis
          </h2>
          <p className="pdi-indicadores__grande">
            {`${pct(e.entregaveisConcluidos, e.entregaveis)}%`}
          </p>
          <p className="desenvolvimento__suave">
            {`concluídos · ${e.entregaveisConcluidos} de ${plural(e.entregaveis, "entregável", "entregáveis")}`}
          </p>
        </section>
      </div>
    </>
  );
}

function FiltroDosIndicadoresBotao({
  filtro,
  opcoes,
  onAplicar,
}: {
  readonly filtro: FiltroDosIndicadores;
  readonly opcoes: ListaDePdisApi["facetas"] | null;
  readonly onAplicar: (f: FiltroDosIndicadores) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [rascunho, setRascunho] = useState(filtro);
  useEffect(() => {
    if (aberto) setRascunho(filtro);
  }, [aberto, filtro]);
  const n = (filtro.departamentoId ? 1 : 0) + (filtro.gestorId ? 1 : 0);
  const lista = (
    titulo: string,
    todos: string,
    itens: readonly OpcaoDaFaceta[],
    valor: string,
    mudar: (v: string) => void,
  ) => (
    <fieldset className="desenvolvimento__grupo-filtro">
      <legend>{titulo}</legend>
      {[{ id: "", nome: todos, total: -1 }, ...itens].map((o) => (
        <label key={o.id || "todos"} className="desenvolvimento__marcacao">
          <input
            type="radio"
            name={`indicadores-${titulo}`}
            checked={valor === o.id}
            onChange={() => mudar(o.id)}
          />
          <span className="desenvolvimento__marcacao-rotulo">{o.nome}</span>
          {o.total >= 0 ? (
            <span className="desenvolvimento__marcacao-total">
              {plural(o.total, "PDI", "PDIs")}
            </span>
          ) : null}
        </label>
      ))}
    </fieldset>
  );
  return (
    <>
      <Button aria-haspopup="dialog" onClick={() => setAberto(true)}>
        <IconeFiltrar tamanho={16} />
        Filtrar
        {n > 0 ? (
          <span
            className="desenvolvimento__contagem"
            aria-label={plural(n, "filtro aplicado", "filtros aplicados")}
          >
            {n}
          </span>
        ) : null}
      </Button>
      <Sheet
        aberto={aberto}
        titulo="Filtrar indicadores"
        subtitulo={`Médias de grupos com menos de ${MINIMO_PARA_GRUPOS} PDIs não aparecem.`}
        onFechar={() => setAberto(false)}
        rodape={
          <FormActions>
            <Button
              variant="subtle"
              onClick={() => {
                onAplicar(SEM_FILTRO);
                setAberto(false);
              }}
            >
              Limpar
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                onAplicar(rascunho);
                setAberto(false);
              }}
            >
              Aplicar filtros
            </Button>
          </FormActions>
        }
      >
        <div
          className="desenvolvimento__filtros-gaveta"
          role="group"
          aria-label="Filtros dos indicadores"
        >
          {lista(
            "Departamento",
            "Todos os departamentos",
            opcoes?.departamentos ?? [],
            rascunho.departamentoId,
            (departamentoId) => setRascunho((r) => ({ ...r, departamentoId })),
          )}
          {lista(
            "Gestor",
            "Todos os gestores",
            opcoes?.gestores ?? [],
            rascunho.gestorId,
            (gestorId) => setRascunho((r) => ({ ...r, gestorId })),
          )}
        </div>
      </Sheet>
    </>
  );
}

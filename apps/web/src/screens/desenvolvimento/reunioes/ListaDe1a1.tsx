/**
 * T222 — Desenvolvimento › Reuniões 1:1 (R-01..R-08): o estado vazio, os
 * indicadores, a busca, os filtros com contagem, a ordenação, a tabela por
 * pessoa (situação de 1:1) e o Excel da lista. O gestor vê só o time; quem
 * lembra os gestores é o RH (o servidor decide e devolve `podeLembrar`).
 */
import { useCallback, useEffect, useState } from "react";
import { EmptyState, FormActions, StatusBadge } from "../../../components";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  ListaDeEscolha,
  Sheet,
} from "../../../ui";
import {
  IconeAbrir,
  IconeAviso,
  IconeBaixarArquivo,
  IconeBuscar,
  IconeComentario,
  IconeEnviar,
  IconeFiltrar,
  IconeMais,
  IconeMaisAcoes,
  IconeMediaGeral,
  IconePerfil,
  IconePlanilha,
  IconeTempo,
  IconeVer,
} from "../../../ui/icones";
import { diaCivilDeHoje } from "../../../format/data";
import { plural } from "../../../format/plural";
import type {
  FiltrosDe1a1Query,
  LinhaDe1a1,
  ListaDe1a1Api,
  OpcaoDeFaceta,
  OrdenacaoDe1a1,
  SituacaoDe1a1,
} from "../../../api/reunioes1a1Client";
import { registrarExportacao } from "../../../api/exportacoesClient";
import { baixarArquivo } from "../../dashboard/exportacao";
import { TIPO_MIME_XLSX } from "../../pessoas/importacao/planilhaXlsx";
import { PaginacaoSimples } from "../../pessoas/PaginacaoSimples";
import { useAvisar } from "../../pesquisas/avisos";
import { ItemDoMenu, RodapeDoMenu } from "../pdi/componentesDoPdi";
import { enderecoDaFicha } from "../pdi/enderecosDoPdi";
import { iniciais } from "../pdi/regrasDoPdi";
import { AbasDoDesenvolvimento } from "../AbasDoDesenvolvimento";
import type { RotaDeDesenvolvimento } from "../rotasDeDesenvolvimento";
import "./Reunioes.css";
import { NOME_DO_EXCEL_DE_1A1, planilhaDas1a1 } from "./exportarListaDe1a1";
import {
  AJUDA_DA_SITUACAO,
  dataCurta,
  ROTULO_DA_SITUACAO,
  TAMANHO_DA_PAGINA_DE_1A1,
  textoDaContagem,
  textoHaDias,
  TOM_DA_SITUACAO,
} from "./regrasDas1a1";
import type { ServicoDas1a1 } from "./servicoDas1a1";

export const TITULO_DAS_1A1_ID = "desenvolvimento-titulo";
const PAUSA_DA_BUSCA = 300;
const SITUACOES: readonly SituacaoDe1a1[] = ["em_dia", "atencao", "sem"];
const ORDENACOES: readonly { valor: OrdenacaoDe1a1; rotulo: string }[] = [
  { valor: "tempo", rotulo: "Mais tempo sem 1:1" },
  { valor: "nome", rotulo: "Nome do colaborador" },
];

interface Filtros {
  situacao: SituacaoDe1a1[];
  gestorId: string[];
  departamentoId: string[];
}
const SEM_FILTROS: Filtros = { situacao: [], gestorId: [], departamentoId: [] };

function alternar<T>(lista: readonly T[], v: T): T[] {
  return lista.includes(v) ? lista.filter((x) => x !== v) : [...lista, v];
}

export function ListaDe1a1({
  servico,
  onNavegar,
}: {
  readonly servico: ServicoDas1a1;
  readonly onNavegar: (rota: RotaDeDesenvolvimento) => void;
}) {
  const avisar = useAvisar();
  const [dados, setDados] = useState<ListaDe1a1Api | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [falhou, setFalhou] = useState<false | "erro" | "sem-acesso">(false);
  const [versao, setVersao] = useState(0);
  const [busca, setBusca] = useState("");
  const [buscaAplicada, setBuscaAplicada] = useState("");
  const [filtros, setFiltros] = useState<Filtros>(SEM_FILTROS);
  const [ordenar, setOrdenar] = useState<OrdenacaoDe1a1>("tempo");
  const [pagina, setPagina] = useState(1);
  const [exportando, setExportando] = useState(false);
  const recarregar = useCallback(() => setVersao((v) => v + 1), []);

  useEffect(() => {
    const t = setTimeout(() => {
      setBuscaAplicada(busca.trim());
      setPagina(1);
    }, PAUSA_DA_BUSCA);
    return () => clearTimeout(t);
  }, [busca]);

  const consulta: FiltrosDe1a1Query = {
    ...(buscaAplicada ? { busca: buscaAplicada } : {}),
    ...filtros,
    ordenar,
  };
  const chave = JSON.stringify(consulta);

  useEffect(() => {
    let vivo = true;
    setCarregando(true);
    setFalhou(false);
    servico
      .listar({
        ...(JSON.parse(chave) as FiltrosDe1a1Query),
        pagina,
        tamanhoPagina: TAMANHO_DA_PAGINA_DE_1A1,
      })
      .then((d) => {
        if (!vivo) return;
        setDados(d);
        setCarregando(false);
      })
      .catch((erro: unknown) => {
        if (!vivo) return;
        const s = (erro as { status?: unknown } | null)?.status;
        setFalhou(s === 403 ? "sem-acesso" : "erro");
        setCarregando(false);
      });
    return () => {
      vivo = false;
    };
  }, [servico, versao, chave, pagina]);

  const nFiltros =
    filtros.situacao.length +
    filtros.gestorId.length +
    filtros.departamentoId.length;
  const vazio =
    dados !== null &&
    dados.totais.reunioes === 0 &&
    nFiltros === 0 &&
    !buscaAplicada;
  const limpar = () => {
    setBusca("");
    setBuscaAplicada("");
    setFiltros(SEM_FILTROS);
    setPagina(1);
  };

  async function exportarExcel() {
    setExportando(true);
    try {
      const r = await servico.exportar(consulta);
      // T242 (R-227): registrada na trilha antes de a planilha sair.
      await registrarExportacao("lista_de_1a1");
      baixarArquivo(
        planilhaDas1a1(r.linhas),
        NOME_DO_EXCEL_DE_1A1(diaCivilDeHoje()),
        TIPO_MIME_XLSX,
      );
      avisar(
        `Planilha gerada com ${plural(r.linhas.length, "pessoa", "pessoas")}.`,
      );
    } catch {
      avisar("Não foi possível gerar a planilha. Tente de novo.", {
        tom: "erro",
      });
    } finally {
      setExportando(false);
    }
  }

  const totalPaginas = dados
    ? Math.max(1, Math.ceil(dados.total / TAMANHO_DA_PAGINA_DE_1A1))
    : 1;

  return (
    <div className="desenvolvimento">
      <header className="desenvolvimento__cabecalho">
        <div className="desenvolvimento__titulos">
          <h1
            id={TITULO_DAS_1A1_ID}
            className="desenvolvimento__titulo"
            tabIndex={-1}
          >
            Desenvolvimento
          </h1>
          <p className="desenvolvimento__subtitulo">
            Planos de desenvolvimento individual (PDI) e conversas 1:1 das
            pessoas da empresa.
          </p>
        </div>
        <div className="desenvolvimento__acoes-topo">
          {dados && !vazio ? (
            // Revisão T222 (menus, item 7): o Excel dentro do menu Exportar.
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button disabled={exportando} aria-busy={exportando}>
                  <IconeBaixarArquivo tamanho={16} />
                  {exportando ? "Gerando…" : "Exportar"}
                  <IconeAbrir tamanho={12} />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent className="desenvolvimento__menu">
                <ItemDoMenu
                  icone={<IconePlanilha tamanho={16} />}
                  titulo="Excel da lista"
                  descricao="Uma linha por pessoa, com a busca e os filtros"
                  onSelect={() => void exportarExcel()}
                />
                <DropdownMenuSeparator />
                <RodapeDoMenu>
                  A nota privada não entra; o colaborador vê a 1:1 no Portal.
                </RodapeDoMenu>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
          {dados?.podeRegistrar ? (
            <BotaoNovaReuniao
              podeLembrar={dados.podeLembrar}
              onNavegar={onNavegar}
            />
          ) : null}
        </div>
      </header>

      <AbasDoDesenvolvimento atual="reunioes" onNavegar={onNavegar} />

      {falhou === "sem-acesso" ? (
        <p className="desenvolvimento__nota" role="status">
          Escolha uma empresa ativa no menu para ver as 1:1.
        </p>
      ) : falhou ? (
        <div className="desenvolvimento__caixa-erro" role="alert">
          <p>Não foi possível carregar as 1:1.</p>
          <Button onClick={recarregar}>Tentar novamente</Button>
        </div>
      ) : dados === null ? (
        <div
          className="desenvolvimento__esqueleto"
          role="status"
          aria-label="Carregando 1:1…"
        >
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className="desenvolvimento__esqueleto-linha" />
          ))}
        </div>
      ) : vazio ? (
        <ComecarPrimeira dados={dados} onNavegar={onNavegar} />
      ) : (
        <>
          <Indicadores i={dados.indicadores} />
          <div className="desenvolvimento__barra">
            <label className="desenvolvimento__busca">
              <IconeBuscar tamanho={16} />
              <input
                type="search"
                aria-label="Buscar por colaborador ou gestor"
                placeholder="Buscar colaborador ou gestor"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
              />
            </label>
            <PainelDeFiltros
              dados={dados}
              filtros={filtros}
              n={nFiltros}
              onMudar={(f) => {
                setFiltros(f);
                setPagina(1);
              }}
            />
            <div className="desenvolvimento__barra-direita">
              <div className="desenvolvimento__ordenar">
                <span id="reunioes-ordenar-rotulo">Ordenar</span>
                <ListaDeEscolha
                  aria-labelledby="reunioes-ordenar-rotulo"
                  opcoes={ORDENACOES}
                  valor={ordenar}
                  direcao="abaixo"
                  onMudar={(v) => {
                    setOrdenar(v as OrdenacaoDe1a1);
                    setPagina(1);
                  }}
                />
              </div>
            </div>
          </div>

          <div
            className="desenvolvimento__tabela-caixa"
            aria-busy={carregando}
            {...(carregando ? { "data-carregando": "" } : {})}
          >
            <table
              className="desenvolvimento__tabela reunioes__tabela"
              aria-label="Reuniões 1:1"
            >
              <thead>
                <tr>
                  <th scope="col">Colaborador</th>
                  <th scope="col">Gestor</th>
                  <th scope="col">Última 1:1</th>
                  <th scope="col">Total</th>
                  <th scope="col">Entregáveis abertos</th>
                  <th scope="col">Situação</th>
                  <th scope="col">
                    <span className="desenvolvimento__so-leitor">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {dados.itens.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="desenvolvimento__vazio">
                      <EmptyState
                        headingLevel={2}
                        icon={<IconeBuscar tamanho={20} />}
                        title="Ninguém encontrado"
                        description="Tente outra busca ou limpe os filtros."
                        action={
                          <Button onClick={limpar}>Limpar filtros</Button>
                        }
                      />
                    </td>
                  </tr>
                ) : (
                  dados.itens.map((l) => (
                    <LinhaDaPessoa
                      key={l.colaborador.id}
                      linha={l}
                      podeRegistrar={dados.podeRegistrar}
                      onNavegar={onNavegar}
                    />
                  ))
                )}
              </tbody>
            </table>
            <div className="desenvolvimento__tabela-rodape">
              <span>
                {textoDaContagem(pagina, dados.itens.length, dados.total)}
              </span>
              <PaginacaoSimples
                rotulo="Páginas de pessoas"
                pagina={pagina}
                totalPaginas={totalPaginas}
                carregando={carregando}
                focoEstavel
                onIrPara={setPagina}
              />
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function BotaoNovaReuniao({
  podeLembrar,
  onNavegar,
}: {
  readonly podeLembrar: boolean;
  readonly onNavegar: (rota: RotaDeDesenvolvimento) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="primary">
          <IconeMais tamanho={16} />
          Nova 1:1
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="desenvolvimento__menu">
        <ItemDoMenu
          icone={<IconeComentario tamanho={16} />}
          fluxo
          titulo="Registrar 1:1"
          descricao="Uma conversa que já aconteceu, com entregáveis"
          onSelect={() => onNavegar({ tela: "novaReuniao" })}
        />
        {podeLembrar ? (
          <ItemDoMenu
            icone={<IconeEnviar tamanho={16} />}
            fluxo
            titulo="Lembrar gestores"
            descricao="E-mail para os gestores conversarem com o time"
            onSelect={() => onNavegar({ tela: "lembrete1a1" })}
          />
        ) : null}
        <DropdownMenuSeparator />
        <RodapeDoMenu>
          O colaborador vê a 1:1 registrada no Portal.
        </RodapeDoMenu>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Indicadores({ i }: { readonly i: ListaDe1a1Api["indicadores"] }) {
  return (
    <section className="desenvolvimento__indicadores" aria-label="Indicadores">
      <div className="desenvolvimento__indicador">
        <span className="desenvolvimento__indicador-rotulo">
          <IconeMediaGeral tamanho={16} />
          Cobertura
        </span>
        <span className="desenvolvimento__indicador-valor">{`${i.cobertura}%`}</span>
        <span className="desenvolvimento__suave">
          Dos ativos com 1:1 nos últimos 30 dias
        </span>
      </div>
      <div className="desenvolvimento__indicador">
        <span className="desenvolvimento__indicador-rotulo">
          <IconeComentario tamanho={16} />
          Feitas no mês
        </span>
        <span className="desenvolvimento__indicador-valor">
          {i.feitasNoMes}
        </span>
        <span className="desenvolvimento__suave">
          {plural(
            i.feitasNoMes,
            "conversa registrada",
            "conversas registradas",
          )}
        </span>
      </div>
      <div className="desenvolvimento__indicador">
        <span className="desenvolvimento__indicador-rotulo">
          <IconeAviso tamanho={16} />
          Sem 1:1
        </span>
        <span
          className="desenvolvimento__indicador-valor"
          {...(i.semUm > 0 ? { "data-alerta": "" } : {})}
        >
          {i.semUm}
          <span className="desenvolvimento__indicador-sufixo">
            {i.semUm === 1 ? "pessoa" : "pessoas"}
          </span>
        </span>
        <span className="desenvolvimento__suave">
          Nunca tiveram ou faz 45 dias ou mais
        </span>
      </div>
      <div className="desenvolvimento__indicador">
        <span className="desenvolvimento__indicador-rotulo">
          <IconeTempo tamanho={16} />
          Entregáveis abertos
        </span>
        <span className="desenvolvimento__indicador-valor">
          {i.entregaveisAbertos}
        </span>
        <span className="desenvolvimento__suave">
          Combinados nas 1:1 e ainda não feitos
        </span>
      </div>
    </section>
  );
}

function ComecarPrimeira({
  dados,
  onNavegar,
}: {
  readonly dados: ListaDe1a1Api;
  readonly onNavegar: (rota: RotaDeDesenvolvimento) => void;
}) {
  const t = dados.totais;
  return (
    <section
      className="desenvolvimento__comecar"
      aria-labelledby="reunioes-comecar-titulo"
    >
      <h2
        id="reunioes-comecar-titulo"
        className="desenvolvimento__comecar-titulo"
      >
        Nenhuma 1:1 registrada ainda
      </h2>
      <p className="desenvolvimento__comecar-texto">
        Registre as conversas 1:1 entre gestor e colaborador. O que ficou
        combinado vira entregável, acompanhado até ser feito.
      </p>
      <div className="desenvolvimento__caminhos">
        <div className="desenvolvimento__caminho">
          <IconeComentario tamanho={20} />
          <h3>Registrar uma 1:1</h3>
          <p className="desenvolvimento__suave">
            Escolha a pessoa e anote a conversa: comentários, nota privada e
            entregáveis com prazo.
          </p>
          <div
            className="desenvolvimento__pilulas"
            role="list"
            aria-label="O que a 1:1 registra"
          >
            <span role="listitem" className="desenvolvimento__pilula">
              Nota privada
            </span>
            <span role="listitem" className="desenvolvimento__pilula">
              Entregáveis com prazo
            </span>
          </div>
          {dados.podeRegistrar ? (
            <Button onClick={() => onNavegar({ tela: "novaReuniao" })}>
              Registrar 1:1
            </Button>
          ) : null}
        </div>
        {dados.podeLembrar ? (
          <div className="desenvolvimento__caminho">
            <IconeEnviar tamanho={20} />
            <h3>Lembrar os gestores</h3>
            <p className="desenvolvimento__suave">
              Mande um e-mail para os gestores conversarem com o time e veja
              quem está em dia.
            </p>
            <div
              className="desenvolvimento__pilulas"
              role="list"
              aria-label="Gestores"
            >
              <span role="listitem" className="desenvolvimento__pilula">
                {plural(
                  t.gestoresComTime,
                  "gestor com time",
                  "gestores com time",
                )}
              </span>
            </div>
            <Button onClick={() => onNavegar({ tela: "lembrete1a1" })}>
              Lembrar gestores
            </Button>
          </div>
        ) : null}
      </div>
      <p className="desenvolvimento__suave desenvolvimento__comecar-rodape">
        {`${plural(t.ativos, "colaborador ativo", "colaboradores ativos")} e ${plural(t.gestoresComTime, "gestor com time", "gestores com time")}. O colaborador vê a 1:1 registrada no Portal.`}
      </p>
    </section>
  );
}

function LinhaDaPessoa({
  linha: l,
  podeRegistrar,
  onNavegar,
}: {
  readonly linha: LinhaDe1a1;
  readonly podeRegistrar: boolean;
  readonly onNavegar: (rota: RotaDeDesenvolvimento) => void;
}) {
  const historico = () =>
    onNavegar({ tela: "historico1a1", colaboradorId: l.colaborador.id });
  return (
    <tr>
      <td>
        <span className="desenvolvimento__pessoa">
          <span className="desenvolvimento__avatar" aria-hidden="true">
            {iniciais(l.colaborador.nome)}
          </span>
          <span className="desenvolvimento__pessoa-texto">
            <button
              type="button"
              className="desenvolvimento__abrir desenvolvimento__forte desenvolvimento__uma-linha"
              onClick={historico}
            >
              {l.colaborador.nome}
            </button>
            <span className="desenvolvimento__suave desenvolvimento__uma-linha">
              {l.cargo?.nome ?? "Sem cargo"}
            </span>
          </span>
        </span>
      </td>
      <td data-rotulo="Gestor">
        {l.gestor ? (
          <span className="desenvolvimento__uma-linha">{l.gestor.nome}</span>
        ) : (
          <span className="desenvolvimento__suave">Sem gestor</span>
        )}
      </td>
      <td data-rotulo="Última 1:1">
        {l.ultima ? (
          <span className="desenvolvimento__pessoa-texto">
            <span>{dataCurta(l.ultima)}</span>
            <span className="desenvolvimento__suave">
              {textoHaDias(l.diasDesde)}
            </span>
          </span>
        ) : (
          <span className="desenvolvimento__suave">Nunca</span>
        )}
      </td>
      <td data-rotulo="Total">{l.total}</td>
      <td data-rotulo="Entregáveis abertos">{l.entregaveisAbertos}</td>
      <td data-rotulo="Situação">
        <span title={AJUDA_DA_SITUACAO[l.situacao]}>
          <StatusBadge variant={TOM_DA_SITUACAO[l.situacao]}>
            {ROTULO_DA_SITUACAO[l.situacao]}
          </StatusBadge>
        </span>
      </td>
      <td>
        {/* Revisão T222 (menus, item 7): o ⋯ da linha, como no PDI. */}
        <div className="desenvolvimento__acoes-linha">
          <DropdownMenu>
            <DropdownMenuTrigger
              className="desenvolvimento__menu-botao"
              aria-label={`Ações de ${l.colaborador.nome}`}
            >
              <IconeMaisAcoes tamanho={18} />
            </DropdownMenuTrigger>
            <DropdownMenuContent className="desenvolvimento__menu">
              <DropdownMenuItem
                icone={<IconeVer tamanho={16} />}
                onSelect={historico}
              >
                Ver 1:1 da pessoa
              </DropdownMenuItem>
              {podeRegistrar ? (
                <DropdownMenuItem
                  icone={<IconeComentario tamanho={16} />}
                  onSelect={() =>
                    onNavegar({
                      tela: "novaReuniao",
                      colaboradorId: l.colaborador.id,
                    })
                  }
                >
                  Registrar 1:1
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuItem
                icone={<IconePerfil tamanho={16} />}
                onSelect={() => {
                  window.location.hash = enderecoDaFicha(l.colaborador.id);
                }}
              >
                Abrir cadastro
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </td>
    </tr>
  );
}

function GrupoDeMarcacoes({
  titulo,
  opcoes,
  marcadas,
  rotuloSemValor,
  onMudar,
}: {
  readonly titulo: string;
  readonly opcoes: readonly OpcaoDeFaceta[];
  readonly marcadas: readonly string[];
  readonly rotuloSemValor: string;
  readonly onMudar: (ids: string[]) => void;
}) {
  if (opcoes.length === 0) return null;
  return (
    <fieldset className="desenvolvimento__grupo-filtro">
      <legend>{titulo}</legend>
      {opcoes.map((o) => (
        <label key={o.id} className="desenvolvimento__marcacao">
          <input
            type="checkbox"
            checked={marcadas.includes(o.id)}
            onChange={() => onMudar(alternar(marcadas, o.id))}
          />
          <span className="desenvolvimento__marcacao-rotulo">
            {o.id === "nenhum" ? rotuloSemValor : o.nome}
          </span>
          <span
            className="desenvolvimento__marcacao-total"
            aria-label={plural(o.total, "pessoa", "pessoas")}
          >
            {o.total}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

function PainelDeFiltros({
  dados,
  filtros,
  n,
  onMudar,
}: {
  readonly dados: ListaDe1a1Api;
  readonly filtros: Filtros;
  readonly n: number;
  readonly onMudar: (f: Filtros) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const f = dados.facetas;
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
        titulo="Filtros"
        subtitulo={`${plural(dados.total, "pessoa", "pessoas")} com estes filtros`}
        onFechar={() => setAberto(false)}
        acaoDoCabecalho={
          <Button
            variant="subtle"
            disabled={n === 0}
            onClick={() => onMudar(SEM_FILTROS)}
          >
            Limpar tudo
          </Button>
        }
        rodape={
          <FormActions>
            <Button variant="primary" onClick={() => setAberto(false)}>
              {`Ver ${plural(dados.total, "pessoa", "pessoas")}`}
            </Button>
          </FormActions>
        }
      >
        <div
          className="desenvolvimento__filtros-gaveta"
          role="group"
          aria-label="Filtros das 1:1"
        >
          <fieldset className="desenvolvimento__grupo-filtro">
            <legend>Situação</legend>
            {SITUACOES.map((s) => (
              <label key={s} className="desenvolvimento__marcacao">
                <input
                  type="checkbox"
                  checked={filtros.situacao.includes(s)}
                  onChange={() =>
                    onMudar({
                      ...filtros,
                      situacao: alternar(filtros.situacao, s),
                    })
                  }
                />
                <span className="desenvolvimento__marcacao-rotulo">
                  {ROTULO_DA_SITUACAO[s]}
                </span>
                <span
                  className="desenvolvimento__marcacao-total"
                  aria-label={plural(f.situacao[s], "pessoa", "pessoas")}
                >
                  {f.situacao[s]}
                </span>
              </label>
            ))}
          </fieldset>
          <GrupoDeMarcacoes
            titulo="Gestor"
            opcoes={f.gestores}
            marcadas={filtros.gestorId}
            rotuloSemValor="Sem gestor"
            onMudar={(gestorId) => onMudar({ ...filtros, gestorId })}
          />
          <GrupoDeMarcacoes
            titulo="Departamento"
            opcoes={f.departamentos}
            marcadas={filtros.departamentoId}
            rotuloSemValor="Sem departamento"
            onMudar={(departamentoId) =>
              onMudar({ ...filtros, departamentoId })
            }
          />
        </div>
      </Sheet>
    </>
  );
}

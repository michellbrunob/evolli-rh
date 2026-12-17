/**
 * T258 (entrega 7, P-49 a P-52) — a lista dos holerites do mês: números,
 * páginas sem dono, filtros e o que fazer com cada pessoa. Quem só consulta
 * (financeiro) vê a situação, sem abrir o PDF.
 */
import { useCallback, useEffect, useState } from "react";
import {
  MENSAGEM_EXPORTACAO_NAO_REGISTRADA,
  registrarExportacao,
} from "../../../api/exportacoesClient";
import type {
  ClienteDosHolerites,
  Holerite,
  HoleritesDaFolha,
  TipoDeHolerite,
} from "../../../api/holeritesClient";
import { Button, Modal, StatusBadge } from "../../../components";
import { formatarInstante } from "../../../format/data";
import { formatarCentavos } from "../../../format/moeda";
import { plural } from "../../../format/plural";
import {
  IconeBaixarArquivo,
  IconeEnviar,
  IconeEnviarArquivo,
  IconeFolha,
  IconeInformacao,
  IconeMaisAcoes,
  IconeRemover,
} from "../../../ui/icones";
import { baixarArquivo } from "../../dashboard/exportacao";
import { montarZip } from "../../pessoas/importacao/planilhaXlsx";
import {
  type ItemDoMenu,
  MenuDaFolha,
  Voltar,
  pessoasNoTexto,
} from "../comunsDaFolha";
import { FOLHA_TITULO_ID, mensagemDoErro } from "../textosDaFolha";
import type { Avisar } from "./HoleritesTela";
import { JanelaDeLigar } from "./JanelaDeLigar";
import { JanelaDeUmHolerite } from "./JanelaDeUmHolerite";
import {
  JanelaDeConferirTodos,
  JanelaDeConfirmar,
  JanelaDePublicar,
  JanelaDeRemoverEmConferencia,
  JanelaDeRetirar,
  PainelDasVersoes,
} from "./JanelasDosHolerites";
import { MiniaturaDoPdf, VisorDePdf } from "./VisorDePdf";
import { cpfDaBusca } from "../regrasDaPlanilha";
import {
  type FiltroDaLista,
  type LinhaDaLista,
  abasDosTipos,
  deVariasPessoas,
  emConferencia,
  ligacoesSugeridas,
  linhasDaLista,
  naBusca,
  naoAbriu,
  noFiltroDaLista,
  nomeParaArquivo,
  numerosDosHolerites,
  semDono,
  semPendencia,
  soDiferenca,
  valoresComparados,
} from "./regrasDosHolerites";
import {
  ACESSO_AO_PORTAL,
  FILTRO_DA_LISTA,
  MOTIVO_SEM_DONO,
  TIPO_DE_HOLERITE,
  arquivoDoHolerite,
  doMes,
  paginasNoTexto,
  seloDaLinha,
} from "./textosDosHolerites";

const FILTROS = Object.keys(FILTRO_DA_LISTA) as FiltroDaLista[];
const POR_VEZ = 50;
const PAGINAS_SEM_DONO = 5;

type Janela =
  | { readonly tipo: "conferir" | "publicar" | "lembrar" | "remover" }
  | { readonly tipo: "descartar_paginas" | "sugestoes" }
  | {
      readonly tipo: "um" | "historico" | "retirar" | "descartar";
      readonly linha: LinhaDaLista;
    }
  | {
      readonly tipo: "ligar" | "ver" | "descartar_pagina";
      readonly holerite: Holerite;
    };

/** Quem recebe holerite, por tipo de contrato (o início, sem nada enviado). */
const CONTRATOS: readonly {
  readonly rotulo: string;
  readonly texto: string;
  readonly recebe: boolean;
  readonly cabe: (tipo: string | null) => boolean;
}[] = [
  {
    rotulo: "CLT e aprendiz",
    texto: "Recebem o holerite do mês.",
    recebe: true,
    cabe: (t) => t === "clt" || t === "aprendiz",
  },
  {
    rotulo: "Estágio",
    texto: "Recebe o recibo da bolsa.",
    recebe: true,
    cabe: (t) => t === "estagio",
  },
  {
    rotulo: "PJ",
    texto: "Não recebe holerite: emite nota fiscal.",
    recebe: false,
    cabe: (t) => t === "pj",
  },
  {
    rotulo: "Outros contratos",
    texto: "Recebem o documento que a contabilidade gerar.",
    recebe: true,
    cabe: (t) =>
      t === null || !["clt", "aprendiz", "estagio", "pj"].includes(t),
  },
];

const minuscula = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);

export function ListaDeHolerites({
  cliente,
  folhaId,
  dados,
  tipo,
  falhou,
  onTipo,
  onEnviar,
  onConferir,
  onVoltar,
  onMudou,
  onAviso,
}: {
  readonly cliente: ClienteDosHolerites;
  readonly folhaId: string;
  readonly dados: HoleritesDaFolha;
  readonly tipo: TipoDeHolerite;
  /** A última atualização falhou: os dados na tela podem estar velhos. */
  readonly falhou: string | null;
  readonly onTipo: (tipo: TipoDeHolerite) => void;
  readonly onEnviar: () => void;
  readonly onConferir: (colaboradorId: string) => void;
  readonly onVoltar: () => void;
  readonly onMudou: () => Promise<void>;
  readonly onAviso: Avisar;
}) {
  const [filtro, setFiltro] = useState<FiltroDaLista>("todos");
  const [busca, setBusca] = useState("");
  const [visiveis, setVisiveis] = useState(POR_VEZ);
  const [todasAsPaginas, setTodasAsPaginas] = useState(false);
  const [janela, setJanela] = useState<Janela | null>(null);
  const [baixando, setBaixando] = useState(false);

  const operar = dados.permissoes.operar;
  const linhas = linhasDaLista(dados, tipo);
  const paginas = semDono(dados, tipo);
  const numeros = numerosDosHolerites(dados, tipo);
  const abas = abasDosTipos(dados);
  const emConf = linhas.flatMap((l) =>
    emConferencia(l.atual) ? [l.atual!] : [],
  );
  const conferidas = linhas.filter((l) => l.atual?.situacao === "conferido");
  const pendentes = emConf.filter((h) => h.situacao === "em_conferencia");
  const naoAbriram = linhas.filter(
    (l) => naoAbriu(l) && l.pessoa.portal === "no_portal",
  );
  const paraBaixar = linhas.filter(
    (l) => l.atual !== null && l.atual.situacao !== "retirado",
  );
  const sugestoes = ligacoesSugeridas(dados, tipo);

  // CPF inteiro na busca: o cadastro só é lido quando alguém procura por ele.
  const cpf = operar ? cpfDaBusca(busca) : null;
  const [cpfs, setCpfs] = useState<ReadonlyMap<string, string> | null>(null);
  const procurarCpf = cpf !== null && cpfs === null;
  useEffect(() => {
    if (!procurarCpf) return;
    let vale = true;
    cliente
      .cadastro(folhaId)
      .then((c) => {
        if (vale)
          setCpfs(
            new Map(
              c.pessoas.map((p) => [
                p.colaboradorId,
                (p.cpf ?? "").replace(/\D/g, ""),
              ]),
            ),
          );
      })
      .catch(() => {
        if (vale) setCpfs(new Map());
      });
    return () => {
      vale = false;
    };
  }, [cliente, folhaId, procurarCpf]);
  const filtradas = linhas.filter(
    (l) =>
      noFiltroDaLista(l, filtro) &&
      (cpf
        ? cpfs?.get(l.pessoa.colaboradorId) === cpf
        : naBusca(l.pessoa, busca)),
  );
  const semNada = dados.holerites.length === 0 && dados.pelaFicha.length === 0;

  const fechar = () => setJanela(null);
  const feito = (titulo: string, texto?: string) => {
    // Em lote, quem estava no filtro sai dele: mostra todo mundo de novo.
    if (janela?.tipo === "conferir" || janela?.tipo === "publicar")
      setFiltro("todos");
    fechar();
    onAviso(titulo, "sucesso", texto);
    void onMudou();
  };
  const falhouNoMeio = (titulo: string, texto: string) => {
    fechar();
    onAviso(titulo, "erro", texto);
    void onMudou();
  };
  const descartar = async (ids: readonly string[], motivo: string) =>
    (
      await cliente.mudarSituacao(folhaId, {
        ids,
        acao: "descartar",
        motivo,
      })
    ).alterados;

  const nomeNoComputador = (l: LinhaDaLista, h: Holerite) =>
    arquivoDoHolerite(h.tipo, l.pessoa.nome, dados.competencia);

  async function desconferir(l: LinhaDaLista, h: Holerite) {
    try {
      await cliente.mudarSituacao(folhaId, {
        ids: [h.id],
        acao: "desconferir",
      });
      onAviso(`O holerite de ${l.pessoa.nome} voltou para a conferência`);
    } catch (e) {
      onAviso(mensagemDoErro(e, "Não foi possível desmarcar."), "erro");
    }
    void onMudou();
  }

  async function baixarUm(l: LinhaDaLista, h: Holerite) {
    try {
      baixarArquivo(
        await cliente.arquivo(folhaId, h.id),
        nomeNoComputador(l, h),
        "application/pdf",
      );
    } catch (e) {
      onAviso(mensagemDoErro(e, "Não foi possível baixar o PDF."), "erro");
    }
  }

  async function baixarTodos() {
    const lista = paraBaixar;
    if (baixando || lista.length === 0) return;
    setBaixando(true);
    try {
      // Saída em lote: registra na trilha antes (R-227).
      await registrarExportacao("folha_de_pagamento", folhaId);
    } catch {
      onAviso(MENSAGEM_EXPORTACAO_NAO_REGISTRADA, "erro");
      setBaixando(false);
      return;
    }
    const arquivos: [string, Uint8Array][] = [];
    const falhas: string[] = [];
    const usados = new Set<string>();
    const fila = [...lista];
    const trabalhar = async () => {
      for (let l = fila.shift(); l; l = fila.shift()) {
        const atual = l;
        try {
          const bytes = await cliente.arquivo(folhaId, atual.atual!.id);
          let nome = nomeNoComputador(atual, atual.atual!);
          for (let n = 2; usados.has(nome); n += 1)
            nome = nomeNoComputador(atual, atual.atual!).replace(
              /\.pdf$/,
              `-${n}.pdf`,
            );
          usados.add(nome);
          arquivos.push([nome, bytes]);
        } catch {
          falhas.push(atual.pessoa.nome);
        }
      }
    };
    await Promise.all(Array.from({ length: 4 }, trabalhar));
    setBaixando(false);
    if (arquivos.length === 0) {
      onAviso("Não foi possível baixar os holerites.", "erro");
      return;
    }
    arquivos.sort((a, b) => a[0].localeCompare(b[0]));
    baixarArquivo(
      montarZip(arquivos),
      `${tipo === "mensal" ? "holerites" : nomeParaArquivo(TIPO_DE_HOLERITE[tipo].rotulo)}-${dados.competencia}.zip`,
      "application/zip",
    );
    if (falhas.length > 0)
      onAviso(
        `${plural(falhas.length, "holerite ficou", "holerites ficaram")} de fora do .zip`,
        "erro",
        falhas.slice(0, 3).join(", ") +
          (falhas.length > 3 ? ` e mais ${falhas.length - 3}` : ""),
      );
    else
      onAviso(
        `${plural(arquivos.length, "holerite baixado", "holerites baixados")}`,
      );
  }

  function acoesDaLinha(l: LinhaDaLista): ItemDoMenu[] {
    const h = l.atual;
    const itens: ItemDoMenu[] = [];
    if (h && operar) {
      itens.push({
        id: "ver",
        rotulo: emConferencia(h) ? "Conferir" : "Ver holerite",
        aoEscolher: () =>
          emConferencia(h)
            ? onConferir(l.pessoa.colaboradorId)
            : setJanela({ tipo: "ver", holerite: h }),
      });
      itens.push({
        id: "baixar",
        rotulo: "Baixar PDF",
        aoEscolher: () => void baixarUm(l, h),
      });
      if (h.situacao === "conferido")
        itens.push({
          id: "desconferir",
          rotulo: "Desmarcar conferido",
          descricao: "Volta para a conferência",
          aoEscolher: () => void desconferir(l, h),
        });
    }
    if (l.versoes.length > 0)
      itens.push({
        id: "historico",
        rotulo: "Histórico",
        descricao: "Versões, quem abriu e quando",
        aoEscolher: () => setJanela({ tipo: "historico", linha: l }),
      });
    if (!operar) return itens;
    itens.push({
      id: "enviar",
      rotulo: h ? "Substituir arquivo" : "Enviar o PDF",
      descricao: "Um PDF só desta pessoa",
      aoEscolher: () => setJanela({ tipo: "um", linha: l }),
    });
    if (h && emConferencia(h))
      itens.push({
        id: "ligar",
        rotulo: "Ligar a outra pessoa",
        aoEscolher: () => setJanela({ tipo: "ligar", holerite: h }),
      });
    if (l.noPortal)
      itens.push({
        id: "retirar",
        rotulo: "Retirar do Portal",
        perigo: true,
        aoEscolher: () => setJanela({ tipo: "retirar", linha: l }),
      });
    if (h && emConferencia(h))
      itens.push({
        id: "descartar",
        rotulo: "Remover da conferência",
        perigo: true,
        aoEscolher: () => setJanela({ tipo: "descartar", linha: l }),
      });
    return itens;
  }

  const acoesGerais: ItemDoMenu[] = [
    {
      id: "baixar",
      rotulo: "Baixar todos (.zip)",
      descricao: "Um PDF por pessoa",
      icone: <IconeBaixarArquivo tamanho={18} />,
      desabilitado: baixando || paraBaixar.length === 0,
      aoEscolher: () => void baixarTodos(),
    },
    {
      id: "lembrar",
      rotulo: `Lembrar quem não abriu (${naoAbriram.length})`,
      descricao: "Um e-mail para quem já acessa o Portal",
      icone: <IconeEnviar tamanho={18} />,
      desabilitado: naoAbriram.length === 0,
      aoEscolher: () => setJanela({ tipo: "lembrar" }),
    },
    {
      id: "remover",
      rotulo: "Remover os que estão em conferência",
      icone: <IconeRemover tamanho={18} />,
      perigo: true,
      desabilitado: emConf.length + paginas.length === 0,
      aoEscolher: () => setJanela({ tipo: "remover" }),
    },
  ];

  const acompanhamento = (l: LinhaDaLista) => {
    const h = l.atual;
    if (!h) {
      if (l.pelaFichaEm)
        return (
          <span className="folha__suave">
            {`Enviado em ${formatarInstante(l.pelaFichaEm)}`}
          </span>
        );
      return operar && l.pessoa.recebe ? (
        <Button
          variant="secondary"
          aria-label={`Enviar o holerite de ${l.pessoa.nome}`}
          onClick={() => setJanela({ tipo: "um", linha: l })}
        >
          Enviar
        </Button>
      ) : (
        <span className="folha__suave">—</span>
      );
    }
    if (h.situacao === "em_conferencia")
      return operar ? (
        <Button
          variant="secondary"
          aria-label={`Conferir o holerite de ${l.pessoa.nome}`}
          onClick={() => onConferir(l.pessoa.colaboradorId)}
        >
          Conferir
        </Button>
      ) : (
        <span className="folha__suave">Aguardando conferência</span>
      );
    if (h.situacao === "conferido")
      return (
        <span className="folha__suave">
          {h.conferidoComDiferenca
            ? "Conferido com diferença"
            : "Falta publicar"}
        </span>
      );
    if (h.situacao === "retirado")
      return (
        <span className="folha__suave">
          {`Retirado em ${formatarInstante(h.encerradoEm)}`}
        </span>
      );
    if (h.confirmadoEm)
      return (
        <span className="folha__suave">
          {`Recebimento confirmado em ${formatarInstante(h.confirmadoEm)}`}
        </span>
      );
    if (h.vistoEm)
      return (
        <span className="folha__suave">
          {`Aberto em ${formatarInstante(h.vistoEm)}${h.pedirConfirmacao ? " · falta confirmar" : ""}`}
        </span>
      );
    return (
      <span className="folha__suave">
        {l.pessoa.portal === "no_portal"
          ? "Ainda não abriu"
          : `Ainda não abriu · ${minuscula(ACESSO_AO_PORTAL[l.pessoa.portal])}`}
      </span>
    );
  };

  const cabecalho = (
    <header className="folha__topo-do-mes">
      <Voltar rotulo="Voltar para a folha" onClick={onVoltar} />
      <span className="folha__topo-icone" aria-hidden="true">
        <IconeFolha tamanho={22} />
      </span>
      <div className="folha__titulos">
        <h1 id={FOLHA_TITULO_ID} className="folha__titulo" tabIndex={-1}>
          Holerites
        </h1>
        <p className="folha__subtitulo">{`Folha ${doMes(dados.competencia)}`}</p>
      </div>
      {semNada ? null : (
        <div className="folha__topo-acoes">
          {operar ? (
            <>
              <MenuDaFolha
                nome="Mais ações dos holerites"
                classe="folha__botao-icone"
                itens={acoesGerais}
              >
                <IconeMaisAcoes tamanho={18} />
              </MenuDaFolha>
              <Button
                variant={conferidas.length > 0 ? "secondary" : "primary"}
                onClick={onEnviar}
              >
                <IconeEnviarArquivo tamanho={16} />
                Enviar PDFs
              </Button>
              {conferidas.length > 0 ? (
                <Button onClick={() => setJanela({ tipo: "publicar" })}>
                  {`Publicar no Portal (${conferidas.length})`}
                </Button>
              ) : null}
            </>
          ) : null}
        </div>
      )}
    </header>
  );

  if (semNada)
    return (
      <div className="folha holerites">
        {cabecalho}
        <section className="holerites__comeco">
          <span className="holerites__soltar-icone" aria-hidden="true">
            <IconeEnviarArquivo tamanho={24} />
          </span>
          <h2>Envie os holerites da contabilidade</h2>
          <p className="folha__suave">
            Mande o PDF com todos juntos ou um por pessoa. O Evolli separa pelo
            CPF ou pela matrícula, compara com a folha e, depois da sua
            conferência, publica no Portal de cada um.
          </p>
          {operar ? (
            <Button onClick={onEnviar}>Enviar PDFs</Button>
          ) : (
            <p className="folha__suave">
              Nenhum holerite foi enviado para este mês.
            </p>
          )}
        </section>
        <section className="folha__secao" aria-labelledby="holerites-recebem">
          <div className="folha__secao-titulo">
            <h2 id="holerites-recebem">Quem recebe holerite nesta folha</h2>
          </div>
          <ul className="folha__lista" aria-labelledby="holerites-recebem">
            {CONTRATOS.map((k) => {
              const n = linhas.filter((l) =>
                k.cabe(l.pessoa.tipoVinculo),
              ).length;
              return n > 0 ? (
                <li key={k.rotulo}>
                  <span className="folha__item">
                    <strong>{k.rotulo}</strong>
                    <span className="folha__suave">{k.texto}</span>
                  </span>
                  <StatusBadge variant={k.recebe ? "info" : "neutral"}>
                    {pessoasNoTexto(n)}
                  </StatusBadge>
                </li>
              ) : null;
            })}
            {linhas.length === 0 ? (
              <li>
                <span className="folha__suave">
                  Ainda não há ninguém nesta folha.
                </span>
              </li>
            ) : null}
          </ul>
        </section>
      </div>
    );

  const paginasVisiveis = todasAsPaginas
    ? paginas
    : paginas.slice(0, PAGINAS_SEM_DONO);

  return (
    <div className="folha holerites">
      {cabecalho}

      {falhou ? (
        <div className="folha__erro" role="alert">
          <span>{falhou}</span>
          <Button variant="secondary" onClick={() => void onMudou()}>
            Tentar novamente
          </Button>
        </div>
      ) : null}

      {abas.length > 1 || tipo !== "mensal" ? (
        <div
          className="folha__pilulas"
          role="group"
          aria-label="Tipo de holerite"
        >
          {abas.map((a) => (
            <button
              key={a.tipo}
              type="button"
              aria-pressed={a.tipo === tipo}
              onClick={() => {
                setVisiveis(POR_VEZ);
                setFiltro("todos");
                onTipo(a.tipo);
              }}
            >
              {`${TIPO_DE_HOLERITE[a.tipo].rotulo} (${a.pessoas})`}
            </button>
          ))}
        </div>
      ) : null}

      <dl className="holerites__numeros">
        <div className="holerites__numero">
          <dt>Páginas enviadas</dt>
          <dd>{numeros.paginas}</dd>
          <dd className="folha__suave">
            {numeros.ultimoEnvio
              ? `${plural(numeros.envios, "envio", "envios")} · último em ${formatarInstante(numeros.ultimoEnvio)}`
              : "Nenhum envio da contabilidade"}
          </dd>
        </div>
        <div className="holerites__numero">
          <dt>Com holerite</dt>
          <dd>{`${numeros.separados} de ${numeros.recebem}`}</dd>
          <dd className="folha__suave">
            {numeros.recebem - numeros.separados > 0
              ? `${plural(numeros.recebem - numeros.separados, "pessoa sem holerite", "pessoas sem holerite")}`
              : "Ninguém de fora"}
          </dd>
        </div>
        <div className="holerites__numero">
          <dt>Precisam de atenção</dt>
          <dd>{numeros.atencao}</dd>
          <dd className="folha__suave">
            {paginas.length > 0
              ? `${plural(paginas.length, "página sem dono", "páginas sem dono")} na conta`
              : "Falta, diferença ou aviso"}
          </dd>
        </div>
        <div className="holerites__numero">
          <dt>No Portal</dt>
          <dd>{numeros.noPortal}</dd>
          <dd className="folha__suave">
            {numeros.noPortal > 0
              ? `${numeros.viram} de ${numeros.noPortal} ${numeros.viram === 1 ? "abriu" : "abriram"}`
              : "Nada publicado ainda"}
          </dd>
        </div>
      </dl>

      {paginas.length > 0 ? (
        <section
          className="folha__secao holerites__sem-dono"
          aria-labelledby="holerites-sem-dono"
        >
          <div className="folha__secao-titulo">
            <h2 id="holerites-sem-dono">
              {`Páginas que não ligamos a ninguém (${paginas.length})`}
            </h2>
            {operar ? (
              <div className="folha__acoes">
                {sugestoes.length > 0 ? (
                  <Button
                    variant="secondary"
                    onClick={() => setJanela({ tipo: "sugestoes" })}
                  >
                    {`Ligar pelas sugestões (${sugestoes.length})`}
                  </Button>
                ) : null}
                {paginas.length > 1 ? (
                  <Button
                    variant="subtle"
                    onClick={() => setJanela({ tipo: "descartar_paginas" })}
                  >
                    Descartar todas
                  </Button>
                ) : null}
              </div>
            ) : null}
          </div>
          <ul className="folha__lista" aria-labelledby="holerites-sem-dono">
            {paginasVisiveis.map((h) => {
              const motivo =
                MOTIVO_SEM_DONO[h.leitura.motivoSemDono ?? "sem_cpf"];
              const onde = paginasNoTexto(h);
              return (
                <li key={h.id}>
                  {operar ? (
                    <MiniaturaDoPdf
                      ler={() => cliente.arquivo(folhaId, h.id)}
                    />
                  ) : null}
                  <span className="folha__item">
                    <strong>{motivo.rotulo}</strong>
                    <span className="folha__suave">{motivo.texto}</span>
                    <span className="folha__suave holerites__nome-do-arquivo">
                      {`${onde}${h.leitura.cpfMascarado ? ` · CPF ${h.leitura.cpfMascarado}` : ""}`}
                    </span>
                  </span>
                  {operar ? (
                    <span className="folha__acoes">
                      <Button
                        variant="subtle"
                        aria-label={`Ver: ${onde}`}
                        onClick={() => setJanela({ tipo: "ver", holerite: h })}
                      >
                        Ver
                      </Button>
                      {/* Salário de colegas na página: não vai para ninguém. */}
                      {deVariasPessoas(h) ? null : (
                        <Button
                          variant="secondary"
                          aria-label={`Ligar a alguém: ${onde}`}
                          onClick={() =>
                            setJanela({ tipo: "ligar", holerite: h })
                          }
                        >
                          Ligar a alguém
                        </Button>
                      )}
                      <Button
                        variant="subtle"
                        aria-label={`Descartar: ${onde}`}
                        onClick={() =>
                          setJanela({ tipo: "descartar_pagina", holerite: h })
                        }
                      >
                        Descartar
                      </Button>
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ul>
          {paginas.length > PAGINAS_SEM_DONO ? (
            <div className="folha__acoes">
              <Button
                variant="subtle"
                onClick={() => setTodasAsPaginas((v) => !v)}
              >
                {todasAsPaginas
                  ? "Mostrar menos"
                  : `Mostrar todas as ${paginas.length}`}
              </Button>
            </div>
          ) : null}
        </section>
      ) : null}

      <section className="folha__secao" aria-labelledby="holerites-pessoas">
        <div className="folha__secao-titulo">
          <h2 id="holerites-pessoas">Pessoas</h2>
          {operar && pendentes.length > 1 ? (
            <Button
              variant="secondary"
              onClick={() => setJanela({ tipo: "conferir" })}
            >
              {`Conferir em lote (${pendentes.length})`}
            </Button>
          ) : null}
        </div>
        <div className="folha__filtros">
          <input
            type="search"
            className="folha__busca"
            aria-label="Buscar pessoa"
            placeholder={
              operar ? "Nome, matrícula ou CPF" : "Nome ou matrícula"
            }
            value={busca}
            onChange={(e) => {
              setBusca(e.target.value);
              setVisiveis(POR_VEZ);
            }}
          />
          <div
            className="folha__pilulas"
            role="group"
            aria-label="Filtrar os holerites"
          >
            {FILTROS.map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={f === filtro}
                onClick={() => {
                  setFiltro(f);
                  setVisiveis(POR_VEZ);
                }}
              >
                {`${FILTRO_DA_LISTA[f]} (${linhas.filter((l) => noFiltroDaLista(l, f)).length})`}
              </button>
            ))}
          </div>
        </div>
        <div className="folha__tabela-caixa holerites__tabela-caixa">
          <table
            className="folha__tabela holerites__tabela"
            aria-labelledby="holerites-pessoas"
          >
            <thead>
              <tr>
                <th scope="col">Colaborador</th>
                <th scope="col">Origem</th>
                <th scope="col" className="folha__valor">
                  Líquido
                </th>
                <th scope="col">Situação</th>
                <th scope="col">Acompanhamento</th>
                <th scope="col">
                  <span className="folha__so-leitor">Ações</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {filtradas.length === 0 ? (
                <tr>
                  <td colSpan={6} className="folha__suave">
                    {procurarCpf
                      ? "Procurando pelo CPF…"
                      : "Ninguém com esse filtro."}
                  </td>
                </tr>
              ) : null}
              {filtradas.slice(0, visiveis).map((l) => {
                const h = l.atual;
                const selo = seloDaLinha(l);
                const acoes = acoesDaLinha(l);
                return (
                  <tr key={l.pessoa.colaboradorId}>
                    <th scope="row">
                      <span className="folha__pessoa">
                        <strong>{l.pessoa.nome}</strong>
                        <span className="folha__suave">
                          {[
                            l.pessoa.matricula
                              ? `Matrícula ${l.pessoa.matricula}`
                              : null,
                            l.foraDaFolha ? "fora da folha deste mês" : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </span>
                    </th>
                    <td data-rotulo="Origem">
                      {h ? (
                        <span className="folha__pessoa">
                          <span>
                            {h.leitura.avisos.includes("pagina_juntada")
                              ? "Páginas juntadas"
                              : h.origem === "individual"
                                ? "Enviado à parte"
                                : "Contabilidade"}
                          </span>
                          <span className="folha__suave">
                            {`${plural(h.paginas.length, "página", "páginas")}${(h.versao ?? 1) > 1 ? ` · versão ${h.versao}` : ""}`}
                          </span>
                        </span>
                      ) : l.pelaFichaEm ? (
                        "Ficha da pessoa"
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="folha__valor" data-rotulo="Líquido">
                      <span className="holerites__com-folha">
                        {h && h.leitura.liquido !== null
                          ? formatarCentavos(h.leitura.liquido)
                          : "—"}
                        {h &&
                        l.pessoa.liquido !== null &&
                        valoresComparados(h, l.pessoa).some(
                          (v) => v.id === "liquido" && v.difere,
                        ) ? (
                          <span className="holerites__da-folha">
                            {`Folha: ${formatarCentavos(l.pessoa.liquido)}`}
                          </span>
                        ) : null}
                      </span>
                    </td>
                    <td data-rotulo="Situação">
                      <StatusBadge variant={selo.tom}>
                        {selo.rotulo}
                      </StatusBadge>
                    </td>
                    <td data-rotulo="Acompanhamento">{acompanhamento(l)}</td>
                    <td className="folha__mes-acoes">
                      {acoes.length > 0 ? (
                        <MenuDaFolha
                          nome={`Ações de ${l.pessoa.nome}`}
                          classe="folha__botao-icone"
                          itens={acoes}
                        >
                          <IconeMaisAcoes tamanho={18} />
                        </MenuDaFolha>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {filtradas.length > visiveis ? (
          <div className="folha__paginacao">
            <span className="folha__suave">
              {`Mostrando ${visiveis} de ${filtradas.length}`}
            </span>
            <Button
              variant="secondary"
              onClick={() => setVisiveis((v) => v + POR_VEZ)}
            >
              Mostrar mais
            </Button>
          </div>
        ) : null}
      </section>

      <p className="folha__rodape">
        <IconeInformacao tamanho={16} />
        <span>
          O holerite é o PDF da contabilidade: o Evolli separa, confere com a
          folha e publica, mas não gera nem altera o documento.
        </span>
      </p>

      <JanelaAberta
        janela={janela}
        cliente={cliente}
        folhaId={folhaId}
        dados={dados}
        tipo={tipo}
        partes={{
          emConf,
          paginas,
          pendentes,
          conferidas,
          naoAbriram,
          sugestoes,
        }}
        operar={operar}
        descartar={descartar}
        onJanela={setJanela}
        onFechar={fechar}
        onFeito={feito}
        onFalhou={falhouNoMeio}
      />
    </div>
  );
}

function JanelaAberta({
  janela,
  cliente,
  folhaId,
  dados,
  tipo,
  partes,
  operar,
  descartar,
  onJanela,
  onFechar,
  onFeito,
  onFalhou,
}: {
  readonly janela: Janela | null;
  readonly cliente: ClienteDosHolerites;
  readonly folhaId: string;
  readonly dados: HoleritesDaFolha;
  readonly tipo: TipoDeHolerite;
  readonly partes: {
    readonly emConf: readonly Holerite[];
    readonly paginas: readonly Holerite[];
    readonly pendentes: readonly Holerite[];
    readonly conferidas: readonly LinhaDaLista[];
    readonly naoAbriram: readonly LinhaDaLista[];
    readonly sugestoes: ReturnType<typeof ligacoesSugeridas>;
  };
  readonly operar: boolean;
  readonly descartar: (
    ids: readonly string[],
    motivo: string,
  ) => Promise<number>;
  readonly onJanela: (j: Janela) => void;
  readonly onFechar: () => void;
  readonly onFeito: (titulo: string, texto?: string) => void;
  readonly onFalhou: (titulo: string, texto: string) => void;
}) {
  const aberto = janela && "holerite" in janela ? janela.holerite.id : null;
  const ler = useCallback(
    () => cliente.arquivo(folhaId, aberto!),
    [cliente, folhaId, aberto],
  );
  if (!janela) return null;
  const base = { cliente, folhaId, onFechar, onFeito };
  switch (janela.tipo) {
    case "conferir":
      return (
        <JanelaDeConferirTodos
          {...base}
          prontos={partes.pendentes.filter(semPendencia)}
          comDiferenca={partes.pendentes.filter(soDiferenca)}
          outros={
            partes.pendentes.filter((h) => !semPendencia(h) && !soDiferenca(h))
              .length
          }
        />
      );
    case "publicar":
      return (
        <JanelaDePublicar
          {...base}
          linhas={partes.conferidas}
          onFalhou={onFalhou}
        />
      );
    case "lembrar":
      return (
        <JanelaDeConfirmar
          titulo="Lembrar quem não abriu?"
          texto={`${plural(partes.naoAbriram.length, "pessoa que já acessa o Portal recebe", "pessoas que já acessam o Portal recebem")} um e-mail dizendo que o holerite está lá, sem valores.`}
          confirmar="Enviar lembrete"
          fazer={async () => {
            const r = await cliente.lembrar(folhaId, tipo);
            if (r.lembrados === 0)
              onFalhou(
                "Nenhum lembrete saiu",
                "O e-mail não está disponível agora ou ninguém falta abrir.",
              );
            else
              onFeito(
                plural(r.lembrados, "lembrete enviado", "lembretes enviados"),
                r.semAcesso > 0
                  ? `${plural(r.semAcesso, "pessoa não recebeu: falta o acesso ao Portal ou o e-mail", "pessoas não receberam: falta o acesso ao Portal ou o e-mail")}.`
                  : undefined,
              );
          }}
          onFechar={onFechar}
        />
      );
    case "remover":
      return (
        <JanelaDeRemoverEmConferencia
          {...base}
          ligados={partes.emConf}
          paginas={partes.paginas}
        />
      );
    case "descartar_paginas":
      return (
        <JanelaDeConfirmar
          titulo={`Descartar ${plural(partes.paginas.length, "página", "páginas")} sem dono?`}
          texto="Elas saem da lista e não vão para ninguém. Para recuperar, envie o PDF de novo."
          confirmar="Descartar todas"
          perigo
          fazer={async () => {
            let n = 0;
            for (let i = 0; i < partes.paginas.length; i += 500)
              n += await descartar(
                partes.paginas.slice(i, i + 500).map((h) => h.id),
                "Página descartada pelo RH",
              );
            onFeito(plural(n, "página descartada", "páginas descartadas"));
          }}
          onFechar={onFechar}
        />
      );
    case "descartar_pagina":
      return (
        <JanelaDeConfirmar
          titulo="Descartar esta página?"
          texto={`${paginasNoTexto(janela.holerite)} sai da lista e não vai para ninguém. Para recuperar, envie o PDF de novo.`}
          confirmar="Descartar"
          perigo
          fazer={async () => {
            await descartar(
              [janela.holerite.id],
              janela.holerite.leitura.motivoSemDono === "listagem"
                ? "Resumo da folha ignorado"
                : "Página descartada pelo RH",
            );
            onFeito("Página descartada");
          }}
          onFechar={onFechar}
        />
      );
    case "sugestoes":
      return (
        <JanelaDeConfirmar
          titulo={`Ligar ${plural(partes.sugestoes.length, "página", "páginas")} pelas sugestões?`}
          texto="Cada página tem só uma pessoa possível, que ainda está sem holerite. Elas continuam em conferência para você olhar uma a uma."
          confirmar="Ligar"
          fazer={async () => {
            let n = 0;
            for (const s of partes.sugestoes) {
              try {
                await cliente.ligar(folhaId, s.holeriteId, {
                  colaboradorId: s.colaboradorId,
                });
                n += 1;
              } catch {
                // A página que não ligou continua na lista.
              }
            }
            if (n === 0)
              onFalhou("Nenhuma página foi ligada", "Tente ligar uma a uma.");
            else onFeito(plural(n, "página ligada", "páginas ligadas"));
          }}
          onFechar={onFechar}
        />
      );
    case "um":
      return (
        <JanelaDeUmHolerite
          {...base}
          pessoa={janela.linha.pessoa}
          tipo={tipo}
          competencia={dados.competencia}
          jaNoPortal={janela.linha.noPortal !== null}
        />
      );
    case "historico":
      return (
        <PainelDasVersoes
          linha={janela.linha}
          tipo={tipo}
          onVer={operar ? (h) => onJanela({ tipo: "ver", holerite: h }) : null}
          onFechar={onFechar}
        />
      );
    case "retirar":
      return (
        <JanelaDeRetirar
          {...base}
          nome={janela.linha.pessoa.nome}
          holerite={janela.linha.noPortal!}
        />
      );
    case "descartar":
      return (
        <JanelaDeConfirmar
          titulo={`Remover o holerite de ${janela.linha.pessoa.nome}?`}
          texto={
            janela.linha.noPortal
              ? "A versão em conferência sai. A que está no Portal continua lá."
              : "A pessoa fica sem holerite até um novo envio."
          }
          confirmar="Remover"
          perigo
          fazer={async () => {
            await descartar([janela.linha.atual!.id], "Removido pelo RH");
            onFeito("Holerite removido da conferência");
          }}
          onFechar={onFechar}
        />
      );
    case "ligar":
      return (
        <JanelaDeLigar
          cliente={cliente}
          folhaId={folhaId}
          dados={dados}
          holerite={janela.holerite}
          onDescartar={
            janela.holerite.colaboradorId === null
              ? () =>
                  onJanela({
                    tipo: "descartar_pagina",
                    holerite: janela.holerite,
                  })
              : null
          }
          onFechar={onFechar}
          onFeito={onFeito}
        />
      );
    case "ver": {
      const h = janela.holerite;
      const dono = dados.pessoas.find(
        (p) => p.colaboradorId === h.colaboradorId,
      )?.nome;
      const titulo = dono ? `Holerite de ${dono}` : "Página sem dono";
      return (
        <Modal
          aberto
          largura="larga"
          titulo={titulo}
          descricao={paginasNoTexto(h)}
          onFechar={onFechar}
        >
          <VisorDePdf nome={titulo} ler={ler} />
        </Modal>
      );
    }
  }
}

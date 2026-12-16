/**
 * T258 (entrega 7, P-47 e P-48) — enviar os PDFs da contabilidade: escolher o
 * tipo e os arquivos, ler e separar no navegador, confirmar o que destoa
 * (outro mês, outra empresa, outro tipo) e guardar um PDF por pessoa.
 */
import { type DragEvent, useEffect, useId, useRef, useState } from "react";
import { useEdicaoEmAndamento } from "../../../app/edicoesPendentes";
import { useGuardaDeSaida } from "../../../app/guardaDeSaida";
import type {
  ClienteDosHolerites,
  HoleritesDaFolha,
  TipoDeHolerite,
} from "../../../api/holeritesClient";
import { Button, StatusBadge } from "../../../components";
import {
  formatarCompetenciaPorExtenso,
  formatarInstante,
} from "../../../format/data";
import { plural } from "../../../format/plural";
import {
  IconeAviso,
  IconeEnviarArquivo,
  IconeInformacao,
  IconeRemover,
} from "../../../ui/icones";
import { Voltar } from "../comunsDaFolha";
import { FOLHA_TITULO_ID, mensagemDoErro } from "../textosDaFolha";
import {
  FalhasDoEnvio,
  PassosDoEnvio,
  PerguntaDoDesencontro,
  SenhaDoArquivo,
} from "./PartesDoEnvio";
import type { Avisar } from "./HoleritesTela";
import {
  type ArquivoDoEnvio,
  MAXIMO_DE_ARQUIVOS,
  comProblema,
  prontos,
  receberArquivos,
  verificarArquivo,
} from "./arquivosDoEnvio";
import {
  type FalhaAoGuardar,
  type ParaGuardar,
  guardarHolerites,
} from "./guardarHolerites";
import {
  type Desencontro,
  type HoleriteLido,
  type PaginaDoPdf,
  comOutroTipo,
  desencontroDoEnvio,
  separarHolerites,
} from "./leituraDoPdf";
import { MontadorDeHolerites, lerPaginas } from "./pdfNoNavegador";
import { TIPOS } from "./regrasDosHolerites";
import {
  SITUACAO_DO_ARQUIVO,
  TIPO_DE_HOLERITE,
  doMes,
} from "./textosDosHolerites";

type Etapa =
  | { readonly tela: "escolha" }
  | { readonly tela: "lendo"; readonly feitas: number; readonly total: number }
  | {
      readonly tela: "pergunta";
      readonly lidos: readonly HoleriteLido[];
      readonly desencontro: Desencontro;
    }
  | {
      readonly tela: "guardando";
      readonly feitos: number;
      readonly total: number;
    }
  | {
      readonly tela: "fim";
      readonly tipo: TipoDeHolerite;
      readonly envioId: string;
      readonly separados: number;
      readonly semDono: number;
      readonly falhas: readonly FalhaAoGuardar[];
    };

const tamanho = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

export function EnviarHolerites({
  cliente,
  folhaId,
  dados,
  tipoInicial,
  onVoltar,
  onEnviado,
  onVerLista,
  onAviso,
}: {
  readonly cliente: ClienteDosHolerites;
  readonly folhaId: string;
  readonly dados: HoleritesDaFolha;
  readonly tipoInicial: TipoDeHolerite;
  readonly onVoltar: () => void;
  /** Recarrega a lista depois de guardar. */
  readonly onEnviado: () => Promise<void>;
  readonly onVerLista: (tipo: TipoDeHolerite) => void;
  readonly onAviso: Avisar;
}) {
  const id = useId();
  const guarda = useGuardaDeSaida();
  const [tipo, setTipo] = useState(tipoInicial);
  const [arquivos, setArquivos] = useState<readonly ArquivoDoEnvio[]>([]);
  const [etapa, setEtapa] = useState<Etapa>({ tela: "escolha" });
  const [arrastando, setArrastando] = useState(false);
  const [recusa, setRecusa] = useState<string | null>(null);
  const campo = useRef<HTMLInputElement>(null);
  const montador = useRef<MontadorDeHolerites | null>(null);
  const usados = useRef<readonly ArquivoDoEnvio[]>([]);
  // A lista de agora, para o trabalho em andamento (vários em sequência).
  const agora = useRef<readonly ArquivoDoEnvio[]>([]);
  const vivo = useRef(true);

  useEffect(() => {
    vivo.current = true;
    return () => {
      vivo.current = false;
      for (const a of agora.current) a.pdf?.fechar();
    };
  }, []);

  useEdicaoEmAndamento("Envio de holerites", {
    pendente:
      etapa.tela === "fim" ? etapa.falhas.length > 0 : arquivos.length > 0,
    salvando: etapa.tela === "lendo" || etapa.tela === "guardando",
    aviso: "O que ainda não foi guardado precisará ser enviado de novo.",
  });
  // Vai para a lista só depois de a guarda saber que terminou (o efeito acima).
  const terminou =
    etapa.tela === "fim" && etapa.falhas.length === 0 ? etapa.tipo : null;
  const verLista = useRef(onVerLista);
  verLista.current = onVerLista;
  useEffect(() => {
    if (terminou) verLista.current(terminou);
  }, [terminou]);

  const mudarLista = (nova: readonly ArquivoDoEnvio[]) => {
    agora.current = nova;
    setArquivos(nova);
  };
  const trocar = (a: ArquivoDoEnvio) =>
    mudarLista(agora.current.map((x) => (x.id === a.id ? a : x)));

  async function verificar(a: ArquivoDoEnvio, senha?: string) {
    const enviados = new Map(
      dados.envios.flatMap((e) =>
        e.arquivos.map((x) => [x.impressao, e.em] as const),
      ),
    );
    const noEnvio = new Map(
      prontos(agora.current).map((x) => [x.impressao!, x.nome] as const),
    );
    const feito = await verificarArquivo(a, noEnvio, enviados, senha);
    // Saiu da tela ou da lista enquanto abria.
    if (!vivo.current || !agora.current.some((x) => x.id === a.id))
      return feito.pdf?.fechar();
    trocar(feito);
  }

  async function receber(escolhidos: readonly File[]) {
    if (escolhidos.length === 0) return;
    setRecusa(null);
    const novos = await receberArquivos(escolhidos);
    if (!vivo.current) return;
    const cabem = Math.max(0, MAXIMO_DE_ARQUIVOS - agora.current.length);
    if (novos.length > cabem)
      setRecusa(
        `Um envio leva até ${MAXIMO_DE_ARQUIVOS} arquivos. ${plural(novos.length - cabem, "arquivo ficou", "arquivos ficaram")} de fora: envie depois deste.`,
      );
    const entram = novos.slice(0, cabem);
    mudarLista([...agora.current, ...entram]);
    for (const a of entram)
      if (a.situacao === "verificando" && vivo.current) await verificar(a);
  }

  const reabrir = (a: ArquivoDoEnvio, senha?: string) => {
    trocar({ ...a, situacao: "verificando" });
    void verificar(a, senha);
  };

  /** Tira do envio; o repetido dele, se houver, entra no lugar. */
  const tirar = (a: ArquivoDoEnvio) => {
    a.pdf?.fechar();
    mudarLista(agora.current.filter((x) => x.id !== a.id));
    const igual =
      a.situacao === "pronto"
        ? agora.current.find(
            (x) => x.situacao === "repetido" && x.impressao === a.impressao,
          )
        : undefined;
    if (igual) reabrir({ ...igual, igualA: null });
  };

  const bons = prontos(arquivos);
  const ruins = comProblema(arquivos);
  const verificando = arquivos.some((a) => a.situacao === "verificando");

  async function separar() {
    const lista = prontos(agora.current);
    if (lista.length === 0) return;
    setRecusa(null);
    const total = lista.reduce((s, a) => s + a.pdf!.paginas, 0);
    setEtapa({ tela: "lendo", feitas: 0, total });
    try {
      const cadastro = await cliente.cadastro(folhaId);
      const paginas: PaginaDoPdf[][] = [];
      let antes = 0;
      for (const a of lista) {
        const base = antes;
        paginas.push(
          await lerPaginas(
            a.pdf!,
            (n) => {
              if (vivo.current)
                setEtapa({ tela: "lendo", feitas: base + n, total });
            },
            () => !vivo.current,
          ),
        );
        if (!vivo.current) return;
        antes += a.pdf!.paginas;
      }
      const { holerites } = separarHolerites(paginas, cadastro, tipo);
      usados.current = lista;
      montador.current = new MontadorDeHolerites(lista.map((a) => a.pdf!));
      if (holerites.length === 0) {
        setRecusa("As páginas enviadas estão em branco.");
        setEtapa({ tela: "escolha" });
        return;
      }
      const desencontro = desencontroDoEnvio(holerites);
      if (desencontro.competencia || desencontro.outroCnpj || desencontro.tipo)
        setEtapa({ tela: "pergunta", lidos: holerites, desencontro });
      else await guardar(holerites, tipo);
    } catch (e) {
      if (!vivo.current) return;
      setRecusa(
        mensagemDoErro(e, "Não foi possível ler os arquivos. Tente de novo."),
      );
      setEtapa({ tela: "escolha" });
    }
  }

  const guardar = (lidos: readonly HoleriteLido[], noTipo: TipoDeHolerite) =>
    enviar(
      lidos.map((h) => ({ ...h, id: crypto.randomUUID() })),
      noTipo,
      null,
      { separados: 0, semDono: 0 },
    );

  async function enviar(
    itens: readonly ParaGuardar[],
    noTipo: TipoDeHolerite,
    envioId: string | null,
    ja: { readonly separados: number; readonly semDono: number },
  ) {
    const total = itens.length;
    setEtapa({ tela: "guardando", feitos: 0, total });
    try {
      const r = await guardarHolerites({
        cliente,
        folhaId,
        tipo: noTipo,
        origem: "contabilidade",
        arquivos: usados.current.map((a) => ({
          nome: a.nome,
          paginas: a.pdf!.paginas,
          tamanho: a.tamanho,
          impressao: a.impressao!,
        })),
        itens,
        montar: (item) => montador.current!.montar(item),
        envioId,
        aoAvancar: (feitos) => {
          if (vivo.current) setEtapa({ tela: "guardando", feitos, total });
        },
      });
      await onEnviado();
      if (!vivo.current) return;
      const falhou = new Set(r.falhas.map((f) => f.item.id));
      const certos = itens.filter((i) => !falhou.has(i.id));
      const ligados = certos.filter((i) => i.colaboradorId !== null).length;
      const separados = ja.separados + ligados;
      const semDono = ja.semDono + certos.length - ligados;
      setEtapa({
        tela: "fim",
        tipo: noTipo,
        envioId: r.envioId,
        separados,
        semDono,
        falhas: r.falhas,
      });
      if (r.falhas.length > 0) return;
      onAviso(
        plural(separados, "holerite separado", "holerites separados"),
        "sucesso",
        semDono > 0
          ? `${plural(semDono, "página sem dono", "páginas sem dono")} para ligar`
          : undefined,
      );
    } catch (e) {
      if (!vivo.current) return;
      setRecusa(mensagemDoErro(e, "Não foi possível começar o envio."));
      setEtapa({ tela: "escolha" });
    }
  }

  const mes = formatarCompetenciaPorExtenso(dados.competencia);

  return (
    <div className="folha holerites">
      <header className="folha__topo-do-mes">
        <Voltar
          rotulo="Voltar para os holerites"
          onClick={() => guarda.solicitarSaida({ executar: onVoltar })}
        />
        <div className="folha__titulos">
          <h1 id={FOLHA_TITULO_ID} className="folha__titulo" tabIndex={-1}>
            Enviar os holerites da contabilidade
          </h1>
          <p className="folha__subtitulo">
            {`Folha ${doMes(dados.competencia)} · o Evolli separa um PDF por pessoa, e nada chega a ninguém antes da sua conferência`}
          </p>
        </div>
      </header>

      {recusa ? (
        <p className="folha__nota folha__nota--alerta" role="alert">
          <IconeAviso tamanho={16} />
          <span>{recusa}</span>
        </p>
      ) : null}

      {etapa.tela === "lendo" ? (
        <PassosDoEnvio
          atual="lendo"
          feitos={etapa.feitas}
          total={etapa.total}
          texto={`Página ${Math.min(etapa.feitas + 1, etapa.total)} de ${etapa.total}`}
        />
      ) : etapa.tela === "guardando" ? (
        <PassosDoEnvio
          atual="guardando"
          feitos={etapa.feitos}
          total={etapa.total}
          texto={`${etapa.feitos} de ${plural(etapa.total, "PDF", "PDFs")}`}
        />
      ) : etapa.tela === "fim" ? (
        etapa.falhas.length > 0 ? (
          <FalhasDoEnvio
            falhas={etapa.falhas}
            guardados={etapa.separados + etapa.semDono}
            nomeDe={(i) =>
              dados.pessoas.find((p) => p.colaboradorId === i.colaboradorId)
                ?.nome ??
              `Página ${i.partes[0]!.pagina} de ${usados.current[i.partes[0]!.arquivo]!.nome}`
            }
            onDeNovo={() =>
              void enviar(
                etapa.falhas.map((f) => f.item),
                tipo,
                etapa.envioId,
                etapa,
              )
            }
            onVerLista={() =>
              guarda.solicitarSaida({ executar: () => onVerLista(tipo) })
            }
          />
        ) : null
      ) : (
        <>
          <section className="folha__secao" aria-labelledby={`${id}-tipo`}>
            <div className="folha__secao-titulo">
              <h2 id={`${id}-tipo`}>Que holerite é este?</h2>
            </div>
            <div
              className="folha__pilulas"
              role="group"
              aria-labelledby={`${id}-tipo`}
            >
              {TIPOS.map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={t === tipo}
                  onClick={() => setTipo(t)}
                >
                  {TIPO_DE_HOLERITE[t].rotulo}
                </button>
              ))}
            </div>
            <p className="folha__suave">
              {`${TIPO_DE_HOLERITE[tipo].texto}. Tipos diferentes ficam lado a lado no Portal; do mesmo tipo, o novo substitui o anterior.`}
            </p>
          </section>

          <section className="folha__secao" aria-labelledby={`${id}-arquivos`}>
            <div className="folha__secao-titulo">
              <h2 id={`${id}-arquivos`}>Arquivos</h2>
              {arquivos.length > 0 ? (
                <span className="folha__selos">
                  <StatusBadge variant="success">
                    {plural(bons.length, "pronto", "prontos")}
                  </StatusBadge>
                  {ruins.length > 0 ? (
                    <StatusBadge variant="danger">
                      {`${ruins.length} com problema`}
                    </StatusBadge>
                  ) : null}
                </span>
              ) : null}
            </div>
            <div
              className={
                arrastando
                  ? "holerites__soltar holerites__soltar--arrastando"
                  : "holerites__soltar"
              }
              onDragOver={(e: DragEvent) => {
                e.preventDefault();
                setArrastando(true);
              }}
              onDragLeave={() => setArrastando(false)}
              onDrop={(e: DragEvent) => {
                e.preventDefault();
                setArrastando(false);
                void receber([...e.dataTransfer.files]);
              }}
            >
              <span className="holerites__soltar-icone" aria-hidden="true">
                <IconeEnviarArquivo tamanho={22} />
              </span>
              <strong>Arraste os PDFs para cá ou escolha no computador</strong>
              <span className="folha__suave">
                Um PDF com todos ou um por pessoa. PDF ou .zip, até 500 arquivos
                por vez e 50 MB por PDF. O nome do arquivo não importa: vale o
                CPF ou a matrícula de dentro.
              </span>
              <input
                ref={campo}
                type="file"
                hidden
                multiple
                accept=".pdf,.zip,application/pdf,application/zip"
                aria-label="PDFs da contabilidade"
                onChange={(e) => {
                  const escolhidos = [...(e.currentTarget.files ?? [])];
                  e.currentTarget.value = "";
                  void receber(escolhidos);
                }}
              />
              <Button
                variant="secondary"
                onClick={() => campo.current?.click()}
              >
                Escolher arquivos
              </Button>
            </div>

            {arquivos.length > 0 ? (
              <ul className="folha__lista" aria-label="Arquivos do envio">
                {/* Com problema primeiro: é o que pede ação. */}
                {[...ruins, ...arquivos.filter((a) => !ruins.includes(a))].map(
                  (a) => (
                    <li key={a.id}>
                      <span className="folha__item">
                        <strong className="holerites__nome-do-arquivo">
                          {a.nome}
                        </strong>
                        <span
                          className={
                            ruins.includes(a)
                              ? "holerites__problema"
                              : "folha__suave"
                          }
                        >
                          {a.situacao === "pronto"
                            ? `${plural(a.pdf!.paginas, "página", "páginas")} · ${tamanho(a.tamanho)}`
                            : a.situacao === "repetido"
                              ? `Igual a ${a.igualA}. Vamos usar só um.`
                              : SITUACAO_DO_ARQUIVO[a.situacao]}
                        </span>
                        {a.jaEnviadoEm ? (
                          <span className="folha__suave">
                            {`Já enviado em ${formatarInstante(a.jaEnviadoEm)}. Enviar de novo cria uma nova versão para as pessoas.`}
                          </span>
                        ) : null}
                        {a.situacao === "senha" ||
                        a.situacao === "senha_incorreta" ? (
                          <SenhaDoArquivo
                            nome={a.nome}
                            onAbrir={(senha) => reabrir(a, senha)}
                          />
                        ) : null}
                      </span>
                      <span className="folha__acoes">
                        {a.situacao === "sem_leitor" ? (
                          <Button
                            variant="secondary"
                            onClick={() => reabrir(a)}
                          >
                            Tentar de novo
                          </Button>
                        ) : null}
                        <button
                          type="button"
                          className="folha__botao-icone"
                          aria-label={`Tirar ${a.nome} do envio`}
                          title="Tirar do envio"
                          onClick={() => tirar(a)}
                        >
                          <IconeRemover tamanho={18} />
                        </button>
                      </span>
                    </li>
                  ),
                )}
              </ul>
            ) : null}
          </section>

          <p className="folha__nota">
            <IconeInformacao tamanho={16} />
            <span>
              {`Esperamos holerites de ${mes}. Se o PDF for de outro mês ou de outra empresa, avisamos antes de separar. A leitura acontece no seu navegador; página escaneada fica sem dono para você ligar.`}
            </span>
          </p>

          <div className="folha__acoes holerites__rodape">
            <Button
              disabled={bons.length === 0 || verificando}
              aria-busy={verificando || undefined}
              onClick={() => void separar()}
            >
              {verificando
                ? "Verificando os arquivos…"
                : bons.length > 1
                  ? `Separar ${bons.length} arquivos`
                  : "Separar holerites"}
            </Button>
          </div>
        </>
      )}

      {etapa.tela === "pergunta" ? (
        <PerguntaDoDesencontro
          desencontro={etapa.desencontro}
          tipo={tipo}
          mes={mes}
          onCancelar={() => setEtapa({ tela: "escolha" })}
          onSeguir={(novo) => {
            setTipo(novo);
            void guardar(
              novo === tipo
                ? etapa.lidos
                : etapa.lidos.map((h) => comOutroTipo(h, novo)),
              novo,
            );
          }}
        />
      ) : null}
    </div>
  );
}

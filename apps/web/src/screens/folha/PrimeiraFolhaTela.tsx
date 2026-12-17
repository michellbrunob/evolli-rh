/**
 * T258 — primeira folha numa tela só (paridade P-08): competência, datas,
 * quem faz e observações em cartões numerados, com um resumo ao lado que se
 * atualiza enquanto se escolhe (datas, quem entra, quem fica de fora e os
 * salários do cadastro) e a barra com "Gerar folha" sempre à vista. Gerar
 * leva à geração e ao êxito (`GeracaoDaFolha`).
 */
import { type ReactNode, useEffect, useId, useState } from "react";
import type { ClienteDaFolha, PreviaDaAbertura } from "../../api/folhaClient";
import { Button, FormField, StatusBadge } from "../../components";
import {
  diaPorExtensoComSemana,
  formatarCompetenciaPorExtenso,
  formatarDiaCivil,
} from "../../format/data";
import { formatarCentavos } from "../../format/moeda";
import { plural } from "../../format/plural";
import { IconeAviso, IconeFolha, IconeInformacao } from "../../ui/icones";
import { Esqueleto } from "../../ui/movimento";
import {
  Avatares,
  Voltar,
  foraDoMes,
  textoDeQuemFicaFora,
} from "./comunsDaFolha";
import { GeracaoDaFolha } from "./GeracaoDaFolha";
import {
  CampoDasObservacoes,
  CamposDasDatas,
  CamposDeQuemFaz,
  type ErrosDosCampos,
  type ValoresDeQuemFaz,
  diasDe,
  paraSalvar,
  validarQuemFaz,
  valoresDeQuemFaz,
} from "./QuemFazEDatas";
import { nomeDoMes } from "./regrasDoAno";
import {
  FOLHA_TITULO_ID,
  RESPONSAVEL_DA_FOLHA,
  mensagemDoErro,
} from "./textosDaFolha";

const MESES = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

/** "05/01/2027 · terça-feira". */
function diaComSemana(d: string | null | undefined): string | undefined {
  if (!d) return undefined;
  const nome = diaPorExtensoComSemana(d).split(",")[0]!.toLowerCase();
  const semana = ["sábado", "domingo"].includes(nome) ? nome : `${nome}-feira`;
  return `${formatarDiaCivil(d)} · ${semana}`;
}

function Cartao({
  numero,
  titulo,
  texto,
  children,
}: {
  readonly numero: number;
  readonly titulo: string;
  readonly texto?: string;
  readonly children: ReactNode;
}) {
  const id = useId();
  return (
    <section className="folha__etapa" aria-labelledby={id}>
      <div className="folha__etapa-topo">
        <span className="folha__etapa-numero" aria-hidden="true">
          {numero}
        </span>
        <div>
          <h2 id={id}>{titulo}</h2>
          {texto ? <p className="folha__suave">{texto}</p> : null}
        </div>
      </div>
      {children}
    </section>
  );
}

export function PrimeiraFolhaTela({
  cliente,
  hoje,
  onVoltar,
  onAbrir,
  onVerFora,
  onCadastrar,
  onAviso,
}: {
  readonly cliente: ClienteDaFolha;
  /** A competência de hoje (AAAA-MM). */
  readonly hoje: string;
  readonly onVoltar: () => void;
  readonly onAbrir: (folhaId: string) => void;
  readonly onVerFora: (folhaId: string) => void;
  /** Ninguém para incluir: o cadastro de colaboradores. */
  readonly onCadastrar: () => void;
  readonly onAviso: (titulo: string, tom?: "sucesso" | "erro") => void;
}) {
  const id = useId();
  const anoDeHoje = Number(hoje.slice(0, 4));
  const [mes, setMes] = useState(Number(hoje.slice(5, 7)));
  const [ano, setAno] = useState(anoDeHoje);
  const [valores, setValores] = useState<ValoresDeQuemFaz | null>(null);
  const [podeEditar, setPodeEditar] = useState(true);
  const [falhou, setFalhou] = useState<string | null>(null);
  const [previa, setPrevia] = useState<PreviaDaAbertura | null>(null);
  const [previaFalhou, setPreviaFalhou] = useState(false);
  // Cada "Tentar novamente" busca de novo.
  const [tentativa, setTentativa] = useState(0);
  const [recusas, setRecusas] = useState<ErrosDosCampos>({});
  const [tentou, setTentou] = useState(false);
  const [gerando, setGerando] = useState(false);

  const competencia = `${ano}-${String(mes).padStart(2, "0")}`;

  useEffect(() => {
    let vivo = true;
    cliente
      .configuracao()
      .then((c) => {
        if (!vivo) return;
        setValores(valoresDeQuemFaz(c));
        setPodeEditar(c.permissoes.editar);
      })
      .catch((e: unknown) => {
        if (vivo)
          setFalhou(mensagemDoErro(e, "Não foi possível carregar a folha."));
      });
    return () => {
      vivo = false;
    };
  }, [cliente, tentativa]);

  // O resumo acompanha o que se escolhe, com uma pequena espera.
  const dias = valores ? diasDe(valores) : null;
  const chave = dias
    ? `${competencia}|${dias.diaFechamento}|${dias.diaPagamento}|${dias.pagamentoMesSeguinte}`
    : null;
  useEffect(() => {
    if (!dias || chave === null) return undefined;
    let vivo = true;
    const t = window.setTimeout(() => {
      cliente
        .previaDaAbertura(competencia, dias)
        .then((p) => {
          if (!vivo) return;
          setPrevia(p);
          setPreviaFalhou(false);
        })
        .catch(() => {
          if (!vivo) return;
          setPrevia(null);
          setPreviaFalhou(true);
        });
    }, 250);
    return () => {
      vivo = false;
      window.clearTimeout(t);
    };
    // `chave` resume competência e dias.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cliente, chave, tentativa]);

  if (falhou || !valores) {
    return (
      <div className="folha">
        <header className="folha__cabecalho">
          <Voltar rotulo="Folha de Pagamento" onClick={onVoltar} />
          <h1 id={FOLHA_TITULO_ID} className="folha__titulo" tabIndex={-1}>
            Primeira folha
          </h1>
        </header>
        {falhou ? (
          <div className="folha__erro" role="alert">
            <span>{falhou}</span>
            <Button
              variant="secondary"
              onClick={() => {
                setFalhou(null);
                setTentativa((t) => t + 1);
              }}
            >
              Tentar novamente
            </Button>
          </div>
        ) : (
          <div className="folha__carregando">
            <Esqueleto rotulo="Carregando…" linhas={6} />
          </div>
        )}
      </div>
    );
  }

  // A prévia de outro mês (ainda carregando) não vale para este.
  const doMes = previa?.competencia === competencia ? previa : null;
  const erros: ErrosDosCampos = {
    ...recusas,
    ...validarQuemFaz(valores),
    ...(valores.responsavel ? {} : { responsavel: "obrigatorio" }),
    ...(doMes?.folhaId ? { competencia: "ja_existe" } : {}),
  };
  const aVista = tentou ? erros : {};
  const n = Object.keys(erros).length;
  const ninguem = doMes !== null && doMes.pessoas === 0;
  const fora = foraDoMes(doMes?.fora ?? []);
  const mudar = (v: ValoresDeQuemFaz) => {
    setValores(v);
    setRecusas({});
  };

  function gerar() {
    setTentou(true);
    if (n > 0 || ninguem || !doMes) {
      document.documentElement.scrollTop = 0;
      return;
    }
    document.documentElement.scrollTop = 0;
    setGerando(true);
  }

  if (gerando) {
    return (
      <GeracaoDaFolha
        cliente={cliente}
        competencia={competencia}
        empresa={doMes?.empresa ?? ""}
        pessoas={doMes?.pessoas ?? 0}
        configuracao={paraSalvar(valores)}
        onFalhou={(e) => {
          setRecusas((e as { campos?: Record<string, string> }).campos ?? {});
          setGerando(false);
          onAviso(mensagemDoErro(e, "Não foi possível gerar a folha."), "erro");
        }}
        onJaExistia={(folhaId) => {
          onAviso(
            `A folha de ${formatarCompetenciaPorExtenso(competencia)} já existia`,
          );
          onAbrir(folhaId);
        }}
        onAbrir={onAbrir}
        onVerFora={onVerFora}
      />
    );
  }

  const quemFaz = valores.responsavel
    ? valores.responsavel !== "equipe_interna" && valores.responsavelNome.trim()
      ? valores.responsavelNome.trim()
      : RESPONSAVEL_DA_FOLHA[valores.responsavel].rotulo
    : "—";
  const erroDoMes = aVista.competencia
    ? {
        error: `Já existe uma folha de ${formatarCompetenciaPorExtenso(competencia)}.`,
      }
    : {};

  return (
    <div className="folha">
      <header className="folha__cabecalho">
        <Voltar rotulo="Folha de Pagamento" onClick={onVoltar} />
        <div className="folha__titulos">
          <h1 id={FOLHA_TITULO_ID} className="folha__titulo" tabIndex={-1}>
            Primeira folha
          </h1>
          <p className="folha__subtitulo">
            Só desta vez. Nos próximos meses, um clique cria a folha com estas
            mesmas informações.
          </p>
        </div>
      </header>

      {tentou && (n > 0 || ninguem) ? (
        <div className="folha__faixa folha__faixa--erro" role="alert">
          <IconeAviso tamanho={20} />
          <div>
            <strong>
              {n > 0
                ? `Revise ${plural(n, "campo", "campos")} para gerar a folha`
                : "Ninguém para incluir"}
            </strong>
            <span>
              {n > 0
                ? "Os campos com problema estão marcados em vermelho."
                : "Cadastre um colaborador com contrato ativo no mês para gerar a folha."}
            </span>
          </div>
          {doMes?.folhaId ? (
            <Button variant="secondary" onClick={() => onAbrir(doMes.folhaId!)}>
              {`Abrir folha de ${formatarCompetenciaPorExtenso(competencia)}`}
            </Button>
          ) : ninguem ? (
            <Button variant="secondary" onClick={onCadastrar}>
              Cadastrar colaborador
            </Button>
          ) : null}
        </div>
      ) : null}

      <form
        className="folha__primeira"
        onSubmit={(e) => {
          e.preventDefault();
          gerar();
        }}
      >
        <div className="folha__etapas">
          <Cartao
            numero={1}
            titulo="Competência"
            texto={
              previa?.empresa
                ? `Para ${previa.empresa} · a empresa é a escolhida no menu lateral`
                : "A empresa é a escolhida no menu lateral"
            }
          >
            <div className="folha__grade-2">
              <FormField id={`${id}-mes`} label="Mês" {...erroDoMes}>
                {(control) => (
                  <select
                    {...control}
                    value={mes}
                    onChange={(e) => setMes(Number(e.target.value))}
                  >
                    {MESES.map((nome, i) => (
                      <option key={nome} value={i + 1}>
                        {nome}
                      </option>
                    ))}
                  </select>
                )}
              </FormField>
              <FormField id={`${id}-ano`} label="Ano">
                {(control) => (
                  <select
                    {...control}
                    value={ano}
                    onChange={(e) => setAno(Number(e.target.value))}
                  >
                    {[anoDeHoje - 1, anoDeHoje, anoDeHoje + 1].map((a) => (
                      <option key={a} value={a}>
                        {a}
                      </option>
                    ))}
                  </select>
                )}
              </FormField>
            </div>
          </Cartao>

          <Cartao numero={2} titulo="Datas">
            <CamposDasDatas
              valores={valores}
              onMudar={mudar}
              erros={aVista}
              {...(diaComSemana(doMes?.dataPagamento)
                ? { ajudaDoPagamento: diaComSemana(doMes?.dataPagamento)! }
                : {})}
            />
            {doMes?.pagamentoForaDoPrazo ? (
              <p className="folha__alerta-curto">
                <IconeAviso tamanho={14} />
                Pagamento depois do 5º dia útil do mês seguinte (CLT, art. 459)
              </p>
            ) : null}
          </Cartao>

          <Cartao
            numero={3}
            titulo="Quem faz a folha"
            texto="Aparece no resumo para a contabilidade"
          >
            <CamposDeQuemFaz
              valores={valores}
              onMudar={(v) => mudar({ ...valores, ...v })}
              erros={aVista}
            />
          </Cartao>

          <Cartao numero={4} titulo="Observações" texto="Opcional">
            <CampoDasObservacoes
              valores={valores}
              onMudar={(observacao) => mudar({ ...valores, observacao })}
              erros={aVista}
            />
          </Cartao>
        </div>

        <aside className="folha__lateral" aria-label="Resumo da folha">
          <div className="folha__resumo">
            <div className="folha__resumo-topo">
              <h2>Resumo</h2>
              <StatusBadge>A gerar</StatusBadge>
            </div>
            <dl>
              <div>
                <dt>Competência</dt>
                <dd>{nomeDoMes(competencia)}</dd>
              </div>
              <div>
                <dt>Fecha em</dt>
                <dd>{formatarDiaCivil(doMes?.dataFechamento ?? null)}</dd>
              </div>
              <div>
                <dt>Pagamento</dt>
                <dd>{formatarDiaCivil(doMes?.dataPagamento ?? null)}</dd>
              </div>
              <div>
                <dt>Quem faz</dt>
                <dd>{quemFaz}</dd>
              </div>
              <div>
                <dt>Começa com</dt>
                <dd>Cadastro atual</dd>
              </div>
            </dl>
            <div className="folha__resumo-bloco" aria-live="polite">
              <div className="folha__resumo-linha">
                <span>Quem entra</span>
                <strong>
                  {doMes ? plural(doMes.pessoas, "pessoa", "pessoas") : "—"}
                </strong>
              </div>
              <Avatares nomes={doMes?.nomes ?? []} maximo={10} />
              {previaFalhou ? (
                <p className="folha__erro-curto">
                  Não foi possível ver quem entra. Confira a conexão.{" "}
                  <button
                    type="button"
                    className="folha__link"
                    onClick={() => setTentativa((t) => t + 1)}
                  >
                    Tentar novamente
                  </button>
                </p>
              ) : null}
            </div>
            {fora.length > 0 ? (
              <p className="folha__nota folha__nota--alerta">
                <IconeAviso tamanho={16} />
                <span>
                  <strong>
                    {fora.length === 1
                      ? "1 fica de fora"
                      : `${fora.length} ficam de fora`}
                  </strong>
                  {`: ${textoDeQuemFicaFora(fora)}.`}
                </span>
              </p>
            ) : null}
            {doMes?.semSalario ? (
              <p className="folha__alerta-curto">
                <IconeAviso tamanho={14} />
                {`${plural(doMes.semSalario, "pessoa", "pessoas")} sem salário no cadastro`}
              </p>
            ) : null}
            <div className="folha__resumo-total">
              <span>
                Soma dos salários
                <span className="folha__suave">do cadastro, sem descontos</span>
              </span>
              <strong>{doMes ? formatarCentavos(doMes.salarios) : "—"}</strong>
            </div>
          </div>
          <p className="folha__nota">
            <IconeInformacao tamanho={16} />
            <span>
              O Evolli ajuda a preparar e conferir a folha. A folha oficial é a
              da contabilidade, e o pagamento não é feito por aqui.
            </span>
          </p>
        </aside>

        <div className="folha__barra-fixa">
          <Button type="button" variant="secondary" onClick={onVoltar}>
            Cancelar
          </Button>
          <div className="folha__barra-texto">
            <strong>
              {ninguem
                ? "Ninguém para incluir"
                : `${nomeDoMes(competencia)}${doMes ? ` · ${plural(doMes.pessoas, "pessoa", "pessoas")}` : ""}`}
            </strong>
            <span className="folha__suave">
              {ninguem
                ? "Cadastre um colaborador ativo"
                : podeEditar
                  ? "Os próximos meses saem com um clique"
                  : "Seu perfil só consulta a folha"}
            </span>
          </div>
          <Button type="submit" disabled={!podeEditar || ninguem || !doMes}>
            <IconeFolha tamanho={16} />
            Gerar folha
          </Button>
        </div>
      </form>
    </div>
  );
}

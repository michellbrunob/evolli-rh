/**
 * T224 — Portal do colaborador, lado do RH (D2, D5).
 *
 * - **Convites**: quem está e quem não está no Portal, a cobertura de e-mail,
 *   como funciona, o que o colaborador vê e não vê, e o envio individual e em
 *   lote (só quem tem e-mail e ainda não tem conta; link de uso único, 7
 *   dias). Reenviar revoga o link anterior; revogar cancela o aberto.
 * - **Alterações de dados**: o que as pessoas pediram em "Editar meus dados";
 *   aprovar grava no cadastro, recusar pede o motivo.
 *
 * O servidor decide cada requisição (`portal_convite`,
 * `portal_alteracao_dados`): RH, DP e o master técnico.
 */
import { useEffect, useId, useMemo, useState } from "react";
import {
  aprovarAlteracao,
  enviarConvites,
  listarAlteracoes,
  obterConvites,
  recusarAlteracao,
  revogarConvite,
  type AlteracaoDeDados,
  type PessoaDoConvite,
  type ResumoDosConvites,
} from "../../api/portalClient";
import { Button, StatusBadge } from "../../components";
import {
  diaCivilDeHoje,
  diaMesComZero,
  formatarInstante,
} from "../../format/data";
import { rotaDaFicha } from "../../app/rotasDoShell";
import { PaginacaoSimples } from "../pessoas/PaginacaoSimples";
import { plural } from "../../format/plural";
import { Dialog } from "../../ui";
import {
  IconeAviso,
  IconeCadeado,
  IconeEmail,
  IconeEnviar,
  IconePortal,
  IconeSucesso,
  IconeTentarDeNovo,
} from "../../ui/icones";
import { PreviaDoConviteJanela } from "./PreviaDoConviteJanela";
import { PedidosDoPortal } from "./PedidosDoPortal";
import {
  SITUACAO_NO_PORTAL,
  iniciaisDe,
  podeConvidar,
  pronto,
} from "./situacaoNoPortal";
import "./PortalRh.css";

export const PORTAL_RH_TITULO_ID = "portal-rh-titulo";

type Filtro = "todos" | "nao_convidados" | "convidados" | "sem_email";

/** Linhas por página na lista de quem ainda não está no Portal. */
const POR_PAGINA = 20;

/** Dias civis (fuso de negócio) entre dois instantes. */
function diasEntre(de: Date, ate: Date): number {
  const dia = (d: Date) => Date.parse(`${diaCivilDeHoje(d)}T00:00:00Z`);
  return Math.round((dia(ate) - dia(de)) / 86_400_000);
}

/** O prazo do link: "expira em 6 dias", "expira em 1 dia", "expira hoje" ou "vencido". */
export function prazoDoConvite(
  expiraEm: string,
  agora: Date = new Date(),
): string {
  const fim = new Date(expiraEm);
  if (fim.getTime() <= agora.getTime()) return "vencido";
  const dias = diasEntre(agora, fim);
  return dias <= 0 ? "expira hoje" : `expira em ${plural(dias, "dia", "dias")}`;
}

/** "Convite enviado em 01/12 · expira em 6 dias" (convidados e vencidos). */
function linhaDoConvite(p: PessoaDoConvite): string | null {
  if (p.situacao !== "convidado" && p.situacao !== "expirado") return null;
  const partes: string[] = [];
  if (p.convidadoEm) {
    partes.push(
      `Convite enviado em ${diaMesComZero(diaCivilDeHoje(new Date(p.convidadoEm)))}`,
    );
  }
  if (p.expiraEm) partes.push(prazoDoConvite(p.expiraEm));
  return partes.length > 0 ? partes.join(" · ") : null;
}

/** Busca sem acento e sem caixa. */
function semAcento(t: string): string {
  return t
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}
type Aba = "convites" | "alteracoes" | "pedidos";

const GENERO: Readonly<Record<string, string>> = {
  feminino: "Feminino",
  masculino: "Masculino",
  outro: "Não binário",
  prefiro_nao_informar: "Prefiro não informar",
};

function valorLegivel(campo: string, valor: string | null): string {
  if (valor === null || valor === "") return "—";
  if (campo === "genero") return GENERO[valor] ?? valor;
  if (campo === "cep" && /^\d{8}$/.test(valor)) {
    return `${valor.slice(0, 5)}-${valor.slice(5)}`;
  }
  return valor;
}

function noFiltro(p: PessoaDoConvite, f: Filtro): boolean {
  switch (f) {
    case "todos":
      return true;
    case "nao_convidados":
      return p.situacao === "nao_convidado";
    case "convidados":
      return p.situacao === "convidado" || p.situacao === "expirado";
    case "sem_email":
      return p.situacao === "sem_email";
  }
}

const COMO_FUNCIONA: readonly [string, string][] = [
  ["Você envia o convite", "Para uma pessoa pela ficha, ou para várias aqui."],
  ["A pessoa recebe o e-mail", "Com um link de uso único, válido por 7 dias."],
  [
    "Confirma o CPF e cria a senha",
    "Em menos de 2 minutos, no celular ou no computador.",
  ],
  [
    "Entra no Portal",
    "Holerite, férias, benefícios, pesquisas e os próprios dados.",
  ],
];

export function PortalRhScreen({
  onTituloIdChange,
}: {
  readonly onTituloIdChange?: (id: string) => void;
}) {
  const [aba, setAba] = useState<Aba>("convites");
  useEffect(() => {
    onTituloIdChange?.(PORTAL_RH_TITULO_ID);
  }, [onTituloIdChange]);
  return (
    <div className="portal-rh">
      <header className="portal-rh__cabecalho">
        <h1 id={PORTAL_RH_TITULO_ID} className="portal-rh__titulo">
          Portal do colaborador
        </h1>
        <p className="portal-rh__subtitulo">
          Cada pessoa ativa com e-mail no cadastro pode receber o convite. No
          Portal, ela vê só as próprias informações.
        </p>
      </header>
      <div
        className="portal-rh__abas"
        role="tablist"
        aria-label="Portal do colaborador"
      >
        <button
          type="button"
          role="tab"
          id="portal-rh-aba-convites"
          aria-selected={aba === "convites"}
          aria-controls="portal-rh-painel"
          className="evolli-aba"
          onClick={() => setAba("convites")}
        >
          Convites
        </button>
        <button
          type="button"
          role="tab"
          id="portal-rh-aba-alteracoes"
          aria-selected={aba === "alteracoes"}
          aria-controls="portal-rh-painel"
          className="evolli-aba"
          onClick={() => setAba("alteracoes")}
        >
          Alterações de dados
        </button>
        <button
          type="button"
          role="tab"
          id="portal-rh-aba-pedidos"
          aria-selected={aba === "pedidos"}
          aria-controls="portal-rh-painel"
          className="evolli-aba"
          onClick={() => setAba("pedidos")}
        >
          Pedidos do Portal
        </button>
      </div>
      <div
        id="portal-rh-painel"
        role="tabpanel"
        aria-labelledby={`portal-rh-aba-${aba}`}
      >
        {aba === "convites" ? (
          <Convites />
        ) : aba === "alteracoes" ? (
          <Alteracoes />
        ) : (
          <PedidosDoPortal />
        )}
      </div>
    </div>
  );
}

// ================================================================ convites

function Convites() {
  const [dados, setDados] = useState<ResumoDosConvites | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [vez, setVez] = useState(0);
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [busca, setBusca] = useState("");
  const [pagina, setPagina] = useState(1);
  const [selecionados, setSelecionados] = useState<ReadonlySet<string>>(
    new Set(),
  );
  const [confirmar, setConfirmar] = useState<string[] | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [previaAberta, setPreviaAberta] = useState(false);
  const tituloListaId = useId();

  useEffect(() => {
    let vivo = true;
    obterConvites().then(
      (d) => {
        if (!vivo) return;
        setDados(d);
        setFalhou(false);
      },
      () => vivo && setFalhou(true),
    );
    return () => {
      vivo = false;
    };
  }, [vez]);

  const fora = useMemo(
    () => (dados?.pessoas ?? []).filter((p) => p.situacao !== "no_portal"),
    [dados],
  );
  const contagem = (f: Filtro) => fora.filter((p) => noFiltro(p, f)).length;
  const termo = semAcento(busca);
  const filtrados = fora.filter(
    (p) => noFiltro(p, filtro) && (!termo || semAcento(p.nome).includes(termo)),
  );
  const totalPaginas = Math.max(1, Math.ceil(filtrados.length / POR_PAGINA));
  const paginaAtual = Math.min(pagina, totalPaginas);
  const visiveis = filtrados.slice(
    (paginaAtual - 1) * POR_PAGINA,
    paginaAtual * POR_PAGINA,
  );
  const prontos = fora
    .filter((p) => pronto(p.situacao))
    .map((p) => p.colaboradorId);

  if (falhou && !dados) {
    return (
      <div className="portal-rh__estado" role="alert">
        <p>Não foi possível carregar o Portal agora.</p>
        <Button
          type="button"
          variant="secondary"
          onClick={() => setVez((v) => v + 1)}
        >
          <IconeTentarDeNovo tamanho={16} />
          Tentar de novo
        </Button>
      </div>
    );
  }
  if (!dados) return <p role="status">Carregando…</p>;

  const r = dados.resumo;
  const cobertura =
    r.ativos === 0 ? 0 : Math.round((r.comEmail / r.ativos) * 100);

  async function enviar(ids: string[]) {
    setEnviando(true);
    setErro(null);
    try {
      const res = await enviarConvites(ids);
      const fora = res.resultados.length - res.enviados;
      setAviso(
        `${plural(res.enviados, "convite enviado", "convites enviados")}.` +
          (fora > 0
            ? ` ${plural(fora, "pessoa ficou", "pessoas ficaram")} de fora (sem e-mail ou já no Portal).`
            : ""),
      );
      setSelecionados(new Set());
      setConfirmar(null);
      setVez((v) => v + 1);
    } catch {
      setErro("Não foi possível enviar os convites agora. Tente de novo.");
    } finally {
      setEnviando(false);
    }
  }

  async function revogar(p: PessoaDoConvite) {
    setErro(null);
    try {
      await revogarConvite(p.colaboradorId);
      setAviso(`O convite de ${p.nome} foi cancelado.`);
      setVez((v) => v + 1);
    } catch {
      setErro("Não foi possível cancelar o convite agora.");
    }
  }

  function alternar(id: string) {
    setSelecionados((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  const loteIds = selecionados.size > 0 ? [...selecionados] : prontos;

  return (
    <>
      <div className="portal-rh__acoes-topo">
        <Button
          type="button"
          variant="secondary"
          onClick={() => setPreviaAberta(true)}
        >
          <IconeEmail tamanho={16} />
          Ver prévia do e-mail
        </Button>
        <Button
          type="button"
          disabled={loteIds.length === 0 || enviando}
          onClick={() => setConfirmar(loteIds)}
        >
          <IconeEnviar tamanho={16} />
          {`Convidar ${plural(loteIds.length, "pessoa", "pessoas")}`}
        </Button>
      </div>

      <div className="portal-rh__avisos" aria-live="polite">
        {aviso ? (
          <p className="portal-rh__aviso" role="status">
            <IconeSucesso tamanho={18} />
            {aviso}
          </p>
        ) : null}
        {erro ? (
          <p className="portal-rh__erro" role="alert">
            {erro}
          </p>
        ) : null}
      </div>

      <ul className="portal-rh__indicadores" aria-label="Números do Portal">
        <li className="portal-rh__indicador">
          <span className="portal-rh__indicador-rotulo">
            Colaboradores ativos
          </span>
          <span className="portal-rh__indicador-valor">{r.ativos}</span>
          <span className="portal-rh__indicador-nota">a base do convite</span>
        </li>
        <li className="portal-rh__indicador">
          <span className="portal-rh__indicador-rotulo">Com e-mail</span>
          <span className="portal-rh__indicador-valor">{r.comEmail}</span>
          <span className="portal-rh__indicador-nota">podem receber</span>
        </li>
        <li className="portal-rh__indicador">
          <span className="portal-rh__indicador-rotulo">Sem e-mail</span>
          <span className="portal-rh__indicador-valor">{r.semEmail}</span>
          <span className="portal-rh__indicador-nota">
            precisam do cadastro
          </span>
        </li>
        <li className="portal-rh__indicador">
          <span className="portal-rh__indicador-rotulo">No Portal</span>
          <span className="portal-rh__indicador-valor">{r.noPortal}</span>
          <span className="portal-rh__indicador-nota">
            já ativaram o acesso
          </span>
        </li>
      </ul>

      <section
        className="portal-rh__cartao"
        aria-labelledby="portal-rh-cobertura"
      >
        <h2 id="portal-rh-cobertura" className="portal-rh__cartao-titulo">
          {`${cobertura}% do time já tem e-mail`}
        </h2>
        <div
          className="portal-rh__barra"
          role="img"
          aria-label={`${plural(r.comEmail, "pessoa com e-mail", "pessoas com e-mail")} e ${plural(r.semEmail, "sem e-mail", "sem e-mail")}`}
        >
          <span
            className="portal-rh__barra-com"
            style={{ width: `${cobertura}%` }}
          />
        </div>
        <p className="portal-rh__legenda">
          {`${plural(r.comEmail, "com e-mail", "com e-mail")} · ${plural(r.semEmail, "sem e-mail", "sem e-mail")}. Quem não tem e-mail fica fora do envio até o cadastro ser completado na ficha.`}
        </p>
      </section>

      <section className="portal-rh__cartao" aria-labelledby={tituloListaId}>
        <h2 id={tituloListaId} className="portal-rh__cartao-titulo">
          Quem ainda não está no Portal
        </h2>
        <div
          className="portal-rh__pilulas"
          role="group"
          aria-label="Filtrar pessoas"
        >
          {(
            [
              ["todos", "Todos"],
              ["nao_convidados", "Não convidados"],
              ["convidados", "Convidados"],
              ["sem_email", "Sem e-mail"],
            ] as const
          ).map(([f, rotulo]) => (
            <button
              key={f}
              type="button"
              className="portal-rh__pilula"
              aria-pressed={filtro === f}
              onClick={() => {
                setFiltro(f);
                setPagina(1);
              }}
            >
              {`${rotulo} · ${contagem(f)}`}
            </button>
          ))}
        </div>
        <label className="portal-rh__busca">
          <span className="portal-rh__so-leitor">Buscar por nome</span>
          <input
            type="search"
            value={busca}
            placeholder="Buscar por nome"
            aria-label="Buscar por nome"
            onChange={(e) => {
              setBusca(e.target.value);
              setPagina(1);
            }}
          />
        </label>
        {visiveis.length === 0 ? (
          <p className="portal-rh__vazio">
            {fora.length === 0
              ? "Todas as pessoas ativas já estão no Portal."
              : termo
                ? "Ninguém com esse nome."
                : "Ninguém neste filtro."}
          </p>
        ) : (
          <ul className="portal-rh__pessoas">
            {visiveis.map((p) => {
              const st = SITUACAO_NO_PORTAL[p.situacao];
              const marcavel = podeConvidar(p.situacao);
              const caixaId = `portal-rh-sel-${p.colaboradorId}`;
              const ficha = rotaDaFicha({
                colaboradorId: p.colaboradorId,
                aba: "dados",
              });
              const convite = linhaDoConvite(p);
              return (
                <li
                  key={p.colaboradorId}
                  className="portal-rh__pessoa portal-rh__pessoa--clicavel"
                  onClick={(e) => {
                    // A linha abre a ficha; caixa, botões e link seguem os seus.
                    if (
                      (e.target as HTMLElement).closest(
                        "a, button, input, label",
                      )
                    )
                      return;
                    window.location.hash = ficha;
                  }}
                >
                  {marcavel ? (
                    <input
                      type="checkbox"
                      id={caixaId}
                      checked={selecionados.has(p.colaboradorId)}
                      onChange={() => alternar(p.colaboradorId)}
                      aria-label={`Selecionar ${p.nome}`}
                    />
                  ) : (
                    // Sem caixa: quem não pode receber fica só com o aviso.
                    <span className="portal-rh__sem-caixa" aria-hidden="true" />
                  )}
                  <span className="portal-rh__avatar" aria-hidden="true">
                    {iniciaisDe(p.nome)}
                  </span>
                  <span className="portal-rh__pessoa-texto">
                    <a className="portal-rh__pessoa-nome" href={ficha}>
                      {p.nome}
                    </a>
                    <span className="portal-rh__pessoa-sub">
                      {p.situacao === "sem_email"
                        ? "Sem e-mail no cadastro"
                        : [p.cargo, p.departamento]
                            .filter(Boolean)
                            .join(" · ") || "Cargo não informado"}
                    </span>
                    {convite ? (
                      <span className="portal-rh__pessoa-sub">{convite}</span>
                    ) : null}
                  </span>
                  <StatusBadge variant={st.variante}>{st.rotulo}</StatusBadge>
                  <span className="portal-rh__pessoa-acoes">
                    {p.situacao === "nao_convidado" ? (
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={enviando}
                        onClick={() => setConfirmar([p.colaboradorId])}
                      >
                        Convidar
                      </Button>
                    ) : null}
                    {p.situacao === "convidado" || p.situacao === "expirado" ? (
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={enviando}
                        onClick={() => setConfirmar([p.colaboradorId])}
                      >
                        Reenviar
                      </Button>
                    ) : null}
                    {p.situacao === "convidado" ? (
                      <Button
                        type="button"
                        variant="subtle"
                        onClick={() => void revogar(p)}
                      >
                        Revogar
                      </Button>
                    ) : null}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        <PaginacaoSimples
          rotulo="Páginas de quem ainda não está no Portal"
          pagina={paginaAtual}
          totalPaginas={totalPaginas}
          focoEstavel
          onIrPara={setPagina}
        />
        {r.semEmail > 0 ? (
          <p className="portal-rh__nota">
            <IconeAviso tamanho={16} />
            {`${plural(r.semEmail, "pessoa sem e-mail fica", "pessoas sem e-mail ficam")} fora do envio. Cadastre o e-mail na ficha para convidar depois.`}
          </p>
        ) : null}
      </section>

      <div className="portal-rh__duas">
        <section className="portal-rh__cartao" aria-labelledby="portal-rh-como">
          <h2 id="portal-rh-como" className="portal-rh__cartao-titulo">
            Como funciona o convite
          </h2>
          <ol className="portal-rh__passos">
            {COMO_FUNCIONA.map(([t, s], i) => (
              <li key={t} className="portal-rh__passo">
                <span className="portal-rh__passo-numero" aria-hidden="true">
                  {i + 1}
                </span>
                <span>
                  <strong>{t}</strong>
                  <span className="portal-rh__pessoa-sub">{s}</span>
                </span>
              </li>
            ))}
          </ol>
        </section>
        <section
          className="portal-rh__cartao"
          aria-labelledby="portal-rh-privacidade"
        >
          <h2 id="portal-rh-privacidade" className="portal-rh__cartao-titulo">
            <IconeCadeado tamanho={18} /> Privacidade
          </h2>
          <p className="portal-rh__pessoa-sub">
            Acesso individual, com CPF e senha: cada pessoa vê só o que é dela.
          </p>
          <div className="portal-rh__ve">
            <div>
              <h3 className="portal-rh__ve-titulo">O colaborador vê</h3>
              <ul>
                <li>Os próprios dados e contrato</li>
                <li>Os próprios benefícios, férias e documentos</li>
                <li>As pesquisas enviadas a ele</li>
                <li>O próprio PDI e as reuniões 1:1</li>
              </ul>
            </div>
            <div>
              <h3 className="portal-rh__ve-titulo">O colaborador não vê</h3>
              <ul>
                <li>Dados de outras pessoas</li>
                <li>Salários e documentos do time</li>
                <li>Painéis e relatórios do RH</li>
                <li>Notas privadas e configurações da empresa</li>
              </ul>
            </div>
          </div>
        </section>
      </div>

      <Dialog
        aberto={confirmar !== null}
        titulo={
          confirmar
            ? `Enviar ${plural(confirmar.length, "convite", "convites")}?`
            : "Enviar convites?"
        }
        bloqueado={enviando}
        onFechar={() => setConfirmar(null)}
        icone={<IconePortal tamanho={24} />}
        rodape={
          <>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setConfirmar(null)}
              disabled={enviando}
            >
              Agora não
            </Button>
            <Button
              type="button"
              disabled={enviando || !confirmar}
              onClick={() => confirmar && void enviar(confirmar)}
            >
              <IconeEnviar tamanho={16} />
              {enviando
                ? "Enviando…"
                : confirmar
                  ? `Enviar ${plural(confirmar.length, "convite", "convites")}`
                  : "Enviar"}
            </Button>
          </>
        }
      >
        <p>
          Cada pessoa recebe um e-mail com um link de uso único, válido por 7
          dias. Quem já tinha um convite aberto recebe um link novo, e o
          anterior deixa de valer.
        </p>
      </Dialog>

      <PreviaDoConviteJanela
        aberto={previaAberta}
        onFechar={() => setPreviaAberta(false)}
      />
    </>
  );
}

// ================================================================ alterações

function Alteracoes() {
  const [situacao, setSituacao] = useState<"pendente" | "decididas">(
    "pendente",
  );
  const [dados, setDados] = useState<{
    itens: AlteracaoDeDados[];
    pendentes: number;
  } | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [vez, setVez] = useState(0);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [recusando, setRecusando] = useState<AlteracaoDeDados | null>(null);
  const [motivo, setMotivo] = useState("");
  const [motivoErro, setMotivoErro] = useState<string | null>(null);
  const motivoId = useId();

  useEffect(() => {
    let vivo = true;
    listarAlteracoes(situacao).then(
      (d) => {
        if (!vivo) return;
        setDados(d);
        setFalhou(false);
      },
      () => vivo && setFalhou(true),
    );
    return () => {
      vivo = false;
    };
  }, [situacao, vez]);

  async function aprovar(a: AlteracaoDeDados) {
    setOcupado(a.id);
    setErro(null);
    try {
      await aprovarAlteracao(a.id);
      setAviso(
        `Alteração de ${a.colaborador.nome} aprovada e gravada no cadastro.`,
      );
      setVez((v) => v + 1);
    } catch {
      setErro("Não foi possível aprovar agora. Ela pode já ter sido decidida.");
      setVez((v) => v + 1);
    } finally {
      setOcupado(null);
    }
  }

  async function confirmarRecusa() {
    if (!recusando) return;
    const texto = motivo.trim();
    if (texto === "") {
      setMotivoErro("Diga o motivo. A pessoa vê esta mensagem no Portal.");
      return;
    }
    if (texto.length > 500) {
      setMotivoErro("Use até 500 caracteres.");
      return;
    }
    setOcupado(recusando.id);
    try {
      await recusarAlteracao(recusando.id, texto);
      setAviso(`Alteração de ${recusando.colaborador.nome} recusada.`);
      setRecusando(null);
      setMotivo("");
      setVez((v) => v + 1);
    } catch {
      setMotivoErro(
        "Não foi possível recusar agora. Ela pode já ter sido decidida.",
      );
    } finally {
      setOcupado(null);
    }
  }

  return (
    <>
      <div
        className="portal-rh__pilulas"
        role="group"
        aria-label="Situação das alterações"
      >
        <button
          type="button"
          className="portal-rh__pilula"
          aria-pressed={situacao === "pendente"}
          onClick={() => setSituacao("pendente")}
        >
          {`Pendentes · ${dados?.pendentes ?? 0}`}
        </button>
        <button
          type="button"
          className="portal-rh__pilula"
          aria-pressed={situacao === "decididas"}
          onClick={() => setSituacao("decididas")}
        >
          Decididas
        </button>
      </div>
      <div aria-live="polite">
        {aviso ? (
          <p className="portal-rh__aviso" role="status">
            <IconeSucesso tamanho={18} />
            {aviso}
          </p>
        ) : null}
        {erro ? (
          <p className="portal-rh__erro" role="alert">
            {erro}
          </p>
        ) : null}
      </div>
      {falhou && !dados ? (
        <div className="portal-rh__estado" role="alert">
          <p>Não foi possível carregar as alterações agora.</p>
          <Button
            type="button"
            variant="secondary"
            onClick={() => setVez((v) => v + 1)}
          >
            Tentar de novo
          </Button>
        </div>
      ) : !dados ? (
        <p role="status">Carregando…</p>
      ) : dados.itens.length === 0 ? (
        <p className="portal-rh__vazio">
          {situacao === "pendente"
            ? "Nenhuma alteração esperando o RH."
            : "Nenhuma alteração decidida ainda."}
        </p>
      ) : (
        <ul className="portal-rh__alteracoes">
          {dados.itens.map((a) => (
            <li key={a.id}>
              <article
                className="portal-rh__cartao"
                aria-labelledby={`alt-${a.id}`}
              >
                <div className="portal-rh__alteracao-topo">
                  <h2 id={`alt-${a.id}`} className="portal-rh__cartao-titulo">
                    {a.colaborador.nome}
                  </h2>
                  {a.situacao === "aprovada" ? (
                    <StatusBadge variant="success">Aprovada</StatusBadge>
                  ) : a.situacao === "recusada" ? (
                    <StatusBadge variant="danger">Recusada</StatusBadge>
                  ) : (
                    <StatusBadge variant="warning">Aguardando o RH</StatusBadge>
                  )}
                </div>
                <p className="portal-rh__pessoa-sub">
                  {`Pedida em ${formatarInstante(a.pedidoEm)}`}
                  {a.decididoEm
                    ? ` · decidida em ${formatarInstante(a.decididoEm)}`
                    : ""}
                </p>
                <table className="portal-rh__mudancas">
                  <caption className="portal-rh__so-leitor">
                    {`Alterações pedidas por ${a.colaborador.nome}`}
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Campo</th>
                      <th scope="col">Hoje</th>
                      <th scope="col">Pedido</th>
                    </tr>
                  </thead>
                  <tbody>
                    {a.mudancas.map((m) => (
                      <tr key={m.campo}>
                        <th scope="row">{m.rotulo}</th>
                        <td>{valorLegivel(m.campo, m.de)}</td>
                        <td>{valorLegivel(m.campo, m.para)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {a.motivoRecusa ? (
                  <p className="portal-rh__pessoa-sub">{`Motivo: ${a.motivoRecusa}`}</p>
                ) : null}
                {a.situacao === "pendente" ? (
                  <div className="portal-rh__alteracao-acoes">
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={ocupado !== null}
                      onClick={() => {
                        setRecusando(a);
                        setMotivo("");
                        setMotivoErro(null);
                      }}
                    >
                      Recusar
                    </Button>
                    <Button
                      type="button"
                      disabled={ocupado !== null}
                      onClick={() => void aprovar(a)}
                    >
                      {ocupado === a.id ? "Aprovando…" : "Aprovar"}
                    </Button>
                  </div>
                ) : null}
              </article>
            </li>
          ))}
        </ul>
      )}
      <Dialog
        aberto={recusando !== null}
        titulo="Recusar a alteração"
        {...(recusando ? { subtitulo: recusando.colaborador.nome } : {})}
        bloqueado={ocupado !== null}
        alterado={motivo.trim() !== ""}
        onFechar={() => setRecusando(null)}
        rodape={
          <>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setRecusando(null)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={ocupado !== null}
              onClick={() => void confirmarRecusa()}
            >
              Recusar alteração
            </Button>
          </>
        }
      >
        <label htmlFor={motivoId} className="portal-rh__rotulo">
          Motivo (a pessoa vê no Portal)
        </label>
        <textarea
          id={motivoId}
          className="portal-rh__motivo"
          rows={4}
          maxLength={500}
          value={motivo}
          aria-invalid={motivoErro ? true : undefined}
          aria-describedby={`${motivoId}-ajuda`}
          onChange={(e) => {
            setMotivo(e.target.value);
            setMotivoErro(null);
          }}
        />
        <p
          id={`${motivoId}-ajuda`}
          className={motivoErro ? "portal-rh__erro" : "portal-rh__pessoa-sub"}
          role={motivoErro ? "alert" : undefined}
        >
          {motivoErro ?? `${motivo.length}/500`}
        </p>
      </Dialog>
    </>
  );
}

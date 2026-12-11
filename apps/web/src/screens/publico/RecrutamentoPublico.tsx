/**
 * T229 — R-19, R-20, R-22 e R-23: as páginas públicas do Recrutamento, sem
 * login. A página de carreiras da empresa, a página da vaga (só o que é
 * público: nunca o perfil ideal nem dados internos), a candidatura e o
 * cadastro no banco de talentos.
 *
 * O envio é em dois passos: os dados (o servidor devolve um passe de uso
 * único) e depois o currículo. Se só o arquivo falhar, a pessoa reenvia só
 * o arquivo. O CEP preenche cidade, bairro e UF. O consentimento (LGPD) é
 * obrigatório. O campo-armadilha fica fora da tela: pessoas não o veem.
 * Toda regra é conferida de novo no servidor.
 */
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import { MarcaEvolli } from "../../app/marca/MarcaEvolli";
import { CampoMascarado } from "../../components";
import {
  IconeAdicionarPessoa,
  IconeAvancar,
  IconeBuscar,
  IconeCadeado,
  IconeDescer,
  IconeDinheiro,
  IconeDocumento,
  IconeEmail,
  IconeEmpresa,
  IconeEnviarArquivo,
  IconeEquipe,
  IconeFormacao,
  IconeInformacao,
  IconeLink,
  IconeLocal,
  IconeMaleta,
  IconePresente,
  IconeRelogio,
  IconeVisto,
  IconeVoltar,
} from "../../ui/icones";
import {
  criarClientePublicoDoRecrutamento,
  ErroPublicoDoRecrutamento,
  imagemDaPagina,
  type CarreirasPublicas,
  type MarcaDaPagina,
  type PaginaDaVagaPublica,
  type PasseDoEnvio,
  type ResumoDaVagaPublica,
  type VagaPublica,
} from "../../api/recrutamentoPublicoClient";
import {
  enderecoDaCarreira,
  enderecoDaVaga,
  enderecoDoCadastro,
} from "../recrutamento/rotasDeRecrutamento";
import { ROTAS_INSTITUCIONAIS, RodapePublico } from "./RodapePublico";
import { formatarInteiro, formatarReais } from "../../format/moeda";
import { plural } from "../../format/plural";
import { formatarDiaDoInstante, formatarInstante } from "../../format/data";
import { TextoFormatado } from "../recrutamento/EditorDeTextoFormatado";
import { carreirasDeExemplo } from "./carreirasDeExemplo";
import "./AcessoDoPortal.css";
import "./RecrutamentoPublico.css";
import { Esqueleto } from "../../ui/movimento";

const cliente = criarClientePublicoDoRecrutamento();
type Cliente = ReturnType<typeof criarClientePublicoDoRecrutamento>;

const DEZ_MB = 10 * 1024 * 1024;
const ACEITOS = ".pdf,.doc,.docx,.png,.jpg,.jpeg,.webp";
const EXPERIENCIAS = [
  { valor: "sem_experiencia", rotulo: "Sem experiência" },
  { valor: "ate_2_anos", rotulo: "Até 2 anos" },
  { valor: "de_3_a_5_anos", rotulo: "3 a 5 anos" },
  { valor: "mais_de_5_anos", rotulo: "Mais de 5 anos" },
] as const;

function moeda(n: number): string {
  return formatarReais(n);
}

function mascararCpf(texto: string): string {
  const d = texto.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

/** T231 — R-101: o porte da empresa, como no cadastro da empresa. */
const PORTES: Readonly<Record<string, string>> = {
  "1_10": "Até 10 pessoas",
  "11_50": "11 a 50 pessoas",
  "51_200": "51 a 200 pessoas",
  "201_500": "201 a 500 pessoas",
  "501_1000": "501 a 1.000 pessoas",
  mais_de_1000: "Mais de 1.000 pessoas",
};

/** T231 — R-101/R-102: "Publicada hoje", "há 3 dias", "há 2 meses". */
/**
 * T232 — a página pública troca o título da aba; ao sair dela (no mesmo
 * navegador do painel), o título anterior volta.
 */
export function useTituloRestaurado(): void {
  useEffect(() => {
    const antes = document.title;
    return () => {
      document.title = antes;
    };
  }, []);
}

export function publicadaHa(
  iso: string | null,
  agora: Date = new Date(),
): string | null {
  if (!iso) return null;
  const dias = Math.floor((agora.getTime() - new Date(iso).getTime()) / 864e5);
  if (dias < 1) return "Publicada hoje";
  if (dias < 7) return `Publicada há ${plural(dias, "dia", "dias")}`;
  if (dias < 30)
    return `Publicada há ${plural(Math.floor(dias / 7), "semana", "semanas")}`;
  if (dias < 365)
    return `Publicada há ${plural(Math.floor(dias / 30), "mês", "meses")}`;
  return `Publicada há ${plural(Math.floor(dias / 365), "ano", "anos")}`;
}

const reais = (n: number) =>
  Number.isInteger(n) ? `R$ ${formatarInteiro(n)}` : moeda(n);

/** T231 — R-101: o salário curto do cartão ("R$ 4.000 – 6.000" ou "a combinar"). */
export function salarioCurto(
  s: { minimo: number | null; maximo: number | null } | null | undefined,
): string | null {
  if (!s || (s.minimo === null && s.maximo === null)) return null;
  if (s.minimo !== null && s.maximo !== null && s.minimo !== s.maximo)
    return `${reais(s.minimo)} – ${reais(s.maximo).replace("R$ ", "")}`;
  if (s.minimo !== null && s.maximo === null)
    return `A partir de ${reais(s.minimo)}`;
  return reais((s.minimo ?? s.maximo)!);
}

/** As cores da marca em variáveis (só quando a empresa escolheu uma). */
function estiloDaMarca(
  marca: MarcaDaPagina | null | undefined,
): CSSProperties | undefined {
  return marca?.cor
    ? ({
        "--cor-da-marca": marca.cor,
        ...(marca.corTexto ? { "--cor-sobre-a-marca": marca.corTexto } : {}),
      } as CSSProperties)
    : undefined;
}

/** O quadrado com a logo (ou a inicial, sem logo). */
function SeloDaEmpresa({
  nome,
  logo,
  tamanho = "md",
}: {
  readonly nome: string;
  readonly logo: string | null;
  readonly tamanho?: "sm" | "md" | "lg";
}) {
  return (
    <span className={`recrut-pub__selo recrut-pub__selo--${tamanho}`}>
      {logo ? (
        <img src={logo} alt={`Logo da ${nome}`} />
      ) : (
        <span aria-hidden="true">{nome.trim().charAt(0).toUpperCase()}</span>
      )}
    </span>
  );
}

interface Cabecalho {
  readonly nome: string;
  readonly logo: string | null;
  readonly carreira: string | null;
  readonly total: number | null;
  /** O botão à direita (banco de talentos ou de volta às vagas). */
  readonly botao: { readonly rotulo: string; readonly href: string } | null;
  /** Na própria página de carreiras, os links rolam até a seção. */
  readonly rolar?: (secao: "sobre" | "vagas") => void;
}

/** T232 — o rodapé das páginas da empresa: ano, nome, contato e a marca. */
function RodapeDaEmpresa({
  empresa,
  contato,
}: {
  readonly empresa: string;
  readonly contato: string | null;
}) {
  const email = contato?.trim();
  return (
    <footer className="recrut-pub__rodape">
      <div className="recrut-pub__largura recrut-pub__rodape-linha">
        <span className="recrut-pub__rodape-textos">
          <span>
            © {new Date().getFullYear()} {empresa}
          </span>
          {email ? <a href={`mailto:${email}`}>Dúvidas: {email}</a> : null}
          <a
            href={ROTAS_INSTITUCIONAIS.privacidade}
            target="_blank"
            rel="noopener noreferrer"
          >
            Privacidade
          </a>
        </span>
        <span className="recrut-pub__rodape-marca">
          Vagas com <MarcaEvolli altura={16} />
        </span>
      </div>
    </footer>
  );
}

function Moldura({
  cabecalho = null,
  marca = null,
  larga = false,
  semTopo = false,
  rodape = null,
  children,
}: {
  readonly cabecalho?: Cabecalho | null;
  readonly marca?: MarcaDaPagina | null;
  /** As páginas com faixa de topo e capa ocupam a largura toda. */
  readonly larga?: boolean;
  /** T232 — a página de carreiras abre direto na capa, sem a barra. */
  readonly semTopo?: boolean;
  /** T232 — o rodapé da empresa (sem ele, o rodapé institucional). */
  readonly rodape?: {
    readonly empresa: string;
    readonly contato: string | null;
  } | null;
  readonly children: ReactNode;
}) {
  const c = cabecalho;
  const link = (rotulo: string, secao: "sobre" | "vagas") =>
    c?.rolar ? (
      <button
        type="button"
        className="recrut-pub__nav-link"
        onClick={() => c.rolar?.(secao)}
      >
        {rotulo}
      </button>
    ) : c?.carreira ? (
      <a className="recrut-pub__nav-link" href={`${c.carreira}?secao=${secao}`}>
        {rotulo}
      </a>
    ) : null;
  return (
    <div className="recrut-pub" style={estiloDaMarca(marca)}>
      {semTopo ? null : (
        <header className="recrut-pub__topo">
          {c ? (
            <>
              <a
                className="recrut-pub__identidade"
                href={c.carreira ?? undefined}
                aria-label={`Página de carreiras da ${c.nome}`}
              >
                <SeloDaEmpresa nome={c.nome} logo={c.logo} tamanho="sm" />
                <span>
                  <strong>{c.nome}</strong>
                  <span className="recrut-pub__mudo">Carreiras</span>
                </span>
              </a>
              <nav className="recrut-pub__nav" aria-label="Página de carreiras">
                {link("Sobre", "sobre")}
                {link(
                  c.total === null
                    ? "Vagas abertas"
                    : `Vagas abertas · ${c.total}`,
                  "vagas",
                )}
                {c.botao ? (
                  <a className="recrut-pub__botao-claro" href={c.botao.href}>
                    {c.botao.rotulo}
                  </a>
                ) : null}
              </nav>
            </>
          ) : (
            <MarcaEvolli altura={22} />
          )}
        </header>
      )}
      <main className={larga ? "recrut-pub__corpo" : "recrut-pub__area"}>
        {children}
      </main>
      {rodape ? (
        <RodapeDaEmpresa empresa={rodape.empresa} contato={rodape.contato} />
      ) : (
        <RodapePublico />
      )}
    </div>
  );
}

function Indisponivel({
  titulo,
  texto,
  onTentar,
}: {
  readonly titulo: string;
  readonly texto: string;
  /** T232 — na falha de rede, tentar de novo sem recarregar. */
  readonly onTentar?: () => void;
}) {
  useEffect(() => {
    document.title = `${titulo} · Evolli`;
  }, [titulo]);
  return (
    <Moldura>
      <section className="recrut-pub__cartao">
        <h1 className="recrut-pub__titulo">{titulo}</h1>
        <p className="recrut-pub__texto recrut-pub__mudo">{texto}</p>
        {onTentar ? (
          <div>
            <button
              type="button"
              className="recrut-pub__botao"
              onClick={onTentar}
            >
              Tentar de novo
            </button>
          </div>
        ) : null}
      </section>
    </Moldura>
  );
}

/** T232 — 404 vira "não encontrada"; o resto, "tente de novo". */
function Falha({
  falha,
  oQue,
  onTentar,
}: {
  readonly falha: "404" | "erro";
  readonly oQue: "pagina" | "vaga";
  readonly onTentar: () => void;
}) {
  if (falha === "404")
    return oQue === "vaga" ? (
      <Indisponivel
        titulo="Vaga não encontrada"
        texto="O link pode estar incompleto. Confira com a empresa."
      />
    ) : (
      <Indisponivel
        titulo="Página não encontrada"
        texto="Confira o endereço com a empresa."
      />
    );
  return (
    <Indisponivel
      titulo={
        oQue === "vaga"
          ? "Não foi possível abrir a vaga"
          : "Não foi possível abrir a página"
      }
      texto="Pode ser a conexão. Confira sua internet e tente de novo."
      onTentar={onTentar}
    />
  );
}

/**
 * T232 — o endereço certo na barra: o atalho ou um nome antigo da página
 * viram o endereço atual, sem recarregar (a busca do endereço fica).
 */
function corrigirEndereco(canonico: string) {
  const [caminho, busca] = window.location.hash.split("?");
  if (!/^#\/(carreiras|vaga)\//.test(caminho ?? "") || caminho === canonico)
    return;
  window.history.replaceState(
    window.history.state,
    "",
    `${canonico}${busca ? `?${busca}` : ""}`,
  );
}

function Carregando() {
  return (
    <Moldura>
      <Esqueleto anunciar={false} rotulo="Carregando…" linhas={3} compacto />
    </Moldura>
  );
}

const lugar = (v: { cidade: string | null; uf: string | null }) =>
  [v.cidade, v.uf].filter(Boolean).join(", ");

/** T231 — R-101: o cartão da vaga (área, "há X", contrato, modelo, nível, local e salário). */
function CartaoDaVaga({
  v,
  slug,
}: {
  readonly v: ResumoDaVagaPublica;
  readonly slug: string;
}) {
  const salario = salarioCurto(v.salario);
  const quando = publicadaHa(v.publicadaEm);
  return (
    <article className="recrut-pub__vaga">
      <h3>
        <a href={enderecoDaVaga(slug, v.codigo, v.slug)}>{v.titulo}</a>
      </h3>
      <p className="recrut-pub__linha">
        {v.areaNome ? (
          <span className="recrut-pub__pilula">{v.areaNome}</span>
        ) : null}
        {quando ? <span className="recrut-pub__mudo">{quando}</span> : null}
      </p>
      <ul className="recrut-pub__chips">
        <li>
          <IconeDocumento tamanho={14} />
          {v.regimeNome}
        </li>
        <li>
          <IconeEmpresa tamanho={14} />
          {v.modeloNome}
        </li>
        {v.nivelNome ? (
          <li>
            <IconeMaleta tamanho={14} />
            {v.nivelNome}
          </li>
        ) : null}
        {lugar(v) ? (
          <li>
            <IconeLocal tamanho={14} />
            {lugar(v)}
          </li>
        ) : null}
      </ul>
      <div className="recrut-pub__vaga-pe">
        {salario ? (
          <span>
            <strong>{salario}</strong>{" "}
            <span className="recrut-pub__mudo">/mês</span>
          </span>
        ) : (
          <span className="recrut-pub__mudo">Salário a combinar</span>
        )}
        <a
          className="recrut-pub__botao-claro"
          href={enderecoDaVaga(slug, v.codigo, v.slug)}
          aria-label={`Ver a vaga ${v.titulo}`}
        >
          Ver vaga <IconeAvancar tamanho={14} />
        </a>
      </div>
    </article>
  );
}

function ListaDeVagas({
  vagas,
  slug,
}: {
  readonly vagas: readonly ResumoDaVagaPublica[];
  readonly slug: string;
}) {
  return (
    <ul className="recrut-pub__lista">
      {vagas.map((v) => (
        <li key={v.codigo}>
          <CartaoDaVaga v={v} slug={slug} />
        </li>
      ))}
    </ul>
  );
}

/** Tira acentos e caixa, para a busca casar "gestao" com "Gestão". */
const normalizar = (t: string) =>
  t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

/** T231 — R-101: a busca da página casa título, área, nível e cidade. */
export function filtrarVagasPublicas(
  vagas: readonly ResumoDaVagaPublica[],
  busca: string,
  areas: readonly string[],
): ResumoDaVagaPublica[] {
  const termo = normalizar(busca);
  return vagas.filter(
    (v) =>
      (areas.length === 0 || (v.area !== null && areas.includes(v.area))) &&
      (!termo ||
        normalizar(
          [v.titulo, v.areaNome, v.nivelNome, v.cidade, v.uf]
            .filter(Boolean)
            .join(" "),
        ).includes(termo)),
  );
}

// ---------------------------------------------------------- carreiras

/** T231 — a logo da página (endereço com a versão), se houver. */
export function logoDaPagina(
  pagina: {
    codigo: string;
    marca?: { logo: boolean; versao: string } | null;
  } | null,
): string | null {
  return pagina?.marca?.logo
    ? imagemDaPagina(pagina.codigo, "logo", pagina.marca.versao)
    : null;
}

const REDES = [
  ["site", "Site"],
  ["linkedin", "LinkedIn"],
  ["instagram", "Instagram"],
  ["youtube", "YouTube"],
  ["facebook", "Facebook"],
] as const;

/** T232 — o ícone de cada linha de "Como trabalhamos", pelo rótulo. */
function iconeDoRotulo(rotulo: string) {
  const r = normalizar(rotulo);
  if (/benef|vale|plano|aux/.test(r)) return IconePresente;
  if (/hor|jornada|escala|turno/.test(r)) return IconeRelogio;
  if (/local|endere|onde|sede|escrit|modelo/.test(r)) return IconeLocal;
  if (/salar|remunera|pagamento|bonus|comiss/.test(r)) return IconeDinheiro;
  if (/equipe|time|pessoas|cultura/.test(r)) return IconeEquipe;
  if (/processo|seleti|etapa|contrat/.test(r)) return IconeDocumento;
  if (/forma|curso|treina|desenvolv/.test(r)) return IconeFormacao;
  return IconeInformacao;
}

/**
 * T232 — "Como trabalhamos": de 2 a 8 linhas, todas no formato
 * "Rótulo: texto" (rótulo de 2 a 40 caracteres), viram uma grade. Fora
 * disso, `null` (a página mostra a lista de informações adicionais).
 */
export function comoTrabalhamos(
  informacoes: readonly string[],
): { rotulo: string; valor: string }[] | null {
  const linhas = informacoes.map((i) => i.trim()).filter(Boolean);
  if (linhas.length < 2 || linhas.length > 8) return null;
  const itens: { rotulo: string; valor: string }[] = [];
  for (const l of linhas) {
    const m = /^([^:]{2,40}):\s*(\S.*)$/.exec(l);
    const rotulo = m?.[1]?.trim() ?? "";
    if (!m || rotulo.length < 2) return null;
    itens.push({ rotulo, valor: m[2]!.trim() });
  }
  return itens;
}

/** T231 — D-30: o atalho `#/carreiras/<endereço>` acha a página. */
export function CarreirasPorEndereco({
  slug,
  api = cliente,
}: {
  readonly slug: string;
  readonly api?: Cliente;
}) {
  useTituloRestaurado();
  const [codigo, setCodigo] = useState<string | null>(null);
  const [falha, setFalha] = useState<"404" | "erro" | null>(null);
  const [tentativa, setTentativa] = useState(0);
  useEffect(() => {
    api
      .porEndereco(slug)
      .then((r) => setCodigo(r.codigo))
      .catch((e) =>
        setFalha(
          e instanceof ErroPublicoDoRecrutamento && e.status === 404
            ? "404"
            : "erro",
        ),
      );
  }, [api, slug, tentativa]);
  if (falha)
    return (
      <Falha
        falha={falha}
        oQue="pagina"
        onTentar={() => {
          setFalha(null);
          setTentativa((t) => t + 1);
        }}
      />
    );
  if (!codigo) return <Carregando />;
  return <CarreirasDaEmpresa codigo={codigo} api={api} />;
}

/** A seção pedida no endereço (`?secao=vagas`), vinda da página da vaga. */
function secaoDoEndereco(): "sobre" | "vagas" | null {
  const busca = window.location.hash.split("?")[1] ?? "";
  const s = new URLSearchParams(busca).get("secao");
  return s === "sobre" || s === "vagas" ? s : null;
}

/**
 * T232 — "Ver um exemplo": a mesma página, com empresa e vagas fictícias
 * montadas no navegador. Uma faixa avisa que é exemplo e os links ficam
 * parados (não há vaga real para abrir).
 */
export function CarreirasDeExemplo() {
  const api = useMemo<Cliente>(() => {
    const dados = carreirasDeExemplo();
    return { ...cliente, carreiras: () => Promise.resolve(dados) };
  }, []);
  return <CarreirasDaEmpresa codigo="exemplo" api={api} exemplo />;
}

export function CarreirasDaEmpresa({
  codigo,
  api = cliente,
  exemplo = false,
}: {
  readonly codigo: string;
  readonly api?: Cliente;
  readonly exemplo?: boolean;
}) {
  useTituloRestaurado();
  const [d, setD] = useState<CarreirasPublicas | null>(null);
  const [falha, setFalha] = useState<"404" | "erro" | null>(null);
  const [tentativa, setTentativa] = useState(0);
  const [busca, setBusca] = useState("");
  const [area, setArea] = useState("");
  const sobre = useRef<HTMLElement>(null);
  const vagasRef = useRef<HTMLElement>(null);
  useEffect(() => {
    api
      .carreiras(codigo)
      .then((r) => {
        setD(r);
        if (exemplo) {
          document.title = "Exemplo de página de carreiras";
          return;
        }
        corrigirEndereco(enderecoDaCarreira(r.pagina.codigo, r.pagina.slug));
        document.title = `Vagas na ${r.pagina.marca?.nome ?? r.empresa.nome}`;
      })
      .catch((e) =>
        setFalha(
          e instanceof ErroPublicoDoRecrutamento && e.status === 404
            ? "404"
            : "erro",
        ),
      );
  }, [api, codigo, tentativa, exemplo]);
  const rolar = (secao: "sobre" | "vagas") =>
    (secao === "sobre" ? sobre : vagasRef).current?.scrollIntoView?.({
      behavior: "smooth",
      block: "start",
    });
  useEffect(() => {
    const s = d ? secaoDoEndereco() : null;
    if (s) rolar(s);
  }, [d]);
  const opcoesDeArea = useMemo(() => {
    const m = new Map<string, string>();
    for (const v of d?.vagas ?? [])
      if (v.area) m.set(v.area, v.areaNome ?? v.area);
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));
  }, [d]);

  if (falha)
    return (
      <Falha
        falha={falha}
        oQue="pagina"
        onTentar={() => {
          setFalha(null);
          setTentativa((t) => t + 1);
        }}
      />
    );
  if (!d) return <Carregando />;
  const marca = d.pagina.marca ?? null;
  const nome = marca?.nome ?? d.empresa.nome;
  const logo = logoDaPagina(d.pagina);
  const informacoes = d.pagina.informacoes ?? [];
  const grade = comoTrabalhamos(informacoes);
  const links = REDES.flatMap(([campo, rotulo]) => {
    const href = d.pagina[campo];
    return href ? [{ campo, rotulo, href }] : [];
  });
  const filtradas = filtrarVagasPublicas(d.vagas, busca, area ? [area] : []);
  const total = d.vagas.length;
  const porte = d.empresa.porte ? PORTES[d.empresa.porte] : null;
  const cadastro = d.pagina.bancoAberto
    ? enderecoDoCadastro(d.pagina.codigo, d.pagina.slug)
    : null;
  const temSobre = Boolean(d.pagina.apresentacao) || informacoes.length > 0;
  const limpar = () => {
    setBusca("");
    setArea("");
  };
  return (
    <div
      className="recrut-pub__raiz-do-exemplo"
      onClickCapture={
        exemplo
          ? (e) => {
              // No exemplo, nenhum link sai da página.
              if ((e.target as HTMLElement).closest("a")) e.preventDefault();
            }
          : undefined
      }
    >
      <Moldura
        larga
        semTopo
        marca={marca}
        rodape={{ empresa: nome, contato: d.pagina.contato ?? null }}
      >
        {exemplo ? (
          <p className="recrut-pub__faixa-exemplo" role="note">
            Página de exemplo: a empresa e as vagas são fictícias, e os links
            não abrem. A sua página fica assim, com a sua marca e as suas vagas.
          </p>
        ) : null}
        <div className="recrut-pub__capa" aria-hidden="true">
          {marca?.capa ? (
            <img
              src={imagemDaPagina(d.pagina.codigo, "capa", marca.versao)}
              alt=""
            />
          ) : null}
        </div>
        <section className="recrut-pub__empresa-topo">
          <div className="recrut-pub__largura recrut-pub__empresa-linha">
            <SeloDaEmpresa nome={nome} logo={logo} tamanho="lg" />
            <div className="recrut-pub__empresa-dados">
              <h1 className="recrut-pub__titulo">{nome}</h1>
              <p className="recrut-pub__linha recrut-pub__mudo">
                {marca?.frase ? (
                  <>
                    <span>{marca.frase}</span>
                    <span aria-hidden="true">·</span>
                  </>
                ) : null}
                <span>
                  {total === 0
                    ? "Nenhuma vaga aberta agora"
                    : plural(total, "vaga aberta", "vagas abertas")}
                </span>
              </p>
              <p className="recrut-pub__chips recrut-pub__chips--soltos">
                {d.empresa.cidade ? (
                  <span>
                    <IconeLocal tamanho={14} />
                    {lugar(d.empresa)}
                  </span>
                ) : null}
                {porte ? (
                  <span>
                    <IconeEquipe tamanho={14} />
                    {porte}
                  </span>
                ) : null}
              </p>
            </div>
            <div className="recrut-pub__empresa-acoes">
              {links.map((l) => (
                <a
                  key={l.campo}
                  className="recrut-pub__rede"
                  href={l.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${l.rotulo} da ${nome}`}
                  title={l.rotulo}
                >
                  <IconeLink tamanho={16} />
                </a>
              ))}
              {total > 0 ? (
                <button
                  type="button"
                  className="recrut-pub__botao"
                  onClick={() => rolar("vagas")}
                >
                  Ver vagas abertas
                  <IconeDescer tamanho={14} />
                </button>
              ) : cadastro ? (
                <a className="recrut-pub__botao" href={cadastro}>
                  Banco de talentos
                </a>
              ) : null}
            </div>
          </div>
        </section>
        <div
          className={`recrut-pub__largura recrut-pub__colunas${temSobre ? "" : " recrut-pub__colunas--uma"}`}
        >
          {temSobre ? (
            <section
              ref={sobre}
              className="recrut-pub__coluna"
              aria-labelledby="pub-sobre"
            >
              <div className="recrut-pub__bloco">
                <span className="recrut-pub__sobretitulo">A empresa</span>
                <h2 id="pub-sobre">Sobre a {nome}</h2>
                {d.pagina.apresentacao ? (
                  <p className="recrut-pub__texto recrut-pub__quebras">
                    {d.pagina.apresentacao}
                  </p>
                ) : null}
              </div>
              {grade ? (
                <section className="recrut-pub__cartao recrut-pub__cartao--secao">
                  <h3 className="recrut-pub__cartao-titulo">
                    Como trabalhamos
                  </h3>
                  <dl className="recrut-pub__como">
                    {grade.map((g) => {
                      const Icone = iconeDoRotulo(g.rotulo);
                      return (
                        <div key={g.rotulo}>
                          <span
                            className="recrut-pub__icone-marca"
                            aria-hidden="true"
                          >
                            <Icone tamanho={14} />
                          </span>
                          <dt>{g.rotulo}</dt>
                          <dd>{g.valor}</dd>
                        </div>
                      );
                    })}
                  </dl>
                </section>
              ) : informacoes.length > 0 ? (
                <section className="recrut-pub__cartao recrut-pub__cartao--secao">
                  <h3 className="recrut-pub__cartao-titulo">
                    <span
                      className="recrut-pub__icone-marca"
                      aria-hidden="true"
                    >
                      <IconeInformacao tamanho={14} />
                    </span>
                    Informações adicionais
                  </h3>
                  <ul className="recrut-pub__texto recrut-pub__cartao-corpo">
                    {informacoes.map((i) => (
                      <li key={i}>{i}</li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </section>
          ) : null}
          <section
            ref={vagasRef}
            className="recrut-pub__coluna recrut-pub__coluna--vagas"
            aria-labelledby="pub-vagas"
          >
            <div className="recrut-pub__bloco recrut-pub__bloco--justo">
              <span className="recrut-pub__sobretitulo">Vagas</span>
              <h2 id="pub-vagas" className="recrut-pub__titulo-contador">
                Vagas abertas
                <span className="recrut-pub__contador">{total}</span>
              </h2>
            </div>
            {total > 2 ? (
              <div className="recrut-pub__busca">
                <label className="recrut-pub__busca-campo">
                  <IconeBuscar tamanho={16} />
                  <input
                    type="search"
                    value={busca}
                    onChange={(e) => setBusca(e.target.value)}
                    placeholder="Buscar por cargo, área ou cidade"
                    aria-label="Buscar vaga"
                  />
                </label>
                {busca ? (
                  <button
                    type="button"
                    className="recrut-pub__limpar"
                    onClick={() => setBusca("")}
                  >
                    Limpar busca
                  </button>
                ) : null}
                {opcoesDeArea.length > 1 ? (
                  <select
                    className="recrut-pub__filtro-area"
                    aria-label="Área"
                    value={area}
                    onChange={(e) => setArea(e.target.value)}
                  >
                    <option value="">Todas as áreas</option>
                    {opcoesDeArea.map(([valor, rotulo]) => (
                      <option key={valor} value={valor}>
                        {rotulo}
                      </option>
                    ))}
                  </select>
                ) : null}
              </div>
            ) : null}
            {total === 0 ? (
              <div className="recrut-pub__cartao recrut-pub__vazio">
                <strong>Nenhuma vaga aberta agora</strong>
                <p className="recrut-pub__texto recrut-pub__mudo">
                  {cadastro
                    ? "Deixe seu currículo no banco de talentos e a empresa lembra de você quando abrir uma vaga."
                    : "Volte em breve para ver as novas vagas."}
                </p>
              </div>
            ) : filtradas.length === 0 ? (
              <div className="recrut-pub__cartao recrut-pub__vazio">
                <strong>Nenhuma vaga com essa busca.</strong>
                <div>
                  <button
                    type="button"
                    className="recrut-pub__botao-claro"
                    onClick={limpar}
                  >
                    Ver todas as vagas
                  </button>
                </div>
              </div>
            ) : (
              <ListaDeVagas vagas={filtradas} slug={d.pagina.slug} />
            )}
            {cadastro ? (
              <section className="recrut-pub__convite">
                <h3>
                  {total === 0
                    ? "Quer ser lembrado quando abrir uma vaga?"
                    : "Não achou a vaga certa?"}
                </h3>
                <p className="recrut-pub__texto recrut-pub__mudo">
                  {d.pagina.textoConvite ??
                    `Deixe seu currículo no banco de talentos da ${nome}. Quando abrir uma vaga com o seu perfil, o RH já encontra você.`}
                </p>
                <div>
                  <a className="recrut-pub__botao" href={cadastro}>
                    Entrar no banco de talentos
                  </a>
                </div>
              </section>
            ) : null}
          </section>
        </div>
      </Moldura>
    </div>
  );
}

// -------------------------------------------------------------- vaga

/**
 * T232 — as abas da vaga (A vaga, Requisitos, Benefícios): a marcada segue
 * o clique e a rolagem, como na referência.
 */
function AbasDaVaga({
  partes,
  onIr,
}: {
  readonly partes: readonly (readonly [string, string])[];
  readonly onIr: (id: string) => void;
}) {
  const [ativa, setAtiva] = useState(partes[0]?.[0] ?? "");
  const ids = partes.map(([id]) => id).join(",");
  useEffect(() => {
    const lista = ids.split(",");
    const medir = () => {
      let atual = lista[0] ?? "";
      for (const id of lista) {
        const el = document.getElementById(`parte-${id}`);
        if (el && el.getBoundingClientRect().top <= 120) atual = id;
      }
      // No fim da página, a última parte (mesmo curta) fica marcada.
      const fim =
        window.innerHeight + window.scrollY >=
        document.documentElement.scrollHeight - 4;
      if (fim && window.scrollY > 0) atual = lista[lista.length - 1] ?? atual;
      setAtiva(atual);
    };
    window.addEventListener("scroll", medir, { passive: true });
    return () => window.removeEventListener("scroll", medir);
  }, [ids]);
  return (
    <nav className="recrut-pub__abas" aria-label="Partes da vaga">
      {partes.map(([id, rotulo]) => (
        <button
          key={id}
          type="button"
          aria-current={ativa === id ? "true" : undefined}
          onClick={() => {
            setAtiva(id);
            onIr(id);
          }}
        >
          {rotulo}
        </button>
      ))}
    </nav>
  );
}

/**
 * O cartão lateral da vaga. T232: o bloco do salário só aparece quando a
 * empresa mostra o salário; a grade sempre tem os quatro itens ("—" quando
 * falta).
 */
function ResumoLateral({ v }: { readonly v: VagaPublica }) {
  const salario = salarioCurto(v.salario);
  const itens = [
    ["Local", lugar(v), IconeLocal],
    ["Modelo", v.modeloNome, IconeEmpresa],
    ["Contrato", v.regimeNome, IconeDocumento],
    ["Nível", v.nivelNome, IconeMaleta],
  ] as const;
  return (
    <section
      className="recrut-pub__cartao recrut-pub__resumo"
      aria-label="Resumo da vaga"
    >
      {salario ? (
        <div className="recrut-pub__resumo-salario">
          <span className="recrut-pub__linha recrut-pub__mudo">
            <span className="recrut-pub__icone-marca" aria-hidden="true">
              <IconeDinheiro tamanho={14} />
            </span>
            Salário mensal
          </span>
          <strong className="recrut-pub__valor">
            {salario.replace(" – ", " a ")}
          </strong>
          <span className="recrut-pub__mudo recrut-pub__pequeno">
            {[v.beneficios.length > 0 ? "Mais benefícios" : null, v.regimeNome]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </div>
      ) : null}
      <dl className="recrut-pub__grade">
        {itens.map(([rotulo, valor, Icone]) => (
          <div key={rotulo}>
            <Icone tamanho={14} />
            <dt>{rotulo}</dt>
            <dd>{valor || "—"}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** T232 — o compartilhar do sistema só no celular; no computador, copia. */
function noCelular(): boolean {
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
}

/** T231 — R-102: copia o link (ou usa o compartilhar do celular). */
function BotaoCompartilhar({
  titulo,
  className,
  rotulo = "Compartilhar",
  soIcone = false,
}: {
  readonly titulo: string;
  readonly className: string;
  readonly rotulo?: string;
  /** Na barra do celular: só o ícone, com o nome para leitores de tela. */
  readonly soIcone?: boolean;
}) {
  const [estado, setEstado] = useState<"" | "copiado" | "erro">("");
  async function compartilhar() {
    const url = window.location.href.split("?")[0]!;
    if (noCelular() && typeof navigator.share === "function") {
      try {
        await navigator.share({ title: titulo, url });
      } catch {
        // A pessoa cancelou o compartilhamento: nada a fazer.
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setEstado("copiado");
    } catch {
      setEstado("erro");
    }
    window.setTimeout(() => setEstado(""), 2500);
  }
  const texto =
    estado === "copiado"
      ? "Link da vaga copiado"
      : estado === "erro"
        ? "Não deu para copiar. Copie o endereço do navegador."
        : rotulo;
  return (
    <button
      type="button"
      className={className}
      onClick={() => void compartilhar()}
      {...(soIcone ? { "aria-label": "Compartilhar a vaga" } : {})}
    >
      <IconeLink tamanho={14} />
      {soIcone ? (
        <span className="recrut-pub__aviso-flutuante" aria-live="polite">
          {estado ? texto : ""}
        </span>
      ) : (
        <span aria-live="polite">{texto}</span>
      )}
    </button>
  );
}

/** T232 — a lista curta de vagas (até 5 linhas) com "Ver todas". */
function ListaCurtaDeVagas({
  titulo,
  vagas,
  slug,
  todas,
}: {
  readonly titulo: string;
  readonly vagas: readonly ResumoDaVagaPublica[];
  readonly slug: string;
  readonly todas: string | null;
}) {
  if (vagas.length === 0) return null;
  return (
    <section className="recrut-pub__cartao recrut-pub__curta">
      <div className="recrut-pub__curta-topo">
        <h2 className="recrut-pub__cartao-titulo">{titulo}</h2>
        {todas ? (
          <a className="recrut-pub__link-marca" href={todas}>
            Ver todas
          </a>
        ) : null}
      </div>
      <ul>
        {vagas.slice(0, 5).map((v) => (
          <li key={v.codigo}>
            <span className="recrut-pub__curta-icone" aria-hidden="true">
              <IconeMaleta tamanho={16} />
            </span>
            <span>
              <strong>{v.titulo}</strong>
              <span className="recrut-pub__mudo recrut-pub__pequeno">
                {[lugar(v), v.modeloNome, v.regimeNome]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </span>
            <a
              className="recrut-pub__botao-claro"
              href={enderecoDaVaga(slug, v.codigo, v.slug)}
              aria-label={`Ver a vaga ${v.titulo}`}
            >
              Ver vaga <IconeAvancar tamanho={12} />
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A faixa de topo com o selo, um sobretítulo e o título. */
function FaixaComTitulo({
  nome,
  logo,
  rotulo,
  titulo,
  tituloRef,
}: {
  readonly nome: string;
  readonly logo: string | null;
  readonly rotulo: string;
  readonly titulo: string;
  readonly tituloRef?: React.Ref<HTMLHeadingElement>;
}) {
  return (
    <section className="recrut-pub__faixa">
      <div className="recrut-pub__largura recrut-pub__faixa-conteudo">
        <div className="recrut-pub__faixa-titulo">
          <SeloDaEmpresa nome={nome} logo={logo} />
          <div>
            <span className="recrut-pub__pequeno">{rotulo}</span>
            <h1 className="recrut-pub__titulo" ref={tituloRef} tabIndex={-1}>
              {titulo}
            </h1>
          </div>
        </div>
      </div>
    </section>
  );
}

/** O que chega de volta quando o envio termina. */
interface EnvioFeito {
  readonly nome: string;
  readonly email: string;
  readonly quando: Date;
}

/** A linha do tempo da confirmação: feito, em andamento e próximo. */
function LinhaDoTempo({
  itens,
}: {
  readonly itens: readonly {
    titulo: string;
    texto: string;
    estado: "feito" | "agora" | "depois";
  }[];
}) {
  return (
    <ol className="recrut-pub__tempo">
      {itens.map((i, n) => (
        <li key={i.titulo} data-estado={i.estado}>
          <span className="recrut-pub__tempo-ponto" aria-hidden="true">
            {i.estado === "feito" ? <MarcaDeFeito /> : n + 1}
          </span>
          <span>
            <strong>{i.titulo}</strong>
            <span className="recrut-pub__mudo recrut-pub__pequeno">
              {i.texto}
            </span>
          </span>
        </li>
      ))}
    </ol>
  );
}

/** O visto simples do passo concluído e do selo da confirmação. */
function MarcaDeFeito({ tamanho = 12 }: { readonly tamanho?: number }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width={tamanho}
      height={tamanho}
      viewBox="0 0 24 24"
      fill="none"
    >
      <path
        d="M5 12.5l4.5 4.5L19 7.5"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** T232 — o topo do cartão de confirmação: selo ao lado do título e do texto. */
function TopoDaConfirmacao({
  tituloRef,
  titulo,
  texto,
}: {
  readonly tituloRef: RefObject<HTMLHeadingElement>;
  readonly titulo: string;
  readonly texto: string;
}) {
  return (
    <div className="recrut-pub__confirmado-topo">
      <span className="recrut-pub__ok" aria-hidden="true">
        <span>
          <MarcaDeFeito tamanho={14} />
        </span>
      </span>
      <div>
        <h2 id="pub-ok" ref={tituloRef} tabIndex={-1}>
          {titulo}
        </h2>
        <p className="recrut-pub__texto">{texto}</p>
      </div>
    </div>
  );
}

const primeiroNome = (nome: string) => nome.trim().split(/\s+/)[0] ?? "";
const horaDe = (d: Date) => formatarInstante(d.toISOString()).slice(-5);
/** "Hoje, 10:05". */
const hojeAs = (d: Date) => `Hoje, ${horaDe(d)}`;

/** T232 — a página de "candidatura enviada" (a página inteira). */
function CandidaturaEnviada({
  envio,
  titulo,
  nome,
  logo,
  outras,
  slugEmpresa,
  carreira,
}: {
  readonly envio: EnvioFeito;
  readonly titulo: string;
  readonly nome: string;
  readonly logo: string | null;
  readonly outras: readonly ResumoDaVagaPublica[];
  readonly slugEmpresa: string;
  readonly carreira: string | null;
}) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <>
      <FaixaComTitulo
        nome={nome}
        logo={logo}
        rotulo="Candidatura enviada para"
        titulo={titulo}
      />
      <div className="recrut-pub__largura recrut-pub__confirmacao">
        <section
          className="recrut-pub__cartao recrut-pub__confirmado"
          aria-labelledby="pub-ok"
        >
          <TopoDaConfirmacao
            tituloRef={ref}
            titulo={`Candidatura enviada, ${primeiroNome(envio.nome)}!`}
            texto={`Enviamos a confirmação para ${envio.email}. É por esse e-mail que a ${nome} vai falar com você.`}
          />
          <div className="recrut-pub__confirmado-passos">
            <LinhaDoTempo
              itens={[
                {
                  titulo: "Candidatura recebida",
                  texto: hojeAs(envio.quando),
                  estado: "feito",
                },
                {
                  titulo: "O RH analisa seu currículo",
                  texto: "Costuma levar alguns dias úteis.",
                  estado: "agora",
                },
                {
                  titulo: "A empresa fala com você se avançar",
                  texto:
                    "Por e-mail ou telefone. Se não avançar, a empresa também pode avisar por e-mail.",
                  estado: "depois",
                },
              ]}
            />
          </div>
        </section>
        <section className="recrut-pub__cartao recrut-pub__aviso">
          <span className="recrut-pub__aviso-icone" aria-hidden="true">
            <IconeInformacao tamanho={18} />
          </span>
          <p className="recrut-pub__texto">
            A empresa pode pedir que você responda uma pesquisa curta. O convite
            chega por e-mail, e você entra com o mesmo CPF da candidatura.
          </p>
        </section>
        <ListaCurtaDeVagas
          titulo={`Outras vagas da ${nome}`}
          vagas={outras}
          slug={slugEmpresa}
          todas={carreira ? `${carreira}?secao=vagas` : null}
        />
      </div>
    </>
  );
}

export function VagaPublicaDaEmpresa({
  codigoVaga,
  candidatura,
  api = cliente,
}: {
  readonly codigoVaga: string;
  readonly candidatura: boolean;
  readonly api?: Cliente;
}) {
  useTituloRestaurado();
  const [d, setD] = useState<PaginaDaVagaPublica | null>(null);
  const [falha, setFalha] = useState<"404" | "erro" | null>(null);
  const [tentativa, setTentativa] = useState(0);
  const [envio, setEnvio] = useState<EnvioFeito | null>(null);
  useEffect(() => {
    api
      .vaga(codigoVaga)
      .then((r) => {
        setD(r);
        if (!r.encerrada && r.pagina)
          corrigirEndereco(
            enderecoDaVaga(r.pagina.slug, r.vaga.codigo, r.vaga.slug),
          );
        document.title = r.encerrada
          ? `${r.vaga.titulo} · ${r.empresa.nome}`
          : `${r.vaga.titulo}${r.vaga.cidade ? ` — ${[r.vaga.cidade, r.vaga.uf].filter(Boolean).join(" - ")}` : ""} · ${r.empresa.nome}`;
      })
      .catch((e) =>
        setFalha(
          e instanceof ErroPublicoDoRecrutamento && e.status === 404
            ? "404"
            : "erro",
        ),
      );
  }, [api, codigoVaga, tentativa]);
  const titulo = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    titulo.current?.focus();
  }, [candidatura, d]);

  if (falha)
    return (
      <Falha
        falha={falha}
        oQue="vaga"
        onTentar={() => {
          setFalha(null);
          setTentativa((t) => t + 1);
        }}
      />
    );
  if (!d) return <Carregando />;

  const marca = d.pagina?.marca ?? null;
  const nome = marca?.nome ?? d.empresa.nome;
  const logo = logoDaPagina(d.pagina);
  const linkDaCarreira = d.pagina
    ? enderecoDaCarreira(d.pagina.codigo, d.pagina.slug)
    : null;
  const cadastro = d.pagina?.bancoAberto
    ? enderecoDoCadastro(d.pagina.codigo, d.pagina.slug)
    : null;
  const cabecalho: Cabecalho = {
    nome,
    logo,
    carreira: linkDaCarreira,
    total: d.encerrada ? null : (d.totalAbertas ?? null),
    botao: cadastro ? { rotulo: "Banco de talentos", href: cadastro } : null,
  };
  const rodape = { empresa: nome, contato: d.pagina?.contato ?? null };
  const slugEmpresa = d.pagina?.slug ?? "empresa";
  if (d.encerrada) {
    return (
      <Moldura cabecalho={cabecalho} marca={marca} larga rodape={rodape}>
        <FaixaComTitulo
          nome={nome}
          logo={logo}
          rotulo="Vaga encerrada"
          titulo={d.vaga.titulo}
          tituloRef={titulo}
        />
        <div className="recrut-pub__largura recrut-pub__confirmacao">
          <section className="recrut-pub__cartao">
            <h2>Esta vaga não recebe mais candidaturas</h2>
            <p className="recrut-pub__texto recrut-pub__mudo">
              {d.vaga.titulo} foi encerrada
              {d.encerradaEm
                ? ` em ${formatarDiaDoInstante(d.encerradaEm)}`
                : ""}
              . Veja abaixo as vagas abertas da {nome}.
            </p>
          </section>
          <ListaCurtaDeVagas
            titulo={`Vagas abertas na ${nome}`}
            vagas={d.outras}
            slug={slugEmpresa}
            todas={linkDaCarreira ? `${linkDaCarreira}?secao=vagas` : null}
          />
          {cadastro ? (
            <section className="recrut-pub__cartao recrut-pub__acao">
              <h2>Não achou sua vaga?</h2>
              <p className="recrut-pub__texto recrut-pub__mudo">
                Deixe seu currículo no banco de talentos da {nome} e seja
                lembrado nas próximas oportunidades.
              </p>
              <div>
                <a className="recrut-pub__botao" href={cadastro}>
                  Deixar meu currículo
                </a>
              </div>
            </section>
          ) : null}
        </div>
      </Moldura>
    );
  }

  const v = d.vaga;
  const quando = publicadaHa(v.publicadaEm);

  if (candidatura) {
    if (envio)
      return (
        <Moldura cabecalho={cabecalho} marca={marca} larga rodape={rodape}>
          <CandidaturaEnviada
            envio={envio}
            titulo={v.titulo}
            nome={nome}
            logo={logo}
            outras={d.outras}
            slugEmpresa={slugEmpresa}
            carreira={linkDaCarreira}
          />
        </Moldura>
      );
    return (
      <Moldura cabecalho={cabecalho} marca={marca} larga rodape={rodape}>
        <section className="recrut-pub__faixa">
          <div className="recrut-pub__largura recrut-pub__faixa-conteudo">
            <a
              className="recrut-pub__voltar"
              href={enderecoDaVaga(slugEmpresa, v.codigo, v.slug)}
            >
              <IconeVoltar tamanho={14} />
              Voltar para a vaga
            </a>
            <div className="recrut-pub__faixa-titulo">
              <SeloDaEmpresa nome={nome} logo={logo} />
              <div>
                <span className="recrut-pub__pequeno">Candidatura para</span>
                <h1 className="recrut-pub__titulo" ref={titulo} tabIndex={-1}>
                  {v.titulo}
                </h1>
              </div>
            </div>
            <p className="recrut-pub__chips recrut-pub__chips--soltos">
              <span>
                <IconeEmpresa tamanho={14} />
                {nome}
              </span>
              {lugar(v) ? (
                <span>
                  <IconeLocal tamanho={14} />
                  {lugar(v)}
                </span>
              ) : null}
              <span>
                <IconeDocumento tamanho={14} />
                {v.modeloNome} · {v.regimeNome}
              </span>
            </p>
          </div>
        </section>
        <div className="recrut-pub__largura recrut-pub__miolo">
          <FormularioDoCandidato
            api={api}
            tipo="vaga"
            codigo={v.codigo}
            empresa={nome}
            onEnviado={setEnvio}
            lado={<ResumoLateral v={v} />}
          />
        </div>
      </Moldura>
    );
  }

  const partes = [
    ["vaga", "A vaga"],
    ...(v.requisitosObrigatorios.length ||
    v.requisitosDesejaveis.length ||
    v.formacaoMinima
      ? ([["requisitos", "Requisitos"]] as const)
      : []),
    ...(v.beneficios.length ? ([["beneficios", "Benefícios"]] as const) : []),
  ] as const;
  const irPara = (id: string) =>
    document
      .getElementById(`parte-${id}`)
      ?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  const candidatar = enderecoDaVaga(slugEmpresa, v.codigo, v.slug, true);
  const requisitos = (
    t: string,
    selo: string,
    itens: readonly string[],
    desejaveis = false,
  ) =>
    itens.length ? (
      <div
        className={
          desejaveis
            ? "recrut-pub__cartao recrut-pub__requisitos recrut-pub__requisitos--desejaveis"
            : "recrut-pub__cartao recrut-pub__requisitos"
        }
      >
        <h4>
          {t} <span className="recrut-pub__pilula">{selo}</span>
        </h4>
        <ul>
          {itens.map((x, i) => (
            <li key={i}>
              <span className="recrut-pub__visto" aria-hidden="true">
                <IconeVisto tamanho={12} />
              </span>
              {x}
            </li>
          ))}
        </ul>
      </div>
    ) : null;
  const linhaDaEmpresa = [marca?.frase, lugar(d.empresa)]
    .filter(Boolean)
    .join(" · ");

  return (
    <Moldura cabecalho={cabecalho} marca={marca} larga rodape={rodape}>
      <section className="recrut-pub__faixa recrut-pub__faixa--vaga">
        <div className="recrut-pub__largura recrut-pub__faixa-conteudo">
          <nav className="recrut-pub__caminho" aria-label="Caminho">
            {linkDaCarreira ? (
              <a href={`${linkDaCarreira}?secao=vagas`}>Vagas abertas</a>
            ) : (
              <span>Vagas abertas</span>
            )}
            {v.areaNome ? (
              <>
                <span aria-hidden="true">/</span>
                <span>{v.areaNome}</span>
              </>
            ) : null}
          </nav>
          <div className="recrut-pub__faixa-empresa">
            <SeloDaEmpresa nome={nome} logo={logo} />
            <span>
              <strong>{nome}</strong>
              {linhaDaEmpresa ? (
                <span className="recrut-pub__pequeno">{linhaDaEmpresa}</span>
              ) : null}
            </span>
          </div>
          <h1
            className="recrut-pub__titulo recrut-pub__titulo--grande"
            ref={titulo}
            tabIndex={-1}
          >
            {v.titulo}
          </h1>
          <p className="recrut-pub__chips recrut-pub__chips--soltos">
            {lugar(v) ? (
              <span>
                <IconeLocal tamanho={14} />
                {lugar(v)}
              </span>
            ) : null}
            <span>
              <IconeEmpresa tamanho={14} />
              {v.modeloNome}
            </span>
            <span>
              <IconeDocumento tamanho={14} />
              {[v.regimeNome, v.nivelNome].filter(Boolean).join(" · ")}
            </span>
            {quando ? (
              <span>
                <IconeRelogio tamanho={14} />
                {quando}
              </span>
            ) : null}
          </p>
          <div className="recrut-pub__faixa-acoes">
            <a className="recrut-pub__botao-invertido" href={candidatar}>
              Candidatar-se <IconeAvancar tamanho={14} />
            </a>
            <BotaoCompartilhar
              titulo={v.titulo}
              className="recrut-pub__botao-contorno"
            />
            <span className="recrut-pub__pequeno">
              Rápido de preencher e sem cadastro de senha
            </span>
          </div>
        </div>
      </section>
      <div className="recrut-pub__largura recrut-pub__colunas recrut-pub__colunas--vaga">
        <div className="recrut-pub__coluna">
          {partes.length > 1 ? (
            <AbasDaVaga partes={partes} onIr={irPara} />
          ) : null}
          <section id="parte-vaga" className="recrut-pub__bloco">
            <span className="recrut-pub__sobretitulo">A vaga</span>
            <h2>Sobre a vaga</h2>
            {v.descricao ? (
              <TextoFormatado
                texto={v.descricao}
                className="recrut-pub__texto"
              />
            ) : v.responsabilidades.length === 0 ? (
              <p className="recrut-pub__texto recrut-pub__mudo">
                A empresa ainda não escreveu uma descrição para esta vaga.
                Candidate-se para saber mais.
              </p>
            ) : null}
            {v.responsabilidades.length ? (
              <>
                <h3>No dia a dia, você vai</h3>
                <ol className="recrut-pub__numerada">
                  {v.responsabilidades.map((x, i) => (
                    <li key={i}>
                      <span aria-hidden="true">
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      {x}
                    </li>
                  ))}
                </ol>
              </>
            ) : null}
          </section>
          {partes.some(([id]) => id === "requisitos") ? (
            <section id="parte-requisitos" className="recrut-pub__bloco">
              <span className="recrut-pub__sobretitulo">Requisitos</span>
              <h2>O que você precisa ter</h2>
              <div className="recrut-pub__requisitos-grade">
                {requisitos(
                  "Obrigatórios",
                  "Obrigatório",
                  v.requisitosObrigatorios,
                )}
                {requisitos(
                  "Diferenciais",
                  "Desejável",
                  v.requisitosDesejaveis,
                  true,
                )}
              </div>
              {v.formacaoMinima ? (
                <p className="recrut-pub__linha">
                  <IconeFormacao tamanho={14} />
                  <span>
                    <strong>Formação:</strong> {v.formacaoMinima}
                  </span>
                </p>
              ) : null}
            </section>
          ) : null}
          {v.beneficios.length ? (
            <section id="parte-beneficios" className="recrut-pub__bloco">
              <span className="recrut-pub__sobretitulo">Benefícios</span>
              <h2>Benefícios</h2>
              <ul className="recrut-pub__beneficios">
                {v.beneficios.map((b, i) => (
                  <li key={i}>
                    <span
                      className="recrut-pub__icone-marca"
                      aria-hidden="true"
                    >
                      <IconePresente tamanho={14} />
                    </span>
                    {b}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <section className="recrut-pub__cartao recrut-pub__chamada">
            <div className="recrut-pub__chamada-linha">
              <SeloDaEmpresa nome={nome} logo={logo} />
              <div>
                <strong>{v.titulo}</strong>
                <span className="recrut-pub__mudo recrut-pub__pequeno">
                  {[nome, lugar(v), v.modeloNome, v.regimeNome]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </div>
              <a className="recrut-pub__botao" href={candidatar}>
                Candidatar-se <IconeAvancar tamanho={14} />
              </a>
            </div>
            <ul className="recrut-pub__garantias recrut-pub__garantias--linha">
              <li>
                <IconeRelogio tamanho={14} />
                Poucos minutos
              </li>
              <li>
                <IconeCadeado tamanho={14} />
                Sem senha
              </li>
              <li>
                <IconeEmail tamanho={14} />
                Resposta por e-mail
              </li>
            </ul>
          </section>
        </div>
        <aside className="recrut-pub__coluna recrut-pub__lateral">
          <ResumoLateral v={v} />
          <section className="recrut-pub__cartao recrut-pub__acao">
            <a
              className="recrut-pub__botao recrut-pub__botao--largo"
              href={candidatar}
            >
              Candidatar-se <IconeAvancar tamanho={14} />
            </a>
            <BotaoCompartilhar
              titulo={v.titulo}
              rotulo="Compartilhar vaga"
              className="recrut-pub__botao-claro recrut-pub__botao--largo"
            />
            <ul className="recrut-pub__garantias">
              <li>
                <IconeDocumento tamanho={14} />
                Aceita PDF, Word ou foto do currículo
              </li>
              <li>
                <IconeRelogio tamanho={14} />
                Poucos minutos, sem cadastro de senha
              </li>
              <li>
                <IconeEmail tamanho={14} />
                Resposta por e-mail em qualquer resultado
              </li>
            </ul>
          </section>
          {cadastro ? (
            <section className="recrut-pub__cartao recrut-pub__acao">
              <h3 className="recrut-pub__linha">
                <IconeAdicionarPessoa tamanho={16} />
                Procura outra oportunidade?
              </h3>
              <p className="recrut-pub__texto recrut-pub__mudo recrut-pub__pequeno">
                Cadastre seu currículo no banco de talentos da {nome} para as
                próximas oportunidades.
              </p>
              <a className="recrut-pub__link-marca" href={cadastro}>
                Entrar no banco de talentos
              </a>
            </section>
          ) : null}
        </aside>
      </div>
      {/* T232 — no celular, compartilhar e candidatar ficam presos embaixo. */}
      <div className="recrut-pub__barra-celular">
        <BotaoCompartilhar
          titulo={v.titulo}
          soIcone
          className="recrut-pub__botao-claro"
        />
        <a
          className="recrut-pub__botao recrut-pub__botao--largo"
          href={candidatar}
        >
          Candidatar-se <IconeAvancar tamanho={14} />
        </a>
      </div>
    </Moldura>
  );
}

// ---------------------------------------------- cadastro no banco

export function CadastroNoBancoDeTalentos({
  codigo,
  api = cliente,
}: {
  readonly codigo: string;
  readonly api?: Cliente;
}) {
  useTituloRestaurado();
  const [d, setD] = useState<CarreirasPublicas | null>(null);
  const [falha, setFalha] = useState<"404" | "erro" | null>(null);
  const [tentativa, setTentativa] = useState(0);
  const [envio, setEnvio] = useState<EnvioFeito | null>(null);
  const okRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    api
      .carreiras(codigo)
      .then((r) => {
        setD(r);
        corrigirEndereco(enderecoDoCadastro(r.pagina.codigo, r.pagina.slug));
        document.title = `Banco de talentos · ${r.pagina.marca?.nome ?? r.empresa.nome}`;
      })
      .catch((e) =>
        setFalha(
          e instanceof ErroPublicoDoRecrutamento && e.status === 404
            ? "404"
            : "erro",
        ),
      );
  }, [api, codigo, tentativa]);
  useEffect(() => {
    if (envio) okRef.current?.focus();
  }, [envio]);
  if (falha)
    return (
      <Falha
        falha={falha}
        oQue="pagina"
        onTentar={() => {
          setFalha(null);
          setTentativa((t) => t + 1);
        }}
      />
    );
  if (!d) return <Carregando />;
  const marca = d.pagina.marca ?? null;
  const nome = marca?.nome ?? d.empresa.nome;
  const logo = logoDaPagina(d.pagina);
  const carreira = enderecoDaCarreira(d.pagina.codigo, d.pagina.slug);
  const cabecalho: Cabecalho = {
    nome,
    logo,
    carreira,
    total: d.vagas.length,
    botao: { rotulo: "Vagas", href: `${carreira}?secao=vagas` },
  };
  const rodape = { empresa: nome, contato: d.pagina.contato ?? null };
  const temVagas = d.vagas.length > 0;
  if (!d.pagina.bancoAberto) {
    return (
      <Moldura cabecalho={cabecalho} marca={marca} rodape={rodape}>
        <section className="recrut-pub__cartao">
          <h1 className="recrut-pub__titulo">Banco de talentos fechado</h1>
          <p className="recrut-pub__texto">
            A {nome} não está recebendo currículos fora das vagas agora.
          </p>
          <div>
            <a
              className="recrut-pub__botao"
              href={temVagas ? `${carreira}?secao=vagas` : carreira}
            >
              {temVagas
                ? "Ver vagas abertas"
                : "Voltar para a página de carreiras"}
            </a>
          </div>
        </section>
      </Moldura>
    );
  }
  if (envio) {
    return (
      <Moldura cabecalho={cabecalho} marca={marca} larga rodape={rodape}>
        <FaixaComTitulo
          nome={nome}
          logo={logo}
          rotulo="Banco de talentos"
          titulo={nome}
        />
        <div className="recrut-pub__largura recrut-pub__confirmacao">
          <section
            className="recrut-pub__cartao recrut-pub__confirmado"
            aria-labelledby="pub-ok"
          >
            <TopoDaConfirmacao
              tituloRef={okRef}
              titulo={`Cadastro recebido, ${primeiroNome(envio.nome)}!`}
              texto={`Enviamos a confirmação para ${envio.email}.`}
            />
            <div className="recrut-pub__confirmado-passos">
              <LinhaDoTempo
                itens={[
                  {
                    titulo: "Currículo recebido",
                    texto: hojeAs(envio.quando),
                    estado: "feito",
                  },
                  {
                    titulo: "Você fica no banco de talentos",
                    texto: `O RH da ${nome} consulta o banco quando abre uma vaga.`,
                    estado: "agora",
                  },
                  {
                    titulo: "A empresa chama você",
                    texto:
                      "Por e-mail ou telefone, se surgir uma vaga com o seu perfil.",
                    estado: "depois",
                  },
                ]}
              />
            </div>
            {temVagas ? (
              <div>
                <a
                  className="recrut-pub__botao"
                  href={`${carreira}?secao=vagas`}
                >
                  Ver vagas abertas
                </a>
              </div>
            ) : null}
          </section>
        </div>
      </Moldura>
    );
  }
  return (
    <Moldura cabecalho={cabecalho} marca={marca} larga rodape={rodape}>
      <div className="recrut-pub__largura recrut-pub__cadastro">
        <div className="recrut-pub__cadastro-texto">
          <span className="recrut-pub__sobretitulo">Banco de talentos</span>
          <h1 className="recrut-pub__titulo recrut-pub__titulo--grande">
            Faça parte do time da {nome}
          </h1>
          <p className="recrut-pub__texto recrut-pub__mudo recrut-pub__lead">
            {d.pagina.textoConvite ??
              `Não encontrou uma vaga aberta para você? Deixe seu currículo e a ${nome} lembra de você quando surgir uma oportunidade com o seu perfil.`}
          </p>
          {/* T231 — R-125: as três garantias a quem se cadastra. */}
          <ul className="recrut-pub__pontos">
            <li>
              <span className="recrut-pub__visto" aria-hidden="true">
                <IconeVisto tamanho={12} />
              </span>
              <span>
                <strong>Só a empresa vê seu currículo</strong>
                <span className="recrut-pub__mudo recrut-pub__pequeno">
                  Só o RH da {nome} tem acesso.
                </span>
              </span>
            </li>
            <li>
              <span className="recrut-pub__visto" aria-hidden="true">
                <IconeVisto tamanho={12} />
              </span>
              <span>
                <strong>Entra na lista das próximas vagas</strong>
                <span className="recrut-pub__mudo recrut-pub__pequeno">
                  A empresa pode chamar você sem uma nova candidatura.
                </span>
              </span>
            </li>
            <li>
              <span className="recrut-pub__visto" aria-hidden="true">
                <IconeVisto tamanho={12} />
              </span>
              <span>
                <strong>Seus dados são seus</strong>
                <span className="recrut-pub__mudo recrut-pub__pequeno">
                  Você pode pedir a exclusão quando quiser.
                </span>
              </span>
            </li>
          </ul>
        </div>
        <FormularioDoCandidato
          api={api}
          tipo="cadastro"
          codigo={d.pagina.codigo}
          empresa={nome}
          onEnviado={setEnvio}
        />
      </div>
    </Moldura>
  );
}

// ------------------------------------------------ formulário

const MENSAGENS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  nome: {
    obrigatorio: "Escreva seu nome.",
    curto: "Nome muito curto.",
    longo: "Nome muito longo.",
  },
  sobrenome: { longo: "Sobrenome muito longo." },
  email: { obrigatorio: "Escreva seu e-mail.", invalido: "Confira o e-mail." },
  telefone: {
    obrigatorio: "Escreva seu telefone com DDD.",
    incompleto: "Telefone incompleto. Use o DDD.",
    invalido: "Confira o telefone.",
  },
  cpf: {
    obrigatorio: "Escreva seu CPF.",
    incompleto: "CPF incompleto.",
    invalido: "CPF inválido. Confira os números.",
  },
  cep: {
    obrigatorio: "Escreva seu CEP.",
    incompleto: "CEP incompleto.",
    nao_achou: "Não achamos esse CEP. Confira os números.",
  },
  cidade: { longo: "Cidade muito longa." },
  bairro: { longo: "Bairro muito longo." },
  uf: { invalido: "Confira o estado." },
  experiencia: {
    obrigatorio: "Escolha o tempo de experiência.",
    invalido: "Escolha uma das opções.",
  },
  mensagem: { longo: "Até 1.000 caracteres." },
  cargoDesejado: {
    obrigatorio: "Escreva o cargo que procura.",
    longo: "Até 140 caracteres.",
  },
  sobre: { longo: "Até 1.200 caracteres." },
  consentimento: { obrigatorio: "Marque que concorda com o uso dos dados." },
};

const ARQUIVO: Readonly<Record<string, string>> = {
  curriculo_vazio: "O arquivo está vazio. Escolha outro.",
  curriculo_grande_demais: "O arquivo passa de 10 MB.",
  curriculo_formato_invalido:
    "Formato não aceito. Envie PDF, DOC, DOCX, JPG, PNG ou WebP.",
  curriculo_malformado:
    "O arquivo parece corrompido. Gere de novo e envie outra vez.",
  curriculo_com_macro: "Arquivos com macro não são aceitos. Salve como PDF.",
  curriculo_reprovado_antivirus:
    "O antivírus bloqueou este arquivo. Envie outro.",
};

interface Dados {
  nome: string;
  sobrenome: string;
  email: string;
  telefone: string;
  cpf: string;
  cep: string;
  cidade: string;
  uf: string;
  bairro: string;
  experiencia: string;
  mensagem: string;
  cargoDesejado: string;
  sobre: string;
  consentimento: boolean;
  site: string;
}

const VAZIO: Dados = {
  nome: "",
  sobrenome: "",
  email: "",
  telefone: "",
  cpf: "",
  cep: "",
  cidade: "",
  uf: "",
  bairro: "",
  experiencia: "",
  mensagem: "",
  cargoDesejado: "",
  sobre: "",
  consentimento: false,
  site: "",
};

/** Conferência local (a mesma forma do servidor, que confere de novo). */
export function errosDoFormulario(
  d: Dados,
  tipo: "vaga" | "cadastro",
  arquivo: File | null,
  /** T232 — CEP que a busca não achou trava o envio (como a referência). */
  cepNaoAchado = false,
): Record<string, string> {
  const e: Record<string, string> = {};
  if (!arquivo) e.arquivo = "Envie seu currículo para continuar.";
  else if (arquivo.size > DEZ_MB) e.arquivo = "O arquivo passa de 10 MB.";
  const letras = (d.nome.match(/\p{L}/gu) ?? []).length;
  if (!d.nome.trim()) e.nome = MENSAGENS.nome!.obrigatorio!;
  else if (letras < 2) e.nome = MENSAGENS.nome!.curto!;
  if (!d.email.trim()) e.email = MENSAGENS.email!.obrigatorio!;
  else if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.email.trim()))
    e.email = MENSAGENS.email!.invalido!;
  const tel = d.telefone.replace(/\D/g, "");
  if (!tel) e.telefone = MENSAGENS.telefone!.obrigatorio!;
  else if (tel.length < 10) e.telefone = MENSAGENS.telefone!.incompleto!;
  const cpf = d.cpf.replace(/\D/g, "");
  if (!cpf) e.cpf = MENSAGENS.cpf!.obrigatorio!;
  else if (cpf.length < 11) e.cpf = MENSAGENS.cpf!.incompleto!;
  const cep = d.cep.replace(/\D/g, "");
  if (!cep) e.cep = MENSAGENS.cep!.obrigatorio!;
  else if (cep.length !== 8) e.cep = MENSAGENS.cep!.incompleto!;
  else if (cepNaoAchado) e.cep = MENSAGENS.cep!.nao_achou!;
  if (tipo === "cadastro") {
    if (!d.cargoDesejado.trim())
      e.cargoDesejado = MENSAGENS.cargoDesejado!.obrigatorio!;
    if (!d.experiencia) e.experiencia = MENSAGENS.experiencia!.obrigatorio!;
  }
  if ([...d.mensagem].length > 1000) e.mensagem = MENSAGENS.mensagem!.longo!;
  if (!d.consentimento) e.consentimento = MENSAGENS.consentimento!.obrigatorio!;
  return e;
}

/** "820 KB", "1,4 MB" (formatação própria do sistema). */
export function tamanhoDoArquivo(bytes: number): string {
  if (bytes < 1024 * 1024)
    return `${formatarInteiro(Math.max(1, Math.round(bytes / 1024)))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}

/** Uma parte do formulário, numerada na candidatura. */
function Parte({
  n,
  titulo,
  children,
}: {
  readonly n?: number;
  readonly titulo: string;
  readonly children: ReactNode;
}) {
  return (
    <section className="recrut-pub__parte">
      <h3 className="recrut-pub__passo">
        {n ? <span aria-hidden="true">{n}</span> : null}
        {titulo}
      </h3>
      {children}
    </section>
  );
}

function FormularioDoCandidato({
  api,
  tipo,
  codigo,
  empresa,
  onEnviado,
  lado = null,
}: {
  readonly api: Cliente;
  readonly tipo: "vaga" | "cadastro";
  /** Código da vaga (6) ou da página de carreiras. */
  readonly codigo: string;
  readonly empresa: string;
  /** T232 — a confirmação é uma página própria (quem chama a mostra). */
  readonly onEnviado: (e: EnvioFeito) => void;
  /** T231 — R-102: o resumo da vaga, no alto da coluna lateral. */
  readonly lado?: ReactNode;
}) {
  const [d, setD] = useState<Dados>(VAZIO);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [arrastando, setArrastando] = useState(false);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [geral, setGeral] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [passe, setPasse] = useState<PasseDoEnvio | null>(null);
  const [cepEstado, setCepEstado] = useState<
    "" | "buscando" | "ok" | "nao_achou" | "indisponivel"
  >("");
  const ultimoCep = useRef("");
  const resumoRef = useRef<HTMLDivElement>(null);
  const enviado = useRef(false);
  const mexeu = d !== VAZIO || arquivo !== null;

  // T232 — no cadastro, sair com dados preenchidos pede confirmação.
  useEffect(() => {
    if (tipo !== "cadastro" || !mexeu) return;
    const aviso = (e: BeforeUnloadEvent) => {
      if (enviado.current) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", aviso);
    return () => window.removeEventListener("beforeunload", aviso);
  }, [tipo, mexeu]);

  const mudar = <K extends keyof Dados>(k: K, v: Dados[K]) => {
    setD((x) => ({ ...x, [k]: v }));
    setErros((e) => {
      if (!e[k]) return e;
      const n = { ...e };
      delete n[k];
      return n;
    });
  };

  // CEP: com 8 dígitos, busca cidade, bairro e UF (mostrados na ajuda).
  useEffect(() => {
    const cep = d.cep.replace(/\D/g, "");
    if (cep.length !== 8) {
      ultimoCep.current = "";
      setCepEstado("");
      return;
    }
    if (cep === ultimoCep.current) return;
    ultimoCep.current = cep;
    setCepEstado("buscando");
    api
      .cep(cep)
      .then((r) => {
        setCepEstado("ok");
        setD((x) => ({
          ...x,
          cidade: r.cidade ?? "",
          uf: r.uf ?? "",
          bairro: r.bairro ?? "",
        }));
      })
      .catch((e) => {
        setD((x) => ({ ...x, cidade: "", uf: "", bairro: "" }));
        setCepEstado(
          e instanceof ErroPublicoDoRecrutamento && e.status === 404
            ? "nao_achou"
            : "indisponivel",
        );
      });
  }, [d.cep, api]);

  function escolher(f: File | undefined | null) {
    if (!f) return;
    setArquivo(f);
    setErros((e) => {
      const n = { ...e };
      delete n.arquivo;
      if (f.size > DEZ_MB) n.arquivo = "O arquivo passa de 10 MB.";
      return n;
    });
  }

  async function enviarArquivo(p: PasseDoEnvio, f: File) {
    try {
      await api.enviarCurriculo(p, f);
      setPasse(null);
      enviado.current = true;
      onEnviado({
        nome: d.nome.trim(),
        email: d.email.trim(),
        quando: new Date(),
      });
    } catch (e) {
      const codigoErro =
        e instanceof ErroPublicoDoRecrutamento ? e.codigo : null;
      if (codigoErro === "envio_expirado" || codigoErro === "envio_invalido") {
        setPasse(null);
        setGeral(
          "O tempo para enviar o currículo acabou. Envie a candidatura de novo.",
        );
        return;
      }
      if (codigoErro && ARQUIVO[codigoErro]) {
        setErros({ arquivo: ARQUIVO[codigoErro]! });
        setGeral(
          "Seus dados foram registrados, mas o currículo não foi aceito. Escolha outro arquivo e reenvie.",
        );
        return;
      }
      setGeral(
        "Seus dados foram registrados, mas o currículo não subiu. Toque em “Reenviar currículo” para tentar de novo.",
      );
    }
  }

  async function enviar(ev: FormEvent) {
    ev.preventDefault();
    if (ocupado) return;
    setGeral("");
    if (passe) {
      if (!arquivo) {
        setErros({ arquivo: "Envie seu currículo para continuar." });
        return;
      }
      setOcupado(true);
      await enviarArquivo(passe, arquivo);
      setOcupado(false);
      return;
    }
    const e = errosDoFormulario(d, tipo, arquivo, cepEstado === "nao_achou");
    setErros(e);
    if (Object.keys(e).length > 0) {
      setGeral(
        Object.keys(e).length === 1
          ? "Confira o campo destacado."
          : `Confira os ${Object.keys(e).length} campos destacados.`,
      );
      resumoRef.current?.focus();
      return;
    }
    setOcupado(true);
    const corpo: Record<string, unknown> = {
      nome: d.nome,
      sobrenome: d.sobrenome,
      email: d.email,
      telefone: d.telefone,
      cpf: d.cpf,
      cep: d.cep,
      cidade: d.cidade,
      uf: d.uf,
      bairro: d.bairro,
      experiencia: d.experiencia || null,
      consentimento: d.consentimento,
      ...(tipo === "vaga"
        ? { mensagem: d.mensagem }
        : { cargoDesejado: d.cargoDesejado, sobre: d.sobre }),
      // Campo-armadilha: só vai se alguém (um robô) o preencheu.
      ...(d.site ? { site: d.site } : {}),
    };
    try {
      const p =
        tipo === "vaga"
          ? await api.candidatar(codigo, corpo)
          : await api.cadastrar(codigo, corpo);
      setPasse(p);
      await enviarArquivo(p, arquivo!);
    } catch (x) {
      const err = x instanceof ErroPublicoDoRecrutamento ? x : null;
      if (err?.campos.length) {
        setErros(
          Object.fromEntries(
            err.campos.map((c) => [
              c.campo,
              MENSAGENS[c.campo]?.[c.motivo] ?? "Confira este campo.",
            ]),
          ),
        );
        setGeral("Confira os campos destacados.");
      } else if (err?.codigo === "candidatura_duplicada") {
        setGeral(
          tipo === "vaga"
            ? "Você já se candidatou a esta vaga com este CPF ou e-mail. A empresa já tem seus dados."
            : "Você já está no banco de talentos desta empresa com este CPF ou e-mail.",
        );
      } else if (err?.codigo === "muitos_envios" || err?.status === 429) {
        setGeral(
          "Muitas tentativas seguidas. Aguarde um pouco e tente de novo.",
        );
      } else if (err?.codigo === "vaga_fechada") {
        setGeral("Esta vaga não recebe mais candidaturas.");
      } else if (err?.codigo === "banco_fechado") {
        setGeral(
          "A empresa não está recebendo currículos fora das vagas agora.",
        );
      } else if (!err) {
        setGeral(
          "Não conseguimos falar com o servidor. Confira sua internet e tente de novo.",
        );
      } else {
        setGeral(
          "Não foi possível registrar agora. Tente de novo em instantes.",
        );
      }
    } finally {
      setOcupado(false);
    }
  }

  const campo = (
    k: keyof Dados,
    rotulo: string,
    props: Record<string, unknown> = {},
    extra?: {
      ajuda?: string;
      largo?: boolean;
      obrigatorio?: boolean;
      opcional?: boolean;
    },
  ) => (
    <div
      className={`recrut-pub__campo${extra?.largo ? " recrut-pub__campo--largo" : ""}`}
    >
      <label htmlFor={`pub-${k}`}>
        {rotulo}
        {extra?.obrigatorio ? " *" : ""}
        {extra?.opcional ? (
          <span className="recrut-pub__mudo"> (opcional)</span>
        ) : null}
      </label>
      <input
        id={`pub-${k}`}
        value={d[k] as string}
        onChange={(e) => mudar(k, e.target.value as never)}
        aria-invalid={erros[k] ? true : undefined}
        aria-describedby={
          [
            erros[k] ? `pub-${k}-erro` : "",
            extra?.ajuda ? `pub-${k}-ajuda` : "",
          ]
            .filter(Boolean)
            .join(" ") || undefined
        }
        {...(extra?.obrigatorio ? { "aria-required": true } : {})}
        {...props}
      />
      {extra?.ajuda ? (
        <span id={`pub-${k}-ajuda`} className="recrut-pub__ajuda">
          {extra.ajuda}
        </span>
      ) : null}
      {erros[k] ? (
        <span id={`pub-${k}-erro`} className="recrut-pub__erro">
          {erros[k]}
        </span>
      ) : null}
    </div>
  );

  const ajudaDoCep =
    cepEstado === "buscando"
      ? "Buscando endereço…"
      : cepEstado === "ok" && d.cidade
        ? [[d.cidade, d.uf].filter(Boolean).join(", "), d.bairro]
            .filter(Boolean)
            .join(" · ")
        : cepEstado === "indisponivel"
          ? "Não deu para buscar o endereço agora. Seguimos só com o CEP."
          : "Preenchemos cidade e bairro para você.";
  const erroDoCep =
    erros.cep ??
    (cepEstado === "nao_achou"
      ? "Não achamos esse CEP. Confira os números."
      : undefined);

  const dados = (
    <div className="recrut-pub__campos">
      {campo(
        "nome",
        "Nome",
        { autoComplete: "given-name", maxLength: 100, placeholder: "Seu nome" },
        { obrigatorio: true },
      )}
      {campo(
        "sobrenome",
        "Sobrenome",
        {
          autoComplete: "family-name",
          maxLength: 120,
          placeholder: "Seu sobrenome",
        },
        { opcional: true },
      )}
      {campo(
        "email",
        "E-mail",
        {
          type: "email",
          autoComplete: "email",
          maxLength: 254,
          placeholder: "voce@email.com",
        },
        { obrigatorio: true },
      )}
      <div className="recrut-pub__campo">
        <label htmlFor="pub-telefone">Telefone com DDD *</label>
        <CampoMascarado
          id="pub-telefone"
          mascara="telefone"
          value={d.telefone}
          onValorChange={(v) => mudar("telefone", v)}
          autoComplete="tel"
          aria-required
          aria-invalid={erros.telefone ? true : undefined}
          {...(erros.telefone
            ? { "aria-describedby": "pub-telefone-erro" }
            : {})}
        />
        {erros.telefone ? (
          <span id="pub-telefone-erro" className="recrut-pub__erro">
            {erros.telefone}
          </span>
        ) : null}
      </div>
      {campo(
        "cpf",
        "CPF",
        {
          inputMode: "numeric",
          autoComplete: "off",
          placeholder: "000.000.000-00",
          value: d.cpf,
          onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
            mudar("cpf", mascararCpf(e.target.value)),
        },
        {
          obrigatorio: true,
          ajuda:
            "A empresa pode pedir que você responda uma pesquisa usando o CPF.",
        },
      )}
      <div className="recrut-pub__campo">
        <label htmlFor="pub-cep">CEP *</label>
        <CampoMascarado
          id="pub-cep"
          mascara="cep"
          value={d.cep}
          onValorChange={(v) => mudar("cep", v)}
          autoComplete="postal-code"
          aria-required
          aria-invalid={erroDoCep ? true : undefined}
          aria-describedby={
            erroDoCep ? "pub-cep-erro pub-cep-ajuda" : "pub-cep-ajuda"
          }
        />
        <span
          id="pub-cep-ajuda"
          className="recrut-pub__ajuda"
          aria-live="polite"
        >
          {ajudaDoCep}
        </span>
        {erroDoCep ? (
          <span id="pub-cep-erro" className="recrut-pub__erro">
            {erroDoCep}
          </span>
        ) : null}
      </div>
      {tipo === "cadastro"
        ? campo(
            "cargoDesejado",
            "Cargo que você procura",
            { maxLength: 140, placeholder: "Ex.: Auxiliar administrativo" },
            { obrigatorio: true, largo: true },
          )
        : null}
    </div>
  );

  const experiencia = (
    <div>
      <div
        className="recrut-pub__experiencias"
        role="radiogroup"
        aria-label={`Tempo de experiência na área${tipo === "cadastro" ? " (obrigatório)" : ""}`}
        aria-describedby={erros.experiencia ? "pub-exp-erro" : undefined}
      >
        {EXPERIENCIAS.map((x) => {
          const marcado = d.experiencia === x.valor;
          return (
            <button
              key={x.valor}
              type="button"
              role="radio"
              aria-checked={marcado}
              className="recrut-pub__experiencia"
              onClick={() => mudar("experiencia", marcado ? "" : x.valor)}
            >
              <span
                aria-hidden="true"
                className="recrut-pub__experiencia-ponto"
              />
              {x.rotulo}
            </button>
          );
        })}
      </div>
      {erros.experiencia ? (
        <span id="pub-exp-erro" className="recrut-pub__erro">
          {erros.experiencia}
        </span>
      ) : null}
    </div>
  );

  const curriculo = (
    <div>
      <p className="recrut-pub__ajuda">
        PDF, Word, JPG, PNG ou WebP, até 10 MB.
      </p>
      <input
        id="pub-arquivo"
        type="file"
        accept={ACEITOS}
        className="recrut-pub__arquivo-entrada"
        aria-label={arquivo ? "Trocar o currículo" : "Escolher o currículo"}
        aria-describedby="pub-arquivo-ajuda"
        onChange={(e) => {
          escolher(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {arquivo ? (
        <div className="recrut-pub__arquivo-cartao">
          <IconeDocumento tamanho={18} />
          <span className="recrut-pub__arquivo-nome">
            <strong>{arquivo.name}</strong>
            <span
              id="pub-arquivo-ajuda"
              className="recrut-pub__mudo recrut-pub__pequeno"
            >
              {tamanhoDoArquivo(arquivo.size)} ·{" "}
              {passe ? "falta enviar" : "pronto para enviar"}
            </span>
          </span>
          <label htmlFor="pub-arquivo" className="recrut-pub__botao-claro">
            Trocar
          </label>
        </div>
      ) : (
        <label
          htmlFor="pub-arquivo"
          className="recrut-pub__arquivo"
          data-arrastando={arrastando ? "true" : undefined}
          onDragOver={(e) => {
            e.preventDefault();
            setArrastando(true);
          }}
          onDragLeave={() => setArrastando(false)}
          onDrop={(e) => {
            e.preventDefault();
            setArrastando(false);
            escolher(e.dataTransfer.files?.[0]);
          }}
        >
          <IconeEnviarArquivo tamanho={22} />
          <strong>
            <span className="recrut-pub__so-computador">
              Arraste o currículo para cá ou clique para escolher
            </span>
            <span className="recrut-pub__so-celular">
              Toque para escolher o currículo
            </span>
          </strong>
          <span
            id="pub-arquivo-ajuda"
            className="recrut-pub__mudo recrut-pub__pequeno"
          >
            No celular, você pode fotografar o currículo
          </span>
        </label>
      )}
      {erros.arquivo ? (
        <span className="recrut-pub__erro">{erros.arquivo}</span>
      ) : null}
    </div>
  );

  const limiteDoTexto = tipo === "vaga" ? 1000 : 1200;
  const texto = tipo === "vaga" ? d.mensagem : d.sobre;
  const textoLivre = (
    <div className="recrut-pub__campo recrut-pub__campo--largo">
      <label
        htmlFor={tipo === "vaga" ? "pub-mensagem" : "pub-sobre"}
        className={tipo === "vaga" ? "recrut-pub__so-leitor" : undefined}
      >
        {tipo === "vaga" ? "Mensagem para o RH" : "Conte um pouco sobre você"}
      </label>
      <textarea
        id={tipo === "vaga" ? "pub-mensagem" : "pub-sobre"}
        rows={4}
        maxLength={limiteDoTexto}
        value={texto}
        placeholder={
          tipo === "vaga"
            ? "Conte em poucas linhas por que esta vaga combina com você."
            : "Sua experiência e o que você busca."
        }
        onChange={(e) =>
          mudar(tipo === "vaga" ? "mensagem" : "sobre", e.target.value)
        }
        aria-describedby="pub-texto-ajuda"
      />
      <span id="pub-texto-ajuda" className="recrut-pub__ajuda">
        Opcional · até {formatarInteiro(limiteDoTexto)} caracteres
        {[...texto].length > limiteDoTexto * 0.8
          ? ` · ${formatarInteiro([...texto].length)}/${formatarInteiro(limiteDoTexto)}`
          : ""}
      </span>
      {erros.mensagem || erros.sobre ? (
        <span className="recrut-pub__erro">
          {erros.mensagem ?? erros.sobre}
        </span>
      ) : null}
    </div>
  );

  const formulario = (
    <form
      className="recrut-pub__cartao recrut-pub__formulario"
      onSubmit={(e) => void enviar(e)}
      noValidate
      aria-label={
        tipo === "vaga" ? "Candidatura" : "Cadastro no banco de talentos"
      }
    >
      <h2 className="recrut-pub__form-titulo">
        {tipo === "vaga" ? "Candidatura" : "Seu cadastro"}
      </h2>
      <p className="recrut-pub__ajuda" style={{ margin: 0 }}>
        Campos com * são obrigatórios.
      </p>
      <div ref={resumoRef} tabIndex={-1} aria-live="polite">
        {geral ? <p className="recrut-pub__alerta">{geral}</p> : null}
      </div>

      {passe ? (
        <>
          <Parte {...(tipo === "vaga" ? { n: 1 } : {})} titulo="Currículo *">
            {curriculo}
          </Parte>
          <p className="recrut-pub__texto recrut-pub__mudo">
            Seus dados já foram registrados. Falta só o currículo.
          </p>
        </>
      ) : tipo === "vaga" ? (
        <>
          <Parte n={1} titulo="Currículo *">
            {curriculo}
          </Parte>
          <Parte n={2} titulo="Seus dados">
            {dados}
          </Parte>
          <Parte n={3} titulo="Tempo de experiência na área">
            {experiencia}
          </Parte>
          <Parte n={4} titulo="Mensagem para o RH">
            {textoLivre}
          </Parte>
        </>
      ) : (
        <>
          {dados}
          <Parte titulo="Tempo de experiência na área *">{experiencia}</Parte>
          <Parte titulo="Currículo *">{curriculo}</Parte>
          {textoLivre}
        </>
      )}

      {passe ? null : (
        <>
          {/* Campo-armadilha: fora da tela; pessoas não o veem nem o alcançam. */}
          <div className="recrut-pub__armadilha" aria-hidden="true">
            <label htmlFor="pub-site">Site</label>
            <input
              id="pub-site"
              name="site"
              tabIndex={-1}
              autoComplete="off"
              value={d.site}
              onChange={(e) => mudar("site", e.target.value)}
            />
          </div>

          <label
            className="recrut-pub__aceite"
            data-erro={erros.consentimento ? "true" : undefined}
          >
            <input
              type="checkbox"
              checked={d.consentimento}
              onChange={(e) => mudar("consentimento", e.target.checked)}
              aria-invalid={erros.consentimento ? true : undefined}
              aria-describedby={
                erros.consentimento ? "pub-consentimento-erro" : undefined
              }
            />
            <span>
              {tipo === "vaga"
                ? `Concordo com o uso dos meus dados nesta vaga e no banco de talentos da ${empresa}.`
                : `Autorizo a ${empresa} a guardar meus dados e meu currículo no banco de talentos.`}{" "}
              <a
                href={ROTAS_INSTITUCIONAIS.privacidade}
                target="_blank"
                rel="noopener noreferrer"
              >
                Ver política de privacidade
              </a>
              {erros.consentimento ? (
                <span
                  id="pub-consentimento-erro"
                  className="recrut-pub__erro"
                  style={{ display: "block" }}
                >
                  {erros.consentimento}
                </span>
              ) : null}
            </span>
          </label>
        </>
      )}

      <div className="recrut-pub__enviar">
        <button
          type="submit"
          className="recrut-pub__botao recrut-pub__botao--largo"
          style={{ border: 0, cursor: "pointer" }}
          disabled={ocupado}
          aria-busy={ocupado}
        >
          {ocupado
            ? passe
              ? "Reenviando currículo…"
              : tipo === "vaga"
                ? "Enviando candidatura…"
                : "Enviando cadastro…"
            : passe
              ? "Reenviar currículo"
              : tipo === "vaga"
                ? "Enviar candidatura"
                : "Enviar meu cadastro"}
        </button>
        <span className="recrut-pub__enviar-garantias">
          <span>
            <IconeCadeado tamanho={13} />
            Seus dados ficam só com a empresa
          </span>
          <span>
            <IconeRelogio tamanho={13} />
            Leva uns 3 minutos
          </span>
        </span>
      </div>
    </form>
  );
  if (tipo === "cadastro") return formulario;
  return (
    <div className="recrut-pub__candidatura">
      <aside className="recrut-pub__coluna recrut-pub__lateral">
        {lado}
        <section className="recrut-pub__cartao">
          <h2 className="recrut-pub__cartao-titulo">Depois de enviar</h2>
          <ol className="recrut-pub__passos">
            <li>
              <strong>Chega um e-mail de confirmação</strong>
              <div className="recrut-pub__mudo">
                Na hora, no e-mail que você informar.
              </div>
            </li>
            <li>
              <strong>O RH analisa seu currículo</strong>
              <div className="recrut-pub__mudo">Nos próximos dias úteis.</div>
            </li>
            <li>
              <strong>Se seguir no processo, a empresa chama você</strong>
              <div className="recrut-pub__mudo">Por e-mail ou telefone.</div>
            </li>
            <li>
              <strong>Se não avançar, você também recebe um aviso</strong>
              <div className="recrut-pub__mudo">Ninguém fica sem resposta.</div>
            </li>
          </ol>
        </section>
      </aside>
      {formulario}
    </div>
  );
}

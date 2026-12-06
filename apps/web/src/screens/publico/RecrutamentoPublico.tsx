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
import { formatarInstante } from "../../format/data";
import "./AcessoDoPortal.css";
import "./RecrutamentoPublico.css";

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

function faixa(s: { minimo: number | null; maximo: number | null }): string {
  if (s.minimo !== null && s.maximo !== null)
    return `${moeda(s.minimo)} a ${moeda(s.maximo)} por mês`;
  if (s.minimo !== null) return `A partir de ${moeda(s.minimo)} por mês`;
  if (s.maximo !== null) return `Até ${moeda(s.maximo)} por mês`;
  return "A combinar";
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

function Moldura({
  cabecalho = null,
  marca = null,
  larga = false,
  children,
}: {
  readonly cabecalho?: Cabecalho | null;
  readonly marca?: MarcaDaPagina | null;
  /** As páginas com faixa de topo e capa ocupam a largura toda. */
  readonly larga?: boolean;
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
      <main className={larga ? "recrut-pub__corpo" : "recrut-pub__area"}>
        {children}
      </main>
      <RodapePublico />
    </div>
  );
}

function Indisponivel({
  titulo,
  texto,
}: {
  readonly titulo: string;
  readonly texto: string;
}) {
  useEffect(() => {
    document.title = `${titulo} · Evolli`;
  }, [titulo]);
  return (
    <Moldura>
      <section className="recrut-pub__cartao">
        <h1 className="recrut-pub__titulo">{titulo}</h1>
        <p className="recrut-pub__texto recrut-pub__mudo">{texto}</p>
      </section>
    </Moldura>
  );
}

function Carregando() {
  return (
    <Moldura>
      <p className="recrut-pub__mudo">Carregando…</p>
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
  ["site", "Site", IconeLink],
  ["linkedin", "LinkedIn", IconeLink],
  ["instagram", "Instagram", IconeLink],
  ["youtube", "YouTube", IconeLink],
] as const;

/** T231 — D-30: o atalho `#/carreiras/<endereço>` acha a página. */
export function CarreirasPorEndereco({
  slug,
  api = cliente,
}: {
  readonly slug: string;
  readonly api?: Cliente;
}) {
  const [codigo, setCodigo] = useState<string | null>(null);
  const [falha, setFalha] = useState<"404" | "erro" | null>(null);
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
  }, [api, slug]);
  if (falha === "404")
    return (
      <Indisponivel
        titulo="Página não encontrada"
        texto="Confira o endereço com a empresa."
      />
    );
  if (falha)
    return (
      <Indisponivel
        titulo="Não foi possível abrir a página"
        texto="Tente de novo em instantes."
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

export function CarreirasDaEmpresa({
  codigo,
  api = cliente,
}: {
  readonly codigo: string;
  readonly api?: Cliente;
}) {
  const [d, setD] = useState<CarreirasPublicas | null>(null);
  const [falha, setFalha] = useState<"404" | "erro" | null>(null);
  const [busca, setBusca] = useState("");
  const [areas, setAreas] = useState<string[]>([]);
  const [areasAbertas, setAreasAbertas] = useState(false);
  const sobre = useRef<HTMLElement>(null);
  const vagasRef = useRef<HTMLElement>(null);
  useEffect(() => {
    api
      .carreiras(codigo)
      .then((r) => {
        setD(r);
        document.title = `Vagas na ${r.pagina.marca?.nome ?? r.empresa.nome}`;
      })
      .catch((e) =>
        setFalha(
          e instanceof ErroPublicoDoRecrutamento && e.status === 404
            ? "404"
            : "erro",
        ),
      );
  }, [api, codigo]);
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

  if (falha === "404")
    return (
      <Indisponivel
        titulo="Página não encontrada"
        texto="Confira o endereço com a empresa."
      />
    );
  if (falha)
    return (
      <Indisponivel
        titulo="Não foi possível abrir a página"
        texto="Tente de novo em instantes."
      />
    );
  if (!d) return <Carregando />;
  const marca = d.pagina.marca ?? null;
  const nome = marca?.nome ?? d.empresa.nome;
  const logo = logoDaPagina(d.pagina);
  const informacoes = d.pagina.informacoes ?? [];
  const links = REDES.flatMap(([campo, rotulo, Icone]) => {
    const href = d.pagina[campo];
    return href ? [{ campo, rotulo, href, Icone }] : [];
  });
  const filtradas = filtrarVagasPublicas(d.vagas, busca, areas);
  const total = d.vagas.length;
  const porte = d.empresa.porte ? PORTES[d.empresa.porte] : null;
  const cadastro = d.pagina.bancoAberto
    ? enderecoDoCadastro(d.pagina.codigo, d.pagina.slug)
    : null;
  return (
    <Moldura
      larga
      marca={marca}
      cabecalho={{
        nome,
        logo,
        carreira: enderecoDaCarreira(d.pagina.codigo, d.pagina.slug),
        total,
        botao: cadastro
          ? { rotulo: "Banco de talentos", href: cadastro }
          : null,
        rolar,
      }}
    >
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
            {marca?.frase ? (
              <p className="recrut-pub__texto">{marca.frase}</p>
            ) : null}
            <p className="recrut-pub__mudo">
              {total === 0
                ? "Nenhuma vaga aberta agora"
                : plural(total, "vaga aberta", "vagas abertas")}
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
                aria-label={l.rotulo}
                title={l.rotulo}
              >
                <l.Icone tamanho={16} />
              </a>
            ))}
            <button
              type="button"
              className="recrut-pub__botao"
              onClick={() => rolar("vagas")}
            >
              Ver vagas abertas
              <IconeDescer tamanho={14} />
            </button>
          </div>
        </div>
      </section>
      <div className="recrut-pub__largura recrut-pub__colunas">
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
            ) : (
              <p className="recrut-pub__texto recrut-pub__mudo">
                Conheça as vagas abertas da {nome}.
              </p>
            )}
          </div>
          {informacoes.length > 0 ? (
            <section className="recrut-pub__cartao recrut-pub__cartao--secao">
              <h3 className="recrut-pub__cartao-titulo">
                <span className="recrut-pub__icone-marca" aria-hidden="true">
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
          {d.pagina.contato ? (
            <section className="recrut-pub__cartao recrut-pub__cartao--secao">
              <h3 className="recrut-pub__cartao-titulo">
                <span className="recrut-pub__icone-marca" aria-hidden="true">
                  <IconeEmail tamanho={14} />
                </span>
                Contato
              </h3>
              <p className="recrut-pub__texto recrut-pub__cartao-corpo">
                {d.pagina.contato}
              </p>
            </section>
          ) : null}
        </section>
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
          {total > 0 ? (
            <div className="recrut-pub__busca">
              <label className="recrut-pub__busca-campo">
                <IconeBuscar tamanho={16} />
                <input
                  type="search"
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder="Buscar vaga"
                  aria-label="Buscar vaga"
                />
              </label>
              {opcoesDeArea.length > 1 ? (
                <div className="recrut-pub__areas">
                  <button
                    type="button"
                    className="recrut-pub__botao-claro"
                    aria-expanded={areasAbertas}
                    onClick={() => setAreasAbertas((x) => !x)}
                  >
                    {areas.length === 0
                      ? "Áreas"
                      : plural(areas.length, "área", "áreas")}
                    <IconeDescer tamanho={14} />
                  </button>
                  {areasAbertas ? (
                    <fieldset className="recrut-pub__areas-lista">
                      <legend className="recrut-pub__mudo">
                        Filtrar por área
                      </legend>
                      {opcoesDeArea.map(([valor, rotulo]) => (
                        <label key={valor} className="recrut-pub__opcao">
                          <input
                            type="checkbox"
                            checked={areas.includes(valor)}
                            onChange={(e) =>
                              setAreas((xs) =>
                                e.target.checked
                                  ? [...xs, valor]
                                  : xs.filter((x) => x !== valor),
                              )
                            }
                          />
                          {rotulo}
                        </label>
                      ))}
                    </fieldset>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}
          {total === 0 ? (
            <p className="recrut-pub__cartao recrut-pub__mudo">
              Nenhuma vaga aberta agora. Volte em breve.
            </p>
          ) : filtradas.length === 0 ? (
            <p className="recrut-pub__cartao recrut-pub__mudo">
              Nenhuma vaga encontrada. Tente outra busca ou outra área.
            </p>
          ) : (
            <ListaDeVagas vagas={filtradas} slug={d.pagina.slug} />
          )}
          {cadastro ? (
            <section className="recrut-pub__convite">
              <h3>Não achou a vaga certa?</h3>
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
  );
}

// -------------------------------------------------------------- vaga

/** O cartão lateral da vaga: salário e a grade local/modelo/contrato/nível. */
function ResumoLateral({ v }: { readonly v: VagaPublica }) {
  const salario = v.salario ? faixa(v.salario) : null;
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
      <div className="recrut-pub__resumo-salario">
        <span className="recrut-pub__linha recrut-pub__mudo">
          <span className="recrut-pub__icone-marca" aria-hidden="true">
            <IconeDinheiro tamanho={14} />
          </span>
          Salário mensal
        </span>
        <strong className="recrut-pub__valor">
          {salario
            ? salarioCurto(v.salario)!.replace(" – ", " a ")
            : "A combinar"}
        </strong>
        <span className="recrut-pub__mudo recrut-pub__pequeno">
          {[v.beneficios.length > 0 ? "Mais benefícios" : null, v.regimeNome]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </div>
      <dl className="recrut-pub__grade">
        {itens.map(([rotulo, valor, Icone]) =>
          valor ? (
            <div key={rotulo}>
              <Icone tamanho={14} />
              <dt>{rotulo}</dt>
              <dd>{valor}</dd>
            </div>
          ) : null,
        )}
      </dl>
    </section>
  );
}

/** T231 — R-102: copia o link (ou usa o compartilhar do celular). */
function BotaoCompartilhar({
  titulo,
  className,
  rotulo = "Compartilhar",
}: {
  readonly titulo: string;
  readonly className: string;
  readonly rotulo?: string;
}) {
  const [copiado, setCopiado] = useState(false);
  async function compartilhar() {
    const url = window.location.href.split("?")[0]!;
    try {
      if (typeof navigator.share === "function") {
        await navigator.share({ title: titulo, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopiado(true);
      window.setTimeout(() => setCopiado(false), 2500);
    } catch {
      // A pessoa cancelou o compartilhamento: nada a fazer.
    }
  }
  return (
    <button
      type="button"
      className={className}
      onClick={() => void compartilhar()}
    >
      <IconeLink tamanho={14} />
      <span aria-live="polite">{copiado ? "Link copiado" : rotulo}</span>
    </button>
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
  const [d, setD] = useState<PaginaDaVagaPublica | null>(null);
  const [falha, setFalha] = useState<"404" | "erro" | null>(null);
  useEffect(() => {
    api
      .vaga(codigoVaga)
      .then((r) => {
        setD(r);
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
  }, [api, codigoVaga]);
  const titulo = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    titulo.current?.focus();
  }, [candidatura, d]);

  if (falha === "404")
    return (
      <Indisponivel
        titulo="Vaga não encontrada"
        texto="O link pode estar incompleto. Confira com a empresa."
      />
    );
  if (falha)
    return (
      <Indisponivel
        titulo="Não foi possível abrir a vaga"
        texto="Tente de novo em instantes."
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
  if (d.encerrada) {
    return (
      <Moldura cabecalho={cabecalho} marca={marca}>
        <section className="recrut-pub__cartao">
          <h1 className="recrut-pub__titulo" ref={titulo} tabIndex={-1}>
            {d.vaga.titulo}
          </h1>
          <p className="recrut-pub__texto">
            Esta vaga foi encerrada e não recebe mais candidaturas.
          </p>
          {linkDaCarreira ? (
            <div>
              <a className="recrut-pub__botao" href={linkDaCarreira}>
                Ver outras vagas da {nome}
              </a>
            </div>
          ) : null}
        </section>
      </Moldura>
    );
  }

  const v = d.vaga;
  const slugEmpresa = d.pagina?.slug ?? "empresa";
  const quando = publicadaHa(v.publicadaEm);

  if (candidatura) {
    return (
      <Moldura cabecalho={cabecalho} marca={marca} larga>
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
            outras={d.outras}
            slugEmpresa={slugEmpresa}
            cadastro={cadastro}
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
  const requisitos = (t: string, selo: string, itens: readonly string[]) =>
    itens.length ? (
      <div className="recrut-pub__cartao recrut-pub__requisitos">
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

  return (
    <Moldura cabecalho={cabecalho} marca={marca} larga>
      <section className="recrut-pub__faixa">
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
              {d.empresa.cidade ? (
                <span className="recrut-pub__pequeno">{lugar(d.empresa)}</span>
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
              Leva cerca de 3 minutos · não precisa criar conta
            </span>
          </div>
        </div>
      </section>
      <div className="recrut-pub__largura recrut-pub__colunas recrut-pub__colunas--vaga">
        <div className="recrut-pub__coluna">
          {partes.length > 1 ? (
            <nav className="recrut-pub__abas" aria-label="Partes da vaga">
              {partes.map(([id, rotulo]) => (
                <button key={id} type="button" onClick={() => irPara(id)}>
                  {rotulo}
                </button>
              ))}
            </nav>
          ) : null}
          <section id="parte-vaga" className="recrut-pub__bloco">
            <span className="recrut-pub__sobretitulo">A vaga</span>
            <h2>Sobre a vaga</h2>
            {v.descricao ? (
              <p className="recrut-pub__texto">{v.descricao}</p>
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
                Cerca de 3 minutos
              </li>
              <li>
                <IconeCadeado tamanho={14} />
                Sem criar conta
              </li>
              <li>
                <IconeEmail tamanho={14} />
                Retorno por e-mail
              </li>
            </ul>
          </section>
          {d.outras.length > 0 ? (
            <section className="recrut-pub__bloco">
              <h2>Outras vagas da {nome}</h2>
              <ListaDeVagas vagas={d.outras} slug={slugEmpresa} />
            </section>
          ) : null}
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
                Currículo em PDF, Word ou imagem
              </li>
              <li>
                <IconeRelogio tamanho={14} />
                Cerca de 3 minutos, sem criar conta
              </li>
              <li>
                <IconeEmail tamanho={14} />
                Retorno por e-mail, aprovado ou não
              </li>
            </ul>
          </section>
          {cadastro ? (
            <section className="recrut-pub__cartao recrut-pub__acao">
              <h3 className="recrut-pub__linha">
                <IconeAdicionarPessoa tamanho={16} />
                Não é bem o que procura?
              </h3>
              <p className="recrut-pub__texto recrut-pub__mudo recrut-pub__pequeno">
                Deixe seu currículo no banco de talentos da {nome} e seja
                lembrado nas próximas vagas.
              </p>
              <a className="recrut-pub__link-marca" href={cadastro}>
                Entrar no banco de talentos
              </a>
            </section>
          ) : null}
        </aside>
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
  const [d, setD] = useState<CarreirasPublicas | null>(null);
  const [falha, setFalha] = useState<"404" | "erro" | null>(null);
  useEffect(() => {
    api
      .carreiras(codigo)
      .then((r) => {
        setD(r);
        document.title = `Banco de talentos · ${r.pagina.marca?.nome ?? r.empresa.nome}`;
      })
      .catch((e) =>
        setFalha(
          e instanceof ErroPublicoDoRecrutamento && e.status === 404
            ? "404"
            : "erro",
        ),
      );
  }, [api, codigo]);
  if (falha === "404")
    return (
      <Indisponivel
        titulo="Página não encontrada"
        texto="Confira o endereço com a empresa."
      />
    );
  if (falha)
    return (
      <Indisponivel
        titulo="Não foi possível abrir a página"
        texto="Tente de novo em instantes."
      />
    );
  if (!d) return <Carregando />;
  const marca = d.pagina.marca ?? null;
  const nome = marca?.nome ?? d.empresa.nome;
  const carreira = enderecoDaCarreira(d.pagina.codigo, d.pagina.slug);
  const cabecalho: Cabecalho = {
    nome,
    logo: logoDaPagina(d.pagina),
    carreira,
    total: d.vagas.length,
    botao: { rotulo: "Vagas", href: `${carreira}?secao=vagas` },
  };
  if (!d.pagina.bancoAberto) {
    return (
      <Moldura cabecalho={cabecalho} marca={marca}>
        <section className="recrut-pub__cartao">
          <h1 className="recrut-pub__titulo">Cadastro fechado</h1>
          <p className="recrut-pub__texto">
            A {nome} não está recebendo currículos fora das vagas agora.
          </p>
        </section>
      </Moldura>
    );
  }
  return (
    <Moldura cabecalho={cabecalho} marca={marca} larga>
      <div className="recrut-pub__largura recrut-pub__cadastro">
        <div className="recrut-pub__cadastro-texto">
          <span className="recrut-pub__sobretitulo">Banco de talentos</span>
          <h1 className="recrut-pub__titulo recrut-pub__titulo--grande">
            Faça parte do time da {nome}
          </h1>
          <p className="recrut-pub__texto recrut-pub__mudo recrut-pub__lead">
            Não encontrou uma vaga aberta para você? Deixe seu currículo e a{" "}
            {nome} lembra de você quando surgir uma oportunidade com o seu
            perfil.
          </p>
          {/* T231 — R-125: as três garantias a quem se cadastra. */}
          <ul className="recrut-pub__pontos">
            <li>
              <span className="recrut-pub__visto" aria-hidden="true">
                <IconeVisto tamanho={12} />
              </span>
              <span>
                <strong>Seu currículo fica com a empresa</strong>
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
                <strong>Você é lembrado nas próximas vagas</strong>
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
          outras={d.vagas}
          slugEmpresa={d.pagina.slug}
          cadastro={null}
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
  cep: { obrigatorio: "Escreva seu CEP.", incompleto: "CEP incompleto." },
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
  if (tipo === "cadastro") {
    if (!d.cargoDesejado.trim())
      e.cargoDesejado = MENSAGENS.cargoDesejado!.obrigatorio!;
    if (!d.experiencia) e.experiencia = MENSAGENS.experiencia!.obrigatorio!;
  }
  if ([...d.mensagem].length > 1000) e.mensagem = MENSAGENS.mensagem!.longo!;
  if (!d.consentimento) e.consentimento = MENSAGENS.consentimento!.obrigatorio!;
  return e;
}

function FormularioDoCandidato({
  api,
  tipo,
  codigo,
  empresa,
  outras,
  slugEmpresa,
  cadastro,
  lado = null,
}: {
  readonly api: Cliente;
  readonly tipo: "vaga" | "cadastro";
  /** Código da vaga (6) ou da página de carreiras. */
  readonly codigo: string;
  readonly empresa: string;
  readonly outras: readonly ResumoDaVagaPublica[];
  readonly slugEmpresa: string;
  readonly cadastro: string | null;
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
    "" | "buscando" | "nao_achou" | "indisponivel"
  >("");
  const [enviadoEm, setEnviadoEm] = useState<Date | null>(null);
  const ultimoCep = useRef("");
  const resumoRef = useRef<HTMLDivElement>(null);

  const mudar = <K extends keyof Dados>(k: K, v: Dados[K]) => {
    setD((x) => ({ ...x, [k]: v }));
    setErros((e) => {
      if (!e[k]) return e;
      const n = { ...e };
      delete n[k];
      return n;
    });
  };

  // CEP: com 8 dígitos, preenche cidade, bairro e UF.
  useEffect(() => {
    const cep = d.cep.replace(/\D/g, "");
    if (cep.length !== 8 || cep === ultimoCep.current) return;
    ultimoCep.current = cep;
    setCepEstado("buscando");
    api
      .cep(cep)
      .then((r) => {
        setCepEstado("");
        setD((x) => ({
          ...x,
          cidade: r.cidade ?? x.cidade,
          uf: r.uf ?? x.uf,
          bairro: r.bairro ?? x.bairro,
        }));
      })
      .catch((e) =>
        setCepEstado(
          e instanceof ErroPublicoDoRecrutamento && e.status === 404
            ? "nao_achou"
            : "indisponivel",
        ),
      );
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
      setEnviadoEm(new Date());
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
    const e = errosDoFormulario(d, tipo, arquivo);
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

  const outrasVagas = useMemo(
    () => outras.filter((v) => v.codigo !== codigo).slice(0, 5),
    [outras, codigo],
  );

  if (enviadoEm) {
    return (
      <section
        className="recrut-pub__cartao"
        aria-labelledby="pub-ok"
        role="status"
      >
        <span aria-hidden="true">
          <IconeVisto tamanho={28} />
        </span>
        <h2 id="pub-ok">
          {tipo === "vaga" ? "Candidatura enviada" : "Cadastro feito"}
        </h2>
        <p className="recrut-pub__texto">
          Enviamos a confirmação para {d.email.trim()}.
        </p>
        <ol className="recrut-pub__passos">
          <li>
            <strong>
              {tipo === "vaga" ? "Candidatura recebida" : "Currículo recebido"}
            </strong>
            <div className="recrut-pub__mudo">
              Hoje às {formatarInstante(enviadoEm.toISOString()).slice(-5)}
            </div>
          </li>
          <li>
            <strong>
              {tipo === "vaga"
                ? "O RH analisa seu currículo"
                : "O RH consulta o banco quando abrir vagas"}
            </strong>
          </li>
          <li>
            <strong>A empresa entra em contato se você avançar</strong>
            <div className="recrut-pub__mudo">
              Por e-mail ou telefone.
              {tipo === "vaga"
                ? " Se não avançar, você também recebe um aviso."
                : ""}
            </div>
          </li>
        </ol>
        {outrasVagas.length > 0 ? (
          <>
            <h3>Outras vagas da {empresa}</h3>
            <ListaDeVagas vagas={outrasVagas} slug={slugEmpresa} />
          </>
        ) : null}
        {cadastro ? (
          <p className="recrut-pub__texto">
            Não achou sua vaga?{" "}
            <a href={cadastro}>Deixe seu currículo no banco de talentos</a> e
            seja lembrado nas próximas.
          </p>
        ) : null}
      </section>
    );
  }

  const campo = (
    k: keyof Dados,
    rotulo: string,
    props: Record<string, unknown> = {},
    extra?: { ajuda?: string; largo?: boolean; obrigatorio?: boolean },
  ) => (
    <div
      className={`recrut-pub__campo${extra?.largo ? " recrut-pub__campo--largo" : ""}`}
    >
      <label htmlFor={`pub-${k}`}>
        {rotulo}
        {extra?.obrigatorio ? " *" : ""}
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

      <h3 className="recrut-pub__passo">
        <span aria-hidden="true">1</span>Currículo *
      </h3>
      <div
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
        <label htmlFor="pub-arquivo" className="recrut-pub__botao">
          <IconeEnviarArquivo tamanho={16} />
          {arquivo ? "Trocar arquivo" : "Escolher arquivo"}
        </label>
        <input
          id="pub-arquivo"
          type="file"
          accept={ACEITOS}
          style={{ position: "absolute", width: 1, height: 1, opacity: 0 }}
          aria-describedby="pub-arquivo-ajuda"
          onChange={(e) => {
            escolher(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <span id="pub-arquivo-ajuda" className="recrut-pub__ajuda">
          {arquivo
            ? `${arquivo.name}`
            : "Arraste o arquivo aqui ou clique para escolher. PDF, Word, JPG, PNG ou WebP, até 10 MB."}
        </span>
        {erros.arquivo ? (
          <span className="recrut-pub__erro">{erros.arquivo}</span>
        ) : null}
      </div>

      {passe ? (
        <p className="recrut-pub__texto recrut-pub__mudo">
          Seus dados já foram registrados. Falta só o currículo.
        </p>
      ) : (
        <>
          <h3 className="recrut-pub__passo">
            <span aria-hidden="true">2</span>Seus dados
          </h3>
          <div className="recrut-pub__campos">
            {campo(
              "nome",
              "Nome",
              { autoComplete: "given-name", maxLength: 100 },
              { obrigatorio: true },
            )}
            {campo("sobrenome", "Sobrenome", {
              autoComplete: "family-name",
              maxLength: 120,
            })}
            {campo(
              "email",
              "E-mail",
              { type: "email", autoComplete: "email", maxLength: 254 },
              { obrigatorio: true, largo: true },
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
                aria-invalid={erros.cep ? true : undefined}
                aria-describedby="pub-cep-ajuda"
              />
              <span
                id="pub-cep-ajuda"
                className="recrut-pub__ajuda"
                aria-live="polite"
              >
                {cepEstado === "buscando"
                  ? "Buscando endereço…"
                  : cepEstado === "nao_achou"
                    ? "Não achamos esse CEP. Confira os números."
                    : cepEstado === "indisponivel"
                      ? "Não deu para buscar o endereço agora. Seguimos só com o CEP."
                      : "Preenchemos cidade e bairro para você."}
              </span>
              {erros.cep ? (
                <span className="recrut-pub__erro">{erros.cep}</span>
              ) : null}
            </div>
            {campo("bairro", "Bairro", {
              autoComplete: "address-level3",
              maxLength: 100,
            })}
            {campo("cidade", "Cidade", {
              autoComplete: "address-level2",
              maxLength: 100,
            })}
          </div>

          {tipo === "cadastro"
            ? campo(
                "cargoDesejado",
                "Cargo que você procura",
                { maxLength: 140 },
                { obrigatorio: true, largo: true },
              )
            : null}

          <fieldset
            style={{ border: 0, padding: 0, margin: 0 }}
            aria-describedby={erros.experiencia ? "pub-exp-erro" : undefined}
          >
            <legend>
              Tempo de experiência na área{tipo === "cadastro" ? " *" : ""}
            </legend>
            {EXPERIENCIAS.map((x) => (
              <label key={x.valor} className="recrut-pub__opcao">
                <input
                  type="radio"
                  name="experiencia"
                  value={x.valor}
                  checked={d.experiencia === x.valor}
                  onChange={() => mudar("experiencia", x.valor)}
                />
                <span>{x.rotulo}</span>
              </label>
            ))}
            {erros.experiencia ? (
              <span id="pub-exp-erro" className="recrut-pub__erro">
                {erros.experiencia}
              </span>
            ) : null}
          </fieldset>

          <div className="recrut-pub__campo recrut-pub__campo--largo">
            <label htmlFor={tipo === "vaga" ? "pub-mensagem" : "pub-sobre"}>
              {tipo === "vaga" ? "Mensagem para o RH" : "Sobre você"}
            </label>
            <textarea
              id={tipo === "vaga" ? "pub-mensagem" : "pub-sobre"}
              rows={4}
              maxLength={tipo === "vaga" ? 1000 : 1200}
              value={tipo === "vaga" ? d.mensagem : d.sobre}
              onChange={(e) =>
                mudar(tipo === "vaga" ? "mensagem" : "sobre", e.target.value)
              }
              aria-describedby="pub-texto-ajuda"
            />
            <span id="pub-texto-ajuda" className="recrut-pub__ajuda">
              {tipo === "vaga"
                ? "Opcional. Conte em poucas linhas por que esta vaga combina com você."
                : "Opcional. Sua experiência e o que você busca."}
            </span>
            {erros.mensagem || erros.sobre ? (
              <span className="recrut-pub__erro">
                {erros.mensagem ?? erros.sobre}
              </span>
            ) : null}
          </div>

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

          <label className="recrut-pub__opcao">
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
              Concordo com o uso dos meus dados{" "}
              {tipo === "vaga" ? "nesta vaga e " : ""}no banco de talentos da{" "}
              {empresa}.{" "}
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

      <div>
        <button
          type="submit"
          className="recrut-pub__botao"
          style={{ border: 0, cursor: "pointer" }}
          disabled={ocupado}
        >
          {ocupado
            ? "Enviando…"
            : passe
              ? "Reenviar currículo"
              : tipo === "vaga"
                ? "Enviar candidatura"
                : "Entrar no banco de talentos"}
        </button>
      </div>
      <p className="recrut-pub__ajuda" style={{ margin: 0 }}>
        Seus dados ficam só com a empresa · Leva cerca de 3 minutos
      </p>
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
              <strong>Você recebe a confirmação por e-mail</strong>
              <div className="recrut-pub__mudo">
                Na hora, no e-mail que informou.
              </div>
            </li>
            <li>
              <strong>O RH analisa seu currículo</strong>
            </li>
            <li>
              <strong>Se avançar, a empresa entra em contato</strong>
              <div className="recrut-pub__mudo">Por e-mail ou telefone.</div>
            </li>
            {tipo === "vaga" ? (
              <li>
                <strong>Se não avançar, você também recebe um aviso</strong>
                <div className="recrut-pub__mudo">
                  Ninguém fica sem resposta.
                </div>
              </li>
            ) : null}
          </ol>
        </section>
      </aside>
      {formulario}
    </div>
  );
}

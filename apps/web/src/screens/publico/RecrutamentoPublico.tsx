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
import { IconeEnviarArquivo, IconeVisto } from "../../ui/icones";
import {
  criarClientePublicoDoRecrutamento,
  ErroPublicoDoRecrutamento,
  imagemDaPagina,
  type CarreirasPublicas,
  type PaginaDaVagaPublica,
  type PasseDoEnvio,
  type ResumoDaVagaPublica,
} from "../../api/recrutamentoPublicoClient";
import {
  enderecoDaCarreira,
  enderecoDaVaga,
  enderecoDoCadastro,
} from "../recrutamento/rotasDeRecrutamento";
import { ROTAS_INSTITUCIONAIS, RodapePublico } from "./RodapePublico";
import { formatarReais } from "../../format/moeda";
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

function Moldura({
  empresa,
  logo = null,
  children,
}: {
  readonly empresa: string | null;
  /** T231 — a logo da página de carreiras, quando houver. */
  readonly logo?: string | null;
  readonly children: ReactNode;
}) {
  return (
    <div className="recrut-pub">
      <header className="recrut-pub__topo">
        <p className="recrut-pub__empresa">
          {logo ? <img className="recrut-pub__logo" src={logo} alt="" /> : null}
          {empresa ?? "Vagas"}
        </p>
        <MarcaEvolli altura={22} />
      </header>
      <main className="recrut-pub__area">{children}</main>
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
    <Moldura empresa={null}>
      <section className="recrut-pub__cartao">
        <h1 className="recrut-pub__titulo">{titulo}</h1>
        <p className="recrut-pub__texto recrut-pub__mudo">{texto}</p>
      </section>
    </Moldura>
  );
}

const lugar = (v: { cidade: string | null; uf: string | null }) =>
  [v.cidade, v.uf].filter(Boolean).join(" – ");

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
          <a
            className="recrut-pub__vaga"
            href={enderecoDaVaga(slug, v.codigo, v.slug)}
          >
            <span>
              <strong>{v.titulo}</strong>
              <span className="recrut-pub__meta">
                {[v.areaNome, v.nivelNome, v.modeloNome, v.regimeNome, lugar(v)]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </span>
            <span aria-hidden="true">Ver vaga</span>
          </a>
        </li>
      ))}
    </ul>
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
  if (!codigo)
    return (
      <Moldura empresa={null}>
        <p className="recrut-pub__mudo">Carregando…</p>
      </Moldura>
    );
  return <CarreirasDaEmpresa codigo={codigo} api={api} />;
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
  useEffect(() => {
    api
      .carreiras(codigo)
      .then((r) => {
        setD(r);
        document.title = `Vagas · ${r.empresa.nome}`;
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
  if (!d)
    return (
      <Moldura empresa={null}>
        {<p className="recrut-pub__mudo">Carregando…</p>}
      </Moldura>
    );
  const marca = d.pagina.marca ?? null;
  const nome = marca?.nome ?? d.empresa.nome;
  const informacoes = d.pagina.informacoes ?? [];
  const links = REDES.flatMap(([campo, rotulo]) => {
    const href = d.pagina[campo];
    return href ? [{ campo, rotulo, href }] : [];
  });
  const corDaMarca = marca?.cor
    ? ({
        "--cor-da-marca": marca.cor,
        ...(marca.corTexto ? { "--cor-sobre-a-marca": marca.corTexto } : {}),
      } as CSSProperties)
    : undefined;
  return (
    <Moldura empresa={nome} logo={logoDaPagina(d.pagina)}>
      {marca?.capa ? (
        <img
          className="recrut-pub__capa"
          src={imagemDaPagina(d.pagina.codigo, "capa", marca.versao)}
          alt=""
        />
      ) : null}
      <div
        className={corDaMarca ? "recrut-pub__faixa" : undefined}
        style={corDaMarca}
      >
        <h1 className="recrut-pub__titulo">Trabalhe na {nome}</h1>
        {marca?.frase ? (
          <p className="recrut-pub__texto">{marca.frase}</p>
        ) : null}
        <p className={corDaMarca ? undefined : "recrut-pub__mudo"}>
          {d.vagas.length === 0
            ? "Nenhuma vaga aberta agora."
            : d.vagas.length === 1
              ? "1 vaga aberta"
              : `${d.vagas.length} vagas abertas`}
          {d.empresa.cidade ? ` · ${lugar(d.empresa)}` : ""}
        </p>
      </div>
      {d.pagina.apresentacao || informacoes.length > 0 ? (
        <section className="recrut-pub__cartao">
          <h2>Sobre a {nome}</h2>
          {d.pagina.apresentacao ? (
            <p className="recrut-pub__texto recrut-pub__quebras">
              {d.pagina.apresentacao}
            </p>
          ) : null}
          {informacoes.length > 0 ? (
            <ul className="recrut-pub__texto">
              {informacoes.map((i) => (
                <li key={i}>{i}</li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}
      {d.vagas.length > 0 ? (
        <ListaDeVagas vagas={d.vagas} slug={d.pagina.slug} />
      ) : null}
      {d.pagina.bancoAberto ? (
        <section className="recrut-pub__cartao">
          <h2>Não achou sua vaga?</h2>
          <p className="recrut-pub__texto recrut-pub__mudo">
            {d.pagina.textoConvite ??
              `Deixe seu currículo no banco de talentos da ${nome} e seja lembrado nas próximas vagas.`}
          </p>
          <div>
            <a
              className="recrut-pub__botao"
              href={enderecoDoCadastro(d.pagina.codigo, d.pagina.slug)}
            >
              Deixar meu currículo
            </a>
          </div>
        </section>
      ) : null}
      {d.pagina.contato || links.length > 0 ? (
        <section className="recrut-pub__cartao">
          <h2>Contato</h2>
          {d.pagina.contato ? (
            <p className="recrut-pub__texto">{d.pagina.contato}</p>
          ) : null}
          {links.length > 0 ? (
            <ul className="recrut-pub__links">
              {links.map((l) => (
                <li key={l.campo}>
                  <a href={l.href} target="_blank" rel="noopener noreferrer">
                    {l.rotulo}
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}
    </Moldura>
  );
}

// -------------------------------------------------------------- vaga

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
        document.title = `${r.vaga.titulo} · ${r.empresa.nome}`;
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
  if (!d)
    return (
      <Moldura empresa={null}>
        {<p className="recrut-pub__mudo">Carregando…</p>}
      </Moldura>
    );

  const linkDaCarreira = d.pagina
    ? enderecoDaCarreira(d.pagina.codigo, d.pagina.slug)
    : null;
  if (d.encerrada) {
    return (
      <Moldura
        empresa={d.pagina?.marca?.nome ?? d.empresa.nome}
        logo={logoDaPagina(d.pagina)}
      >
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
                Ver outras vagas da {d.empresa.nome}
              </a>
            </div>
          ) : null}
        </section>
      </Moldura>
    );
  }

  const v = d.vaga;
  const slugEmpresa = d.pagina?.slug ?? "empresa";
  const meta = [v.areaNome, v.nivelNome, v.modeloNome, v.regimeNome, lugar(v)]
    .filter(Boolean)
    .join(" · ");

  if (candidatura) {
    return (
      <Moldura
        empresa={d.pagina?.marca?.nome ?? d.empresa.nome}
        logo={logoDaPagina(d.pagina)}
      >
        <a
          className="acesso-portal__voltar"
          href={enderecoDaVaga(slugEmpresa, v.codigo, v.slug)}
        >
          Voltar para a vaga
        </a>
        <h1 className="recrut-pub__titulo" ref={titulo} tabIndex={-1}>
          Candidatura para {v.titulo}
        </h1>
        <FormularioDoCandidato
          api={api}
          tipo="vaga"
          codigo={v.codigo}
          empresa={d.empresa.nome}
          outras={d.outras}
          slugEmpresa={slugEmpresa}
          cadastro={
            d.pagina?.bancoAberto
              ? enderecoDoCadastro(d.pagina.codigo, d.pagina.slug)
              : null
          }
        />
      </Moldura>
    );
  }

  const lista = (t: string, itens: readonly string[]) =>
    itens.length ? (
      <>
        <h3>{t}</h3>
        <ul style={{ margin: 0 }}>
          {itens.map((x, i) => (
            <li key={i}>{x}</li>
          ))}
        </ul>
      </>
    ) : null;

  return (
    <Moldura
      empresa={d.pagina?.marca?.nome ?? d.empresa.nome}
      logo={logoDaPagina(d.pagina)}
    >
      <div className="recrut-pub__duas">
        <article className="recrut-pub__cartao">
          <h1 className="recrut-pub__titulo" ref={titulo} tabIndex={-1}>
            {v.titulo}
          </h1>
          <p className="recrut-pub__meta">{meta}</p>
          {v.descricao ? (
            <p className="recrut-pub__texto">{v.descricao}</p>
          ) : null}
          {lista("Responsabilidades", v.responsabilidades)}
          {lista("Requisitos", v.requisitosObrigatorios)}
          {lista("Diferenciais", v.requisitosDesejaveis)}
          {v.formacaoMinima ? (
            <>
              <h3>Formação mínima</h3>
              <p className="recrut-pub__texto">{v.formacaoMinima}</p>
            </>
          ) : null}
          {v.salario ? (
            <>
              <h3>Salário</h3>
              <p className="recrut-pub__texto">{faixa(v.salario)}</p>
            </>
          ) : null}
          {lista("Benefícios", v.beneficios)}
        </article>
        <aside className="recrut-pub__cartao">
          <h2>Quer essa vaga?</h2>
          <p className="recrut-pub__texto recrut-pub__mudo">
            Leva cerca de 3 minutos. Você não precisa criar conta.
          </p>
          <div>
            <a
              className="recrut-pub__botao"
              href={enderecoDaVaga(slugEmpresa, v.codigo, v.slug, true)}
            >
              Candidatar-se
            </a>
          </div>
          {linkDaCarreira ? (
            <a href={linkDaCarreira} className="acesso-portal__voltar">
              Ver todas as vagas da {d.empresa.nome}
            </a>
          ) : null}
        </aside>
      </div>
      {d.outras.length > 0 ? (
        <section className="recrut-pub__cartao">
          <h2>Outras vagas da {d.empresa.nome}</h2>
          <ListaDeVagas vagas={d.outras} slug={slugEmpresa} />
        </section>
      ) : null}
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
        document.title = `Banco de talentos · ${r.empresa.nome}`;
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
  if (!d)
    return (
      <Moldura empresa={null}>
        {<p className="recrut-pub__mudo">Carregando…</p>}
      </Moldura>
    );
  if (!d.pagina.bancoAberto) {
    return (
      <Moldura
        empresa={d.pagina?.marca?.nome ?? d.empresa.nome}
        logo={logoDaPagina(d.pagina)}
      >
        <section className="recrut-pub__cartao">
          <h1 className="recrut-pub__titulo">Cadastro fechado</h1>
          <p className="recrut-pub__texto">
            A {d.empresa.nome} não está recebendo currículos fora das vagas
            agora.
          </p>
        </section>
      </Moldura>
    );
  }
  return (
    <Moldura
      empresa={d.pagina?.marca?.nome ?? d.empresa.nome}
      logo={logoDaPagina(d.pagina)}
    >
      <a
        className="acesso-portal__voltar"
        href={enderecoDaCarreira(d.pagina.codigo, d.pagina.slug)}
      >
        Ver as vagas abertas
      </a>
      <div>
        <h1 className="recrut-pub__titulo">
          Banco de talentos da {d.empresa.nome}
        </h1>
        <p className="recrut-pub__mudo">
          Deixe seu currículo e seja lembrado quando surgir uma vaga com o seu
          perfil.
        </p>
      </div>
      <FormularioDoCandidato
        api={api}
        tipo="cadastro"
        codigo={d.pagina.codigo}
        empresa={d.empresa.nome}
        outras={d.vagas}
        slugEmpresa={d.pagina.slug}
        cadastro={null}
      />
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
}: {
  readonly api: Cliente;
  readonly tipo: "vaga" | "cadastro";
  /** Código da vaga (6) ou da página de carreiras. */
  readonly codigo: string;
  readonly empresa: string;
  readonly outras: readonly ResumoDaVagaPublica[];
  readonly slugEmpresa: string;
  readonly cadastro: string | null;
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

  return (
    <div className="recrut-pub__duas">
      <form
        className="recrut-pub__cartao"
        onSubmit={(e) => void enviar(e)}
        noValidate
        aria-label={
          tipo === "vaga" ? "Candidatura" : "Cadastro no banco de talentos"
        }
      >
        <p className="recrut-pub__ajuda" style={{ margin: 0 }}>
          Campos com * são obrigatórios.
        </p>
        <div ref={resumoRef} tabIndex={-1} aria-live="polite">
          {geral ? <p className="recrut-pub__alerta">{geral}</p> : null}
        </div>

        <h2>Currículo *</h2>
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
            <h2>Seus dados</h2>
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
      <aside className="recrut-pub__cartao">
        <h2>Depois de enviar</h2>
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
              <div className="recrut-pub__mudo">Ninguém fica sem resposta.</div>
            </li>
          ) : null}
        </ol>
      </aside>
    </div>
  );
}

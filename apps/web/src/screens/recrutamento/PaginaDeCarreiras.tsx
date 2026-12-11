/**
 * T231 — R-21 (D-29..D-35) e T232 (pente fino): o editor da página de
 * carreiras da empresa.
 *
 * Sem página ainda, a primeira vez convida a criar: o endereço sugerido a
 * partir do nome (conferido na hora), a prévia em miniatura e os três passos.
 * Com página, quatro seções na ordem da referência — Identidade (nome, frase,
 * endereço, logo, capa e cor), Sobre a empresa, Site e redes, Vagas e banco —
 * com o rodapé de salvar (contagem de mudanças, Ctrl+S, guarda de saída) e os
 * avisos de "no ar", "atualizada" e "nada mudou". Textos simples, sem HTML; o
 * servidor confere tudo de novo. Logo e capa gravam na hora.
 */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { EmptyState, StatusBadge } from "../../components";
import { LinhaDoCadastro } from "../../components/cadastro/CadastroEmEtapas";
import {
  PaginaComSecoes,
  type SecaoDaPagina,
} from "../../components/PaginaComSecoes";
import { Button } from "../../ui";
import {
  IconeAparencia,
  IconeAvancar,
  IconeNovaAba,
  IconeDocumento,
  IconeEnviarArquivo,
  IconeLink,
  IconeMaleta,
  IconeRemover,
} from "../../ui/icones";
import { useEdicaoEmAndamento } from "../../app/edicoesPendentes";
import { useGuardaDeSaida } from "../../app/guardaDeSaida";
import {
  ErroDoRecrutamento,
  type ClienteDoRecrutamento,
  type EdicaoDaPagina,
  type MotivoDoEndereco,
  type OrdemDaPagina,
  type PaginaDoEditor,
} from "../../api/recrutamentoClient";
import { imagemDaPagina } from "../../api/recrutamentoPublicoClient";
import { useAvisar } from "../pesquisas/avisos";
import { plural } from "../../format/plural";
import { formatarDiaDoInstante } from "../../format/data";
import { formatarInteiro } from "../../format/moeda";
import { AREAS } from "./regrasDoRecrutamento";
import {
  atalhoDaCarreira,
  ENDERECO_DO_EXEMPLO,
  enderecoDaCarreira,
  linkCompleto,
  RECRUTAMENTO_TITULO_ID,
  type RotaDeRecrutamento,
} from "./rotasDeRecrutamento";
import "./RecrutamentoCarreiras.css";
import { CORES_DA_MARCA, EXEMPLO_DE_COR } from "./coresDaMarca";
import { Esqueleto } from "../../ui/movimento";

/** Os limites do editor (iguais aos do servidor; T232: os da referência). */
export const LIMITES_DO_EDITOR = {
  enderecoMinimo: 3,
  enderecoMaximo: 60,
  nomeNaPagina: 80,
  frase: 80,
  apresentacao: 5000,
  informacoes: 20,
  informacao: 200,
  link: 300,
  contato: 120,
  textoConvite: 240,
  logoBytes: 2 * 1024 * 1024,
  capaBytes: 5 * 1024 * 1024,
} as const;

const ROTULO_DA_EDICAO = "Página de carreiras";

/** O convite padrão (o texto de exemplo quando o RH deixa em branco). */
export const CONVITE_PADRAO =
  "Não encontrou a vaga certa? Deixe seu currículo e a empresa chama você quando abrir uma oportunidade com o seu perfil.";

const HEX = /^#[0-9a-f]{6}$/i;

/** A cor de ação do tema atual: a "cor padrão" da página. */
function corDeAcao(): string {
  const valor = getComputedStyle(document.documentElement)
    .getPropertyValue("--color-action")
    .trim();
  return HEX.test(valor) ? valor : "";
}

type SecaoId = "identidade" | "sobre" | "redes" | "vagas";

const SECOES: readonly (SecaoDaPagina & { readonly id: SecaoId })[] = [
  { id: "identidade", rotulo: "Identidade", Icone: IconeAparencia },
  { id: "sobre", rotulo: "Sobre a empresa", Icone: IconeDocumento },
  { id: "redes", rotulo: "Site e redes", Icone: IconeLink },
  { id: "vagas", rotulo: "Vagas e banco", Icone: IconeMaleta },
];

/** Em que seção mora cada campo (para levar a pessoa até o erro). */
export const SECAO_DO_CAMPO: Readonly<Record<string, SecaoId>> = {
  nomeNaPagina: "identidade",
  frase: "identidade",
  slug: "identidade",
  corMarca: "identidade",
  apresentacao: "sobre",
  informacoes: "sobre",
  site: "redes",
  linkedin: "redes",
  instagram: "redes",
  youtube: "redes",
  facebook: "redes",
  contato: "redes",
  ordemVagas: "vagas",
  textoConvite: "vagas",
};

const ORDENS: readonly { valor: OrdemDaPagina; rotulo: string }[] = [
  { valor: "recentes", rotulo: "Mais recentes primeiro" },
  { valor: "area", rotulo: "Por área" },
  { valor: "cidade", rotulo: "Por cidade" },
];

type CampoDeLink = "site" | "linkedin" | "instagram" | "youtube" | "facebook";

const REDES: readonly {
  campo: CampoDeLink;
  rotulo: string;
  exemplo: string;
  dominios: readonly string[] | null;
}[] = [
  {
    campo: "site",
    rotulo: "Site da empresa",
    exemplo: "suaempresa.com.br",
    dominios: null,
  },
  {
    campo: "linkedin",
    rotulo: "LinkedIn",
    exemplo: "linkedin.com/company/suaempresa",
    dominios: ["linkedin.com"],
  },
  {
    campo: "instagram",
    rotulo: "Instagram",
    exemplo: "instagram.com/suaempresa",
    dominios: ["instagram.com"],
  },
  {
    campo: "youtube",
    rotulo: "YouTube",
    exemplo: "youtube.com/@suaempresa",
    dominios: ["youtube.com", "youtu.be"],
  },
  {
    campo: "facebook",
    rotulo: "Facebook",
    exemplo: "facebook.com/suaempresa",
    dominios: ["facebook.com", "fb.com"],
  },
];

/** O motivo do endereço recusado, em português (vazio quando está livre). */
export function textoDoEndereco(motivo: MotivoDoEndereco | null): string {
  switch (motivo) {
    case "curto":
      return `Use pelo menos ${LIMITES_DO_EDITOR.enderecoMinimo} caracteres.`;
    case "longo":
      return `Use no máximo ${LIMITES_DO_EDITOR.enderecoMaximo} caracteres.`;
    case "sem_letra":
      return "Use pelo menos uma letra.";
    case "invalido":
      return "Use só letras, números e hífen.";
    case "em_uso":
      return "Já está em uso. Escolha outro.";
    default:
      return "";
  }
}

/** A conferência local do endereço (a mesma regra do servidor). */
export function motivoLocalDoEndereco(slug: string): MotivoDoEndereco | null {
  const s = slug.trim();
  if ([...s].length < LIMITES_DO_EDITOR.enderecoMinimo) return "curto";
  if ([...s].length > LIMITES_DO_EDITOR.enderecoMaximo) return "longo";
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s)) return "invalido";
  if (!/[a-z]/.test(s)) return "sem_letra";
  return null;
}

/**
 * Enquanto digita: minúsculas sem acento, espaço vira hífen, o resto some
 * (como a referência). O hífen do fim só sai ao deixar o campo.
 */
export function limparEndereco(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-{2,}/g, "-")
    .replace(/^-+/, "")
    .slice(0, LIMITES_DO_EDITOR.enderecoMaximo);
}

/** O formulário a partir do que o servidor guardou. */
export function edicaoDe(d: PaginaDoEditor): EdicaoDaPagina {
  const p = d.pagina;
  return {
    slug: p?.slug ?? d.sugestao,
    nomeNaPagina: p?.nomeNaPagina ?? d.nomeEmpresa ?? "",
    frase: p?.frase ?? "",
    apresentacao: p?.apresentacao ?? "",
    informacoes: (p?.informacoes ?? []).join("\n"),
    corMarca: p?.corMarca ?? "",
    site: p?.site ?? "",
    linkedin: p?.linkedin ?? "",
    instagram: p?.instagram ?? "",
    youtube: p?.youtube ?? "",
    facebook: p?.facebook ?? "",
    contato: p?.contato ?? "",
    ordemVagas: p?.ordemVagas ?? "recentes",
    bancoAberto: p?.bancoAberto ?? true,
    textoConvite: p?.textoConvite ?? "",
    vagasOcultas: d.vagas
      .filter((v) => v.ocultaNaCarreira)
      .map((v) => v.id)
      .sort(),
  };
}

/** Quantos campos mudaram (as vagas ocultas contam como um). */
export function contarMudancas(
  f: EdicaoDaPagina,
  salvo: EdicaoDaPagina,
): number {
  return (Object.keys(f) as (keyof EdicaoDaPagina)[]).filter((k) =>
    k === "vagasOcultas"
      ? [...f.vagasOcultas].sort().join() !==
        [...salvo.vagasOcultas].sort().join()
      : f[k] !== salvo[k],
  ).length;
}

const tamanho = (t: string) => [...t.trim()].length;

/** "suaempresa.com.br" → "https://suaempresa.com.br" (como o servidor). */
function comEsquema(valor: string): string {
  return /^[a-z][a-z0-9+.-]*:/i.test(valor) ? valor : `https://${valor}`;
}

function linkValido(valor: string, dominios: readonly string[] | null) {
  let url: URL;
  try {
    url = new URL(comEsquema(valor.trim()));
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || /\s/.test(valor.trim())) return false;
  if (!dominios) return url.hostname.includes(".");
  const host = url.hostname.toLowerCase();
  return dominios.some((d) => host === d || host.endsWith(`.${d}`));
}

/**
 * T232 — a conferência do editor antes de salvar (a mesma do servidor, que
 * confere de novo): campo → mensagem.
 */
export function errosDaEdicao(f: EdicaoDaPagina): Record<string, string> {
  const e: Record<string, string> = {};
  const L = LIMITES_DO_EDITOR;
  if (!f.nomeNaPagina.trim())
    e.nomeNaPagina = "Escreva o nome que aparece na página.";
  else if (tamanho(f.nomeNaPagina) > L.nomeNaPagina)
    e.nomeNaPagina = `Até ${L.nomeNaPagina} caracteres.`;
  if (tamanho(f.frase) > L.frase) e.frase = `Até ${L.frase} caracteres.`;
  const endereco = motivoLocalDoEndereco(f.slug);
  if (endereco) e.slug = textoDoEndereco(endereco);
  if (f.corMarca && !HEX.test(f.corMarca))
    e.corMarca = `Use um código como ${EXEMPLO_DE_COR}.`;
  if (tamanho(f.apresentacao) > L.apresentacao)
    e.apresentacao = `Até ${formatarInteiro(L.apresentacao)} caracteres.`;
  const linhas = f.informacoes.split("\n").filter((l) => l.trim());
  if (linhas.length > L.informacoes)
    e.informacoes = `Use no máximo ${L.informacoes} linhas.`;
  else if (linhas.some((l) => tamanho(l) > L.informacao))
    e.informacoes = `Cada linha com até ${L.informacao} caracteres.`;
  for (const r of REDES) {
    const v = f[r.campo].trim();
    if (v && (tamanho(v) > L.link || !linkValido(v, r.dominios)))
      e[r.campo] = r.dominios
        ? `Confira o endereço do ${r.rotulo}.`
        : "Confira o endereço do site.";
  }
  const contato = f.contato.trim();
  if (
    contato &&
    (tamanho(contato) > L.contato ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(contato))
  )
    e.contato = "Confira o e-mail.";
  if (tamanho(f.textoConvite) > L.textoConvite)
    e.textoConvite = `Até ${L.textoConvite} caracteres.`;
  return e;
}

/** A ordem das vagas no editor (a mesma da página pública). */
export function ordenarVagasDoEditor<
  T extends {
    area: string | null;
    cidade: string | null;
    publicadaEm: string | null;
  },
>(vagas: readonly T[], ordem: OrdemDaPagina): T[] {
  const quando = (v: T) => (v.publicadaEm ? Date.parse(v.publicadaEm) : 0);
  const texto = (t: string) =>
    t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const chave = (v: T): string | null =>
    ordem === "area"
      ? v.area
        ? (AREAS[v.area] ?? v.area)
        : null
      : ordem === "cidade"
        ? v.cidade || null
        : "";
  // Sem área ou sem cidade vai para o fim (igual à página pública).
  const comparar = (x: string | null, y: string | null) =>
    x === y
      ? 0
      : x === null
        ? 1
        : y === null
          ? -1
          : texto(x).localeCompare(texto(y));
  return [...vagas].sort(
    (a, b) => comparar(chave(a), chave(b)) || quando(b) - quando(a),
  );
}

type EstadoDoEndereco = "verificando" | "disponivel" | "em_uso" | "erro" | null;

/** Confere o endereço digitado na API, esperando a pessoa parar (400 ms). */
function useConferirEndereco(
  cliente: ClienteDoRecrutamento,
  slug: string,
  atual: string | null,
): EstadoDoEndereco {
  const [estado, setEstado] = useState<{
    slug: string;
    valor: EstadoDoEndereco;
  }>({ slug, valor: null });
  const precisa = slug !== atual && motivoLocalDoEndereco(slug) === null;
  useEffect(() => {
    if (!precisa) return;
    let vivo = true;
    const t = window.setTimeout(() => {
      cliente
        .enderecoDisponivel(slug)
        .then((r) => {
          if (vivo)
            setEstado({
              slug,
              valor: r.disponivel
                ? "disponivel"
                : r.motivo === "em_uso"
                  ? "em_uso"
                  : null,
            });
        })
        .catch(() => {
          if (vivo) setEstado({ slug, valor: "erro" });
        });
    }, 400);
    return () => {
      vivo = false;
      window.clearTimeout(t);
    };
  }, [cliente, slug, precisa]);
  if (!precisa) return null;
  return estado.slug === slug ? estado.valor : "verificando";
}

/** A situação do endereço, ao lado do campo (ponto colorido + texto). */
function SituacaoDoEndereco({
  estado,
  atual,
}: {
  readonly estado: EstadoDoEndereco;
  readonly atual?: boolean;
}) {
  if (atual)
    return (
      <span className="recrut__mudo recrut-carreiras__situacao">
        Endereço atual da página
      </span>
    );
  if (!estado) return null;
  const mapa = {
    verificando: ["neutral", "Verificando…"],
    disponivel: ["success", "Disponível"],
    em_uso: ["danger", textoDoEndereco("em_uso")],
    erro: ["warning", "Não deu para conferir agora"],
  } as const;
  const [tom, texto] = mapa[estado];
  return (
    <span
      className={`recrut-carreiras__situacao recrut-carreiras__situacao--${tom}`}
      role="status"
    >
      <span aria-hidden="true" className="recrut-carreiras__situacao-ponto" />
      {texto}
    </span>
  );
}

/** O campo do endereço, com o começo do link dentro da caixa. */
function CampoDoEndereco({
  id,
  valor,
  onMudar,
  onSair,
  invalido,
  descricao,
  desabilitado,
}: {
  readonly id: string;
  readonly valor: string;
  readonly onMudar: (v: string) => void;
  readonly onSair: () => void;
  readonly invalido: boolean;
  readonly descricao: string;
  readonly desabilitado?: boolean;
}) {
  const prefixo = linkCompleto(atalhoDaCarreira("")).replace(
    /^https?:\/\//,
    "",
  );
  return (
    <span className="cadastro-etapas__com-prefixo recrut-carreiras__endereco">
      <span aria-hidden="true">{prefixo}</span>
      <input
        id={id}
        value={valor}
        maxLength={LIMITES_DO_EDITOR.enderecoMaximo}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        placeholder="nome-da-empresa"
        disabled={desabilitado}
        onChange={(e) => onMudar(limparEndereco(e.target.value))}
        onBlur={onSair}
        aria-invalid={invalido ? true : undefined}
        aria-describedby={descricao}
      />
    </span>
  );
}

/** Interruptor liga/desliga (padrão do sistema: `role="switch"`). */
function Interruptor({
  ligado,
  rotulo,
  desabilitado,
  onMudar,
}: {
  readonly ligado: boolean;
  readonly rotulo: string;
  readonly desabilitado?: boolean;
  readonly onMudar: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={ligado}
      aria-label={rotulo}
      disabled={desabilitado}
      className="recrut-carreiras__chave"
      onClick={() => onMudar(!ligado)}
    >
      <span aria-hidden="true" />
    </button>
  );
}

export function PaginaDeCarreiras({
  cliente,
  onNavegar,
}: {
  readonly cliente: ClienteDoRecrutamento;
  readonly onNavegar: (rota: RotaDeRecrutamento) => void;
}) {
  const [d, setD] = useState<PaginaDoEditor | null>(null);
  const [falhou, setFalhou] = useState(false);

  const carregar = useCallback(() => {
    setFalhou(false);
    cliente
      .paginaDeCarreiras()
      .then(setD)
      .catch(() => setFalhou(true));
  }, [cliente]);
  useEffect(carregar, [carregar]);

  const titulo = (
    <h1 id={RECRUTAMENTO_TITULO_ID} tabIndex={-1}>
      Página de carreiras
    </h1>
  );

  if (falhou)
    return (
      <div className="recrut">
        <div className="recrut__cabecalho">{titulo}</div>
        <EmptyState
          title="Não foi possível carregar a página de carreiras"
          description="Pode ser a conexão. Nada foi alterado."
          action={<Button onClick={carregar}>Tentar de novo</Button>}
        />
      </div>
    );
  if (!d)
    return (
      <div className="recrut">
        <div className="recrut__cabecalho">{titulo}</div>
        <Esqueleto rotulo="Carregando…" linhas={3} compacto />
      </div>
    );
  if (!d.pagina)
    return (
      <CriarPagina
        cliente={cliente}
        dados={d}
        onCriada={(nova) => setD(nova)}
        onRecarregar={carregar}
      />
    );
  return (
    <Editor
      cliente={cliente}
      inicial={d}
      onNavegar={onNavegar}
      onAtualizar={setD}
    />
  );
}

const PASSOS = [
  {
    n: "01",
    titulo: "Pronta em poucos minutos",
    texto: "Logo, foto de capa, cor da marca e um texto curto sobre a empresa.",
  },
  {
    n: "02",
    titulo: "As vagas entram sozinhas",
    texto: "Toda vaga publicada aparece na página e sai quando você encerra.",
  },
  {
    n: "03",
    titulo: "O banco de talentos cresce",
    texto:
      "Quem não encontra uma vaga deixa o currículo para as próximas oportunidades.",
  },
] as const;

/** T232 — a primeira vez: convite, endereço sugerido, prévia e 3 passos. */
function CriarPagina({
  cliente,
  dados,
  onCriada,
  onRecarregar,
}: {
  readonly cliente: ClienteDoRecrutamento;
  readonly dados: PaginaDoEditor;
  readonly onCriada: (d: PaginaDoEditor) => void;
  readonly onRecarregar: () => void;
}) {
  const avisar = useAvisar();
  const [slug, setSlug] = useState(dados.sugestao);
  const [tocou, setTocou] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [emUso, setEmUso] = useState<string | null>(null);
  const local = motivoLocalDoEndereco(slug);
  const conferido = useConferirEndereco(cliente, slug, null);
  const estado = emUso === slug ? "em_uso" : conferido;
  const pode = !ocupado && local === null && estado === "disponivel";
  const nome = dados.nomeEmpresa?.trim() || "Sua empresa";
  const vagas = dados.vagas;

  async function criar() {
    setTocou(true);
    if (!pode) return;
    setOcupado(true);
    try {
      const r = await cliente.criarPaginaDeCarreiras(slug);
      const link = linkCompleto(atalhoDaCarreira(r.slug));
      avisar("Sua página está no ar", {
        texto: link.replace(/^https?:\/\//, ""),
        acao: {
          rotulo: "Copiar link",
          onClick: () => void navigator.clipboard?.writeText(link),
        },
      });
      const nova = await cliente.paginaDeCarreiras().catch(() => null);
      if (nova) onCriada(nova);
      else onRecarregar();
    } catch (e) {
      if (e instanceof ErroDoRecrutamento && e.codigo === "endereco_em_uso") {
        setEmUso(slug);
      } else {
        avisar("Não foi possível criar a página", {
          texto: "Tente de novo em instantes.",
          tom: "erro",
        });
      }
    } finally {
      setOcupado(false);
    }
  }

  const mensagem = tocou && local ? textoDoEndereco(local) : "";
  return (
    <div className="recrut recrut-carreiras__inicio">
      <section
        className="recrut-carreiras__convite"
        aria-labelledby={RECRUTAMENTO_TITULO_ID}
      >
        <div className="recrut-carreiras__convite-texto">
          <span className="recrut-carreiras__sobretitulo">
            Página de carreiras
          </span>
          <h1 id={RECRUTAMENTO_TITULO_ID} tabIndex={-1}>
            As vagas da empresa num endereço próprio
          </h1>
          <p className="recrut-carreiras__lead">
            Um link para divulgar as vagas no LinkedIn, no WhatsApp e no site da
            empresa. Toda vaga publicada aparece sozinha, e quem não encontrar
            uma vaga deixa o currículo no banco de talentos.
          </p>
          <form
            className="recrut__campo"
            onSubmit={(e) => {
              e.preventDefault();
              void criar();
            }}
          >
            <label htmlFor="carreiras-novo-endereco">Seu endereço</label>
            <CampoDoEndereco
              id="carreiras-novo-endereco"
              valor={slug}
              onMudar={(v) => {
                setTocou(true);
                setSlug(v);
              }}
              onSair={() => setSlug((s) => s.replace(/-+$/, ""))}
              invalido={Boolean(mensagem) || estado === "em_uso"}
              descricao="carreiras-novo-endereco-ajuda"
            />
            {local === null ? <SituacaoDoEndereco estado={estado} /> : null}
            <span
              id="carreiras-novo-endereco-ajuda"
              className={mensagem ? "recrut__erro" : "recrut__mudo"}
            >
              {mensagem ||
                "Dá para trocar depois. O link antigo continua funcionando."}
            </span>
            <div className="recrut__acoes">
              <Button
                type="submit"
                variant="primary"
                disabled={!pode}
                aria-busy={ocupado}
              >
                {ocupado ? "Criando…" : "Criar minha página"}
                {ocupado ? null : <IconeAvancar tamanho={16} />}
              </Button>
              <a
                className="recrut-carreiras__exemplo"
                href={ENDERECO_DO_EXEMPLO}
                target="_blank"
                rel="noopener noreferrer"
              >
                Ver um exemplo
                <IconeNovaAba tamanho={14} />
              </a>
            </div>
          </form>
        </div>
        <div className="recrut-carreiras__previa-fundo" aria-hidden="true">
          <div className="recrut-carreiras__previa">
            <div className="recrut-carreiras__previa-barra">
              <span className="recrut-carreiras__previa-pontos">
                <span />
                <span />
                <span />
              </span>
              <span className="recrut-carreiras__previa-url">
                {linkCompleto(atalhoDaCarreira(slug || "sua-empresa")).replace(
                  /^https?:\/\//,
                  "",
                )}
              </span>
            </div>
            <div className="recrut-carreiras__previa-capa" />
            <div className="recrut-carreiras__previa-empresa">
              <span className="recrut-carreiras__previa-selo">
                {nome.charAt(0).toUpperCase()}
              </span>
              <span>
                <strong>{nome}</strong>
                <span className="recrut__mudo">
                  {vagas.length
                    ? plural(vagas.length, "vaga aberta", "vagas abertas")
                    : "As vagas abertas aparecem aqui"}
                </span>
              </span>
            </div>
            <div className="recrut-carreiras__previa-vagas">
              <span className="recrut-carreiras__previa-linha">
                Vagas abertas{" "}
                <span className="recrut__mudo">{vagas.length}</span>
              </span>
              {vagas.length ? (
                vagas.slice(0, 3).map((v) => (
                  <span key={v.id} className="recrut-carreiras__previa-vaga">
                    <strong>{v.titulo}</strong>
                    <span className="recrut__mudo">
                      {linhaDaVaga(v) || "Sem local definido"}
                    </span>
                  </span>
                ))
              ) : (
                <span className="recrut-carreiras__previa-vazia">
                  Quando você publicar uma vaga, ela aparece aqui.
                </span>
              )}
              <span className="recrut-carreiras__previa-banco">
                Não achou sua vaga? Deixe seu currículo
              </span>
            </div>
          </div>
        </div>
      </section>
      <ol className="recrut-carreiras__passos">
        {PASSOS.map((p) => (
          <li key={p.n}>
            <span className="recrut-carreiras__passo-numero">{p.n}</span>
            <strong>{p.titulo}</strong>
            <span className="recrut__mudo">{p.texto}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** "Cidade · Modelo · Contrato" (sem a cidade quando é remota). */
function linhaDaVaga(v: PaginaDoEditor["vagas"][number]): string {
  return [
    v.modeloTrabalho === "remoto" ? null : v.cidade,
    v.modeloNome,
    v.regimeNome,
  ]
    .filter(Boolean)
    .join(" · ");
}

function Editor({
  cliente,
  inicial,
  onNavegar,
  onAtualizar,
}: {
  readonly cliente: ClienteDoRecrutamento;
  readonly inicial: PaginaDoEditor;
  readonly onNavegar: (rota: RotaDeRecrutamento) => void;
  readonly onAtualizar: (d: PaginaDoEditor) => void;
}) {
  const avisar = useAvisar();
  const guarda = useGuardaDeSaida();
  const pagina = inicial.pagina!;
  const [salvo, setSalvo] = useState(() => edicaoDe(inicial));
  const [f, setF] = useState(salvo);
  const [tocados, setTocados] = useState<ReadonlySet<string>>(new Set());
  const [tentou, setTentou] = useState(false);
  const [doServidor, setDoServidor] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);
  const [enviando, setEnviando] = useState<"logo" | "capa" | null>(null);
  const mudancas = useMemo(() => contarMudancas(f, salvo), [f, salvo]);
  const pendente = mudancas > 0;
  useEdicaoEmAndamento(ROTULO_DA_EDICAO, {
    pendente,
    salvando,
    ...(pendente
      ? {
          aviso: `${plural(mudancas, "mudança não salva", "mudanças não salvas")} na página de carreiras.`,
        }
      : {}),
  });
  const estadoDoEndereco = useConferirEndereco(cliente, f.slug, salvo.slug);
  const locais = useMemo(() => errosDaEdicao(f), [f]);
  const erros = { ...locais, ...doServidor };
  const mostrar = (campo: string) =>
    tentou || tocados.has(campo) || campo in doServidor
      ? erros[campo]
      : undefined;
  const tocar = (campo: string) =>
    setTocados((t) => (t.has(campo) ? t : new Set(t).add(campo)));

  const mudar = <K extends keyof EdicaoDaPagina>(
    campo: K,
    valor: EdicaoDaPagina[K],
  ) => {
    setF((x) => ({ ...x, [campo]: valor }));
    if (doServidor[campo]) {
      setDoServidor((e) =>
        Object.fromEntries(Object.entries(e).filter(([k]) => k !== campo)),
      );
    }
  };

  const link = linkCompleto(enderecoDaCarreira(pagina.codigo, pagina.slug));
  const atalho = linkCompleto(atalhoDaCarreira(pagina.slug));
  const abrir = (url: string) =>
    window.open(url, "_blank", "noopener,noreferrer");

  const irParaSecao = (secao: SecaoId) =>
    document
      .getElementById(`carreiras-${secao}`)
      ?.scrollIntoView?.({ behavior: "smooth", block: "start" });

  const salvar = useCallback(
    async (depois?: () => void) => {
      if (salvando) return;
      setTentou(true);
      const campos = Object.keys(locais);
      if (campos.length > 0) {
        const primeiro = campos[0]!;
        const secao = SECAO_DO_CAMPO[primeiro];
        if (secao) irParaSecao(secao);
        avisar(
          campos.length === 1
            ? "Falta corrigir 1 campo"
            : `Faltam corrigir ${campos.length} campos`,
          { texto: locais[primeiro]!, tom: "erro" },
        );
        return;
      }
      if (f.slug !== salvo.slug && estadoDoEndereco === "em_uso") {
        irParaSecao("identidade");
        avisar("Escolha outro endereço", {
          texto: "Esse já está em uso.",
          tom: "erro",
        });
        return;
      }
      if (!pendente) {
        avisar("Nada mudou", { texto: "A página já está assim." });
        depois?.();
        return;
      }
      setSalvando(true);
      try {
        const r = await cliente.salvarPaginaDeCarreiras(f);
        setSalvo(f);
        setTocados(new Set());
        setTentou(false);
        const novoLink = linkCompleto(enderecoDaCarreira(r.codigo, r.slug));
        if (r.alterou) {
          avisar("Página atualizada", {
            texto: "As mudanças já aparecem para quem abrir a página.",
            acao: { rotulo: "Abrir página", onClick: () => abrir(novoLink) },
          });
          const nova = await cliente.paginaDeCarreiras().catch(() => null);
          if (nova) onAtualizar(nova);
        } else {
          avisar("Nada mudou", { texto: "A página já está assim." });
        }
        depois?.();
      } catch (e) {
        if (e instanceof ErroDoRecrutamento && e.codigo === "endereco_em_uso") {
          setDoServidor({ slug: textoDoEndereco("em_uso") });
          irParaSecao("identidade");
          avisar("Escolha outro endereço", {
            texto: "Esse já está em uso.",
            tom: "erro",
          });
        } else if (e instanceof ErroDoRecrutamento && e.campos.length > 0) {
          setDoServidor(
            Object.fromEntries(
              e.campos.map((x) => [x.campo, "Confira este campo."]),
            ),
          );
          avisar("Não foi possível salvar", {
            texto: "Confira os campos marcados.",
            tom: "erro",
          });
        } else {
          avisar("Não foi possível salvar", {
            texto: "Nada mudou. Tente de novo em instantes.",
            tom: "erro",
          });
        }
      } finally {
        setSalvando(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [salvando, locais, f, salvo, estadoDoEndereco, pendente, cliente],
  );

  // Ctrl+S (ou ⌘S) salva, como a referência.
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s" && pendente) {
        e.preventDefault();
        void salvar();
      }
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [pendente, salvar]);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(atalho);
      avisar("Link copiado", { texto: atalho.replace(/^https?:\/\//, "") });
    } catch {
      avisar("Não deu para copiar. Selecione o endereço e copie.", {
        tom: "erro",
      });
    }
  }

  const erroDe = (campo: string) =>
    mostrar(campo) ? (
      <span
        id={`carreiras-erro-${campo}`}
        className="recrut__erro"
        role="alert"
      >
        {mostrar(campo)}
      </span>
    ) : null;
  const invalido = (campo: string) =>
    mostrar(campo)
      ? {
          "aria-invalid": true as const,
          "aria-describedby": `carreiras-erro-${campo}`,
        }
      : {};
  const contador = (valor: string, max: number) =>
    tamanho(valor) > max * 0.7 ? (
      <span
        className={tamanho(valor) > max ? "recrut__erro" : "recrut__contador"}
      >
        {tamanho(valor)}/{max}
      </span>
    ) : null;
  const campoDeTexto = (
    campo: "nomeNaPagina" | "frase" | CampoDeLink | "contato",
    max: number,
    extra: Record<string, unknown> = {},
  ) => (
    <div className="recrut__campo">
      <input
        id={`carreiras-${campo}`}
        className="recrut__campo-texto"
        value={f[campo]}
        maxLength={max + 20}
        onChange={(e) => mudar(campo, e.target.value)}
        onBlur={() => tocar(campo)}
        {...invalido(campo)}
        {...extra}
      />
      {erroDe(campo)}
    </div>
  );

  const editada = pagina.atualizadoEm
    ? formatarDiaDoInstante(pagina.atualizadoEm)
    : null;
  const corAtual = HEX.test(f.corMarca) ? f.corMarca : corDeAcao();
  const vagas = ordenarVagasDoEditor(inicial.vagas, f.ordemVagas);
  const ocultas = new Set(f.vagasOcultas);
  const enderecoAtual = f.slug === salvo.slug;
  const erroDoEndereco = mostrar("slug");

  return (
    <div className="recrut recrut-carreiras">
      <header className="recrut__cabecalho recrut-carreiras__topo">
        <div className="recrut-carreiras__topo-textos">
          <div className="recrut-carreiras__topo-titulo">
            <h1 id={RECRUTAMENTO_TITULO_ID} tabIndex={-1}>
              Página de carreiras
            </h1>
            <StatusBadge variant="success">No ar</StatusBadge>
          </div>
          <p className="recrut-carreiras__topo-link">
            <IconeLink tamanho={14} />
            <span className="recrut-carreiras__topo-endereco">
              {atalho.replace(/^https?:\/\//, "")}
            </span>
            <button
              type="button"
              className="recrut__link"
              onClick={() => void copiar()}
            >
              Copiar link
            </button>
            {editada ? (
              <>
                <span aria-hidden="true" className="recrut__mudo">
                  ·
                </span>
                <span className="recrut__mudo">
                  Editada em {editada.slice(0, 5)}
                  {pagina.atualizadoPorNome
                    ? ` por ${pagina.atualizadoPorNome}`
                    : ""}
                </span>
              </>
            ) : null}
          </p>
        </div>
        <Button variant="secondary" onClick={() => abrir(link)}>
          <IconeNovaAba tamanho={16} />
          Abrir página
        </Button>
      </header>

      <PaginaComSecoes
        secoes={SECOES}
        prefixo="carreiras"
        rotulo="Seções da página de carreiras"
      >
        <Secao
          id="identidade"
          titulo="Identidade"
          texto="Como a empresa aparece para quem procura vaga."
        >
          <LinhaDoCadastro
            rotulo="Nome na página"
            paraId="carreiras-nomeNaPagina"
          >
            {campoDeTexto("nomeNaPagina", LIMITES_DO_EDITOR.nomeNaPagina, {
              placeholder: "Nome da empresa",
            })}
          </LinhaDoCadastro>
          <LinhaDoCadastro
            rotulo="Frase curta"
            ajuda="Aparece abaixo do nome."
            paraId="carreiras-frase"
          >
            {campoDeTexto("frase", LIMITES_DO_EDITOR.frase, {
              placeholder: "O que a empresa faz, em poucas palavras",
            })}
            {contador(f.frase, LIMITES_DO_EDITOR.frase)}
          </LinhaDoCadastro>
          <LinhaDoCadastro
            rotulo="Endereço"
            ajuda="Se mudar, o link antigo continua funcionando."
            paraId="carreiras-slug"
          >
            <div className="recrut__campo">
              <CampoDoEndereco
                id="carreiras-slug"
                valor={f.slug}
                onMudar={(v) => mudar("slug", v)}
                onSair={() => {
                  tocar("slug");
                  mudar("slug", f.slug.replace(/-+$/, ""));
                }}
                invalido={
                  Boolean(erroDoEndereco) || estadoDoEndereco === "em_uso"
                }
                descricao="carreiras-erro-slug"
              />
              {erroDoEndereco ? (
                <span
                  id="carreiras-erro-slug"
                  className="recrut__erro"
                  role="alert"
                >
                  {erroDoEndereco}
                </span>
              ) : (
                <span id="carreiras-erro-slug">
                  <SituacaoDoEndereco
                    estado={estadoDoEndereco}
                    atual={enderecoAtual}
                  />
                </span>
              )}
            </div>
          </LinhaDoCadastro>
          <LinhaDoCadastro
            rotulo="Logo"
            ajuda="PNG, JPG ou WebP quadrado, até 2 MB."
            grupo={false}
          >
            <ImagemDaPagina
              cliente={cliente}
              tipo="logo"
              codigo={pagina.codigo}
              existe={pagina.logo}
              versao={pagina.versao}
              nome={f.nomeNaPagina}
              cor={corAtual}
              ocupado={enviando}
              onOcupado={setEnviando}
              onAtualizar={onAtualizar}
            />
          </LinhaDoCadastro>
          <LinhaDoCadastro
            rotulo="Capa"
            ajuda="Sem foto, a capa usa a cor da marca. Ideal: 1600 × 400."
            grupo={false}
          >
            <ImagemDaPagina
              cliente={cliente}
              tipo="capa"
              codigo={pagina.codigo}
              existe={pagina.capa}
              versao={pagina.versao}
              nome={f.nomeNaPagina}
              cor={corAtual}
              ocupado={enviando}
              onOcupado={setEnviando}
              onAtualizar={onAtualizar}
            />
          </LinhaDoCadastro>
          <LinhaDoCadastro
            rotulo="Cor da marca"
            ajuda="Capa, botões e destaques."
            grupo={false}
          >
            <div className="recrut__campo">
              <div
                className="recrut-carreiras__cores"
                role="radiogroup"
                aria-label="Cor da marca"
              >
                {CORES_DA_MARCA.map((cor) => (
                  <button
                    key={cor || "padrao"}
                    type="button"
                    role="radio"
                    aria-checked={f.corMarca.toUpperCase() === cor}
                    aria-label={cor ? `Cor ${cor}` : "Cor padrão do sistema"}
                    title={cor || "Cor padrão do sistema"}
                    className="recrut-carreiras__cor"
                    style={{ backgroundColor: cor || corDeAcao() || undefined }}
                    onClick={() => mudar("corMarca", cor)}
                  >
                    {f.corMarca.toUpperCase() === cor ? (
                      <span aria-hidden="true">✓</span>
                    ) : null}
                  </button>
                ))}
                <span className="cadastro-etapas__com-prefixo recrut-carreiras__hex">
                  <span
                    aria-hidden="true"
                    className="recrut-carreiras__hex-amostra"
                    style={{ backgroundColor: corAtual || undefined }}
                  />
                  <input
                    aria-label="Código da cor"
                    value={f.corMarca}
                    maxLength={7}
                    placeholder="#RRGGBB"
                    autoComplete="off"
                    spellCheck={false}
                    onChange={(e) => {
                      const limpo = e.target.value
                        .replace(/[^0-9a-f]/gi, "")
                        .slice(0, 6)
                        .toUpperCase();
                      mudar("corMarca", limpo ? `#${limpo}` : "");
                    }}
                    onBlur={() => tocar("corMarca")}
                    {...invalido("corMarca")}
                  />
                </span>
              </div>
              {erroDe("corMarca")}
            </div>
          </LinhaDoCadastro>
        </Secao>

        <Secao
          id="sobre"
          titulo="Sobre a empresa"
          texto="Os textos da página. As quebras de linha aparecem para quem lê."
        >
          <LinhaDoCadastro
            rotulo="Sobre a empresa"
            ajuda="O texto principal da página, logo abaixo do nome."
            paraId="carreiras-apresentacao"
          >
            <div className="recrut__campo">
              <textarea
                id="carreiras-apresentacao"
                className="recrut__campo-texto"
                rows={9}
                value={f.apresentacao}
                maxLength={LIMITES_DO_EDITOR.apresentacao + 200}
                placeholder="Quem vocês são, onde estão, como trabalham e o que valorizam."
                onChange={(e) => mudar("apresentacao", e.target.value)}
                onBlur={() => tocar("apresentacao")}
                {...invalido("apresentacao")}
              />
              {contador(f.apresentacao, LIMITES_DO_EDITOR.apresentacao)}
              {erroDe("apresentacao")}
            </div>
          </LinhaDoCadastro>
          <LinhaDoCadastro
            rotulo="Informações adicionais"
            ajuda='Benefícios, processo seletivo e o que mais a pessoa precisa saber. Um item por linha, como "Benefícios: VR e plano de saúde", vira uma grade em "Como trabalhamos".'
            paraId="carreiras-informacoes"
          >
            <div className="recrut__campo">
              <textarea
                id="carreiras-informacoes"
                className="recrut__campo-texto"
                rows={5}
                value={f.informacoes}
                placeholder="Ex.: Benefícios: VR e plano de saúde (um item por linha)"
                onChange={(e) => mudar("informacoes", e.target.value)}
                onBlur={() => tocar("informacoes")}
                {...invalido("informacoes")}
              />
              {erroDe("informacoes")}
            </div>
          </LinhaDoCadastro>
        </Secao>

        <Secao
          id="redes"
          titulo="Site e redes"
          texto="Links que aparecem no topo da página. Deixe em branco o que não usa."
        >
          {REDES.map((r) => (
            <LinhaDoCadastro
              key={r.campo}
              rotulo={r.rotulo}
              paraId={`carreiras-${r.campo}`}
            >
              {campoDeTexto(r.campo, LIMITES_DO_EDITOR.link, {
                type: "url",
                inputMode: "url",
                placeholder: r.exemplo,
              })}
            </LinhaDoCadastro>
          ))}
          <LinhaDoCadastro
            rotulo="Contato para dúvidas"
            ajuda="Aparece no rodapé da página. Opcional."
            paraId="carreiras-contato"
          >
            {campoDeTexto("contato", LIMITES_DO_EDITOR.contato, {
              type: "email",
              inputMode: "email",
              placeholder: "vagas@suaempresa.com.br",
            })}
          </LinhaDoCadastro>
        </Secao>

        <Secao
          id="vagas"
          titulo="Vagas e banco de talentos"
          texto="O que aparece na página e o que acontece com quem se cadastra."
        >
          <LinhaDoCadastro
            rotulo="Vagas na página"
            ajuda="As vagas publicadas entram sozinhas e saem quando você encerra."
            grupo={false}
          >
            {vagas.length === 0 ? (
              <div className="recrut-carreiras__vazio">
                <span>
                  Nenhuma vaga publicada agora. Quando você publicar, ela entra
                  aqui sozinha.
                </span>
                <Button
                  variant="secondary"
                  onClick={() =>
                    guarda.solicitarSaida({
                      executar: () => onNavegar({ tela: "novaVaga" }),
                    })
                  }
                >
                  Criar vaga
                </Button>
              </div>
            ) : (
              <div className="recrut__campo">
                <ul className="recrut-carreiras__vagas">
                  {vagas.map((v) => {
                    const ligada = !ocultas.has(v.id);
                    return (
                      <li key={v.id}>
                        <span className="recrut-carreiras__vaga">
                          <strong data-desligada={ligada ? undefined : "true"}>
                            {v.titulo}
                          </strong>
                          <span className="recrut__mudo">
                            {ligada
                              ? linhaDaVaga(v) || "Sem local definido"
                              : "Fora desta página; o link da vaga continua no ar"}
                          </span>
                        </span>
                        <Interruptor
                          ligado={ligada}
                          rotulo={`Mostrar ${v.titulo} na página`}
                          onMudar={(liga) =>
                            mudar(
                              "vagasOcultas",
                              liga
                                ? f.vagasOcultas.filter((x) => x !== v.id)
                                : [...f.vagasOcultas, v.id].sort(),
                            )
                          }
                        />
                      </li>
                    );
                  })}
                </ul>
                <span className="recrut__mudo">
                  Para tirar uma vaga só desta página, desligue aqui. Ela
                  continua publicada e com o link próprio.
                </span>
              </div>
            )}
          </LinhaDoCadastro>
          <LinhaDoCadastro rotulo="Ordem das vagas" grupo={false}>
            <div
              className="recrut__escolhas"
              role="radiogroup"
              aria-label="Ordem das vagas"
            >
              {ORDENS.map((o) => (
                <button
                  key={o.valor}
                  type="button"
                  role="radio"
                  aria-checked={f.ordemVagas === o.valor}
                  className="recrut__chip recrut-carreiras__ordem"
                  onClick={() => mudar("ordemVagas", o.valor)}
                >
                  {o.rotulo}
                </button>
              ))}
            </div>
          </LinhaDoCadastro>
          <LinhaDoCadastro
            rotulo="Banco de talentos"
            ajuda="Para quem não encontrou uma vaga."
            grupo={false}
          >
            <div className="recrut-carreiras__banco">
              <Interruptor
                ligado={f.bancoAberto}
                rotulo="Mostrar o convite do banco de talentos"
                onMudar={(v) => mudar("bancoAberto", v)}
              />
              <span className="recrut-carreiras__vaga">
                <strong>
                  Mostrar “Não achou sua vaga? Deixe seu currículo”
                </strong>
                <span className="recrut__mudo">
                  A pessoa preenche nome, contato e currículo e entra no banco
                  de talentos da empresa.
                </span>
              </span>
            </div>
          </LinhaDoCadastro>
          <LinhaDoCadastro
            rotulo="Texto do convite"
            ajuda="Aparece no bloco do banco de talentos."
            paraId="carreiras-textoConvite"
          >
            <div
              className="recrut__campo"
              data-desligado={f.bancoAberto ? undefined : "true"}
            >
              <textarea
                id="carreiras-textoConvite"
                className="recrut__campo-texto"
                rows={3}
                value={f.textoConvite}
                maxLength={LIMITES_DO_EDITOR.textoConvite + 40}
                placeholder={CONVITE_PADRAO}
                disabled={!f.bancoAberto}
                onChange={(e) => mudar("textoConvite", e.target.value)}
                onBlur={() => tocar("textoConvite")}
                {...invalido("textoConvite")}
              />
              <span className="recrut-carreiras__convite-pe">
                <span className="recrut__mudo">
                  {f.textoConvite.trim()
                    ? ""
                    : "Em branco, a página usa o texto de exemplo."}
                </span>
                <span
                  className={
                    tamanho(f.textoConvite) > LIMITES_DO_EDITOR.textoConvite
                      ? "recrut__erro"
                      : "recrut__contador"
                  }
                >
                  {tamanho(f.textoConvite)}/{LIMITES_DO_EDITOR.textoConvite}
                </span>
              </span>
              {erroDe("textoConvite")}
            </div>
          </LinhaDoCadastro>
        </Secao>
      </PaginaComSecoes>

      <footer className="pagina-secoes__rodape">
        <p className="recrut__mudo recrut-carreiras__estado" role="status">
          {pendente
            ? plural(mudancas, "mudança não salva", "mudanças não salvas")
            : `Última alteração em ${editada ?? "—"}`}
        </p>
        <Button
          variant="subtle"
          disabled={!pendente || salvando}
          onClick={() => {
            setF(salvo);
            setTocados(new Set());
            setTentou(false);
            setDoServidor({});
            avisar("Mudanças descartadas");
          }}
        >
          Descartar
        </Button>
        <Button
          variant="primary"
          disabled={!pendente || salvando}
          onClick={() => void salvar()}
          aria-busy={salvando}
        >
          {salvando ? "Salvando…" : "Salvar alterações"}
        </Button>
      </footer>
    </div>
  );
}

/** Uma seção do editor (o menu lateral rola até ela). */
function Secao({
  id,
  titulo,
  texto,
  children,
}: {
  readonly id: SecaoId;
  readonly titulo: string;
  readonly texto: string;
  readonly children: ReactNode;
}) {
  return (
    <section
      id={`carreiras-${id}`}
      className="recrut__secao recrut-carreiras__secao"
      aria-labelledby={`carreiras-${id}-titulo`}
    >
      <h2 id={`carreiras-${id}-titulo`} tabIndex={-1}>
        {titulo}
      </h2>
      <p className="recrut__mudo">{texto}</p>
      {children}
    </section>
  );
}

const ACEITAS = "image/png,image/jpeg,image/webp";

/** Logo (quadrado com a inicial, sem logo) ou capa (faixa na cor da marca). */
function ImagemDaPagina({
  cliente,
  tipo,
  codigo,
  existe,
  versao,
  nome,
  cor,
  ocupado,
  onOcupado,
  onAtualizar,
}: {
  readonly cliente: ClienteDoRecrutamento;
  readonly tipo: "logo" | "capa";
  readonly codigo: string;
  readonly existe: boolean;
  readonly versao: string;
  readonly nome: string;
  readonly cor: string;
  readonly ocupado: "logo" | "capa" | null;
  readonly onOcupado: (t: "logo" | "capa" | null) => void;
  readonly onAtualizar: (d: PaginaDoEditor) => void;
}) {
  const avisar = useAvisar();
  const entrada = useRef<HTMLInputElement | null>(null);
  const [erro, setErro] = useState("");
  const rotulo = tipo === "logo" ? "Logo" : "Capa";
  const limite =
    tipo === "logo" ? LIMITES_DO_EDITOR.logoBytes : LIMITES_DO_EDITOR.capaBytes;
  const enviandoEsta = ocupado === tipo;

  async function recarregar() {
    const nova = await cliente.paginaDeCarreiras().catch(() => null);
    if (nova) onAtualizar(nova);
  }

  async function enviar(arquivo: File) {
    setErro("");
    if (arquivo.size > limite) {
      setErro(`O arquivo passa de ${tipo === "logo" ? "2" : "5"} MB.`);
      return;
    }
    onOcupado(tipo);
    try {
      await cliente.trocarImagemDaPagina(tipo, arquivo);
      avisar(`${rotulo} atualizada.`);
      await recarregar();
    } catch (e) {
      const codigoDoErro = e instanceof ErroDoRecrutamento ? e.codigo : null;
      setErro(
        codigoDoErro === "imagem_pequena"
          ? "A imagem é pequena demais."
          : codigoDoErro === "imagem_grande_demais"
            ? "A imagem é grande demais."
            : codigoDoErro === "imagem_invalida"
              ? "Use uma imagem PNG, JPG ou WebP."
              : "Não foi possível enviar a imagem. Tente de novo.",
      );
    } finally {
      onOcupado(null);
    }
  }

  async function remover() {
    setErro("");
    onOcupado(tipo);
    try {
      await cliente.removerImagemDaPagina(tipo);
      avisar(`${rotulo} removida.`);
      await recarregar();
    } catch {
      setErro("Não foi possível remover. Tente de novo.");
    } finally {
      onOcupado(null);
    }
  }

  const input = (
    <input
      ref={entrada}
      type="file"
      accept={ACEITAS}
      hidden
      aria-label={`Escolher a ${rotulo.toLowerCase()}`}
      onChange={(e) => {
        const arq = e.target.files?.[0];
        e.target.value = "";
        if (arq) void enviar(arq);
      }}
    />
  );
  const fundo = { backgroundColor: cor || undefined };
  const falha = erro ? (
    <span className="recrut__erro" role="alert">
      {erro}
    </span>
  ) : null;

  if (tipo === "logo") {
    return (
      <div className="recrut__campo">
        <div className="recrut-carreiras__logo">
          <span className="recrut-carreiras__logo-quadro">
            {existe ? (
              <img
                src={imagemDaPagina(codigo, "logo", versao)}
                alt="Logo atual da página"
              />
            ) : (
              <span className="recrut-carreiras__logo-inicial" style={fundo}>
                {(nome.trim()[0] ?? "E").toUpperCase()}
              </span>
            )}
          </span>
          <span className="recrut-carreiras__logo-texto">
            {enviandoEsta
              ? "Enviando…"
              : existe
                ? "Logo enviada."
                : "Sem logo. A página usa a inicial na cor da marca."}
          </span>
          <span className="recrut__arquivo-campos">
            <Button
              variant="secondary"
              disabled={ocupado !== null}
              onClick={() => entrada.current?.click()}
            >
              <IconeEnviarArquivo tamanho={16} />
              {existe ? "Trocar" : "Enviar logo"}
            </Button>
            {existe ? (
              <Button
                variant="subtle"
                disabled={ocupado !== null}
                onClick={() => void remover()}
              >
                <IconeRemover tamanho={16} />
                Remover
              </Button>
            ) : null}
          </span>
          {input}
        </div>
        {falha}
      </div>
    );
  }
  return (
    <div className="recrut__campo">
      <div className="recrut-carreiras__capa" style={fundo}>
        {existe ? (
          <img
            src={imagemDaPagina(codigo, "capa", versao)}
            alt="Capa atual da página"
          />
        ) : null}
        {enviandoEsta ? (
          <span className="recrut-carreiras__capa-enviando" role="status">
            Enviando…
          </span>
        ) : null}
        <span className="recrut-carreiras__capa-acoes">
          {existe ? (
            <Button
              variant="secondary"
              disabled={ocupado !== null}
              onClick={() => void remover()}
            >
              Remover
            </Button>
          ) : null}
          <Button
            variant="secondary"
            disabled={ocupado !== null}
            onClick={() => entrada.current?.click()}
          >
            <IconeEnviarArquivo tamanho={16} />
            {existe ? "Trocar foto" : "Enviar foto"}
          </Button>
        </span>
        {input}
      </div>
      {falha}
    </div>
  );
}

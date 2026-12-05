/**
 * T231 — R-21 (D-29..D-35): o editor da página de carreiras da empresa. Sem
 * página ainda, a primeira etapa escolhe o endereço (conferido na hora).
 * Com página: marca (nome, frase, cor, logo e capa), conteúdo, links, vagas
 * que aparecem e o convite ao banco de talentos. Textos simples, sem HTML;
 * o servidor confere tudo de novo. Logo e capa gravam na hora; o resto,
 * no Salvar do rodapé (com a guarda de saída enquanto houver mudança).
 */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { EmptyState } from "../../components";
import {
  PaginaComSecoes,
  type SecaoDaPagina,
} from "../../components/PaginaComSecoes";
import { Button, ListaDeEscolha } from "../../ui";
import {
  IconeAparencia,
  IconeCopiar,
  IconeDocumento,
  IconeEnviarArquivo,
  IconeLink,
  IconeMaleta,
  IconeNovaAba,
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
import { dataCurta } from "./regrasDoRecrutamento";
import {
  atalhoDaCarreira,
  enderecoDaCarreira,
  linkCompleto,
  RECRUTAMENTO_TITULO_ID,
  type RotaDeRecrutamento,
} from "./rotasDeRecrutamento";

/** Os limites do editor (iguais aos do servidor). */
export const LIMITES_DO_EDITOR = {
  enderecoMinimo: 3,
  enderecoMaximo: 60,
  nomeNaPagina: 120,
  frase: 160,
  apresentacao: 5000,
  informacoes: 20,
  informacao: 200,
  link: 300,
  contato: 120,
  textoConvite: 300,
  logoBytes: 2 * 1024 * 1024,
  capaBytes: 5 * 1024 * 1024,
} as const;

const ROTULO_DA_EDICAO = "Página de carreiras";

/** A cor de ação do tema atual: o ponto de partida do seletor de cor. */
function corDeAcao(): string {
  const valor = getComputedStyle(document.documentElement)
    .getPropertyValue("--color-action")
    .trim();
  return /^#[0-9a-f]{6}$/i.test(valor) ? valor : "";
}

const SECOES: readonly SecaoDaPagina[] = [
  { id: "endereco", rotulo: "Endereço", Icone: IconeLink },
  { id: "marca", rotulo: "Marca", Icone: IconeAparencia },
  { id: "conteudo", rotulo: "Conteúdo", Icone: IconeDocumento },
  { id: "vagas", rotulo: "Vagas e banco", Icone: IconeMaleta },
];

const ORDENS: readonly { valor: OrdemDaPagina; rotulo: string }[] = [
  { valor: "recentes", rotulo: "Mais recentes primeiro" },
  { valor: "area", rotulo: "Por área" },
  { valor: "cidade", rotulo: "Por cidade" },
];

/** O texto do motivo do endereço recusado (vazio quando está livre). */
export function textoDoEndereco(motivo: MotivoDoEndereco | null): string {
  switch (motivo) {
    case "curto":
      return `Use pelo menos ${LIMITES_DO_EDITOR.enderecoMinimo} caracteres.`;
    case "longo":
      return `Use no máximo ${LIMITES_DO_EDITOR.enderecoMaximo} caracteres.`;
    case "sem_letra":
      return "Inclua pelo menos uma letra.";
    case "invalido":
      return "Só letras minúsculas sem acento, números e hífen (sem hífen no começo ou no fim).";
    case "em_uso":
      return "Este endereço já é usado por outra página.";
    default:
      return "";
  }
}

/** Sugere um endereço válido a partir do que foi digitado. */
export function limparEndereco(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .slice(0, LIMITES_DO_EDITOR.enderecoMaximo);
}

/** O formulário a partir do que o servidor guardou. */
export function edicaoDe(d: PaginaDoEditor): EdicaoDaPagina {
  const p = d.pagina;
  return {
    slug: p?.slug ?? d.sugestao,
    nomeNaPagina: p?.nomeNaPagina ?? "",
    frase: p?.frase ?? "",
    apresentacao: p?.apresentacao ?? "",
    informacoes: (p?.informacoes ?? []).join("\n"),
    corMarca: p?.corMarca ?? "",
    site: p?.site ?? "",
    linkedin: p?.linkedin ?? "",
    instagram: p?.instagram ?? "",
    youtube: p?.youtube ?? "",
    contato: p?.contato ?? "",
    ordemVagas: p?.ordemVagas ?? "recentes",
    bancoAberto: p?.bancoAberto ?? true,
    textoConvite: p?.textoConvite ?? "",
    vagasOcultas: d.vagas.filter((v) => v.ocultaNaCarreira).map((v) => v.id),
  };
}

const MOTIVO_DO_CAMPO: Readonly<Record<string, string>> = {
  obrigatorio: "Preencha este campo.",
  curto: "Muito curto.",
  longo: "Passou do tamanho máximo.",
  muitos: `Use no máximo ${LIMITES_DO_EDITOR.informacoes} linhas.`,
  invalido: "Confira o valor.",
};

const MOTIVO_DO_LINK: Readonly<Record<string, string>> = {
  site: "Use um endereço completo começando com https://.",
  linkedin: "Use um endereço https:// do LinkedIn.",
  instagram: "Use um endereço https:// do Instagram.",
  youtube: "Use um endereço https:// do YouTube.",
  corMarca: "Use o formato #RRGGBB, com 6 dígitos de 0 a 9 e de A a F.",
};

/** Confere o endereço digitado, esperando a pessoa parar (400 ms). */
function useConferirEndereco(
  cliente: ClienteDoRecrutamento,
  slug: string,
  atual: string | null,
) {
  const [estado, setEstado] = useState<{
    slug: string;
    motivo: MotivoDoEndereco | null;
    conferindo: boolean;
  }>({ slug, motivo: null, conferindo: false });
  useEffect(() => {
    if (slug === atual) {
      setEstado({ slug, motivo: null, conferindo: false });
      return;
    }
    let vivo = true;
    setEstado((e) => ({ ...e, conferindo: true }));
    const t = window.setTimeout(() => {
      cliente
        .enderecoDisponivel(slug)
        .then((r) => {
          if (vivo) setEstado({ slug, motivo: r.motivo, conferindo: false });
        })
        .catch(() => {
          if (vivo) setEstado({ slug, motivo: null, conferindo: false });
        });
    }, 400);
    return () => {
      vivo = false;
      window.clearTimeout(t);
    };
  }, [cliente, slug, atual]);
  return estado;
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

  const cabecalho = (
    <div className="recrut__cabecalho">
      <div>
        <h1 id={RECRUTAMENTO_TITULO_ID} tabIndex={-1}>
          Página de carreiras
        </h1>
        <p className="recrut__subtitulo">
          A página pública da empresa, com as vagas abertas e o convite para o
          banco de talentos.
        </p>
      </div>
    </div>
  );

  if (falhou)
    return (
      <div className="recrut">
        {cabecalho}
        <EmptyState
          title="Não foi possível carregar a página"
          description="Confira a conexão e tente de novo."
          action={<Button onClick={carregar}>Tentar de novo</Button>}
        />
      </div>
    );
  if (!d)
    return (
      <div className="recrut">
        {cabecalho}
        <p className="recrut__mudo" role="status">
          Carregando…
        </p>
      </div>
    );
  if (!d.pagina)
    return (
      <div className="recrut">
        {cabecalho}
        <CriarPagina
          cliente={cliente}
          sugestao={d.sugestao}
          onCriada={carregar}
        />
      </div>
    );
  return (
    <Editor
      cliente={cliente}
      inicial={d}
      cabecalho={cabecalho}
      onNavegar={onNavegar}
      onAtualizar={setD}
    />
  );
}

function CriarPagina({
  cliente,
  sugestao,
  onCriada,
}: {
  readonly cliente: ClienteDoRecrutamento;
  readonly sugestao: string;
  readonly onCriada: () => void;
}) {
  const avisar = useAvisar();
  const [slug, setSlug] = useState(sugestao);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const conferido = useConferirEndereco(cliente, slug, null);
  const motivo = conferido.slug === slug ? conferido.motivo : null;

  async function criar() {
    setOcupado(true);
    setErro("");
    try {
      await cliente.criarPaginaDeCarreiras(slug);
      avisar("Página de carreiras criada.", {
        texto: "Agora personalize a marca e os textos.",
      });
      onCriada();
    } catch (e) {
      setErro(
        e instanceof ErroDoRecrutamento && e.codigo === "endereco_em_uso"
          ? textoDoEndereco("em_uso")
          : e instanceof ErroDoRecrutamento && e.campos.length > 0
            ? "Confira o endereço."
            : "Não foi possível criar a página. Tente de novo.",
      );
    } finally {
      setOcupado(false);
    }
  }

  const mensagem = erro || textoDoEndereco(motivo);
  return (
    <section className="recrut__secao" aria-labelledby="carreiras-criar">
      <h2 id="carreiras-criar">Escolha o endereço da página</h2>
      <p className="recrut__mudo">
        É o final do link que as pessoas vão abrir. Dá para trocar depois: o
        endereço antigo continua levando à página.
      </p>
      <label className="recrut__campo">
        <span>Endereço</span>
        <input
          className="recrut__campo-texto"
          value={slug}
          maxLength={LIMITES_DO_EDITOR.enderecoMaximo}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => setSlug(limparEndereco(e.target.value))}
          aria-invalid={mensagem ? true : undefined}
          aria-describedby="carreiras-criar-estado"
        />
        <span
          id="carreiras-criar-estado"
          className={mensagem ? "recrut__erro" : "recrut__mudo"}
          role="status"
        >
          {mensagem ||
            (conferido.conferindo
              ? "Conferindo…"
              : `Link: ${linkCompleto(atalhoDaCarreira(slug))}`)}
        </span>
      </label>
      <div className="recrut__acoes">
        <Button
          variant="primary"
          onClick={() => void criar()}
          disabled={ocupado || conferido.conferindo || motivo !== null}
        >
          Criar página
        </Button>
      </div>
    </section>
  );
}

function Editor({
  cliente,
  inicial,
  cabecalho,
  onNavegar,
  onAtualizar,
}: {
  readonly cliente: ClienteDoRecrutamento;
  readonly inicial: PaginaDoEditor;
  readonly cabecalho: ReactNode;
  readonly onNavegar: (rota: RotaDeRecrutamento) => void;
  readonly onAtualizar: (d: PaginaDoEditor) => void;
}) {
  const avisar = useAvisar();
  const guarda = useGuardaDeSaida();
  const pagina = inicial.pagina!;
  const [salvo, setSalvo] = useState(() => edicaoDe(inicial));
  const [f, setF] = useState(salvo);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);
  const [estado, setEstado] = useState<string | null>(null);
  const [enviando, setEnviando] = useState<"logo" | "capa" | null>(null);
  const pendente = useMemo(
    () => JSON.stringify(f) !== JSON.stringify(salvo),
    [f, salvo],
  );
  useEdicaoEmAndamento(ROTULO_DA_EDICAO, { pendente, salvando });
  const conferido = useConferirEndereco(cliente, f.slug, salvo.slug);
  const motivoDoEndereco = conferido.slug === f.slug ? conferido.motivo : null;

  const mudar = <K extends keyof EdicaoDaPagina>(
    campo: K,
    valor: EdicaoDaPagina[K],
  ) => {
    setF((x) => ({ ...x, [campo]: valor }));
    setEstado(null);
    if (erros[campo]) {
      setErros((e) =>
        Object.fromEntries(Object.entries(e).filter(([k]) => k !== campo)),
      );
    }
  };

  async function salvar() {
    setSalvando(true);
    setErros({});
    setEstado(null);
    try {
      const r = await cliente.salvarPaginaDeCarreiras(f);
      setSalvo(f);
      setEstado(r.alterou ? "Alterações salvas." : "Nada mudou.");
      avisar(r.alterou ? "Página de carreiras salva." : "Nada mudou.");
      if (r.alterou) {
        const nova = await cliente.paginaDeCarreiras().catch(() => null);
        if (nova) onAtualizar(nova);
      }
    } catch (e) {
      if (e instanceof ErroDoRecrutamento && e.codigo === "endereco_em_uso") {
        setErros({ slug: textoDoEndereco("em_uso") });
        setEstado("Confira os campos marcados.");
      } else if (e instanceof ErroDoRecrutamento && e.campos.length > 0) {
        setErros(
          Object.fromEntries(
            e.campos.map((x) => [
              x.campo,
              x.motivo === "invalido" && MOTIVO_DO_LINK[x.campo]
                ? MOTIVO_DO_LINK[x.campo]!
                : (MOTIVO_DO_CAMPO[x.motivo] ?? "Confira o valor."),
            ]),
          ),
        );
        setEstado("Confira os campos marcados.");
      } else {
        setEstado("Não foi possível salvar. Nada mudou; tente de novo.");
      }
    } finally {
      setSalvando(false);
    }
  }

  const link = linkCompleto(enderecoDaCarreira(pagina.codigo, pagina.slug));
  const atalho = linkCompleto(atalhoDaCarreira(pagina.slug));

  async function copiar(texto: string) {
    try {
      await navigator.clipboard.writeText(texto);
      avisar("Link copiado.");
    } catch {
      avisar("Não foi possível copiar o link.", { tom: "erro" });
    }
  }

  const erro = (campo: string) =>
    erros[campo] ? (
      <span
        id={`carreiras-erro-${campo}`}
        className="recrut__erro"
        role="alert"
      >
        {erros[campo]}
      </span>
    ) : null;
  const invalido = (campo: string) =>
    erros[campo]
      ? {
          "aria-invalid": true as const,
          "aria-describedby": `carreiras-erro-${campo}`,
        }
      : {};
  const contador = (valor: string, max: number) => (
    <span className="recrut__contador">
      {[...valor].length}/{max}
    </span>
  );
  const texto = (
    campo:
      | "nomeNaPagina"
      | "frase"
      | "contato"
      | "site"
      | "linkedin"
      | "instagram"
      | "youtube",
    rotulo: string,
    max: number,
    extra: Record<string, unknown> = {},
  ) => (
    <label className="recrut__campo">
      <span>{rotulo}</span>
      <input
        className="recrut__campo-texto"
        value={f[campo]}
        maxLength={max}
        onChange={(e) => mudar(campo, e.target.value)}
        {...invalido(campo)}
        {...extra}
      />
      {erro(campo)}
    </label>
  );

  return (
    <div className="recrut">
      {cabecalho}
      <div className="recrut__acoes">
        <Button
          variant="secondary"
          onClick={() => window.open(link, "_blank", "noopener,noreferrer")}
        >
          <IconeNovaAba tamanho={16} />
          Ver página pública
        </Button>
        <Button variant="secondary" onClick={() => void copiar(atalho)}>
          <IconeCopiar tamanho={16} />
          Copiar link
        </Button>
        <Button
          variant="subtle"
          onClick={() =>
            guarda.solicitarSaida({
              executar: () => onNavegar({ tela: "lista", aba: "abertas" }),
            })
          }
        >
          Voltar às vagas
        </Button>
      </div>

      <PaginaComSecoes
        secoes={SECOES}
        prefixo="carreiras"
        rotulo="Seções da página de carreiras"
      >
        <section
          id="carreiras-endereco"
          className="recrut__secao"
          aria-labelledby="carreiras-endereco-titulo"
        >
          <h2 id="carreiras-endereco-titulo" tabIndex={-1}>
            Endereço
          </h2>
          <p className="recrut__mudo">
            Ao trocar, o endereço antigo continua levando à página.
          </p>
          <label className="recrut__campo">
            <span>Endereço da página</span>
            <input
              className="recrut__campo-texto"
              value={f.slug}
              maxLength={LIMITES_DO_EDITOR.enderecoMaximo}
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => mudar("slug", limparEndereco(e.target.value))}
              aria-invalid={erros.slug || motivoDoEndereco ? true : undefined}
              aria-describedby="carreiras-endereco-estado"
            />
            <span
              id="carreiras-endereco-estado"
              className={
                erros.slug || motivoDoEndereco ? "recrut__erro" : "recrut__mudo"
              }
              role="status"
            >
              {erros.slug ||
                textoDoEndereco(motivoDoEndereco) ||
                (conferido.conferindo
                  ? "Conferindo…"
                  : `Link: ${linkCompleto(atalhoDaCarreira(f.slug))}`)}
            </span>
          </label>
        </section>

        <section
          id="carreiras-marca"
          className="recrut__secao"
          aria-labelledby="carreiras-marca-titulo"
        >
          <h2 id="carreiras-marca-titulo" tabIndex={-1}>
            Marca
          </h2>
          <p className="recrut__mudo">
            Sem nome próprio, a página usa o nome da empresa. Sem cor, o padrão
            do sistema.
          </p>
          <div className="recrut__grade-2">
            {texto(
              "nomeNaPagina",
              "Nome na página",
              LIMITES_DO_EDITOR.nomeNaPagina,
            )}
            {texto("frase", "Frase de destaque", LIMITES_DO_EDITOR.frase, {
              placeholder: "Ex.: Venha crescer com a gente",
            })}
          </div>
          <label className="recrut__campo">
            <span>Cor da marca</span>
            <span className="recrut__arquivo-campos">
              <input
                type="color"
                aria-label="Escolher a cor"
                value={
                  /^#[0-9a-f]{6}$/i.test(f.corMarca) ? f.corMarca : corDeAcao()
                }
                onChange={(e) =>
                  mudar("corMarca", e.target.value.toUpperCase())
                }
              />
              <input
                className="recrut__campo-texto"
                value={f.corMarca}
                maxLength={7}
                placeholder="#RRGGBB"
                autoComplete="off"
                spellCheck={false}
                onChange={(e) => mudar("corMarca", e.target.value.trim())}
                {...invalido("corMarca")}
              />
              {f.corMarca ? (
                <Button variant="subtle" onClick={() => mudar("corMarca", "")}>
                  Usar a cor padrão
                </Button>
              ) : null}
            </span>
            {erro("corMarca")}
          </label>
          <div className="recrut__grade-2">
            <ImagemDaPagina
              cliente={cliente}
              tipo="logo"
              codigo={pagina.codigo}
              existe={pagina.logo}
              versao={pagina.versao}
              ocupado={enviando}
              onOcupado={setEnviando}
              onAtualizar={onAtualizar}
            />
            <ImagemDaPagina
              cliente={cliente}
              tipo="capa"
              codigo={pagina.codigo}
              existe={pagina.capa}
              versao={pagina.versao}
              ocupado={enviando}
              onOcupado={setEnviando}
              onAtualizar={onAtualizar}
            />
          </div>
        </section>

        <section
          id="carreiras-conteudo"
          className="recrut__secao"
          aria-labelledby="carreiras-conteudo-titulo"
        >
          <h2 id="carreiras-conteudo-titulo" tabIndex={-1}>
            Conteúdo
          </h2>
          <p className="recrut__mudo">
            Texto simples: as quebras de linha aparecem na página.
          </p>
          <label className="recrut__campo">
            <span>Sobre a empresa</span>
            <textarea
              className="recrut__campo-texto"
              rows={6}
              value={f.apresentacao}
              maxLength={LIMITES_DO_EDITOR.apresentacao}
              onChange={(e) => mudar("apresentacao", e.target.value)}
              {...invalido("apresentacao")}
            />
            {contador(f.apresentacao, LIMITES_DO_EDITOR.apresentacao)}
            {erro("apresentacao")}
          </label>
          <label className="recrut__campo">
            <span>Por que trabalhar aqui (uma por linha)</span>
            <textarea
              className="recrut__campo-texto"
              rows={5}
              value={f.informacoes}
              placeholder={"Ex.: Plano de saúde\nHorário flexível"}
              onChange={(e) => mudar("informacoes", e.target.value)}
              {...invalido("informacoes")}
            />
            <span className="recrut__contador">
              {plural(
                f.informacoes.split("\n").filter((l) => l.trim()).length,
                "linha",
                "linhas",
              )}{" "}
              de até {LIMITES_DO_EDITOR.informacoes}
            </span>
            {erro("informacoes")}
          </label>
          {texto("contato", "Contato do RH", LIMITES_DO_EDITOR.contato, {
            placeholder: "Ex.: Fale com o RH pelo e-mail informado na vaga",
          })}
          <div className="recrut__grade-2">
            {texto("site", "Site", LIMITES_DO_EDITOR.link, {
              type: "url",
              placeholder: "https://",
            })}
            {texto("linkedin", "LinkedIn", LIMITES_DO_EDITOR.link, {
              type: "url",
              placeholder: "https://",
            })}
            {texto("instagram", "Instagram", LIMITES_DO_EDITOR.link, {
              type: "url",
              placeholder: "https://",
            })}
            {texto("youtube", "YouTube", LIMITES_DO_EDITOR.link, {
              type: "url",
              placeholder: "https://",
            })}
          </div>
        </section>

        <section
          id="carreiras-vagas"
          className="recrut__secao"
          aria-labelledby="carreiras-vagas-titulo"
        >
          <h2 id="carreiras-vagas-titulo" tabIndex={-1}>
            Vagas e banco de talentos
          </h2>
          <label className="recrut__campo">
            <span>Ordem das vagas</span>
            <ListaDeEscolha
              aria-label="Ordem das vagas"
              opcoes={ORDENS}
              valor={f.ordemVagas}
              onMudar={(v) => mudar("ordemVagas", v as OrdemDaPagina)}
            />
          </label>
          {inicial.vagas.length === 0 ? (
            <p className="recrut__mudo">Nenhuma vaga aberta agora.</p>
          ) : (
            <fieldset className="recrut__campo">
              <legend>Vagas que aparecem na página</legend>
              {inicial.vagas.map((v) => (
                <label key={v.id} className="recrut__arquivo-campos">
                  <input
                    type="checkbox"
                    checked={!f.vagasOcultas.includes(v.id)}
                    onChange={(e) =>
                      mudar(
                        "vagasOcultas",
                        e.target.checked
                          ? f.vagasOcultas.filter((x) => x !== v.id)
                          : [...f.vagasOcultas, v.id],
                      )
                    }
                  />
                  <span>
                    {v.titulo}
                    <span className="recrut__mudo">
                      {[
                        [v.cidade, v.uf].filter(Boolean).join(" – "),
                        v.publicadaEm
                          ? `publicada em ${dataCurta(v.publicadaEm)}`
                          : "",
                      ]
                        .filter(Boolean)
                        .map((t) => ` · ${t}`)
                        .join("")}
                    </span>
                  </span>
                </label>
              ))}
              <span className="recrut__mudo">
                A vaga desmarcada continua aberta e com o link próprio; só sai
                da lista desta página.
              </span>
            </fieldset>
          )}
          <label className="recrut__arquivo-campos">
            <input
              type="checkbox"
              checked={f.bancoAberto}
              onChange={(e) => mudar("bancoAberto", e.target.checked)}
            />
            <span>Aceitar cadastros no banco de talentos</span>
          </label>
          {f.bancoAberto ? (
            <label className="recrut__campo">
              <span>Texto do convite</span>
              <textarea
                className="recrut__campo-texto"
                rows={3}
                value={f.textoConvite}
                maxLength={LIMITES_DO_EDITOR.textoConvite}
                placeholder="Sem texto próprio, a página usa um convite padrão."
                onChange={(e) => mudar("textoConvite", e.target.value)}
                {...invalido("textoConvite")}
              />
              {contador(f.textoConvite, LIMITES_DO_EDITOR.textoConvite)}
              {erro("textoConvite")}
            </label>
          ) : null}
        </section>
      </PaginaComSecoes>

      <footer className="pagina-secoes__rodape">
        <p className="recrut__mudo" role="status">
          {estado ?? (pendente ? "Alterações não salvas." : "Tudo salvo.")}
        </p>
        <Button
          variant="subtle"
          disabled={!pendente || salvando}
          onClick={() => {
            setF(salvo);
            setErros({});
            setEstado(null);
          }}
        >
          Descartar
        </Button>
        <Button
          variant="primary"
          disabled={
            !pendente ||
            salvando ||
            conferido.conferindo ||
            motivoDoEndereco !== null
          }
          onClick={() => void salvar()}
        >
          Salvar página
        </Button>
      </footer>
    </div>
  );
}

const ACEITAS = "image/png,image/jpeg,image/webp";

function ImagemDaPagina({
  cliente,
  tipo,
  codigo,
  existe,
  versao,
  ocupado,
  onOcupado,
  onAtualizar,
}: {
  readonly cliente: ClienteDoRecrutamento;
  readonly tipo: "logo" | "capa";
  readonly codigo: string;
  readonly existe: boolean;
  readonly versao: string;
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
  const ajuda =
    tipo === "logo"
      ? "PNG, JPG ou WebP, até 2 MB. Fica com até 512 px."
      : "PNG, JPG ou WebP, até 5 MB, com pelo menos 400 px de largura. Fica com 1600 × 400 px (recorte central).";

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

  return (
    <div className="recrut__campo">
      <span>{rotulo}</span>
      {existe ? (
        <img
          className="recrut__imagem-da-pagina"
          src={imagemDaPagina(codigo, tipo, versao)}
          alt={`${rotulo} atual da página`}
        />
      ) : (
        <span className="recrut__mudo">Sem {rotulo.toLowerCase()}.</span>
      )}
      <span className="recrut__mudo">{ajuda}</span>
      <input
        ref={entrada}
        type="file"
        accept={ACEITAS}
        hidden
        onChange={(e) => {
          const arq = e.target.files?.[0];
          e.target.value = "";
          if (arq) void enviar(arq);
        }}
      />
      <span className="recrut__arquivo-campos">
        <Button
          variant="secondary"
          disabled={ocupado !== null}
          onClick={() => entrada.current?.click()}
        >
          <IconeEnviarArquivo tamanho={16} />
          {existe
            ? `Trocar ${rotulo.toLowerCase()}`
            : `Enviar ${rotulo.toLowerCase()}`}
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
      {erro ? (
        <span className="recrut__erro" role="alert">
          {erro}
        </span>
      ) : null}
    </div>
  );
}

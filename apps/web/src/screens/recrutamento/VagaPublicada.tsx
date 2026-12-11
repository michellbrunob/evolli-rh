/**
 * T229 — R-10: a vaga acabou de ser publicada. O link próprio (copiar),
 * compartilhar direto pelos links padrão das redes e do e-mail e textos
 * prontos montados só com os dados da vaga (sem IA).
 *
 * T231 — D-40: o QR Code da vaga, com a imagem (PNG) e o cartaz (PDF).
 *
 * T232 — pente fino contra a referência: abertura centrada ("Vaga
 * publicada" ou "Vaga salva"); cartão do link com "Copiar link" que vira
 * "Link copiado" e os 4 destinos com a dica; QR Code (Copiar imagem, Baixar
 * PNG, Cartaz A4) e o texto lado a lado; rodapé "Próximo passo". Sem link,
 * cada parte diz por quê (antes ficava carregando).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { EmptyState } from "../../components";
import { Button } from "../../ui";
import {
  IconeAvancar,
  IconeComentario,
  IconeCopiar,
  IconeEmail,
  IconeEnviar,
  IconeEquipe,
  IconeLink,
  IconeSucesso,
  IconeVisto,
} from "../../ui/icones";
import { QrCodeComAcoes } from "./QrCodeDaVaga";
import {
  ErroDoRecrutamento,
  type ClienteDoRecrutamento,
  type DetalheDaVaga,
} from "../../api/recrutamentoClient";
import { useAvisar } from "../pesquisas/avisos";
import {
  detalhesDoCartaz,
  ESTILOS,
  textoDeDivulgacao,
  type EstiloDoTexto,
} from "./regrasDoRecrutamento";
import {
  enderecoDaVaga,
  linkCompleto,
  RECRUTAMENTO_TITULO_ID,
  type RotaDeRecrutamento,
} from "./rotasDeRecrutamento";
import "./RecrutamentoVagas.css";
import { Esqueleto } from "../../ui/movimento";

/** Quanto tempo o botão fica em "Link copiado". */
export const TEMPO_DO_COPIADO_MS = 1800;

export function VagaPublicada({
  cliente,
  vagaId,
  empresaNome,
  onNavegar,
}: {
  readonly cliente: ClienteDoRecrutamento;
  readonly vagaId: string;
  readonly empresaNome: string;
  readonly onNavegar: (rota: RotaDeRecrutamento) => void;
}) {
  const avisar = useAvisar();
  const [d, setD] = useState<DetalheDaVaga | null>(null);
  const [falha, setFalha] = useState<"nao_encontrada" | "erro" | null>(null);
  const [estilo, setEstilo] = useState<EstiloDoTexto>("curto");
  // R-121 — "Gerar outro" passa ao modelo seguinte do estilo.
  const [modelo, setModelo] = useState(0);
  const [copiado, setCopiado] = useState(false);
  const relogio = useRef<number | null>(null);
  const carregar = () => {
    setFalha(null);
    cliente
      .vaga(vagaId)
      .then(setD)
      .catch((e) =>
        setFalha(
          e instanceof ErroDoRecrutamento && e.status === 404
            ? "nao_encontrada"
            : "erro",
        ),
      );
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(carregar, [cliente, vagaId]);
  useEffect(
    () => () => {
      if (relogio.current !== null) window.clearTimeout(relogio.current);
    },
    [],
  );

  const link = useMemo(() => {
    if (!d?.carreiras || !d.vaga.codigo || !d.vaga.slug) return null;
    return linkCompleto(
      enderecoDaVaga(d.carreiras.slug, d.vaga.codigo, d.vaga.slug),
    );
  }, [d]);
  const texto = useMemo(() => {
    if (!d || !link) return "";
    const v = d.vaga;
    return textoDeDivulgacao(
      {
        titulo: v.titulo,
        empresa: empresaNome,
        modeloTrabalho: v.modeloTrabalho,
        modeloTrabalhoOutro: v.modeloTrabalhoOutro,
        cidade: v.cidade,
        uf: v.uf,
        regime: v.regime,
        regimeOutro: v.regimeOutro,
        salarioMinimo: v.salarioMinimo,
        salarioMaximo: v.salarioMaximo,
        mostrarSalario: v.mostrarSalario,
        link,
      },
      estilo,
      "whatsapp",
      modelo,
    );
  }, [d, link, estilo, modelo, empresaNome]);

  async function copiarLink(valor: string) {
    try {
      await navigator.clipboard.writeText(valor);
      setCopiado(true);
      if (relogio.current !== null) window.clearTimeout(relogio.current);
      relogio.current = window.setTimeout(
        () => setCopiado(false),
        TEMPO_DO_COPIADO_MS,
      );
    } catch {
      avisar("O link não foi copiado. Selecione o endereço e copie.", {
        tom: "erro",
      });
    }
  }

  async function copiarTexto() {
    try {
      await navigator.clipboard.writeText(texto);
      avisar("Texto copiado. É só colar no WhatsApp ou na rede.");
    } catch {
      avisar("O texto não foi copiado. Selecione o texto e copie.", {
        tom: "erro",
      });
    }
  }

  const titulo = (texto: string, oculto = false) => (
    <h1
      id={RECRUTAMENTO_TITULO_ID}
      tabIndex={-1}
      {...(oculto ? { className: "recrut__so-leitor" } : {})}
    >
      {texto}
    </h1>
  );

  if (falha === "nao_encontrada") {
    return (
      <div className="recrut">
        {titulo("Vaga publicada", true)}
        <div className="recrut__cartao">
          <EmptyState
            icon={<IconeLink tamanho={26} />}
            title="Não encontramos esta vaga"
            description="Abra a vaga pela lista para copiar o link e divulgar."
            action={
              <Button
                variant="secondary"
                onClick={() => onNavegar({ tela: "lista", aba: "abertas" })}
              >
                Ir para as vagas
              </Button>
            }
          />
        </div>
      </div>
    );
  }
  if (falha === "erro") {
    return (
      <div className="recrut">
        {titulo("Vaga publicada", true)}
        <div className="recrut__cartao">
          <EmptyState
            title="Não foi possível carregar a vaga"
            description="Pode ser a conexão. A vaga continua salva."
            action={
              <Button variant="secondary" onClick={carregar}>
                Tentar de novo
              </Button>
            }
          />
        </div>
      </div>
    );
  }
  if (!d) {
    return (
      <div className="recrut" aria-busy="true">
        {titulo("Vaga publicada", true)}
        <Esqueleto anunciar={false} rotulo="Carregando…" linhas={3} compacto />
      </div>
    );
  }

  const publicada = d.vaga.situacao === "publicada";
  const destinos = link
    ? [
        {
          nome: "LinkedIn",
          dica: "Post ou mensagem",
          icone: <IconeEnviar tamanho={18} />,
          href: `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(link)}`,
        },
        {
          nome: "WhatsApp",
          dica: "Conversa ou grupo",
          icone: <IconeComentario tamanho={18} />,
          href: `https://wa.me/?text=${encodeURIComponent(texto)}`,
        },
        {
          nome: "Facebook",
          dica: "Página ou grupo",
          icone: <IconeEnviar tamanho={18} />,
          href: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(link)}`,
        },
        {
          nome: "E-mail",
          dica: "Abre seu e-mail",
          icone: <IconeEmail tamanho={18} />,
          href: `mailto:?subject=${encodeURIComponent(`Vaga: ${d.vaga.titulo}`)}&body=${encodeURIComponent(
            `Estamos contratando: ${d.vaga.titulo} – ${empresaNome}.\n\nCandidate-se: ${link}`,
          )}`,
        },
      ]
    : [];

  return (
    <div className="recrut recrut-vagas__publicada">
      <div className="recrut-vagas__abertura">
        <span className="recrut-vagas__selo-sucesso" aria-hidden="true">
          <IconeSucesso tamanho={28} />
        </span>
        {titulo(publicada ? "Vaga publicada" : "Vaga salva")}
        <p className="recrut__subtitulo">
          {publicada
            ? `${d.vaga.titulo} já está recebendo candidatos. Agora é divulgar.`
            : `${d.vaga.titulo} não está publicada, então o link ainda não recebe candidatos.`}
        </p>
      </div>

      <Cartao
        id="publicada-link"
        titulo="Link da vaga"
        descricao="É por ele que os candidatos chegam. Copie e compartilhe onde o seu público está."
      >
        {link ? (
          <>
            <div className="recrut-vagas__link">
              <label className="recrut-vagas__link-caixa">
                <IconeLink tamanho={18} />
                <span className="recrut__so-leitor">Link da vaga</span>
                <input
                  readOnly
                  value={link}
                  onFocus={(e) => e.currentTarget.select()}
                />
              </label>
              <Button variant="primary" onClick={() => void copiarLink(link)}>
                {copiado ? (
                  <IconeVisto tamanho={16} />
                ) : (
                  <IconeCopiar tamanho={16} />
                )}
                {copiado ? "Link copiado" : "Copiar link"}
              </Button>
            </div>
            <div
              className="recrut-vagas__compartilhar"
              role="group"
              aria-labelledby="publicada-compartilhar"
            >
              <span id="publicada-compartilhar" className="recrut__mudo">
                Compartilhar direto
              </span>
              <div className="recrut-vagas__destinos-redes">
                {destinos.map((x) => (
                  <a
                    key={x.nome}
                    className="recrut-vagas__destino"
                    href={x.href}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <span
                      className="recrut-vagas__destino-icone"
                      aria-hidden="true"
                    >
                      {x.icone}
                    </span>
                    <span className="recrut-vagas__duas-linhas">
                      <strong>{x.nome}</strong>{" "}
                      <span className="recrut__mudo">{x.dica}</span>
                    </span>
                    <span className="recrut__so-leitor">
                      {" "}
                      (abre em outra aba)
                    </span>
                  </a>
                ))}
              </div>
            </div>
          </>
        ) : (
          <p className="recrut__mudo">
            A vaga ainda não tem link. Ele é criado ao publicar, com a página de
            carreiras da empresa.
          </p>
        )}
      </Cartao>

      <div className="recrut-vagas__publicada-grade">
        <Cartao
          id="publicada-qr"
          titulo="QR Code da vaga"
          descricao="Para mural, recepção, panfleto ou vitrine."
        >
          {link ? (
            <QrCodeComAcoes
              vaga={{
                titulo: d.vaga.titulo,
                detalhes: detalhesDoCartaz(d.vaga),
                link,
                empresa: empresaNome,
                cor: null,
              }}
            />
          ) : (
            <p className="recrut__mudo">
              O QR Code aparece quando a vaga tiver link.
            </p>
          )}
        </Cartao>

        <Cartao
          id="publicada-texto"
          titulo="Texto para WhatsApp e redes"
          descricao="Curto e organizado, com o link da vaga no final."
        >
          {link ? (
            <>
              <div
                className="recrut__escolhas"
                role="group"
                aria-label="Estilo do texto"
              >
                <span className="recrut__mudo">Estilo</span>
                {(Object.keys(ESTILOS) as EstiloDoTexto[]).map((e) => (
                  <button
                    key={e}
                    type="button"
                    className="recrut__chip"
                    aria-pressed={estilo === e}
                    onClick={() => {
                      setEstilo(e);
                      setModelo(0);
                    }}
                  >
                    {ESTILOS[e]}
                  </button>
                ))}
              </div>
              <textarea
                className="recrut__texto-pronto"
                readOnly
                value={texto}
                aria-label="Texto pronto"
                rows={8}
              />
              <span className="recrut__contador">
                {[...texto].length} caracteres · o link da vaga vai sempre no
                final
              </span>
              <div className="recrut__acoes">
                <Button variant="primary" onClick={() => void copiarTexto()}>
                  <IconeCopiar tamanho={16} />
                  Copiar texto
                </Button>
                <Button
                  variant="secondary"
                  onClick={() =>
                    window.open(
                      `https://wa.me/?text=${encodeURIComponent(texto)}`,
                      "_blank",
                      "noopener,noreferrer",
                    )
                  }
                >
                  Abrir no WhatsApp
                </Button>
                <Button
                  variant="subtle"
                  className="recrut__empurrar"
                  onClick={() => setModelo((m) => m + 1)}
                >
                  Gerar outro
                </Button>
              </div>
            </>
          ) : (
            <p className="recrut__mudo">
              O texto aparece quando a vaga tiver link.
            </p>
          )}
        </Cartao>
      </div>

      <div className="recrut-vagas__proximo">
        <span className="recrut-vagas__vaga-icone" aria-hidden="true">
          <IconeEquipe tamanho={20} />
        </span>
        <span className="recrut-vagas__duas-linhas">
          <strong>Próximo passo: acompanhar os candidatos</strong>
          <span className="recrut__mudo">
            Quem se candidatar entra na etapa Inscritos do quadro da vaga.
          </span>
        </span>
        <div className="recrut__acoes">
          <Button
            variant="secondary"
            onClick={() => onNavegar({ tela: "novaVaga" })}
          >
            Criar outra vaga
          </Button>
          <Button
            variant="primary"
            onClick={() =>
              onNavegar({
                tela: "vaga",
                vagaId,
                aba: "candidatos",
                vista: "quadro",
              })
            }
          >
            Ir para a vaga
            <IconeAvancar tamanho={16} />
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Um cartão da tela: título, descrição e o conteúdo. */
function Cartao({
  id,
  titulo,
  descricao,
  children,
}: {
  readonly id: string;
  readonly titulo: string;
  readonly descricao: string;
  readonly children: ReactNode;
}) {
  return (
    <section
      className="recrut__secao recrut-vagas__cartao"
      aria-labelledby={id}
    >
      <div>
        <h2 id={id}>{titulo}</h2>
        <p className="recrut__mudo">{descricao}</p>
      </div>
      {children}
    </section>
  );
}

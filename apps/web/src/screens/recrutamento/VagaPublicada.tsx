/**
 * T229 — R-10: a vaga acabou de ser publicada. O link próprio (copiar),
 * compartilhar direto pelos links padrão das redes e do e-mail e textos
 * prontos montados só com os dados da vaga (sem IA).
 *
 * T231 — D-40: o QR Code da vaga, com a imagem (PNG) e o cartaz (PDF).
 */
import { useEffect, useMemo, useState } from "react";
import { EmptyState } from "../../components";
import { Button } from "../../ui";
import { IconeCopiar, IconeQrCode, IconeSucesso } from "../../ui/icones";
import { DesenhoDoQr, JanelaDoQrCode } from "./QrCodeDaVaga";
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
  const [qr, setQr] = useState(false);
  useEffect(() => {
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
  }, [cliente, vagaId]);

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

  async function copiar(valor: string, ok: string) {
    try {
      await navigator.clipboard.writeText(valor);
      avisar(ok);
    } catch {
      avisar(
        "Não foi possível copiar. Selecione o texto e copie manualmente.",
        { tom: "erro" },
      );
    }
  }

  if (
    falha === "nao_encontrada" ||
    (d && d.vaga.situacao === "rascunho" && !link)
  ) {
    return (
      <div className="recrut">
        <h1
          id={RECRUTAMENTO_TITULO_ID}
          tabIndex={-1}
          className="recrut__so-leitor"
        >
          Vaga publicada
        </h1>
        <EmptyState
          title="Não encontramos esta vaga publicada"
          description="Abra a vaga pela lista para copiar o link e divulgar."
          action={
            <Button
              onClick={() => onNavegar({ tela: "lista", aba: "abertas" })}
            >
              Ir para as vagas
            </Button>
          }
        />
      </div>
    );
  }
  if (falha === "erro") {
    return (
      <div className="recrut">
        <h1 id={RECRUTAMENTO_TITULO_ID} tabIndex={-1}>
          Vaga publicada
        </h1>
        <p className="recrut__erro" role="alert">
          Não foi possível carregar a vaga. Recarregue a página.
        </p>
      </div>
    );
  }
  if (!d || !link) {
    return (
      <div className="recrut" aria-busy="true">
        <h1 id={RECRUTAMENTO_TITULO_ID} tabIndex={-1}>
          Vaga publicada
        </h1>
        <p className="recrut__mudo">Carregando…</p>
      </div>
    );
  }

  const assunto = encodeURIComponent(`Vaga: ${d.vaga.titulo}`);
  const corpo = encodeURIComponent(
    `${d.vaga.titulo} – ${empresaNome}\n\nCandidate-se: ${link}`,
  );
  const destinos = [
    {
      nome: "LinkedIn",
      dica: "Post ou mensagem",
      href: `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(link)}`,
    },
    {
      nome: "WhatsApp",
      dica: "Conversa ou grupo",
      href: `https://wa.me/?text=${encodeURIComponent(texto)}`,
    },
    {
      nome: "Facebook",
      dica: "Página ou grupo",
      href: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(link)}`,
    },
    {
      nome: "E-mail",
      dica: "Abre seu e-mail",
      href: `mailto:?subject=${assunto}&body=${corpo}`,
    },
  ];

  return (
    <div className="recrut" style={{ maxWidth: 820 }}>
      <div>
        <IconeSucesso tamanho={32} />
        <h1
          id={RECRUTAMENTO_TITULO_ID}
          tabIndex={-1}
          style={{ margin: "var(--space-xs) 0 0" }}
        >
          Vaga publicada
        </h1>
        <p className="recrut__subtitulo">
          {d.vaga.titulo} já está recebendo candidatos. Agora é divulgar.
        </p>
      </div>

      <section className="recrut__secao" aria-labelledby="publicada-link">
        <h2 id="publicada-link">Link da vaga</h2>
        <p className="recrut__mudo" style={{ margin: 0 }}>
          É por ele que os candidatos chegam. Copie e compartilhe onde seu
          público está.
        </p>
        <div className="recrut__copiar">
          <input
            readOnly
            value={link}
            aria-label="Link da vaga"
            onFocus={(e) => e.currentTarget.select()}
          />
          <Button
            variant="primary"
            onClick={() => void copiar(link, "Link copiado")}
          >
            <IconeCopiar tamanho={16} />
            Copiar link
          </Button>
        </div>
        <h3 style={{ margin: 0, fontSize: "var(--text-ui)" }}>
          Compartilhar direto
        </h3>
        <div className="recrut__escolhas">
          {destinos.map((x) => (
            <a
              key={x.nome}
              className="recrut__chip"
              href={x.href}
              target="_blank"
              rel="noopener noreferrer"
              title={x.dica}
            >
              {x.nome}
              <span className="recrut__so-leitor">
                {" "}
                ({x.dica}, abre em outra aba)
              </span>
            </a>
          ))}
        </div>
      </section>

      <section className="recrut__secao" aria-labelledby="publicada-qr">
        <h2 id="publicada-qr">QR Code</h2>
        <p className="recrut__mudo">
          Para murais, eventos e materiais impressos: a câmera do celular abre a
          vaga.
        </p>
        <div className="recrut__qr">
          <DesenhoDoQr
            texto={link}
            rotulo={`QR Code da vaga ${d.vaga.titulo}`}
          />
          <Button variant="secondary" onClick={() => setQr(true)}>
            <IconeQrCode tamanho={16} />
            Baixar imagem ou cartaz
          </Button>
        </div>
        <JanelaDoQrCode
          vaga={
            qr
              ? {
                  titulo: d.vaga.titulo,
                  detalhes: detalhesDoCartaz(d.vaga),
                  link,
                  empresa: empresaNome,
                  cor: null,
                }
              : null
          }
          onFechar={() => setQr(false)}
        />
      </section>

      <section className="recrut__secao" aria-labelledby="publicada-texto">
        <h2 id="publicada-texto">Texto para WhatsApp e redes</h2>
        <p className="recrut__mudo" style={{ margin: 0 }}>
          Curto e organizado, com o link da vaga no final.
        </p>
        <div
          className="recrut__escolhas"
          role="group"
          aria-label="Estilo do texto"
        >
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
          rows={6}
        />
        <span className="recrut__contador">
          {[...texto].length} caracteres · o link da vaga vai sempre no final
        </span>
        <div className="recrut__acoes">
          <Button
            variant="secondary"
            onClick={() => void copiar(texto, "Texto copiado")}
          >
            Copiar texto
          </Button>
          <a
            className="recrut__chip"
            href={`https://wa.me/?text=${encodeURIComponent(texto)}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            Abrir no WhatsApp
          </a>
          <Button variant="subtle" onClick={() => setModelo((m) => m + 1)}>
            Gerar outro
          </Button>
        </div>
      </section>

      <div className="recrut__aviso-rascunho">
        <span>Próximo passo: acompanhar os candidatos.</span>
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
          </Button>
        </div>
      </div>
    </div>
  );
}

/**
 * T216 — o fim dos assistentes: cartão centrado com o visto, "Pesquisa
 * criada e ativa" e o link (copiar e abrir em outra aba); abaixo dele, fora
 * do cartão, as três próximas ações (título em até duas linhas, seta à
 * direita) e, no rodapé fixo, "Concluir" à direita. Também o campo do link,
 * usado nos resultados.
 */
import { useEffect, useState } from "react";
import type { PesquisaDetalhe } from "../../api/pesquisasClient";
import { Button, StatusBadge } from "../../components";
import {
  IconeAvancar,
  IconeEnviar,
  IconeEditar,
  IconeModelo,
  IconeNovaAba,
  IconeStatus,
  IconeSucesso,
} from "../../ui/icones";
import { AvisoNaoIdentificaveis } from "./AvisoNaoIdentificaveis";
import { GarantirAvisos, useAvisar } from "./avisos";
import {
  copiarLink,
  enderecoDoLink,
  textoDoEnvioPorEmail,
} from "./textosDasPesquisas";
import { enviarConvitesDaPesquisa } from "../../api/pesquisasClient";

/**
 * T221 — R-09: o convite por e-mail logo depois de criar (o lembrete fica
 * em Acompanhar respostas › Enviar por e-mail).
 */
interface PropsDoConvite {
  readonly pesquisaId: string;
  readonly enviar?: typeof enviarConvitesDaPesquisa;
}

/** T247 (AJ-24): o resultado do envio vai para o aviso flutuante. */
export function ConvitePorEmail(props: PropsDoConvite) {
  return (
    <GarantirAvisos>
      <BotaoDoConvite {...props} />
    </GarantirAvisos>
  );
}

function BotaoDoConvite({
  pesquisaId,
  enviar = enviarConvitesDaPesquisa,
}: PropsDoConvite) {
  const [estado, setEstado] = useState<"livre" | "enviando" | "feito">("livre");
  // Em linha só a falha; o êxito vai ao aviso flutuante.
  const [texto, setTexto] = useState<string | null>(null);
  const avisar = useAvisar();
  return (
    <div className="pesquisas__etapa">
      <Button
        variant="secondary"
        disabled={estado !== "livre"}
        onClick={() => {
          setEstado("enviando");
          setTexto(null);
          enviar(pesquisaId, "convite")
            .then((r) => {
              avisar(textoDoEnvioPorEmail("convite", r));
              setEstado("feito");
            })
            .catch(() => {
              setTexto("Não foi possível enviar o convite. Tente de novo.");
              setEstado("livre");
            });
        }}
        aria-busy={estado === "enviando"}
      >
        <IconeEnviar tamanho={16} />
        {estado === "enviando" ? "Enviando…" : "Enviar convite por e-mail"}
      </Button>
      <p className="pesquisas__aviso" role="status">
        {texto ?? ""}
      </p>
    </div>
  );
}
import { PESQUISAS_TITULO_ID } from "./tituloDasPesquisas";
import { voltarAoTopo } from "./voltarAoTopo";

interface PropsDoCampoDoLink {
  readonly link: string;
  /** "Copiar link" como ação principal (tela final). */
  readonly principal?: boolean;
}

/** T247 (AJ-24): "Link copiado." vai para o aviso flutuante. */
export function CampoDoLink(props: PropsDoCampoDoLink) {
  return (
    <GarantirAvisos>
      <CampoComOLink {...props} />
    </GarantirAvisos>
  );
}

function CampoComOLink({ link, principal = false }: PropsDoCampoDoLink) {
  // Em linha só a orientação de quando não dá para copiar.
  const [aviso, setAviso] = useState<string | null>(null);
  const avisar = useAvisar();
  const endereco = enderecoDoLink(link);
  return (
    <div className="pesquisas__etapa">
      <div className="pesquisas__link">
        <input
          className="pesquisas__campo"
          readOnly
          aria-label="Link da pesquisa"
          value={endereco}
          onFocus={(e) => e.target.select()}
        />
        <Button
          variant={principal ? "primary" : "secondary"}
          onClick={async () => {
            if (await copiarLink(link)) {
              setAviso(null);
              avisar("Link copiado.");
            } else {
              setAviso(
                "Não foi possível copiar. Selecione o endereço e copie.",
              );
            }
          }}
        >
          Copiar link
        </Button>
        {/* Sempre em outra aba: a página pública não divide a aba com o painel. */}
        <a
          className="evolli-button evolli-button--secondary"
          href={endereco}
          target="_blank"
          rel="noopener noreferrer"
        >
          <IconeNovaAba tamanho={16} />
          Abrir
          <span className="pesquisas__so-leitor"> (em outra aba)</span>
        </a>
      </div>
      {aviso ? (
        <p className="pesquisas__aviso" role="status">
          {aviso}
        </p>
      ) : null}
    </div>
  );
}

export function TelaDeGerada({
  pesquisa,
  onVerResultados,
  onEditar,
  onConcluir,
  comCabecalhoDaPagina = false,
}: {
  readonly pesquisa: PesquisaDetalhe;
  /** O cabeçalho do assistente continua acima: o título vira h2. */
  readonly comCabecalhoDaPagina?: boolean;
  readonly onVerResultados: (id: string) => void;
  readonly onEditar: (pesquisa: PesquisaDetalhe) => void;
  readonly onConcluir: () => void;
}) {
  const idDoTitulo = comCabecalhoDaPagina
    ? "pesquisa-criada-titulo"
    : PESQUISAS_TITULO_ID;
  useEffect(() => {
    // A tela final começa do topo da página; o foco vai ao título sem rolar.
    voltarAoTopo();
    document.getElementById(idDoTitulo)?.focus({ preventScroll: true });
  }, [idDoTitulo]);
  const Titulo = comCabecalhoDaPagina ? "h2" : "h1";
  const anonima = pesquisa.identificacao === "anonima";
  const quantos =
    pesquisa.participantes ?? pesquisa.participantesLista?.length ?? 0;
  const acoes = [
    {
      titulo: "Acompanhar respostas",
      texto: anonima ? "Veja as respostas chegando" : "Veja quem já respondeu",
      icone: <IconeStatus tamanho={18} />,
      onClick: () => onVerResultados(pesquisa.id),
    },
    {
      titulo: "Editar pesquisa",
      // A edição de uma publicada não mexe nas perguntas.
      texto: anonima
        ? "Nome, descrição e prazo"
        : "Nome, prazo e participantes",
      icone: <IconeEditar tamanho={18} />,
      onClick: () => onEditar(pesquisa),
    },
    {
      titulo: "Ver todas as pesquisas",
      texto: "Voltar para a lista",
      icone: <IconeModelo tamanho={18} />,
      onClick: onConcluir,
    },
  ];
  return (
    <>
      <div className="pesquisas__final">
        <section
          className="pesquisas__final-cartao"
          aria-labelledby={idDoTitulo}
        >
          <span className="pesquisas__final-icone" aria-hidden="true">
            <IconeSucesso tamanho={32} />
          </span>
          <Titulo
            id={idDoTitulo}
            className="pesquisas__final-titulo"
            tabIndex={-1}
          >
            Pesquisa criada e ativa
          </Titulo>
          <p className="pesquisas__suave">
            {anonima
              ? "Compartilhe o link: quem tiver o link pode responder."
              : quantos === 1
                ? "Compartilhe o link com a pessoa selecionada."
                : `Compartilhe o link com as ${quantos} pessoas selecionadas.`}
          </p>
          <div className="pesquisas__final-link">
            <p className="pesquisas__grupo-titulo">
              <span>Link da pesquisa</span>
              <StatusBadge variant="success">Ativa</StatusBadge>
            </p>
            {pesquisa.link ? (
              <>
                <CampoDoLink link={pesquisa.link} principal />
                <ConvitePorEmail pesquisaId={pesquisa.id} />
              </>
            ) : (
              <p className="pesquisas__suave">
                O link ainda não chegou. Abra a pesquisa na lista para copiá-lo.
              </p>
            )}
          </div>
          <AvisoNaoIdentificaveis
            identificacao={pesquisa.identificacao}
            naoIdentificaveis={pesquisa.naoIdentificaveis}
            participantes={pesquisa.participantesLista ?? []}
            publicada
          />
        </section>
        <ul className="pesquisas__proximas" aria-label="Próximas ações">
          {acoes.map((a) => (
            <li key={a.titulo}>
              <button type="button" onClick={a.onClick}>
                <span className="pesquisas__proximas-icone" aria-hidden="true">
                  {a.icone}
                </span>
                <span className="pesquisas__proximas-textos">
                  <strong className="pesquisas__proximas-titulo">
                    {a.titulo}
                  </strong>
                  <span className="pesquisas__suave pesquisas__proximas-texto">
                    {a.texto}
                  </span>
                </span>
                <IconeAvancar tamanho={16} />
              </button>
            </li>
          ))}
        </ul>
      </div>
      <footer className="pesquisas__rodape pesquisas__rodape--so-direita">
        <Button onClick={onConcluir}>Concluir</Button>
      </footer>
    </>
  );
}

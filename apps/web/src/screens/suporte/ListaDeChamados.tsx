/**
 * T238 — a lista de chamados (R-174 a R-179) e, para o master técnico, a
 * caixa de atendimento (R-191).
 */
import { type KeyboardEvent, useMemo, useState } from "react";
import type {
  ContatoDoSuporte,
  ListaDeChamados as Lista,
  ResumoDoChamado,
} from "../../api/suporteClient";
import { Button, EmptyState, PageHeader, StatusBadge } from "../../components";
import { formatarInstante } from "../../format/data";
import {
  IconeBuscar,
  IconeMais,
  IconeNovaAba,
  IconeSuporte,
  IconeTelefone,
} from "../../ui/icones";
import {
  type AbaDoSuporte,
  casaComBusca,
  contagens,
  naAba,
  rotuloDaNota,
  rotuloDaSituacao,
  SITUACAO,
} from "./regrasDoSuporte";

export const SUPORTE_TITULO_ID = "suporte-titulo";

const ABAS: readonly { readonly id: AbaDoSuporte; readonly rotulo: string }[] =
  [
    { id: "andamento", rotulo: "Em andamento" },
    { id: "resolvidos", rotulo: "Resolvidos" },
    { id: "todos", rotulo: "Todos" },
  ];

/** R-174 — Tutoriais, WhatsApp e Abrir chamado (os que existirem). */
export function AcoesDoCabecalho({
  contato,
  mostrarAbrir,
  onNovo,
  onWhatsapp,
}: {
  readonly contato: ContatoDoSuporte | null;
  readonly mostrarAbrir: boolean;
  readonly onNovo: () => void;
  readonly onWhatsapp: () => void;
}) {
  return (
    <div className="suporte__acoes">
      {contato?.tutoriaisUrl ? (
        <a
          className="evolli-button evolli-button--secondary"
          href={contato.tutoriaisUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          <IconeNovaAba tamanho={16} />
          Tutoriais
        </a>
      ) : null}
      {contato?.whatsappLink ? (
        <Button variant="secondary" onClick={onWhatsapp}>
          <IconeTelefone tamanho={16} />
          WhatsApp
        </Button>
      ) : null}
      {mostrarAbrir ? (
        <Button className="suporte__acao-principal" onClick={onNovo}>
          <IconeMais tamanho={16} />
          Abrir chamado
        </Button>
      ) : null}
    </div>
  );
}

function quandoCurto(iso: string): string {
  return formatarInstante(iso).replace(" às ", ", ");
}

function Situacao({
  c,
  equipe,
}: {
  readonly c: ResumoDoChamado;
  readonly equipe: boolean;
}) {
  return (
    <StatusBadge variant={SITUACAO[c.situacao].tom}>
      {rotuloDaSituacao(c.situacao, equipe)}
    </StatusBadge>
  );
}

export function ListaDeChamados({
  lista,
  falhou,
  contato,
  onAtualizar,
  onAbrirChamado,
  onNovo,
  onWhatsapp,
}: {
  readonly lista: Lista | null;
  readonly falhou: boolean;
  readonly contato: ContatoDoSuporte | null;
  readonly onAtualizar: () => void;
  readonly onAbrirChamado: (numero: number) => void;
  readonly onNovo: () => void;
  readonly onWhatsapp: () => void;
}) {
  const [aba, setAba] = useState<AbaDoSuporte>("andamento");
  const [busca, setBusca] = useState("");
  const equipe = lista?.equipe ?? false;
  const chamados = useMemo(() => lista?.chamados ?? [], [lista]);
  const total = contagens(chamados);
  const vistos = chamados.filter(
    (c) => naAba(c, aba) && casaComBusca(c, busca),
  );
  const vazio = lista !== null && chamados.length === 0;
  const resolvidos = aba === "resolvidos";

  const cabecalho = (
    <PageHeader
      headingLevel={1}
      titleId={SUPORTE_TITULO_ID}
      title={equipe ? "Suporte · Atendimento" : "Suporte"}
      description={
        equipe
          ? "Todos os chamados abertos no sistema. Responda pela conversa e mude a situação de cada um."
          : "Abra um chamado e converse com a equipe de suporte. Toda a conversa fica salva aqui."
      }
      actions={
        <AcoesDoCabecalho
          contato={equipe ? null : contato}
          mostrarAbrir={!equipe && !vazio && lista !== null}
          onNovo={onNovo}
          onWhatsapp={onWhatsapp}
        />
      }
    />
  );

  if (falhou) {
    return (
      <div className="suporte">
        {cabecalho}
        <div className="suporte__falha" role="alert">
          <p>Não foi possível carregar os chamados.</p>
          <Button variant="secondary" onClick={onAtualizar}>
            Atualizar
          </Button>
        </div>
      </div>
    );
  }

  if (vazio) {
    return (
      <div className="suporte">
        {cabecalho}
        <div className="suporte__vazio">
          <EmptyState
            icon={<IconeSuporte tamanho={28} />}
            title={
              equipe ? "Nenhum chamado recebido" : "Nenhum chamado aberto ainda"
            }
            description={
              equipe
                ? "Os chamados abertos pelas contas do sistema aparecem aqui."
                : "Conte sua dúvida, o erro que encontrou ou uma sugestão. A equipe responde por aqui e avisa no seu e-mail."
            }
            action={
              equipe ? undefined : (
                <div className="suporte__acoes">
                  <Button onClick={onNovo}>
                    <IconeMais tamanho={16} />
                    Abrir chamado
                  </Button>
                  {contato?.tutoriaisUrl ? (
                    <a
                      className="evolli-button evolli-button--secondary"
                      href={contato.tutoriaisUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Ver tutoriais
                    </a>
                  ) : null}
                </div>
              )
            }
          />
        </div>
      </div>
    );
  }

  const aoTeclar = (e: KeyboardEvent<HTMLTableRowElement>, numero: number) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onAbrirChamado(numero);
    }
  };

  let mensagemVazia: string | null = null;
  if (lista !== null && vistos.length === 0) {
    if (busca.trim()) mensagemVazia = "Nenhum chamado encontrado nesta busca.";
    else if (aba === "andamento")
      mensagemVazia =
        "Nenhum chamado em andamento. Os concluídos ficam em Resolvidos.";
    else mensagemVazia = "Nenhum chamado resolvido ainda.";
  }

  return (
    <div className="suporte">
      {cabecalho}
      <div className="suporte__barra">
        <div
          className="suporte__pilulas"
          role="group"
          aria-label="Situação dos chamados"
        >
          {ABAS.map((a) => (
            <button
              key={a.id}
              type="button"
              className="suporte__pilula"
              aria-pressed={aba === a.id}
              onClick={() => setAba(a.id)}
            >
              {a.rotulo}
              <span className="suporte__pilula-contagem">
                {lista ? total[a.id] : "–"}
              </span>
            </button>
          ))}
        </div>
        <label className="suporte__busca">
          <IconeBuscar tamanho={16} />
          <span className="suporte__oculto">Buscar chamados</span>
          <input
            type="search"
            value={busca}
            placeholder={
              equipe
                ? "Número, assunto, solicitante ou empresa"
                : "Número, assunto ou relato"
            }
            onChange={(e) => setBusca(e.target.value)}
          />
        </label>
      </div>
      <div className="suporte__tabela-caixa">
        <table className="suporte__tabela">
          <caption className="suporte__oculto">
            {equipe ? "Chamados recebidos" : "Seus chamados"}
          </caption>
          <thead>
            <tr>
              <th scope="col" className="suporte__col-chamado">
                Chamado
              </th>
              {equipe ? (
                <th scope="col" className="suporte__col-solicitante">
                  Solicitante
                </th>
              ) : null}
              <th scope="col" className="suporte__col-situacao">
                {resolvidos ? "Concluído em" : "Situação"}
              </th>
              <th scope="col" className="suporte__col-ultima">
                {resolvidos && !equipe
                  ? "Sua avaliação"
                  : resolvidos
                    ? "Avaliação"
                    : "Última mensagem"}
              </th>
            </tr>
          </thead>
          <tbody>
            {lista === null
              ? [0, 1, 2].map((i) => (
                  <tr key={i} className="suporte__esqueleto" aria-hidden="true">
                    <td colSpan={equipe ? 4 : 3}>
                      <span className="suporte__esqueleto-barra" />
                    </td>
                  </tr>
                ))
              : null}
            {mensagemVazia ? (
              <tr>
                <td colSpan={equipe ? 4 : 3} className="suporte__vazio-linha">
                  {mensagemVazia}
                </td>
              </tr>
            ) : null}
            {vistos.map((c) => (
              <tr
                key={c.numero}
                tabIndex={0}
                data-novo={c.respostaNova || undefined}
                onClick={() => onAbrirChamado(c.numero)}
                onKeyDown={(e) => aoTeclar(e, c.numero)}
                aria-label={`Chamado #${c.numero}: ${c.assunto}${c.respostaNova ? " (resposta nova)" : ""}`}
              >
                <td>
                  <div className="suporte__chamado">
                    <span className="suporte__chamado-linha">
                      {c.respostaNova ? (
                        <span
                          className="suporte__ponto-novo"
                          title="Resposta nova"
                          aria-hidden="true"
                        />
                      ) : null}
                      <span className="suporte__numero">#{c.numero}</span>
                      <span className="suporte__assunto">{c.assunto}</span>
                    </span>
                    <span className="suporte__trecho">{c.relato}</span>
                    <span className="suporte__chamado-movel">
                      <Situacao c={c} equipe={equipe} />
                      <span>{quandoCurto(c.ultimaMensagemEm)}</span>
                    </span>
                  </div>
                </td>
                {equipe ? (
                  <td>
                    <span className="suporte__solicitante">
                      {c.solicitante}
                    </span>
                    <span className="suporte__secundario">
                      {c.empresa ?? "Sem empresa"}
                    </span>
                  </td>
                ) : null}
                <td className="suporte__celula-situacao">
                  {resolvidos ? (
                    quandoCurto(
                      c.encerradoEm ?? c.resolvidoEm ?? c.ultimaMensagemEm,
                    )
                  ) : (
                    <Situacao c={c} equipe={equipe} />
                  )}
                </td>
                <td className="suporte__celula-ultima">
                  {resolvidos ? (
                    c.avaliacaoNota !== null ? (
                      rotuloDaNota(c.avaliacaoNota)
                    ) : c.situacao === "resolvido" &&
                      c.avaliacaoPedida &&
                      !equipe ? (
                      <span className="suporte__link">Avaliar</span>
                    ) : (
                      "—"
                    )
                  ) : (
                    <>
                      <span className="suporte__secundario-forte">
                        {c.ultimaMensagemAutor === "equipe"
                          ? "Equipe de suporte"
                          : equipe
                            ? c.solicitante
                            : "Você"}
                      </span>
                      <span className="suporte__secundario">
                        {quandoCurto(c.ultimaMensagemEm)}
                      </span>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

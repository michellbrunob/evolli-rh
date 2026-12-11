/**
 * T225 — o Mural do Portal, nos dois lados (D1, D4, R-08..R-23).
 *
 * - RH (`lado="rh"`): o compositor, os filtros, as publicações com o menu
 *   de gestão e a gaveta "Quem interagiu".
 * - Colaborador (`lado="colaborador"`): os filtros e as publicações para
 *   curtir, comentar, votar e responder presença; a visualização é
 *   registrada quando o cartão aparece.
 *
 * Fixadas no topo, depois as mais recentes; 6 por página ("Carregar mais").
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  clienteDoMural,
  type ClienteDoMural,
  type LadoDoMural,
  type PublicacaoDoMural,
  type QuemInteragiu,
  type TipoDaPublicacao,
} from "../../api/muralClient";
import { Button } from "../../components";
import { Sheet } from "../../ui";
import {
  IconeCalendario,
  IconeComentario,
  IconeEscolhaUnica,
  IconePortal,
  IconeSucesso,
  IconeTentarDeNovo,
} from "../../ui/icones";
import { CartaoDaPublicacao, iniciaisDaEmpresa } from "./CartaoDaPublicacao";
import { formatarInstante } from "../../format/data";
import { CompositorDoMural } from "./CompositorDoMural";
import { ROTULO_DA_PRESENCA, vazioDoFiltro } from "./regrasDoMural";
import "./Mural.css";
import { Esqueleto } from "../../ui/movimento";

const FILTROS: readonly [TipoDaPublicacao | null, string][] = [
  [null, "Tudo"],
  ["comunicado", "Comunicados"],
  ["evento", "Eventos"],
  ["enquete", "Enquetes"],
];

export function MuralDoPortal({
  lado,
  cliente: clienteDado,
  onMudou,
}: {
  readonly lado: LadoDoMural;
  /** Para os testes; sem ele, o cliente real do lado. */
  readonly cliente?: ClienteDoMural;
  /** Publicou ou excluiu (ex.: reler os próximos eventos). */
  readonly onMudou?: () => void;
}) {
  const cliente = useMemo(
    () => clienteDado ?? clienteDoMural(lado),
    [clienteDado, lado],
  );
  const rh = lado === "rh";
  const [filtro, setFiltro] = useState<TipoDaPublicacao | null>(null);
  const [itens, setItens] = useState<PublicacaoDoMural[]>([]);
  const [empresa, setEmpresa] = useState("");
  const [pagina, setPagina] = useState(1);
  const [temMais, setTemMais] = useState(false);
  const [estado, setEstado] = useState<"carregando" | "pronto" | "falha">(
    "carregando",
  );
  const [carregandoMais, setCarregandoMais] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [vez, setVez] = useState(0);
  const [quem, setQuem] = useState<{
    id: string;
    tipo: TipoDaPublicacao;
    aba: AbaDaGaveta;
  } | null>(null);
  const [abrirCom, setAbrirCom] = useState<{
    tipo: TipoDaPublicacao;
    vez: number;
  } | null>(null);
  const vistos = useRef(new Set<string>());

  const registrarVistos = useCallback(
    (lista: PublicacaoDoMural[]) => {
      if (rh) return;
      const novos = lista
        .map((p) => p.id)
        .filter((id) => !vistos.current.has(id));
      if (novos.length === 0) return;
      novos.forEach((id) => vistos.current.add(id));
      void cliente.visualizar(novos).catch(() => undefined);
    },
    [cliente, rh],
  );

  useEffect(() => {
    let vivo = true;
    setEstado("carregando");
    cliente.listar(filtro, 1).then(
      (r) => {
        if (!vivo) return;
        setItens(r.itens);
        setEmpresa(r.empresa.nome);
        setPagina(1);
        setTemMais(r.temMais);
        setEstado("pronto");
        registrarVistos(r.itens);
      },
      () => vivo && setEstado("falha"),
    );
    return () => {
      vivo = false;
    };
  }, [cliente, filtro, vez, registrarVistos]);

  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), 5000);
    return () => clearTimeout(t);
  }, [aviso]);

  async function carregarMais() {
    setCarregandoMais(true);
    try {
      const r = await cliente.listar(filtro, pagina + 1);
      setItens((atual) => [
        ...atual,
        ...r.itens.filter((n) => !atual.some((a) => a.id === n.id)),
      ]);
      setPagina(pagina + 1);
      setTemMais(r.temMais);
      registrarVistos(r.itens);
    } catch {
      setAviso(null);
      setEstado("falha");
    } finally {
      setCarregandoMais(false);
    }
  }

  const acoes = {
    onAtualizar: (p: PublicacaoDoMural) => {
      setItens((lista) => lista.map((x) => (x.id === p.id ? p : x)));
      // Fixar e desafixar mudam a ordem: relê a primeira página.
      if (itens.find((x) => x.id === p.id)?.fixada !== p.fixada) {
        setVez((v) => v + 1);
      }
    },
    onExcluida: (id: string) => {
      setItens((lista) => lista.filter((x) => x.id !== id));
      onMudou?.();
    },
    onQuemInteragiu: (
      id: string,
      tipo: TipoDaPublicacao,
      aba: AbaDaGaveta = "todos",
    ) => setQuem({ id, tipo, aba }),
    onAviso: (t: string) => setAviso(t),
  };

  const vazioTotal = estado === "pronto" && itens.length === 0 && !filtro;
  const vazio = vazioDoFiltro(filtro, rh);

  return (
    <section className="mural" aria-labelledby="mural-titulo">
      {rh ? (
        <CompositorDoMural
          cliente={cliente}
          empresa={empresa}
          abrirCom={abrirCom}
          onPublicado={(p, texto) => {
            setAviso(texto);
            setFiltro(null);
            setVez((v) => v + 1);
            void p;
            onMudou?.();
          }}
        />
      ) : null}

      <div className="mural__cabeca">
        <h2 id="mural-titulo" className="mural__titulo">
          Mural
        </h2>
        {vazioTotal ? null : (
          <>
            <div
              className="mural__filtros"
              role="tablist"
              aria-label="Filtrar mural"
            >
              {FILTROS.map(([tipo, rotulo]) => (
                <button
                  key={rotulo}
                  type="button"
                  role="tab"
                  className="mural__filtro"
                  aria-selected={filtro === tipo}
                  onClick={() => setFiltro(tipo)}
                >
                  {rotulo}
                </button>
              ))}
            </div>
            <select
              className="mural__filtro-celular"
              aria-label="Filtrar mural"
              value={filtro ?? ""}
              onChange={(e) =>
                setFiltro((e.target.value || null) as TipoDaPublicacao | null)
              }
            >
              {FILTROS.map(([tipo, rotulo]) => (
                <option key={rotulo} value={tipo ?? ""}>
                  {rotulo}
                </option>
              ))}
            </select>
          </>
        )}
      </div>

      <div aria-live="polite">
        {aviso ? (
          <p className="mural__aviso" role="status">
            <IconeSucesso tamanho={18} />
            {aviso}
          </p>
        ) : null}
      </div>

      {estado === "carregando" && itens.length === 0 ? (
        <Esqueleto rotulo="Carregando mural…" linhas={3} compacto />
      ) : null}

      {estado === "falha" ? (
        <div className="mural-vazio" role="alert">
          <p className="mural-vazio__titulo">
            Não conseguimos carregar o mural
          </p>
          <p className="mural-vazio__texto">
            Verifique a conexão e tente de novo.
          </p>
          <Button
            type="button"
            variant="secondary"
            onClick={() => setVez((v) => v + 1)}
          >
            <IconeTentarDeNovo tamanho={16} />
            Tentar de novo
          </Button>
        </div>
      ) : vazioTotal ? (
        <MuralVazio
          rh={rh}
          empresa={empresa}
          onAtalho={(tipo) => setAbrirCom({ tipo, vez: Date.now() })}
        />
      ) : estado === "pronto" && itens.length === 0 ? (
        <div className="mural-vazio">
          <p className="mural-vazio__titulo">{vazio.titulo}</p>
          <p className="mural-vazio__texto">{vazio.texto}</p>
        </div>
      ) : (
        <>
          <ul className="mural__lista">
            {itens.map((p) => (
              <li key={p.id}>
                <CartaoDaPublicacao
                  publicacao={p}
                  empresa={empresa}
                  cliente={cliente}
                  acoes={acoes}
                />
              </li>
            ))}
          </ul>
          {temMais ? (
            <Button
              type="button"
              variant="secondary"
              disabled={carregandoMais}
              onClick={() => void carregarMais()}
              aria-busy={carregandoMais}
            >
              {carregandoMais ? "Carregando…" : "Carregar mais"}
            </Button>
          ) : estado === "pronto" ? (
            <p className="mural__fim">
              <strong>Você está em dia</strong>
              Não há mais publicações por aqui.
            </p>
          ) : null}
        </>
      )}

      {rh ? (
        <GavetaQuemInteragiu
          alvo={quem}
          cliente={cliente}
          onFechar={() => setQuem(null)}
        />
      ) : null}
    </section>
  );
}

function MuralVazio({
  rh,
  empresa,
  onAtalho,
}: {
  readonly rh: boolean;
  readonly empresa: string;
  readonly onAtalho: (t: TipoDaPublicacao) => void;
}) {
  if (rh) {
    const atalhos: [TipoDaPublicacao, string, string][] = [
      ["comunicado", "Dê as boas-vindas", "Um primeiro recado para o time"],
      ["evento", "Anuncie um evento", "Reunião, treinamento ou festa"],
      ["enquete", "Faça uma enquete", "Ouça o time em 1 minuto"],
    ];
    return (
      <div className="mural-vazio">
        <ArteDoMuralVazio />
        <p className="mural-vazio__titulo">Seu mural ainda está vazio</p>
        <p className="mural-vazio__texto">
          Faça a primeira publicação. Tudo o que você publicar aqui aparece no
          início do portal de cada colaborador.
        </p>
        <ul className="mural-vazio__atalhos">
          {atalhos.map(([tipo, titulo, sub]) => (
            <li key={tipo}>
              <button
                type="button"
                className="mural-vazio__atalho"
                onClick={() => onAtalho(tipo)}
              >
                <strong>{titulo}</strong>
                <span>{sub}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    );
  }
  const itens: [typeof IconePortal, string, string][] = [
    [IconePortal, "A empresa publica", "Avisos, eventos, enquetes e imagens"],
    [IconeSucesso, "Você curte", "Mostre que viu e gostou"],
    [IconeComentario, "Você comenta", "Tire dúvidas e responda o RH"],
  ];
  return (
    <div className="mural-vazio">
      <ArteDoMuralVazio />
      <p className="mural-vazio__titulo">O mural ainda está vazio</p>
      <p className="mural-vazio__texto">
        Quando {empresa || "a empresa"} publicar comunicados, eventos ou
        enquetes, eles aparecem aqui.
      </p>
      <ul className="mural-vazio__atalhos">
        {itens.map(([Icone, titulo, sub], i) => (
          <li key={titulo} className="mural-vazio__atalho">
            <span
              className={`mural-vazio__item-icone mural-vazio__item-icone--${i + 1}`}
              aria-hidden="true"
            >
              <Icone tamanho={18} />
            </span>
            <strong>{titulo}</strong>
            <span>{sub}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * C-05 — a ilustração do mural vazio (desenho próprio, só tokens): cartões
 * empilhados, o da frente com um coração.
 */
function ArteDoMuralVazio() {
  return (
    <svg
      className="mural-vazio__arte"
      viewBox="0 0 160 112"
      width="160"
      height="112"
      aria-hidden="true"
      focusable="false"
    >
      <rect
        className="mural-vazio__arte-fundo"
        x="34"
        y="6"
        width="96"
        height="70"
        rx="12"
        transform="rotate(-8 82 41)"
      />
      <rect
        className="mural-vazio__arte-meio"
        x="30"
        y="18"
        width="100"
        height="72"
        rx="12"
        transform="rotate(5 80 54)"
      />
      <rect
        className="mural-vazio__arte-frente"
        x="24"
        y="30"
        width="112"
        height="76"
        rx="12"
      />
      <rect
        className="mural-vazio__arte-linha"
        x="40"
        y="46"
        width="52"
        height="8"
        rx="4"
      />
      <rect
        className="mural-vazio__arte-linha mural-vazio__arte-linha--fraca"
        x="40"
        y="62"
        width="76"
        height="6"
        rx="3"
      />
      <rect
        className="mural-vazio__arte-linha mural-vazio__arte-linha--fraca"
        x="40"
        y="74"
        width="56"
        height="6"
        rx="3"
      />
      <path
        className="mural-vazio__arte-coracao"
        d="M114 98c-6-4.6-11-8.6-11-13.4a5.6 5.6 0 0 1 11-1.6 5.6 5.6 0 0 1 11 1.6c0 4.8-5 8.8-11 13.4z"
      />
    </svg>
  );
}

type AbaDaGaveta = "todos" | "presenca" | "votos" | "leitura";

/** R-13 — quem interagiu com a publicação (só RH). */
function GavetaQuemInteragiu({
  alvo,
  cliente,
  onFechar,
}: {
  readonly alvo: {
    id: string;
    tipo: TipoDaPublicacao;
    aba: AbaDaGaveta;
  } | null;
  readonly cliente: ClienteDoMural;
  readonly onFechar: () => void;
}) {
  const [dados, setDados] = useState<QuemInteragiu | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [aba, setAba] = useState<AbaDaGaveta>("todos");
  const publicacaoId = alvo?.id ?? null;
  useEffect(() => {
    if (!alvo) return;
    let vivo = true;
    setDados(null);
    setFalhou(false);
    setAba(alvo.aba);
    cliente.interacoes(alvo.id).then(
      (d) => vivo && setDados(d),
      () => vivo && setFalhou(true),
    );
    return () => {
      vivo = false;
    };
  }, [cliente, alvo]);

  const pessoas = (dados?.pessoas ?? []).filter((p) =>
    aba === "leitura"
      ? Boolean(p.leituraEm)
      : aba === "presenca"
        ? p.presenca !== null
        : aba === "votos"
          ? p.votos.length > 0
          : true,
  );
  return (
    <Sheet
      aberto={publicacaoId !== null}
      titulo="Quem interagiu"
      onFechar={onFechar}
      icone={<IconeEscolhaUnica tamanho={24} />}
    >
      <div className="mural-quem">
        <div className="mural__filtros" role="tablist" aria-label="Interações">
          {(
            [
              ["todos", "Todos"],
              // V-17 — as abas conforme o tipo da publicação.
              ...(dados?.leitura || alvo?.aba === "leitura"
                ? ([["leitura", "Confirmaram leitura"]] as const)
                : []),
              ...(alvo?.tipo === "evento"
                ? ([["presenca", "Responderam presença"]] as const)
                : []),
              ...(alvo?.tipo === "enquete"
                ? ([["votos", "Votos"]] as const)
                : []),
            ] as const
          ).map(([id, rotulo]) => (
            <button
              key={id}
              type="button"
              role="tab"
              className="mural__filtro"
              aria-selected={aba === id}
              onClick={() => setAba(id)}
            >
              {rotulo}
            </button>
          ))}
        </div>
        {falhou ? (
          <p className="mural__erro" role="alert">
            Não foi possível carregar agora. Feche e abra de novo.
          </p>
        ) : !dados ? (
          <Esqueleto rotulo="Carregando…" linhas={3} compacto />
        ) : aba === "votos" && dados.anonima ? (
          <p className="mural-nota">
            O voto desta enquete é anônimo: os nomes não aparecem.
          </p>
        ) : pessoas.length === 0 ? (
          <p className="mural-nota">Ninguém por aqui ainda.</p>
        ) : (
          <ul className="mural-quem__lista">
            {pessoas.map((p, i) => (
              <li key={`${p.nome}-${i}`} className="mural-quem__pessoa">
                <span
                  className="mural-avatar mural-avatar--pequeno"
                  aria-hidden="true"
                >
                  {p.nome
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((x) => x[0] ?? "")
                    .join("")
                    .toUpperCase()}
                </span>
                <span className="mural-quem__texto">
                  <strong>{p.nome}</strong>
                  <span className="mural-quem__selos">
                    {p.curtiu ? (
                      <span className="mural-selo">Curtiu</span>
                    ) : null}
                    {p.comentou ? (
                      <span className="mural-selo">Comentou</span>
                    ) : null}
                    {p.visualizou ? (
                      <span className="mural-selo">Visualizou</span>
                    ) : null}
                    {p.presenca ? (
                      <span className="mural-selo">
                        <IconeCalendario tamanho={12} />
                        {ROTULO_DA_PRESENCA[p.presenca]}
                      </span>
                    ) : null}
                    {p.votos.map((v) => (
                      <span key={v} className="mural-selo">
                        Votou: {v}
                      </span>
                    ))}
                    {p.leituraEm ? (
                      <span className="mural-selo">
                        {`Leu em ${formatarInstante(p.leituraEm)}`}
                      </span>
                    ) : null}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
        {aba === "leitura" &&
        dados &&
        (dados.naoConfirmaram ?? []).length > 0 ? (
          <>
            <h3 className="mural-quem__subtitulo">Ainda não confirmaram</h3>
            <ul className="mural-quem__lista">
              {(dados.naoConfirmaram ?? []).map((p, i) => (
                <li key={`${p.nome}-${i}`} className="mural-quem__pessoa">
                  <span
                    className="mural-avatar mural-avatar--pequeno"
                    aria-hidden="true"
                  >
                    {iniciaisDaEmpresa(p.nome)}
                  </span>
                  <span className="mural-quem__texto">{p.nome}</span>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </div>
    </Sheet>
  );
}

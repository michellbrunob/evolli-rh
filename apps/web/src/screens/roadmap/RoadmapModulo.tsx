/**
 * T241 — o módulo Roadmap (docs/decisions/t241-roadmap.md). Um quadro só,
 * de todas as empresas: quem usa o painel vê as quatro colunas, curte e
 * sugere melhorias; o master técnico vê a curadoria (pendentes, busca e a
 * revisão de cada item). Sem e-mails e sem IA.
 */
import { useCallback, useEffect, useId, useMemo, useState } from "react";
import {
  COLUNAS_DO_ROADMAP,
  type ClienteDoRoadmap,
  type ItemDoRoadmap,
  LIMITES_DO_ROADMAP,
  type QuadroDoRoadmap,
  SITUACOES_DA_REVISAO,
  type SituacaoDoItem,
  roadmapClient,
} from "../../api/roadmapClient";
import { Button, Modal, PageHeader } from "../../components";
import { AvisoFlutuante, type ConteudoDoAviso } from "../../ui/AvisoFlutuante";
import {
  IconeBuscar,
  IconeCurtido,
  IconeCurtir,
  IconeDestaque,
  IconeFechar,
  IconeMais,
  IconeSucesso,
  IconeVisto,
} from "../../ui/icones";
import { formatarInstante } from "../../format/data";
import { plural } from "../../format/plural";
import "./Roadmap.css";

export const ROADMAP_TITULO_ID = "roadmap-titulo";

const semAcento = (t: string) =>
  t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// ----------------------------------------------------------------- cartão

function Cartao({
  item,
  curadoria,
  onCurtir,
  onRevisar,
}: {
  readonly item: ItemDoRoadmap;
  readonly curadoria: boolean;
  readonly onCurtir: (item: ItemDoRoadmap) => Promise<void>;
  readonly onRevisar: (item: ItemDoRoadmap) => void;
}) {
  const [pulsando, setPulsando] = useState(false);
  // B1 — um clique por vez: o segundo só depois da resposta do primeiro.
  const [ocupado, setOcupado] = useState(false);
  const curtidas = plural(item.curtidas, "curtida", "curtidas");
  const corpo = (
    <>
      <div className="roadmap__cartao-topo">
        <h3 className="roadmap__cartao-titulo">{item.titulo}</h3>
        {item.destaque ? (
          <span className="roadmap__selo">
            <IconeDestaque tamanho={12} />
            Destaque
          </span>
        ) : null}
      </div>
      {item.descricao && item.descricao !== item.titulo ? (
        <p className="roadmap__cartao-texto">{item.descricao}</p>
      ) : null}
    </>
  );
  if (curadoria) {
    return (
      <li className="roadmap__cartao">
        <button
          type="button"
          className="roadmap__cartao-botao"
          aria-label={`Revisar “${item.titulo}”`}
          onClick={() => onRevisar(item)}
        >
          {corpo}
          <span className="roadmap__curtidas">
            <IconeCurtir tamanho={16} />
            <span aria-hidden="true">{item.curtidas}</span>
            <span className="roadmap__oculto">{curtidas}</span>
          </span>
        </button>
      </li>
    );
  }
  return (
    <li className="roadmap__cartao">
      {corpo}
      <button
        type="button"
        className={`roadmap__curtir${item.curtidoPorMim ? " roadmap__curtir--ativo" : ""}${pulsando ? " roadmap__curtir--pulso" : ""}`}
        aria-pressed={item.curtidoPorMim}
        aria-label={`Curtir “${item.titulo}” · ${curtidas}`}
        aria-busy={ocupado || undefined}
        onClick={() => {
          if (ocupado) return;
          setPulsando(true);
          setOcupado(true);
          void onCurtir(item).finally(() => setOcupado(false));
        }}
        onAnimationEnd={() => setPulsando(false)}
      >
        {item.curtidoPorMim ? (
          <IconeCurtido tamanho={16} />
        ) : (
          <IconeCurtir tamanho={16} />
        )}
        <span>{item.curtidas}</span>
      </button>
    </li>
  );
}

function Quadro({
  itens,
  curadoria,
  onCurtir,
  onRevisar,
}: {
  readonly itens: readonly ItemDoRoadmap[];
  readonly curadoria: boolean;
  readonly onCurtir: (item: ItemDoRoadmap) => Promise<void>;
  readonly onRevisar: (item: ItemDoRoadmap) => void;
}) {
  const base = useId();
  return (
    <div className="roadmap__quadro">
      {COLUNAS_DO_ROADMAP.map((c) => {
        const daColuna = itens.filter((i) => i.situacao === c.situacao);
        const tituloId = `${base}-${c.situacao}`;
        return (
          <section
            key={c.situacao}
            className={`roadmap__coluna roadmap__coluna--${c.situacao}`}
            aria-labelledby={tituloId}
          >
            <div className="roadmap__coluna-topo">
              <span className="roadmap__marca" aria-hidden="true" />
              <h2 id={tituloId} className="roadmap__coluna-titulo">
                {c.titulo}
              </h2>
              <span className="roadmap__contagem" aria-hidden="true">
                {daColuna.length}
              </span>
              <span className="roadmap__oculto">
                {plural(daColuna.length, "item", "itens")}
              </span>
            </div>
            {daColuna.length === 0 ? (
              <p className="roadmap__nenhum">Nenhum item</p>
            ) : (
              <ul className="roadmap__cartoes">
                {daColuna.map((i) => (
                  <Cartao
                    key={i.numero}
                    item={i}
                    curadoria={curadoria}
                    onCurtir={onCurtir}
                    onRevisar={onRevisar}
                  />
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}

function Esqueleto() {
  return (
    <div
      className="roadmap__quadro"
      role="status"
      aria-label="Carregando o roadmap"
    >
      {COLUNAS_DO_ROADMAP.map((c) => (
        <div key={c.situacao} className="roadmap__coluna" aria-hidden="true">
          <span className="roadmap__osso roadmap__osso--titulo" />
          <span className="roadmap__osso roadmap__osso--cartao" />
          <span className="roadmap__osso roadmap__osso--cartao" />
        </div>
      ))}
    </div>
  );
}

// -------------------------------------------------------------- pendentes

function Pendentes({
  pendentes,
  onAprovar,
  onRecusar,
  onRevisar,
}: {
  readonly pendentes: readonly ItemDoRoadmap[];
  readonly onAprovar: (item: ItemDoRoadmap) => void;
  readonly onRecusar: (item: ItemDoRoadmap) => void;
  readonly onRevisar: (item: ItemDoRoadmap) => void;
}) {
  const id = useId();
  const [busca, setBusca] = useState("");
  const termo = semAcento(busca.trim());
  const vistos = termo
    ? pendentes.filter(
        (p) =>
          semAcento(p.titulo).includes(termo) ||
          semAcento(p.descricao ?? "").includes(termo) ||
          semAcento(p.textoOriginal ?? "").includes(termo),
      )
    : pendentes;
  const titulo = `Pendentes de aprovação (${pendentes.length})`;
  return (
    <section className="roadmap__pendentes" aria-labelledby={`${id}-t`}>
      <div className="roadmap__pendentes-topo">
        <h2 id={`${id}-t`} className="roadmap__pendentes-titulo">
          {titulo}
        </h2>
        <label className="roadmap__busca">
          <IconeBuscar tamanho={16} />
          <span className="roadmap__oculto">Buscar nas pendentes</span>
          <input
            type="search"
            value={busca}
            placeholder="Buscar nas pendentes"
            onChange={(e) => setBusca(e.target.value)}
          />
        </label>
      </div>
      {vistos.length === 0 ? (
        <p className="roadmap__nenhum">Nenhum item encontrado</p>
      ) : (
        <ul className="roadmap__pendentes-lista">
          {vistos.map((p) => (
            <li key={p.numero} className="roadmap__pendente">
              <div className="roadmap__pendente-corpo">
                <button
                  type="button"
                  className="roadmap__pendente-texto"
                  aria-label={`Revisar “${p.titulo}”`}
                  onClick={() => onRevisar(p)}
                >
                  <span className="roadmap__pendente-titulo">
                    {p.destaque ? <IconeDestaque tamanho={14} /> : null}
                    {p.titulo}
                  </span>
                  {p.descricao && p.descricao !== p.titulo ? (
                    <span className="roadmap__pendente-trecho">
                      {p.descricao}
                    </span>
                  ) : null}
                </button>
                <div className="roadmap__pendente-autor">
                  <span className="roadmap__pendente-nome">
                    {p.sugeridoPor?.nome ?? "Conta removida"}
                  </span>
                  {p.sugeridoPor
                    ? [p.sugeridoPor.email, p.sugeridoPor.empresa]
                        .filter(Boolean)
                        .map((t) => <span key={t}>{t}</span>)
                    : null}
                  <span>{formatarInstante(p.criadoEm)}</span>
                </div>
              </div>
              <div className="roadmap__pendente-acoes">
                <Button
                  variant="secondary"
                  aria-label={`Aprovar “${p.titulo}” para Ideias`}
                  onClick={() => onAprovar(p)}
                >
                  <IconeVisto tamanho={16} />
                  Aprovar para Ideias
                </Button>
                <Button
                  variant="subtle"
                  aria-label={`Recusar “${p.titulo}”`}
                  onClick={() => onRecusar(p)}
                >
                  <IconeFechar tamanho={16} />
                  Recusar
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- sugerir

function SugerirMelhoria({
  aberto,
  cliente,
  onFechar,
}: {
  readonly aberto: boolean;
  readonly cliente: ClienteDoRoadmap;
  readonly onFechar: () => void;
}) {
  const id = useId();
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [enviada, setEnviada] = useState(false);
  const [falhou, setFalhou] = useState(false);

  useEffect(() => {
    if (aberto) return;
    setTexto("");
    setEnviada(false);
    setFalhou(false);
  }, [aberto]);

  const enviar = async () => {
    if (!texto.trim() || enviando) return;
    setEnviando(true);
    setFalhou(false);
    try {
      await cliente.sugerir(texto.trim());
      setEnviada(true);
    } catch {
      setFalhou(true);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Modal
      aberto={aberto}
      posicao="lateral"
      titulo="Sugerir melhoria"
      onFechar={onFechar}
      bloqueado={enviando}
      alterado={!enviada && texto.trim() !== ""}
      rodape={
        enviada ? (
          <Button onClick={onFechar}>Voltar ao quadro</Button>
        ) : (
          <div className="roadmap__rodape">
            <Button variant="secondary" onClick={onFechar} disabled={enviando}>
              Cancelar
            </Button>
            <Button
              onClick={enviar}
              disabled={!texto.trim() || enviando}
              aria-busy={enviando}
            >
              {enviando ? "Enviando…" : "Enviar sugestão"}
            </Button>
          </div>
        )
      }
    >
      {enviada ? (
        <div className="roadmap__enviada">
          <IconeSucesso tamanho={40} />
          <h3>Sugestão enviada</h3>
          <p>
            A equipe do Evolli vai analisar a sua sugestão. Se for aprovada, ela
            aparece aqui no quadro.
          </p>
        </div>
      ) : (
        <div className="roadmap__campo">
          <label htmlFor={`${id}-texto`} className="roadmap__rotulo">
            Qual melhoria ou ajuste você quer sugerir?
          </label>
          <textarea
            id={`${id}-texto`}
            className="roadmap__controle roadmap__controle--texto"
            rows={7}
            value={texto}
            maxLength={LIMITES_DO_ROADMAP.sugestao}
            placeholder="Conte o que ajudaria no seu dia a dia."
            aria-describedby={`${id}-conta`}
            onChange={(e) => setTexto(e.target.value)}
          />
          <span id={`${id}-conta`} className="roadmap__contador">
            {texto.length}/{LIMITES_DO_ROADMAP.sugestao}
          </span>
          {falhou ? (
            <p className="roadmap__erro" role="alert">
              Não foi possível enviar a sugestão. Tente de novo.
            </p>
          ) : null}
        </div>
      )}
    </Modal>
  );
}

// ---------------------------------------------------------------- revisão

interface Revisando {
  readonly item: ItemDoRoadmap;
  readonly situacaoInicial?: SituacaoDoItem;
}

function RevisarItem({
  revisando,
  cliente,
  onFechar,
  onConcluido,
}: {
  readonly revisando: Revisando | null;
  readonly cliente: ClienteDoRoadmap;
  readonly onFechar: () => void;
  readonly onConcluido: (titulo: string) => void;
}) {
  const id = useId();
  const item = revisando?.item;
  const [titulo, setTitulo] = useState("");
  const [descricao, setDescricao] = useState("");
  const [situacao, setSituacao] = useState<SituacaoDoItem>("pendente");
  const [destaque, setDestaque] = useState(false);
  const [tentou, setTentou] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [falhou, setFalhou] = useState(false);
  const [confirmarExclusao, setConfirmarExclusao] = useState(false);

  useEffect(() => {
    if (!revisando) return;
    const i = revisando.item;
    setTitulo(i.titulo);
    setDescricao(i.descricao ?? "");
    setSituacao(revisando.situacaoInicial ?? i.situacao);
    setDestaque(i.destaque);
    setTentou(false);
    setFalhou(false);
    setConfirmarExclusao(false);
  }, [revisando]);

  if (!item) {
    return (
      <Modal aberto={false} titulo="Revisar sugestão" onFechar={onFechar}>
        {null}
      </Modal>
    );
  }

  const erroTitulo = !titulo.trim() ? "Informe o título." : undefined;
  const erroDescricao =
    descricao.trim().length > LIMITES_DO_ROADMAP.descricao
      ? `Use no máximo ${LIMITES_DO_ROADMAP.descricao} caracteres.`
      : undefined;

  const executar = async (acao: () => Promise<unknown>, aviso: string) => {
    setOcupado(true);
    setFalhou(false);
    try {
      await acao();
      onConcluido(aviso);
    } catch {
      setFalhou(true);
    } finally {
      setOcupado(false);
    }
  };

  const salvar = () => {
    setTentou(true);
    if (erroTitulo || erroDescricao) return;
    void executar(
      () =>
        cliente.revisar(item.numero, {
          titulo: titulo.trim(),
          descricao: descricao.trim(),
          situacao,
          destaque,
        }),
      "Item atualizado",
    );
  };

  const pendente = item.situacao === "pendente";
  const perto = descricao.trim().length > LIMITES_DO_ROADMAP.descricao - 10;
  const alterado =
    titulo !== item.titulo ||
    descricao !== (item.descricao ?? "") ||
    situacao !== item.situacao ||
    destaque !== item.destaque;

  return (
    <Modal
      aberto
      posicao="lateral"
      titulo={pendente ? "Revisar sugestão" : "Editar item"}
      onFechar={onFechar}
      bloqueado={ocupado}
      alterado={alterado && !confirmarExclusao}
      rodape={
        confirmarExclusao ? (
          <div className="roadmap__confirmar">
            <p>
              Excluir “{item.titulo}”? O item e as curtidas somem e não dá para
              desfazer.
            </p>
            <div className="roadmap__rodape">
              <Button
                variant="secondary"
                onClick={() => setConfirmarExclusao(false)}
                disabled={ocupado}
              >
                Cancelar
              </Button>
              <Button
                className="roadmap__perigo"
                disabled={ocupado}
                onClick={() =>
                  void executar(
                    () => cliente.excluir(item.numero),
                    "Item excluído",
                  )
                }
              >
                Excluir item
              </Button>
            </div>
          </div>
        ) : (
          <div className="roadmap__rodape roadmap__rodape--revisao">
            <Button
              variant="secondary"
              className="roadmap__perigo-texto"
              disabled={ocupado}
              onClick={() => setConfirmarExclusao(true)}
            >
              Excluir
            </Button>
            {item.situacao !== "recusado" ? (
              <Button
                variant="secondary"
                disabled={ocupado}
                onClick={() =>
                  void executar(
                    () => cliente.recusar(item.numero),
                    "Sugestão recusada",
                  )
                }
              >
                Recusar
              </Button>
            ) : null}
            <Button onClick={salvar} disabled={ocupado} aria-busy={ocupado}>
              {ocupado ? "Salvando…" : "Salvar alterações"}
            </Button>
          </div>
        )
      }
    >
      <div className="roadmap__revisao">
        <dl className="roadmap__origem">
          <div>
            <dt>Sugerido por</dt>
            <dd>{item.sugeridoPor?.nome ?? "Conta removida"}</dd>
          </div>
          {item.sugeridoPor ? (
            <>
              <div>
                <dt>E-mail</dt>
                <dd>{item.sugeridoPor.email}</dd>
              </div>
              <div>
                <dt>Empresa</dt>
                <dd>{item.sugeridoPor.empresa ?? "—"}</dd>
              </div>
            </>
          ) : null}
          <div>
            <dt>Enviado em</dt>
            <dd>{formatarInstante(item.criadoEm)}</dd>
          </div>
        </dl>

        <div className="roadmap__campo">
          <span className="roadmap__rotulo">Texto original</span>
          <blockquote className="roadmap__original">
            {item.textoOriginal ?? item.descricao ?? item.titulo}
          </blockquote>
        </div>

        <div className="roadmap__campo">
          <label htmlFor={`${id}-titulo`} className="roadmap__rotulo">
            Título
          </label>
          <input
            id={`${id}-titulo`}
            className="roadmap__controle"
            value={titulo}
            maxLength={LIMITES_DO_ROADMAP.titulo}
            aria-invalid={tentou && !!erroTitulo}
            onChange={(e) => setTitulo(e.target.value)}
          />
          {tentou && erroTitulo ? (
            <p className="roadmap__erro">{erroTitulo}</p>
          ) : null}
        </div>

        <div className="roadmap__campo">
          <label htmlFor={`${id}-descricao`} className="roadmap__rotulo">
            Descrição
          </label>
          <textarea
            id={`${id}-descricao`}
            className="roadmap__controle roadmap__controle--texto"
            rows={4}
            value={descricao}
            aria-invalid={tentou && !!erroDescricao}
            aria-describedby={`${id}-conta`}
            onChange={(e) => setDescricao(e.target.value)}
          />
          <span
            id={`${id}-conta`}
            className={`roadmap__contador${perto ? " roadmap__contador--alerta" : ""}`}
          >
            {descricao.trim().length}/{LIMITES_DO_ROADMAP.descricao}
          </span>
          {tentou && erroDescricao ? (
            <p className="roadmap__erro">{erroDescricao}</p>
          ) : null}
        </div>

        <div className="roadmap__campo">
          <label htmlFor={`${id}-situacao`} className="roadmap__rotulo">
            Situação
          </label>
          <select
            id={`${id}-situacao`}
            className="roadmap__controle"
            value={situacao}
            onChange={(e) => setSituacao(e.target.value as SituacaoDoItem)}
          >
            {SITUACOES_DA_REVISAO.map((s) => (
              <option key={s.valor} value={s.valor}>
                {s.rotulo}
              </option>
            ))}
          </select>
        </div>

        <div className="roadmap__destaque">
          <input
            id={`${id}-destaque`}
            type="checkbox"
            role="switch"
            checked={destaque}
            aria-describedby={`${id}-destaque-ajuda`}
            onChange={(e) => setDestaque(e.target.checked)}
          />
          <span>
            <label htmlFor={`${id}-destaque`} className="roadmap__rotulo">
              Destaque
            </label>
            <span id={`${id}-destaque-ajuda`} className="roadmap__ajuda">
              Mostra uma estrela no cartão do quadro.
            </span>
          </span>
        </div>

        {falhou ? (
          <p className="roadmap__erro" role="alert">
            Não foi possível concluir. Tente de novo.
          </p>
        ) : null}
      </div>
    </Modal>
  );
}

// ----------------------------------------------------------------- módulo

export function RoadmapModulo({
  cliente = roadmapClient,
}: {
  readonly cliente?: ClienteDoRoadmap;
}) {
  const [quadro, setQuadro] = useState<QuadroDoRoadmap | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [sugerindo, setSugerindo] = useState(false);
  const [revisando, setRevisando] = useState<Revisando | null>(null);
  const [aviso, setAviso] = useState<ConteudoDoAviso | null>(null);

  const carregar = useCallback(() => {
    setFalhou(false);
    cliente.listar().then(setQuadro, () => setFalhou(true));
  }, [cliente]);

  useEffect(carregar, [carregar]);

  const avisar = (titulo: string, tom?: "erro") =>
    setAviso({ id: Date.now(), titulo, ...(tom ? { tom } : {}) });

  const curtir = async (item: ItemDoRoadmap) => {
    try {
      const r = await cliente.curtir(item.numero);
      setQuadro((q) =>
        q
          ? {
              ...q,
              itens: q.itens.map((i) =>
                i.numero === item.numero
                  ? { ...i, curtidoPorMim: r.curtido, curtidas: r.curtidas }
                  : i,
              ),
            }
          : q,
      );
    } catch {
      avisar("Não foi possível registrar a curtida", "erro");
    }
  };

  const recusar = async (item: ItemDoRoadmap) => {
    try {
      await cliente.recusar(item.numero);
      avisar("Sugestão recusada");
      carregar();
    } catch {
      avisar("Não foi possível recusar a sugestão", "erro");
    }
  };

  const curadoria = quadro?.curadoria ?? false;
  const pendentes = useMemo(
    () => quadro?.itens.filter((i) => i.situacao === "pendente") ?? [],
    [quadro],
  );

  return (
    <div className="roadmap">
      <PageHeader
        headingLevel={1}
        titleId={ROADMAP_TITULO_ID}
        title={curadoria ? "Roadmap · Curadoria" : "Roadmap"}
        description={
          curadoria
            ? "Aprove as sugestões, mova os itens entre as colunas e destaque o que é prioridade."
            : "O que o Evolli está planejando, construindo e entregando. Curta o que quer ver primeiro e sugira melhorias."
        }
        actions={
          quadro && !curadoria ? (
            <Button onClick={() => setSugerindo(true)}>
              <IconeMais tamanho={16} />
              Sugerir melhoria
            </Button>
          ) : undefined
        }
      />

      {falhou ? (
        <div className="roadmap__falha" role="alert">
          <p>Não foi possível carregar o roadmap.</p>
          <Button variant="secondary" onClick={carregar}>
            Atualizar
          </Button>
        </div>
      ) : quadro === null ? (
        <Esqueleto />
      ) : (
        <>
          {curadoria && pendentes.length > 0 ? (
            <Pendentes
              pendentes={pendentes}
              onAprovar={(item) =>
                setRevisando({ item, situacaoInicial: "ideias" })
              }
              onRecusar={(item) => void recusar(item)}
              onRevisar={(item) => setRevisando({ item })}
            />
          ) : null}
          <Quadro
            itens={quadro.itens}
            curadoria={curadoria}
            onCurtir={curtir}
            onRevisar={(item) => setRevisando({ item })}
          />
        </>
      )}

      <SugerirMelhoria
        aberto={sugerindo}
        cliente={cliente}
        onFechar={() => setSugerindo(false)}
      />
      <RevisarItem
        revisando={revisando}
        cliente={cliente}
        onFechar={() => setRevisando(null)}
        onConcluido={(titulo) => {
          setRevisando(null);
          avisar(titulo);
          carregar();
        }}
      />
      <AvisoFlutuante aviso={aviso} onFechar={() => setAviso(null)} />
    </div>
  );
}

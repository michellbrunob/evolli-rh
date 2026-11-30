/**
 * T218 — etapa 2 do assistente (e "Editar plano" da página): as categorias
 * em blocos que abrem e fecham, os pontos de cada uma e o editor do ponto
 * (título até 80, prazo, descrição com formatação e os entregáveis com peso).
 *
 * Pesos: ao adicionar ou remover entregável, os pesos se dividem igualmente;
 * editar um peso à mão deixa a marca "editado à mão" e os demais recebem o
 * restante; "Dividir igualmente" volta ao igual. O total é sempre 100%.
 * O número do ponto é global (na ordem das categorias e dos pontos);
 * as setas mudam a ordem dentro da categoria.
 */
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Button } from "../../../components/Button";
import { plural } from "../../../format/plural";
import {
  IconeDescer,
  IconeDocumento,
  IconeEditar,
  IconeEmAlta,
  IconeEmpresa,
  IconeEquipe,
  IconeEstrela,
  IconeFechar,
  IconeInformacao,
  IconeLideranca,
  IconeMaleta,
  IconeMais,
  IconePerfil,
  IconeRemover,
  IconeSubir,
  IconeTempo,
  IconeVisto,
} from "../../../ui/icones";
import {
  adicionarCategoriaPropria,
  conferirPonto,
  entregavelVazio,
  moverPonto,
  numeracao,
  pontoVazio,
  quantidadeDeErros,
  redividir,
  resumoDaCategoriaLocal,
  type CategoriaLocal,
  type ErrosDoPonto,
  type PontoLocal,
} from "./planoLocal";
import { dataCompleta, LIMITES, rebalancearPesos } from "./regrasDoPdi";
import { AJUDA_DA_CATEGORIA } from "../regrasDeDesenvolvimento";
import { EditorDeTexto, TextoFormatado } from "./TextoFormatado";

const ICONE_DA_CATEGORIA: Readonly<Record<string, () => ReactNode>> = {
  habilidades_tecnicas: () => <IconeMaleta tamanho={16} />,
  habilidades_interpessoais: () => <IconeEquipe tamanho={16} />,
  responsabilidades: () => <IconeDocumento tamanho={16} />,
  comportamentais: () => <IconePerfil tamanho={16} />,
  organizacionais: () => <IconeEmpresa tamanho={16} />,
  resultados: () => <IconeEmAlta tamanho={16} />,
  lideranca: () => <IconeLideranca tamanho={16} />,
};

export function IconeDaCategoria({ chave }: { readonly chave: string | null }) {
  const icone = chave ? ICONE_DA_CATEGORIA[chave] : undefined;
  return (
    <span className="pdi-cat__icone" aria-hidden="true">
      {icone ? icone() : <IconeEstrela tamanho={16} />}
    </span>
  );
}

/** Edição em andamento: um ponto novo numa categoria ou um ponto existente. */
type Edicao = {
  readonly categoria: string;
  readonly ponto: string | null;
} | null;

export function EditorDoPlano({
  plano,
  onMudar,
  aviso,
  somenteLeitura = false,
}: {
  readonly plano: CategoriaLocal[];
  readonly onMudar: (plano: CategoriaLocal[]) => void;
  /** Linha acima das categorias (ex.: "Preenchida pelo modelo…"). */
  readonly aviso?: ReactNode;
  readonly somenteLeitura?: boolean;
}) {
  // A primeira categoria com pontos fica aberta; sem nenhum, a primeira.
  const abertaInicial = (p: readonly CategoriaLocal[]) => {
    const primeira = p.find((c) => c.pontos.length > 0) ?? p[0];
    return new Set(primeira ? [primeira.chave] : []);
  };
  const [abertas, setAbertas] = useState<ReadonlySet<string>>(() =>
    abertaInicial(plano),
  );
  // P3-15: o plano trocado inteiro (o rascunho gravado devolve chaves
  // novas) volta a abrir a primeira categoria.
  const chavesAntes = useRef<ReadonlySet<string>>(
    new Set(plano.map((c) => c.chave)),
  );
  useEffect(() => {
    const chaves = new Set(plano.map((c) => c.chave));
    const algumaFicou = [...chaves].some((k) => chavesAntes.current.has(k));
    chavesAntes.current = chaves;
    if (!algumaFicou) setAbertas(abertaInicial(plano));
  }, [plano]);
  const [edicao, setEdicao] = useState<Edicao>(null);
  const [novaCategoria, setNovaCategoria] = useState<string | null>(null);
  const [erroCategoria, setErroCategoria] = useState<string | null>(null);
  const numeros = numeracao(plano);
  const idNova = useId();

  const alternar = (chave: string) =>
    setAbertas((a) => {
      const n = new Set(a);
      if (n.has(chave)) n.delete(chave);
      else n.add(chave);
      return n;
    });

  const trocarPontos = (categoria: string, pontos: PontoLocal[]) =>
    onMudar(plano.map((c) => (c.chave === categoria ? { ...c, pontos } : c)));

  const salvarPonto = (categoria: string, ponto: PontoLocal) => {
    const cat = plano.find((c) => c.chave === categoria);
    if (!cat) return;
    const existe = cat.pontos.some((p) => p.chave === ponto.chave);
    trocarPontos(
      categoria,
      existe
        ? cat.pontos.map((p) => (p.chave === ponto.chave ? ponto : p))
        : [...cat.pontos, ponto],
    );
    setEdicao(null);
  };

  const removerPonto = (categoria: string, chave: string) => {
    const cat = plano.find((c) => c.chave === categoria);
    if (!cat) return;
    trocarPontos(
      categoria,
      cat.pontos.filter((p) => p.chave !== chave),
    );
  };

  const confirmarCategoria = () => {
    const r = adicionarCategoriaPropria(plano, novaCategoria ?? "");
    if (r.erro) {
      setErroCategoria(r.erro);
      return;
    }
    onMudar(r.plano);
    const nova = r.plano[r.plano.length - 1]!;
    setAbertas((a) => new Set(a).add(nova.chave));
    setNovaCategoria(null);
    setErroCategoria(null);
  };

  return (
    <div className="pdi-plano">
      {aviso ? <p className="pdi-plano__aviso">{aviso}</p> : null}
      {plano.map((c) => {
        const aberta = abertas.has(c.chave);
        const idCorpo = `${idNova}-${c.chave}`;
        return (
          <section key={c.chave} className="pdi-cat" aria-label={c.nome}>
            <h3 className="pdi-cat__cabeca">
              <button
                type="button"
                className="pdi-cat__alternar"
                aria-expanded={aberta}
                aria-controls={idCorpo}
                onClick={() => alternar(c.chave)}
              >
                <span
                  className={aberta ? "pdi-seta pdi-seta--aberta" : "pdi-seta"}
                  aria-hidden="true"
                >
                  ›
                </span>
                <IconeDaCategoria chave={c.chavePadrao} />
                <span className="pdi-cat__textos">
                  <span className="pdi-cat__nome">{c.nome}</span>
                  <span className="pdi-cat__resumo">
                    {resumoDaCategoriaLocal(c)}
                  </span>
                </span>
              </button>
              {!c.chavePadrao && c.pontos.length === 0 && !somenteLeitura ? (
                <button
                  type="button"
                  className="pdi-icone-botao"
                  aria-label={`Remover a categoria ${c.nome}`}
                  onClick={() =>
                    onMudar(plano.filter((x) => x.chave !== c.chave))
                  }
                >
                  <IconeRemover tamanho={16} />
                </button>
              ) : null}
            </h3>
            <div id={idCorpo} className="pdi-cat__corpo" hidden={!aberta}>
              {c.chavePadrao && AJUDA_DA_CATEGORIA[c.chavePadrao] ? (
                <p className="pdi-cat__dica">
                  <IconeInformacao tamanho={14} />
                  {AJUDA_DA_CATEGORIA[c.chavePadrao]}
                </p>
              ) : null}
              {c.pontos.map((p, i) =>
                edicao?.categoria === c.chave && edicao.ponto === p.chave ? (
                  <EditorDoPonto
                    key={p.chave}
                    categoria={c.nome}
                    inicial={p}
                    onCancelar={() => setEdicao(null)}
                    onSalvar={(novo) => salvarPonto(c.chave, novo)}
                  />
                ) : (
                  <CartaoDoPonto
                    key={p.chave}
                    numero={numeros.get(p.chave) ?? i + 1}
                    ponto={p}
                    somenteLeitura={somenteLeitura}
                    podeSubir={i > 0}
                    podeDescer={i < c.pontos.length - 1}
                    onSubir={() => onMudar(moverPonto(plano, c.chave, i, -1))}
                    onDescer={() => onMudar(moverPonto(plano, c.chave, i, 1))}
                    onEditar={() =>
                      setEdicao({ categoria: c.chave, ponto: p.chave })
                    }
                    onRemover={() => removerPonto(c.chave, p.chave)}
                  />
                ),
              )}
              {edicao?.categoria === c.chave && edicao.ponto === null ? (
                <EditorDoPonto
                  categoria={c.nome}
                  inicial={pontoVazio()}
                  novo
                  onCancelar={() => setEdicao(null)}
                  onSalvar={(novo) => salvarPonto(c.chave, novo)}
                />
              ) : !somenteLeitura ? (
                <button
                  type="button"
                  className="pdi-adicionar"
                  onClick={() => setEdicao({ categoria: c.chave, ponto: null })}
                >
                  <IconeMais tamanho={14} />
                  Adicionar ponto em {c.nome}
                </button>
              ) : null}
            </div>
          </section>
        );
      })}
      {!somenteLeitura ? (
        novaCategoria === null ? (
          <div className="pdi-plano__propria">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setNovaCategoria("")}
            >
              <IconeMais tamanho={16} />
              Adicionar categoria própria
            </Button>
            <span className="pdi-plano__dica">
              As 7 categorias padrão já estão aqui. Crie uma própria se precisar
              (por exemplo, Idiomas).
            </span>
          </div>
        ) : (
          <div className="pdi-plano__nova">
            <label htmlFor={`${idNova}-nome`} className="pdi-rotulo">
              Nome da categoria
            </label>
            <div className="pdi-plano__nova-linha">
              <input
                id={`${idNova}-nome`}
                className="pdi-campo"
                value={novaCategoria}
                maxLength={LIMITES.nomeCategoria}
                aria-invalid={erroCategoria ? true : undefined}
                aria-describedby={
                  erroCategoria ? `${idNova}-erro` : `${idNova}-ajuda`
                }
                autoFocus
                onChange={(e) => {
                  setNovaCategoria(e.target.value);
                  setErroCategoria(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    confirmarCategoria();
                  }
                  if (e.key === "Escape") setNovaCategoria(null);
                }}
              />
              <Button
                type="button"
                variant="primary"
                onClick={confirmarCategoria}
              >
                Adicionar
              </Button>
              <Button
                type="button"
                variant="subtle"
                onClick={() => setNovaCategoria(null)}
              >
                Cancelar
              </Button>
            </div>
            {erroCategoria ? (
              <p id={`${idNova}-erro`} className="pdi-erro">
                {erroCategoria}
              </p>
            ) : (
              <p id={`${idNova}-ajuda`} className="pdi-ajuda">
                Até 40 caracteres. Vale só para este PDI.
              </p>
            )}
          </div>
        )
      ) : null}
    </div>
  );
}

function CartaoDoPonto({
  numero,
  ponto,
  somenteLeitura,
  podeSubir,
  podeDescer,
  onSubir,
  onDescer,
  onEditar,
  onRemover,
}: {
  readonly numero: number;
  readonly ponto: PontoLocal;
  readonly somenteLeitura: boolean;
  readonly podeSubir: boolean;
  readonly podeDescer: boolean;
  readonly onSubir: () => void;
  readonly onDescer: () => void;
  readonly onEditar: () => void;
  readonly onRemover: () => void;
}) {
  return (
    <article
      className="pdi-ponto-cartao"
      aria-label={`Ponto ${numero}: ${ponto.titulo}`}
    >
      <header className="pdi-ponto-cartao__cabeca">
        <span className="pdi-numero" aria-hidden="true">
          {numero}
        </span>
        <span className="pdi-ponto-cartao__titulo">{ponto.titulo}</span>
        {!somenteLeitura ? (
          <span className="pdi-ponto-cartao__acoes">
            <button
              type="button"
              className="pdi-icone-botao"
              aria-label={`Subir ${ponto.titulo}`}
              disabled={!podeSubir}
              onClick={onSubir}
            >
              <IconeSubir tamanho={14} />
            </button>
            <button
              type="button"
              className="pdi-icone-botao"
              aria-label={`Descer ${ponto.titulo}`}
              disabled={!podeDescer}
              onClick={onDescer}
            >
              <IconeDescer tamanho={14} />
            </button>
            <button
              type="button"
              className="pdi-icone-botao"
              aria-label={`Editar ${ponto.titulo}`}
              onClick={onEditar}
            >
              <IconeEditar tamanho={14} />
            </button>
            <button
              type="button"
              className="pdi-icone-botao"
              aria-label={`Excluir ${ponto.titulo}`}
              onClick={onRemover}
            >
              <IconeRemover tamanho={14} />
            </button>
          </span>
        ) : null}
      </header>
      {ponto.descricao ? (
        <TextoFormatado
          texto={ponto.descricao}
          className="pdi-ponto-cartao__descricao"
        />
      ) : null}
      <div className="pdi-ponto-cartao__entregaveis">
        <p className="pdi-ponto-cartao__rotulo">
          <span>Entregáveis · {ponto.entregaveis.length}</span>
          <span className="pdi-ponto-cartao__prazo">
            <IconeTempo tamanho={14} />
            {ponto.prazo
              ? `Até ${dataCompleta(ponto.prazo)}`
              : ponto.prazoRelativoMes
                ? `Até o ${ponto.prazoRelativoMes}º mês`
                : "Sem prazo"}
          </span>
        </p>
        <ul className="pdi-ponto-cartao__lista">
          {ponto.entregaveis.map((e) => (
            <li key={e.chave}>
              <span className="pdi-marcador" aria-hidden="true" />
              <span className="pdi-ponto-cartao__entregavel">{e.titulo}</span>
              <span className="pdi-peso">{e.peso}%</span>
            </li>
          ))}
        </ul>
      </div>
    </article>
  );
}

export function EditorDoPonto({
  categoria,
  inicial,
  novo = false,
  onCancelar,
  onSalvar,
}: {
  readonly categoria: string;
  readonly inicial: PontoLocal;
  readonly novo?: boolean;
  readonly onCancelar: () => void;
  readonly onSalvar: (ponto: PontoLocal) => void;
}) {
  const id = useId();
  const [ponto, setPonto] = useState<PontoLocal>(inicial);
  const [tentou, setTentou] = useState(false);
  const erros: ErrosDoPonto = tentou ? conferirPonto(ponto) : {};
  const manual = ponto.entregaveis.some((e) => e.pesoManual);
  const total = ponto.entregaveis.reduce((t, e) => t + e.peso, 0);
  const grupoRef = useRef<HTMLDivElement | null>(null);
  const focarEntregavel = useRef<string | null>(null);
  useEffect(() => {
    const chave = focarEntregavel.current;
    if (!chave) return;
    focarEntregavel.current = null;
    grupoRef.current
      ?.querySelector<HTMLInputElement>(`[data-entregavel="${chave}"]`)
      ?.focus();
  }, [ponto.entregaveis]);

  const mudar = (parcial: Partial<PontoLocal>) =>
    setPonto((p) => ({ ...p, ...parcial }));
  const mudarEntregaveis = (entregaveis: PontoLocal["entregaveis"]) =>
    mudar({ entregaveis });

  const salvar = () => {
    setTentou(true);
    if (quantidadeDeErros(conferirPonto(ponto)) > 0) return;
    onSalvar({ ...ponto, titulo: ponto.titulo.trim() });
  };

  const qtdErros = quantidadeDeErros(erros);

  return (
    <div
      ref={grupoRef}
      className="pdi-editor-ponto"
      role="group"
      aria-labelledby={`${id}-titulo-grupo`}
    >
      <header className="pdi-editor-ponto__cabeca">
        <h4 id={`${id}-titulo-grupo`} className="pdi-editor-ponto__titulo">
          {novo ? `Novo ponto em ${categoria}` : `Editar ponto em ${categoria}`}
        </h4>
        <button
          type="button"
          className="pdi-icone-botao"
          aria-label="Fechar o editor do ponto"
          onClick={onCancelar}
        >
          <IconeFechar tamanho={16} />
        </button>
      </header>
      <div className="pdi-editor-ponto__corpo">
        <div className="pdi-editor-ponto__linha">
          <div className="pdi-campo-grupo pdi-campo-grupo--largo">
            <span className="pdi-rotulo-linha">
              <label htmlFor={`${id}-titulo`} className="pdi-rotulo">
                Título
              </label>
              <span className="pdi-contador" aria-hidden="true">
                {ponto.titulo.length}/{LIMITES.tituloPonto}
              </span>
            </span>
            <input
              id={`${id}-titulo`}
              className="pdi-campo"
              value={ponto.titulo}
              maxLength={LIMITES.tituloPonto}
              placeholder="Ex.: Curso de rotinas de admissão"
              autoFocus
              aria-invalid={erros.titulo ? true : undefined}
              aria-describedby={erros.titulo ? `${id}-titulo-erro` : undefined}
              onChange={(e) => mudar({ titulo: e.target.value })}
            />
            {erros.titulo ? (
              <p id={`${id}-titulo-erro`} className="pdi-erro">
                {erros.titulo}
              </p>
            ) : null}
          </div>
          <div className="pdi-campo-grupo">
            <label htmlFor={`${id}-prazo`} className="pdi-rotulo">
              Prazo
            </label>
            <input
              id={`${id}-prazo`}
              type="date"
              className="pdi-campo"
              value={ponto.prazo}
              aria-invalid={erros.prazo ? true : undefined}
              aria-describedby={erros.prazo ? `${id}-prazo-erro` : undefined}
              // Data escolhida à mão deixa de seguir o início do PDI.
              onChange={(e) =>
                mudar({ prazo: e.target.value, prazoRelativoMes: null })
              }
            />
            {erros.prazo ? (
              <p id={`${id}-prazo-erro`} className="pdi-erro">
                {erros.prazo}
              </p>
            ) : ponto.prazoRelativoMes ? (
              <p className="pdi-ajuda">
                Segue o início do PDI (até o {ponto.prazoRelativoMes}º mês).
              </p>
            ) : null}
          </div>
        </div>
        <div className="pdi-campo-grupo">
          <span className="pdi-rotulo" aria-hidden="true">
            Descrição
          </span>
          <EditorDeTexto
            rotulo="Descrição do ponto"
            valor={ponto.descricao}
            maximo={LIMITES.descricao}
            placeholder="O que a pessoa vai desenvolver e como. Cole o link do curso, artigo ou vídeo."
            descricaoId={`${id}-descricao-ajuda`}
            onMudar={(descricao) => mudar({ descricao })}
          />
          <p id={`${id}-descricao-ajuda`} className="pdi-ajuda">
            Links de cursos, artigos ou vídeos podem ir aqui. Use a barra para
            formatar.
          </p>
        </div>
        <fieldset className="pdi-entregaveis-editor">
          <legend className="pdi-entregaveis-editor__legenda">
            <span className="pdi-entregaveis-editor__titulo">Entregáveis</span>
            <span className="pdi-entregaveis-editor__qtd">
              {plural(ponto.entregaveis.length, "item", "itens")}
            </span>
          </legend>
          <p className="pdi-ajuda pdi-entregaveis-editor__ajuda">
            O que precisa ser entregue para o ponto contar como concluído.
          </p>
          <div className="pdi-entregaveis-editor__cabeca" aria-hidden="true">
            <span />
            <span>Peso</span>
          </div>
          {ponto.entregaveis.map((e, i) => (
            <div key={e.chave} className="pdi-entregaveis-editor__linha">
              <div className="pdi-campo-grupo pdi-campo-grupo--largo">
                <input
                  className="pdi-campo"
                  data-entregavel={e.chave}
                  value={e.titulo}
                  maxLength={LIMITES.tituloEntregavel}
                  placeholder="Ex.: Certificado de conclusão"
                  aria-label={`Entregável ${i + 1}`}
                  aria-invalid={erros.entregaveis?.[i] ? true : undefined}
                  onChange={(ev) =>
                    mudarEntregaveis(
                      ponto.entregaveis.map((x, j) =>
                        j === i ? { ...x, titulo: ev.target.value } : x,
                      ),
                    )
                  }
                />
                {erros.entregaveis?.[i] ? (
                  <p className="pdi-erro">{erros.entregaveis[i]}</p>
                ) : null}
              </div>
              <span
                className={
                  e.pesoManual
                    ? "pdi-peso-campo pdi-peso-campo--manual"
                    : "pdi-peso-campo"
                }
              >
                {e.pesoManual ? (
                  <span className="pdi-ponto-manual" aria-hidden="true" />
                ) : null}
                <CampoDePeso
                  peso={e.peso}
                  rotulo={`Peso do entregável ${i + 1}, em %`}
                  desabilitado={ponto.entregaveis.length === 1}
                  onAplicar={(valor) => {
                    const pesos = rebalancearPesos(ponto.entregaveis, i, valor);
                    mudarEntregaveis(
                      ponto.entregaveis.map((x, j) => ({ ...x, ...pesos[j]! })),
                    );
                  }}
                />
                <span className="pdi-sufixo" aria-hidden="true">
                  %
                </span>
              </span>
              <button
                type="button"
                className="pdi-icone-botao"
                aria-label={`Remover o entregável ${i + 1}`}
                disabled={ponto.entregaveis.length === 1}
                onClick={() =>
                  mudarEntregaveis(
                    redividir(ponto.entregaveis.filter((_, j) => j !== i)),
                  )
                }
              >
                <IconeRemover tamanho={16} />
              </button>
            </div>
          ))}
          {erros.semEntregaveis ? (
            <p className="pdi-erro">{erros.semEntregaveis}</p>
          ) : null}
          <div className="pdi-entregaveis-editor__rodape">
            {ponto.entregaveis.length < LIMITES.entregaveisPorPonto ? (
              <button
                type="button"
                className="pdi-link"
                onClick={() => {
                  const novo = entregavelVazio();
                  // O foco vai para o campo do entregável novo (P1-06).
                  focarEntregavel.current = novo.chave;
                  mudarEntregaveis(redividir([...ponto.entregaveis, novo]));
                }}
              >
                <IconeMais tamanho={14} />
                Adicionar entregável
              </button>
            ) : (
              <span className="pdi-ajuda">Até 20 entregáveis por ponto.</span>
            )}
            <span className="pdi-entregaveis-editor__total">
              {manual ? (
                <>
                  <span className="pdi-manual">
                    <span className="pdi-ponto-manual" aria-hidden="true" />
                    editado à mão
                  </span>
                  <button
                    type="button"
                    className="pdi-link"
                    onClick={() =>
                      mudarEntregaveis(redividir(ponto.entregaveis))
                    }
                  >
                    Dividir igualmente
                  </button>
                </>
              ) : (
                <span className="pdi-ajuda">Divididos igualmente</span>
              )}
              <span
                className={
                  total === 100 ? "pdi-total pdi-total--ok" : "pdi-total"
                }
              >
                {total === 100 ? <IconeVisto tamanho={12} /> : null}
                Total {total}%
              </span>
            </span>
          </div>
        </fieldset>
      </div>
      <footer className="pdi-editor-ponto__rodape">
        <span
          className="pdi-editor-ponto__nota"
          role={qtdErros > 0 ? "alert" : undefined}
        >
          {qtdErros > 0 ? (
            <span className="pdi-erro">
              Revise {plural(qtdErros, "item", "itens")} para salvar o ponto.
            </span>
          ) : (
            <>
              <IconeInformacao tamanho={14} />O progresso do ponto é a soma dos
              pesos dos entregáveis concluídos.
            </>
          )}
        </span>
        <Button type="button" variant="secondary" onClick={onCancelar}>
          Cancelar
        </Button>
        <Button type="button" variant="primary" onClick={salvar}>
          Salvar ponto
        </Button>
      </footer>
    </div>
  );
}

/**
 * O peso de um entregável: o que se digita fica no campo enquanto ele tem o
 * foco; todo número de 1 a 100 já redistribui os demais. Campo vazio (no meio
 * da digitação) não muda nada; ao sair, o campo mostra o peso que valeu.
 */
function CampoDePeso({
  peso,
  rotulo,
  desabilitado,
  onAplicar,
}: {
  readonly peso: number;
  readonly rotulo: string;
  readonly desabilitado: boolean;
  readonly onAplicar: (valor: number) => void;
}) {
  const [texto, setTexto] = useState<string | null>(null);
  // O peso mudou por fora (dividir igualmente, outro campo): vale o novo.
  useEffect(() => {
    setTexto((t) => (t !== null && t !== "" && Number(t) !== peso ? null : t));
  }, [peso]);
  return (
    <input
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      maxLength={3}
      className="pdi-campo pdi-campo--peso"
      value={texto ?? String(peso)}
      aria-label={rotulo}
      disabled={desabilitado}
      onFocus={(ev) => ev.target.select()}
      onChange={(ev) => {
        const limpo = ev.target.value.replace(/\D/g, "");
        setTexto(limpo);
        const valor = Number(limpo);
        if (limpo !== "" && valor >= 1) onAplicar(valor);
      }}
      onBlur={() => setTexto(null)}
      onKeyDown={(ev) => {
        if (ev.key === "Enter") {
          ev.preventDefault();
          setTexto(null);
        }
      }}
    />
  );
}

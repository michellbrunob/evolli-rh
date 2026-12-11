/**
 * T218 — criar e editar um modelo de PDI da empresa: dados (nome, foco,
 * descrição, título sugerido, público, duração e cadência das conversas) e
 * as competências — as 7 categorias padrão em acordeão, cada uma com os
 * pontos (título, prazo relativo "até o Nº mês", descrição e entregáveis
 * com peso). Os pesos dividem igualmente ao adicionar; editar um à mão
 * redistribui o restante, com "Dividir igualmente" para voltar.
 */
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { FormActions, StatusBadge } from "../../components";
import { Button, IconButton, ListaDeEscolha } from "../../ui";
import {
  IconeAbrir,
  IconeDescer,
  IconeEditar,
  IconeFechar,
  IconeInformacao,
  IconeMais,
  IconeRemover,
  IconeSubir,
  IconeVoltar,
} from "../../ui/icones";
import { plural } from "../../format/plural";
import { useEdicaoEmAndamento } from "../../app/edicoesPendentes";
import { useGuardaDeSaida } from "../../app/guardaDeSaida";
import { useAvisar } from "../pesquisas/avisos";
import type { FocoPdi } from "../../api/listaDePdisClient";
import {
  AJUDA_DA_CATEGORIA,
  CADENCIAS_PDI,
  FOCOS_PDI,
  LIMITE_ENTREGAVEIS,
  LIMITE_TITULO_PONTO,
  ROTULO_DA_CADENCIA,
  ROTULO_DO_FOCO,
  conferirModelo,
  conferirPonto,
  contagensDoModeloEmEdicao,
  conversasNoPeriodo,
  corpoDoModelo,
  dividirIgualmente,
  editarPeso,
  entregavelVazio,
  modeloEmEdicao,
  modeloVazio,
  pontoVazio,
  rotuloDaDuracao,
  rotuloDoPrazoRelativo,
  somaDosPesos,
  type ErrosDoModelo,
  type ErrosDoPonto,
  type ModeloEmEdicao,
  type PontoEmEdicao,
} from "./regrasDeDesenvolvimento";
import type { ServicoDeDesenvolvimento } from "./servicoDeDesenvolvimento";
import type { RotaDeDesenvolvimento } from "./rotasDeDesenvolvimento";
import { DESENVOLVIMENTO_TITULO_ID } from "./ListaDePdis";

export const ROTULO_DA_EDICAO_DO_MODELO = "Modelo de PDI";

const DURACOES = Array.from({ length: 24 }, (_, i) => i + 1);

/** Onde está o formulário de ponto aberto (um por vez). */
type PontoAberto = {
  readonly categoria: number;
  readonly indice: number | null;
} | null;

export function EditorDeModelo({
  servico,
  modeloId,
  onNavegar,
}: {
  readonly servico: ServicoDeDesenvolvimento;
  /** Ausente: novo modelo. */
  readonly modeloId?: string;
  readonly onNavegar: (rota: RotaDeDesenvolvimento) => void;
}) {
  const avisar = useAvisar();
  const guarda = useGuardaDeSaida();
  const [modelo, setModelo] = useState<ModeloEmEdicao | null>(
    modeloId ? null : modeloVazio,
  );
  const [original, setOriginal] = useState<string>(() =>
    modeloId ? "" : JSON.stringify(corpoDoModelo(modeloVazio())),
  );
  const [falhou, setFalhou] = useState<
    false | "erro" | "so-leitura" | "nao-encontrado"
  >(false);
  const [aberto, setAberto] = useState<PontoAberto>(null);
  const [expandidas, setExpandidas] = useState<ReadonlySet<number>>(
    () => new Set([0]),
  );
  const [erros, setErros] = useState<ErrosDoModelo>({});
  const [salvando, setSalvando] = useState(false);
  const [erroDoEnvio, setErroDoEnvio] = useState<string | null>(null);
  const nomeRef = useRef<HTMLInputElement>(null);
  const idBase = useId();

  useEffect(() => {
    if (!modeloId) return;
    let vivo = true;
    Promise.resolve(servico.obterModelo(modeloId))
      .then((d) => {
        if (!vivo) return;
        if (!d.editavel) {
          setFalhou("so-leitura");
          return;
        }
        const m = modeloEmEdicao(d);
        setModelo(m);
        setOriginal(JSON.stringify(corpoDoModelo(m)));
        setExpandidas(
          new Set(
            m.categorias
              .map((c, i) => (c.pontos.length > 0 ? i : -1))
              .filter((i) => i >= 0),
          ),
        );
      })
      .catch((e: unknown) => {
        if (!vivo) return;
        const status = (e as { status?: number } | null)?.status;
        setFalhou(status === 404 ? "nao-encontrado" : "erro");
      });
    return () => {
      vivo = false;
    };
  }, [servico, modeloId]);

  const pendente =
    modelo !== null &&
    (aberto !== null || JSON.stringify(corpoDoModelo(modelo)) !== original);
  useEdicaoEmAndamento(ROTULO_DA_EDICAO_DO_MODELO, { pendente, salvando });

  const destinoDeSaida: RotaDeDesenvolvimento = modeloId
    ? { tela: "modelo", id: modeloId }
    : { tela: "modelos", origem: "empresa" };
  const sair = () =>
    guarda.solicitarSaida({ executar: () => onNavegar(destinoDeSaida) });

  if (falhou) {
    return (
      <div className="desenvolvimento">
        <Cabecalho
          titulo="Editar modelo"
          onVoltar={() => onNavegar(destinoDeSaida)}
        />
        <div className="desenvolvimento__caixa-erro" role="alert">
          <p>
            {falhou === "so-leitura"
              ? "Modelos do sistema são só leitura. Duplique para a empresa para mudar."
              : falhou === "nao-encontrado"
                ? "Modelo não encontrado. Ele pode ter sido arquivado."
                : "Não foi possível carregar o modelo."}
          </p>
          <Button
            onClick={() => onNavegar({ tela: "modelos", origem: "empresa" })}
          >
            Ver modelos
          </Button>
        </div>
      </div>
    );
  }

  if (!modelo) {
    return (
      <div className="desenvolvimento">
        <Cabecalho
          titulo="Editar modelo"
          onVoltar={() => onNavegar(destinoDeSaida)}
        />
        <div
          className="desenvolvimento__esqueleto"
          role="status"
          aria-label="Carregando modelo…"
        >
          <span className="desenvolvimento__esqueleto-linha" />
          <span className="desenvolvimento__esqueleto-linha" />
        </div>
      </div>
    );
  }

  const m = modelo;
  const mudar = (parcial: Partial<ModeloEmEdicao>) => {
    setModelo({ ...m, ...parcial });
    setErroDoEnvio(null);
    if (parcial.nome !== undefined && erros.nome)
      setErros(({ nome: _nome, ...resto }) => resto);
  };
  const contagens = contagensDoModeloEmEdicao(m);

  function salvarPonto(
    categoria: number,
    indice: number | null,
    p: PontoEmEdicao,
  ) {
    const categorias = m.categorias.map((c, i) => {
      if (i !== categoria) return c;
      const pontos = [...c.pontos];
      if (indice === null) pontos.push(p);
      else pontos[indice] = p;
      return { ...c, pontos };
    });
    setModelo({ ...m, categorias });
    setAberto(null);
    if (erros.plano) setErros(({ plano: _plano, ...resto }) => resto);
  }

  function removerPonto(categoria: number, indice: number) {
    setModelo({
      ...m,
      categorias: m.categorias.map((c, i) =>
        i === categoria
          ? { ...c, pontos: c.pontos.filter((_, j) => j !== indice) }
          : c,
      ),
    });
  }

  function moverPonto(categoria: number, indice: number, passo: -1 | 1) {
    setModelo({
      ...m,
      categorias: m.categorias.map((c, i) => {
        if (i !== categoria) return c;
        const pontos = [...c.pontos];
        const alvo = indice + passo;
        if (alvo < 0 || alvo >= pontos.length) return c;
        [pontos[indice], pontos[alvo]] = [pontos[alvo]!, pontos[indice]!];
        return { ...c, pontos };
      }),
    });
  }

  async function salvar() {
    const conferido = conferirModelo(m);
    setErros(conferido);
    if (conferido.nome) {
      nomeRef.current?.focus();
      return;
    }
    if (conferido.plano) return;
    if (aberto !== null) {
      setErroDoEnvio(
        "Salve ou cancele o ponto aberto antes de salvar o modelo.",
      );
      return;
    }
    setSalvando(true);
    setErroDoEnvio(null);
    try {
      const corpo = corpoDoModelo(m);
      const salvo = modeloId
        ? await servico.alterarModelo(modeloId, corpo)
        : await servico.criarModelo(corpo);
      setOriginal(JSON.stringify(corpo));
      avisar(modeloId ? "Modelo salvo." : `Modelo ${salvo.nome} criado.`);
      onNavegar({ tela: "modelo", id: salvo.id });
    } catch (e) {
      const erro = e as {
        status?: number;
        erros?: readonly { campo: string }[];
      };
      setErroDoEnvio(
        erro.status === 422
          ? erro.erros?.some((x) => x.campo === "nome")
            ? "Revise o nome do modelo."
            : "Revise os pontos do modelo: algum campo não foi aceito."
          : erro.status === 404
            ? "Este modelo não está mais disponível."
            : "Não foi possível salvar o modelo. Tente de novo.",
      );
      setSalvando(false);
    }
  }

  const idNome = `${idBase}-nome`;
  const idFoco = `${idBase}-foco`;
  const idDescricao = `${idBase}-descricao`;
  const idTitulo = `${idBase}-titulo`;
  const idPublico = `${idBase}-publico`;
  const idDuracao = `${idBase}-duracao`;

  return (
    <div className="desenvolvimento">
      <header className="desenvolvimento__cabecalho">
        <IconButton
          className="desenvolvimento__voltar"
          label="Voltar sem salvar"
          icon={<IconeVoltar tamanho={16} />}
          onClick={sair}
        />
        <div className="desenvolvimento__titulos">
          <h1
            id={DESENVOLVIMENTO_TITULO_ID}
            className="desenvolvimento__titulo"
            tabIndex={-1}
          >
            {modeloId ? "Editar modelo" : "Novo modelo"}
          </h1>
          <p className="desenvolvimento__subtitulo">Modelo da empresa</p>
        </div>
        <div className="desenvolvimento__acoes-topo">
          <Button onClick={sair} disabled={salvando}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            onClick={() => void salvar()}
            disabled={salvando}
            aria-busy={salvando}
          >
            {salvando ? "Salvando…" : "Salvar modelo"}
          </Button>
        </div>
      </header>

      {erroDoEnvio ? (
        <p
          className="desenvolvimento__erro desenvolvimento__erro--caixa"
          role="alert"
        >
          {erroDoEnvio}
        </p>
      ) : null}

      <section
        className="desenvolvimento__caixa desenvolvimento__formulario"
        aria-labelledby={`${idBase}-dados`}
      >
        <div>
          <h2 id={`${idBase}-dados`} className="desenvolvimento__caixa-titulo">
            Dados do modelo
          </h2>
          <p className="desenvolvimento__suave">
            Como o modelo aparece na lista e o que ele preenche no PDI.
          </p>
        </div>
        <div className="desenvolvimento__linha-campos">
          <div className="desenvolvimento__campo desenvolvimento__campo--largo">
            <label htmlFor={idNome}>Nome</label>
            <input
              ref={nomeRef}
              id={idNome}
              className="desenvolvimento__entrada"
              value={m.nome}
              maxLength={120}
              placeholder="Ex.: Analista de RH: crescer no cargo"
              aria-invalid={erros.nome ? true : undefined}
              aria-describedby={erros.nome ? `${idNome}-erro` : undefined}
              onChange={(e) => mudar({ nome: e.target.value })}
            />
            {erros.nome ? (
              <p id={`${idNome}-erro`} className="desenvolvimento__erro">
                {erros.nome}
              </p>
            ) : null}
          </div>
          <div className="desenvolvimento__campo">
            <span id={idFoco}>Foco</span>
            <ListaDeEscolha
              aria-labelledby={idFoco}
              opcoes={FOCOS_PDI.map((f) => ({
                valor: f,
                rotulo: ROTULO_DO_FOCO[f],
              }))}
              valor={m.foco ?? ""}
              onMudar={(v) => mudar({ foco: v as FocoPdi })}
            />
          </div>
        </div>
        <div className="desenvolvimento__campo">
          <label htmlFor={idDescricao}>Descrição</label>
          <textarea
            id={idDescricao}
            className="desenvolvimento__entrada desenvolvimento__texto"
            rows={3}
            maxLength={2000}
            value={m.descricao}
            placeholder="Para quem é o modelo e o que a pessoa desenvolve com ele."
            aria-describedby={`${idDescricao}-ajuda`}
            onChange={(e) => mudar({ descricao: e.target.value })}
          />
          <p id={`${idDescricao}-ajuda`} className="desenvolvimento__suave">
            Aparece na página do modelo.
          </p>
        </div>
        <div className="desenvolvimento__linha-campos">
          <div className="desenvolvimento__campo desenvolvimento__campo--largo">
            <label htmlFor={idTitulo}>Título sugerido para o PDI</label>
            <input
              id={idTitulo}
              className="desenvolvimento__entrada"
              value={m.tituloSugerido}
              maxLength={120}
              placeholder="Ex.: Crescer como analista de RH"
              aria-describedby={`${idTitulo}-ajuda`}
              onChange={(e) => mudar({ tituloSugerido: e.target.value })}
            />
            <p id={`${idTitulo}-ajuda`} className="desenvolvimento__suave">
              Opcional. Vem preenchido no Novo PDI e pode ser trocado.
            </p>
          </div>
        </div>
        <div className="desenvolvimento__linha-campos">
          <div className="desenvolvimento__campo desenvolvimento__campo--largo">
            <label htmlFor={idPublico}>Público</label>
            <input
              id={idPublico}
              className="desenvolvimento__entrada"
              value={m.publico}
              maxLength={200}
              placeholder="Ex.: Analistas de RH e Atendimento"
              aria-describedby={`${idPublico}-ajuda`}
              onChange={(e) => mudar({ publico: e.target.value })}
            />
            <p id={`${idPublico}-ajuda`} className="desenvolvimento__suave">
              Só orienta a escolha: qualquer pessoa pode receber o modelo.
            </p>
          </div>
          <div className="desenvolvimento__campo">
            <span id={idDuracao}>Duração padrão</span>
            <ListaDeEscolha
              aria-labelledby={idDuracao}
              opcoes={DURACOES.map((d) => ({
                valor: String(d),
                rotulo: rotuloDaDuracao(d),
              }))}
              valor={String(m.duracaoMeses)}
              onMudar={(v) => mudar({ duracaoMeses: Number(v) })}
            />
          </div>
          <div className="desenvolvimento__campo">
            <span id={`${idBase}-cadencia`}>Conversas</span>
            <div
              className="desenvolvimento__segmentos"
              role="radiogroup"
              aria-labelledby={`${idBase}-cadencia`}
            >
              {CADENCIAS_PDI.map((c) => (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={m.cadencia === c}
                  tabIndex={m.cadencia === c ? 0 : -1}
                  className="desenvolvimento__segmento"
                  onClick={() => mudar({ cadencia: c })}
                  onKeyDown={(e) => {
                    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
                    e.preventDefault();
                    const i = CADENCIAS_PDI.indexOf(c);
                    const n = CADENCIAS_PDI.length;
                    const outra =
                      CADENCIAS_PDI[
                        (i + (e.key === "ArrowRight" ? 1 : n - 1)) % n
                      ]!;
                    mudar({ cadencia: outra });
                    (
                      e.currentTarget.parentElement?.querySelector(
                        `[data-cadencia="${outra}"]`,
                      ) as HTMLElement | null
                    )?.focus();
                  }}
                  data-cadencia={c}
                >
                  {ROTULO_DA_CADENCIA[c]}
                </button>
              ))}
            </div>
            <p className="desenvolvimento__suave">
              {`${ROTULO_DA_CADENCIA[m.cadencia]}: ${plural(conversasNoPeriodo(m.cadencia, m.duracaoMeses), "conversa", "conversas")} em ${rotuloDaDuracao(m.duracaoMeses)}`}
            </p>
          </div>
        </div>
      </section>

      <section
        className="desenvolvimento__caixa desenvolvimento__formulario"
        aria-labelledby={`${idBase}-competencias`}
      >
        <div className="desenvolvimento__caixa-topo">
          <div>
            <h2
              id={`${idBase}-competencias`}
              className="desenvolvimento__caixa-titulo"
            >
              Competências a desenvolver
            </h2>
            <p className="desenvolvimento__suave">
              Organize o modelo em categorias. Em cada uma, os pontos e o que
              precisa ser entregue. Os prazos contam do início do PDI.
            </p>
          </div>
          <span className="desenvolvimento__suave" aria-live="polite">
            {`${plural(contagens.categorias, "categoria", "categorias")} · ${plural(contagens.pontos, "ponto", "pontos")} · ${plural(contagens.entregaveis, "entregável", "entregáveis")}`}
          </span>
        </div>
        {erros.plano ? (
          <p className="desenvolvimento__erro" role="alert">
            {erros.plano}
          </p>
        ) : null}
        {m.categorias.map((c, ci) => {
          const idCat = `${idBase}-cat-${ci}`;
          const expandida = expandidas.has(ci) || aberto?.categoria === ci;
          const entregaveis = c.pontos.reduce(
            (s, p) => s + p.entregaveis.length,
            0,
          );
          const numeroInicial = m.categorias
            .slice(0, ci)
            .reduce((s, x) => s + x.pontos.length, 0);
          return (
            <section
              key={c.chave ?? c.nome}
              className="desenvolvimento__acordeao"
            >
              <h3 className="desenvolvimento__acordeao-titulo">
                <button
                  type="button"
                  aria-expanded={expandida}
                  aria-controls={`${idCat}-corpo`}
                  onClick={() =>
                    setExpandidas((s) => {
                      const n = new Set(s);
                      if (n.has(ci)) n.delete(ci);
                      else n.add(ci);
                      return n;
                    })
                  }
                >
                  <span
                    className="desenvolvimento__acordeao-seta"
                    aria-hidden="true"
                  >
                    <IconeAbrir tamanho={14} />
                  </span>
                  <span className="desenvolvimento__pessoa-texto">
                    <span className="desenvolvimento__forte">{c.nome}</span>
                    <span className="desenvolvimento__suave">
                      {c.pontos.length === 0
                        ? "Nenhum ponto ainda"
                        : `${plural(c.pontos.length, "ponto", "pontos")} · ${plural(entregaveis, "entregável", "entregáveis")}`}
                    </span>
                  </span>
                </button>
              </h3>
              {expandida ? (
                <div
                  id={`${idCat}-corpo`}
                  className="desenvolvimento__acordeao-corpo"
                >
                  {c.chave && AJUDA_DA_CATEGORIA[c.chave] ? (
                    <p className="desenvolvimento__suave">
                      {AJUDA_DA_CATEGORIA[c.chave]}
                    </p>
                  ) : null}
                  {c.pontos.map((p, pi) =>
                    aberto?.categoria === ci && aberto.indice === pi ? (
                      <FormularioDoPonto
                        key={p.chaveLocal}
                        categoria={c.nome}
                        inicial={p}
                        duracaoMeses={m.duracaoMeses}
                        editando
                        onCancelar={() => setAberto(null)}
                        onSalvar={(novo) => salvarPonto(ci, pi, novo)}
                      />
                    ) : (
                      <PontoSalvo
                        key={p.chaveLocal}
                        numero={numeroInicial + pi + 1}
                        ponto={p}
                        foraDoPeriodo={
                          p.prazoMes !== null && p.prazoMes > m.duracaoMeses
                        }
                        primeiro={pi === 0}
                        ultimo={pi === c.pontos.length - 1}
                        desabilitado={aberto !== null}
                        onEditar={() =>
                          setAberto({ categoria: ci, indice: pi })
                        }
                        onRemover={() => removerPonto(ci, pi)}
                        onMover={(passo) => moverPonto(ci, pi, passo)}
                      />
                    ),
                  )}
                  {aberto?.categoria === ci && aberto.indice === null ? (
                    <FormularioDoPonto
                      categoria={c.nome}
                      inicial={pontoVazio()}
                      duracaoMeses={m.duracaoMeses}
                      onCancelar={() => setAberto(null)}
                      onSalvar={(novo) => salvarPonto(ci, null, novo)}
                    />
                  ) : (
                    <button
                      type="button"
                      className="desenvolvimento__adicionar"
                      disabled={aberto !== null}
                      onClick={() => setAberto({ categoria: ci, indice: null })}
                    >
                      <IconeMais tamanho={16} />
                      {`Adicionar ponto em ${c.nome}`}
                    </button>
                  )}
                </div>
              ) : null}
            </section>
          );
        })}
      </section>
    </div>
  );
}

function Cabecalho({
  titulo,
  onVoltar,
}: {
  readonly titulo: string;
  readonly onVoltar: () => void;
}) {
  return (
    <header className="desenvolvimento__cabecalho">
      <IconButton
        className="desenvolvimento__voltar"
        label="Voltar para os modelos"
        icon={<IconeVoltar tamanho={16} />}
        onClick={onVoltar}
      />
      <div className="desenvolvimento__titulos">
        <h1
          id={DESENVOLVIMENTO_TITULO_ID}
          className="desenvolvimento__titulo"
          tabIndex={-1}
        >
          {titulo}
        </h1>
      </div>
    </header>
  );
}

function PontoSalvo({
  numero,
  ponto: p,
  foraDoPeriodo,
  primeiro,
  ultimo,
  desabilitado,
  onEditar,
  onRemover,
  onMover,
}: {
  readonly numero: number;
  readonly ponto: PontoEmEdicao;
  readonly foraDoPeriodo: boolean;
  readonly primeiro: boolean;
  readonly ultimo: boolean;
  readonly desabilitado: boolean;
  readonly onEditar: () => void;
  readonly onRemover: () => void;
  readonly onMover: (passo: -1 | 1) => void;
}) {
  return (
    <article
      className="desenvolvimento__ponto"
      aria-label={`Ponto ${numero}: ${p.titulo}`}
    >
      <div className="desenvolvimento__ponto-topo">
        <span className="desenvolvimento__ponto-numero" aria-hidden="true">
          {numero}
        </span>
        <span className="desenvolvimento__forte">{p.titulo}</span>
        {foraDoPeriodo ? (
          <StatusBadge variant="danger">
            {`${rotuloDoPrazoRelativo(p.prazoMes)}: depois do fim`}
          </StatusBadge>
        ) : (
          <span className="desenvolvimento__prazo">
            {rotuloDoPrazoRelativo(p.prazoMes)}
          </span>
        )}
        <span className="desenvolvimento__ponto-acoes">
          <IconButton
            variant="subtle"
            label={`Subir ${p.titulo}`}
            icon={<IconeSubir tamanho={16} />}
            disabled={desabilitado || primeiro}
            onClick={() => onMover(-1)}
          />
          <IconButton
            variant="subtle"
            label={`Descer ${p.titulo}`}
            icon={<IconeDescer tamanho={16} />}
            disabled={desabilitado || ultimo}
            onClick={() => onMover(1)}
          />
          <IconButton
            variant="subtle"
            label={`Editar ${p.titulo}`}
            icon={<IconeEditar tamanho={16} />}
            disabled={desabilitado}
            onClick={onEditar}
          />
          <IconButton
            variant="subtle"
            label={`Remover ${p.titulo}`}
            icon={<IconeRemover tamanho={16} />}
            disabled={desabilitado}
            onClick={onRemover}
          />
        </span>
      </div>
      {p.descricao.trim() ? (
        <p className="desenvolvimento__texto-longo">{p.descricao}</p>
      ) : null}
      <ul
        className="desenvolvimento__entregaveis"
        aria-label={`Entregáveis de ${p.titulo}`}
      >
        {p.entregaveis.map((e) => (
          <li key={e.chaveLocal}>
            <span>{e.titulo}</span>
            <span className="desenvolvimento__peso">{`${e.peso}%`}</span>
          </li>
        ))}
      </ul>
    </article>
  );
}

function FormularioDoPonto({
  categoria,
  inicial,
  duracaoMeses,
  editando = false,
  onCancelar,
  onSalvar,
}: {
  readonly categoria: string;
  readonly inicial: PontoEmEdicao;
  readonly duracaoMeses: number;
  readonly editando?: boolean;
  readonly onCancelar: () => void;
  readonly onSalvar: (p: PontoEmEdicao) => void;
}) {
  const [p, setP] = useState<PontoEmEdicao>(inicial);
  const [erros, setErros] = useState<ErrosDoPonto>({});
  const [tentou, setTentou] = useState(false);
  const tituloRef = useRef<HTMLInputElement>(null);
  const idBase = useId();

  useEffect(() => {
    tituloRef.current?.focus();
  }, []);

  const mudar = (novo: PontoEmEdicao) => {
    setP(novo);
    if (tentou) setErros(conferirPonto(novo, duracaoMeses));
  };
  const manual = p.entregaveis.some((e) => e.pesoManual);
  const soma = somaDosPesos(p.entregaveis);
  const opcoesDePrazo = useMemo(
    () =>
      Array.from(
        { length: Math.max(duracaoMeses, p.prazoMes ?? 0) },
        (_, i) => ({
          valor: String(i + 1),
          rotulo: `Até o ${i + 1}º mês`,
        }),
      ),
    [duracaoMeses, p.prazoMes],
  );

  function salvar() {
    const conferido = conferirPonto(p, duracaoMeses);
    setTentou(true);
    setErros(conferido);
    if (conferido.titulo) {
      tituloRef.current?.focus();
      return;
    }
    if (Object.keys(conferido).length > 0) return;
    onSalvar({ ...p, titulo: p.titulo.trim() });
  }

  const idTitulo = `${idBase}-titulo`;
  const idPrazo = `${idBase}-prazo`;
  const idDescricao = `${idBase}-descricao`;
  const quantosErros = Object.keys(erros).length;

  return (
    <div
      className="desenvolvimento__ponto-form"
      role="group"
      aria-labelledby={`${idBase}-titulo-form`}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !e.defaultPrevented) {
          e.preventDefault();
          onCancelar();
        }
      }}
    >
      <div className="desenvolvimento__ponto-form-topo">
        <h4 id={`${idBase}-titulo-form`} className="desenvolvimento__forte">
          {editando ? "Editar ponto" : `Novo ponto em ${categoria}`}
        </h4>
        <IconButton
          variant="subtle"
          label="Fechar sem salvar o ponto"
          icon={<IconeFechar tamanho={16} />}
          onClick={onCancelar}
        />
      </div>
      <div className="desenvolvimento__linha-campos">
        <div className="desenvolvimento__campo desenvolvimento__campo--largo">
          <span className="desenvolvimento__rotulo-com-contador">
            <label htmlFor={idTitulo}>Título</label>
            <span className="desenvolvimento__suave" aria-hidden="true">
              {`${p.titulo.length}/${LIMITE_TITULO_PONTO}`}
            </span>
          </span>
          <input
            ref={tituloRef}
            id={idTitulo}
            className="desenvolvimento__entrada"
            value={p.titulo}
            maxLength={LIMITE_TITULO_PONTO}
            placeholder="Ex.: Curso de departamento pessoal avançado"
            aria-invalid={erros.titulo ? true : undefined}
            aria-describedby={erros.titulo ? `${idTitulo}-erro` : undefined}
            onChange={(e) => mudar({ ...p, titulo: e.target.value })}
          />
          {erros.titulo ? (
            <p id={`${idTitulo}-erro`} className="desenvolvimento__erro">
              {erros.titulo}
            </p>
          ) : null}
        </div>
        <div className="desenvolvimento__campo">
          <span id={idPrazo}>Prazo</span>
          <ListaDeEscolha
            aria-labelledby={idPrazo}
            vazio="Escolha o prazo"
            opcoes={opcoesDePrazo}
            valor={p.prazoMes === null ? "" : String(p.prazoMes)}
            {...(erros.prazo
              ? { "aria-invalid": true, "aria-describedby": `${idPrazo}-erro` }
              : {})}
            onMudar={(v) => mudar({ ...p, prazoMes: Number(v) })}
          />
          {erros.prazo ? (
            <p id={`${idPrazo}-erro`} className="desenvolvimento__erro">
              {erros.prazo}
            </p>
          ) : null}
        </div>
      </div>
      <div className="desenvolvimento__campo">
        <label htmlFor={idDescricao}>Descrição</label>
        <textarea
          id={idDescricao}
          className="desenvolvimento__entrada desenvolvimento__texto"
          rows={3}
          maxLength={5000}
          value={p.descricao}
          placeholder="O que a pessoa vai desenvolver e como. Cole o link do curso, artigo ou vídeo."
          onChange={(e) => mudar({ ...p, descricao: e.target.value })}
        />
      </div>
      <fieldset className="desenvolvimento__caixa-entregaveis">
        <legend className="desenvolvimento__entregaveis-topo">
          <span>
            <span className="desenvolvimento__forte">Entregáveis</span>{" "}
            <span className="desenvolvimento__suave">
              {plural(p.entregaveis.length, "item", "itens")}
            </span>
          </span>
        </legend>
        <p className="desenvolvimento__suave">
          O que precisa ser entregue para o ponto contar como concluído.
        </p>
        <div
          className="desenvolvimento__entregaveis-cabecalho"
          aria-hidden="true"
        >
          <span />
          <span>Peso</span>
        </div>
        <ul className="desenvolvimento__entregaveis-edicao">
          {p.entregaveis.map((e, i) => (
            <li key={e.chaveLocal}>
              <input
                className="desenvolvimento__entrada"
                aria-label={`Título do entregável ${i + 1}`}
                value={e.titulo}
                maxLength={120}
                placeholder="Ex.: Certificado de conclusão"
                onChange={(ev) =>
                  mudar({
                    ...p,
                    entregaveis: p.entregaveis.map((x, j) =>
                      j === i ? { ...x, titulo: ev.target.value } : x,
                    ),
                  })
                }
              />
              <span className="desenvolvimento__com-sufixo">
                <input
                  className="desenvolvimento__entrada"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={100}
                  aria-label={`Peso do entregável ${i + 1}, em porcentagem`}
                  value={e.peso}
                  disabled={p.entregaveis.length === 1}
                  onChange={(ev) => {
                    const valor = Number(ev.target.value);
                    if (!Number.isFinite(valor)) return;
                    mudar({
                      ...p,
                      entregaveis: editarPeso(p.entregaveis, i, valor),
                    });
                  }}
                />
                <span aria-hidden="true">%</span>
              </span>
              <IconButton
                variant="subtle"
                label={`Remover o entregável ${i + 1}`}
                icon={<IconeRemover tamanho={16} />}
                disabled={p.entregaveis.length === 1}
                onClick={() =>
                  mudar({
                    ...p,
                    entregaveis: dividirIgualmente(
                      p.entregaveis.filter((_, j) => j !== i),
                    ),
                  })
                }
              />
            </li>
          ))}
        </ul>
        <div className="desenvolvimento__entregaveis-rodape">
          <Button
            variant="subtle"
            disabled={p.entregaveis.length >= LIMITE_ENTREGAVEIS}
            onClick={() =>
              mudar({
                ...p,
                entregaveis: dividirIgualmente([
                  ...p.entregaveis,
                  entregavelVazio(),
                ]),
              })
            }
          >
            <IconeMais tamanho={16} />
            Adicionar entregável
          </Button>
          <span className="desenvolvimento__entregaveis-total">
            {manual ? (
              <Button
                variant="subtle"
                onClick={() =>
                  mudar({ ...p, entregaveis: dividirIgualmente(p.entregaveis) })
                }
              >
                Dividir igualmente
              </Button>
            ) : (
              <span className="desenvolvimento__suave">
                Divididos igualmente
              </span>
            )}
            <StatusBadge variant={soma === 100 ? "success" : "danger"}>
              {`Total ${soma}%`}
            </StatusBadge>
          </span>
        </div>
        {erros.entregaveis ? (
          <p className="desenvolvimento__erro" role="alert">
            {erros.entregaveis}
          </p>
        ) : null}
      </fieldset>
      <div className="desenvolvimento__ponto-form-rodape">
        <span className="desenvolvimento__suave desenvolvimento__com-icone">
          <IconeInformacao tamanho={14} />O progresso do ponto soma o peso dos
          entregáveis entregues.
        </span>
        <FormActions>
          {quantosErros > 0 ? (
            <span className="desenvolvimento__erro" aria-live="polite">
              {plural(quantosErros, "campo precisa", "campos precisam")} de
              atenção
            </span>
          ) : null}
          <Button onClick={onCancelar}>Cancelar</Button>
          <Button variant="primary" onClick={salvar}>
            Salvar ponto
          </Button>
        </FormActions>
      </div>
    </div>
  );
}

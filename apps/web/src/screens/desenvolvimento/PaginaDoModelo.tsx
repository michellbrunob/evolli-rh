/**
 * T218 — a página de um modelo de PDI: sobre, dados (foco, público,
 * duração, conversas, origem, uso), resumo, o plano por categoria com os
 * prazos relativos ("até o 2º mês") e onde o modelo foi usado. O do sistema
 * é só leitura (duplicar para a empresa para mudar); o da empresa se edita
 * e se arquiva.
 */
import { useCallback, useEffect, useState } from "react";
import { EmptyState, StatusBadge } from "../../components";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  IconButton,
} from "../../ui";
import {
  IconeArquivar,
  IconeCopiar,
  IconeEditar,
  IconeMaisAcoes,
  IconeModelo,
  IconeVoltar,
} from "../../ui/icones";
import { plural } from "../../format/plural";
import type { ModeloDePdiDetalhe } from "../../api/modelosDePdiClient";
import { useAvisar } from "../pesquisas/avisos";
import {
  AJUDA_DA_CATEGORIA,
  CADENCIA_NA_FRASE,
  ROTULO_DA_CADENCIA,
  ROTULO_DO_ESTADO,
  ROTULO_DO_FOCO,
  TOM_DO_ESTADO,
  conversasNoPeriodo,
  rotuloDaDuracao,
  rotuloDoPrazoRelativo,
} from "./regrasDeDesenvolvimento";
import type { ServicoDeDesenvolvimento } from "./servicoDeDesenvolvimento";
import type { RotaDeDesenvolvimento } from "./rotasDeDesenvolvimento";
import { DESENVOLVIMENTO_TITULO_ID } from "./ListaDePdis";
import { JanelaDeArquivarModelo } from "./JanelaDeArquivarModelo";

type Aba = "plano" | "uso";

export function PaginaDoModelo({
  servico,
  modeloId,
  podeEditar,
  colaboradorId,
  onNavegar,
}: {
  readonly servico: ServicoDeDesenvolvimento;
  readonly modeloId: string;
  /** Aberto pela galeria da ficha: "Usar em um PDI" já leva a pessoa. */
  readonly colaboradorId?: string | undefined;
  readonly podeEditar: boolean;
  readonly onNavegar: (rota: RotaDeDesenvolvimento) => void;
}) {
  const avisar = useAvisar();
  const [modelo, setModelo] = useState<ModeloDePdiDetalhe | null>(null);
  const [falhou, setFalhou] = useState<false | "erro" | "nao-encontrado">(
    false,
  );
  const [versao, setVersao] = useState(0);
  const [aba, setAba] = useState<Aba>("plano");
  const [arquivar, setArquivar] = useState(false);
  const [duplicando, setDuplicando] = useState(false);

  const recarregar = useCallback(() => setVersao((v) => v + 1), []);
  const comPessoa = colaboradorId ? { colaboradorId } : {};

  useEffect(() => {
    let vivo = true;
    setFalhou(false);
    Promise.resolve(servico.obterModelo(modeloId))
      .then((m) => {
        if (vivo) setModelo(m);
      })
      .catch((e: unknown) => {
        if (!vivo) return;
        const status = (e as { status?: number } | null)?.status;
        setFalhou(status === 404 ? "nao-encontrado" : "erro");
      });
    return () => {
      vivo = false;
    };
  }, [servico, modeloId, versao]);

  const voltar = () =>
    onNavegar({
      tela: "modelos",
      origem: modelo?.origem === "empresa" ? "empresa" : "sistema",
      ...comPessoa,
    });

  async function duplicar() {
    if (!modelo) return;
    setDuplicando(true);
    try {
      const copia = await servico.duplicarModelo(modelo.id);
      avisar(`Modelo ${copia.nome} criado na empresa.`, {
        texto: "A cópia já pode ser editada.",
      });
      onNavegar({ tela: "editarModelo", id: copia.id });
    } catch {
      avisar("Não foi possível duplicar o modelo.", { tom: "erro" });
      setDuplicando(false);
    }
  }

  if (falhou) {
    return (
      <div className="desenvolvimento">
        <CabecalhoSimples onVoltar={voltar} titulo="Modelo de PDI" />
        {falhou === "nao-encontrado" ? (
          <EmptyState
            headingLevel={2}
            icon={<IconeModelo tamanho={20} />}
            title="Modelo não encontrado"
            description="Ele pode ter sido arquivado. Volte à lista de modelos."
            action={<Button onClick={voltar}>Ver modelos</Button>}
          />
        ) : (
          <div className="desenvolvimento__caixa-erro" role="alert">
            <p>Não foi possível carregar o modelo.</p>
            <Button onClick={recarregar}>Tentar novamente</Button>
          </div>
        )}
      </div>
    );
  }

  if (!modelo) {
    return (
      <div className="desenvolvimento">
        <CabecalhoSimples onVoltar={voltar} titulo="Modelo de PDI" />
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

  const doSistema = modelo.origem === "sistema";
  const categorias = modelo.plano.filter((c) => c.pontos.length > 0);
  let numero = 0;

  return (
    <div className="desenvolvimento">
      <header className="desenvolvimento__cabecalho">
        <IconButton
          className="desenvolvimento__voltar"
          label="Voltar para os modelos"
          icon={<IconeVoltar tamanho={16} />}
          onClick={voltar}
        />
        <div className="desenvolvimento__titulos">
          <h1
            id={DESENVOLVIMENTO_TITULO_ID}
            className="desenvolvimento__titulo"
            tabIndex={-1}
          >
            {modelo.nome}
            <StatusBadge variant={doSistema ? "info" : "neutral"}>
              {doSistema ? "Modelo do sistema" : "Modelo da empresa"}
            </StatusBadge>
          </h1>
          <p className="desenvolvimento__subtitulo">
            {modelo.publico
              ? `Para ${modelo.publico.charAt(0).toLocaleLowerCase("pt-BR")}${modelo.publico.slice(1)}`
              : "Para qualquer pessoa"}
          </p>
        </div>
        {podeEditar ? (
          <div className="desenvolvimento__acoes-topo">
            {!doSistema ? (
              <DropdownMenu>
                <DropdownMenuTrigger
                  className="desenvolvimento__menu-botao desenvolvimento__menu-botao--borda"
                  aria-label={`Mais ações do modelo ${modelo.nome}`}
                >
                  <IconeMaisAcoes tamanho={18} />
                </DropdownMenuTrigger>
                <DropdownMenuContent className="desenvolvimento__menu">
                  <DropdownMenuItem
                    icone={<IconeCopiar tamanho={16} />}
                    disabled={duplicando}
                    onSelect={() => void duplicar()}
                  >
                    Duplicar
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    icone={<IconeArquivar tamanho={16} />}
                    onSelect={() => setArquivar(true)}
                  >
                    Arquivar modelo
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
            {doSistema ? (
              <Button disabled={duplicando} onClick={() => void duplicar()}>
                <IconeCopiar tamanho={16} />
                Duplicar para a empresa
              </Button>
            ) : (
              <Button
                onClick={() =>
                  onNavegar({ tela: "editarModelo", id: modelo.id })
                }
              >
                <IconeEditar tamanho={16} />
                Editar modelo
              </Button>
            )}
            <Button
              variant="primary"
              onClick={() =>
                onNavegar({
                  tela: "novoPdi",
                  modeloId: modelo.id,
                  ...comPessoa,
                })
              }
            >
              Usar em um PDI
            </Button>
          </div>
        ) : null}
      </header>

      <div
        className="desenvolvimento__abas"
        role="tablist"
        aria-label="Partes do modelo"
      >
        {(
          [
            ["plano", "Plano", modelo.pontos],
            ["uso", "Onde foi usado", modelo.usadoEm.length],
          ] as const
        ).map(([valor, rotulo, n]) => (
          <button
            key={valor}
            type="button"
            role="tab"
            id={`desenvolvimento-modelo-aba-${valor}`}
            aria-selected={aba === valor}
            aria-controls={`desenvolvimento-modelo-painel-${valor}`}
            tabIndex={aba === valor ? 0 : -1}
            className="desenvolvimento__aba evolli-aba"
            onClick={() => setAba(valor)}
            onKeyDown={(e) => {
              if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
              e.preventDefault();
              const outra = valor === "plano" ? "uso" : "plano";
              setAba(outra);
              document
                .getElementById(`desenvolvimento-modelo-aba-${outra}`)
                ?.focus();
            }}
          >
            {rotulo}
            <span className="desenvolvimento__pilula-contagem">{n}</span>
          </button>
        ))}
      </div>

      {aba === "plano" ? (
        <section
          id="desenvolvimento-modelo-painel-plano"
          role="tabpanel"
          aria-labelledby="desenvolvimento-modelo-aba-plano"
          className="desenvolvimento__modelo"
        >
          <div className="desenvolvimento__modelo-principal">
            <section
              className="desenvolvimento__caixa"
              aria-labelledby="desenvolvimento-sobre-modelo"
            >
              <div className="desenvolvimento__caixa-topo">
                <h2
                  id="desenvolvimento-sobre-modelo"
                  className="desenvolvimento__caixa-titulo"
                >
                  Sobre este modelo
                </h2>
                <span className="desenvolvimento__suave">
                  {doSistema ? "Modelo do sistema" : "Modelo da empresa"}
                </span>
              </div>
              <p className="desenvolvimento__texto-longo">
                {modelo.descricao ?? "Sem descrição."}
              </p>
              {modelo.tituloSugerido ? (
                <p className="desenvolvimento__suave">
                  {`Título sugerido para o PDI: ${modelo.tituloSugerido}`}
                </p>
              ) : null}
            </section>
            <dl className="desenvolvimento__caixa desenvolvimento__dados">
              <div>
                <dt>Foco</dt>
                <dd>
                  {modelo.foco ? ROTULO_DO_FOCO[modelo.foco] : "Qualquer foco"}
                </dd>
              </div>
              <div>
                <dt>Público</dt>
                <dd>{modelo.publico ?? "Qualquer pessoa"}</dd>
              </div>
              <div>
                <dt>Duração</dt>
                <dd>
                  {rotuloDaDuracao(modelo.duracaoMeses)}
                  <span className="desenvolvimento__suave">
                    {CADENCIA_NA_FRASE[modelo.cadencia]}
                  </span>
                </dd>
              </div>
              <div>
                <dt>Conversas</dt>
                <dd>
                  {ROTULO_DA_CADENCIA[modelo.cadencia]}
                  <span className="desenvolvimento__suave">
                    {`${plural(conversasNoPeriodo(modelo.cadencia, modelo.duracaoMeses), "conversa", "conversas")} no período`}
                  </span>
                </dd>
              </div>
              <div>
                <dt>Origem</dt>
                <dd>
                  {doSistema ? "Modelo do sistema" : "Modelo da empresa"}
                  <span className="desenvolvimento__suave">
                    {doSistema ? "só leitura" : "editável"}
                  </span>
                </dd>
              </div>
              <div>
                <dt>Usado em</dt>
                <dd>
                  {plural(modelo.usos, "PDI", "PDIs")}
                  <span className="desenvolvimento__suave">nesta empresa</span>
                </dd>
              </div>
            </dl>
          </div>
          <aside
            className="desenvolvimento__caixa desenvolvimento__resumo"
            aria-label="Resumo do modelo"
          >
            <h2 className="desenvolvimento__caixa-titulo">Resumo do modelo</h2>
            <div className="desenvolvimento__numeros">
              <span>
                <strong>{modelo.categorias}</strong>
                {modelo.categorias === 1 ? "categoria" : "categorias"}
              </span>
              <span>
                <strong>{modelo.pontos}</strong>
                {modelo.pontos === 1 ? "ponto" : "pontos"}
              </span>
              <span>
                <strong>{modelo.entregaveis}</strong>
                {modelo.entregaveis === 1 ? "entregável" : "entregáveis"}
              </span>
            </div>
            {doSistema ? (
              <p className="desenvolvimento__suave">
                Para mudar, duplique para a empresa: a cópia vira um modelo seu.
              </p>
            ) : null}
          </aside>

          <section
            className="desenvolvimento__plano"
            aria-labelledby="desenvolvimento-plano-titulo"
          >
            <div>
              <h2
                id="desenvolvimento-plano-titulo"
                className="desenvolvimento__secao-titulo"
              >
                Plano
              </h2>
              <p className="desenvolvimento__suave">
                {`${plural(modelo.categorias, "categoria", "categorias")} · ${plural(modelo.pontos, "ponto", "pontos")} · ${plural(modelo.entregaveis, "entregável", "entregáveis")} · prazos contados a partir do início do PDI`}
              </p>
            </div>
            {categorias.map((c) => (
              <section
                key={c.chave ?? c.nome}
                className="desenvolvimento__categoria"
                aria-label={c.nome}
              >
                <div className="desenvolvimento__categoria-topo">
                  <h3 className="desenvolvimento__categoria-titulo">
                    {c.nome}
                  </h3>
                  <span className="desenvolvimento__suave">
                    {`${plural(c.pontos.length, "ponto", "pontos")} · ${plural(
                      c.pontos.reduce((s, p) => s + p.entregaveis.length, 0),
                      "entregável",
                      "entregáveis",
                    )}`}
                  </span>
                </div>
                {c.chave && AJUDA_DA_CATEGORIA[c.chave] ? (
                  <p className="desenvolvimento__suave">
                    {AJUDA_DA_CATEGORIA[c.chave]}
                  </p>
                ) : null}
                <ol className="desenvolvimento__pontos">
                  {c.pontos.map((p) => {
                    numero += 1;
                    return (
                      <li key={numero} className="desenvolvimento__ponto">
                        <div className="desenvolvimento__ponto-topo">
                          <span
                            className="desenvolvimento__ponto-numero"
                            aria-hidden="true"
                          >
                            {numero}
                          </span>
                          <span className="desenvolvimento__forte">
                            {p.titulo}
                          </span>
                          <span className="desenvolvimento__prazo">
                            {rotuloDoPrazoRelativo(p.prazoMes)}
                          </span>
                        </div>
                        {p.descricao ? (
                          <p className="desenvolvimento__texto-longo">
                            {p.descricao}
                          </p>
                        ) : null}
                        <ul
                          className="desenvolvimento__entregaveis"
                          aria-label={`Entregáveis de ${p.titulo}`}
                        >
                          {p.entregaveis.map((e, i) => (
                            <li key={i}>
                              <span>{e.titulo}</span>
                              <span className="desenvolvimento__peso">{`${e.peso}%`}</span>
                            </li>
                          ))}
                        </ul>
                      </li>
                    );
                  })}
                </ol>
              </section>
            ))}
          </section>
        </section>
      ) : (
        <section
          id="desenvolvimento-modelo-painel-uso"
          role="tabpanel"
          aria-labelledby="desenvolvimento-modelo-aba-uso"
        >
          {modelo.usadoEm.length === 0 ? (
            <EmptyState
              headingLevel={2}
              icon={<IconeModelo tamanho={20} />}
              title="Ainda não usado"
              description="Os PDIs criados a partir deste modelo aparecem aqui."
            />
          ) : (
            <ul
              className="desenvolvimento__usos"
              aria-label="PDIs criados com o modelo"
            >
              {modelo.usadoEm.map((u) => (
                <li key={u.pdiId}>
                  <button
                    type="button"
                    className="desenvolvimento__uso"
                    onClick={() => onNavegar({ tela: "pdi", id: u.pdiId })}
                  >
                    <span className="desenvolvimento__pessoa-texto">
                      <span className="desenvolvimento__forte">
                        {u.titulo ?? "PDI sem título"}
                      </span>
                      <span className="desenvolvimento__suave">
                        {u.colaborador}
                      </span>
                    </span>
                    <StatusBadge variant={TOM_DO_ESTADO[u.estado]}>
                      {ROTULO_DO_ESTADO[u.estado]}
                    </StatusBadge>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <JanelaDeArquivarModelo
        modelo={arquivar ? modelo : null}
        servico={servico}
        onFechar={() => setArquivar(false)}
        onFeito={(m) => {
          setArquivar(false);
          avisar(`Modelo ${m.nome} arquivado.`);
          onNavegar({ tela: "modelos", origem: "empresa" });
        }}
      />
    </div>
  );
}

function CabecalhoSimples({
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

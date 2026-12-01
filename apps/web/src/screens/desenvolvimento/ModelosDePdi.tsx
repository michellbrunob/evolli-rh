/**
 * T218 — Modelos de PDI: abas "Do sistema" (só leitura; duplicar para a
 * empresa para mudar) e "Da empresa" (criar, editar, arquivar), busca pelo
 * nome e um cartão por modelo com foco, público, duração, categorias e o
 * uso. Usar um modelo copia o conteúdo para o PDI, sem vínculo.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { EmptyState } from "../../components";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  IconButton,
} from "../../ui";
import {
  IconeArquivar,
  IconeBuscar,
  IconeCopiar,
  IconeEditar,
  IconeMais,
  IconeMaisAcoes,
  IconeModelo,
  IconeVer,
  IconeVoltar,
} from "../../ui/icones";
import { plural } from "../../format/plural";
import type { ModeloDePdiResumo } from "../../api/modelosDePdiClient";
import { useAvisar } from "../pesquisas/avisos";
import {
  CADENCIA_NA_FRASE,
  ROTULO_DO_FOCO,
  rotuloDaDuracao,
} from "./regrasDeDesenvolvimento";
import type { ServicoDeDesenvolvimento } from "./servicoDeDesenvolvimento";
import type {
  OrigemDosModelos,
  RotaDeDesenvolvimento,
} from "./rotasDeDesenvolvimento";
import { DESENVOLVIMENTO_TITULO_ID } from "./ListaDePdis";
import { JanelaDeArquivarModelo } from "./JanelaDeArquivarModelo";
import { IconeDaCategoria } from "./pdi/EditorDoPlano";
import { ItemDoMenu } from "./pdi/componentesDoPdi";

const semAcento = (t: string) =>
  t.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR");

export function ModelosDePdi({
  servico,
  origem,
  podeEditar,
  colaboradorId,
  onNavegar,
}: {
  readonly servico: ServicoDeDesenvolvimento;
  readonly origem: OrigemDosModelos;
  /** Galeria aberta pela ficha: "Usar em um PDI" já leva a pessoa. */
  readonly colaboradorId?: string | undefined;
  /** RH e DP criam, duplicam e usam modelos. */
  readonly podeEditar: boolean;
  readonly onNavegar: (
    rota: RotaDeDesenvolvimento,
    opcoes?: { readonly substituir?: boolean },
  ) => void;
}) {
  const avisar = useAvisar();
  const [modelos, setModelos] = useState<ModeloDePdiResumo[] | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [versao, setVersao] = useState(0);
  const [busca, setBusca] = useState("");
  const [arquivar, setArquivar] = useState<ModeloDePdiResumo | null>(null);
  const [duplicando, setDuplicando] = useState<string | null>(null);

  const recarregar = useCallback(() => setVersao((v) => v + 1), []);
  const comPessoa = colaboradorId ? { colaboradorId } : {};

  useEffect(() => {
    let vivo = true;
    setFalhou(false);
    Promise.resolve(servico.listarModelos("todos"))
      .then((m) => {
        if (vivo) setModelos(m);
      })
      .catch(() => {
        if (vivo) setFalhou(true);
      });
    return () => {
      vivo = false;
    };
  }, [servico, versao]);

  const daOrigem = useMemo(
    () => (modelos ?? []).filter((m) => m.origem === origem),
    [modelos, origem],
  );
  const visiveis = useMemo(() => {
    const termo = semAcento(busca.trim());
    return daOrigem.filter((m) => !termo || semAcento(m.nome).includes(termo));
  }, [daOrigem, busca]);
  const contagem = (o: OrigemDosModelos) =>
    (modelos ?? []).filter((m) => m.origem === o).length;

  async function duplicar(m: ModeloDePdiResumo) {
    setDuplicando(m.id);
    try {
      const copia = await servico.duplicarModelo(m.id);
      avisar(`Modelo ${copia.nome} criado na empresa.`, {
        texto: "A cópia já pode ser editada.",
      });
      onNavegar({ tela: "editarModelo", id: copia.id });
    } catch {
      avisar("Não foi possível duplicar o modelo.", { tom: "erro" });
    } finally {
      setDuplicando(null);
    }
  }

  const abas: readonly { valor: OrigemDosModelos; rotulo: string }[] = [
    // P2-12: a aba da empresa vem primeiro.
    { valor: "empresa", rotulo: "Da empresa" },
    { valor: "sistema", rotulo: "Do sistema" },
  ];

  return (
    <div className="desenvolvimento">
      <header className="desenvolvimento__cabecalho">
        <IconButton
          className="desenvolvimento__voltar"
          label="Voltar para a lista de PDIs"
          icon={<IconeVoltar tamanho={16} />}
          onClick={() => onNavegar({ tela: "lista" })}
        />
        <div className="desenvolvimento__titulos">
          <h1
            id={DESENVOLVIMENTO_TITULO_ID}
            className="desenvolvimento__titulo"
            tabIndex={-1}
          >
            Modelos de PDI
          </h1>
          <p className="desenvolvimento__subtitulo">
            Pontos de partida para criar PDIs. Usar um modelo copia o conteúdo
            para o PDI, sem vínculo: mudar o modelo depois não altera os PDIs já
            criados.
          </p>
        </div>
        {podeEditar ? (
          <div className="desenvolvimento__acoes-topo">
            <Button
              variant="primary"
              onClick={() => onNavegar({ tela: "novoModelo" })}
            >
              <IconeMais tamanho={16} />
              Novo modelo
            </Button>
          </div>
        ) : null}
      </header>

      <div
        className="desenvolvimento__abas"
        role="tablist"
        aria-label="Origem dos modelos"
      >
        {abas.map((a) => (
          <button
            key={a.valor}
            type="button"
            role="tab"
            id={`desenvolvimento-aba-${a.valor}`}
            aria-selected={origem === a.valor}
            aria-controls="desenvolvimento-painel-modelos"
            tabIndex={origem === a.valor ? 0 : -1}
            className="desenvolvimento__aba evolli-aba"
            onClick={() =>
              onNavegar(
                { tela: "modelos", origem: a.valor, ...comPessoa },
                { substituir: true },
              )
            }
            onKeyDown={(e) => {
              if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
              e.preventDefault();
              const outra = a.valor === "sistema" ? "empresa" : "sistema";
              onNavegar(
                { tela: "modelos", origem: outra, ...comPessoa },
                { substituir: true },
              );
              document.getElementById(`desenvolvimento-aba-${outra}`)?.focus();
            }}
          >
            {a.rotulo}
            {modelos ? (
              <span className="desenvolvimento__pilula-contagem">
                {contagem(a.valor)}
              </span>
            ) : null}
          </button>
        ))}
      </div>

      <section
        id="desenvolvimento-painel-modelos"
        role="tabpanel"
        aria-labelledby={`desenvolvimento-aba-${origem}`}
        className="desenvolvimento__painel"
      >
        {falhou ? (
          <div className="desenvolvimento__caixa-erro" role="alert">
            <p>Não foi possível carregar os modelos.</p>
            <Button onClick={recarregar}>Tentar novamente</Button>
          </div>
        ) : modelos === null ? (
          <div
            className="desenvolvimento__esqueleto"
            role="status"
            aria-label="Carregando modelos…"
          >
            <span className="desenvolvimento__esqueleto-linha" />
            <span className="desenvolvimento__esqueleto-linha" />
          </div>
        ) : daOrigem.length === 0 ? (
          <div className="desenvolvimento__vazio-modelos">
            <EmptyState
              headingLevel={2}
              icon={<IconeModelo tamanho={20} />}
              title="Nenhum modelo da empresa ainda"
              description="Crie modelos com as categorias, os pontos e as entregas que a empresa usa sempre. Os prazos ficam relativos ao início do PDI, como “até o 2º mês”."
              action={
                <div className="desenvolvimento__acoes-topo">
                  <Button
                    onClick={() =>
                      onNavegar(
                        { tela: "modelos", origem: "sistema" },
                        { substituir: true },
                      )
                    }
                  >
                    Ver modelos do sistema
                  </Button>
                  {podeEditar ? (
                    <Button
                      variant="primary"
                      onClick={() => onNavegar({ tela: "novoModelo" })}
                    >
                      <IconeMais tamanho={16} />
                      Criar modelo
                    </Button>
                  ) : null}
                </div>
              }
            />
          </div>
        ) : (
          <>
            <div className="desenvolvimento__barra">
              <label className="desenvolvimento__busca">
                <IconeBuscar tamanho={16} />
                <input
                  type="search"
                  aria-label="Buscar modelo"
                  placeholder="Buscar modelo"
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                />
              </label>
              {origem === "sistema" ? (
                <p className="desenvolvimento__suave desenvolvimento__barra-direita">
                  Para mudar um modelo do sistema, duplique para a empresa.
                </p>
              ) : null}
            </div>
            {visiveis.length === 0 ? (
              <EmptyState
                headingLevel={2}
                icon={<IconeBuscar tamanho={20} />}
                title="Nenhum modelo encontrado"
                description="Tente outro nome."
                action={
                  <Button onClick={() => setBusca("")}>Limpar busca</Button>
                }
              />
            ) : (
              <ul className="desenvolvimento__cartoes" aria-label="Modelos">
                {visiveis.map((m) => (
                  <CartaoDoModelo
                    key={m.id}
                    modelo={m}
                    podeEditar={podeEditar}
                    duplicando={duplicando === m.id}
                    onAbrir={() =>
                      onNavegar({ tela: "modelo", id: m.id, ...comPessoa })
                    }
                    onUsar={() =>
                      onNavegar({
                        tela: "novoPdi",
                        modeloId: m.id,
                        ...comPessoa,
                      })
                    }
                    onDuplicar={() => void duplicar(m)}
                    onEditar={() =>
                      onNavegar({ tela: "editarModelo", id: m.id })
                    }
                    onArquivar={() => setArquivar(m)}
                  />
                ))}
              </ul>
            )}
          </>
        )}
      </section>

      <JanelaDeArquivarModelo
        modelo={arquivar}
        servico={servico}
        onFechar={() => setArquivar(null)}
        onFeito={(m) => {
          setArquivar(null);
          avisar(`Modelo ${m.nome} arquivado.`);
          recarregar();
        }}
      />
    </div>
  );
}

function CartaoDoModelo({
  modelo: m,
  podeEditar,
  duplicando,
  onAbrir,
  onUsar,
  onDuplicar,
  onEditar,
  onArquivar,
}: {
  readonly modelo: ModeloDePdiResumo;
  readonly podeEditar: boolean;
  readonly duplicando: boolean;
  readonly onAbrir: () => void;
  readonly onUsar: () => void;
  readonly onDuplicar: () => void;
  readonly onEditar: () => void;
  readonly onArquivar: () => void;
}) {
  const idTitulo = `desenvolvimento-modelo-${m.id}`;
  return (
    <li className="desenvolvimento__cartao" aria-labelledby={idTitulo}>
      <div className="desenvolvimento__cartao-topo">
        <h2 id={idTitulo} className="desenvolvimento__cartao-titulo">
          <button
            type="button"
            className="desenvolvimento__link-titulo"
            onClick={onAbrir}
          >
            {m.nome}
          </button>
        </h2>
        <DropdownMenu>
          <DropdownMenuTrigger
            className="desenvolvimento__menu-botao"
            aria-label={`Ações do modelo ${m.nome}`}
          >
            <IconeMaisAcoes tamanho={18} />
          </DropdownMenuTrigger>
          <DropdownMenuContent className="desenvolvimento__menu">
            {/* Revisão T222 (item 5): a prévia primeiro, sem criar nada. */}
            <ItemDoMenu
              icone={<IconeVer tamanho={16} />}
              onSelect={onAbrir}
              titulo="Ver prévia"
              descricao="O plano do modelo, sem criar nada"
            />
            {podeEditar ? (
              <DropdownMenuItem
                icone={<IconeModelo tamanho={16} />}
                onSelect={onUsar}
              >
                Usar em um PDI
              </DropdownMenuItem>
            ) : null}
            {podeEditar && m.editavel ? (
              <DropdownMenuItem
                icone={<IconeEditar tamanho={16} />}
                onSelect={onEditar}
              >
                Editar modelo
              </DropdownMenuItem>
            ) : null}
            {podeEditar ? (
              <ItemDoMenu
                icone={<IconeCopiar tamanho={16} />}
                onSelect={onDuplicar}
                disabled={duplicando}
                titulo={m.editavel ? "Duplicar" : "Duplicar para a empresa"}
                descricao={
                  m.editavel
                    ? "Uma cópia deste modelo, para editar"
                    : "Vira um modelo seu, que dá para editar"
                }
              />
            ) : null}
            {podeEditar && m.editavel ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  icone={<IconeArquivar tamanho={16} />}
                  onSelect={onArquivar}
                >
                  Arquivar modelo
                </DropdownMenuItem>
              </>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {m.descricao ? (
        <p className="desenvolvimento__cartao-descricao">{m.descricao}</p>
      ) : null}
      <dl className="desenvolvimento__ficha-curta">
        <div>
          <dt>Foco</dt>
          <dd>{m.foco ? ROTULO_DO_FOCO[m.foco] : "Qualquer foco"}</dd>
        </div>
        <div>
          <dt>Público</dt>
          <dd>{m.publico ?? "Qualquer pessoa"}</dd>
        </div>
        <div>
          <dt>Duração</dt>
          <dd>{`${rotuloDaDuracao(m.duracaoMeses)} · ${CADENCIA_NA_FRASE[m.cadencia]}`}</dd>
        </div>
      </dl>
      {m.chavesDasCategorias && m.chavesDasCategorias.length > 0 ? (
        <span className="desenvolvimento__cartao-categorias" aria-hidden="true">
          {m.chavesDasCategorias.map((c, i) => (
            <IconeDaCategoria key={`${c}-${i}`} chave={c} />
          ))}
        </span>
      ) : null}
      <div className="desenvolvimento__cartao-rodape">
        <span className="desenvolvimento__forte">
          {`${plural(m.categorias, "categoria", "categorias")} · ${plural(m.pontos, "ponto", "pontos")} · ${plural(m.entregaveis, "entregável", "entregáveis")}`}
        </span>
        <span className="desenvolvimento__suave">
          {m.usos > 0
            ? `Usado em ${plural(m.usos, "PDI", "PDIs")}`
            : "Ainda não usado"}
        </span>
      </div>
    </li>
  );
}

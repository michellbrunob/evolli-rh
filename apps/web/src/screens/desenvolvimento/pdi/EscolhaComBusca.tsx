/**
 * T218 (P3-02) — escolha de pessoa ou de cargo com busca no servidor.
 *
 * O campo mostra a escolha (com as iniciais e a 2ª linha — cargo ·
 * departamento — quando houver). Ao abrir, a lista traz um campo de busca
 * com o foco e os resultados da consulta ao servidor (sem teto fixo: a
 * busca alcança qualquer pessoa ou cargo ativo). Teclado: setas percorrem,
 * Enter escolhe, Esc fecha sem mexer na escolha e devolve o foco ao campo.
 * Só a resposta mais recente vale.
 */
import {
  type KeyboardEvent,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { cn } from "../../../ui/cn";
import { IconeAbrir, IconeBuscar } from "../../../ui/icones";
import { Avatar } from "./componentesDoPdi";
import "../../../ui/ListaDeEscolha.css";

export interface OpcaoComBusca {
  readonly id: string;
  readonly nome: string;
  /** 2ª linha, menor (ex.: "Analista · Financeiro"). */
  readonly descricao?: string | null;
}

export interface EscolhaComBuscaProps {
  readonly id: string;
  readonly escolhida: OpcaoComBusca | null;
  readonly onMudar: (opcao: OpcaoComBusca | null) => void;
  readonly buscar: (termo: string) => Promise<readonly OpcaoComBusca[]>;
  /** Texto do campo sem escolha. */
  readonly vazio: string;
  /** Primeira opção que limpa a escolha (ex.: "Sem gestor responsável"). */
  readonly opcaoSemEscolha?: string;
  /** Ids que não aparecem na lista (a própria pessoa, a do original…). */
  readonly excluir?: readonly string[];
  /** Iniciais à esquerda de cada pessoa. */
  readonly comAvatar?: boolean;
  readonly rotuloDaBusca?: string;
  readonly disabled?: boolean;
  readonly "aria-describedby"?: string;
  readonly "aria-invalid"?: boolean;
  /** Destaque de atenção no campo (sem ser erro). */
  readonly atencao?: boolean;
}

const ESPERA_DA_DIGITACAO_MS = 250;
const SEM_ESCOLHA = "__sem_escolha__";

export function EscolhaComBusca({
  id,
  escolhida,
  onMudar,
  buscar,
  vazio,
  opcaoSemEscolha,
  excluir = [],
  comAvatar = false,
  rotuloDaBusca = "Buscar pelo nome",
  disabled = false,
  "aria-describedby": ariaDescribedby,
  "aria-invalid": ariaInvalid,
  atencao = false,
}: EscolhaComBuscaProps) {
  const prefixo = useId();
  const idDaLista = `${prefixo}-lista`;
  const idDaOpcao = (i: number) => `${prefixo}-opcao-${i}`;
  const raiz = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const campoDeBusca = useRef<HTMLInputElement>(null);
  const [aberta, setAberta] = useState(false);
  const [termo, setTermo] = useState("");
  const [resultados, setResultados] = useState<readonly OpcaoComBusca[] | null>(
    null,
  );
  const [falhou, setFalhou] = useState(false);
  const [ativa, setAtiva] = useState(0);
  const pedido = useRef(0);
  const excluidos = excluir.join("|");

  useEffect(() => {
    if (!aberta) return undefined;
    const meu = ++pedido.current;
    const espera = window.setTimeout(
      () => {
        buscar(termo.trim())
          .then((r) => {
            if (meu !== pedido.current) return;
            const fora = new Set(excluidos ? excluidos.split("|") : []);
            setResultados(r.filter((o) => !fora.has(o.id)));
            setFalhou(false);
          })
          .catch(() => {
            if (meu !== pedido.current) return;
            setResultados([]);
            setFalhou(true);
          });
      },
      termo ? ESPERA_DA_DIGITACAO_MS : 0,
    );
    return () => window.clearTimeout(espera);
  }, [aberta, termo, buscar, excluidos]);

  // Clique fora fecha sem escolher.
  useEffect(() => {
    if (!aberta) return undefined;
    function aoApertar(e: PointerEvent | MouseEvent) {
      if (!raiz.current?.contains(e.target as Node)) fechar(false);
    }
    document.addEventListener("pointerdown", aoApertar);
    document.addEventListener("mousedown", aoApertar);
    return () => {
      document.removeEventListener("pointerdown", aoApertar);
      document.removeEventListener("mousedown", aoApertar);
    };
  }, [aberta]);

  const opcoes: (OpcaoComBusca & { semEscolha?: true })[] = [
    ...(opcaoSemEscolha && !termo.trim()
      ? [{ id: SEM_ESCOLHA, nome: opcaoSemEscolha, semEscolha: true as const }]
      : []),
    ...(resultados ?? []),
  ];

  useLayoutEffect(() => {
    if (!aberta) return;
    const el = document.getElementById(idDaOpcao(ativa));
    if (el && typeof el.scrollIntoView === "function")
      el.scrollIntoView({ block: "nearest" });
    // idDaOpcao é estável pelo prefixo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberta, ativa]);

  function abrir() {
    if (disabled) return;
    setTermo("");
    setResultados(null);
    setAtiva(0);
    setAberta(true);
    window.setTimeout(() => campoDeBusca.current?.focus(), 0);
  }

  function fechar(devolverFoco: boolean) {
    setAberta(false);
    pedido.current += 1;
    if (devolverFoco) botao.current?.focus();
  }

  function escolher(i: number) {
    const o = opcoes[i];
    if (!o) return;
    fechar(true);
    if (o.semEscolha) {
      if (escolhida) onMudar(null);
    } else if (o.id !== escolhida?.id) {
      onMudar({ id: o.id, nome: o.nome, descricao: o.descricao ?? null });
    }
  }

  function aoTeclarNaBusca(e: KeyboardEvent<HTMLInputElement>) {
    const ultima = opcoes.length - 1;
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setAtiva((a) => Math.min(a + 1, Math.max(ultima, 0)));
        return;
      case "ArrowUp":
        e.preventDefault();
        setAtiva((a) => Math.max(a - 1, 0));
        return;
      case "Enter":
        e.preventDefault();
        if (opcoes.length > 0) escolher(Math.min(ativa, ultima));
        return;
      case "Escape":
        e.preventDefault();
        e.stopPropagation();
        fechar(true);
        return;
      case "Tab":
        fechar(false);
        return;
      default:
    }
  }

  const carregando = aberta && resultados === null;

  return (
    <div
      ref={raiz}
      className={cn("lista-escolha", "pdi-escolha")}
      data-aberta={aberta ? "true" : undefined}
    >
      <button
        ref={botao}
        type="button"
        id={id}
        className={cn(
          "lista-escolha__campo",
          "pdi-escolha__campo",
          atencao && "pdi-escolha__campo--atencao",
        )}
        aria-haspopup="listbox"
        aria-expanded={aberta}
        {...(ariaDescribedby ? { "aria-describedby": ariaDescribedby } : {})}
        {...(ariaInvalid ? { "aria-invalid": true } : {})}
        disabled={disabled}
        onClick={() => (aberta ? fechar(true) : abrir())}
        onKeyDown={(e) => {
          if (!aberta && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault();
            abrir();
          }
        }}
      >
        {escolhida && comAvatar ? (
          <Avatar nome={escolhida.nome} tamanho="sm" />
        ) : null}
        <span
          className={cn(
            "lista-escolha__valor",
            "pdi-escolha__valor",
            !escolhida && "lista-escolha__valor--vazio",
          )}
        >
          {escolhida ? (
            <>
              <span className="pdi-escolha__nome">{escolhida.nome}</span>
              {escolhida.descricao ? (
                <span className="pdi-escolha__descricao">
                  {escolhida.descricao}
                </span>
              ) : null}
            </>
          ) : (
            vazio
          )}
        </span>
        <IconeAbrir tamanho={16} className="lista-escolha__seta" />
      </button>
      {aberta ? (
        <div className="pdi-escolha__painel">
          <div className="pdi-escolha__busca">
            <IconeBuscar tamanho={14} />
            <input
              ref={campoDeBusca}
              type="text"
              role="combobox"
              aria-label={rotuloDaBusca}
              aria-expanded="true"
              aria-controls={idDaLista}
              aria-autocomplete="list"
              {...(opcoes.length > 0
                ? { "aria-activedescendant": idDaOpcao(ativa) }
                : {})}
              placeholder={rotuloDaBusca}
              value={termo}
              onChange={(e) => {
                setTermo(e.target.value);
                setAtiva(0);
              }}
              onKeyDown={aoTeclarNaBusca}
            />
          </div>
          <ul
            id={idDaLista}
            role="listbox"
            aria-label={rotuloDaBusca}
            className="pdi-escolha__lista"
            aria-busy={carregando || undefined}
          >
            {opcoes.map((o, i) => (
              <li
                key={o.id}
                id={idDaOpcao(i)}
                role="option"
                aria-selected={
                  o.semEscolha ? !escolhida : o.id === escolhida?.id
                }
                className={cn(
                  "lista-escolha__opcao",
                  i === ativa && "lista-escolha__opcao--ativa",
                )}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setAtiva(i)}
                onClick={() => escolher(i)}
              >
                {comAvatar && !o.semEscolha ? (
                  <Avatar nome={o.nome} tamanho="sm" />
                ) : null}
                <span className="lista-escolha__opcao-textos">
                  <span className="lista-escolha__opcao-rotulo">{o.nome}</span>
                  {o.descricao ? (
                    <span className="lista-escolha__opcao-descricao">
                      {o.descricao}
                    </span>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
          {carregando ? (
            <p className="pdi-escolha__estado" role="status">
              Buscando…
            </p>
          ) : falhou ? (
            <p className="pdi-escolha__estado" role="alert">
              Não foi possível buscar agora. Tente de novo.
            </p>
          ) : resultados !== null && resultados.length === 0 ? (
            <p className="pdi-escolha__estado" role="status">
              {termo.trim()
                ? "Nenhum resultado para essa busca."
                : "Nada para escolher ainda."}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/**
 * T264 — "Ver quem falta": o atalho dos cards do time e o painel lateral com
 * as pessoas sem data de nascimento, gênero ou escolaridade no cadastro. Cada linha diz
 * quem é, o que falta e leva à edição do cadastro. A lista é lida só quando
 * o painel abre (`GET /dashboard/quem-falta`, com a mesma permissão dos
 * indicadores).
 */
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  obterQuemFalta,
  type DadoQueFaltaApi,
  type PessoaComDadoEmBrancoApi,
} from "../../api/indicadoresDoDashboardClient";
import { rotaDaFicha } from "../../app/rotasDoShell";
import { Button } from "../../components";
import { plural } from "../../format/plural";
import { Sheet } from "../../ui/Dialog";
import { IconePessoas } from "../../ui/icones";
import { Esqueleto } from "../../ui/movimento";
import { iniciaisDe } from "../pessoas/iniciais";

const ROTULO_DO_DADO: Readonly<Record<DadoQueFaltaApi, string>> = {
  nascimento: "data de nascimento",
  sexo: "gênero",
  escolaridade: "escolaridade",
};

type Campos = readonly DadoQueFaltaApi[];
type Pessoas = readonly PessoaComDadoEmBrancoApi[];

const AbrirContext = createContext<((campos: Campos) => void) | null>(null);

type Leitura =
  | { readonly tipo: "lendo" }
  | { readonly tipo: "erro" }
  | { readonly tipo: "lida"; readonly pessoas: Pessoas };

const LENDO: Leitura = { tipo: "lendo" };

/** Dá aos cards o "Ver quem falta" e mostra o painel, um por vez. */
export function ProvedorDeQuemFalta({
  ano,
  children,
}: {
  readonly ano: number;
  readonly children: ReactNode;
}) {
  const [aberto, setAberto] = useState(false);
  // Os campos ficam ao fechar: o título não muda durante a saída do painel.
  const [campos, setCampos] = useState<Campos>([]);
  const [leitura, setLeitura] = useState<Leitura>(LENDO);
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    if (!aberto) return;
    setLeitura(LENDO);
    const controle = new AbortController();
    obterQuemFalta(ano, controle.signal).then(
      (pessoas) => {
        if (!controle.signal.aborted) setLeitura({ tipo: "lida", pessoas });
      },
      () => {
        if (!controle.signal.aborted) setLeitura({ tipo: "erro" });
      },
    );
    return () => controle.abort();
  }, [aberto, ano, tentativa]);

  const linhas: Pessoas | null =
    leitura.tipo === "lida"
      ? leitura.pessoas
          .map((p) => ({
            ...p,
            faltam: p.faltam.filter((f) => campos.includes(f)),
          }))
          .filter((p) => p.faltam.length > 0)
      : null;
  const quantas = linhas?.length ?? 0;

  return (
    <AbrirContext.Provider
      value={(c) => {
        setCampos(c);
        setAberto(true);
      }}
    >
      {children}
      <Sheet
        aberto={aberto}
        titulo={`Pessoas sem ${campos.map((c) => ROTULO_DO_DADO[c]).join(" ou ")}`}
        {...(quantas > 0
          ? {
              subtitulo: `${plural(quantas, "pessoa", "pessoas")} · Complete o cadastro para ${
                quantas === 1 ? "ela entrar" : "elas entrarem"
              } nas contas`,
            }
          : {})}
        icone={<IconePessoas tamanho={20} />}
        onFechar={() => setAberto(false)}
        rodape={
          <div className="dashboard__quem-falta-rodape">
            {linhas ? <p>{String(quantas)} no total</p> : null}
            <a className="dashboard__vazio-acao" href="#/pessoas/colaboradores">
              Abrir em Colaboradores
            </a>
          </div>
        }
      >
        {leitura.tipo === "erro" ? (
          <div className="dashboard__falha">
            <p role="alert">Não foi possível carregar a lista.</p>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setTentativa((n) => n + 1)}
            >
              Tentar de novo
            </Button>
          </div>
        ) : linhas === null ? (
          <Esqueleto rotulo="Carregando a lista…" linhas={4} compacto />
        ) : linhas.length === 0 ? (
          <p className="dashboard__vazio">
            Ninguém está com esses dados em branco.
          </p>
        ) : (
          <ul className="dashboard__quem-falta">
            {linhas.map((p) => (
              <LinhaDaPessoa key={p.colaboradorId} pessoa={p} />
            ))}
          </ul>
        )}
      </Sheet>
    </AbrirContext.Provider>
  );
}

/** O atalho do canto do card: abre o painel com quem está sem esses dados. */
export function VerQuemFalta({ campos }: { readonly campos: Campos }) {
  const abrir = useContext(AbrirContext);
  return (
    <button
      type="button"
      className="dashboard__ver-quem-falta"
      aria-haspopup="dialog"
      onClick={() => abrir?.(campos)}
    >
      Ver quem falta<span aria-hidden="true"> →</span>
    </button>
  );
}

/** A linha inteira é o link para completar o cadastro da pessoa. */
function LinhaDaPessoa({
  pessoa: p,
}: {
  readonly pessoa: PessoaComDadoEmBrancoApi;
}) {
  const lotacao = [p.cargo, p.departamento].filter(Boolean).join(" · ");
  return (
    <li>
      <a
        className="dashboard__quem-falta-linha"
        href={rotaDaFicha({
          colaboradorId: p.colaboradorId,
          aba: "dados",
          edicao: p.faltam.every((f) => f === "escolaridade")
            ? "formacao-academica"
            : "dados-basicos",
        })}
      >
        <span className="dashboard__quem-falta-avatar" aria-hidden="true">
          {iniciaisDe(p.nome)}
        </span>
        <span className="dashboard__quem-falta-pessoa">
          <strong>{p.nome}</strong>
          <span>{lotacao || "Sem cargo ou departamento"}</span>
        </span>
        <span className="dashboard__quem-falta-dado">
          <strong aria-hidden="true">—</strong>
          <span>Sem {p.faltam.map((f) => ROTULO_DO_DADO[f]).join(" e ")}</span>
        </span>
        <span className="dashboard__leitor">. Completar o cadastro</span>
      </a>
    </li>
  );
}

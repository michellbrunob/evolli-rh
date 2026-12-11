/**
 * T231 — R-17 (D-42): a pesquisa enviada ao candidato, sem login
 * (`#/pesquisa-candidato/<código>`). Primeiro a pessoa confirma o CPF da
 * candidatura (5 tentativas a cada 15 minutos); com o passe, a mesma tela de
 * resposta das Pesquisas, apontada para as rotas do Recrutamento. As
 * respostas ficam na candidatura, separadas das dos colaboradores.
 */
import {
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { MarcaEvolli } from "../../app/marca/MarcaEvolli";
import {
  criarClientePesquisaPublica,
  type ClientePesquisaPublica,
  type MotivoIndisponivel,
} from "../../api/pesquisaPublicaClient";
import { ResponderPesquisa } from "./ResponderPesquisa";
import { RodapePublico } from "./RodapePublico";
import "./AcessoDoPortal.css";
import "./RecrutamentoPublico.css";
import { Esqueleto } from "../../ui/movimento";

const buscarDoNavegador: typeof fetch = (...args) => fetch(...args);

const DAS_PESQUISAS = "/v1/publico/pesquisas/";
const DO_RECRUTAMENTO = "/v1/publico/recrutamento/pesquisas/";

/** Leva as chamadas da tela de resposta para as rotas do Recrutamento. */
export function rotaDoCandidato(url: string): string {
  return url.startsWith(DAS_PESQUISAS)
    ? DO_RECRUTAMENTO + url.slice(DAS_PESQUISAS.length)
    : url;
}

export function criarClienteDoCandidato(
  buscar: typeof fetch = buscarDoNavegador,
): ClientePesquisaPublica {
  const base = criarClientePesquisaPublica((entrada, init) =>
    buscar(rotaDoCandidato(String(entrada)), init),
  );
  // Sem a contagem de cliques do convite: o link do candidato não a tem.
  return {
    abrir: (t) => base.abrir(t),
    identificar: (t, d) => base.identificar(t, d),
    enviarRespostas: (t, e) => base.enviarRespostas(t, e),
  };
}

/** Só os dígitos do CPF, com a máscara para a tela. */
export function mascaraDoCpf(texto: string): string {
  const d = texto.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

/** O texto de cada recusa da confirmação do CPF, pelo status. */
export function textoDaRecusa(status: number): string {
  switch (status) {
    case 401:
      return "O CPF não confere com o da candidatura. Confira e tente de novo.";
    case 429:
      return "Muitas tentativas. Espere 15 minutos e tente de novo.";
    case 409:
      return "Esta pesquisa já foi respondida. Obrigado!";
    case 410:
      return "Esta pesquisa não aceita mais respostas.";
    case 404:
      return "Link inválido. Confira o endereço recebido por e-mail.";
    default:
      return "Não foi possível confirmar agora. Tente de novo em instantes.";
  }
}

type Etapa =
  | { tipo: "carregando" }
  | { tipo: "indisponivel"; motivo: MotivoIndisponivel }
  | { tipo: "falha" }
  | { tipo: "cpf"; nome: string; empresa: string }
  | { tipo: "responder"; passe: string; primeiroNome: string };

function Moldura({
  empresa,
  children,
}: {
  readonly empresa: string | null;
  readonly children: ReactNode;
}) {
  return (
    <div className="recrut-pub">
      <header className="recrut-pub__topo">
        <p className="recrut-pub__empresa">{empresa ?? "Pesquisa"}</p>
        <MarcaEvolli altura={22} />
      </header>
      <main className="recrut-pub__area">{children}</main>
      <RodapePublico />
    </div>
  );
}

export function PesquisaDoCandidato({
  token,
  cliente: injetado,
  buscar = buscarDoNavegador,
}: {
  readonly token: string;
  /** Os testes passam um falso. */
  readonly cliente?: ClientePesquisaPublica;
  readonly buscar?: typeof fetch;
}) {
  const cliente = useMemo(
    () => injetado ?? criarClienteDoCandidato(buscar),
    [injetado, buscar],
  );
  const [etapa, setEtapa] = useState<Etapa>({ tipo: "carregando" });
  const [cpf, setCpf] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    let vivo = true;
    cliente.abrir(token).then(
      (a) => {
        if (!vivo) return;
        if ("indisponivel" in a)
          setEtapa({ tipo: "indisponivel", motivo: a.indisponivel });
        else setEtapa({ tipo: "cpf", nome: a.nome, empresa: a.empresa });
      },
      () => vivo && setEtapa({ tipo: "falha" }),
    );
    return () => {
      vivo = false;
    };
  }, [cliente, token]);

  useEffect(() => {
    if (etapa.tipo === "cpf") document.title = `${etapa.nome} | Pesquisa`;
  }, [etapa]);

  async function confirmar(e: FormEvent) {
    e.preventDefault();
    const digitos = cpf.replace(/\D/g, "");
    if (digitos.length !== 11) {
      setErro("Informe os 11 dígitos do CPF.");
      return;
    }
    setOcupado(true);
    setErro("");
    try {
      const r = await cliente.identificar(token, {
        cpf: digitos,
        dataNascimento: "",
      });
      setEtapa({
        tipo: "responder",
        passe: r.passe,
        primeiroNome: r.primeiroNome,
      });
    } catch (falha) {
      const status =
        typeof falha === "object" && falha !== null && "status" in falha
          ? Number((falha as { status: unknown }).status)
          : 0;
      setErro(textoDaRecusa(status));
    } finally {
      setOcupado(false);
    }
  }

  if (etapa.tipo === "responder")
    return (
      <ResponderPesquisa
        token={token}
        cliente={cliente}
        passeInicial={{ passe: etapa.passe, primeiroNome: etapa.primeiroNome }}
      />
    );

  if (etapa.tipo === "carregando")
    return (
      <Moldura empresa={null}>
        <Esqueleto rotulo="Carregando…" linhas={3} compacto />
      </Moldura>
    );

  if (etapa.tipo === "indisponivel" || etapa.tipo === "falha")
    return (
      <Moldura empresa={null}>
        <section className="recrut-pub__cartao">
          <h1 className="recrut-pub__titulo">
            {etapa.tipo === "falha"
              ? "Não foi possível abrir a pesquisa"
              : etapa.motivo === "inexistente"
                ? "Link inválido"
                : "Pesquisa encerrada"}
          </h1>
          <p className="recrut-pub__texto recrut-pub__mudo">
            {etapa.tipo === "falha"
              ? "Tente de novo em instantes."
              : etapa.motivo === "inexistente"
                ? "Confira o endereço recebido por e-mail."
                : "Esta pesquisa não aceita mais respostas."}
          </p>
        </section>
      </Moldura>
    );

  return (
    <Moldura empresa={etapa.empresa}>
      <section className="recrut-pub__cartao">
        <h1 className="recrut-pub__titulo">{etapa.nome}</h1>
        <p className="recrut-pub__texto recrut-pub__mudo">
          A {etapa.empresa} enviou esta pesquisa sobre o processo seletivo. Para
          começar, confirme o CPF que você informou na candidatura.
        </p>
        <form onSubmit={(e) => void confirmar(e)} noValidate>
          <div className="recrut-pub__campo">
            <label htmlFor="pesquisa-cpf">CPF</label>
            <input
              id="pesquisa-cpf"
              inputMode="numeric"
              autoComplete="off"
              value={cpf}
              onChange={(e) => setCpf(mascaraDoCpf(e.target.value))}
              aria-invalid={erro ? true : undefined}
              aria-describedby="pesquisa-cpf-ajuda"
            />
            <span id="pesquisa-cpf-ajuda" className="recrut-pub__ajuda">
              Usado só para confirmar que é você.
            </span>
            {erro ? (
              <span className="recrut-pub__erro" role="alert">
                {erro}
              </span>
            ) : null}
          </div>
          <div>
            <button
              type="submit"
              className="recrut-pub__botao"
              style={{ border: 0, cursor: "pointer" }}
              disabled={ocupado}
              aria-busy={ocupado}
            >
              {ocupado ? "Confirmando…" : "Começar"}
            </button>
          </div>
        </form>
      </section>
    </Moldura>
  );
}

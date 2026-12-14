/**
 * T231 — R-17 (D-41, D-42): pesquisa enviada ao candidato. A janela de envio
 * (uma ou várias candidaturas da vaga) e a seção Pesquisas da ficha, com a
 * situação de cada convite e as respostas, pergunta a pergunta. As respostas
 * dos candidatos ficam separadas dos resultados dos colaboradores.
 */
import { useEffect, useState } from "react";
import { FormActions } from "../../components";
import { Button, Dialog, ListaDeEscolha } from "../../ui";
import { IconePesquisas } from "../../ui/icones";
import {
  ErroDoRecrutamento,
  type ClienteDoRecrutamento,
  type PesquisaDaCandidatura,
  type PesquisaParaCandidato,
  type ResultadoDoEnvioDaPesquisa,
} from "../../api/recrutamentoClient";
import type { Secao } from "../../api/pesquisasClient";
import { plural } from "../../format/plural";
import { RespostasDaPessoa } from "../pesquisas/RespostasDaPessoa";
import { candidatos, dataCurta } from "./regrasDoRecrutamento";
import { Esqueleto } from "../../ui/movimento";

/** O resumo do envio, para o aviso ("1 convite enviado · 2 sem CPF"). */
export function resumoDoEnvio(r: ResultadoDoEnvioDaPesquisa): string {
  const partes = [
    r.enviadas === 0
      ? "Nenhum convite novo"
      : plural(r.enviadas, "convite enviado", "convites enviados"),
  ];
  if (r.jaTinham > 0)
    partes.push(
      `${candidatos(r.jaTinham)} já ${r.jaTinham === 1 ? "tinha" : "tinham"} recebido`,
    );
  if (r.semCpf > 0) partes.push(`${candidatos(r.semCpf)} sem CPF`);
  if (r.foraDoProcesso > 0)
    partes.push(
      `${candidatos(r.foraDoProcesso)} fora do processo (reprovado ou contratado)`,
    );
  return partes.join(" · ");
}

export function JanelaDeEnviarPesquisa({
  cliente,
  vagaId,
  alvos,
  onFechar,
  onFeito,
}: {
  readonly cliente: ClienteDoRecrutamento;
  readonly vagaId: string;
  /** As candidaturas escolhidas (`null` fecha a janela). */
  readonly alvos: readonly { id: string; nome: string }[] | null;
  readonly onFechar: () => void;
  readonly onFeito: (r: ResultadoDoEnvioDaPesquisa) => void;
}) {
  const [pesquisas, setPesquisas] = useState<PesquisaParaCandidato[] | null>(
    null,
  );
  const [escolhida, setEscolhida] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const aberta = alvos !== null;

  useEffect(() => {
    if (!aberta) return;
    setEscolhida("");
    setErro("");
    setPesquisas(null);
    cliente
      .pesquisasDisponiveis()
      .then(setPesquisas)
      .catch(() => setPesquisas([]));
  }, [cliente, aberta]);

  async function enviar() {
    if (!alvos || !escolhida) {
      setErro("Escolha a pesquisa.");
      return;
    }
    setOcupado(true);
    setErro("");
    try {
      const r = await cliente.enviarPesquisa(
        vagaId,
        alvos.map((a) => a.id),
        escolhida,
      );
      onFeito(r);
    } catch (e) {
      setErro(
        e instanceof ErroDoRecrutamento && e.codigo === "pesquisa_indisponivel"
          ? "Esta pesquisa não aceita mais respostas. Escolha outra."
          : e instanceof ErroDoRecrutamento && e.codigo === "vaga_nao_aberta"
            ? "A vaga não está aberta. Reabra a vaga para enviar pesquisas."
            : "Não foi possível enviar. Nada foi enviado; tente de novo.",
      );
    } finally {
      setOcupado(false);
    }
  }

  const n = alvos?.length ?? 0;
  return (
    <Dialog
      aberto={aberta}
      titulo="Enviar pesquisa"
      descricao={
        n === 1
          ? `${alvos?.[0]?.nome ?? ""} recebe um e-mail com o link. Para responder, confirma o CPF.`
          : `${candidatos(n)} recebem um e-mail com o link. Para responder, cada pessoa confirma o CPF.`
      }
      icone={<IconePesquisas tamanho={20} />}
      bloqueado={ocupado}
      onFechar={onFechar}
      rodape={
        <FormActions>
          <Button variant="secondary" onClick={onFechar} disabled={ocupado}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            onClick={() => void enviar()}
            disabled={ocupado || !pesquisas || pesquisas.length === 0}
          >
            {n === 1
              ? "Enviar convite"
              : `Enviar ${plural(n, "convite", "convites")}`}
          </Button>
        </FormActions>
      }
    >
      <div className="recrut">
        {pesquisas === null ? (
          <p className="recrut__mudo">Buscando as pesquisas…</p>
        ) : pesquisas.length === 0 ? (
          <p className="recrut__mudo">
            Nenhuma pesquisa disponível. Servem as pesquisas identificadas e
            ativas, criadas em Pesquisas (as avaliações 90° e 180° e o
            onboarding ficam de fora).
          </p>
        ) : (
          <label className="recrut__campo">
            <span>Pesquisa</span>
            <ListaDeEscolha
              aria-label="Pesquisa"
              opcoes={[
                { valor: "", rotulo: "Escolha a pesquisa" },
                ...pesquisas.map((p) => ({ valor: p.id, rotulo: p.nome })),
              ]}
              valor={escolhida}
              onMudar={setEscolhida}
            />
          </label>
        )}
        <p className="recrut__mudo">
          Cada pessoa recebe a mesma pesquisa uma vez só. Quem não tem CPF
          cadastrado ou já saiu do processo fica de fora.
        </p>
        {erro ? (
          <p className="recrut__erro" role="alert">
            {erro}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}

const SITUACAO_DO_EMAIL: Readonly<Record<string, string>> = {
  pendente: "e-mail na fila",
  enviando: "e-mail na fila",
  enviado: "e-mail enviado",
  falhou: "o e-mail falhou",
  bloqueado_teste: "e-mail bloqueado (modo de teste)",
  expirado: "e-mail expirado",
};

/** A seção Pesquisas da ficha do candidato. */
export function PesquisasDaFicha({
  cliente,
  candidaturaId,
  versao,
  onEnviar,
  semCpf,
  primeiroNome,
}: {
  readonly cliente: ClienteDoRecrutamento;
  readonly candidaturaId: string;
  /** T232 — "Enviadas para {nome}", com as contagens. */
  readonly primeiroNome?: string;
  /** Muda depois de um envio: recarrega a lista. */
  readonly versao: number;
  /** Sem ela (vaga fechada, fora do processo), não há o botão. */
  readonly onEnviar?: () => void;
  /**
   * R-123 — a pessoa ainda não tem CPF: o envio dá lugar a "Cadastrar CPF"
   * (sem CPF não há como responder).
   */
  readonly semCpf?: { readonly nome: string; readonly onCadastrar: () => void };
}) {
  const [lista, setLista] = useState<PesquisaDaCandidatura[] | null>(null);
  const [falha, setFalha] = useState(false);
  const [aberta, setAberta] = useState<string | null>(null);

  useEffect(() => {
    setFalha(false);
    cliente
      .pesquisasDaCandidatura(candidaturaId)
      .then(setLista)
      .catch(() => setFalha(true));
  }, [cliente, candidaturaId, versao]);
  const respondidas = lista?.filter((p) => p.respondidaEm).length ?? 0;
  const aguardando = (lista?.length ?? 0) - respondidas;

  return (
    <section className="recrut__secao" aria-labelledby="ficha-pesquisas">
      <div className="recrut__cabecalho">
        <div>
          <h2 id="ficha-pesquisas">
            {primeiroNome ? `Enviadas para ${primeiroNome}` : "Pesquisas"}
          </h2>
          {primeiroNome && lista && lista.length > 0 ? (
            <p className="recrut__mudo" style={{ margin: 0 }}>
              {plural(respondidas, "respondida", "respondidas")} ·{" "}
              {plural(aguardando, "aguardando", "aguardando")}
            </p>
          ) : null}
        </div>
        {semCpf ? (
          <Button variant="secondary" onClick={semCpf.onCadastrar}>
            Cadastrar CPF
          </Button>
        ) : onEnviar ? (
          <Button variant="secondary" onClick={onEnviar}>
            <IconePesquisas tamanho={16} />
            Enviar pesquisa
          </Button>
        ) : null}
      </div>
      {semCpf ? (
        <p className="recrut__alerta" style={{ margin: 0 }}>
          Cadastre o CPF de {semCpf.nome} para enviar pesquisas. Sem ele, não dá
          para responder pelo link.
        </p>
      ) : null}
      {falha ? (
        <p className="recrut__erro" role="alert">
          Não foi possível carregar as pesquisas.
        </p>
      ) : lista === null ? (
        <Esqueleto anunciar={false} rotulo="Carregando…" linhas={3} compacto />
      ) : lista.length === 0 ? (
        <p className="recrut__mudo">
          {primeiroNome
            ? `Nenhuma pesquisa enviada para ${primeiroNome}.`
            : "Nenhuma pesquisa enviada a esta pessoa."}
        </p>
      ) : (
        <ul className="recrut__linha-do-tempo">
          {lista.map((p) => (
            <li key={p.id}>
              <strong>{p.nome}</strong>{" "}
              <span className="recrut__mudo">
                {p.respondidaEm
                  ? `respondida em ${dataCurta(p.respondidaEm)}`
                  : `enviada em ${dataCurta(p.enviadaEm)}${p.email ? ` · ${SITUACAO_DO_EMAIL[p.email] ?? "e-mail na fila"}` : ""} · aguardando resposta`}
              </span>
              {p.respondidaEm && p.secoes && p.valores ? (
                <>
                  {" "}
                  <Button
                    variant="subtle"
                    aria-expanded={aberta === p.id}
                    onClick={() => setAberta((a) => (a === p.id ? null : p.id))}
                  >
                    {aberta === p.id ? "Esconder respostas" : "Ver respostas"}
                  </Button>
                  {aberta === p.id ? (
                    <RespostasDaPessoa
                      rotulo={`Respostas de ${p.nome}`}
                      secoes={p.secoes as Secao[]}
                      valores={p.valores}
                    />
                  ) : null}
                </>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

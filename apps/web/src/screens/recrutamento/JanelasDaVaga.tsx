/**
 * T229 — R-11: as janelas do ciclo de vida da vaga. Encerrar (avisando ou
 * não quem está em andamento), duplicar como rascunho, excluir (com a
 * confirmação dos candidatos e a sugestão de encerrar) e a meta de dias.
 *
 * T231 — R-122: no encerrar, quem recebe por etapa ("X de Y"), o alerta de
 * quem está sem e-mail e o bloco "Não recebem" (aprovados e reprovados).
 *
 * T232 — Encerrar em painel lateral (como a referência); Duplicar com o
 * cartão da original e a descrição do que vai para a cópia (nome
 * obrigatório, Enter confirma); Excluir com os textos de rascunho, vaga sem
 * candidatos e com candidatos, e "Encerrar em vez disso" no lugar de
 * Cancelar quando a vaga está publicada.
 */
import { useEffect, useRef, useState } from "react";
import { FormActions } from "../../components";
import { Button, Dialog, Sheet } from "../../ui";
import {
  IconeArquivar,
  IconeInformacao,
  IconeMaleta,
  IconeRemover,
  IconeRepetir,
} from "../../ui/icones";
import {
  ErroDoRecrutamento,
  type ClienteDoRecrutamento,
  type PreviaDoEncerramento,
  type SituacaoDaVaga,
} from "../../api/recrutamentoClient";
import { candidatos, LIMITES, NOME_DA_ETAPA } from "./regrasDoRecrutamento";
import "./RecrutamentoVagas.css";

/** O mínimo que as janelas precisam da vaga (lista ou detalhe). */
export interface VagaDaJanela {
  readonly id: string;
  readonly titulo: string;
  readonly situacao: SituacaoDaVaga;
  readonly candidatos: { readonly total: number };
}

export function JanelaDeEncerrar({
  cliente,
  vaga,
  onFechar,
  onFeito,
}: {
  readonly cliente: ClienteDoRecrutamento;
  readonly vaga: VagaDaJanela | null;
  readonly onFechar: () => void;
  readonly onFeito: (avisados: number) => void;
}) {
  const [resumo, setResumo] = useState<PreviaDoEncerramento | null>(null);
  const avisados = resumo?.avisados ?? null;
  const [avisar, setAvisar] = useState(true);
  const [previa, setPrevia] = useState<{
    assunto: string;
    texto: string;
  } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  // Janela estável: ao fechar, o conteúdo fica como estava até sumir.
  const [exibida, setExibida] = useState(vaga);
  useEffect(() => {
    if (!vaga) return;
    setExibida(vaga);
    setResumo(null);
    setAvisar(true);
    setPrevia(null);
    setErro("");
    cliente
      .previaDoEncerramento(vaga.id)
      .then(setResumo)
      .catch(() => setResumo({ avisados: 0 }));
  }, [cliente, vaga]);

  async function confirmar() {
    if (!vaga) return;
    setOcupado(true);
    setErro("");
    try {
      const r = await cliente.encerrar(vaga.id, avisar && (avisados ?? 0) > 0);
      onFeito(r.avisados);
    } catch {
      setErro("Não foi possível encerrar a vaga. Nada mudou; tente de novo.");
    } finally {
      setOcupado(false);
    }
  }

  const n = avisados ?? 0;
  return (
    <Sheet
      aberto={vaga !== null}
      titulo={`Encerrar ${(vaga ?? exibida)?.titulo ?? "vaga"}`}
      descricao="A vaga sai da página de carreiras. Candidatos, anotações e histórico continuam aqui."
      icone={<IconeArquivar tamanho={20} />}
      bloqueado={ocupado}
      onFechar={onFechar}
      rodape={
        <FormActions>
          <Button variant="secondary" onClick={onFechar} disabled={ocupado}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            onClick={() => void confirmar()}
            disabled={ocupado || avisados === null}
          >
            {avisar && n > 0
              ? `Encerrar e avisar ${candidatos(n)}`
              : "Encerrar sem avisar"}
          </Button>
        </FormActions>
      }
    >
      <div className="recrut__grupo-motivos" style={{ maxHeight: "none" }}>
        {avisados === null ? (
          <p className="recrut__mudo">Conferindo quem está no processo…</p>
        ) : n === 0 ? (
          <>
            <p className="recrut__mudo">
              Ninguém em Inscritos, Triagem ou Entrevista com e-mail: nenhum
              e-mail sai.
            </p>
            {resumo ? <QuemRecebe resumo={resumo} /> : null}
          </>
        ) : (
          <>
            <label className="recrut__opcao">
              <input
                type="radio"
                name="encerrar-aviso"
                checked={avisar}
                onChange={() => setAvisar(true)}
              />
              <span>
                <strong>Encerrar e avisar quem está no processo</strong>
                <br />
                <span className="recrut__mudo">
                  {candidatos(n)} em Inscritos, Triagem ou Entrevista{" "}
                  {n === 1 ? "recebe" : "recebem"} uma mensagem cordial.
                  Aprovados e reprovados não recebem.
                </span>
              </span>
            </label>
            <label className="recrut__opcao">
              <input
                type="radio"
                name="encerrar-aviso"
                checked={!avisar}
                onChange={() => setAvisar(false)}
              />
              <span>
                <strong>Encerrar sem avisar</strong>
                <br />
                <span className="recrut__mudo">Ninguém recebe e-mail.</span>
              </span>
            </label>
            {resumo ? <QuemRecebe resumo={resumo} /> : null}
            {avisar ? (
              previa ? (
                <div
                  className="recrut__nota"
                  aria-label="Prévia do e-mail de encerramento"
                >
                  <strong>{previa.assunto}</strong>
                  {"\n\n"}
                  {previa.texto}
                </div>
              ) : (
                <Button
                  variant="subtle"
                  onClick={() =>
                    vaga &&
                    cliente
                      .previaDoEmail("encerramento", vaga.id)
                      .then(setPrevia)
                      .catch(() =>
                        setErro("Não foi possível mostrar a prévia."),
                      )
                  }
                >
                  Ver o e-mail de encerramento
                </Button>
              )
            ) : null}
          </>
        )}
        {erro ? (
          <p className="recrut__erro" role="alert">
            {erro}
          </p>
        ) : null}
      </div>
    </Sheet>
  );
}

const NOMES_SEM_EMAIL = 5;

/** R-122 — até cinco nomes de quem fica sem e-mail; o resto em "e mais N". */
export function frasesSemEmail(nomes: readonly string[]): string {
  if (nomes.length === 1) {
    return `${nomes[0]} está sem e-mail válido e não recebe o aviso.`;
  }
  const vistos = nomes.slice(0, NOMES_SEM_EMAIL);
  const resto = nomes.length - vistos.length;
  const lista =
    resto > 0
      ? `${vistos.join(", ")} e mais ${resto}`
      : `${vistos.slice(0, -1).join(", ")} e ${vistos[vistos.length - 1]}`;
  return `${lista} estão sem e-mail válido e não recebem o aviso.`;
}

/** R-122 — por etapa, quem fica sem e-mail e quem não recebe. */
function QuemRecebe({ resumo }: { readonly resumo: PreviaDoEncerramento }) {
  const etapas = (resumo.porEtapa ?? []).filter((e) => e.total > 0);
  const semEmail = resumo.semEmail ?? [];
  const repetidos = resumo.emailRepetido ?? 0;
  const contratados = resumo.contratados ?? 0;
  const aprovados = resumo.aprovados ?? 0;
  const reprovados = resumo.reprovados ?? 0;
  return (
    <>
      {etapas.length > 0 ? (
        <div>
          <strong className="recrut__contador">Recebem o e-mail</strong>
          <ul className="recrut-vagas__quem">
            {etapas.map((e) => (
              <li key={e.etapa}>
                <span>{NOME_DA_ETAPA[e.etapa]}</span>
                <span className="recrut-vagas__numero">
                  {e.recebem} de {e.total}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {semEmail.length > 0 ? (
        <p className="recrut__alerta" style={{ margin: 0 }}>
          {frasesSemEmail(semEmail)}
        </p>
      ) : null}
      {contratados + repetidos + aprovados + reprovados > 0 ? (
        <div>
          <strong className="recrut__contador">Não recebem</strong>
          <ul className="recrut-vagas__quem">
            {contratados > 0 ? (
              <li>
                <span>Contratados</span>
                <span>
                  {contratados === 1
                    ? "1 já foi contratado"
                    : `${contratados} já foram contratados`}
                </span>
              </li>
            ) : null}
            {repetidos > 0 ? (
              <li>
                <span>E-mail repetido</span>
                <span>
                  {repetidos === 1
                    ? "1 divide o e-mail com outra pessoa · o aviso vai uma vez"
                    : `${repetidos} dividem o e-mail com outra pessoa · o aviso vai uma vez`}
                </span>
              </li>
            ) : null}
            {aprovados > 0 ? (
              <li>
                <span>Aprovados</span>
                <span>
                  {aprovados === 1
                    ? "1 foi aprovado"
                    : `${aprovados} foram aprovados`}
                </span>
              </li>
            ) : null}
            {reprovados > 0 ? (
              <li>
                <span>Reprovados</span>
                <span>
                  {reprovados === 1
                    ? "1 reprovado"
                    : `${reprovados} reprovados`}{" "}
                  · a reprovação tem retorno próprio
                </span>
              </li>
            ) : null}
          </ul>
        </div>
      ) : null}
    </>
  );
}

export function JanelaDeDuplicar({
  cliente,
  vaga,
  linhaDaVaga,
  resumoDoSalario,
  onFechar,
  onFeito,
}: {
  readonly cliente: ClienteDoRecrutamento;
  readonly vaga: VagaDaJanela | null;
  /** T232 — "Área · Nível · Modelo · Contrato", no cartão da original. */
  readonly linhaDaVaga?: string;
  /** T232 — a faixa salarial e os benefícios que vão para a cópia. */
  readonly resumoDoSalario?: string;
  readonly onFechar: () => void;
  readonly onFeito: (novaId: string) => void;
}) {
  const campoDoNome = useRef<HTMLInputElement | null>(null);
  // Janela estável: ao fechar, o conteúdo fica como estava até sumir.
  const [exibida, setExibida] = useState(vaga);
  const [titulo, setTitulo] = useState("");
  const [levarSalario, setLevarSalario] = useState(true);
  const [levarPerfil, setLevarPerfil] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  useEffect(() => {
    if (!vaga) return;
    setExibida(vaga);
    setTitulo(vaga.titulo);
    setLevarSalario(true);
    setLevarPerfil(true);
    setErro("");
  }, [vaga]);
  const original = vaga ?? exibida;

  async function confirmar() {
    if (!vaga || ocupado) return;
    if (titulo.trim() === "") {
      setErro("Dê um nome ao rascunho.");
      return;
    }
    setOcupado(true);
    setErro("");
    try {
      const r = await cliente.duplicar(
        vaga.id,
        titulo.trim(),
        levarSalario,
        levarPerfil,
      );
      onFeito(r.id);
    } catch {
      setErro("Não foi possível duplicar a vaga. Tente de novo.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Dialog
      aberto={vaga !== null}
      titulo="Duplicar vaga"
      descricao="Cria um rascunho com base nesta vaga. Nada é publicado até você revisar."
      icone={<IconeRepetir tamanho={20} />}
      bloqueado={ocupado}
      focoInicialRef={campoDoNome}
      onFechar={onFechar}
      rodape={
        <FormActions>
          <Button variant="secondary" onClick={onFechar} disabled={ocupado}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            onClick={() => void confirmar()}
            disabled={ocupado || titulo.trim() === ""}
            aria-busy={ocupado}
          >
            {ocupado ? "Duplicando…" : "Duplicar e revisar"}
          </Button>
        </FormActions>
      }
    >
      <div className="recrut__grupo-motivos" style={{ maxHeight: "none" }}>
        {original ? (
          <div className="recrut-vagas__original">
            <span className="recrut-vagas__vaga-icone" aria-hidden="true">
              <IconeMaleta tamanho={18} />
            </span>
            <span className="recrut-vagas__vaga-texto">
              <strong>{original.titulo}</strong>
              {linhaDaVaga ? (
                <span className="recrut__mudo">{linhaDaVaga}</span>
              ) : null}
            </span>
            <span className="recrut__mudo">Original</span>
          </div>
        ) : null}
        <label className="recrut__campo">
          <span>Nome do rascunho</span>
          <input
            ref={campoDoNome}
            value={titulo}
            maxLength={LIMITES.titulo}
            onChange={(e) => setTitulo(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void confirmar();
            }}
            aria-describedby="duplicar-ajuda"
            aria-invalid={titulo.trim() === "" ? true : undefined}
          />
          <span id="duplicar-ajuda" className="recrut__contador">
            Pode ser o mesmo nome. Dá para trocar depois.
          </span>
        </label>
        <fieldset className="recrut-vagas__levar">
          <legend>Levar para a cópia</legend>
          <label className="recrut__opcao">
            <input type="checkbox" checked disabled />
            <span className="recrut-vagas__item">
              <span>Descrição, responsabilidades e requisitos</span>
              <span className="recrut-vagas__item-descricao">
                Sempre vai junto
              </span>
            </span>
          </label>
          <label className="recrut__opcao">
            <input
              type="checkbox"
              checked={levarSalario}
              onChange={(e) => setLevarSalario(e.target.checked)}
            />
            <span className="recrut-vagas__item">
              <span>Salário e benefícios</span>
              <span className="recrut-vagas__item-descricao">
                {resumoDoSalario ?? "A faixa salarial e os benefícios da vaga"}
              </span>
            </span>
          </label>
          <label className="recrut__opcao">
            <input
              type="checkbox"
              checked={levarPerfil}
              onChange={(e) => setLevarPerfil(e.target.checked)}
            />
            <span className="recrut-vagas__item">
              <span>Perfil ideal e competências</span>
              <span className="recrut-vagas__item-descricao">Só o RH vê</span>
            </span>
          </label>
        </fieldset>
        <p className="recrut-vagas__dica">
          <IconeInformacao tamanho={14} />
          <span>
            Candidatos, anotações, indicadores e o link público ficam só na vaga
            original.
          </span>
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

export function JanelaDeExcluirVaga({
  cliente,
  vaga,
  onFechar,
  onEncerrarEmVez,
  onFeito,
}: {
  readonly cliente: ClienteDoRecrutamento;
  readonly vaga: VagaDaJanela | null;
  readonly onFechar: () => void;
  readonly onEncerrarEmVez: (vaga: VagaDaJanela) => void;
  readonly onFeito: () => void;
}) {
  const [entendi, setEntendi] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  // Janela estável: ao fechar, o conteúdo fica como estava até sumir.
  const [exibida, setExibida] = useState(vaga);
  useEffect(() => {
    if (!vaga) return;
    setExibida(vaga);
    setEntendi(false);
    setErro("");
  }, [vaga]);
  const atual = vaga ?? exibida;
  const total = atual?.candidatos.total ?? 0;
  const rascunho = atual?.situacao === "rascunho";
  const publicada = atual?.situacao === "publicada";

  async function confirmar() {
    if (!vaga) return;
    setOcupado(true);
    setErro("");
    try {
      await cliente.excluir(vaga.id, total > 0 && entendi);
      onFeito();
    } catch (e) {
      setErro(
        e instanceof ErroDoRecrutamento && e.codigo === "confirmacao_necessaria"
          ? "Chegaram candidatos novos. Confira o número e confirme de novo."
          : "Não foi possível excluir a vaga. Nada foi apagado; tente de novo.",
      );
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Dialog
      aberto={vaga !== null}
      titulo={`Excluir ${rascunho ? "rascunho " : ""}${atual?.titulo ?? "vaga"}?`}
      icone={<IconeRemover tamanho={20} />}
      destrutiva
      papel="alertdialog"
      bloqueado={ocupado}
      onFechar={onFechar}
      rodape={
        <FormActions>
          {publicada ? (
            <Button
              variant="secondary"
              data-acao-segura
              onClick={() => vaga && onEncerrarEmVez(vaga)}
              disabled={ocupado}
            >
              Encerrar em vez disso
            </Button>
          ) : (
            <Button
              variant="secondary"
              data-acao-segura
              onClick={onFechar}
              disabled={ocupado}
            >
              Cancelar
            </Button>
          )}
          <Button
            variant="danger"
            onClick={() => void confirmar()}
            disabled={ocupado || (total > 0 && !entendi)}
            aria-busy={ocupado}
          >
            {ocupado
              ? "Excluindo…"
              : rascunho
                ? "Excluir rascunho"
                : "Excluir vaga"}
          </Button>
        </FormActions>
      }
    >
      <div className="recrut__grupo-motivos" style={{ maxHeight: "none" }}>
        {rascunho ? (
          <p style={{ margin: 0 }}>
            O rascunho some da lista. Ele ainda não foi publicado e não tem
            candidatos.
          </p>
        ) : total > 0 ? (
          <>
            <p style={{ margin: 0 }}>
              Some a vaga,{" "}
              {total === 1
                ? "o candidato dela"
                : `os ${candidatos(total)} dela`}
              , as anotações, os documentos e os currículos. Não dá para
              desfazer.
            </p>
            <label className="recrut__opcao">
              <input
                type="checkbox"
                checked={entendi}
                onChange={(e) => setEntendi(e.target.checked)}
              />
              <span>
                Entendi que{" "}
                {total === 1
                  ? "o candidato será apagado"
                  : `os ${candidatos(total)} serão apagados`}
              </span>
            </label>
          </>
        ) : (
          <p style={{ margin: 0 }}>
            Some a vaga e o link público dela. Não dá para desfazer.
          </p>
        )}
        {publicada ? (
          <p className="recrut__nota" style={{ margin: 0 }}>
            Prefere guardar o histórico? Encerre a vaga em vez de excluir: ela
            sai do ar e os dados continuam.
          </p>
        ) : null}
        {erro ? (
          <p className="recrut__erro" role="alert">
            {erro}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}

export function JanelaDaMeta({
  cliente,
  vagaId,
  atual,
  aberta,
  onFechar,
  onFeito,
}: {
  readonly cliente: ClienteDoRecrutamento;
  readonly vagaId: string;
  readonly atual: number | null;
  readonly aberta: boolean;
  readonly onFechar: () => void;
  readonly onFeito: (meta: number | null) => void;
}) {
  const [valor, setValor] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  useEffect(() => {
    setValor(atual === null ? "" : String(atual));
    setErro("");
  }, [atual, aberta]);

  async function salvar(meta: number | null) {
    if (meta !== null && (!Number.isInteger(meta) || meta < 1 || meta > 365)) {
      setErro("Use um número de 1 a 365.");
      return;
    }
    setOcupado(true);
    try {
      const r = await cliente.meta(vagaId, meta);
      onFeito(r.metaDias);
    } catch {
      setErro("Não foi possível salvar a meta. Tente de novo.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Dialog
      aberto={aberta}
      titulo="Meta para fechar a vaga"
      descricao="Em quantos dias, desde a publicação, você quer contratar."
      bloqueado={ocupado}
      onFechar={onFechar}
      rodape={
        <FormActions>
          {atual !== null ? (
            <Button
              variant="subtle"
              onClick={() => void salvar(null)}
              disabled={ocupado}
            >
              Tirar a meta
            </Button>
          ) : null}
          <Button variant="secondary" onClick={onFechar} disabled={ocupado}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            onClick={() =>
              void salvar(valor.trim() === "" ? null : Number(valor))
            }
            disabled={ocupado}
          >
            Salvar meta
          </Button>
        </FormActions>
      }
    >
      <label className="recrut__campo">
        <span>Dias</span>
        <input
          type="number"
          inputMode="numeric"
          min={1}
          max={365}
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          aria-invalid={erro ? true : undefined}
        />
        {erro ? (
          <span className="recrut__erro" role="alert">
            {erro}
          </span>
        ) : null}
      </label>
    </Dialog>
  );
}

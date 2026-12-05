/**
 * T229 — R-14 e R-16: reprovar (motivo padrão ou próprio, comentário
 * interno e aviso opcional por e-mail, com prévia; quem se candidatou nunca
 * vê o motivo nem o comentário) e aprovar (contratar pela Nova admissão ou
 * só mover, e o que fazer com os demais candidatos da vaga).
 */
import { useEffect, useMemo, useState } from "react";
import { FormActions } from "../../components";
import { Button, Dialog } from "../../ui";
import { IconeBuscar, IconeSucesso } from "../../ui/icones";
import type {
  ClienteDoRecrutamento,
  MotivoEscolhido,
  MotivosDeReprovacao,
} from "../../api/recrutamentoClient";
import { candidatos, LIMITES, semAcento } from "./regrasDoRecrutamento";

export interface AlvoDoFunil {
  readonly id: string;
  readonly nome: string;
}

export function JanelaDeReprovar({
  cliente,
  vagaId,
  alvos,
  onFechar,
  onFeito,
}: {
  readonly cliente: ClienteDoRecrutamento;
  readonly vagaId: string;
  readonly alvos: readonly AlvoDoFunil[] | null;
  readonly onFechar: () => void;
  readonly onFeito: (r: { reprovadas: number; avisos: number }) => void;
}) {
  const [motivos, setMotivos] = useState<MotivosDeReprovacao | null>(null);
  const [busca, setBusca] = useState("");
  const [escolha, setEscolha] = useState<MotivoEscolhido | null>(null);
  const [comentario, setComentario] = useState("");
  const [avisar, setAvisar] = useState(true);
  const [previa, setPrevia] = useState<{
    assunto: string;
    texto: string;
  } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const aberto = alvos !== null && alvos.length > 0;

  useEffect(() => {
    if (!aberto) return;
    setBusca("");
    setEscolha(null);
    setComentario("");
    setAvisar(true);
    setPrevia(null);
    setErro("");
    cliente
      .motivos()
      .then(setMotivos)
      .catch(() =>
        setErro("Não foi possível carregar os motivos. Feche e tente de novo."),
      );
  }, [aberto, cliente]);

  const termo = semAcento(busca.trim());
  const grupos = useMemo(
    () =>
      (motivos?.padrao ?? [])
        .map((g) => ({
          ...g,
          motivos: g.motivos.filter(
            (m) => !termo || semAcento(m.nome).includes(termo),
          ),
        }))
        .filter((g) => g.motivos.length > 0),
    [motivos, termo],
  );
  const proprios = (motivos?.proprios ?? []).filter(
    (m) => !termo || semAcento(m.nome).includes(termo),
  );
  const existeIgual =
    termo !== "" &&
    [
      ...(motivos?.padrao ?? []).flatMap((g) => g.motivos),
      ...(motivos?.proprios ?? []),
    ].some((m) => semAcento(m.nome) === termo);
  const podeCriar = busca.trim().length >= 2 && !existeIgual;

  const n = alvos?.length ?? 0;
  const titulo =
    n === 1 ? `Reprovar ${alvos![0]!.nome}` : `Reprovar ${candidatos(n)}`;
  const rotulo = avisar
    ? n === 1
      ? "Reprovar e enviar e-mail"
      : `Reprovar ${n} e enviar e-mail`
    : "Reprovar";
  const igual = (a: MotivoEscolhido | null, b: MotivoEscolhido) =>
    JSON.stringify(a) === JSON.stringify(b);

  async function confirmar() {
    if (!alvos || ocupado) return;
    if (!escolha) {
      setErro("Escolha o motivo.");
      return;
    }
    setOcupado(true);
    setErro("");
    try {
      const r = await cliente.reprovar(
        alvos.map((a) => a.id),
        escolha,
        comentario.trim(),
        avisar,
      );
      onFeito(r);
    } catch {
      setErro("Não foi possível reprovar. Nada foi salvo; tente de novo.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Dialog
      aberto={aberto}
      titulo={titulo}
      descricao="Escolha o motivo. Quem se candidatou não vê o motivo nem o comentário."
      bloqueado={ocupado}
      alterado={escolha !== null || comentario.trim() !== ""}
      onFechar={onFechar}
      rodape={
        <FormActions>
          <Button variant="secondary" onClick={onFechar} disabled={ocupado}>
            Cancelar
          </Button>
          <Button
            variant="danger"
            onClick={() => void confirmar()}
            disabled={ocupado || !escolha}
          >
            {rotulo}
          </Button>
        </FormActions>
      }
    >
      <div
        className="recrut__grupo-motivos"
        style={{ maxHeight: "none" }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            void confirmar();
          }
        }}
      >
        <label className="recrut__busca">
          <span className="recrut__so-leitor">Buscar ou escrever o motivo</span>
          <IconeBuscar tamanho={16} />
          <input
            type="search"
            placeholder="Buscar ou escrever o motivo"
            value={busca}
            maxLength={LIMITES.motivoNome}
            onChange={(e) => setBusca(e.target.value)}
          />
        </label>
        <fieldset
          className="recrut__grupo-motivos"
          style={{ border: 0, padding: 0, margin: 0 }}
        >
          <legend className="recrut__so-leitor">Motivo</legend>
          {motivos === null && !erro ? (
            <span className="recrut__mudo">Carregando motivos…</span>
          ) : null}
          {podeCriar ? (
            <label className="recrut__opcao">
              <input
                type="radio"
                name="motivo"
                checked={igual(escolha, { novo: busca.trim() })}
                onChange={() => setEscolha({ novo: busca.trim() })}
              />
              <span>
                <strong>Usar “{busca.trim()}”</strong>
                <br />
                <span className="recrut__mudo">
                  Fica salvo para as próximas reprovações.
                </span>
              </span>
            </label>
          ) : null}
          {proprios.length > 0 ? (
            <div>
              <strong className="recrut__contador">Criados pelo RH</strong>
              {proprios.map((m) => (
                <label key={m.id} className="recrut__opcao">
                  <input
                    type="radio"
                    name="motivo"
                    checked={igual(escolha, { proprioId: m.id })}
                    onChange={() => setEscolha({ proprioId: m.id })}
                  />
                  <span>{m.nome}</span>
                </label>
              ))}
            </div>
          ) : null}
          {grupos.map((g) => (
            <div key={g.grupo}>
              <strong className="recrut__contador">{g.grupo}</strong>
              {g.motivos.map((m) => (
                <label key={m.codigo} className="recrut__opcao">
                  <input
                    type="radio"
                    name="motivo"
                    checked={igual(escolha, { codigo: m.codigo })}
                    onChange={() => setEscolha({ codigo: m.codigo })}
                  />
                  <span>{m.nome}</span>
                </label>
              ))}
            </div>
          ))}
          {motivos &&
          grupos.length === 0 &&
          proprios.length === 0 &&
          !podeCriar ? (
            <span className="recrut__mudo">Nenhum motivo com esse nome.</span>
          ) : null}
        </fieldset>
        <label className="recrut__campo">
          <span>Comentário interno (opcional)</span>
          <textarea
            className="recrut__campo-texto"
            rows={3}
            maxLength={LIMITES.comentario}
            value={comentario}
            onChange={(e) => setComentario(e.target.value)}
          />
        </label>
        <label className="recrut__opcao">
          <input
            type="checkbox"
            checked={avisar}
            onChange={(e) => setAvisar(e.target.checked)}
          />
          <span>
            Avisar por e-mail
            <br />
            <span className="recrut__mudo">
              Mensagem cordial agradecendo a participação, sem citar o motivo.
              Quem já recebeu não recebe de novo.
            </span>
          </span>
        </label>
        {avisar ? (
          previa ? (
            <div
              className="recrut__nota"
              aria-label="Prévia do e-mail de reprovação"
            >
              <strong>{previa.assunto}</strong>
              {"\n\n"}
              {previa.texto}
            </div>
          ) : (
            <div>
              <Button
                variant="subtle"
                onClick={() =>
                  cliente
                    .previaDoEmail("reprovacao", vagaId)
                    .then(setPrevia)
                    .catch(() => setErro("Não foi possível mostrar a prévia."))
                }
              >
                Ver a prévia do e-mail
              </Button>
            </div>
          )
        ) : null}
        <span className="recrut__contador">
          Ctrl + Enter reprova · Esc cancela
        </span>
        {erro ? (
          <p className="recrut__erro" role="alert">
            {erro}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}

export type DemaisCandidatos =
  "deixar" | "reprovar_avisando" | "reprovar_sem_aviso";

export function JanelaDeAprovar({
  cliente,
  alvo,
  emAndamento,
  vagaPublicada,
  jaContratado,
  onFechar,
  onFeito,
}: {
  readonly cliente: ClienteDoRecrutamento;
  readonly alvo: AlvoDoFunil | null;
  /** Os outros candidatos da vaga ainda em Inscritos, Triagem ou Entrevista. */
  readonly emAndamento: number;
  readonly vagaPublicada: boolean;
  readonly jaContratado: boolean;
  readonly onFechar: () => void;
  readonly onFeito: (r: {
    contratar: boolean;
    reprovadas: number;
    avisos: number;
    vagaEncerrada: boolean;
  }) => void;
}) {
  const [contratar, setContratar] = useState(true);
  const [demais, setDemais] = useState<DemaisCandidatos>("deixar");
  const [encerrar, setEncerrar] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  useEffect(() => {
    setContratar(!jaContratado);
    setDemais("deixar");
    setEncerrar(false);
    setErro("");
  }, [alvo, jaContratado]);

  async function confirmar() {
    if (!alvo) return;
    setOcupado(true);
    setErro("");
    try {
      const r = await cliente.aprovar(
        alvo.id,
        demais,
        encerrar && vagaPublicada,
      );
      onFeito({ contratar: contratar && !jaContratado, ...r });
    } catch {
      setErro("Não foi possível aprovar. Nada foi alterado; tente de novo.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Dialog
      aberto={alvo !== null}
      titulo={`${alvo?.nome ?? "Candidato"} vai para Aprovados`}
      descricao="O que você quer fazer agora?"
      icone={<IconeSucesso tamanho={20} />}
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
            disabled={ocupado}
          >
            {contratar && !jaContratado
              ? "Continuar para a admissão"
              : "Mover para Aprovados"}
          </Button>
        </FormActions>
      }
    >
      <div className="recrut__grupo-motivos" style={{ maxHeight: "none" }}>
        <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="recrut__so-leitor">O que fazer</legend>
          <label className="recrut__opcao">
            <input
              type="radio"
              name="aprovar-acao"
              checked={contratar && !jaContratado}
              disabled={jaContratado}
              onChange={() => setContratar(true)}
            />
            <span>
              <strong>
                {jaContratado
                  ? "Já é colaborador"
                  : "Contratar pela Nova admissão"}
              </strong>
              <br />
              <span className="recrut__mudo">
                Abre a Nova admissão com nome, e-mail, telefone e CPF já
                preenchidos. Ao concluir, a pessoa vira colaboradora e a
                candidatura fica ligada a ela.
              </span>
            </span>
          </label>
          <label className="recrut__opcao">
            <input
              type="radio"
              name="aprovar-acao"
              checked={!contratar || jaContratado}
              onChange={() => setContratar(false)}
            />
            <span>
              <strong>Só mover para Aprovados</strong>
              <br />
              <span className="recrut__mudo">
                Para quando a admissão vai ser feita mais tarde.
              </span>
            </span>
          </label>
        </fieldset>
        {emAndamento > 0 ? (
          <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
            <legend>
              E os outros candidatos da vaga? ({emAndamento} em andamento)
            </legend>
            <label className="recrut__opcao">
              <input
                type="radio"
                name="aprovar-demais"
                checked={demais === "deixar"}
                onChange={() => setDemais("deixar")}
              />
              <span>
                Deixar como estão
                <br />
                <span className="recrut__mudo">
                  A vaga continua aberta e eles seguem no quadro.
                </span>
              </span>
            </label>
            <label className="recrut__opcao">
              <input
                type="radio"
                name="aprovar-demais"
                checked={demais === "reprovar_avisando"}
                onChange={() => setDemais("reprovar_avisando")}
              />
              <span>
                Mover para Reprovados e avisar por e-mail
                <br />
                <span className="recrut__mudo">
                  Motivo “Outro candidato selecionado”. Quem já foi reprovado
                  não recebe de novo.
                </span>
              </span>
            </label>
            <label className="recrut__opcao">
              <input
                type="radio"
                name="aprovar-demais"
                checked={demais === "reprovar_sem_aviso"}
                onChange={() => setDemais("reprovar_sem_aviso")}
              />
              <span>
                Mover para Reprovados sem avisar
                <br />
                <span className="recrut__mudo">Ninguém recebe e-mail.</span>
              </span>
            </label>
          </fieldset>
        ) : null}
        {vagaPublicada ? (
          <label className="recrut__opcao">
            <input
              type="checkbox"
              checked={encerrar}
              onChange={(e) => setEncerrar(e.target.checked)}
            />
            <span>
              Encerrar a vaga também
              <br />
              <span className="recrut__mudo">
                A vaga sai da página de carreiras.
              </span>
            </span>
          </label>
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

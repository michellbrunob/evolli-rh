/**
 * T258 (entrega 7, P-50 e P-51) — as janelas da lista: conferir em lote,
 * publicar no Portal, retirar, lembrar, remover da conferência e histórico.
 */
import { useId, useState } from "react";
import type {
  ClienteDosHolerites,
  Holerite,
  ResultadoDaPublicacao,
  TipoDeHolerite,
} from "../../../api/holeritesClient";
import { Button, FormField, Modal, StatusBadge } from "../../../components";
import { formatarInstante } from "../../../format/data";
import { plural } from "../../../format/plural";
import { IconeAviso, IconeInformacao } from "../../../ui/icones";
import { pessoasNoTexto } from "../comunsDaFolha";
import { mensagemDoErro } from "../textosDaFolha";
import type { LinhaDaLista } from "./regrasDosHolerites";
import {
  SITUACAO_DA_VERSAO,
  TIPO_DE_HOLERITE,
  paginasNoTexto,
} from "./textosDosHolerites";

interface Janela {
  readonly cliente: ClienteDosHolerites;
  readonly folhaId: string;
  readonly onFechar: () => void;
  /** Deu certo: fecha, recarrega e avisa. */
  readonly onFeito: (titulo: string, texto?: string) => void;
}

/** Uma ação por vez, com o erro dentro da janela. */
function useAcao() {
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const agir = async (fazer: () => Promise<void>, padrao: string) => {
    if (ocupado) return;
    setOcupado(true);
    setErro(null);
    try {
      await fazer();
    } catch (e) {
      setErro(mensagemDoErro(e, padrao));
      setOcupado(false);
    }
  };
  return { ocupado, erro, agir };
}

const ErroDaJanela = ({ erro }: { readonly erro: string | null }) =>
  erro ? (
    <p className="folha__erro" role="alert">
      {erro}
    </p>
  ) : null;

// ------------------------------------------------------- conferir em lote

export function JanelaDeConferirTodos({
  cliente,
  folhaId,
  prontos,
  comDiferenca,
  outros,
  onFechar,
  onFeito,
}: Janela & {
  readonly prontos: readonly Holerite[];
  readonly comDiferenca: readonly Holerite[];
  /** Têm aviso ou foram ligados pelo RH: só um a um. */
  readonly outros: number;
}) {
  const { ocupado, erro, agir } = useAcao();
  const conferir = (lista: readonly Holerite[], diferenca: boolean) =>
    void agir(async () => {
      let alterados = 0;
      for (let i = 0; i < lista.length; i += 500)
        alterados += (
          await cliente.mudarSituacao(folhaId, {
            ids: lista.slice(i, i + 500).map((h) => h.id),
            acao: "conferir",
            ...(diferenca ? { comDiferenca: true } : {}),
          })
        ).alterados;
      onFeito(plural(alterados, "holerite conferido", "holerites conferidos"));
    }, "Não foi possível conferir.");
  return (
    <Modal
      aberto
      titulo="Conferir em lote"
      onFechar={onFechar}
      bloqueado={ocupado}
      rodape={
        <>
          {comDiferenca.length > 0 ? (
            <Button
              variant="secondary"
              disabled={ocupado}
              onClick={() => conferir([...prontos, ...comDiferenca], true)}
            >
              {`Conferir também os com diferença (${comDiferenca.length})`}
            </Button>
          ) : null}
          <Button
            disabled={ocupado || prontos.length === 0}
            aria-busy={ocupado || undefined}
            onClick={() => conferir(prontos, false)}
          >
            {`Conferir os prontos (${prontos.length})`}
          </Button>
        </>
      }
    >
      <div className="folha__formulario">
        <p>
          {prontos.length === 0
            ? "Nenhum holerite está pronto para conferir em lote."
            : `${plural(prontos.length, "holerite está pronto", "holerites estão prontos")}: pessoa identificada, mês e empresa certos e valores iguais aos da folha.`}
        </p>
        {comDiferenca.length > 0 ? (
          <p className="folha__nota folha__nota--alerta">
            <IconeAviso tamanho={16} />
            <span>
              {`${plural(comDiferenca.length, "holerite tem", "holerites têm")} valores diferentes dos da folha. Confirme com a contabilidade antes de conferir.`}
            </span>
          </p>
        ) : null}
        {outros > 0 ? (
          <p className="folha__suave">
            {`${plural(outros, "holerite tem aviso ou foi ligado pelo RH e fica", "holerites têm aviso ou foram ligados pelo RH e ficam")} para conferir um a um.`}
          </p>
        ) : null}
        <ErroDaJanela erro={erro} />
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- publicar

/** O resultado da publicação, em uma frase só. */
export function textoDaPublicacao(r: ResultadoDaPublicacao): string {
  const partes: string[] = [];
  if (r.avisados > 0)
    partes.push(plural(r.avisados, "e-mail de aviso", "e-mails de aviso"));
  if (r.convidados > 0)
    partes.push(plural(r.convidados, "convite enviado", "convites enviados"));
  if (r.semAviso > 0)
    partes.push(
      plural(r.semAviso, "pessoa sem aviso", "pessoas sem aviso por e-mail"),
    );
  if (r.falhas.length > 0)
    partes.push(
      `${plural(r.falhas.length, "não foi publicado e continua conferido", "não foram publicados e continuam conferidos")}`,
    );
  return partes.join(" · ");
}

const LOTE_DA_PUBLICACAO = 50;

export function JanelaDePublicar({
  cliente,
  folhaId,
  linhas,
  onFechar,
  onFeito,
  onFalhou,
}: Janela & {
  /** As linhas com holerite conferido. */
  readonly linhas: readonly LinhaDaLista[];
  readonly onFalhou: (titulo: string, texto: string) => void;
}) {
  const id = useId();
  const acessam = linhas.filter((l) => l.pessoa.portal === "no_portal").length;
  const convidaveis = linhas.filter((l) =>
    ["nao_convidado", "expirado"].includes(l.pessoa.portal),
  ).length;
  const convidados = linhas.filter(
    (l) => l.pessoa.portal === "convidado",
  ).length;
  const semCaminho = linhas.length - acessam - convidaveis - convidados;
  const trocas = linhas.filter((l) => l.noPortal !== null).length;
  const [avisar, setAvisar] = useState(true);
  const [convidar, setConvidar] = useState(true);
  const [confirmacao, setConfirmacao] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [feitos, setFeitos] = useState(0);
  const { ocupado, erro, agir } = useAcao();

  const publicar = () =>
    void agir(async () => {
      const ids = linhas.map((l) => l.atual!.id);
      const total = {
        publicados: [] as string[],
        falhas: [] as string[],
        avisados: 0,
        convidados: 0,
        semAviso: 0,
      };
      try {
        for (let i = 0; i < ids.length; i += LOTE_DA_PUBLICACAO) {
          const r = await cliente.publicar(folhaId, {
            ids: ids.slice(i, i + LOTE_DA_PUBLICACAO),
            avisar: avisar && acessam > 0,
            convidar: convidar && convidaveis > 0,
            pedirConfirmacao: confirmacao,
            ...(motivo.trim() ? { motivo: motivo.trim() } : {}),
          });
          total.publicados.push(...r.publicados);
          total.falhas.push(...r.falhas);
          total.avisados += r.avisados;
          total.convidados += r.convidados;
          total.semAviso += r.semAviso;
          setFeitos(Math.min(ids.length, i + LOTE_DA_PUBLICACAO));
        }
      } catch (e) {
        // Parou no meio: o que já foi fica publicado.
        if (total.publicados.length === 0) throw e;
        onFalhou(
          "A publicação parou no meio",
          `${plural(total.publicados.length, "holerite já está", "holerites já estão")} no Portal. Publique de novo para os outros.`,
        );
        return;
      }
      const titulo = plural(
        total.publicados.length,
        "holerite no Portal",
        "holerites no Portal",
      );
      if (total.publicados.length === 0)
        onFalhou(
          "Nenhum holerite foi publicado",
          "Eles continuam conferidos. Tente de novo em instantes.",
        );
      else onFeito(titulo, textoDaPublicacao(total) || undefined);
    }, "Não foi possível publicar.");

  return (
    <Modal
      aberto
      titulo={`Publicar ${plural(linhas.length, "holerite", "holerites")} no Portal`}
      descricao="Cada pessoa vê só o dela. Quem já tem um holerite deste tipo no mês passa a ver o novo."
      onFechar={onFechar}
      bloqueado={ocupado}
      rodape={
        <>
          <Button variant="secondary" disabled={ocupado} onClick={onFechar}>
            Cancelar
          </Button>
          <Button
            disabled={ocupado}
            aria-busy={ocupado || undefined}
            onClick={publicar}
          >
            {ocupado && linhas.length > LOTE_DA_PUBLICACAO
              ? `Publicando ${feitos} de ${linhas.length}…`
              : convidar && convidaveis > 0
                ? `Convidar ${convidaveis} e publicar`
                : "Publicar"}
          </Button>
        </>
      }
    >
      <div className="folha__formulario">
        <dl className="holerites__dados">
          <div>
            <dt>Já acessam o Portal</dt>
            <dd>{pessoasNoTexto(acessam)}</dd>
          </div>
          {convidados > 0 ? (
            <div>
              <dt>Com convite em aberto</dt>
              <dd>{pessoasNoTexto(convidados)}</dd>
            </div>
          ) : null}
          <div>
            <dt>Ainda sem acesso</dt>
            <dd>{pessoasNoTexto(convidaveis)}</dd>
          </div>
          {semCaminho > 0 ? (
            <div>
              <dt>Sem e-mail ou sem conta possível</dt>
              <dd>{pessoasNoTexto(semCaminho)}</dd>
            </div>
          ) : null}
        </dl>
        {convidaveis > 0 ? (
          <label className="folha__opcao">
            <input
              type="checkbox"
              checked={convidar}
              onChange={(e) => setConvidar(e.target.checked)}
            />
            <span>
              {`Convidar para o Portal quem ainda não acessa (${convidaveis})`}
              <span className="folha__suave">
                A pessoa recebe o convite por e-mail e encontra o holerite ao
                entrar.
              </span>
            </span>
          </label>
        ) : null}
        {acessam > 0 ? (
          <label className="folha__opcao">
            <input
              type="checkbox"
              checked={avisar}
              onChange={(e) => setAvisar(e.target.checked)}
            />
            <span>
              {`Avisar por e-mail quem já acessa (${acessam})`}
              <span className="folha__suave">
                O e-mail diz que o holerite está no Portal, sem valores.
              </span>
            </span>
          </label>
        ) : null}
        <label className="folha__opcao">
          <input
            type="checkbox"
            checked={confirmacao}
            onChange={(e) => setConfirmacao(e.target.checked)}
          />
          <span>
            Pedir que a pessoa confirme o recebimento
            <span className="folha__suave">
              A data e a hora da confirmação ficam no histórico.
            </span>
          </span>
        </label>
        {trocas > 0 ? (
          <FormField
            id={`${id}-motivo`}
            label="Motivo da troca"
            help={`${plural(trocas, "pessoa já tem", "pessoas já têm")} um holerite deste tipo no Portal. O motivo vai no e-mail de aviso.`}
          >
            {(control) => (
              <input
                {...control}
                type="text"
                maxLength={300}
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
              />
            )}
          </FormField>
        ) : null}
        {semCaminho > 0 ? (
          <p className="folha__nota folha__nota--alerta">
            <IconeAviso tamanho={16} />
            <span>
              {`${plural(semCaminho, "pessoa não será avisada", "pessoas não serão avisadas")}: falta o e-mail no cadastro ou ela usa outra conta do Evolli.`}
            </span>
          </p>
        ) : null}
        <ErroDaJanela erro={erro} />
      </div>
    </Modal>
  );
}

// ----------------------------------------------------------------- retirar

export function JanelaDeRetirar({
  cliente,
  folhaId,
  nome,
  holerite,
  onFechar,
  onFeito,
}: Janela & { readonly nome: string; readonly holerite: Holerite }) {
  const id = useId();
  const [motivo, setMotivo] = useState("");
  const [tentou, setTentou] = useState(false);
  const { ocupado, erro, agir } = useAcao();
  const falta = tentou && motivo.trim() === "";
  return (
    <Modal
      aberto
      titulo={`Retirar do Portal o holerite de ${nome}?`}
      descricao="A pessoa deixa de ver o holerite. O arquivo e o registro de quem abriu ficam no histórico."
      onFechar={onFechar}
      bloqueado={ocupado}
      alterado={motivo !== ""}
      rodape={
        <>
          <Button variant="secondary" disabled={ocupado} onClick={onFechar}>
            Cancelar
          </Button>
          <Button
            className="folha__botao-perigo"
            disabled={ocupado}
            aria-busy={ocupado || undefined}
            onClick={() => {
              setTentou(true);
              if (motivo.trim() === "") return;
              void agir(async () => {
                await cliente.retirar(folhaId, [holerite.id], motivo.trim());
                onFeito("Holerite retirado do Portal");
              }, "Não foi possível retirar.");
            }}
          >
            Retirar
          </Button>
        </>
      }
    >
      <div className="folha__formulario">
        <FormField
          id={`${id}-motivo`}
          label="Motivo"
          required
          help="Só o RH vê."
          {...(falta ? { error: "Preencha este campo." } : {})}
        >
          {(control) => (
            <input
              {...control}
              type="text"
              maxLength={300}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
            />
          )}
        </FormField>
        <ErroDaJanela erro={erro} />
      </div>
    </Modal>
  );
}

// ------------------------------------------------------- remover e lembrar

/** Confirmação simples, com o erro na própria janela. */
export function JanelaDeConfirmar({
  titulo,
  texto,
  confirmar,
  perigo = false,
  fazer,
  onFechar,
}: {
  readonly titulo: string;
  readonly texto: string;
  readonly confirmar: string;
  readonly perigo?: boolean;
  readonly fazer: () => Promise<void>;
  readonly onFechar: () => void;
}) {
  const { ocupado, erro, agir } = useAcao();
  return (
    <Modal
      aberto
      titulo={titulo}
      onFechar={onFechar}
      bloqueado={ocupado}
      rodape={
        <>
          <Button variant="secondary" disabled={ocupado} onClick={onFechar}>
            Cancelar
          </Button>
          <Button
            className={perigo ? "folha__botao-perigo" : undefined}
            disabled={ocupado}
            aria-busy={ocupado || undefined}
            onClick={() => void agir(fazer, "Não foi possível concluir.")}
          >
            {confirmar}
          </Button>
        </>
      }
    >
      <div className="folha__formulario">
        <p>{texto}</p>
        <ErroDaJanela erro={erro} />
      </div>
    </Modal>
  );
}

type OQueRemover = "sem_dono" | "ligados" | "todos";

export function JanelaDeRemoverEmConferencia({
  cliente,
  folhaId,
  ligados,
  paginas,
  onFechar,
  onFeito,
}: Janela & {
  readonly ligados: readonly Holerite[];
  readonly paginas: readonly Holerite[];
}) {
  const opcoes: { id: OQueRemover; rotulo: string; lista: Holerite[] }[] = [
    {
      id: "sem_dono" as const,
      rotulo: "Só as páginas sem dono",
      lista: [...paginas],
    },
    {
      id: "ligados" as const,
      rotulo: "Só os holerites ligados a alguém",
      lista: [...ligados],
    },
    {
      id: "todos" as const,
      rotulo: "Tudo o que está em conferência",
      lista: [...ligados, ...paginas],
    },
  ].filter((o) => o.lista.length > 0);
  const [escolha, setEscolha] = useState<OQueRemover>(opcoes[0]!.id);
  const { ocupado, erro, agir } = useAcao();
  const lista = opcoes.find((o) => o.id === escolha)!.lista;
  return (
    <Modal
      aberto
      titulo="Remover da conferência"
      descricao="O que já está no Portal não muda. As pessoas removidas ficam sem holerite até um novo envio."
      onFechar={onFechar}
      bloqueado={ocupado}
      rodape={
        <>
          <Button variant="secondary" disabled={ocupado} onClick={onFechar}>
            Cancelar
          </Button>
          <Button
            className="folha__botao-perigo"
            disabled={ocupado}
            aria-busy={ocupado || undefined}
            onClick={() =>
              void agir(async () => {
                let n = 0;
                for (let i = 0; i < lista.length; i += 500)
                  n += (
                    await cliente.mudarSituacao(folhaId, {
                      ids: lista.slice(i, i + 500).map((h) => h.id),
                      acao: "descartar",
                      motivo: "Removido pelo RH (em lote)",
                    })
                  ).alterados;
                onFeito(plural(n, "item removido", "itens removidos"));
              }, "Não foi possível remover.")
            }
          >
            {`Remover ${lista.length}`}
          </Button>
        </>
      }
    >
      <fieldset className="folha__opcoes">
        <legend>O que remover</legend>
        {opcoes.map((o) => (
          <label key={o.id} className="folha__opcao">
            <input
              type="radio"
              name="remover"
              checked={o.id === escolha}
              onChange={() => setEscolha(o.id)}
            />
            <span>{`${o.rotulo} (${o.lista.length})`}</span>
          </label>
        ))}
      </fieldset>
      <ErroDaJanela erro={erro} />
    </Modal>
  );
}

// --------------------------------------------------------------- histórico

export function PainelDasVersoes({
  linha,
  tipo,
  onVer,
  onFechar,
}: {
  readonly linha: LinhaDaLista;
  readonly tipo: TipoDeHolerite;
  /** Sem permissão de abrir o PDF, não há botão. */
  readonly onVer: ((h: Holerite) => void) | null;
  readonly onFechar: () => void;
}) {
  return (
    <Modal
      aberto
      posicao="lateral"
      titulo="Histórico do holerite"
      descricao={`${linha.pessoa.nome} · ${TIPO_DE_HOLERITE[tipo].rotulo}`}
      onFechar={onFechar}
    >
      <div className="folha__painel">
        {linha.pelaFichaEm ? (
          <p className="folha__nota">
            <IconeInformacao tamanho={16} />
            <span>
              {`Há um holerite enviado pela ficha da pessoa em ${formatarInstante(linha.pelaFichaEm)}. Ele aparece em Documentos.`}
            </span>
          </p>
        ) : null}
        <ul className="folha__lista" aria-label="Versões do holerite">
          {linha.versoes.map((h) => (
            <li key={h.id}>
              <span className="folha__item">
                <span className="folha__selos">
                  <strong>{`Versão ${h.versao ?? 1}`}</strong>
                  <StatusBadge
                    variant={
                      h.situacao === "no_portal"
                        ? "success"
                        : h.situacao === "retirado"
                          ? "warning"
                          : ["substituido", "descartado"].includes(h.situacao)
                            ? "neutral"
                            : "info"
                    }
                  >
                    {SITUACAO_DA_VERSAO[h.situacao]}
                  </StatusBadge>
                </span>
                <span className="folha__suave">
                  {`Enviado em ${formatarInstante(h.enviadoEm)} · ${paginasNoTexto(h)}`}
                </span>
                {h.conferidoEm ? (
                  <span className="folha__suave">
                    {`Conferido em ${formatarInstante(h.conferidoEm)}${h.conferidoComDiferenca ? ", com diferença" : ""}`}
                  </span>
                ) : null}
                {h.publicadoEm ? (
                  <span className="folha__suave">
                    {`No Portal desde ${formatarInstante(h.publicadoEm)}`}
                  </span>
                ) : null}
                {h.publicadoEm ? (
                  <span className="folha__suave">
                    {h.vistoEm
                      ? `Aberto pela pessoa em ${formatarInstante(h.vistoEm)}`
                      : "A pessoa não abriu"}
                  </span>
                ) : null}
                {h.confirmadoEm ? (
                  <span className="folha__suave">
                    {`Recebimento confirmado em ${formatarInstante(h.confirmadoEm)}`}
                  </span>
                ) : h.pedirConfirmacao && h.situacao === "no_portal" ? (
                  <span className="folha__suave">
                    Aguardando a confirmação do recebimento
                  </span>
                ) : null}
                {h.encerradoEm ? (
                  <span className="folha__suave">
                    {`${SITUACAO_DA_VERSAO[h.situacao]} em ${formatarInstante(h.encerradoEm)}${h.motivo ? ` · ${h.motivo}` : ""}`}
                  </span>
                ) : null}
              </span>
              {onVer ? (
                <Button
                  variant="subtle"
                  aria-label={`Ver a versão ${h.versao ?? 1}`}
                  onClick={() => onVer(h)}
                >
                  Ver
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      </div>
    </Modal>
  );
}

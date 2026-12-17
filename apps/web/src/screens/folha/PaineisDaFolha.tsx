/**
 * T258 — os painéis laterais da folha do mês (paridade P-23, P-43 e P-44):
 * incluir colaboradores, conferência, totais por coluna, histórico e
 * datas e responsável. A planilha ocupa a página; o resto abre
 * ao lado, pelo menu de ações.
 */
import { useId, useState } from "react";
import type {
  CodigoDeInconsistencia,
  DatasDaFolha,
  EventoDaFolha,
  FolhaDaCompetencia,
  ForaDaFolha,
  MotivoForaDaFolha,
} from "../../api/folhaClient";
import { Button, FormField, Modal, StatusBadge } from "../../components";
import {
  formatarCompetenciaPorExtenso,
  formatarDiaCivil,
  formatarInstante,
} from "../../format/data";
import { formatarCentavos } from "../../format/moeda";
import { plural } from "../../format/plural";
import { IconeAviso, IconeInformacao, IconeSucesso } from "../../ui/icones";
import { rotuloDoVinculo } from "../portal/textosDoPortal";
import { GRUPOS_DA_COLUNA } from "./colunasDaFolha";
import { listaDeNomes, pessoasNoTexto } from "./comunsDaFolha";
import {
  CampoDasObservacoes,
  CamposDeQuemFaz,
  type ErrosDosCampos,
  erroDoCampo,
} from "./QuemFazEDatas";
import { SEM_DEPARTAMENTO, formatarQuantidade } from "./regrasDaPlanilha";
import {
  CONFERENCIA,
  EVENTO_DA_FOLHA,
  MOTIVO_FORA_DA_FOLHA,
  NIVEL_DA_CONFERENCIA,
  ORDEM_DA_CONFERENCIA,
} from "./textosDaFolha";

interface Painel {
  readonly folha: FolhaDaCompetencia;
  readonly onFechar: () => void;
}

/** O que "Atualizar com o cadastro" resolve. */
const DO_CADASTRO: readonly CodigoDeInconsistencia[] = [
  "cadastro_mudou",
  "faltas_desatualizadas",
];

function nomesDoItem(
  folha: FolhaDaCompetencia,
  c: CodigoDeInconsistencia,
): string[] {
  if (c === "ativo_fora_da_folha")
    return folha.fora
      .filter((p) => p.motivo === "nao_incluida" || p.motivo === "sem_admissao")
      .map((p) => p.nome);
  return folha.pessoas
    .filter((p) => p.inconsistencias.some((i) => i.codigo === c))
    .map((p) => p.nome);
}

/** Os itens da conferência, com o caminho para as pessoas de cada um. */
export function ListaDaConferencia({
  folha,
  onVer,
  onAtualizar = null,
}: {
  readonly folha: FolhaDaCompetencia;
  readonly onVer: (codigo: CodigoDeInconsistencia) => void;
  /** Traz o que mudou no cadastro (`null`: sem permissão ou ocupado). */
  readonly onAtualizar?: (() => void) | null;
}) {
  const codigos = ORDEM_DA_CONFERENCIA.filter(
    (c) => (folha.conferencia.porCodigo[c] ?? 0) > 0,
  );
  if (codigos.length === 0)
    return (
      <p className="folha__nota folha__nota--certo">
        <IconeSucesso tamanho={16} />
        <span>Nenhum bloqueio nem alerta nesta folha.</span>
      </p>
    );
  return (
    <ul className="folha__lista" aria-label="Itens da conferência">
      {codigos.map((c) => {
        const bloqueia = NIVEL_DA_CONFERENCIA[c] === "bloqueia";
        const quem = nomesDoItem(folha, c);
        return (
          <li key={c}>
            <span className="folha__item">
              <strong>{CONFERENCIA[c].titulo}</strong>
              {quem.length > 0 ? <span>{listaDeNomes(quem)}</span> : null}
              <span className="folha__suave">{CONFERENCIA[c].texto}</span>
            </span>
            <span className="folha__selos">
              <StatusBadge variant={bloqueia ? "danger" : "warning"}>
                {`${bloqueia ? "Bloqueio" : "Alerta"} · ${pessoasNoTexto(folha.conferencia.porCodigo[c] ?? 0)}`}
              </StatusBadge>
              {onAtualizar && DO_CADASTRO.includes(c) ? (
                <Button variant="secondary" onClick={onAtualizar}>
                  Atualizar com o cadastro
                </Button>
              ) : null}
              <Button
                variant="subtle"
                aria-label={`Ver pessoas: ${CONFERENCIA[c].titulo}`}
                onClick={() => onVer(c)}
              >
                Ver pessoas
              </Button>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export function PainelDaConferencia({
  folha,
  onFechar,
  onVer,
  onAtualizar,
}: Painel & {
  readonly onVer: (codigo: CodigoDeInconsistencia) => void;
  readonly onAtualizar: (() => void) | null;
}) {
  return (
    <Modal
      aberto
      posicao="lateral"
      titulo="Conferência"
      descricao={`${plural(folha.conferencia.bloqueios, "bloqueio", "bloqueios")} · ${plural(folha.conferencia.alertas, "alerta", "alertas")}`}
      onFechar={onFechar}
    >
      <div className="folha__painel">
        <ListaDaConferencia
          folha={folha}
          onVer={onVer}
          onAtualizar={onAtualizar}
        />
        <p className="folha__suave">
          Bloqueios impedem o fechamento. Alertas pedem que quem fecha confirme
          que conferiu.
        </p>
      </div>
    </Modal>
  );
}

export function PainelDosTotais({ folha, onFechar }: Painel) {
  return (
    <Modal
      aberto
      posicao="lateral"
      titulo="Totais por coluna"
      descricao={`${pessoasNoTexto(folha.pessoas.length)} na folha de ${formatarCompetenciaPorExtenso(folha.competencia)}`}
      onFechar={onFechar}
    >
      <div className="folha__painel">
        {folha.porRubrica.length === 0 ? (
          <div className="folha__vazio">
            <strong>Nenhum lançamento ainda</strong>
          </div>
        ) : (
          <div className="folha__tabela-caixa">
            <table className="folha__tabela" aria-label="Totais por coluna">
              <thead>
                <tr>
                  <th scope="col">Coluna</th>
                  <th scope="col" className="folha__valor">
                    Pessoas
                  </th>
                  <th scope="col" className="folha__valor">
                    Total
                  </th>
                </tr>
              </thead>
              <tbody>
                {folha.porRubrica.map((r) => (
                  <tr key={r.rubricaId}>
                    <td>
                      <span className="folha__pessoa">
                        <strong>{r.nome}</strong>
                        <span className="folha__suave">
                          {r.formato === "quantidade"
                            ? "Quantidade · não soma"
                            : GRUPOS_DA_COLUNA.find((g) => g.id === r.grupo)!
                                .rotulo}
                        </span>
                      </span>
                    </td>
                    <td className="folha__valor">{r.pessoas}</td>
                    <td className="folha__valor">
                      {r.formato === "quantidade"
                        ? formatarQuantidade(r.centavos)
                        : formatarCentavos(r.centavos)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <dl className="folha__totais-da-folha">
          <div>
            <dt>Ganhos</dt>
            <dd>{formatarCentavos(folha.totais.proventos)}</dd>
          </div>
          <div>
            <dt>Descontos</dt>
            <dd>{formatarCentavos(folha.totais.descontos)}</dd>
          </div>
          <div>
            <dt>Líquido</dt>
            <dd>{formatarCentavos(folha.totais.liquido)}</dd>
          </div>
          <div>
            <dt>Custo da empresa (não soma)</dt>
            <dd>{formatarCentavos(folha.totais.informativos)}</dd>
          </div>
        </dl>
      </div>
    </Modal>
  );
}

export function PainelDoHistorico({
  historico,
  onFechar,
}: {
  readonly historico: readonly EventoDaFolha[];
  readonly onFechar: () => void;
}) {
  return (
    <Modal
      aberto
      posicao="lateral"
      titulo="Histórico"
      descricao="O que aconteceu com esta folha, do mais recente ao mais antigo."
      onFechar={onFechar}
    >
      <div className="folha__painel">
        {historico.length === 0 ? (
          <div className="folha__vazio">
            <strong>Sem eventos</strong>
          </div>
        ) : (
          <ul className="folha__lista" aria-label="Histórico da folha">
            {historico.map((e, i) => (
              <li key={`${e.em}-${i}`}>
                <span className="folha__item">
                  <strong>
                    {EVENTO_DA_FOLHA[e.tipo]}
                    {e.quantidade === null
                      ? ""
                      : e.tipo === "sincronizada"
                        ? e.quantidade === 0
                          ? " · nada mudou"
                          : ` · ${plural(e.quantidade, "mudança", "mudanças")}`
                        : ` · ${pessoasNoTexto(e.quantidade)}`}
                  </strong>
                  {e.justificativa ? (
                    <span className="folha__suave">{`“${e.justificativa}”`}</span>
                  ) : null}
                  <span className="folha__suave">
                    {`${formatarInstante(e.em)}${e.por ? ` · ${e.por}` : ""}`}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}

/** Quem está ativo e ficou de fora: marcar e incluir de uma vez. */
/** "admissão em 05/01/2027", "desligamento em 10/11/2026" ou nada. */
function dataDoMotivo(p: ForaDaFolha): string {
  if (p.motivo === "admissao_depois" && p.dataAdmissao)
    return ` (admissão em ${formatarDiaCivil(p.dataAdmissao)})`;
  if (p.motivo === "desligado_antes" && p.dataDesligamento)
    return ` (desligamento em ${formatarDiaCivil(p.dataDesligamento)})`;
  return "";
}

/** Primeiro quem falta no mês, depois quem está fora do contrato. */
const ordemDeFora = (p: ForaDaFolha) =>
  p.motivo === "sem_admissao" ? 1 : p.foraDoPeriodo ? 2 : 0;

export function PainelDeIncluir({
  folha,
  editar,
  ocupado,
  onFechar,
  onIncluir,
}: Painel & {
  readonly editar: boolean;
  readonly ocupado: boolean;
  readonly onIncluir: (
    vinculoIds: readonly string[],
    foraDoPeriodo: boolean,
  ) => void;
}) {
  const [busca, setBusca] = useState("");
  const [motivo, setMotivo] = useState("");
  const [departamento, setDepartamento] = useState("");
  const [contrato, setContrato] = useState("");
  const [marcadas, setMarcadas] = useState<ReadonlySet<string>>(new Set());
  const [ciente, setCiente] = useState(false);
  const sem = (t: string) =>
    t
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
  const fora = [...folha.fora].sort(
    (a, b) =>
      ordemDeFora(a) - ordemDeFora(b) || a.nome.localeCompare(b.nome, "pt-BR"),
  );
  const visiveis = fora.filter(
    (p) =>
      sem(`${p.nome} ${p.cargo ?? ""}`).includes(sem(busca.trim())) &&
      (!motivo || p.motivo === motivo) &&
      (!departamento ||
        (p.departamento ?? SEM_DEPARTAMENTO) === departamento) &&
      (!contrato || p.tipoVinculo === contrato),
  );
  // "Marcar todas" não leva quem está fora do contrato: isso se escolhe.
  const podem = visiveis.filter((p) => p.podeIncluir && !p.foraDoPeriodo);
  const todas =
    podem.length > 0 && podem.every((p) => marcadas.has(p.vinculoId));
  const n = marcadas.size;
  const foraDoContrato = fora.filter(
    (p) => p.foraDoPeriodo && marcadas.has(p.vinculoId),
  );
  const unicos = (valores: readonly string[]) =>
    [...new Set(valores)].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const filtros = [
    {
      rotulo: "Motivo",
      todos: "Todos os motivos",
      valor: motivo,
      mudar: setMotivo,
      opcoes: unicos(fora.map((p) => p.motivo)).map((m) => ({
        id: m,
        nome: MOTIVO_FORA_DA_FOLHA[m as MotivoForaDaFolha],
      })),
    },
    {
      rotulo: "Departamento",
      todos: "Todos os departamentos",
      valor: departamento,
      mudar: setDepartamento,
      opcoes: unicos(fora.map((p) => p.departamento ?? SEM_DEPARTAMENTO)).map(
        (d) => ({ id: d, nome: d }),
      ),
    },
    {
      rotulo: "Contrato",
      todos: "Todos os contratos",
      valor: contrato,
      mudar: setContrato,
      opcoes: unicos(fora.map((p) => p.tipoVinculo)).map((t) => ({
        id: t,
        nome: rotuloDoVinculo(t),
      })),
    },
  ].filter((f) => f.opcoes.length > 1);

  const marcar = (ids: readonly string[], entra: boolean) =>
    setMarcadas((m) => {
      const novo = new Set(m);
      for (const id of ids) {
        if (entra) novo.add(id);
        else novo.delete(id);
      }
      return novo;
    });

  return (
    <Modal
      aberto
      posicao="lateral"
      titulo="Incluir colaboradores"
      descricao={
        fora.length === 0
          ? "Todos os vínculos ativos no mês estão na folha."
          : `${plural(fora.length, "pessoa fora", "pessoas fora")} da folha de ${formatarCompetenciaPorExtenso(folha.competencia)}`
      }
      onFechar={onFechar}
      bloqueado={ocupado}
      rodape={
        editar && fora.length > 0 ? (
          <>
            <Button variant="secondary" onClick={onFechar} disabled={ocupado}>
              Cancelar
            </Button>
            <Button
              disabled={
                n === 0 || ocupado || (foraDoContrato.length > 0 && !ciente)
              }
              aria-busy={ocupado || undefined}
              onClick={() =>
                onIncluir([...marcadas], foraDoContrato.length > 0)
              }
            >
              {n === 0 ? "Incluir" : `Incluir ${pessoasNoTexto(n)}`}
            </Button>
          </>
        ) : undefined
      }
    >
      <div className="folha__painel">
        {fora.length === 0 ? (
          <div className="folha__vazio">
            <strong>Ninguém de fora</strong>
            <span>Todo mundo já está na folha.</span>
          </div>
        ) : (
          <>
            {fora.length > 5 ? (
              <>
                <input
                  type="search"
                  className="folha__busca"
                  placeholder="Buscar por nome ou cargo"
                  aria-label="Buscar quem ficou de fora"
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                />
                {filtros.length > 0 ? (
                  <div className="folha__fora-filtros">
                    {filtros.map((f) => (
                      <select
                        key={f.rotulo}
                        aria-label={f.rotulo}
                        value={f.valor}
                        onChange={(e) => f.mudar(e.target.value)}
                      >
                        <option value="">{f.todos}</option>
                        {f.opcoes.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.nome}
                          </option>
                        ))}
                      </select>
                    ))}
                  </div>
                ) : null}
              </>
            ) : null}
            {editar && podem.length > 1 ? (
              <label className="folha__marcar-todas">
                <input
                  type="checkbox"
                  checked={todas}
                  onChange={() =>
                    marcar(
                      podem.map((p) => p.vinculoId),
                      !todas,
                    )
                  }
                />
                {`Marcar todas (${podem.length})`}
              </label>
            ) : null}
            <ul className="folha__lista" aria-label="Pessoas fora da folha">
              {visiveis.map((p) => (
                <li key={p.vinculoId}>
                  <label
                    className={`folha__fora-linha${p.podeIncluir ? "" : " folha__fora-linha--nao"}`}
                  >
                    {editar ? (
                      <input
                        type="checkbox"
                        aria-label={`Incluir ${p.nome}`}
                        disabled={!p.podeIncluir || ocupado}
                        checked={marcadas.has(p.vinculoId)}
                        onChange={(e) =>
                          marcar([p.vinculoId], e.target.checked)
                        }
                      />
                    ) : null}
                    <span className="folha__item">
                      <strong>{p.nome}</strong>
                      <span className="folha__suave">
                        {[
                          p.cargo,
                          p.departamento,
                          rotuloDoVinculo(p.tipoVinculo),
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                      <span className="folha__suave">
                        {`${MOTIVO_FORA_DA_FOLHA[p.motivo]}${dataDoMotivo(p)}`}
                      </span>
                      {p.podeIncluir ? null : (
                        <span className="folha__suave">
                          Preencha a data de admissão na ficha para incluir.
                        </span>
                      )}
                    </span>
                    {p.podeIncluir ? (
                      <span className="folha__fora-salario">
                        {p.salario === null
                          ? "Sem salário"
                          : formatarCentavos(p.salario)}
                        <span className="folha__suave">salário do mês</span>
                      </span>
                    ) : null}
                  </label>
                </li>
              ))}
              {visiveis.length === 0 ? (
                <li>
                  <span className="folha__suave">
                    Ninguém com essa busca ou filtro.
                  </span>
                </li>
              ) : null}
            </ul>
            {foraDoContrato.length > 0 ? (
              <div className="folha__aviso-linha">
                <p>
                  {`${listaDeNomes(foraDoContrato.map((p) => p.nome))}: o contrato não cobre ${formatarCompetenciaPorExtenso(folha.competencia)}. ${foraDoContrato.length === 1 ? "Entra" : "Entram"} na folha com um alerta.`}
                </p>
                <label className="folha__ciente">
                  <input
                    type="checkbox"
                    checked={ciente}
                    onChange={(e) => setCiente(e.target.checked)}
                  />
                  <span>Incluir mesmo assim.</span>
                </label>
              </div>
            ) : null}
            <p className="folha__suave">
              Entram com o salário e os benefícios do cadastro. Os valores podem
              ser ajustados na planilha.
            </p>
          </>
        )}
      </div>
    </Modal>
  );
}

/** Datas e responsável só desta folha. */
export function PainelDasDatas({
  folha,
  ocupado,
  recusas,
  erro,
  onFechar,
  onSalvar,
}: Painel & {
  readonly ocupado: boolean;
  readonly recusas: ErrosDosCampos;
  /** A recusa do servidor, à vista no painel. */
  readonly erro: string | null;
  readonly onSalvar: (d: DatasDaFolha) => void;
}) {
  const id = useId();
  const inicial = {
    dataFechamento: folha.dataFechamento ?? "",
    dataPagamento: folha.dataPagamento ?? "",
    responsavel: folha.responsavel,
    responsavelNome: folha.responsavelNome ?? "",
    observacao: folha.observacao ?? "",
  };
  const [v, setV] = useState(inicial);
  const [tentou, setTentou] = useState(false);
  const deFora =
    v.responsavel === "escritorio_externo" || v.responsavel === "software";
  const locais: Record<string, string> = {};
  if (
    v.dataFechamento &&
    v.dataPagamento &&
    v.dataPagamento <= v.dataFechamento
  )
    locais.dataPagamento = "antes_do_fechamento";
  if (deFora && !v.responsavelNome.trim())
    locais.responsavelNome = "obrigatorio";
  const erros = tentou ? { ...recusas, ...locais } : {};
  const alterado = JSON.stringify(v) !== JSON.stringify(inicial);
  const depoisDoPrazo =
    v.dataPagamento !== "" && v.dataPagamento > folha.limiteDoPagamento;

  return (
    <Modal
      aberto
      posicao="lateral"
      titulo="Datas e responsável"
      descricao={`Só da folha de ${formatarCompetenciaPorExtenso(folha.competencia)}. O padrão dos próximos meses fica em Configurar.`}
      onFechar={onFechar}
      bloqueado={ocupado}
      alterado={alterado}
      rodape={
        <>
          <Button variant="secondary" onClick={onFechar} disabled={ocupado}>
            Cancelar
          </Button>
          <Button
            disabled={ocupado || !alterado}
            aria-busy={ocupado || undefined}
            onClick={() => {
              setTentou(true);
              if (Object.keys(locais).length > 0) return;
              onSalvar({
                dataFechamento: v.dataFechamento || null,
                dataPagamento: v.dataPagamento || null,
                responsavel: v.responsavel,
                responsavelNome: deFora ? v.responsavelNome.trim() : null,
                observacao: v.observacao.trim() || null,
              });
            }}
          >
            Salvar
          </Button>
        </>
      }
    >
      <div className="folha__painel">
        <div className="folha__grade-2">
          <FormField
            id={`${id}-fechamento`}
            label="Fecha em"
            {...erroDoCampo(erros, "dataFechamento")}
          >
            {(control) => (
              <input
                {...control}
                type="date"
                value={v.dataFechamento}
                onChange={(e) => setV({ ...v, dataFechamento: e.target.value })}
              />
            )}
          </FormField>
          <FormField
            id={`${id}-pagamento`}
            label="Paga em"
            {...erroDoCampo(erros, "dataPagamento")}
          >
            {(control) => (
              <input
                {...control}
                type="date"
                value={v.dataPagamento}
                onChange={(e) => setV({ ...v, dataPagamento: e.target.value })}
              />
            )}
          </FormField>
        </div>
        <h3 className="folha__painel-titulo">Quem faz a folha</h3>
        <CamposDeQuemFaz
          valores={v}
          onMudar={(q) => setV({ ...v, ...q })}
          erros={erros}
          disabled={ocupado}
        />
        <CampoDasObservacoes
          valores={v}
          onMudar={(observacao) => setV({ ...v, observacao })}
          erros={erros}
          disabled={ocupado}
        />
        {depoisDoPrazo ? (
          <p className="folha__alerta-curto">
            <IconeAviso tamanho={14} />
            Pagamento depois do 5º dia útil do mês seguinte (CLT, art. 459)
          </p>
        ) : null}
        {erro ? (
          <p className="folha__erro" role="alert">
            {erro}
          </p>
        ) : null}
        {v.dataPagamento !== inicial.dataPagamento ? (
          <p className="folha__nota">
            <IconeInformacao tamanho={16} />
            <span>
              O IRRF usa a tabela em vigor na data de pagamento. Depois de mudar
              a data, calcule de novo na planilha.
            </span>
          </p>
        ) : null}
      </div>
    </Modal>
  );
}

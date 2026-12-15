/**
 * T258 — os painéis laterais da folha do mês (paridade P-23, P-43 e P-44):
 * incluir colaboradores, conferência, totais por coluna, holerites,
 * histórico e datas e responsável. A planilha ocupa a página; o resto abre
 * ao lado, pelo menu de ações.
 */
import { useId, useState } from "react";
import type {
  CodigoDeInconsistencia,
  DatasDaFolha,
  EventoDaFolha,
  FolhaDaCompetencia,
  HoleriteDaFolha,
} from "../../api/folhaClient";
import { Button, FormField, Modal, StatusBadge } from "../../components";
import {
  formatarCompetenciaPorExtenso,
  formatarInstante,
} from "../../format/data";
import { formatarCentavos } from "../../format/moeda";
import { plural } from "../../format/plural";
import { IconeInformacao, IconeSucesso } from "../../ui/icones";
import { rotuloDoVinculo } from "../portal/textosDoPortal";
import { pessoasNoTexto } from "./comunsDaFolha";
import {
  CamposDeQuemFaz,
  type ErrosDosCampos,
  erroDoCampo,
} from "./QuemFazEDatas";
import {
  CONFERENCIA,
  EVENTO_DA_FOLHA,
  MOTIVO_FORA_DA_FOLHA,
  NATUREZA_DA_RUBRICA,
  NIVEL_DA_CONFERENCIA,
  ORDEM_DA_CONFERENCIA,
} from "./textosDaFolha";

interface Painel {
  readonly folha: FolhaDaCompetencia;
  readonly onFechar: () => void;
}

/** Os itens da conferência, com o caminho para as pessoas de cada um. */
export function ListaDaConferencia({
  folha,
  onVer,
}: {
  readonly folha: FolhaDaCompetencia;
  readonly onVer: (codigo: CodigoDeInconsistencia) => void;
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
        return (
          <li key={c}>
            <span className="folha__item">
              <strong>{CONFERENCIA[c].titulo}</strong>
              <span className="folha__suave">{CONFERENCIA[c].texto}</span>
            </span>
            <span className="folha__selos">
              <StatusBadge variant={bloqueia ? "danger" : "warning"}>
                {`${bloqueia ? "Bloqueio" : "Alerta"} · ${pessoasNoTexto(folha.conferencia.porCodigo[c] ?? 0)}`}
              </StatusBadge>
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
}: Painel & { readonly onVer: (codigo: CodigoDeInconsistencia) => void }) {
  return (
    <Modal
      aberto
      posicao="lateral"
      titulo="Conferência"
      descricao={`${plural(folha.conferencia.bloqueios, "bloqueio", "bloqueios")} · ${plural(folha.conferencia.alertas, "alerta", "alertas")}`}
      onFechar={onFechar}
    >
      <div className="folha__painel">
        <ListaDaConferencia folha={folha} onVer={onVer} />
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
                          {NATUREZA_DA_RUBRICA[r.natureza]}
                        </span>
                      </span>
                    </td>
                    <td className="folha__valor">{r.pessoas}</td>
                    <td className="folha__valor">
                      {formatarCentavos(r.centavos)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <dl className="folha__totais-da-folha">
          <div>
            <dt>Proventos</dt>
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
            <dt>Informativos (não somam)</dt>
            <dd>{formatarCentavos(folha.totais.informativos)}</dd>
          </div>
        </dl>
      </div>
    </Modal>
  );
}

export function PainelDeHolerites({
  folha,
  holerites,
  onFechar,
}: Painel & { readonly holerites: readonly HoleriteDaFolha[] }) {
  return (
    <Modal
      aberto
      posicao="lateral"
      titulo="Holerites"
      descricao={`${holerites.filter((h) => h.enviados > 0).length} de ${pessoasNoTexto(holerites.length)} com holerite de ${formatarCompetenciaPorExtenso(folha.competencia)}`}
      onFechar={onFechar}
    >
      <div className="folha__painel">
        <p className="folha__nota">
          <IconeInformacao tamanho={16} />
          <span>
            O Evolli não gera holerite. Aqui aparecem os holerites em PDF
            enviados na ficha de cada pessoa (Documentos, categoria Holerite)
            para este mês.
          </span>
        </p>
        {holerites.length > 0 ? (
          <ul className="folha__lista" aria-label="Holerites do mês">
            {holerites.map((h) => (
              <li key={h.folhaPessoaId}>
                <span className="folha__item">
                  <strong>{h.nome}</strong>
                </span>
                {h.enviados > 0 ? (
                  <StatusBadge variant="success">
                    {plural(
                      h.enviados,
                      "holerite enviado",
                      "holerites enviados",
                    )}
                  </StatusBadge>
                ) : (
                  <StatusBadge>Sem holerite</StatusBadge>
                )}
              </li>
            ))}
          </ul>
        ) : null}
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
                        ? ` · ${plural(e.quantidade, "mudança", "mudanças")}`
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
export function PainelDeIncluir({
  folha,
  editar,
  ocupado,
  onFechar,
  onIncluir,
}: Painel & {
  readonly editar: boolean;
  readonly ocupado: boolean;
  readonly onIncluir: (vinculoIds: string[]) => void;
}) {
  const [busca, setBusca] = useState("");
  const [marcadas, setMarcadas] = useState<ReadonlySet<string>>(new Set());
  const sem = (t: string) =>
    t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const visiveis = folha.fora.filter((p) =>
    sem(p.nome).includes(sem(busca.trim())),
  );
  const podem = visiveis.filter((p) => p.podeIncluir);
  const todas =
    podem.length > 0 && podem.every((p) => marcadas.has(p.vinculoId));
  const n = marcadas.size;

  const marcar = (id: string) =>
    setMarcadas((m) => {
      const novo = new Set(m);
      if (novo.has(id)) novo.delete(id);
      else novo.add(id);
      return novo;
    });

  return (
    <Modal
      aberto
      posicao="lateral"
      titulo="Incluir colaboradores"
      descricao={
        folha.fora.length === 0
          ? "Todos os vínculos ativos no mês estão na folha."
          : `${plural(folha.fora.length, "pessoa fora", "pessoas fora")} da folha de ${formatarCompetenciaPorExtenso(folha.competencia)}`
      }
      onFechar={onFechar}
      bloqueado={ocupado}
      rodape={
        editar && folha.fora.length > 0 ? (
          <>
            <Button variant="secondary" onClick={onFechar} disabled={ocupado}>
              Cancelar
            </Button>
            <Button
              disabled={n === 0 || ocupado}
              aria-busy={ocupado || undefined}
              onClick={() => onIncluir([...marcadas])}
            >
              {n === 0 ? "Incluir" : `Incluir ${pessoasNoTexto(n)}`}
            </Button>
          </>
        ) : undefined
      }
    >
      <div className="folha__painel">
        {folha.fora.length === 0 ? (
          <div className="folha__vazio">
            <strong>Ninguém de fora</strong>
            <span>Todo mundo já está na folha.</span>
          </div>
        ) : (
          <>
            {folha.fora.length > 5 ? (
              <input
                type="search"
                className="folha__busca"
                placeholder="Buscar por nome"
                aria-label="Buscar quem ficou de fora"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
              />
            ) : null}
            {editar && podem.length > 1 ? (
              <label className="folha__marcar-todas">
                <input
                  type="checkbox"
                  checked={todas}
                  onChange={() =>
                    setMarcadas(
                      todas
                        ? new Set()
                        : new Set(podem.map((p) => p.vinculoId)),
                    )
                  }
                />
                {`Marcar todas que podem entrar (${podem.length})`}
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
                        onChange={() => marcar(p.vinculoId)}
                      />
                    ) : null}
                    <span className="folha__item">
                      <strong>{p.nome}</strong>
                      <span className="folha__suave">
                        {`${rotuloDoVinculo(p.tipoVinculo)} · ${MOTIVO_FORA_DA_FOLHA[p.motivo]}`}
                      </span>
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
                  <span className="folha__suave">Ninguém com esse nome.</span>
                </li>
              ) : null}
            </ul>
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
  onFechar,
  onSalvar,
}: Painel & {
  readonly ocupado: boolean;
  readonly recusas: ErrosDosCampos;
  readonly onSalvar: (d: DatasDaFolha) => void;
}) {
  const id = useId();
  const inicial = {
    dataFechamento: folha.dataFechamento ?? "",
    dataPagamento: folha.dataPagamento ?? "",
    responsavel: folha.responsavel,
    responsavelNome: folha.responsavelNome ?? "",
  };
  const [v, setV] = useState(inicial);
  const [tentou, setTentou] = useState(false);
  const deFora =
    v.responsavel === "escritorio_externo" || v.responsavel === "software";
  const locais: Record<string, string> = {};
  if (v.dataFechamento && v.dataPagamento && v.dataPagamento < v.dataFechamento)
    locais.dataPagamento = "antes_do_fechamento";
  if (deFora && !v.responsavelNome.trim())
    locais.responsavelNome = "obrigatorio";
  const erros = tentou ? { ...recusas, ...locais } : {};
  const alterado = JSON.stringify(v) !== JSON.stringify(inicial);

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

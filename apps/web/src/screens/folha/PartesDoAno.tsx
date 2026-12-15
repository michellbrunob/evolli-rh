/**
 * T258 — as partes da lista do ano: o começo (nenhuma folha) e os três
 * cartões (folha atual, fechado no ano e média por mês).
 */
import type { MesDoAno } from "../../api/folhaClient";
import { Button, StatusBadge } from "../../components";
import { formatarCompetenciaPorExtenso } from "../../format/data";
import { formatarCentavos } from "../../format/moeda";
import { plural } from "../../format/plural";
import { IconeAviso, IconeFolha, IconeMais } from "../../ui/icones";
import {
  type NumerosDoAno,
  andamento,
  barrasDoAno,
  comparacaoComAMedia,
  mesCurto,
  nomeDoMes,
  porcento,
  textoDoFechamento,
  textoDoPagamento,
  variacao,
} from "./regrasDoAno";
import { SITUACAO_DA_FOLHA } from "./textosDaFolha";

const PASSOS = [
  { titulo: "Configure uma vez", texto: "Datas e quem faz a folha" },
  { titulo: "Confira os valores", texto: "Salário e benefícios já vêm" },
  { titulo: "Nos próximos meses", texto: "Um clique e a folha abre" },
] as const;

/** Nenhuma folha ainda: o que vai acontecer e o botão para começar. */
export function ComecoDaFolha({
  editar,
  onComecar,
}: {
  readonly editar: boolean;
  readonly onComecar: () => void;
}) {
  return (
    <section className="folha__comeco" aria-labelledby="folha-comeco">
      <span className="folha__comeco-icone" aria-hidden="true">
        <IconeFolha tamanho={36} />
      </span>
      <h2 id="folha-comeco">Vamos montar a primeira folha</h2>
      <p>
        Você configura uma vez as datas e quem faz a folha. O Evolli traz as
        pessoas ativas, o salário e os benefícios de cada uma.
      </p>
      <ol className="folha__comeco-passos">
        {PASSOS.map((p, i) => (
          <li key={p.titulo}>
            <span className="folha__comeco-numero" aria-hidden="true">
              {i + 1}
            </span>
            <strong>{p.titulo}</strong>
            <span>{p.texto}</span>
          </li>
        ))}
      </ol>
      {editar ? (
        <Button onClick={onComecar}>
          <IconeMais tamanho={18} />
          Configurar a primeira folha
        </Button>
      ) : (
        <p>O RH ou o DP cria a primeira folha. Depois ela aparece aqui.</p>
      )}
    </section>
  );
}

export function CartaoDaFolhaAtual({
  mes,
  anterior,
  dia,
  podeCriar,
  ocupado,
  criando,
  onAbrir,
  onCriar,
}: {
  readonly mes: MesDoAno;
  readonly anterior: MesDoAno | undefined;
  readonly dia: string;
  readonly podeCriar: boolean;
  readonly ocupado: boolean;
  readonly criando: boolean;
  readonly onAbrir: (folhaId: string) => void;
  readonly onCriar: () => void;
}) {
  const nome = nomeDoMes(mes.competencia);
  const { folhaId, situacao } = mes;
  if (!folhaId || !situacao)
    return (
      <article className="folha__cartao folha__cartao--atual">
        <div className="folha__cartao-topo">
          <h2>{nome}</h2>
          <StatusBadge variant="neutral">Não criada</StatusBadge>
        </div>
        <p className="folha__suave">
          {podeCriar
            ? "A folha deste mês ainda não foi criada. O Evolli copia as pessoas, as datas e quem faz da folha anterior."
            : "A folha deste mês ainda não foi criada."}
        </p>
        {podeCriar ? (
          <div className="folha__cartao-acao">
            <Button
              onClick={onCriar}
              disabled={ocupado}
              aria-busy={criando || undefined}
            >
              <IconeMais tamanho={16} />
              {`Criar a folha de ${nome.split(" ")[0]!.toLowerCase()}`}
            </Button>
          </div>
        ) : null}
      </article>
    );
  const liquido = mes.totais?.liquido ?? 0;
  const v = variacao(liquido, anterior?.totais?.liquido ?? 0);
  const parte = Math.round(andamento(mes, dia) * 100);
  const fechamento = textoDoFechamento(mes, dia);
  return (
    <article className="folha__cartao folha__cartao--atual">
      <div className="folha__cartao-topo">
        <h2>{nome}</h2>
        <StatusBadge variant={SITUACAO_DA_FOLHA[situacao].tom}>
          {SITUACAO_DA_FOLHA[situacao].rotulo}
        </StatusBadge>
      </div>
      <span className="folha__suave">Líquido a pagar</span>
      <div className="folha__cartao-linha">
        <strong className="folha__cartao-valor folha__cartao-valor--maior">
          {formatarCentavos(liquido)}
        </strong>
        {v !== null && anterior ? (
          <span className="folha__variacao">
            {v === 0
              ? `Igual a ${mesCurto(anterior.competencia)}`
              : `${v > 0 ? "↑" : "↓"} ${porcento(v)} vs ${mesCurto(anterior.competencia)}`}
          </span>
        ) : null}
      </div>
      <div className="folha__andamento" aria-hidden="true">
        <span style={{ width: `${parte}%` }} />
      </div>
      <div className="folha__cartao-linha folha__suave">
        <span>
          {[plural(mes.pessoas, "pessoa", "pessoas"), fechamento]
            .filter(Boolean)
            .join(" · ")}
        </span>
        <span>{textoDoPagamento(mes, dia)}</span>
      </div>
      {mes.pagamentoForaDoPrazo ? (
        <span className="folha__alerta-curto">
          <IconeAviso tamanho={14} />
          Pagamento depois do 5º dia útil do mês seguinte
        </span>
      ) : null}
      <div className="folha__cartao-acao">
        <Button onClick={() => onAbrir(folhaId)}>Abrir a planilha</Button>
        <span className="folha__suave">ou clique na linha da tabela</span>
      </div>
    </article>
  );
}

export function CartaoDoFechado({
  ano,
  numeros,
}: {
  readonly ano: number;
  readonly numeros: NumerosDoAno;
}) {
  const { criadas, fechadas, fechado } = numeros;
  const barras = barrasDoAno(criadas);
  const abertas = criadas.filter((m) => m.situacao !== "fechada");
  return (
    <article className="folha__cartao">
      <h2>{`Fechado em ${ano}`}</h2>
      <strong className="folha__cartao-valor">
        {formatarCentavos(fechado)}
      </strong>
      <span className="folha__suave">
        {fechadas.length > 0
          ? `${plural(fechadas.length, "folha", "folhas")} · ${fechadas.map((m) => mesCurto(m.competencia)).join(", ")}`
          : `Nenhuma folha fechada em ${ano}`}
      </span>
      {barras.length > 0 ? (
        <ul className="folha__barras" aria-label="Líquido das últimas folhas">
          {barras.map((b) => (
            <li
              key={b.competencia}
              title={`${nomeDoMes(b.competencia)}: ${formatarCentavos(b.liquido)}`}
            >
              <span className="folha__barra-trilho" aria-hidden="true">
                <span
                  className={
                    b.fechada
                      ? "folha__barra folha__barra--fechada"
                      : "folha__barra"
                  }
                  style={{ height: `${b.altura}%` }}
                />
              </span>
              <span aria-hidden="true">{mesCurto(b.competencia)}</span>
              <span className="folha__so-leitor">
                {`${nomeDoMes(b.competencia)}: ${formatarCentavos(b.liquido)}, ${b.fechada ? "fechada" : "em aberto"}`}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {abertas.length > 0 ? (
        <span className="folha__suave folha__cartao-rodape">
          {abertas.length === 1
            ? `${nomeDoMes(abertas[0]!.competencia)} ainda não foi fechada`
            : `${abertas.length} folhas ainda não foram fechadas`}
        </span>
      ) : null}
    </article>
  );
}

export function CartaoDaMedia({
  ano,
  numeros,
  atual,
}: {
  readonly ano: number;
  readonly numeros: NumerosDoAno;
  readonly atual: MesDoAno | null;
}) {
  const { media, fechadas } = numeros;
  const liquido = atual?.totais?.liquido ?? 0;
  const barra = comparacaoComAMedia(liquido, media);
  const v = media === null ? null : variacao(liquido, media);
  return (
    <article className="folha__cartao">
      <h2>Média por mês</h2>
      <strong className="folha__cartao-valor">
        {media === null ? "—" : formatarCentavos(media)}
      </strong>
      <span className="folha__suave">
        {media === null
          ? `Aparece quando a primeira folha de ${ano} for fechada`
          : `Líquido médio de ${fechadas.map((m) => mesCurto(m.competencia)).join(", ")}`}
      </span>
      {barra && atual && v !== null ? (
        <div className="folha__comparacao">
          <span>
            {`${nomeDoMes(atual.competencia).split(" ")[0]}: ${v === 0 ? "igual à média" : `${porcento(v)} ${v > 0 ? "acima" : "abaixo"} da média`}`}
          </span>
          <div className="folha__comparacao-trilho" aria-hidden="true">
            <span style={{ width: `${barra.atual}%` }} />
            <i style={{ insetInlineStart: `${barra.media}%` }} />
          </div>
          <span className="folha__suave folha__cartao-linha" aria-hidden="true">
            <span>{formatarCompetenciaPorExtenso(atual.competencia)}</span>
            <span>traço = média</span>
          </span>
        </div>
      ) : null}
    </article>
  );
}

/** T258 (entrega 7) — peças da tela de envio dos holerites. */
import { useId, useState } from "react";
import type { TipoDeHolerite } from "../../../api/holeritesClient";
import { Button, Modal } from "../../../components";
import { formatarCompetenciaPorExtenso } from "../../../format/data";
import { plural } from "../../../format/plural";
import { IconeAviso, IconeSucesso } from "../../../ui/icones";
import type { FalhaAoGuardar, ParaGuardar } from "./guardarHolerites";
import type { Desencontro } from "./leituraDoPdf";
import { TIPO_DE_HOLERITE } from "./textosDosHolerites";

const PASSOS = [
  { id: "recebido", rotulo: "Arquivos conferidos" },
  { id: "lendo", rotulo: "Lendo o CPF ou a matrícula de cada página" },
  { id: "guardando", rotulo: "Separando e guardando um PDF por pessoa" },
] as const;

export function PassosDoEnvio({
  atual,
  texto,
  feitos,
  total,
}: {
  readonly atual: "lendo" | "guardando";
  readonly texto: string;
  readonly feitos: number;
  readonly total: number;
}) {
  const n = PASSOS.findIndex((p) => p.id === atual);
  const porcento =
    total > 0 ? Math.min(100, Math.round((feitos / total) * 100)) : 0;
  return (
    <ol className="holerites__passos" aria-label="Andamento do envio">
      {PASSOS.map((p, i) => (
        <li
          key={p.id}
          aria-current={i === n ? "step" : undefined}
          className={
            i < n
              ? "holerites__passo--feito"
              : i === n
                ? "holerites__passo--atual"
                : undefined
          }
        >
          <span className="holerites__passo-marca" aria-hidden="true">
            {i < n ? <IconeSucesso tamanho={18} /> : i + 1}
          </span>
          <span className="folha__item">
            <strong>{p.rotulo}</strong>
            {i === n ? (
              <>
                <span className="folha__suave" role="status">
                  {texto}
                </span>
                <span className="holerites__progresso">
                  <span
                    className="holerites__progresso-trilho"
                    role="progressbar"
                    aria-label={p.rotulo}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={porcento}
                  >
                    <span style={{ width: `${porcento}%` }} />
                  </span>
                  <span className="folha__suave" aria-hidden="true">
                    {`${porcento}%`}
                  </span>
                </span>
              </>
            ) : null}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** A senha só abre o arquivo no navegador: não é guardada nem enviada. */
export function SenhaDoArquivo({
  nome,
  onAbrir,
}: {
  readonly nome: string;
  readonly onAbrir: (senha: string) => void;
}) {
  const id = useId();
  const [senha, setSenha] = useState("");
  return (
    <form
      className="holerites__senha"
      onSubmit={(e) => {
        e.preventDefault();
        if (senha !== "") onAbrir(senha);
      }}
    >
      <label htmlFor={id} className="folha__so-leitor">
        {`Senha de ${nome}`}
      </label>
      <input
        id={id}
        className="folha__busca"
        type="password"
        autoComplete="off"
        placeholder="Senha do PDF"
        value={senha}
        onChange={(e) => setSenha(e.target.value)}
      />
      <Button type="submit" variant="secondary" disabled={senha === ""}>
        Abrir
      </Button>
    </form>
  );
}

/** O que não chegou ao Evolli, com o motivo, e enviar só isso de novo. */
export function FalhasDoEnvio({
  falhas,
  guardados,
  nomeDe,
  onDeNovo,
  onVerLista,
}: {
  readonly falhas: readonly FalhaAoGuardar[];
  readonly guardados: number;
  readonly nomeDe: (item: ParaGuardar) => string;
  readonly onDeNovo: () => void;
  readonly onVerLista: () => void;
}) {
  return (
    <section className="folha__secao" aria-label="Resultado do envio">
      <p className="folha__nota folha__nota--alerta" role="alert">
        <IconeAviso tamanho={16} />
        <span>
          {`${plural(falhas.length, "PDF não foi guardado", "PDFs não foram guardados")}.`}
          {guardados > 0
            ? ` ${guardados === 1 ? "O outro já está" : `Os outros ${guardados} já estão`} no Evolli.`
            : ""}
        </span>
      </p>
      <ul className="folha__lista" aria-label="O que não foi guardado">
        {falhas.map((f) => (
          <li key={f.item.id}>
            <span className="folha__item">
              <strong>{nomeDe(f.item)}</strong>
              <span className="folha__suave">{f.motivo}</span>
            </span>
          </li>
        ))}
      </ul>
      <div className="folha__acoes">
        <Button onClick={onDeNovo}>Enviar de novo</Button>
        <Button variant="secondary" onClick={onVerLista}>
          Ver os holerites
        </Button>
      </div>
    </section>
  );
}

/** O PDF parece de outro mês, empresa ou tipo: a pessoa decide. */
export function PerguntaDoDesencontro({
  desencontro,
  tipo,
  mes,
  onCancelar,
  onSeguir,
}: {
  readonly desencontro: Desencontro;
  readonly tipo: TipoDeHolerite;
  /** O mês da folha, por extenso. */
  readonly mes: string;
  readonly onCancelar: () => void;
  readonly onSeguir: (tipo: TipoDeHolerite) => void;
}) {
  const { competencia, outroCnpj } = desencontro;
  const grave = competencia !== null || outroCnpj;
  // Mês ou empresa vêm antes: o tipo só se pergunta quando é o único.
  const lido = grave ? null : desencontro.tipo;
  const rotulo = TIPO_DE_HOLERITE[tipo].rotulo;
  return (
    <Modal
      aberto
      titulo={
        competencia
          ? `O PDF parece ser de ${formatarCompetenciaPorExtenso(competencia)}`
          : outroCnpj
            ? "O PDF parece ser de outra empresa"
            : `O PDF parece ser de outro tipo: ${TIPO_DE_HOLERITE[lido!].rotulo}`
      }
      onFechar={onCancelar}
      rodape={
        <>
          <Button variant="secondary" onClick={onCancelar}>
            Enviar outro arquivo
          </Button>
          {lido ? (
            <>
              <Button variant="secondary" onClick={() => onSeguir(tipo)}>
                {`Manter ${rotulo}`}
              </Button>
              <Button onClick={() => onSeguir(lido)}>
                {`Guardar como ${TIPO_DE_HOLERITE[lido].rotulo}`}
              </Button>
            </>
          ) : (
            <Button onClick={() => onSeguir(tipo)}>Usar mesmo assim</Button>
          )}
        </>
      }
    >
      <div className="folha__formulario">
        {competencia ? (
          <p>
            {`A folha é de ${mes}, e a maioria dos holerites lidos é de outro mês. Confira se a contabilidade mandou o arquivo certo.`}
          </p>
        ) : null}
        {outroCnpj ? (
          <p>
            O CNPJ da maioria dos holerites não é o desta empresa. Confira o
            arquivo antes de continuar.
          </p>
        ) : null}
        {lido ? (
          <p>
            {`Você escolheu ${rotulo}, mas o título dos holerites é de ${TIPO_DE_HOLERITE[lido].rotulo}.`}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}

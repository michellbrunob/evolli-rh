/**
 * T224 (paridade) — "Dados bancários" e "Formação acadêmica" na edição do
 * colaborador: a lista gravada (só leitura). A pessoa cadastra pelo Portal do
 * colaborador e o RH aprova em Portal do colaborador › Pedidos do Portal; a
 * aprovação grava aqui.
 */
import { useEffect, useState } from "react";
import {
  registrosDoColaborador,
  type ContaBancariaDoPortal,
  type FormacaoDoPortal,
} from "../../../api/portalClient";
import { StatusBadge } from "../../../components";
import { formatarDiaCivil } from "../../../format/data";
import { Esqueleto } from "../../../ui/movimento";

const TIPO_DE_CONTA: Readonly<Record<string, string>> = {
  corrente: "Conta corrente",
  poupanca: "Poupança",
  salario: "Conta salário",
  pagamento: "Conta de pagamento",
};

const TIPO_DE_FORMACAO: Readonly<Record<string, string>> = {
  graduacao: "Graduação",
  pos: "Pós-graduação",
  mba: "MBA",
  mestrado: "Mestrado",
  doutorado: "Doutorado",
  tecnico: "Técnico",
  tecnologo: "Tecnólogo",
  ensino_medio: "Ensino médio",
  curso_livre: "Curso livre",
  certificacao: "Certificação",
  outro: "Outro",
};

const VAZIO = {
  "dados-bancarios": {
    titulo: "Nenhuma conta cadastrada",
    texto:
      "Cadastre a conta que recebe o salário. Dá para ter mais de uma, como a de reembolsos.",
  },
  "formacao-academica": {
    titulo: "Nenhuma formação cadastrada",
    texto:
      "Registre graduação, pós e cursos complementares. O certificado pode ser anexado.",
  },
} as const;

const COMO_ENTRA =
  "A pessoa cadastra pelo Portal do colaborador e o RH aprova em Portal do colaborador › Pedidos do Portal.";

export function RegistrosDoPortal({
  colaboradorId,
  secao,
}: {
  readonly colaboradorId: string;
  readonly secao: "dados-bancarios" | "formacao-academica";
}) {
  const [dados, setDados] = useState<{
    contas: ContaBancariaDoPortal[];
    formacoes: FormacaoDoPortal[];
  } | null>(null);
  const [falhou, setFalhou] = useState(false);

  useEffect(() => {
    let vivo = true;
    registrosDoColaborador(colaboradorId).then(
      (d) => vivo && setDados(d),
      () => vivo && setFalhou(true),
    );
    return () => {
      vivo = false;
    };
  }, [colaboradorId]);

  if (!dados && !falhou) {
    return <Esqueleto rotulo="Carregando…" linhas={3} compacto />;
  }
  const itens =
    secao === "dados-bancarios"
      ? (dados?.contas ?? [])
      : (dados?.formacoes ?? []);
  if (itens.length === 0) {
    const v = VAZIO[secao];
    return (
      <div className="editar-colaborador__vazio">
        <p className="editar-colaborador__vazio-titulo">{v.titulo}</p>
        <p className="editar-colaborador__vazio-texto">{v.texto}</p>
        <p className="editar-colaborador__vazio-motivo">
          {falhou ? "Não foi possível carregar agora. " : ""}
          {COMO_ENTRA}
        </p>
      </div>
    );
  }
  return (
    <>
      <ul className="editar-colaborador__registros">
        {secao === "dados-bancarios"
          ? (dados?.contas ?? []).map((c) => (
              <li key={c.id} className="editar-colaborador__registro">
                <p className="editar-colaborador__registro-titulo">
                  {c.banco}
                  {c.principal ? (
                    <StatusBadge variant="success">Principal</StatusBadge>
                  ) : null}
                </p>
                <p className="editar-colaborador__registro-sub">
                  {`${TIPO_DE_CONTA[c.tipo] ?? c.tipo} · Agência ${c.agencia} · Conta ${c.conta}`}
                  {c.pix ? ` · PIX ${c.pix}` : ""}
                </p>
              </li>
            ))
          : (dados?.formacoes ?? []).map((f) => (
              <li key={f.id} className="editar-colaborador__registro">
                <p className="editar-colaborador__registro-titulo">{f.curso}</p>
                <p className="editar-colaborador__registro-sub">
                  {[
                    TIPO_DE_FORMACAO[f.tipo] ?? f.tipo,
                    f.instituicao,
                    f.cargaHoraria ? `${f.cargaHoraria} horas` : null,
                    f.conclusao
                      ? `Concluída em ${formatarDiaCivil(f.conclusao)}`
                      : "Cursando",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </li>
            ))}
      </ul>
      <p className="editar-colaborador__vazio-motivo">{COMO_ENTRA}</p>
    </>
  );
}

/**
 * T222 — R-28..R-31 (D5): lembrar os gestores em 2 etapas.
 *
 * - Etapa 1: indicadores, filtro (todos ou em atenção), busca e a seleção
 *   múltipla dos gestores (situação: em dia com 80% ou mais do time com 1:1
 *   em 30 dias; atenção abaixo; sem 1:1 se ninguém do time teve).
 * - Etapa 2: cada gestor recebe só o próprio time; enviar agora ou
 *   agendar; prazo de 1 a 4 semanas; reenvio automático; a prévia do e-mail
 *   (computador e celular) e "enviar teste para mim". Sem e-mail
 *   configurado, o envio fica desabilitado com o motivo.
 */
import { useEffect, useId, useMemo, useState, type FormEvent } from "react";
import { StatusBadge } from "../../../components";
import {
  CadastroEmEtapas,
  LinhaDoCadastro,
  SecaoDoCadastro,
} from "../../../components/cadastro/CadastroEmEtapas";
import { Button, ListaDeEscolha } from "../../../ui";
import { IconeBuscar } from "../../../ui/icones";
import { plural } from "../../../format/plural";
import { formatarInstante } from "../../../format/data";
import type { GestoresParaLembrar } from "../../../api/reunioes1a1Client";
import { useAvisar } from "../../pesquisas/avisos";
import {
  agendamentoMinimo,
  dataCurta,
  MOTIVO_SEM_EMAIL,
  ROTULO_DA_SITUACAO,
  textoDoLembrete,
  TOM_DA_SITUACAO,
} from "./regrasDas1a1";
import type { ServicoDas1a1 } from "./servicoDas1a1";
import "../pdi/Pdi.css";
import "./Reunioes.css";
import { Esqueleto } from "../../../ui/movimento";

export function LembreteAosGestores({
  servico,
  tituloId,
  onVoltar,
  onConcluir,
}: {
  readonly servico: ServicoDas1a1;
  readonly tituloId: string;
  readonly onVoltar: () => void;
  readonly onConcluir: () => void;
}) {
  const base = useId();
  const avisar = useAvisar();
  const [dados, setDados] = useState<GestoresParaLembrar | null>(null);
  const [falha, setFalha] = useState<string | null>(null);
  const [atual, setAtual] = useState(0);
  const [alcancada, setAlcancada] = useState(0);
  const [filtro, setFiltro] = useState<"todos" | "atencao">("todos");
  const [busca, setBusca] = useState("");
  const [marcados, setMarcados] = useState<string[]>([]);
  const [quando, setQuando] = useState<"agora" | "agendar">("agora");
  const [enviarEm, setEnviarEm] = useState(agendamentoMinimo());
  const [prazo, setPrazo] = useState(2);
  const [reenviar, setReenviar] = useState(true);
  const [previa, setPrevia] = useState<string | null>(null);
  const [tela, setTela] = useState<"computador" | "celular">("computador");
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    let vivo = true;
    servico
      .gestores()
      .then((d) => {
        if (!vivo) return;
        setDados(d);
        // Os em atenção vêm marcados.
        setMarcados(
          d.itens.filter((g) => g.situacao !== "em_dia").map((g) => g.id),
        );
      })
      .catch(() => vivo && setFalha("Não foi possível carregar os gestores."));
    return () => {
      vivo = false;
    };
  }, [servico]);

  useEffect(() => {
    if (atual !== 1) return;
    let vivo = true;
    servico
      .previa(prazo)
      .then((p) => vivo && setPrevia(p.html))
      .catch(() => vivo && setPrevia(null));
    return () => {
      vivo = false;
    };
  }, [servico, atual, prazo]);

  const [departamento, setDepartamento] = useState("");
  const [situacao, setSituacao] = useState("");
  const visiveis = useMemo(() => {
    const termo = busca.toLowerCase().trim();
    return (dados?.itens ?? []).filter(
      (g) =>
        (filtro === "todos" || g.situacao !== "em_dia") &&
        g.nome.toLowerCase().includes(termo) &&
        (departamento === "" ||
          (g.departamento?.id ?? "nenhum") === departamento) &&
        (situacao === "" || g.situacao === situacao),
    );
  }, [dados, filtro, busca, departamento, situacao]);
  const opcoesDeDepartamento = useMemo(() => {
    const m = new Map<string, string>();
    for (const g of dados?.itens ?? [])
      m.set(
        g.departamento?.id ?? "nenhum",
        g.departamento?.nome ?? "Sem departamento",
      );
    return [
      { valor: "", rotulo: "Todos" },
      ...[...m.entries()].map(([valor, rotulo]) => ({ valor, rotulo })),
    ];
  }, [dados]);

  const emailDisponivel = dados?.emailDisponivel ?? false;

  async function aoEnviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (atual === 0) {
      if (marcados.length === 0) {
        setFalha("Escolha pelo menos um gestor.");
        return;
      }
      setFalha(null);
      setAtual(1);
      setAlcancada(1);
      return;
    }
    if (!emailDisponivel) return;
    setEnviando(true);
    setFalha(null);
    try {
      const r = await servico.lembrar({
        gestorIds: marcados,
        quando,
        ...(quando === "agendar"
          ? { enviarEm: new Date(enviarEm).toISOString() }
          : {}),
        prazoSemanas: prazo,
        reenviar,
      });
      avisar(textoDoLembrete(r));
      onConcluir();
    } catch {
      setFalha("Não foi possível criar o lembrete. Revise e tente de novo.");
    } finally {
      setEnviando(false);
    }
  }

  async function testar() {
    try {
      const r = await servico.teste(prazo);
      avisar(
        r.situacao === "bloqueado_teste"
          ? "O e-mail de teste ficou retido pelo modo de teste."
          : "O e-mail de teste foi para a fila. Confira a sua caixa de entrada.",
      );
    } catch {
      avisar("Não foi possível enviar o teste.", { tom: "erro" });
    }
  }

  const etapa1 = dados ? (
    <>
      {/* Revisão T222 (item 14): com 1:1 em 30 dias e lembretes no mês. */}
      <section
        className="desenvolvimento__indicadores"
        aria-label="Indicadores dos gestores"
      >
        <div className="desenvolvimento__indicador">
          <span className="desenvolvimento__indicador-rotulo">
            Gestores com time
          </span>
          <span className="desenvolvimento__indicador-valor">
            {dados.indicadores.gestores}
          </span>
        </div>
        <div className="desenvolvimento__indicador">
          <span className="desenvolvimento__indicador-rotulo">
            Com 1:1 em 30 dias
          </span>
          <span className="desenvolvimento__indicador-valor">
            {`${dados.indicadores.cobertura}%`}
          </span>
          <span className="desenvolvimento__suave">Das pessoas dos times</span>
        </div>
        <div className="desenvolvimento__indicador">
          <span className="desenvolvimento__indicador-rotulo">
            Precisam de atenção
          </span>
          <span className="desenvolvimento__indicador-valor">
            {dados.indicadores.atencao}
          </span>
        </div>
        <div className="desenvolvimento__indicador">
          <span className="desenvolvimento__indicador-rotulo">
            Lembretes no mês
          </span>
          <span className="desenvolvimento__indicador-valor">
            {dados.indicadores.lembretesNoMes}
          </span>
        </div>
      </section>
      <SecaoDoCadastro titulo="Gestores" descricao="Quem recebe o lembrete.">
        <div className="desenvolvimento__barra">
          <div
            className="desenvolvimento__pilulas"
            role="group"
            aria-label="Mostrar"
          >
            <button
              type="button"
              className="desenvolvimento__pilula"
              aria-pressed={filtro === "todos"}
              onClick={() => setFiltro("todos")}
            >
              Todos
              <span className="desenvolvimento__pilula-contagem">
                {dados.itens.length}
              </span>
            </button>
            <button
              type="button"
              className="desenvolvimento__pilula"
              aria-pressed={filtro === "atencao"}
              onClick={() => setFiltro("atencao")}
            >
              Precisam de atenção
              <span className="desenvolvimento__pilula-contagem">
                {dados.indicadores.atencao}
              </span>
            </button>
          </div>
          <label className="desenvolvimento__busca">
            <IconeBuscar tamanho={16} />
            <input
              type="search"
              aria-label="Buscar gestor"
              placeholder="Buscar gestor"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
          </label>
          <div className="desenvolvimento__ordenar">
            <span id={`${base}-dep`}>Departamento</span>
            <ListaDeEscolha
              aria-labelledby={`${base}-dep`}
              opcoes={opcoesDeDepartamento}
              valor={departamento}
              direcao="abaixo"
              onMudar={setDepartamento}
            />
          </div>
          <div className="desenvolvimento__ordenar">
            <span id={`${base}-sit`}>Situação</span>
            <ListaDeEscolha
              aria-labelledby={`${base}-sit`}
              opcoes={[
                { valor: "", rotulo: "Todas" },
                ...(["em_dia", "atencao", "sem"] as const).map((v) => ({
                  valor: v,
                  rotulo: ROTULO_DA_SITUACAO[v],
                })),
              ]}
              valor={situacao}
              direcao="abaixo"
              onMudar={setSituacao}
            />
          </div>
        </div>
        <p className="pdi-ajuda" aria-live="polite">
          {plural(
            marcados.length,
            "gestor selecionado",
            "gestores selecionados",
          )}
        </p>
        {dados.itens.length === 0 ? (
          <p className="pdi-ajuda">
            Ninguém tem gestor no cadastro ainda: informe o gestor direto no
            contrato das pessoas.
          </p>
        ) : (
          <div className="desenvolvimento__tabela-caixa">
            <table
              className="desenvolvimento__tabela reunioes__tabela"
              aria-label="Gestores"
            >
              <thead>
                <tr>
                  <th scope="col">
                    <span className="desenvolvimento__so-leitor">
                      Selecionar
                    </span>
                  </th>
                  <th scope="col">Gestor</th>
                  <th scope="col">Time</th>
                  <th scope="col">Com 1:1 em 30 dias</th>
                  <th scope="col">Última 1:1</th>
                  <th scope="col">Último lembrete</th>
                  <th scope="col">Situação</th>
                </tr>
              </thead>
              <tbody>
                {visiveis.map((g) => (
                  <tr key={g.id}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Selecionar ${g.nome}`}
                        checked={marcados.includes(g.id)}
                        onChange={() =>
                          setMarcados((m) =>
                            m.includes(g.id)
                              ? m.filter((x) => x !== g.id)
                              : [...m, g.id],
                          )
                        }
                      />
                    </td>
                    <td>
                      <span className="desenvolvimento__pessoa-texto">
                        <span className="desenvolvimento__forte">{g.nome}</span>
                        {g.temEmail ? null : (
                          <span className="reunioes__vencido">
                            Sem e-mail: não recebe o lembrete
                          </span>
                        )}
                      </span>
                    </td>
                    <td data-rotulo="Time">
                      {plural(g.time, "pessoa", "pessoas")}
                    </td>
                    <td data-rotulo="Com 1:1 em 30 dias">
                      {`${g.emDia} (${g.cobertura}%)`}
                    </td>
                    <td data-rotulo="Última 1:1">{dataCurta(g.ultima)}</td>
                    <td data-rotulo="Último lembrete">
                      {g.ultimoLembrete
                        ? formatarInstante(g.ultimoLembrete)
                        : "—"}
                    </td>
                    <td data-rotulo="Situação">
                      <StatusBadge variant={TOM_DA_SITUACAO[g.situacao]}>
                        {ROTULO_DA_SITUACAO[g.situacao]}
                      </StatusBadge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="pdi-ajuda">
          Situação: Em dia (80% ou mais do time com 1:1 em 30 dias) · Atenção
          (abaixo de 80%) · Sem 1:1 (ninguém do time teve 1:1).
        </p>
      </SecaoDoCadastro>
    </>
  ) : (
    <Esqueleto rotulo="Carregando os gestores…" linhas={3} compacto />
  );

  const etapa2 = (
    <>
      <SecaoDoCadastro
        titulo="Envio"
        descricao="Cada gestor recebe só o próprio time, com quem está sem 1:1."
      >
        <LinhaDoCadastro rotulo="Quando enviar" grupo={false}>
          <div
            className="desenvolvimento__pilulas"
            role="group"
            aria-label="Quando enviar"
          >
            <button
              type="button"
              className="desenvolvimento__pilula"
              aria-pressed={quando === "agora"}
              onClick={() => setQuando("agora")}
            >
              Enviar agora
            </button>
            <button
              type="button"
              className="desenvolvimento__pilula"
              aria-pressed={quando === "agendar"}
              onClick={() => setQuando("agendar")}
            >
              Agendar
            </button>
          </div>
        </LinhaDoCadastro>
        {quando === "agendar" ? (
          <LinhaDoCadastro rotulo="Data e hora do envio" paraId={`${base}-em`}>
            <input
              id={`${base}-em`}
              type="datetime-local"
              className="pdi-campo"
              min={agendamentoMinimo()}
              value={enviarEm}
              onChange={(e) => setEnviarEm(e.target.value)}
            />
          </LinhaDoCadastro>
        ) : null}
        <LinhaDoCadastro
          rotulo="Prazo para as conversas"
          ajuda="O e-mail pede as 1:1 até o fim do prazo."
          grupo={false}
        >
          <ListaDeEscolha
            aria-label="Prazo para as conversas"
            opcoes={[1, 2, 3, 4].map((n) => ({
              valor: String(n),
              rotulo: plural(n, "semana", "semanas"),
            }))}
            valor={String(prazo)}
            onMudar={(v) => setPrazo(Number(v))}
          />
        </LinhaDoCadastro>
        <LinhaDoCadastro
          rotulo="Reenvio automático"
          ajuda="No fim do prazo, o lembrete sai de novo para quem ainda não está em dia."
          grupo={false}
        >
          <label className="reunioes__marcavel">
            <input
              type="checkbox"
              checked={reenviar}
              onChange={() => setReenviar((v) => !v)}
            />
            Reenviar no fim do prazo
          </label>
        </LinhaDoCadastro>
        {!emailDisponivel ? (
          <p className="pdi-ajuda">{MOTIVO_SEM_EMAIL}</p>
        ) : null}
      </SecaoDoCadastro>
      <SecaoDoCadastro
        titulo="Prévia do e-mail"
        descricao="Com a identidade da empresa e um time de exemplo."
      >
        <div className="reunioes__previa">
          <div
            className="desenvolvimento__pilulas"
            role="group"
            aria-label="Ver a prévia no"
          >
            <button
              type="button"
              className="desenvolvimento__pilula"
              aria-pressed={tela === "computador"}
              onClick={() => setTela("computador")}
            >
              Computador
            </button>
            <button
              type="button"
              className="desenvolvimento__pilula"
              aria-pressed={tela === "celular"}
              onClick={() => setTela("celular")}
            >
              Celular
            </button>
          </div>
          {previa ? (
            <iframe
              title="Prévia do e-mail do lembrete"
              className="reunioes__previa-quadro"
              sandbox=""
              srcDoc={previa}
              {...(tela === "celular" ? { "data-celular": "" } : {})}
            />
          ) : (
            <Esqueleto rotulo="Carregando a prévia…" linhas={3} compacto />
          )}
          <div>
            <Button
              disabled={!emailDisponivel}
              title={emailDisponivel ? undefined : MOTIVO_SEM_EMAIL}
              onClick={() => void testar()}
            >
              Enviar teste para mim
            </Button>
          </div>
        </div>
      </SecaoDoCadastro>
    </>
  );

  return (
    <CadastroEmEtapas
      tituloId={tituloId}
      titulo="Lembrar gestores"
      descricao="Mande um e-mail para os gestores conversarem com o time."
      rotuloVoltar="Voltar para as 1:1"
      onVoltarDaPagina={onVoltar}
      etapas={[
        {
          titulo: "Gestores",
          subtitulo: "Quem recebe",
          descricao: "Escolha os gestores.",
        },
        {
          titulo: "Envio",
          subtitulo: "Quando e como",
          descricao: "Agora ou agendado, com prévia.",
        },
      ]}
      atual={atual}
      alcancada={alcancada}
      onIrParaEtapa={setAtual}
      onSubmit={(e) => void aoEnviar(e)}
      rotuloConcluir={
        quando === "agora" ? "Enviar lembrete" : "Agendar lembrete"
      }
      rotuloDoProximo="Próximo: Envio"
      ocupado={enviando}
      principalDesabilitado={!dados || (atual === 1 && !emailDisponivel)}
      dicaDoRodape={
        atual === 1 && !emailDisponivel
          ? "E-mail do sistema não configurado."
          : undefined
      }
      paineis={[etapa1, etapa2]}
      mensagem={
        falha ? (
          <p className="pdi-erro" role="alert">
            {falha}
          </p>
        ) : undefined
      }
    />
  );
}

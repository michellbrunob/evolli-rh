/**
 * T229 — R-24 e R-25: o banco de talentos da empresa (quem se candidatou ou
 * se cadastrou pela página de carreiras) e o perfil de cada pessoa: busca
 * (nome, e-mail, cargo e CPF a partir de 3 dígitos), segmentos, filtros,
 * 20 por página, link do cadastro aberto, levar para uma vaga aberta e a
 * exclusão pela LGPD.
 *
 * T231 — R-26 e D-28, D-39: importar currículos, cadastrar pessoa, a
 * planilha do banco (sem CPF) e o segmento "Adicionados pelo RH".
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { EmptyState, StatusBadge } from "../../components";
import {
  Button,
  Dialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  IconButton,
  ListaDeEscolha,
  TabsList,
  TabsTrigger,
} from "../../ui";
import {
  IconeAdicionarPessoa,
  IconeBaixarArquivo,
  IconeBuscar,
  IconeCopiar,
  IconeEnviarArquivo,
  IconeMaisAcoes,
  IconePlanilha,
  IconeVer,
  IconeVoltar,
} from "../../ui/icones";
import { diaCivilDeHoje } from "../../format/data";
import { baixarArquivo, nomeDoArquivo } from "../dashboard/exportacao";
import { TIPO_MIME_XLSX } from "../pessoas/importacao/planilhaXlsx";
import { planilhaDoBanco } from "./arquivosDoRecrutamento";
import { JanelaDeCadastrarPessoa } from "./ImportarCurriculos";
import { FormActions } from "../../components";
import {
  type ClienteDoRecrutamento,
  type FiltrosDoBanco,
  type PaginaDoBanco,
  type PerfilDoTalento as Perfil,
  type SituacaoDoTalento,
} from "../../api/recrutamentoClient";
import { useAvisar } from "../pesquisas/avisos";
import {
  cpfLegivel,
  dataCurta,
  dataEHora,
  EXPERIENCIAS,
  NOME_DA_ETAPA,
  nomeCompleto,
  ORIGEM_DO_TALENTO,
  SITUACAO_DO_TALENTO,
  talentos,
  tamanhoLegivel,
  telefoneLegivel,
  UFS,
  vagas as qtdVagas,
} from "./regrasDoRecrutamento";
import {
  enderecoDoCadastro,
  linkCompleto,
  RECRUTAMENTO_TITULO_ID,
  type RotaDeRecrutamento,
} from "./rotasDeRecrutamento";
import { JanelaDeExcluirPessoa } from "./FichaDoCandidato";

const SEGMENTOS: readonly { valor: string; rotulo: string }[] = [
  { valor: "todos", rotulo: "Todos" },
  { valor: "em_processo", rotulo: "Em processo" },
  { valor: "ja_participaram", rotulo: "Já participaram" },
  { valor: "cadastro_aberto", rotulo: "Cadastro aberto" },
  { valor: "pelo_rh", rotulo: "Adicionados pelo RH" },
];

const VARIANTE_DA_SITUACAO: Readonly<
  Record<SituacaoDoTalento, "info" | "success" | "neutral">
> = {
  em_processo: "info",
  contratado: "success",
  ja_participou: "neutral",
  sem_processo: "neutral",
};

const opcoesDe = (mapa: Readonly<Record<string, string>>, todas: string) => [
  { valor: "", rotulo: todas },
  ...Object.entries(mapa).map(([valor, rotulo]) => ({ valor, rotulo })),
];

export function BancoDeTalentos({
  cliente,
  onNavegar,
}: {
  readonly cliente: ClienteDoRecrutamento;
  readonly onNavegar: (rota: RotaDeRecrutamento) => void;
}) {
  const avisar = useAvisar();
  const [f, setF] = useState<FiltrosDoBanco>({ segmento: "todos", pagina: 1 });
  const [busca, setBusca] = useState("");
  const [p, setP] = useState<PaginaDoBanco | null>(null);
  const [falhou, setFalhou] = useState(false);
  const pedido = useRef(0);
  const [cadastrar, setCadastrar] = useState(false);

  // A busca espera a pessoa parar de digitar (300 ms).
  useEffect(() => {
    const t = window.setTimeout(
      () => setF((x) => (x.busca === busca ? x : { ...x, busca, pagina: 1 })),
      300,
    );
    return () => window.clearTimeout(t);
  }, [busca]);

  const carregar = useCallback(() => {
    const n = ++pedido.current;
    setFalhou(false);
    cliente
      .talentos(f)
      .then((r) => n === pedido.current && setP(r))
      .catch(() => n === pedido.current && setFalhou(true));
  }, [cliente, f]);
  useEffect(carregar, [carregar]);

  async function copiarCadastro() {
    try {
      const c = await cliente.garantirCarreiras();
      await navigator.clipboard.writeText(
        linkCompleto(enderecoDoCadastro(c.codigo, c.slug)),
      );
      avisar("Link do cadastro copiado", {
        texto:
          "Quem abrir entra no banco de talentos da empresa, sem vaga específica.",
      });
    } catch {
      avisar("Não foi possível copiar o link. Tente de novo.", { tom: "erro" });
    }
  }

  async function exportar() {
    try {
      const r = await cliente.exportarBanco();
      baixarArquivo(
        planilhaDoBanco(r.talentos),
        nomeDoArquivo(["banco-de-talentos", diaCivilDeHoje()], "xlsx"),
        TIPO_MIME_XLSX,
      );
      avisar("Planilha do banco gerada.", {
        texto: "Sem CPF e sem endereço. Guarde só enquanto for necessária.",
      });
    } catch {
      avisar("Não foi possível gerar a planilha. Tente de novo.", {
        tom: "erro",
      });
    }
  }

  const mudar = (parcial: FiltrosDoBanco) =>
    setF((x) => ({ ...x, ...parcial, pagina: 1 }));
  const comFiltro = !!(
    f.busca ||
    f.situacao ||
    f.origem ||
    f.experiencia ||
    f.uf ||
    f.cidade
  );

  return (
    <div className="recrut">
      <div className="recrut__cabecalho">
        <div>
          <h1 id={RECRUTAMENTO_TITULO_ID} tabIndex={-1}>
            Banco de talentos
          </h1>
          <p className="recrut__subtitulo">
            Quem se candidatou às vagas ou se cadastrou pela página de carreiras
            da empresa.
          </p>
        </div>
        <div className="recrut__acoes">
          <Button
            variant="secondary"
            onClick={() => onNavegar({ tela: "lista", aba: "abertas" })}
          >
            Ver vagas
          </Button>
          <Button variant="secondary" onClick={() => void copiarCadastro()}>
            <IconeCopiar tamanho={16} />
            Copiar link do cadastro
          </Button>
          <Button
            variant="primary"
            onClick={() => onNavegar({ tela: "importar", vagaId: null })}
          >
            <IconeEnviarArquivo tamanho={16} />
            Importar currículos
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <IconButton
                label="Mais ações do banco"
                icon={<IconeMaisAcoes tamanho={16} />}
              />
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem
                icone={<IconeAdicionarPessoa tamanho={16} />}
                onSelect={() => setCadastrar(true)}
              >
                Cadastrar pessoa
              </DropdownMenuItem>
              <DropdownMenuItem
                icone={<IconePlanilha tamanho={16} />}
                onSelect={() => void exportar()}
              >
                Exportar planilha (Excel)
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      <JanelaDeCadastrarPessoa
        cliente={cliente}
        aberta={cadastrar}
        onFechar={() => setCadastrar(false)}
        onFeito={(r) => {
          setCadastrar(false);
          avisar(
            r.jaNoBanco
              ? "Esta pessoa já estava no banco."
              : "Pessoa cadastrada no banco.",
          );
          if (r.jaNoBanco) onNavegar({ tela: "talento", talentoId: r.id });
          else carregar();
        }}
      />

      {p ? (
        <section className="recrut__resumo" aria-label="Resumo do banco">
          <div className="recrut__indicador">
            <span className="recrut__indicador-valor">{p.resumo.total}</span>
            <span className="recrut__indicador-rotulo">
              {p.resumo.total === 1 ? "pessoa no banco" : "pessoas no banco"}
            </span>
          </div>
          <div className="recrut__indicador">
            <span className="recrut__indicador-valor">
              {p.resumo.emProcesso}
            </span>
            <span className="recrut__indicador-rotulo">em processo</span>
          </div>
          <div className="recrut__indicador">
            <span className="recrut__indicador-valor">{p.resumo.novos}</span>
            <span className="recrut__indicador-rotulo">
              {p.resumo.novos === 1
                ? "nova nas últimas 48 horas"
                : "novas nas últimas 48 horas"}
            </span>
          </div>
        </section>
      ) : null}

      <TabsList label="Segmentos do banco">
        {SEGMENTOS.map((s) => (
          <TabsTrigger
            key={s.valor}
            id={`banco-aba-${s.valor}`}
            selected={(f.segmento ?? "todos") === s.valor}
            controls="banco-painel"
            onClick={() => mudar({ segmento: s.valor })}
          >
            {s.rotulo}
          </TabsTrigger>
        ))}
      </TabsList>

      <div
        id="banco-painel"
        role="tabpanel"
        aria-labelledby={`banco-aba-${f.segmento ?? "todos"}`}
        className="recrut"
      >
        <div className="recrut__filtros">
          <label className="recrut__busca">
            <span className="recrut__so-leitor">Buscar no banco</span>
            <IconeBuscar tamanho={16} />
            <input
              type="search"
              placeholder="Buscar por nome, e-mail, cargo ou CPF"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
          </label>
          <ListaDeEscolha
            className="recrut__filtro"
            aria-label="Situação"
            opcoes={opcoesDe(SITUACAO_DO_TALENTO, "Situação: Todas")}
            valor={f.situacao ?? ""}
            onMudar={(situacao) => mudar({ situacao })}
          />
          <ListaDeEscolha
            className="recrut__filtro"
            aria-label="Origem"
            opcoes={opcoesDe(ORIGEM_DO_TALENTO, "Origem: Todas")}
            valor={f.origem ?? ""}
            onMudar={(origem) => mudar({ origem })}
          />
          <ListaDeEscolha
            className="recrut__filtro"
            aria-label="Experiência"
            opcoes={opcoesDe(EXPERIENCIAS, "Experiência: Todas")}
            valor={f.experiencia ?? ""}
            onMudar={(experiencia) => mudar({ experiencia })}
          />
          <ListaDeEscolha
            aria-label="UF"
            opcoes={[
              { valor: "", rotulo: "UF" },
              ...UFS.map((u) => ({ valor: u, rotulo: u })),
            ]}
            valor={f.uf ?? ""}
            onMudar={(uf) => mudar({ uf })}
          />
          {comFiltro ? (
            <Button
              variant="subtle"
              onClick={() => {
                setBusca("");
                setF({ segmento: f.segmento ?? "todos", pagina: 1 });
              }}
            >
              Limpar filtros
            </Button>
          ) : null}
        </div>

        {falhou ? (
          <EmptyState
            title="Não foi possível carregar o banco"
            description="Confira a conexão e tente de novo."
            action={<Button onClick={carregar}>Tentar de novo</Button>}
          />
        ) : !p ? (
          <p className="recrut__mudo" aria-busy="true">
            Carregando…
          </p>
        ) : p.total === 0 ? (
          <EmptyState
            headingLevel={2}
            title={
              comFiltro || f.segmento !== "todos"
                ? "Ninguém com esses filtros"
                : "O banco ainda está vazio"
            }
            description={
              comFiltro || f.segmento !== "todos"
                ? "Mude a busca ou limpe os filtros."
                : "Quem se candidatar às vagas entra aqui. Divulgue também o link do cadastro aberto."
            }
          />
        ) : (
          <>
            <p className="recrut__mudo" role="status" style={{ margin: 0 }}>
              {talentos(p.total)}
            </p>
            <div className="recrut__cartao recrut__rolagem">
              <table className="recrut__tabela">
                <thead>
                  <tr>
                    <th scope="col">Pessoa</th>
                    <th scope="col">Cargo desejado</th>
                    <th scope="col">Cidade</th>
                    <th scope="col">Situação</th>
                    <th scope="col">Última vaga</th>
                    <th scope="col">Entrou em</th>
                  </tr>
                </thead>
                <tbody>
                  {p.itens.map((t) => (
                    <tr key={t.id}>
                      <td>
                        <button
                          type="button"
                          className="recrut__link"
                          onClick={() =>
                            onNavegar({ tela: "talento", talentoId: t.id })
                          }
                        >
                          {nomeCompleto(t)}
                        </button>
                        {t.novo ? (
                          <>
                            {" "}
                            <StatusBadge variant="info">Novo</StatusBadge>
                          </>
                        ) : null}
                        <div className="recrut__mudo">{t.email}</div>
                      </td>
                      <td>{t.cargoDesejado ?? "—"}</td>
                      <td>
                        {[t.cidade, t.uf].filter(Boolean).join(" – ") || "—"}
                      </td>
                      <td>
                        <StatusBadge variant={VARIANTE_DA_SITUACAO[t.situacao]}>
                          {SITUACAO_DO_TALENTO[t.situacao]}
                        </StatusBadge>
                      </td>
                      <td>
                        {t.ultimaVaga ? (
                          <>
                            {t.ultimaVaga.titulo}
                            <div className="recrut__mudo">
                              {NOME_DA_ETAPA[t.ultimaVaga.etapa]}
                              {t.vagas > 1 ? ` · ${qtdVagas(t.vagas)}` : ""}
                            </div>
                          </>
                        ) : (
                          ORIGEM_DO_TALENTO[t.origem]
                        )}
                      </td>
                      <td>{dataCurta(t.criadoEm)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {p.paginas > 1 ? (
                <nav
                  className="recrut__paginacao"
                  aria-label="Páginas do banco"
                >
                  <Button
                    variant="subtle"
                    disabled={p.pagina <= 1}
                    onClick={() =>
                      setF((x) => ({ ...x, pagina: p.pagina - 1 }))
                    }
                  >
                    Anterior
                  </Button>
                  <span>
                    Página {p.pagina} de {p.paginas}
                  </span>
                  <Button
                    variant="subtle"
                    disabled={p.pagina >= p.paginas}
                    onClick={() =>
                      setF((x) => ({ ...x, pagina: p.pagina + 1 }))
                    }
                  >
                    Próxima
                  </Button>
                </nav>
              ) : null}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export function PerfilDoTalento({
  cliente,
  talentoId,
  onNavegar,
}: {
  readonly cliente: ClienteDoRecrutamento;
  readonly talentoId: string;
  readonly onNavegar: (
    rota: RotaDeRecrutamento,
    opcoes?: { substituir?: boolean },
  ) => void;
}) {
  const avisar = useAvisar();
  const [p, setP] = useState<Perfil | null>(null);
  const [falha, setFalha] = useState(false);
  const [levar, setLevar] = useState(false);
  const [excluir, setExcluir] = useState(false);

  const carregar = useCallback(() => {
    cliente
      .talento(talentoId)
      .then(setP)
      .catch(() => setFalha(true));
  }, [cliente, talentoId]);
  useEffect(carregar, [carregar]);

  const voltar = (
    <button
      type="button"
      className="recrut__voltar"
      onClick={() => onNavegar({ tela: "banco" })}
    >
      <IconeVoltar tamanho={16} />
      Voltar para o banco de talentos
    </button>
  );
  if (falha) {
    return (
      <div className="recrut">
        {voltar}
        <h1
          id={RECRUTAMENTO_TITULO_ID}
          tabIndex={-1}
          className="recrut__so-leitor"
        >
          Perfil do talento
        </h1>
        <EmptyState
          title="Pessoa não encontrada"
          description="Ela pode ter sido excluída do banco de talentos."
        />
      </div>
    );
  }
  if (!p) {
    return (
      <div className="recrut" aria-busy="true">
        {voltar}
        <h1 id={RECRUTAMENTO_TITULO_ID} tabIndex={-1}>
          Perfil do talento
        </h1>
        <p className="recrut__mudo">Carregando…</p>
      </div>
    );
  }
  const t = p.talento;
  const nome = nomeCompleto(t);
  const atual = p.curriculos.find((c) => c.situacao === "aprovado");

  return (
    <div className="recrut">
      {voltar}
      <div className="recrut__cabecalho">
        <div>
          <h1 id={RECRUTAMENTO_TITULO_ID} tabIndex={-1}>
            {nome}{" "}
            <StatusBadge variant={VARIANTE_DA_SITUACAO[t.situacao]}>
              {SITUACAO_DO_TALENTO[t.situacao]}
            </StatusBadge>
          </h1>
          <p className="recrut__subtitulo">
            {[
              t.cargoDesejado,
              [t.cidade, t.uf].filter(Boolean).join(" – "),
              `no banco desde ${dataCurta(t.criadoEm)}`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <div className="recrut__acoes">
          <Button variant="primary" onClick={() => setLevar(true)}>
            Levar para uma vaga
          </Button>
        </div>
      </div>
      <div className="recrut__ficha">
        <div className="recrut">
          <section className="recrut__secao" aria-labelledby="talento-vagas">
            <h2 id="talento-vagas">Vagas</h2>
            {p.candidaturas.length === 0 ? (
              <p className="recrut__mudo" style={{ margin: 0 }}>
                Entrou pelo cadastro aberto e ainda não participou de nenhuma
                vaga.
              </p>
            ) : (
              <ul className="recrut__linha-do-tempo">
                {p.candidaturas.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      className="recrut__link"
                      onClick={() =>
                        onNavegar({
                          tela: "candidato",
                          vagaId: c.vaga.id,
                          candidaturaId: c.id,
                        })
                      }
                    >
                      {c.vaga.titulo}
                    </button>
                    <div className="recrut__mudo">
                      {c.colaboradorId ? "Contratado" : NOME_DA_ETAPA[c.etapa]}{" "}
                      · desde {dataCurta(c.criadoEm)}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section
            className="recrut__secao"
            aria-labelledby="talento-curriculo"
          >
            <h2 id="talento-curriculo">Currículo</h2>
            {atual ? (
              <div className="recrut__acoes">
                <span className="recrut__mudo">
                  {atual.formato.toUpperCase()} ·{" "}
                  {tamanhoLegivel(atual.tamanhoBytes)} ·{" "}
                  {dataCurta(atual.criadoEm)}
                </span>
                <a
                  className="recrut__chip"
                  href={cliente.urlDoCurriculo(atual.id, true)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <IconeVer tamanho={16} /> Abrir em outra aba
                </a>
                <a
                  className="recrut__chip"
                  href={cliente.urlDoCurriculo(atual.id)}
                >
                  <IconeBaixarArquivo tamanho={16} /> Baixar
                </a>
              </div>
            ) : (
              <p className="recrut__mudo" style={{ margin: 0 }}>
                {p.curriculos.length > 0
                  ? "O currículo ainda está em verificação."
                  : "Nenhum arquivo enviado."}
              </p>
            )}
            {p.curriculos.length > 1 ? (
              <p className="recrut__contador" style={{ margin: 0 }}>
                {p.curriculos.length} versões guardadas.
              </p>
            ) : null}
          </section>
          {p.anotacoes.length > 0 ? (
            <section
              className="recrut__secao"
              aria-labelledby="talento-anotacoes"
            >
              <h2 id="talento-anotacoes">Anotações</h2>
              {p.anotacoes.map((a) => (
                <div key={a.id} className="recrut__nota">
                  <div className="recrut__card-meta">
                    <span>{a.autorNome ?? "RH"}</span>
                    <span>{dataEHora(a.criadoEm)}</span>
                    {a.vagaTitulo ? <span>na vaga {a.vagaTitulo}</span> : null}
                  </div>
                  {a.texto}
                </div>
              ))}
            </section>
          ) : null}
        </div>
        <aside className="recrut">
          <section className="recrut__secao" aria-labelledby="talento-dados">
            <h2 id="talento-dados">Dados</h2>
            <dl className="recrut__dl" style={{ gridTemplateColumns: "1fr" }}>
              <dt>E-mail</dt>
              <dd>{t.email}</dd>
              <dt>Telefone</dt>
              <dd>{telefoneLegivel(t.telefone)}</dd>
              <dt>CPF</dt>
              <dd>{cpfLegivel(t.cpf)}</dd>
              <dt>Experiência</dt>
              <dd>{t.experiencia ? EXPERIENCIAS[t.experiencia] : "—"}</dd>
              <dt>Sobre</dt>
              <dd>{t.sobre || "—"}</dd>
              <dt>Origem</dt>
              <dd>{ORIGEM_DO_TALENTO[t.origem]}</dd>
            </dl>
          </section>
          <section className="recrut__secao" aria-labelledby="talento-lgpd">
            <h2 id="talento-lgpd">Excluir dados (LGPD)</h2>
            <p className="recrut__mudo" style={{ margin: 0 }}>
              Apaga a pessoa do banco, as candidaturas, os currículos e as
              anotações. Use para pedidos de exclusão.
            </p>
            <div>
              <Button variant="danger" onClick={() => setExcluir(true)}>
                Excluir do banco
              </Button>
            </div>
          </section>
        </aside>
      </div>
      <JanelaDeLevarParaVaga
        cliente={cliente}
        aberta={levar}
        talentoId={t.id}
        nome={nome}
        onFechar={() => setLevar(false)}
        onFeito={(r, vagaId) => {
          setLevar(false);
          avisar(
            r.adicionados > 0
              ? `${nome} entrou em Inscritos na vaga`
              : `${nome} já estava nesta vaga`,
            {
              acao: {
                rotulo: "Ver vaga",
                onClick: () =>
                  onNavegar({
                    tela: "vaga",
                    vagaId,
                    aba: "candidatos",
                    vista: "quadro",
                  }),
              },
            },
          );
          carregar();
        }}
      />
      <JanelaDeExcluirPessoa
        aberta={excluir}
        nome={nome}
        onFechar={() => setExcluir(false)}
        excluir={(confirmacao) => cliente.excluirTalento(t.id, confirmacao)}
        onFeito={() => {
          setExcluir(false);
          avisar("Dados excluídos");
          onNavegar({ tela: "banco" }, { substituir: true });
        }}
      />
    </div>
  );
}

function JanelaDeLevarParaVaga({
  cliente,
  aberta,
  talentoId,
  nome,
  onFechar,
  onFeito,
}: {
  readonly cliente: ClienteDoRecrutamento;
  readonly aberta: boolean;
  readonly talentoId: string;
  readonly nome: string;
  readonly onFechar: () => void;
  readonly onFeito: (
    r: { adicionados: number; jaEstavam: number },
    vagaId: string,
  ) => void;
}) {
  const [abertas, setAbertas] = useState<
    { id: string; titulo: string }[] | null
  >(null);
  const [vagaId, setVagaId] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  useEffect(() => {
    if (!aberta) return;
    setVagaId("");
    setErro("");
    cliente
      .listarVagas()
      .then((l) =>
        setAbertas(
          l.vagas
            .filter((v) => v.situacao === "publicada")
            .map((v) => ({ id: v.id, titulo: v.titulo })),
        ),
      )
      .catch(() => setErro("Não foi possível carregar as vagas abertas."));
  }, [aberta, cliente]);

  async function confirmar() {
    if (!vagaId) return;
    setOcupado(true);
    setErro("");
    try {
      const r = await cliente.adicionarAVaga(talentoId, vagaId);
      onFeito(r, vagaId);
    } catch {
      setErro(
        "Não foi possível levar para a vaga. Confira se ela continua aberta e tente de novo.",
      );
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Dialog
      aberto={aberta}
      titulo={`Levar ${nome} para uma vaga`}
      descricao="A pessoa entra em Inscritos na vaga escolhida. Quem já está na vaga não é duplicado."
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
            disabled={ocupado || !vagaId}
          >
            Levar para a vaga
          </Button>
        </FormActions>
      }
    >
      {abertas === null && !erro ? (
        <p className="recrut__mudo">Carregando vagas abertas…</p>
      ) : abertas && abertas.length === 0 ? (
        <p className="recrut__mudo">Nenhuma vaga aberta agora.</p>
      ) : abertas ? (
        <ListaDeEscolha
          aria-label="Vaga de destino"
          opcoes={[
            { valor: "", rotulo: "Escolha a vaga" },
            ...abertas.map((v) => ({ valor: v.id, rotulo: v.titulo })),
          ]}
          valor={vagaId}
          onMudar={setVagaId}
        />
      ) : null}
      {erro ? (
        <p className="recrut__erro" role="alert">
          {erro}
        </p>
      ) : null}
    </Dialog>
  );
}

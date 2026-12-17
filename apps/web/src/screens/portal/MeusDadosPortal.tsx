/**
 * T224 — Meus dados (D5): os dados da própria pessoa. Mudar contatos,
 * endereço e dados pessoais é um pedido ao RH ("Editar meus dados"); incluir
 * conta bancária, formação ou dependente também (abas próprias). Cargo,
 * contrato e salário são mantidos pelo RH.
 *
 * A aba fica no endereço (`#/portal/dados?aba=<id>`). Ao lado, "Seu
 * cadastro" (o que falta completar) e "Algo errado?".
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button, StatusBadge } from "../../components";
import {
  cancelarAlteracao,
  listarDocumentos,
  listarMeusPedidos,
  obterDados,
  type AlteracaoDeDados,
  type DadosDoPortal,
  type DocumentoDoPortal,
  type PedidoAoRh,
} from "../../api/portalClient";
import {
  diaCivilDeHoje,
  formatarCompetenciaAbreviada,
  formatarDiaCivil,
} from "../../format/data";
import { plural } from "../../format/plural";
import {
  IconeAvancar,
  IconeCadeado,
  IconeEditar,
  IconeEmail,
  IconeInformacao,
  IconeMaleta,
  IconePerfil,
  IconeTelefone,
  IconeVisto,
} from "../../ui/icones";
import {
  Carregando,
  Cartao,
  FalhaAoCarregar,
  useCarga,
} from "./componentesDoPortal";
import { iniciais, usePortal } from "./contextoDoPortal";
import { useFotoDaConta } from "./fotoDaConta";
import {
  ABAS_DE_MEUS_DADOS,
  consumirAbaPedida,
  pedirSecaoDaEdicao,
  type AbaDeMeusDados,
  type SecaoDaEdicao,
} from "./navegacaoDeMeusDados";
import {
  AbaDadosAcademicos,
  AbaDadosBancarios,
  AbaDependentes,
} from "./pedidosDoPortal";
import { abaDaRota, tituloDaTela } from "./telasDoPortal";
import {
  formatarCep,
  formatarCpf,
  formatarTelefone,
  reais,
  ROTULO_DA_ALTERACAO,
  rotuloDoGenero,
  rotuloDoVinculo,
  tempoDeCasa,
  texto,
  valorLegivel,
  VARIANTE_DA_ALTERACAO,
} from "./textosDoPortal";
import { DocumentosPortal } from "./DocumentosPortal";
import { GarantirAvisos } from "../../ui/avisos";
import "./MeusDadosPortal.css";

const ROTULO_DA_ABA: Record<AbaDeMeusDados, string> = {
  pessoais: "Dados pessoais",
  salarios: "Salários",
  dependentes: "Dependentes",
  bancarios: "Dados bancários",
  documentos: "Documentos",
  formacao: "Dados acadêmicos",
};

interface Carga {
  dados: DadosDoPortal;
  pedidos: PedidoAoRh[];
  documentos: DocumentoDoPortal[];
}

/** Os pedidos e os documentos são complemento: falha deles não derruba a tela. */
async function carregar(): Promise<Carga> {
  const [dados, pedidos, documentos] = await Promise.all([
    obterDados(),
    listarMeusPedidos().catch(() => [] as PedidoAoRh[]),
    listarDocumentos().catch(() => [] as DocumentoDoPortal[]),
  ]);
  return { dados, pedidos, documentos };
}

/** A aba do endereço (`?aba=`); sem aba válida, "Dados pessoais". */
export function abaDoEndereco(hash: string): AbaDeMeusDados {
  const daRota = abaDaRota(hash);
  return (ABAS_DE_MEUS_DADOS as readonly string[]).includes(daRota ?? "")
    ? (daRota as AbaDeMeusDados)
    : "pessoais";
}

function abaInicial(): { aba: AbaDeMeusDados; abrirFormacao: boolean } {
  const pedida = consumirAbaPedida();
  if (pedida) return pedida;
  return { aba: abaDoEndereco(window.location.hash), abrirFormacao: false };
}

function enderecoDaAba(aba: AbaDeMeusDados): string {
  return `${window.location.pathname}${window.location.search}#/portal/dados?aba=${aba}`;
}

export function MeusDadosPortal() {
  // T247 (AJ-24): a tela montada sozinha (testes) ganha o próprio provedor.
  return (
    <GarantirAvisos>
      <MeusDadosPortalInterno />
    </GarantirAvisos>
  );
}

function MeusDadosPortalInterno() {
  const { perfil, navegar, celular } = usePortal();
  const carga = useCarga(carregar);
  const foto = useFotoDaConta();
  const [inicio] = useState(abaInicial);
  const [aba, setAba] = useState<AbaDeMeusDados>(inicio.aba);
  const d = carga.dados?.dados ?? null;

  // O endereço manda na aba: a aberta vai para a URL (sem nova entrada no
  // histórico), e mudar a URL ou usar Voltar/Avançar troca a aba.
  useEffect(() => {
    if (window.location.hash !== `#/portal/dados?aba=${inicio.aba}`) {
      window.history.replaceState(
        window.history.state,
        "",
        enderecoDaAba(inicio.aba),
      );
    }
  }, [inicio.aba]);
  useEffect(() => {
    const aoMudar = () => {
      if (!window.location.hash.startsWith("#/portal/dados")) return;
      setAba(abaDoEndereco(window.location.hash));
    };
    window.addEventListener("popstate", aoMudar);
    window.addEventListener("hashchange", aoMudar);
    return () => {
      window.removeEventListener("popstate", aoMudar);
      window.removeEventListener("hashchange", aoMudar);
    };
  }, []);
  // A aba ativa rola até ficar visível na barra (celular), sem mexer na
  // rolagem da página.
  // A tela nova nasce com o foco no título (só para leitor de tela).
  const tituloRef = useRef<HTMLHeadingElement | null>(null);
  useEffect(() => {
    tituloRef.current?.focus({ preventScroll: true });
  }, []);
  const abasRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const barra = abasRef.current;
    const ativa = barra?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!barra || !ativa || typeof barra.scrollTo !== "function") return;
    const inicio = ativa.offsetLeft - barra.offsetLeft;
    const fim = inicio + ativa.offsetWidth;
    if (inicio < barra.scrollLeft) {
      barra.scrollTo({ left: inicio, behavior: "smooth" });
    } else if (fim > barra.scrollLeft + barra.clientWidth) {
      barra.scrollTo({ left: fim - barra.clientWidth, behavior: "smooth" });
    }
  }, [aba, d]);
  const abrirAba = (nova: AbaDeMeusDados) => {
    if (nova === aba) return;
    window.history.pushState(window.history.state, "", enderecoDaAba(nova));
    setAba(nova);
  };

  const contagem: Partial<Record<AbaDeMeusDados, number>> = d
    ? {
        salarios: d.salarios.length,
        dependentes: d.dependentes.length,
        bancarios: d.contasBancarias.length,
        formacao: d.formacoes.length,
        documentos: carga.dados?.documentos.length ?? 0,
      }
    : {};

  return (
    <>
      {/* P-06 — a página começa direto no cartão do perfil: o título fica
          só para o leitor de tela e para o foco ao abrir a tela. */}
      <h1
        id={tituloDaTela("dados")}
        ref={tituloRef}
        tabIndex={-1}
        className="portal-so-leitor"
      >
        Meus dados
      </h1>
      <section className="meus-dados__perfil" aria-label="Seu perfil">
        <div className="meus-dados__faixa-cor" aria-hidden="true" />
        {foto.url ? (
          <img
            className="meus-dados__avatar meus-dados__avatar--foto"
            src={foto.url}
            alt=""
          />
        ) : (
          <span className="meus-dados__avatar" aria-hidden="true">
            {iniciais(perfil.nome)}
          </span>
        )}
        <div className="meus-dados__identidade">
          <p className="meus-dados__nome-linha">
            <span className="meus-dados__nome">{perfil.nome}</span>
            <span className="meus-dados__selos">
              <StatusBadge variant="success">Ativo</StatusBadge>
              {perfil.tipoVinculo ? (
                <span className="meus-dados__selo-contorno">
                  {rotuloDoVinculo(perfil.tipoVinculo)}
                </span>
              ) : null}
            </span>
          </p>
          <p className="meus-dados__linha">
            {[
              perfil.cargo,
              perfil.empresa.nome,
              perfil.admissao
                ? `desde ${formatarCompetenciaAbreviada(perfil.admissao.slice(0, 7))}`
                : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <Button
          type="button"
          variant={celular ? "secondary" : "primary"}
          className="meus-dados__editar"
          onClick={() => navegar("editar-dados")}
        >
          <IconeEditar tamanho={16} />
          Editar meus dados
        </Button>
        {/* P-07 — 4 células com filetes: ícone à esquerda, rótulo em cima
            e o valor em negrito embaixo (telefone e CPF em monoespaçada). */}
        <dl className="meus-dados__faixa">
          <div className="meus-dados__celula">
            <dt>
              <span className="meus-dados__celula-icone" aria-hidden="true">
                <IconeEmail tamanho={18} />
              </span>
              E-mail de acesso
            </dt>
            <dd className="meus-dados__truncado" title={perfil.emailLogin}>
              {perfil.emailLogin}
            </dd>
          </div>
          <div className="meus-dados__celula">
            <dt>
              <span className="meus-dados__celula-icone" aria-hidden="true">
                <IconeTelefone tamanho={18} />
              </span>
              Telefone
            </dt>
            <dd className="meus-dados__mono">
              {d
                ? formatarTelefone(d.contatos.celular ?? d.contatos.telefone)
                : "—"}
            </dd>
          </div>
          <div className="meus-dados__celula">
            <dt>
              <span className="meus-dados__celula-icone" aria-hidden="true">
                <IconePerfil tamanho={18} />
              </span>
              CPF
            </dt>
            <dd className="meus-dados__mono">
              {d ? formatarCpf(d.pessoais.cpf) : "—"}
            </dd>
          </div>
          <div className="meus-dados__celula">
            <dt>
              <span className="meus-dados__celula-icone" aria-hidden="true">
                <IconeMaleta tamanho={18} />
              </span>
              Tempo de casa
            </dt>
            <dd>{tempoDeCasa(perfil.admissao, diaCivilDeHoje())}</dd>
          </div>
        </dl>
      </section>

      {carga.estado === "falha" ? (
        <FalhaAoCarregar onTentar={carga.recarregar} />
      ) : !d || !carga.dados ? (
        <Carregando />
      ) : (
        <div className="meus-dados__corpo">
          <Pedidos dados={d} onMudou={carga.recarregar} />
          {/* As abas ocupam a largura toda, acima do conteúdo. */}
          <div
            ref={abasRef}
            className="portal-abas meus-dados__abas"
            role="tablist"
            aria-label="Seções dos seus dados"
          >
            {ABAS_DE_MEUS_DADOS.map((a) => {
              const n = contagem[a];
              return (
                <button
                  key={a}
                  type="button"
                  role="tab"
                  id={`meus-dados-aba-${a}`}
                  aria-selected={aba === a}
                  aria-controls={`meus-dados-painel-${a}`}
                  className="evolli-aba"
                  onClick={() => abrirAba(a)}
                >
                  {ROTULO_DA_ABA[a]}
                  {n !== undefined && n > 0 ? (
                    <span className="meus-dados__contador">{n}</span>
                  ) : null}
                </button>
              );
            })}
          </div>
          <div
            role="tabpanel"
            id={`meus-dados-painel-${aba}`}
            aria-labelledby={`meus-dados-aba-${aba}`}
          >
            {aba === "pessoais" ? (
              // Só em Dados pessoais: "Seu cadastro" e "Algo errado?" ao
              // lado; nas outras abas o conteúdo ocupa a largura toda.
              <div className="portal-grade meus-dados__grade">
                <div className="meus-dados__principal">
                  <DadosPessoais dados={d} />
                </div>
                <aside
                  className="portal-grade__lateral"
                  aria-label="Seu cadastro"
                >
                  <SeuCadastro
                    dados={d}
                    documentos={carga.dados.documentos}
                    temFoto={foto.url !== null}
                    onAbrirDocumentos={() => abrirAba("documentos")}
                  />
                  {/* P-10 — cartão cinza, sem borda, ícone antes do título. */}
                  <section
                    className="meus-dados__algo-errado"
                    aria-labelledby="meus-dados-algo-errado"
                  >
                    <h2
                      id="meus-dados-algo-errado"
                      className="meus-dados__algo-errado-titulo"
                    >
                      <IconeInformacao tamanho={18} />
                      Algo errado?
                    </h2>
                    <p className="meus-dados__nota">
                      Dados contratuais, salário e benefícios são mantidos pelo
                      RH. Se algo estiver diferente, fale com o RH da sua
                      empresa.
                    </p>
                  </section>
                </aside>
              </div>
            ) : aba === "salarios" ? (
              <Salarios dados={d} />
            ) : aba === "dependentes" ? (
              <AbaDependentes
                dados={d}
                pedidos={carga.dados.pedidos}
                onMudou={carga.recarregar}
              />
            ) : aba === "bancarios" ? (
              <AbaDadosBancarios
                dados={d}
                pedidos={carga.dados.pedidos}
                onMudou={carga.recarregar}
              />
            ) : aba === "formacao" ? (
              <AbaDadosAcademicos
                dados={d}
                pedidos={carga.dados.pedidos}
                onMudou={carga.recarregar}
                formAberto={inicio.aba === "formacao" && inicio.abrirFormacao}
              />
            ) : (
              <DocumentosPortal onMudou={carga.recarregar} />
            )}
          </div>
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------- seu cadastro

export interface ItemDoCadastro {
  readonly id: "pessoais" | "endereco" | "foto" | "emergencia" | "comprovante";
  readonly rotulo: string;
  readonly feito: boolean;
}

export function itensDoCadastro(
  d: DadosDoPortal,
  documentos: readonly DocumentoDoPortal[],
  temFoto: boolean,
): ItemDoCadastro[] {
  const e = d.endereco;
  return [
    {
      id: "pessoais",
      rotulo: "Dados pessoais",
      feito: Boolean(
        d.pessoais.dataNascimento &&
        d.pessoais.genero &&
        d.pessoais.estadoCivil,
      ),
    },
    {
      id: "endereco",
      rotulo: "Endereço",
      feito: Boolean(e?.cep && e.logradouro && e.cidade && e.estado),
    },
    { id: "foto", rotulo: "Foto de perfil", feito: temFoto },
    {
      id: "emergencia",
      rotulo: "Contato de emergência",
      feito: Boolean(d.emergencia.nome && d.emergencia.telefone),
    },
    {
      id: "comprovante",
      rotulo: "Comprovante de endereço",
      feito: documentos.some((x) => x.categoria === "comprovante_endereco"),
    },
  ];
}

const SECAO_DO_ITEM: Record<
  Exclude<ItemDoCadastro["id"], "comprovante">,
  SecaoDaEdicao
> = {
  pessoais: "pessoais",
  endereco: "endereco",
  foto: "foto",
  emergencia: "emergencia",
};

function SeuCadastro({
  dados,
  documentos,
  temFoto,
  onAbrirDocumentos,
}: {
  readonly dados: DadosDoPortal;
  readonly documentos: readonly DocumentoDoPortal[];
  readonly temFoto: boolean;
  readonly onAbrirDocumentos: () => void;
}) {
  const { navegar } = usePortal();
  const itens = itensDoCadastro(dados, documentos, temFoto);
  const feitos = itens.filter((i) => i.feito).length;
  const percentual = Math.round((feitos / itens.length) * 100);
  return (
    // P-09 — percentual grande à direita do título; a contagem sob ele.
    <Cartao
      titulo="Seu cadastro"
      rotuloId="meus-dados-seu-cadastro"
      // "completos" concorda com "itens".
      subtitulo={`${feitos} de ${itens.length} itens completos`}
      acao={<strong className="meus-dados__percentual">{percentual}%</strong>}
    >
      <div
        className="meus-dados__barra"
        role="progressbar"
        aria-label="Cadastro completo"
        aria-valuemin={0}
        aria-valuemax={itens.length}
        aria-valuenow={feitos}
        aria-valuetext={`${feitos} de ${itens.length}`}
      >
        {itens.map((i, n) => (
          <span
            key={i.id}
            className={
              n < feitos
                ? "meus-dados__parte meus-dados__parte--feita"
                : "meus-dados__parte"
            }
          />
        ))}
      </div>
      <ul className="meus-dados__checklist">
        {itens.map((i) => (
          <li
            key={i.id}
            className={
              i.feito
                ? "meus-dados__item meus-dados__item--feito"
                : "meus-dados__item"
            }
          >
            {i.feito ? (
              <>
                <span className="meus-dados__visto" aria-hidden="true">
                  <IconeVisto tamanho={14} />
                </span>
                <s>{i.rotulo}</s>
                <span className="portal-so-leitor"> (completo)</span>
              </>
            ) : (
              <button
                type="button"
                className="meus-dados__pendente"
                onClick={() => {
                  if (i.id === "comprovante") {
                    onAbrirDocumentos();
                  } else {
                    pedirSecaoDaEdicao(SECAO_DO_ITEM[i.id]);
                    navegar("editar-dados");
                  }
                }}
              >
                <span className="meus-dados__marca-vazia" aria-hidden="true" />
                <span className="meus-dados__pendente-rotulo">{i.rotulo}</span>
                <span className="portal-so-leitor"> (completar)</span>
                <IconeAvancar tamanho={14} />
              </button>
            )}
          </li>
        ))}
      </ul>
    </Cartao>
  );
}

// ---------------------------------------------------------------- pedido de alteração

function Pedidos({
  dados,
  onMudou,
}: {
  readonly dados: DadosDoPortal;
  readonly onMudou: () => void;
}) {
  const [cancelando, setCancelando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const pendente = dados.pendente;
  const decidida = dados.ultimaDecidida;

  async function cancelar(id: string) {
    setCancelando(true);
    setErro(null);
    try {
      await cancelarAlteracao(id);
      onMudou();
    } catch {
      setErro("Não foi possível cancelar agora. Tente de novo.");
    } finally {
      setCancelando(false);
    }
  }

  return (
    <>
      {pendente ? (
        <Cartao
          titulo="Alteração aguardando o RH"
          rotuloId="meus-dados-pendente"
          className="meus-dados__pedido"
          acao={
            <StatusBadge variant={VARIANTE_DA_ALTERACAO.pendente}>
              {ROTULO_DA_ALTERACAO.pendente}
            </StatusBadge>
          }
        >
          <p className="meus-dados__nota">
            Pedido em {formatarDiaCivil(pendente.pedidoEm.slice(0, 10))}. Os
            dados mudam no cadastro quando o RH aprovar.
          </p>
          <ListaDeMudancas alteracao={pendente} />
          {erro ? (
            <p className="meus-dados__erro" role="alert">
              {erro}
            </p>
          ) : null}
          <Button
            type="button"
            variant="secondary"
            disabled={cancelando}
            onClick={() => void cancelar(pendente.id)}
            aria-busy={cancelando}
          >
            {cancelando ? "Cancelando…" : "Cancelar pedido"}
          </Button>
        </Cartao>
      ) : null}
      {decidida && !pendente ? (
        <div
          className={`meus-dados__decisao meus-dados__decisao--${decidida.situacao}`}
          role="status"
        >
          <StatusBadge variant={VARIANTE_DA_ALTERACAO[decidida.situacao]}>
            {ROTULO_DA_ALTERACAO[decidida.situacao]}
          </StatusBadge>
          <span>
            {decidida.situacao === "aprovada"
              ? "Seu último pedido de alteração foi aprovado e já está no cadastro."
              : `Seu último pedido de alteração foi recusado${
                  decidida.motivoRecusa ? `: ${decidida.motivoRecusa}` : "."
                }`}
          </span>
        </div>
      ) : null}
    </>
  );
}

export function ListaDeMudancas({
  alteracao,
}: {
  readonly alteracao: AlteracaoDeDados;
}) {
  return (
    <ul className="meus-dados__mudancas">
      {alteracao.mudancas.map((m) => (
        <li key={m.campo}>
          <span className="meus-dados__mudanca-campo">{m.rotulo}</span>
          <span className="meus-dados__mudanca-valores">
            <span className="meus-dados__de">
              {valorLegivel(m.campo, m.de)}
            </span>
            <span aria-hidden="true"> → </span>
            <span className="portal-so-leitor"> passa a ser </span>
            <strong>{valorLegivel(m.campo, m.para)}</strong>
          </span>
        </li>
      ))}
    </ul>
  );
}

function Par({
  rotulo,
  valor,
}: {
  readonly rotulo: string;
  readonly valor: string;
}) {
  return (
    <div>
      <dt>{rotulo}</dt>
      <dd>{valor}</dd>
    </div>
  );
}

/** P-08 — seção sem cartão: título, subtítulo e linhas, separada por filete. */
function SecaoDeDados({
  id,
  titulo,
  subtitulo,
  acao,
  children,
}: {
  readonly id: string;
  readonly titulo: string;
  readonly subtitulo?: string;
  readonly acao?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <section className="meus-dados__secao" aria-labelledby={id}>
      <div className="meus-dados__secao-topo">
        <div>
          <h2 id={id} className="meus-dados__secao-titulo">
            {titulo}
          </h2>
          {subtitulo ? (
            <p className="meus-dados__secao-subtitulo">{subtitulo}</p>
          ) : null}
        </div>
        {acao}
      </div>
      {children}
    </section>
  );
}

/** "44h semanais" a partir das horas por semana do contrato. */
export function cargaHoraria(horas: number | null | undefined): string {
  return horas ? `${horas}h semanais` : "—";
}

function DadosPessoais({ dados }: { readonly dados: DadosDoPortal }) {
  const e = dados.endereco;
  const c = dados.contrato;
  return (
    <div className="meus-dados__secoes">
      <SecaoDeDados
        id="meus-dados-pessoais"
        titulo="Dados pessoais"
        subtitulo="Você pode atualizar estas informações quando quiser."
      >
        <dl className="portal-pares meus-dados__pares">
          <Par rotulo="Nome completo" valor={texto(dados.nomeCompleto)} />
          <Par
            rotulo="Data de nascimento"
            valor={formatarDiaCivil(dados.pessoais.dataNascimento)}
          />
          <Par rotulo="Gênero" valor={rotuloDoGenero(dados.pessoais.genero)} />
          <Par
            rotulo="Estado civil"
            valor={texto(dados.pessoais.estadoCivil)}
          />
          <Par
            rotulo="E-mail pessoal"
            valor={texto(dados.contatos.emailPessoal)}
          />
          <Par
            rotulo="Telefone pessoal"
            valor={formatarTelefone(
              dados.contatos.celular ?? dados.contatos.telefone,
            )}
          />
        </dl>
      </SecaoDeDados>
      <SecaoDeDados id="meus-dados-endereco" titulo="Endereço">
        <dl className="portal-pares meus-dados__pares">
          <Par rotulo="CEP" valor={formatarCep(e?.cep)} />
          <Par
            rotulo="Endereço"
            valor={
              e?.logradouro
                ? `${e.logradouro}${e.numero ? `, ${e.numero}` : ""}`
                : "—"
            }
          />
          <Par rotulo="Complemento" valor={texto(e?.complemento)} />
          <Par rotulo="Bairro" valor={texto(e?.bairro)} />
          <Par rotulo="Cidade" valor={texto(e?.cidade)} />
          <Par rotulo="Estado" valor={texto(e?.estado)} />
        </dl>
      </SecaoDeDados>
      <SecaoDeDados
        id="meus-dados-emergencia"
        titulo="Contato de emergência"
        subtitulo="Quem avisar se algo acontecer durante o trabalho."
      >
        <dl className="portal-pares meus-dados__pares">
          <Par rotulo="Nome" valor={texto(dados.emergencia.nome)} />
          <Par
            rotulo="Telefone"
            valor={formatarTelefone(dados.emergencia.telefone)}
          />
        </dl>
      </SecaoDeDados>
      <SecaoDeDados
        id="meus-dados-contrato"
        titulo="Dados contratuais"
        subtitulo="Para corrigir algo aqui, fale com o RH da sua empresa."
        acao={
          // P-10 — selo cinza com cadeado.
          <span className="meus-dados__selo-rh">
            <IconeCadeado tamanho={14} />
            Gerenciado pelo RH
          </span>
        }
      >
        <dl className="portal-pares meus-dados__pares">
          <Par rotulo="Cargo" valor={texto(c?.cargo)} />
          <Par rotulo="Modelo de contrato" valor={rotuloDoVinculo(c?.tipo)} />
          <Par
            rotulo="Data de contratação"
            valor={formatarDiaCivil(c?.admissao)}
          />
          <Par
            rotulo="Carga horária"
            valor={cargaHoraria(c?.jornadaSemanalHoras)}
          />
          {c?.jornada ? <Par rotulo="Jornada" valor={c.jornada} /> : null}
          <Par rotulo="CPF" valor={formatarCpf(dados.pessoais.cpf)} />
          <Par rotulo="RG" valor={texto(dados.pessoais.rg)} />
        </dl>
      </SecaoDeDados>
    </div>
  );
}

// ---------------------------------------------------------------- salários

type LinhaDeSalario = DadosDoPortal["salarios"][number] & {
  vigente?: boolean;
  vigenciaFim?: string | null;
};

/** Variação percentual com uma casa ("+12,5%"), ou `null`. */
export function variacao(de: number, para: number): string | null {
  if (!Number.isFinite(de) || !Number.isFinite(para) || de <= 0) return null;
  const p = ((para - de) / de) * 100;
  const texto = Math.abs(p).toFixed(1).replace(".", ",").replace(/,0$/, "");
  return `${p >= 0 ? "+" : "−"}${texto}%`;
}

/**
 * Os três indicadores: salário atual, último reajuste (contra o salário
 * anterior) e crescimento desde a contratação (contra o primeiro).
 */
export function indicadoresDoSalario(linhas: readonly LinhaDeSalario[]): {
  atual: LinhaDeSalario | null;
  ultimoReajuste: { variacao: string; desde: string } | null;
  crescimento: string | null;
} {
  // Do servidor: da mais nova para a mais antiga.
  const atual = linhas.find((l) => l.vigente) ?? linhas[0] ?? null;
  if (!atual) return { atual: null, ultimoReajuste: null, crescimento: null };
  const i = linhas.indexOf(atual);
  const anterior = linhas[i + 1] ?? null;
  const primeiro = linhas[linhas.length - 1] ?? null;
  const v = (l: LinhaDeSalario) => Number(l.salarioBruto);
  const reajuste = anterior ? variacao(v(anterior), v(atual)) : null;
  return {
    atual,
    ultimoReajuste:
      anterior && reajuste
        ? { variacao: reajuste, desde: atual.vigenciaInicio }
        : null,
    crescimento:
      primeiro && primeiro !== atual ? variacao(v(primeiro), v(atual)) : null,
  };
}

function Salarios({ dados }: { readonly dados: DadosDoPortal }) {
  const linhas = dados.salarios as LinhaDeSalario[];
  const [vista, setVista] = useState<"linha" | "tabela">("linha");
  const ind = indicadoresDoSalario(linhas);
  if (linhas.length === 0) {
    return (
      <Cartao>
        <div className="portal-vazio">
          <p className="portal-vazio__titulo">Nenhum salário registrado</p>
          <p>Quando o RH registrar o seu salário, ele aparece aqui.</p>
        </div>
      </Cartao>
    );
  }
  const atual = ind.atual;
  // O registro mais antigo é sempre o salário inicial.
  const motivo = (l: LinhaDeSalario) =>
    l.origem === "admissao" || l === linhas[linhas.length - 1]
      ? "Salário inicial"
      : "Alteração salarial";
  // O título de cada marco é o cargo (sem cargo gravado, o cargo atual).
  const cargoDe = (l: LinhaDeSalario) =>
    l.cargo ?? dados.contrato?.cargo ?? "Cargo não informado";
  return (
    <>
      <div className="portal-indicadores">
        <div className="portal-indicador">
          <p className="portal-indicador__rotulo">Salário atual</p>
          <p className="portal-indicador__valor">
            {reais(atual?.salarioBruto)}
          </p>
          <p className="portal-indicador__nota">
            Bruto mensal · {rotuloDoVinculo(dados.contrato?.tipo)}
          </p>
        </div>
        <div className="portal-indicador">
          <p className="portal-indicador__rotulo">Último reajuste</p>
          {ind.ultimoReajuste ? (
            <>
              <p className="portal-indicador__valor">
                {ind.ultimoReajuste.variacao}
              </p>
              <p className="portal-indicador__nota">
                em {formatarDiaCivil(ind.ultimoReajuste.desde)}
              </p>
            </>
          ) : (
            <p className="portal-indicador__nota">Nenhum reajuste registrado</p>
          )}
        </div>
        <div className="portal-indicador">
          <p className="portal-indicador__rotulo">
            Crescimento desde a contratação
          </p>
          {ind.crescimento ? (
            <p className="portal-indicador__valor">{ind.crescimento}</p>
          ) : (
            <p className="portal-indicador__nota">
              Ainda sem histórico para comparar
            </p>
          )}
        </div>
      </div>
      <Cartao
        titulo="Histórico salarial"
        rotuloId="meus-dados-historico"
        acao={
          <div className="meus-dados__vistas">
            <span className="meus-dados__contagem">
              {plural(linhas.length, "registro", "registros")} desde a sua
              contratação
            </span>
            <div
              className="portal-pilulas meus-dados__alternancia"
              role="group"
              aria-label="Como mostrar o histórico"
            >
              <button
                type="button"
                className="portal-pilula"
                aria-pressed={vista === "linha"}
                onClick={() => setVista("linha")}
              >
                Linha do tempo
              </button>
              <button
                type="button"
                className="portal-pilula"
                aria-pressed={vista === "tabela"}
                onClick={() => setVista("tabela")}
              >
                Tabela
              </button>
            </div>
          </div>
        }
      >
        {vista === "linha" ? (
          // R-152 — linha do tempo: ponto com fio vertical, cargo e "Atual",
          // período; à direita o valor e o motivo.
          <ul className="meus-dados__linha-do-tempo">
            {linhas.map((l) => (
              <li key={l.id} className="meus-dados__marco">
                <span className="meus-dados__ponto" aria-hidden="true" />
                <div className="portal-lista__texto">
                  <p className="portal-lista__titulo">
                    {cargoDe(l)}{" "}
                    {l === atual ? (
                      <StatusBadge variant="info">Atual</StatusBadge>
                    ) : null}
                  </p>
                  <p className="portal-lista__sub">
                    {formatarDiaCivil(l.vigenciaInicio)} →{" "}
                    {l.vigenciaFim ? formatarDiaCivil(l.vigenciaFim) : "Atual"}
                  </p>
                </div>
                <div className="meus-dados__marco-valor">
                  <strong className="meus-dados__valor">
                    {reais(l.salarioBruto)}
                  </strong>
                  <span className="portal-lista__sub">{motivo(l)}</span>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <div className="meus-dados__tabela-rolagem">
            <table className="meus-dados__tabela">
              <caption className="portal-so-leitor">Histórico salarial</caption>
              <thead>
                <tr>
                  <th scope="col">Período</th>
                  <th scope="col">Cargo</th>
                  <th scope="col">Contrato</th>
                  <th scope="col" className="meus-dados__num">
                    Salário
                  </th>
                </tr>
              </thead>
              <tbody>
                {linhas.map((l) => (
                  <tr key={l.id}>
                    <td>
                      {formatarDiaCivil(l.vigenciaInicio)} →{" "}
                      {l.vigenciaFim
                        ? formatarDiaCivil(l.vigenciaFim)
                        : "Atual"}
                    </td>
                    <td>{texto(l.cargo)}</td>
                    <td>{texto(l.modeloContrato)}</td>
                    <td className="meus-dados__num">{reais(l.salarioBruto)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="portal-faixa">
          <IconeCadeado tamanho={16} />
          Somente você e o RH da sua empresa veem estas informações. Holerites e
          informes de rendimento são entregues pelo RH.
        </p>
      </Cartao>
    </>
  );
}

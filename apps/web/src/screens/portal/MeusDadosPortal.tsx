/**
 * T224 — Meus dados (D5): os dados da própria pessoa, só leitura. Mudar
 * contatos, endereço e dados pessoais é um pedido ao RH ("Editar meus
 * dados"); cargo, contrato e salário são mantidos pelo RH.
 */
import { useState } from "react";
import { Button, StatusBadge } from "../../components";
import {
  cancelarAlteracao,
  obterDados,
  type AlteracaoDeDados,
  type DadosDoPortal,
} from "../../api/portalClient";
import { diaCivilDeHoje, formatarDiaCivil } from "../../format/data";
import { plural } from "../../format/plural";
import {
  IconeCadeado,
  IconeEditar,
  IconeEmail,
  IconeMaleta,
  IconeTelefone,
  IconePerfil,
} from "../../ui/icones";
import {
  CabecalhoDaTela,
  Carregando,
  Cartao,
  FalhaAoCarregar,
  useCarga,
} from "./componentesDoPortal";
import { iniciais, usePortal } from "./contextoDoPortal";
import {
  formatarCep,
  formatarCpf,
  formatarTelefone,
  mesPorExtenso,
  reais,
  ROTULO_DA_ALTERACAO,
  ROTULO_DO_PARENTESCO,
  rotuloDoGenero,
  rotuloDoVinculo,
  tempoDeCasa,
  texto,
  valorLegivel,
  VARIANTE_DA_ALTERACAO,
} from "./textosDoPortal";
import "./MeusDadosPortal.css";

type Aba = "pessoais" | "salarios" | "dependentes";

const ABAS: readonly { id: Aba; rotulo: string }[] = [
  { id: "pessoais", rotulo: "Dados pessoais" },
  { id: "salarios", rotulo: "Salários" },
  { id: "dependentes", rotulo: "Dependentes" },
];

export function MeusDadosPortal() {
  const { perfil, navegar, celular } = usePortal();
  const carga = useCarga(obterDados);
  const [aba, setAba] = useState<Aba>("pessoais");
  const d = carga.dados;

  return (
    <>
      <CabecalhoDaTela
        tela="dados"
        subtitulo="Seus dados no cadastro da empresa. Para mudar algo, envie um pedido ao RH."
      />
      <section className="meus-dados__perfil" aria-label="Seu perfil">
        <span className="meus-dados__avatar" aria-hidden="true">
          {iniciais(perfil.nome)}
        </span>
        <div className="meus-dados__identidade">
          <p className="meus-dados__nome">{perfil.nome}</p>
          <p className="meus-dados__selos">
            <StatusBadge variant="success">Ativo</StatusBadge>
            {perfil.tipoVinculo ? (
              <StatusBadge>{rotuloDoVinculo(perfil.tipoVinculo)}</StatusBadge>
            ) : null}
          </p>
          <p className="meus-dados__linha">
            {[
              perfil.cargo,
              perfil.empresa.nome,
              perfil.admissao
                ? `desde ${mesPorExtenso(perfil.admissao)}`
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
        <dl className="meus-dados__faixa">
          <div>
            <dt>
              <IconeEmail tamanho={16} /> E-mail de acesso
            </dt>
            <dd>{perfil.emailLogin}</dd>
          </div>
          <div>
            <dt>
              <IconeTelefone tamanho={16} /> Celular
            </dt>
            <dd>{d ? formatarTelefone(d.contatos.celular) : "—"}</dd>
          </div>
          <div>
            <dt>
              <IconePerfil tamanho={16} /> CPF
            </dt>
            <dd>{d ? formatarCpf(d.pessoais.cpf) : "—"}</dd>
          </div>
          <div>
            <dt>
              <IconeMaleta tamanho={16} /> Tempo de casa
            </dt>
            <dd>{tempoDeCasa(perfil.admissao, diaCivilDeHoje())}</dd>
          </div>
        </dl>
      </section>

      {carga.estado === "falha" ? (
        <FalhaAoCarregar onTentar={carga.recarregar} />
      ) : !d ? (
        <Carregando />
      ) : (
        <>
          <Pedidos dados={d} onMudou={carga.recarregar} />
          <div
            className="portal-abas"
            role="tablist"
            aria-label="Seções dos seus dados"
          >
            {ABAS.map((a) => (
              <button
                key={a.id}
                type="button"
                role="tab"
                id={`meus-dados-aba-${a.id}`}
                aria-selected={aba === a.id}
                aria-controls={`meus-dados-painel-${a.id}`}
                className="evolli-aba"
                onClick={() => setAba(a.id)}
              >
                {a.rotulo}
              </button>
            ))}
          </div>
          <div
            role="tabpanel"
            id={`meus-dados-painel-${aba}`}
            aria-labelledby={`meus-dados-aba-${aba}`}
          >
            {aba === "pessoais" ? (
              <DadosPessoais dados={d} />
            ) : aba === "salarios" ? (
              <Salarios dados={d} />
            ) : (
              <Dependentes dados={d} />
            )}
          </div>
        </>
      )}
    </>
  );
}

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

function DadosPessoais({ dados }: { readonly dados: DadosDoPortal }) {
  const e = dados.endereco;
  const c = dados.contrato;
  return (
    <>
      <Cartao titulo="Dados pessoais" rotuloId="meus-dados-pessoais">
        <dl className="portal-pares">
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
            rotulo="Celular"
            valor={formatarTelefone(dados.contatos.celular)}
          />
          <Par
            rotulo="Telefone"
            valor={formatarTelefone(dados.contatos.telefone)}
          />
        </dl>
      </Cartao>
      <Cartao titulo="Endereço" rotuloId="meus-dados-endereco">
        <dl className="portal-pares">
          <Par rotulo="CEP" valor={formatarCep(e?.cep)} />
          <Par
            rotulo="Logradouro e número"
            valor={
              e?.logradouro
                ? `${e.logradouro}${e.numero ? `, ${e.numero}` : ""}`
                : "—"
            }
          />
          <Par rotulo="Complemento" valor={texto(e?.complemento)} />
          <Par rotulo="Bairro" valor={texto(e?.bairro)} />
          <Par
            rotulo="Cidade"
            valor={
              e?.cidade ? `${e.cidade}${e.estado ? ` · ${e.estado}` : ""}` : "—"
            }
          />
        </dl>
      </Cartao>
      <Cartao titulo="Contato de emergência" rotuloId="meus-dados-emergencia">
        <dl className="portal-pares">
          <Par rotulo="Nome" valor={texto(dados.emergencia.nome)} />
          <Par
            rotulo="Telefone"
            valor={formatarTelefone(dados.emergencia.telefone)}
          />
        </dl>
      </Cartao>
      <Cartao
        titulo="Dados contratuais"
        rotuloId="meus-dados-contrato"
        acao={<StatusBadge variant="info">Gerenciado pelo RH</StatusBadge>}
      >
        <dl className="portal-pares">
          <Par rotulo="Modelo de contrato" valor={rotuloDoVinculo(c?.tipo)} />
          <Par rotulo="Admissão" valor={formatarDiaCivil(c?.admissao)} />
          <Par rotulo="Matrícula" valor={texto(c?.matricula)} />
          <Par
            rotulo="Jornada"
            valor={
              c?.jornadaSemanalHoras
                ? plural(
                    c.jornadaSemanalHoras,
                    "hora por semana",
                    "horas por semana",
                  )
                : "—"
            }
          />
          <Par rotulo="CPF" valor={formatarCpf(dados.pessoais.cpf)} />
          <Par rotulo="RG" valor={texto(dados.pessoais.rg)} />
        </dl>
        <p className="portal-faixa">
          <IconeCadeado tamanho={16} />
          Contrato, cargo e documentos oficiais são mantidos pelo RH. Se algo
          estiver errado, fale com o RH.
        </p>
      </Cartao>
    </>
  );
}

function Salarios({ dados }: { readonly dados: DadosDoPortal }) {
  const linhas = dados.salarios as (DadosDoPortal["salarios"][number] & {
    vigente?: boolean;
    vigenciaFim?: string | null;
  })[];
  const atual = linhas.find((l) => l.vigente) ?? linhas[0] ?? null;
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
  return (
    <>
      <div className="portal-indicadores">
        <div className="portal-indicador">
          <p className="portal-indicador__rotulo">
            Salário atual (bruto mensal)
          </p>
          <p className="portal-indicador__valor">
            {reais(atual?.salarioBruto)}
          </p>
          <p className="portal-indicador__nota">
            desde {formatarDiaCivil(atual?.vigenciaInicio)}
          </p>
        </div>
        <div className="portal-indicador">
          <p className="portal-indicador__rotulo">Registros no histórico</p>
          <p className="portal-indicador__valor">{linhas.length}</p>
        </div>
      </div>
      <Cartao
        titulo="Histórico salarial"
        rotuloId="meus-dados-historico"
        acao={
          <span className="meus-dados__contagem">
            {plural(linhas.length, "registro", "registros")}
          </span>
        }
      >
        <ul className="portal-lista">
          {linhas.map((l) => (
            <li key={l.id} className="portal-lista__item">
              <div className="portal-lista__texto">
                <p className="portal-lista__titulo">
                  {l.cargo ?? "Salário"}{" "}
                  {l === atual ? (
                    <StatusBadge variant="success">Atual</StatusBadge>
                  ) : null}
                </p>
                <p className="portal-lista__sub">
                  {formatarDiaCivil(l.vigenciaInicio)} →{" "}
                  {l.vigenciaFim ? formatarDiaCivil(l.vigenciaFim) : "atual"} ·{" "}
                  {l.origem === "admissao"
                    ? "Salário inicial"
                    : "Alteração salarial"}
                </p>
              </div>
              <strong className="meus-dados__valor">
                {reais(l.salarioBruto)}
              </strong>
            </li>
          ))}
        </ul>
        <p className="portal-faixa">
          <IconeCadeado tamanho={16} />
          Só você e o RH veem estes valores.
        </p>
      </Cartao>
    </>
  );
}

function Dependentes({ dados }: { readonly dados: DadosDoPortal }) {
  return (
    <Cartao
      titulo="Dependentes"
      rotuloId="meus-dados-dependentes"
      acao={
        <span className="meus-dados__contagem">
          {plural(dados.dependentes.length, "dependente", "dependentes")}
        </span>
      }
    >
      {dados.dependentes.length === 0 ? (
        <div className="portal-vazio">
          <p className="portal-vazio__titulo">Nenhum dependente cadastrado</p>
          <p>Para incluir ou remover um dependente, fale com o RH.</p>
        </div>
      ) : (
        <>
          <ul className="portal-lista">
            {dados.dependentes.map((dep) => (
              <li key={dep.id} className="portal-lista__item">
                <span className="portal-avatar" aria-hidden="true">
                  {iniciais(dep.nome)}
                </span>
                <div className="portal-lista__texto">
                  <p className="portal-lista__titulo">{dep.nome}</p>
                  <p className="portal-lista__sub">
                    {[
                      ROTULO_DO_PARENTESCO[dep.parentesco] ?? dep.parentesco,
                      dep.dataNascimento
                        ? `nascimento em ${formatarDiaCivil(dep.dataNascimento)}`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
              </li>
            ))}
          </ul>
          <p className="portal-faixa">
            Os dependentes são usados nos benefícios. Para incluir ou remover,
            fale com o RH.
          </p>
        </>
      )}
    </Cartao>
  );
}

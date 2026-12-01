/**
 * T224 — Editar meus dados (D5, D8): a pessoa pede a mudança de contatos,
 * dados pessoais, endereço e contato de emergência; o RH aprova ou recusa.
 * Só os campos alterados vão no pedido. Com alteração não salva, a guarda
 * global de saída (T200) pergunta antes de sair.
 */
import { useEffect, useId, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { Button, FormField, StatusBadge } from "../../components";
import { ListaDeEscolha } from "../../ui";
import {
  ErroDoPortal,
  obterDados,
  pedirAlteracao,
  type CampoEditavel,
  type DadosDoPortal,
} from "../../api/portalClient";
import { useEdicaoEmAndamento } from "../../app/edicoesPendentes";
import {
  mascararCep,
  mascararTelefone,
  somenteDigitos,
} from "../../format/mascaras";
import { plural } from "../../format/plural";
import { IconeCadeado, IconeVoltar } from "../../ui/icones";
import {
  CabecalhoDaTela,
  Carregando,
  Cartao,
  FalhaAoCarregar,
  useCarga,
} from "./componentesDoPortal";
import { usePortal } from "./contextoDoPortal";
import { ListaDeMudancas } from "./MeusDadosPortal";
import {
  formatarTelefone,
  OPCOES_DE_ESTADO_CIVIL,
  OPCOES_DE_GENERO,
  UFS,
} from "./textosDoPortal";
import "./MeusDadosPortal.css";
import "./EditarMeusDadosPortal.css";

type Valores = Record<CampoEditavel, string>;

const ROTULOS: Record<CampoEditavel, string> = {
  emailPessoal: "E-mail pessoal",
  celular: "Celular",
  genero: "Gênero",
  estadoCivil: "Estado civil",
  contatoEmergenciaNome: "Nome do contato",
  contatoEmergenciaTelefone: "Telefone do contato",
  cep: "CEP",
  logradouro: "Logradouro",
  numero: "Número",
  complemento: "Complemento",
  bairro: "Bairro",
  cidade: "Cidade",
  estado: "UF",
};

const MOTIVO: Record<string, string> = {
  invalido: "Confira este campo.",
  longo_demais: "Texto longo demais.",
  nao_editavel: "Este campo só o RH altera.",
};

/** Os valores do cadastro como o formulário mostra (máscaras aplicadas). */
export function valoresIniciais(d: DadosDoPortal): Valores {
  const tel = (v: string | null) => (v ? formatarTelefone(v) : "");
  return {
    emailPessoal: d.contatos.emailPessoal ?? "",
    celular: tel(d.contatos.celular),
    genero: d.pessoais.genero ?? "",
    estadoCivil: d.pessoais.estadoCivil ?? "",
    contatoEmergenciaNome: d.emergencia.nome ?? "",
    contatoEmergenciaTelefone: tel(d.emergencia.telefone),
    cep: d.endereco?.cep ? mascararCep(d.endereco.cep) : "",
    logradouro: d.endereco?.logradouro ?? "",
    numero: d.endereco?.numero ?? "",
    complemento: d.endereco?.complemento ?? "",
    bairro: d.endereco?.bairro ?? "",
    cidade: d.endereco?.cidade ?? "",
    estado: d.endereco?.estado ?? "",
  };
}

/** Só o que mudou, na forma que o servidor confere (ele normaliza). */
export function mudancasDe(
  inicial: Valores,
  atual: Valores,
): Partial<Record<CampoEditavel, string | null>> {
  const m: Partial<Record<CampoEditavel, string | null>> = {};
  for (const campo of Object.keys(inicial) as CampoEditavel[]) {
    const a = atual[campo].trim();
    const i = inicial[campo].trim();
    const comparavel = (v: string) =>
      campo === "celular" ||
      campo === "contatoEmergenciaTelefone" ||
      campo === "cep"
        ? somenteDigitos(v)
        : v;
    if (comparavel(a) !== comparavel(i)) m[campo] = a === "" ? null : a;
  }
  return m;
}

export function EditarMeusDadosPortal() {
  const carga = useCarga(obterDados);
  return (
    <>
      {carga.estado === "falha" ? (
        <>
          <CabecalhoDaTela tela="editar-dados" />
          <FalhaAoCarregar onTentar={carga.recarregar} />
        </>
      ) : !carga.dados ? (
        <>
          <CabecalhoDaTela tela="editar-dados" />
          <Carregando />
        </>
      ) : (
        <Formulario dados={carga.dados} onMudou={carga.recarregar} />
      )}
    </>
  );
}

function Formulario({
  dados,
  onMudou,
}: {
  readonly dados: DadosDoPortal;
  readonly onMudou: () => void;
}) {
  const { perfil, navegar } = usePortal();
  const inicial = useMemo(() => valoresIniciais(dados), [dados]);
  const [valores, setValores] = useState<Valores>(inicial);
  const [enviando, setEnviando] = useState(false);
  const [erros, setErros] = useState<Partial<Record<string, string>>>({});
  const [aviso, setAviso] = useState<string | null>(null);
  const [enviado, setEnviado] = useState(false);
  const base = useId();

  useEffect(() => setValores(inicial), [inicial]);

  const mudancas = mudancasDe(inicial, valores);
  const quantas = Object.keys(mudancas).length;
  const pendente = !enviado && quantas > 0;
  const bloqueado = dados.pendente !== null;

  useEdicaoEmAndamento("Editar meus dados", {
    pendente,
    salvando: enviando,
  });

  const mudar = (campo: CampoEditavel, valor: string) => {
    setValores((v) => ({ ...v, [campo]: valor }));
    setErros((e) => {
      if (!(campo in e)) return e;
      const resto = { ...e };
      delete resto[campo];
      return resto;
    });
    setAviso(null);
  };

  async function enviar(evento: React.FormEvent) {
    evento.preventDefault();
    if (quantas === 0 || enviando || bloqueado) return;
    setEnviando(true);
    setAviso(null);
    try {
      await pedirAlteracao(mudancas);
      setEnviado(true);
      setAviso(null);
      // Pedido feito: nada fica pendente; volta a Meus dados.
      window.setTimeout(() => navegar("dados"), 0);
    } catch (e) {
      if (e instanceof ErroDoPortal && e.codigo === "dados_recusados") {
        const porCampo: Record<string, string> = {};
        for (const c of e.campos) {
          porCampo[c.campo] =
            c.campo === "emailPessoal" && c.motivo === "invalido"
              ? "Confira o e-mail. Ele não pode ser o de outra pessoa da empresa."
              : (MOTIVO[c.motivo] ?? "Confira este campo.");
        }
        setErros(porCampo);
        setAviso(
          e.campos.some((c) => c.motivo === "sem_alteracao")
            ? "Nada mudou em relação ao cadastro."
            : `Revise ${plural(e.campos.length, "campo", "campos")} marcado${e.campos.length === 1 ? "" : "s"}.`,
        );
      } else if (
        e instanceof ErroDoPortal &&
        e.codigo === "alteracao_pendente"
      ) {
        setAviso(
          "Você já tem um pedido aguardando o RH. Espere a resposta ou cancele o pedido em Meus dados.",
        );
        onMudou();
      } else {
        setAviso("Não foi possível enviar agora. Tente de novo.");
      }
    } finally {
      setEnviando(false);
    }
  }

  const campo = (
    nome: CampoEditavel,
    controle: (props: {
      id: string;
      ariaInvalid?: true;
      descritoPor?: string;
    }) => ReactNode,
    ajuda?: string,
  ) => {
    const id = `${base}-${nome}`;
    return (
      <FormField
        id={id}
        label={ROTULOS[nome]}
        {...(ajuda ? { help: ajuda } : {})}
        {...(erros[nome] ? { error: erros[nome] } : {})}
        disabled={bloqueado || enviando}
      >
        {(c) =>
          controle({
            id: c.id,
            ...(c["aria-invalid"] ? { ariaInvalid: true as const } : {}),
            ...(c["aria-describedby"]
              ? { descritoPor: c["aria-describedby"] }
              : {}),
          })
        }
      </FormField>
    );
  };

  const entrada = (
    nome: CampoEditavel,
    opcoes: {
      tipo?: string;
      modo?: "text" | "tel" | "numeric" | "email";
      auto?: string;
      mascara?: (v: string) => string;
      max?: number;
    } = {},
  ) =>
    campo(nome, (p) => (
      <input
        id={p.id}
        type={opcoes.tipo ?? "text"}
        inputMode={opcoes.modo}
        autoComplete={opcoes.auto ?? "off"}
        maxLength={opcoes.max}
        value={valores[nome]}
        disabled={bloqueado || enviando}
        aria-invalid={p.ariaInvalid}
        aria-describedby={p.descritoPor}
        onChange={(e) =>
          mudar(
            nome,
            opcoes.mascara ? opcoes.mascara(e.target.value) : e.target.value,
          )
        }
      />
    ));

  const lista = (
    nome: CampoEditavel,
    opcoes: { valor: string; rotulo: string }[],
    vazio: string,
  ) =>
    campo(nome, (p) => (
      <ListaDeEscolha
        id={p.id}
        opcoes={opcoes}
        valor={valores[nome]}
        vazio={vazio}
        disabled={bloqueado || enviando}
        aria-label={ROTULOS[nome]}
        {...(p.descritoPor ? { "aria-describedby": p.descritoPor } : {})}
        {...(p.ariaInvalid ? { "aria-invalid": true } : {})}
        onMudar={(v) => mudar(nome, v)}
      />
    ));

  return (
    <form className="editar-dados" onSubmit={(e) => void enviar(e)} noValidate>
      <button
        type="button"
        className="editar-dados__voltar"
        onClick={() => navegar("dados")}
      >
        <IconeVoltar tamanho={16} />
        Voltar para Meus dados
      </button>
      <CabecalhoDaTela
        tela="editar-dados"
        subtitulo={[perfil.nome, perfil.cargo].filter(Boolean).join(" · ")}
      />
      <p className="portal-faixa editar-dados__aviso">
        <IconeCadeado tamanho={16} />
        Cargo, contrato e documentos oficiais só o RH altera. O que você mudar
        aqui vai para o RH aprovar antes de entrar no cadastro.
      </p>

      {bloqueado && dados.pendente ? (
        <Cartao
          titulo="Você já tem um pedido aguardando o RH"
          rotuloId="editar-dados-pendente"
          className="editar-dados__pendente"
          acao={<StatusBadge variant="warning">Aguardando o RH</StatusBadge>}
        >
          <p className="meus-dados__nota">
            Para pedir outra mudança, espere a resposta ou cancele este pedido
            em Meus dados.
          </p>
          <ListaDeMudancas alteracao={dados.pendente} />
        </Cartao>
      ) : null}

      <Cartao titulo="Contato" rotuloId="editar-dados-contato">
        <div className="editar-dados__campos">
          {entrada("emailPessoal", {
            tipo: "email",
            modo: "email",
            auto: "email",
            max: 254,
          })}
          {entrada("celular", {
            tipo: "tel",
            modo: "tel",
            auto: "tel",
            mascara: mascararTelefone,
          })}
        </div>
      </Cartao>
      <Cartao titulo="Dados pessoais" rotuloId="editar-dados-pessoais">
        <div className="editar-dados__campos">
          {lista(
            "genero",
            OPCOES_DE_GENERO.map((o) => ({ ...o })),
            "Não informado",
          )}
          {lista(
            "estadoCivil",
            OPCOES_DE_ESTADO_CIVIL.map((v) => ({ valor: v, rotulo: v })),
            "Não informado",
          )}
        </div>
      </Cartao>
      <Cartao titulo="Endereço" rotuloId="editar-dados-endereco">
        <div className="editar-dados__campos">
          {entrada("cep", {
            modo: "numeric",
            auto: "postal-code",
            mascara: mascararCep,
          })}
          {entrada("logradouro", { auto: "address-line1", max: 200 })}
          {entrada("numero", { max: 20 })}
          {entrada("complemento", { auto: "address-line2", max: 120 })}
          {entrada("bairro", { max: 120 })}
          {entrada("cidade", { auto: "address-level2", max: 120 })}
          {lista(
            "estado",
            UFS.map((u) => ({ valor: u, rotulo: u })),
            "UF",
          )}
        </div>
      </Cartao>
      <Cartao titulo="Contato de emergência" rotuloId="editar-dados-emergencia">
        <div className="editar-dados__campos">
          {entrada("contatoEmergenciaNome", { max: 150 })}
          {entrada("contatoEmergenciaTelefone", {
            tipo: "tel",
            modo: "tel",
            mascara: mascararTelefone,
          })}
        </div>
      </Cartao>

      <div className="editar-dados__rodape">
        <p className="editar-dados__estado" role="status">
          {enviado
            ? "Pedido enviado ao RH."
            : aviso
              ? aviso
              : quantas > 0
                ? `• Você tem alterações não salvas (${plural(quantas, "campo", "campos")})`
                : "Nenhuma alteração"}
        </p>
        <div className="editar-dados__acoes">
          {quantas > 0 && !enviado ? (
            <Button
              type="button"
              variant="subtle"
              disabled={enviando}
              onClick={() => {
                setValores(inicial);
                setErros({});
                setAviso(null);
              }}
            >
              Descartar
            </Button>
          ) : (
            <Button
              type="button"
              variant="secondary"
              onClick={() => navegar("dados")}
            >
              Voltar
            </Button>
          )}
          <Button
            type="submit"
            disabled={quantas === 0 || enviando || bloqueado || enviado}
          >
            {enviando ? "Enviando…" : "Enviar para aprovação"}
          </Button>
        </div>
      </div>
    </form>
  );
}

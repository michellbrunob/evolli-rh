/**
 * T224 — Editar meus dados (D5, D8): a pessoa pede a mudança de contatos,
 * dados pessoais, endereço e contato de emergência; o RH aprova ou recusa.
 * Só os campos alterados vão no pedido. Com alteração não salva, a guarda
 * global de saída (T200) pergunta antes de sair.
 */
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Button, FormField, StatusBadge } from "../../components";
import { ListaDeEscolha } from "../../ui";
import { GarantirAvisos, useAvisar } from "../../ui/avisos";
import {
  consultarCep,
  ErroDoPortal,
  obterDados,
  pedirAlteracao,
  type CampoEditavel,
  type DadosDoPortal,
} from "../../api/portalClient";
import { enviarFotoPropria, removerFotoPropria } from "../../api/usersClient";
import { useEdicaoEmAndamento } from "../../app/edicoesPendentes";
import {
  mascararCep,
  mascararTelefone,
  somenteDigitos,
} from "../../format/mascaras";
import { plural } from "../../format/plural";
import type { IconeDoEcossistema } from "../../ui/icones";
import {
  IconeCadeado,
  IconeCasa,
  IconeEmail,
  IconeFormacao,
  IconePerfil,
  IconeTelefone,
  IconeVoltar,
} from "../../ui/icones";
import {
  CabecalhoDaTela,
  Carregando,
  Cartao,
  FalhaAoCarregar,
  useCarga,
} from "./componentesDoPortal";
import { iniciais, usePortal } from "./contextoDoPortal";
import { useFotoDaConta, type FotoDaConta } from "./fotoDaConta";
import { ListaDeMudancas } from "./MeusDadosPortal";
import {
  consumirSecaoPedida,
  pedirAbaDeMeusDados,
  type SecaoDaEdicao,
} from "./navegacaoDeMeusDados";
import {
  formatarTelefone,
  OPCOES_DE_ESTADO_CIVIL,
  OPCOES_DE_GENERO,
  UFS,
} from "./textosDoPortal";
import "./MeusDadosPortal.css";
import "./EditarMeusDadosPortal.css";

type Valores = Record<CampoEditavel, string>;

/**
 * As 4 seções da edição (navegação lateral) e os campos de cada uma. Foto e
 * contato ficam em "Dados pessoais" (P-17).
 */
export const SECOES: readonly {
  id: SecaoDaEdicao;
  rotulo: string;
  icone: IconeDoEcossistema;
  campos: readonly CampoEditavel[];
}[] = [
  {
    id: "pessoais",
    rotulo: "Dados pessoais",
    icone: IconePerfil,
    campos: ["emailPessoal", "celular", "genero", "estadoCivil"],
  },
  {
    id: "endereco",
    rotulo: "Endereço",
    icone: IconeCasa,
    campos: [
      "cep",
      "logradouro",
      "numero",
      "complemento",
      "bairro",
      "cidade",
      "estado",
    ],
  },
  {
    id: "emergencia",
    rotulo: "Contato de emergência",
    icone: IconeTelefone,
    campos: ["contatoEmergenciaNome", "contatoEmergenciaTelefone"],
  },
  {
    id: "formacao",
    rotulo: "Formação",
    icone: IconeFormacao,
    campos: [],
  },
];

/** A seção que mostra o pedido: foto e contato moram em "Dados pessoais". */
function secaoQueMostra(secao: SecaoDaEdicao): SecaoDaEdicao {
  return secao === "foto" || secao === "contato" ? "pessoais" : secao;
}

/** O id do título (h2) de cada seção: âncora da navegação lateral. */
export function tituloDaSecao(secao: SecaoDaEdicao): string {
  return `editar-dados-${secaoQueMostra(secao)}`;
}

/** Mensagem da busca de CEP que falhou. */
/** A sigla da UF devolvida pelo CEP, se for uma das 27. */
export function ufDoCep(e: {
  uf?: string | null;
  estado?: string | null;
}): string | null {
  for (const v of [e.uf, e.estado]) {
    const sigla = (v ?? "").trim().toUpperCase();
    if ((UFS as readonly string[]).includes(sigla)) return sigla;
  }
  return null;
}

export function mensagemDaBuscaDeCep(erro: unknown): string {
  if (erro instanceof ErroDoPortal && erro.status === 404) {
    return "CEP não encontrado. Confira o número ou preencha o endereço à mão.";
  }
  if (erro instanceof ErroDoPortal && erro.status === 429) {
    return "Muitas buscas seguidas. Preencha o endereço à mão.";
  }
  return "Busca indisponível, preencha à mão.";
}

const ROTULOS: Record<CampoEditavel, string> = {
  emailPessoal: "E-mail pessoal",
  celular: "Telefone pessoal",
  genero: "Gênero",
  estadoCivil: "Estado civil",
  contatoEmergenciaNome: "Nome",
  contatoEmergenciaTelefone: "Telefone",
  cep: "CEP",
  logradouro: "Rua",
  numero: "Número",
  complemento: "Complemento",
  bairro: "Bairro",
  cidade: "Cidade",
  estado: "Estado",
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
  // T247 (AJ-24): a tela montada sozinha (testes) ganha o próprio provedor.
  return (
    <GarantirAvisos>
      <EditarMeusDadosPortalInterno />
    </GarantirAvisos>
  );
}

function EditarMeusDadosPortalInterno() {
  // Os dados e a foto da conta saem juntos (sem cascata).
  const carga = useCarga(obterDados);
  const foto = useFotoDaConta();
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
        <Formulario
          dados={carga.dados}
          foto={foto}
          onMudou={carga.recarregar}
        />
      )}
    </>
  );
}

function Formulario({
  dados,
  foto,
  onMudou,
}: {
  readonly dados: DadosDoPortal;
  readonly foto: FotoDaConta;
  readonly onMudou: () => void;
}) {
  const { perfil, navegar } = usePortal();
  const inicial = useMemo(() => valoresIniciais(dados), [dados]);
  const [valores, setValores] = useState<Valores>(inicial);
  const [enviando, setEnviando] = useState(false);
  const [erros, setErros] = useState<Partial<Record<string, string>>>({});
  const [aviso, setAviso] = useState<string | null>(null);
  const [enviado, setEnviado] = useState(false);
  const avisar = useAvisar();
  const base = useId();
  const [buscaDoCep, setBuscaDoCep] = useState<{
    texto: string;
    erro: boolean;
    /** R-153 — o selo no campo: encontrado ou não encontrado. */
    selo?: "encontrado" | "nao_encontrado";
  } | null>(null);
  const cepBuscado = useRef<string>(somenteDigitos(inicial.cep));

  // Só quando o cadastro é relido: na montagem os valores já são os iniciais,
  // e repor aqui apagaria o que a pessoa digitou assim que a tela apareceu.
  const inicialAplicado = useRef(inicial);
  useEffect(() => {
    if (inicialAplicado.current === inicial) return;
    inicialAplicado.current = inicial;
    setValores(inicial);
  }, [inicial]);

  // A seção pedida por "Seu cadastro" (Meus dados) recebe o foco.
  useEffect(() => {
    const pedida = consumirSecaoPedida();
    if (pedida) window.setTimeout(() => irParaSecao(pedida), 0);
  }, []);

  // CEP completo (8 dígitos, diferente do último buscado): completa o resto.
  const cepDigitos = somenteDigitos(valores.cep);
  useEffect(() => {
    // CEP mudou para algo incompleto: o selo de antes não vale mais.
    if (cepDigitos.length !== 8) {
      setBuscaDoCep((b) => (b?.selo ? null : b));
      cepBuscado.current = "";
      return;
    }
    if (cepDigitos === cepBuscado.current) return;
    let vivo = true;
    const temporizador = window.setTimeout(() => {
      cepBuscado.current = cepDigitos;
      setBuscaDoCep({ texto: "Buscando o endereço…", erro: false });
      consultarCep(cepDigitos).then(
        (e) => {
          if (!vivo) return;
          setValores((v) => ({
            ...v,
            ...(e.logradouro ? { logradouro: e.logradouro } : {}),
            ...(e.bairro ? { bairro: e.bairro } : {}),
            ...(e.cidade ? { cidade: e.cidade } : {}),
            // A UF vai como sigla ("SP"), a mesma da lista.
            ...(ufDoCep(e) ? { estado: ufDoCep(e)! } : {}),
          }));
          setBuscaDoCep({
            texto: "Endereço preenchido pelo CEP. Confira e informe o número.",
            erro: false,
            selo: "encontrado",
          });
        },
        (x) => {
          if (vivo)
            setBuscaDoCep({
              texto: mensagemDaBuscaDeCep(x),
              erro: true,
              ...(x instanceof ErroDoPortal && x.status === 404
                ? { selo: "nao_encontrado" as const }
                : {}),
            });
        },
      );
    }, 400);
    return () => {
      vivo = false;
      window.clearTimeout(temporizador);
    };
  }, [cepDigitos]);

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
      // T247 (AJ-24): êxito no aviso flutuante (sobrevive à volta a Meus
      // dados).
      avisar("Pedido enviado ao RH.");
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
      /** Ao sair do campo (ex.: CEP incompleto). */
      aoSair?: () => void;
      /** Selo ao lado do campo (ex.: "Encontrado"). */
      selo?: ReactNode;
      placeholder?: string;
      /** Ícone dentro do campo, à esquerda (e-mail, telefone). */
      icone?: ReactNode;
    } = {},
    ajuda?: string,
  ) =>
    campo(
      nome,
      (p) => {
        const caixa = (
          <input
            id={p.id}
            type={opcoes.tipo ?? "text"}
            inputMode={opcoes.modo}
            autoComplete={opcoes.auto ?? "off"}
            maxLength={opcoes.max}
            placeholder={opcoes.placeholder}
            value={valores[nome]}
            disabled={bloqueado || enviando}
            aria-invalid={p.ariaInvalid}
            aria-describedby={p.descritoPor}
            onBlur={opcoes.aoSair}
            onChange={(e) =>
              mudar(
                nome,
                opcoes.mascara
                  ? opcoes.mascara(e.target.value)
                  : e.target.value,
              )
            }
          />
        );
        if (opcoes.icone) {
          return (
            <span className="editar-dados__com-icone">
              <span className="editar-dados__icone-do-campo" aria-hidden="true">
                {opcoes.icone}
              </span>
              {caixa}
            </span>
          );
        }
        return opcoes.selo ? (
          <span className="editar-dados__com-selo">
            {caixa}
            {opcoes.selo}
          </span>
        ) : (
          caixa
        );
      },
      ajuda,
    );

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

  const alteradas = new Set(
    SECOES.filter((s) => s.campos.some((c) => c in mudancas)).map((s) => s.id),
  );

  // Scroll-spy: a seção que está na tela fica marcada na navegação.
  const [ativa, setAtiva] = useState<SecaoDaEdicao>("pessoais");
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const visiveis = new Set<SecaoDaEdicao>();
    const secaoDe = new Map<Element, SecaoDaEdicao>();
    for (const s of SECOES) {
      const el = document
        .getElementById(tituloDaSecao(s.id))
        ?.closest("section");
      if (el) secaoDe.set(el, s.id);
    }
    const observador = new IntersectionObserver(
      (entradas) => {
        for (const e of entradas) {
          const id = secaoDe.get(e.target);
          if (!id) continue;
          if (e.isIntersecting) visiveis.add(id);
          else visiveis.delete(id);
        }
        // No topo da página, a primeira seção; senão, a primeira na faixa.
        const primeira =
          window.scrollY <= 0
            ? SECOES[0]
            : SECOES.find((s) => visiveis.has(s.id));
        if (primeira) setAtiva(primeira.id);
      },
      // Conta a faixa logo abaixo do topo fixo.
      { rootMargin: "-80px 0px -55% 0px" },
    );
    for (const el of secaoDe.keys()) observador.observe(el);
    return () => observador.disconnect();
  }, []);
  const irPara = (secao: SecaoDaEdicao) => {
    setAtiva(secaoQueMostra(secao));
    irParaSecao(secao);
  };

  /** Dois campos numa linha, com o título da linha à esquerda (P-18). */
  const par = (
    titulo: string,
    campos: ReactNode,
    jeito: "metades" | "largo-estreito" = "metades",
  ) => (
    <div className="editar-dados__linha">
      <div className="editar-dados__linha-rotulo">
        <span className="editar-dados__linha-titulo">{titulo}</span>
      </div>
      <div
        className={`editar-dados__linha-campos editar-dados__linha-campos--${jeito}`}
      >
        {campos}
      </div>
    </div>
  );

  /** Seção plana: título, ajuda e linhas separadas por filete (P-17). */
  const secao = (
    id: SecaoDaEdicao,
    titulo: string,
    ajuda: string | null,
    conteudo: ReactNode,
  ) => (
    <section
      className="editar-dados__secao"
      aria-labelledby={tituloDaSecao(id)}
    >
      <h2 id={tituloDaSecao(id)} className="editar-dados__secao-titulo">
        {titulo}
      </h2>
      {ajuda ? <p className="editar-dados__secao-ajuda">{ajuda}</p> : null}
      {conteudo}
    </section>
  );

  return (
    <form className="editar-dados" onSubmit={(e) => void enviar(e)} noValidate>
      <div className="editar-dados__topo">
        <button
          type="button"
          className="editar-dados__voltar"
          aria-label="Voltar para Meus dados"
          title="Voltar para Meus dados"
          onClick={() => navegar("dados")}
        >
          <IconeVoltar tamanho={18} />
        </button>
        {foto.url ? (
          <img className="editar-dados__avatar" src={foto.url} alt="" />
        ) : (
          <span className="editar-dados__avatar" aria-hidden="true">
            {iniciais(perfil.nome)}
          </span>
        )}
        <CabecalhoDaTela
          tela="editar-dados"
          subtitulo={[perfil.nome, perfil.cargo].filter(Boolean).join(" · ")}
          acoes={
            <p className="portal-faixa editar-dados__aviso">
              <IconeCadeado tamanho={16} />
              Cargo, contrato e documentos oficiais só o RH altera. O que você
              mudar aqui vai para o RH aprovar.
            </p>
          }
        />
      </div>

      <div className="editar-dados__corpo">
        <nav className="editar-dados__nav" aria-label="Seções da edição">
          <ul>
            {SECOES.map((s) => {
              const Icone = s.icone;
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    className="editar-dados__nav-item"
                    aria-current={ativa === s.id ? "true" : undefined}
                    onClick={() => irPara(s.id)}
                  >
                    <Icone tamanho={18} />
                    <span className="editar-dados__nav-rotulo">{s.rotulo}</span>
                    {alteradas.has(s.id) ? (
                      <span className="editar-dados__ponto">
                        <span className="portal-so-leitor">(alterada)</span>
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="editar-dados__secoes">
          {bloqueado && dados.pendente ? (
            <Cartao
              titulo="Você já tem um pedido aguardando o RH"
              rotuloId="editar-dados-pendente"
              className="editar-dados__pendente"
              acao={
                <StatusBadge variant="warning">Aguardando o RH</StatusBadge>
              }
            >
              <p className="meus-dados__nota">
                Para pedir outra mudança, espere a resposta ou cancele este
                pedido em Meus dados.
              </p>
              <ListaDeMudancas alteracao={dados.pendente} />
            </Cartao>
          ) : null}

          {secao(
            "pessoais",
            "Dados pessoais",
            "Como a empresa fala com você fora do trabalho.",
            <div className="editar-dados__campos">
              <LinhaDaFoto foto={foto} />
              {entrada(
                "emailPessoal",
                {
                  tipo: "email",
                  modo: "email",
                  auto: "email",
                  max: 254,
                  placeholder: "nome@exemplo.com",
                  icone: <IconeEmail tamanho={18} />,
                },
                "Diferente do e-mail da empresa.",
              )}
              {entrada(
                "celular",
                {
                  tipo: "tel",
                  modo: "tel",
                  auto: "tel",
                  mascara: mascararTelefone,
                  placeholder: "(00) 00000-0000",
                  icone: <IconeTelefone tamanho={18} />,
                },
                "Com DDD.",
              )}
              {par(
                "Gênero e estado civil",
                <>
                  {lista(
                    "genero",
                    OPCOES_DE_GENERO.map((o) => ({ ...o })),
                    "Não informado",
                  )}
                  {lista(
                    "estadoCivil",
                    OPCOES_DE_ESTADO_CIVIL.map((v) => ({
                      valor: v,
                      rotulo: v,
                    })),
                    "Não informado",
                  )}
                </>,
              )}
            </div>,
          )}
          {secao(
            "endereco",
            "Endereço",
            null,
            <>
              <div className="editar-dados__campos">
                {entrada(
                  "cep",
                  {
                    modo: "numeric",
                    auto: "postal-code",
                    mascara: mascararCep,
                    placeholder: "00000-000",
                    // R-153 — incompleto ao sair do campo: o CEP tem 8 números.
                    aoSair: () => {
                      const n = somenteDigitos(valores.cep).length;
                      setErros((e) => ({
                        ...e,
                        cep:
                          n > 0 && n < 8 ? "O CEP tem 8 números." : undefined,
                      }));
                    },
                    // Sempre o mesmo invólucro: o campo não é recriado quando
                    // o selo aparece ou some.
                    selo: (
                      <>
                        {buscaDoCep?.selo === "encontrado" ? (
                          <StatusBadge variant="success">
                            Encontrado
                          </StatusBadge>
                        ) : buscaDoCep?.selo === "nao_encontrado" ? (
                          <StatusBadge variant="warning">
                            Não encontrado
                          </StatusBadge>
                        ) : null}
                      </>
                    ),
                  },
                  "Digite o CEP e completamos o resto para você.",
                )}
                {par(
                  "Rua e número",
                  <>
                    {entrada("logradouro", {
                      auto: "address-line1",
                      max: 200,
                      placeholder: "Rua, avenida…",
                    })}
                    {entrada("numero", { max: 20, placeholder: "Nº" })}
                  </>,
                  "largo-estreito",
                )}
                {par(
                  "Complemento e bairro",
                  <>
                    {entrada("complemento", {
                      auto: "address-line2",
                      max: 120,
                      placeholder: "Apto, bloco…",
                    })}
                    {entrada("bairro", { max: 120 })}
                  </>,
                )}
                {par(
                  "Cidade e estado",
                  <>
                    {entrada("cidade", { auto: "address-level2", max: 120 })}
                    {lista(
                      "estado",
                      UFS.map((u) => ({ valor: u, rotulo: u })),
                      "UF",
                    )}
                  </>,
                  "largo-estreito",
                )}
              </div>
              {buscaDoCep ? (
                <p
                  className={
                    buscaDoCep.erro
                      ? "editar-dados__cep editar-dados__cep--erro"
                      : "editar-dados__cep"
                  }
                  role="status"
                >
                  {buscaDoCep.texto}
                </p>
              ) : null}
            </>,
          )}
          {secao(
            "emergencia",
            "Contato de emergência",
            "Quem avisar se algo acontecer com você no trabalho.",
            <div className="editar-dados__campos">
              {entrada("contatoEmergenciaNome", {
                max: 150,
                placeholder: "Nome completo",
              })}
              {entrada(
                "contatoEmergenciaTelefone",
                {
                  tipo: "tel",
                  modo: "tel",
                  mascara: mascararTelefone,
                  placeholder: "(00) 00000-0000",
                  icone: <IconeTelefone tamanho={18} />,
                },
                "Com DDD.",
              )}
            </div>,
          )}
          {secao(
            "formacao",
            "Formação",
            `${plural(
              dados.formacoes.length,
              "formação no cadastro",
              "formações no cadastro",
            )}. Uma formação nova vai ao RH com o certificado, se você tiver.`,
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                pedirAbaDeMeusDados("formacao", true);
                navegar("dados");
              }}
            >
              Adicionar formação
            </Button>,
          )}
        </div>
      </div>

      <div className="editar-dados__rodape">
        <p className="editar-dados__estado" role="status">
          {enviado
            ? ""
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
            aria-busy={enviando}
          >
            {enviando ? "Enviando…" : "Enviar para aprovação"}
          </Button>
        </div>
      </div>
    </form>
  );
}

/** Rola até a seção e leva o foco ao título dela. */
function irParaSecao(secao: SecaoDaEdicao): void {
  const titulo = document.getElementById(tituloDaSecao(secao));
  titulo?.closest("section")?.scrollIntoView?.({
    block: "start",
    behavior: "smooth",
  });
  if (titulo) {
    titulo.setAttribute("tabindex", "-1");
    titulo.focus({ preventScroll: true });
  }
}

const FOTO_LIMITE_BYTES = 5 * 1024 * 1024;

/** Confere a foto escolhida antes de enviar (o servidor confere de novo). */
export function conferirFoto(arquivo: File): string | null {
  if (!["image/png", "image/jpeg"].includes(arquivo.type)) {
    return "Escolha uma imagem PNG ou JPG.";
  }
  if (arquivo.size > FOTO_LIMITE_BYTES) return "A foto pode ter até 5 MB.";
  return null;
}

/**
 * Foto de perfil: a foto da própria conta (T208). Muda na hora, sem passar
 * pelo RH — esse cadastro não tem aprovação.
 */
function LinhaDaFoto({ foto }: { readonly foto: FotoDaConta }) {
  const { perfil } = usePortal();
  const entrada = useRef<HTMLInputElement | null>(null);
  const [ocupado, setOcupado] = useState(false);
  // Só as falhas; o êxito vai ao aviso flutuante.
  const [falha, setFalha] = useState<string | null>(null);
  const avisar = useAvisar();
  const idAjuda = useId();

  async function trocar(arquivo: File) {
    const problema = conferirFoto(arquivo);
    if (problema) {
      setFalha(problema);
      return;
    }
    setOcupado(true);
    setFalha(null);
    try {
      await enviarFotoPropria(arquivo, foto.perfilAtualizadoEm);
      foto.recarregar();
      // T247 (AJ-24): êxito no aviso flutuante.
      avisar("Foto atualizada.");
    } catch {
      setFalha("Não foi possível trocar a foto. Tente outra imagem.");
    } finally {
      setOcupado(false);
      if (entrada.current) entrada.current.value = "";
    }
  }

  async function remover() {
    setOcupado(true);
    setFalha(null);
    try {
      await removerFotoPropria(foto.perfilAtualizadoEm);
      foto.recarregar();
      // T247 (AJ-24): êxito no aviso flutuante.
      avisar("Foto removida.");
    } catch {
      setFalha("Não foi possível remover a foto agora.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className="editar-dados__linha editar-dados__linha--foto">
      <div className="editar-dados__linha-rotulo">
        <span className="editar-dados__linha-titulo">Foto</span>
        <span id={idAjuda} className="editar-dados__linha-ajuda">
          Aparece no seu perfil do Portal. PNG ou JPG, até 5 MB; muda na hora,
          sem passar pelo RH.
        </span>
      </div>
      <div className="editar-dados__foto">
        {foto.url ? (
          <img className="editar-dados__foto-imagem" src={foto.url} alt="" />
        ) : (
          <span className="editar-dados__foto-imagem" aria-hidden="true">
            {iniciais(perfil.nome)}
          </span>
        )}
        <div className="editar-dados__foto-acoes">
          <input
            ref={entrada}
            type="file"
            accept="image/png,image/jpeg"
            className="portal-so-leitor"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void trocar(f);
            }}
          />
          <Button
            type="button"
            variant="secondary"
            disabled={ocupado}
            aria-describedby={idAjuda}
            onClick={() => entrada.current?.click()}
          >
            Trocar foto
          </Button>
          {foto.url ? (
            <Button
              type="button"
              variant="subtle"
              disabled={ocupado}
              onClick={() => void remover()}
            >
              Remover
            </Button>
          ) : null}
        </div>
        {falha ? (
          <p className="editar-dados__cep editar-dados__cep--erro" role="alert">
            {falha}
          </p>
        ) : null}
      </div>
    </div>
  );
}

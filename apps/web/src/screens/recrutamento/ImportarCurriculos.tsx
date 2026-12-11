/**
 * T231 — R-26 e o cadastro pelo RH (D-36..D-39). Importar currículos: até 50
 * arquivos por vez (10 MB cada); para cada um o RH informa nome e e-mail
 * (os outros dados são opcionais) e confirma a base do consentimento. A
 * conferência separa Prontos, Já no banco e Com problema; a importação manda
 * um arquivo de cada vez (antivírus no servidor) e mostra o resultado de
 * cada um. Aberta pela vaga, a pessoa entra também em Inscritos.
 *
 * T232 — o fluxo da referência em três etapas (Escolher arquivos →
 * Preencher dados → Conferir), sem leitura automática: a área de arrastar e
 * soltar, os arquivos de fora ficam na lista com o motivo, a conferência com
 * o resumo (prontos, já no banco, com problema), filtros e busca, "Corrigir"
 * e "Descartar" (com desfazer) e o rodapé fixo com a ação. A janela
 * "Cadastrar pessoa" (com currículo e vaga opcionais) fica aqui também.
 */
import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { CampoMascarado, FormActions, StatusBadge } from "../../components";
import { Button, Dialog, IconButton, ListaDeEscolha, Sheet } from "../../ui";
import {
  IconeAdicionarPessoa,
  IconeAviso,
  IconeBuscar,
  IconeDocumento,
  IconeEditar,
  IconeEnviarArquivo,
  IconeFechar,
  IconeInformacao,
  IconeNaoEnviado,
  IconeRemover,
  IconeRepetir,
  IconeVisto,
} from "../../ui/icones";
import { useEdicaoEmAndamento } from "../../app/edicoesPendentes";
import { useGuardaDeSaida } from "../../app/guardaDeSaida";
import {
  ErroDoRecrutamento,
  type CampoRecusado,
  type ClienteDoRecrutamento,
  type Experiencia,
  type PessoaDoRh,
  type SituacaoDaConferencia,
} from "../../api/recrutamentoClient";
import { plural } from "../../format/plural";
import { useAvisar } from "../pesquisas/avisos";
import {
  EXPERIENCIAS,
  mascararCpf,
  tamanhoLegivel,
  telefoneNoCampo,
  UFS,
} from "./regrasDoRecrutamento";
import {
  RECRUTAMENTO_TITULO_ID,
  type RotaDeRecrutamento,
} from "./rotasDeRecrutamento";
import "./RecrutamentoBanco.css";

export const LIMITE_DE_ARQUIVOS = 50;
export const LIMITE_DO_ARQUIVO = 10 * 1024 * 1024;
const ACEITOS = ".pdf,.doc,.docx,.png,.jpg,.jpeg,.webp,.heic";
const EXTENSOES = ["pdf", "doc", "docx", "png", "jpg", "jpeg", "webp", "heic"];
/** Quantos arquivos a lista da etapa 1 mostra antes do "+ N arquivos". */
const VISIVEIS = 6;

/** Palavras do nome do arquivo que não fazem parte do nome da pessoa. */
const PALAVRAS_DO_ARQUIVO = new Set([
  "cv",
  "curriculo",
  "currículo",
  "curriculum",
  "resume",
  "vitae",
  "novo",
  "atualizado",
  "final",
]);

/** D-36: o nome sugerido pelo nome do arquivo (o RH confere). */
export function nomeSugerido(arquivo: string): {
  nome: string;
  sobrenome: string;
} {
  const base = arquivo.includes(".")
    ? arquivo.slice(0, arquivo.lastIndexOf("."))
    : arquivo;
  const palavras = base
    .split(/[\s._-]+/)
    .filter((p) => p && !/\d/.test(p))
    .filter((p) => !PALAVRAS_DO_ARQUIVO.has(p.toLowerCase()))
    .map((p) =>
      /^(de|da|do|dos|das|e)$/i.test(p)
        ? p.toLowerCase()
        : p.charAt(0).toUpperCase() + p.slice(1).toLowerCase(),
    );
  return {
    nome: palavras[0] ?? "",
    sobrenome: palavras.slice(1).join(" "),
  };
}

/** Os dados que o RH digita para cada pessoa. */
export interface DadosDigitados {
  nome: string;
  sobrenome: string;
  email: string;
  cpf: string;
  telefone: string;
  cidade: string;
  uf: string;
  cargoDesejado: string;
  experiencia: Experiencia | "";
}

export const DADOS_VAZIOS: DadosDigitados = {
  nome: "",
  sobrenome: "",
  email: "",
  cpf: "",
  telefone: "",
  cidade: "",
  uf: "",
  cargoDesejado: "",
  experiencia: "",
};

/** O que vai ao servidor: só o preenchido; o CPF só com os dígitos. */
export function pessoaDoRh(
  d: DadosDigitados,
  consentimento: boolean,
): PessoaDoRh {
  const p: PessoaDoRh = {
    nome: d.nome.trim(),
    email: d.email.trim(),
    consentimento,
  };
  const cpf = d.cpf.replace(/\D/g, "");
  if (d.sobrenome.trim()) p.sobrenome = d.sobrenome.trim();
  if (cpf) p.cpf = cpf;
  if (d.telefone.trim()) p.telefone = d.telefone.trim();
  if (d.cidade.trim()) p.cidade = d.cidade.trim();
  if (d.uf) p.uf = d.uf;
  if (d.cargoDesejado.trim()) p.cargoDesejado = d.cargoDesejado.trim();
  if (d.experiencia) p.experiencia = d.experiencia;
  return p;
}

/** Recusa o arquivo antes de enviar (extensão e tamanho); `null` = aceito. */
export function problemaDoArquivo(
  nome: string,
  tamanho: number,
): string | null {
  const ext = nome.includes(".")
    ? (nome.split(".").pop() ?? "").toLowerCase()
    : "";
  if (!EXTENSOES.includes(ext)) return "Formato não aceito.";
  if (tamanho > LIMITE_DO_ARQUIVO) return "Passa de 10 MB.";
  if (tamanho === 0) return "O arquivo está vazio.";
  return null;
}

/** Um arquivo escolhido na etapa 1 (`fora`: o motivo de ficar de fora). */
export interface ArquivoEscolhido {
  readonly chave: number;
  readonly arquivo: File;
  readonly fora: string | null;
}

/**
 * T232 — R-26: junta os arquivos novos aos já escolhidos. Cada um entra na
 * lista; o de formato ou tamanho errado, o repetido (mesmo nome e tamanho)
 * e o que passa de 50 ficam com o motivo e não serão importados.
 */
export function escolherArquivos(
  novos: readonly File[],
  existentes: readonly ArquivoEscolhido[],
  proximaChave: () => number,
): ArquivoEscolhido[] {
  const vistos = new Set(
    existentes.map((e) => `${e.arquivo.name}|${e.arquivo.size}`),
  );
  let aceitos = existentes.filter((e) => !e.fora).length;
  const r: ArquivoEscolhido[] = [...existentes];
  for (const arquivo of novos) {
    const chave = `${arquivo.name}|${arquivo.size}`;
    let fora: string | null = vistos.has(chave)
      ? "Arquivo repetido na lista."
      : problemaDoArquivo(arquivo.name, arquivo.size);
    if (!fora && aceitos >= LIMITE_DE_ARQUIVOS)
      fora = `Passa de ${LIMITE_DE_ARQUIVOS} arquivos por vez.`;
    vistos.add(chave);
    if (!fora) aceitos++;
    r.push({ chave: proximaChave(), arquivo, fora });
  }
  return r;
}

const MOTIVO_DO_CAMPO: Readonly<Record<string, string>> = {
  obrigatorio: "Preencha este campo.",
  curto: "Muito curto.",
  longo: "Passou do tamanho máximo.",
  invalido: "Confira o valor.",
  incompleto: "Está incompleto.",
  repetido: "Repetido em outro arquivo deste lote.",
  em_uso: "Já é de outra pessoa do banco de talentos.",
};

export function textoDoMotivo(motivo: string): string {
  return MOTIVO_DO_CAMPO[motivo] ?? "Confira o valor.";
}

const NOME_DO_CAMPO: Readonly<Record<string, string>> = {
  nome: "nome",
  sobrenome: "sobrenome",
  email: "e-mail",
  cpf: "CPF",
  telefone: "telefone",
  cidade: "cidade",
  uf: "UF",
  cargoDesejado: "cargo",
  experiencia: "experiência",
};

/** T232 — o selo do problema na conferência ("Sem e-mail", "CPF inválido"…). */
export function rotuloDoProblema(e: CampoRecusado): string {
  const campo = NOME_DO_CAMPO[e.campo] ?? e.campo;
  if (e.motivo === "obrigatorio") return `Sem ${campo}`;
  if (e.motivo === "repetido")
    return `${campo.charAt(0).toUpperCase()}${campo.slice(1)} repetido no lote`;
  if (e.motivo === "em_uso")
    return `${campo.charAt(0).toUpperCase()}${campo.slice(1)} de outra pessoa`;
  if (e.motivo === "longo")
    return `${campo.charAt(0).toUpperCase()}${campo.slice(1)} muito longo`;
  return `${campo.charAt(0).toUpperCase()}${campo.slice(1)} inválido`;
}

/** T232 — o que falta da pessoa ("a@x.com · sem CPF · sem telefone"). */
export function resumoDaPessoa(d: DadosDigitados): string {
  return [
    d.email.trim() || "sem e-mail",
    d.cpf.replace(/\D/g, "").length === 11 ? null : "sem CPF",
    d.telefone.trim() ? null : "sem telefone",
  ]
    .filter(Boolean)
    .join(" · ");
}

type Resultado =
  | { tipo: "ok"; jaNoBanco: boolean; emVerificacao: boolean }
  | { tipo: "falha"; texto: string };

interface Item {
  readonly chave: number;
  readonly arquivo: File;
  dados: DadosDigitados;
  situacao: SituacaoDaConferencia | null;
  erros: readonly CampoRecusado[];
  resultado: Resultado | null;
}

/** O resumo do lote importado ("3 currículos importados · 1 falhou"). */
export function resumoDaImportacao(
  resultados: readonly (Resultado | null)[],
): string {
  const ok = resultados.filter((r) => r?.tipo === "ok").length;
  const falhas = resultados.filter((r) => r?.tipo === "falha").length;
  const partes = [
    ok === 0
      ? "Nenhum currículo importado"
      : plural(ok, "currículo importado", "currículos importados"),
  ];
  if (falhas > 0) partes.push(plural(falhas, "falhou", "falharam"));
  return partes.join(" · ");
}

/** T232 — o aviso do fim do "Salvar no banco" ("2 pessoas salvas…"). */
export function avisoDoSalvamento(resultados: readonly Resultado[]): {
  titulo: string;
  texto: string;
} {
  const novas = resultados.filter(
    (r) => r.tipo === "ok" && !r.jaNoBanco,
  ).length;
  const jaEstavam = resultados.filter(
    (r) => r.tipo === "ok" && r.jaNoBanco,
  ).length;
  const falhas = resultados.filter((r) => r.tipo === "falha").length;
  return {
    titulo: `${plural(novas + jaEstavam, "pessoa salva", "pessoas salvas")} no banco`,
    texto: [
      novas ? plural(novas, "nova", "novas") : null,
      jaEstavam
        ? `${plural(jaEstavam, "já estava", "já estavam")} no banco`
        : null,
      falhas
        ? `${falhas} não ${falhas === 1 ? "salvou" : "salvaram"}; tente de novo`
        : null,
    ]
      .filter(Boolean)
      .join(" · "),
  };
}

/** O filtro da lista da conferência. */
export type FiltroDaConferencia =
  "com_problema" | "ja_no_banco" | "pronto" | "todos";

/** T232 — R-26: o grupo de cada arquivo na conferência (falha de envio = problema). */
export function grupoDaConferencia(i: {
  situacao: SituacaoDaConferencia | null;
  resultado: Resultado | null;
}): SituacaoDaConferencia {
  if (i.resultado?.tipo === "falha") return "com_problema";
  return i.situacao ?? "com_problema";
}

/** T232 — R-26: filtro e busca (nome ou nome do arquivo, sem acento). */
export function filtrarConferencia<
  T extends {
    arquivo: { name: string };
    dados: { nome: string; sobrenome: string };
    situacao: SituacaoDaConferencia | null;
    resultado: Resultado | null;
  },
>(itens: readonly T[], filtro: FiltroDaConferencia, busca: string): T[] {
  const termo = semAcentoSimples(busca.trim());
  return itens.filter(
    (i) =>
      (filtro === "todos" || grupoDaConferencia(i) === filtro) &&
      (!termo ||
        semAcentoSimples(
          `${i.arquivo.name} ${i.dados.nome} ${i.dados.sobrenome}`,
        ).includes(termo)),
  );
}

function semAcentoSimples(t: string): string {
  return t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function falhaDoEnvio(e: unknown): string {
  if (!(e instanceof ErroDoRecrutamento))
    return "Não foi possível enviar. Tente de novo.";
  if (e.codigo === "vaga_nao_aberta") return "A vaga não está mais aberta.";
  if (e.codigo?.startsWith("curriculo_"))
    return "O arquivo foi recusado (formato, conteúdo ou macro).";
  if (e.status === 413) return "O arquivo passa de 10 MB.";
  if (e.campos.length > 0) return "Confira os dados desta pessoa.";
  return "Não foi possível enviar. Tente de novo.";
}

const ETAPAS = ["Escolher arquivos", "Preencher dados", "Conferir"] as const;

function EtapasDaImportacao({ atual }: { readonly atual: 1 | 2 | 3 }) {
  return (
    <ol className="recrut-importar__etapas" aria-label="Etapas da importação">
      {ETAPAS.map((rotulo, i) => {
        const n = i + 1;
        const feita = n < atual;
        const agora = n === atual;
        return (
          <li
            key={rotulo}
            className={
              feita
                ? "recrut-importar__etapa recrut-importar__etapa--feita"
                : agora
                  ? "recrut-importar__etapa recrut-importar__etapa--atual"
                  : "recrut-importar__etapa"
            }
            aria-current={agora ? "step" : undefined}
          >
            <span className="recrut-importar__numero" aria-hidden="true">
              {feita ? <IconeVisto tamanho={12} /> : n}
            </span>
            {rotulo}
            {feita ? <span className="recrut__so-leitor"> (feita)</span> : null}
          </li>
        );
      })}
    </ol>
  );
}

function Rodape({
  aviso,
  children,
}: {
  readonly aviso: string;
  readonly children: React.ReactNode;
}) {
  return (
    <div className="recrut-importar__rodape">
      <span className="recrut-importar__aviso">
        <IconeInformacao tamanho={14} />
        {aviso}
      </span>
      <span className="recrut__acoes">{children}</span>
    </div>
  );
}

export function ImportarCurriculos({
  cliente,
  vagaId,
  onNavegar,
}: {
  readonly cliente: ClienteDoRecrutamento;
  readonly vagaId: string | null;
  readonly onNavegar: (rota: RotaDeRecrutamento) => void;
}) {
  const avisar = useAvisar();
  const guarda = useGuardaDeSaida();
  const entrada = useRef<HTMLInputElement | null>(null);
  const proxima = useRef(1);
  const [etapa, setEtapa] = useState<1 | 2 | 3>(1);
  const [arquivos, setArquivos] = useState<ArquivoEscolhido[]>([]);
  const [verTodos, setVerTodos] = useState(false);
  const [arrastando, setArrastando] = useState(false);
  const [itens, setItens] = useState<Item[]>([]);
  const [consentimento, setConsentimento] = useState(false);
  const [tituloDaVaga, setTituloDaVaga] = useState<string | null>(null);
  const [vagaFechada, setVagaFechada] = useState(false);
  const [ocupado, setOcupado] = useState<"conferindo" | "importando" | null>(
    null,
  );
  const [aviso, setAviso] = useState("");
  const [filtro, setFiltro] = useState<FiltroDaConferencia>("todos");
  const [busca, setBusca] = useState("");
  const [corrigindo, setCorrigindo] = useState<Item | null>(null);

  useEffect(() => {
    if (!vagaId) return;
    cliente
      .vaga(vagaId)
      .then((d) => {
        setTituloDaVaga(d.vaga.titulo);
        setVagaFechada(d.vaga.situacao !== "publicada");
      })
      .catch(() => setTituloDaVaga(null));
  }, [cliente, vagaId]);

  const pendentes = itens.filter((i) => i.resultado?.tipo !== "ok");
  const salvos = itens.length - pendentes.length;
  useEdicaoEmAndamento("Importar currículos", {
    pendente: pendentes.length > 0 || (etapa === 1 && arquivos.length > 0),
    salvando: ocupado !== null,
  });

  const aceitos = arquivos.filter((a) => !a.fora);
  const deFora = arquivos.length - aceitos.length;

  function adicionar(lista: FileList | null) {
    if (!lista || lista.length === 0) return;
    setArquivos((x) =>
      escolherArquivos(Array.from(lista), x, () => proxima.current++),
    );
  }

  function aoSoltar(e: DragEvent<HTMLButtonElement>) {
    e.preventDefault();
    setArrastando(false);
    adicionar(e.dataTransfer.files);
  }

  /** Etapa 1 → 2: cada arquivo aceito vira uma linha (mantém o já digitado). */
  function continuar() {
    setItens((atuais) =>
      aceitos.map(
        (a) =>
          atuais.find((i) => i.chave === a.chave) ?? {
            chave: a.chave,
            arquivo: a.arquivo,
            dados: { ...DADOS_VAZIOS, ...nomeSugerido(a.arquivo.name) },
            situacao: null,
            erros: [],
            resultado: null,
          },
      ),
    );
    setEtapa(2);
  }

  function mudar(chave: number, campo: keyof DadosDigitados, valor: string) {
    setItens((x) =>
      x.map((i) =>
        i.chave === chave
          ? {
              ...i,
              dados: { ...i.dados, [campo]: valor },
              situacao: null,
              erros: [],
            }
          : i,
      ),
    );
  }

  /** A conferência dos pendentes no servidor (sem gravar nada). */
  async function conferir(lista: Item[] = itens): Promise<boolean> {
    const aConferir = lista.filter((i) => i.resultado?.tipo !== "ok");
    if (aConferir.length === 0) return false;
    setOcupado("conferindo");
    setAviso("");
    try {
      const r = await cliente.conferirImportacao(
        aConferir.map((i) => pessoaDoRh(i.dados, consentimento)),
      );
      const porChave = new Map(
        aConferir.map((i, n) => [i.chave, r.itens[n]] as const),
      );
      setItens(
        lista.map((i) => {
          const c = porChave.get(i.chave);
          return c
            ? { ...i, situacao: c.situacao, erros: c.erros, resultado: null }
            : i;
        }),
      );
      return true;
    } catch {
      setAviso("Não foi possível conferir. Nada foi importado; tente de novo.");
      return false;
    } finally {
      setOcupado(null);
    }
  }

  async function irParaConferencia() {
    if (await conferir()) {
      setEtapa(3);
      setBusca("");
    }
  }

  // Na etapa 3, com problema primeiro (se houver); senão, todos.
  const contagem = useMemo(() => {
    const c = { pronto: 0, ja_no_banco: 0, com_problema: 0 };
    for (const i of pendentes) c[grupoDaConferencia(i)]++;
    return c;
  }, [pendentes]);
  useEffect(() => {
    if (etapa === 3)
      setFiltro(contagem.com_problema > 0 ? "com_problema" : "todos");
    // Só ao chegar na conferência.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [etapa]);

  const aImportar = pendentes.filter(
    (i) =>
      i.resultado === null &&
      (i.situacao === "pronto" || i.situacao === "ja_no_banco"),
  );

  async function importar() {
    if (!consentimento) {
      setAviso("Confirme a base legal para guardar os currículos.");
      return;
    }
    setOcupado("importando");
    setAviso("");
    const resultados: Resultado[] = [];
    for (const item of aImportar) {
      let resultado: Resultado;
      try {
        const r = await cliente.importarCurriculo(
          pessoaDoRh(item.dados, true),
          item.arquivo,
          vagaId,
        );
        resultado = {
          tipo: "ok",
          jaNoBanco: r.jaNoBanco,
          emVerificacao: r.curriculo === "em_verificacao",
        };
      } catch (e) {
        resultado = { tipo: "falha", texto: falhaDoEnvio(e) };
      }
      resultados.push(resultado);
      setItens((x) =>
        x.map((i) => (i.chave === item.chave ? { ...i, resultado } : i)),
      );
    }
    setOcupado(null);
    const a = avisoDoSalvamento(resultados);
    const falhou = resultados.some((r) => r.tipo === "falha");
    avisar(a.titulo, {
      ...(a.texto ? { texto: a.texto } : {}),
      ...(falhou ? { tom: "erro" as const } : {}),
    });
    // Tudo salvo e nada com problema: volta para onde veio.
    if (!falhou && contagem.com_problema === 0) sair(true);
  }

  function descartar(item: Item) {
    const posicao = itens.findIndex((i) => i.chave === item.chave);
    const restantes = itens.filter((i) => i.chave !== item.chave);
    setItens(restantes);
    setArquivos((x) => x.filter((a) => a.chave !== item.chave));
    avisar(`${item.arquivo.name} descartado`, {
      acao: {
        rotulo: "Desfazer",
        onClick: () => {
          setItens((x) => {
            const r = [...x];
            r.splice(Math.min(posicao, r.length), 0, item);
            void conferir(r);
            return r;
          });
          setArquivos((x) => [
            ...x,
            { chave: item.chave, arquivo: item.arquivo, fora: null },
          ]);
        },
      },
    });
    // Tirar um arquivo pode desfazer um "repetido no lote" de outro.
    if (restantes.some((i) => i.resultado?.tipo !== "ok"))
      void conferir(restantes);
  }

  const titulo = vagaId
    ? `Importar currículos${tituloDaVaga ? ` para ${tituloDaVaga}` : " para a vaga"}`
    : etapa === 3
      ? "Conferir currículos"
      : "Importar currículos";

  function sair(semPerguntar = false) {
    const destino: RotaDeRecrutamento = vagaId
      ? { tela: "vaga", vagaId, aba: "candidatos", vista: "quadro" }
      : { tela: "banco" };
    if (semPerguntar) onNavegar(destino);
    else guarda.solicitarSaida({ executar: () => onNavegar(destino) });
  }

  const subtitulo =
    etapa === 1
      ? vagaId
        ? "Cada pessoa entra no banco de talentos e em Inscritos desta vaga. Você preenche os dados de cada uma."
        : "Para o banco de talentos. Você preenche os dados de cada pessoa e confere antes de salvar."
      : `${plural(itens.length, "arquivo", "arquivos")}${salvos > 0 ? ` · ${plural(salvos, "já salvo", "já salvos")}` : ""}`;

  const prontosParaSalvar = aImportar.length;
  const visiveisNaLista = verTodos ? arquivos : arquivos.slice(0, VISIVEIS);
  const naLista = filtrarConferencia(pendentes, filtro, busca);

  return (
    <div className="recrut">
      <div className="recrut__cabecalho">
        <div>
          <h1 id={RECRUTAMENTO_TITULO_ID} tabIndex={-1}>
            {titulo}
          </h1>
          <p className="recrut__subtitulo">{subtitulo}</p>
        </div>
        <EtapasDaImportacao atual={etapa} />
      </div>

      {vagaFechada ? (
        <p className="recrut__erro" role="alert">
          A vaga não está aberta. Reabra a vaga ou importe para o banco de
          talentos.
        </p>
      ) : null}

      <input
        ref={entrada}
        type="file"
        accept={ACEITOS}
        multiple
        hidden
        onChange={(e) => {
          adicionar(e.target.files);
          e.target.value = "";
        }}
      />

      {etapa === 1 ? (
        <>
          <button
            type="button"
            className={
              arrastando
                ? "recrut-importar__soltar recrut-importar__soltar--ativo"
                : "recrut-importar__soltar"
            }
            disabled={vagaFechada}
            onClick={() => entrada.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setArrastando(true);
            }}
            onDragLeave={() => setArrastando(false)}
            onDrop={aoSoltar}
          >
            <span className="recrut-importar__soltar-icone" aria-hidden="true">
              <IconeEnviarArquivo tamanho={22} />
            </span>
            <strong>Arraste os currículos aqui ou clique para escolher</strong>
            <span className="recrut__mudo">
              PDF, Word ou imagem · até 10 MB cada · até {LIMITE_DE_ARQUIVOS}{" "}
              arquivos por vez
            </span>
          </button>

          {arquivos.length > 0 ? (
            <section
              className="recrut__cartao"
              aria-label="Arquivos escolhidos"
            >
              <div className="recrut-importar__cabecalho-lista">
                <span className="recrut-banco__pessoa-texto">
                  <strong>
                    {plural(
                      arquivos.length,
                      "arquivo escolhido",
                      "arquivos escolhidos",
                    )}
                  </strong>
                  <span className="recrut__mudo">
                    {plural(aceitos.length, "pronto", "prontos")} para preencher
                    {deFora > 0
                      ? ` · ${deFora} não ${deFora === 1 ? "será importado" : "serão importados"}`
                      : ""}
                  </span>
                </span>
                <Button variant="subtle" onClick={() => setArquivos([])}>
                  Limpar tudo
                </Button>
              </div>
              <ul className="recrut-importar__arquivos">
                {visiveisNaLista.map((a) => (
                  <li
                    key={a.chave}
                    className={
                      a.fora ? "recrut-importar__arquivo--fora" : undefined
                    }
                  >
                    <span
                      className="recrut-importar__arquivo-icone"
                      aria-hidden="true"
                    >
                      {a.fora ? (
                        <IconeNaoEnviado tamanho={15} />
                      ) : (
                        <IconeDocumento tamanho={15} />
                      )}
                    </span>
                    <span className="recrut-banco__pessoa-texto">
                      <span>{a.arquivo.name}</span>
                      <span
                        className={a.fora ? "recrut__erro" : "recrut__mudo"}
                      >
                        {a.fora
                          ? `${a.fora.replace(/\.$/, "")} · não será importado`
                          : tamanhoLegivel(a.arquivo.size)}
                      </span>
                    </span>
                    <IconButton
                      label={`Tirar ${a.arquivo.name}`}
                      variant="subtle"
                      icon={<IconeFechar tamanho={14} />}
                      onClick={() =>
                        setArquivos((x) =>
                          escolherArquivos(
                            x
                              .filter((y) => y.chave !== a.chave)
                              .map((y) => y.arquivo),
                            [],
                            () => proxima.current++,
                          ),
                        )
                      }
                    />
                  </li>
                ))}
              </ul>
              {arquivos.length > VISIVEIS ? (
                <button
                  type="button"
                  className="recrut__link recrut-importar__mais"
                  onClick={() => setVerTodos((v) => !v)}
                >
                  {verTodos
                    ? "Mostrar menos"
                    : `+ ${plural(arquivos.length - VISIVEIS, "arquivo", "arquivos")}`}
                </button>
              ) : null}
            </section>
          ) : null}

          <Rodape
            aviso={
              deFora > 0
                ? "O arquivo com problema fica de fora. Você pode trocá-lo antes de continuar."
                : "Você preenche os dados de cada pessoa e confere antes de salvar no banco."
            }
          >
            <Button variant="secondary" onClick={() => sair()}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              disabled={aceitos.length === 0 || vagaFechada}
              onClick={continuar}
            >
              {`Continuar com ${plural(aceitos.length, "currículo", "currículos")}`}
            </Button>
          </Rodape>
        </>
      ) : null}

      {etapa === 2 ? (
        <>
          <ul className="recrut__arquivos" aria-label="Dados de cada pessoa">
            {itens.map((i) => (
              <LinhaDoArquivo
                key={i.chave}
                item={i}
                bloqueado={ocupado !== null}
                onMudar={(campo, valor) => mudar(i.chave, campo, valor)}
                onRemover={() => {
                  setItens((x) => x.filter((y) => y.chave !== i.chave));
                  setArquivos((x) => x.filter((y) => y.chave !== i.chave));
                }}
              />
            ))}
          </ul>
          {aviso ? (
            <p className="recrut__erro" role="alert">
              {aviso}
            </p>
          ) : null}
          <Rodape aviso="Nome e e-mail são obrigatórios; o resto é opcional. O nome veio do nome do arquivo: confira.">
            <Button
              variant="secondary"
              disabled={ocupado !== null}
              onClick={() => setEtapa(1)}
            >
              Voltar
            </Button>
            <Button
              variant="primary"
              disabled={ocupado !== null || itens.length === 0}
              onClick={() => void irParaConferencia()}
              aria-busy={ocupado === "conferindo"}
            >
              {ocupado === "conferindo"
                ? "Conferindo…"
                : `Conferir ${plural(itens.length, "currículo", "currículos")}`}
            </Button>
          </Rodape>
        </>
      ) : null}

      {etapa === 3 ? (
        <>
          <section
            className="recrut__cartao"
            aria-label="Resumo da conferência"
          >
            <div className="recrut-importar__total">
              <p>
                <strong className="recrut-importar__total-numero">
                  {prontosParaSalvar}
                </strong>{" "}
                de{" "}
                {plural(
                  pendentes.length,
                  "currículo pronto",
                  "currículos prontos",
                )}{" "}
                para salvar
                {salvos > 0
                  ? ` · ${plural(salvos, "já salvo", "já salvos")}`
                  : ""}
              </p>
              <div className="recrut-importar__barra" aria-hidden="true">
                {(
                  [
                    ["pronto", contagem.pronto],
                    ["ja_no_banco", contagem.ja_no_banco],
                    ["com_problema", contagem.com_problema],
                  ] as const
                )
                  .filter(([, n]) => n > 0)
                  .map(([g, n]) => (
                    <span
                      key={g}
                      className={`recrut-importar__barra--${g}`}
                      style={{ flexGrow: n }}
                    />
                  ))}
              </div>
            </div>
            <div className="recrut-importar__grupos">
              {(
                [
                  ["pronto", "Novos", "vão entrar no banco", IconeVisto],
                  [
                    "ja_no_banco",
                    "Já estavam no banco",
                    "mesmo CPF ou e-mail · completamos o que faltava",
                    IconeRepetir,
                  ],
                  [
                    "com_problema",
                    "Com problema",
                    "precisam de revisão",
                    IconeAviso,
                  ],
                ] as const
              ).map(([g, rotulo, texto, Icone]) => (
                <div
                  key={g}
                  className={`recrut-importar__grupo recrut-importar__grupo--${g}`}
                >
                  <span
                    className="recrut-importar__grupo-icone"
                    aria-hidden="true"
                  >
                    <Icone tamanho={18} />
                  </span>
                  <span className="recrut-banco__pessoa-texto">
                    <span>
                      <strong>{contagem[g]}</strong> {rotulo}
                    </span>
                    <span className="recrut__mudo">{texto}</span>
                  </span>
                </div>
              ))}
            </div>
          </section>

          <section
            className="recrut__cartao"
            aria-label="Currículos da conferência"
          >
            <div className="recrut-importar__filtros">
              <div
                className="recrut-importar__segmentos"
                role="group"
                aria-label="Mostrar"
              >
                {(
                  [
                    ["com_problema", "Com problema", contagem.com_problema],
                    ["ja_no_banco", "Já no banco", contagem.ja_no_banco],
                    ["pronto", "Prontos", contagem.pronto],
                    ["todos", "Todos", pendentes.length],
                  ] as const
                ).map(([v, rotulo, n]) => (
                  <button
                    key={v}
                    type="button"
                    className="recrut-importar__segmento"
                    aria-pressed={filtro === v}
                    onClick={() => setFiltro(v)}
                  >
                    {rotulo} {n}
                  </button>
                ))}
              </div>
              <label className="recrut__busca recrut-importar__busca">
                <span className="recrut__so-leitor">
                  Buscar nome ou arquivo
                </span>
                <IconeBuscar tamanho={16} />
                <input
                  type="search"
                  placeholder="Buscar nome ou arquivo"
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                />
              </label>
            </div>
            {naLista.length === 0 ? (
              <p className="recrut__mudo recrut-importar__nada">
                {filtro === "com_problema" && !busca.trim()
                  ? "Nenhum currículo com problema."
                  : "Nada por aqui."}
              </p>
            ) : (
              <div className="recrut__rolagem">
                <table className="recrut__tabela">
                  <thead>
                    <tr>
                      <th scope="col">Arquivo</th>
                      <th scope="col">Pessoa</th>
                      <th scope="col">Problema</th>
                      <th scope="col">
                        <span className="recrut__so-leitor">Ações</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {naLista.map((i) => {
                      const grupo = grupoDaConferencia(i);
                      const nome = [i.dados.nome, i.dados.sobrenome]
                        .filter((x) => x.trim())
                        .join(" ");
                      return (
                        <tr key={i.chave}>
                          <td>
                            <span
                              className="recrut-importar__nome-arquivo"
                              title={i.arquivo.name}
                            >
                              <IconeDocumento tamanho={15} />
                              {i.arquivo.name}
                            </span>
                          </td>
                          <td>
                            <span className="recrut-banco__pessoa-texto">
                              <strong>{nome || "Sem nome"}</strong>
                              <span className="recrut__mudo">
                                {grupo === "ja_no_banco"
                                  ? "Já no banco (mesmo CPF ou e-mail)"
                                  : resumoDaPessoa(i.dados)}
                              </span>
                            </span>
                          </td>
                          <td>
                            {i.resultado?.tipo === "falha" ? (
                              <StatusBadge variant="danger">
                                {i.resultado.texto}
                              </StatusBadge>
                            ) : i.erros.length > 0 ? (
                              <span
                                title={i.erros.map(rotuloDoProblema).join(", ")}
                              >
                                <StatusBadge variant="danger">
                                  {rotuloDoProblema(i.erros[0]!)}
                                  {i.erros.length > 1
                                    ? ` +${i.erros.length - 1}`
                                    : ""}
                                </StatusBadge>
                              </span>
                            ) : grupo === "ja_no_banco" ? (
                              <span className="recrut__alerta">
                                Completa o que faltava
                              </span>
                            ) : (
                              <span className="recrut__mudo">—</span>
                            )}
                          </td>
                          <td>
                            <span className="recrut__acoes recrut-importar__acoes">
                              <Button
                                variant="secondary"
                                disabled={ocupado !== null}
                                onClick={() => setCorrigindo(i)}
                              >
                                {grupo === "com_problema"
                                  ? "Corrigir"
                                  : "Ver dados"}
                              </Button>
                              <Button
                                variant="subtle"
                                disabled={ocupado !== null}
                                onClick={() => descartar(i)}
                              >
                                Descartar
                              </Button>
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {pendentes.length > 0 ? (
            <label className="recrut-importar__consentimento">
              <input
                type="checkbox"
                checked={consentimento}
                onChange={(e) => setConsentimento(e.target.checked)}
              />
              <span>
                Confirmo que a empresa pode guardar estes currículos (a pessoa
                os enviou à empresa ou autorizou o uso em processos seletivos).
              </span>
            </label>
          ) : null}
          {aviso ? (
            <p className="recrut__erro" role="alert">
              {aviso}
            </p>
          ) : null}
          <Rodape
            aviso={
              contagem.com_problema > 0
                ? `${contagem.com_problema === 1 ? "O" : "Os"} ${contagem.com_problema} com problema não ${contagem.com_problema === 1 ? "entra" : "entram"}: corrija ou descarte.`
                : prontosParaSalvar > 0
                  ? "Tudo conferido. Salve para as pessoas entrarem no banco."
                  : resumoDaImportacao(itens.map((i) => i.resultado)) + "."
            }
          >
            <Button
              variant="secondary"
              disabled={ocupado !== null}
              onClick={() =>
                sair(prontosParaSalvar === 0 && contagem.com_problema === 0)
              }
            >
              {prontosParaSalvar > 0
                ? "Cancelar"
                : vagaId
                  ? "Voltar à vaga"
                  : "Voltar ao banco"}
            </Button>
            <Button
              variant="primary"
              disabled={
                ocupado !== null ||
                prontosParaSalvar === 0 ||
                !consentimento ||
                vagaFechada
              }
              onClick={() => void importar()}
              aria-busy={ocupado === "importando"}
            >
              {ocupado === "importando"
                ? "Salvando…"
                : `Salvar ${prontosParaSalvar} no banco`}
            </Button>
          </Rodape>
        </>
      ) : null}

      <JanelaDeCorrigirDados
        item={corrigindo}
        onFechar={() => setCorrigindo(null)}
        onGuardar={(dados) => {
          if (!corrigindo) return;
          const lista = itens.map((i) =>
            i.chave === corrigindo.chave
              ? { ...i, dados, situacao: null, erros: [], resultado: null }
              : i,
          );
          setItens(lista);
          setCorrigindo(null);
          void conferir(lista);
        }}
      />
    </div>
  );
}

/** "Corrigir dados": o arquivo (abre numa aba) e os campos da pessoa. */
function JanelaDeCorrigirDados({
  item,
  onFechar,
  onGuardar,
}: {
  readonly item: Item | null;
  readonly onFechar: () => void;
  readonly onGuardar: (d: DadosDigitados) => void;
}) {
  const [d, setD] = useState<DadosDigitados>(DADOS_VAZIOS);
  useEffect(() => {
    if (item) setD(item.dados);
  }, [item]);

  function abrirArquivo() {
    if (!item) return;
    const url = URL.createObjectURL(item.arquivo);
    window.open(url, "_blank", "noopener");
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  const erros = Object.fromEntries(
    (item?.erros ?? []).map((e) => [e.campo, textoDoMotivo(e.motivo)]),
  );
  return (
    <Sheet
      aberto={item !== null}
      titulo="Corrigir dados"
      descricao="Confira com o arquivo e ajuste antes de salvar no banco."
      icone={<IconeEditar tamanho={20} />}
      alterado={
        item !== null && JSON.stringify(d) !== JSON.stringify(item.dados)
      }
      onFechar={onFechar}
      rodape={
        <>
          <Button variant="secondary" onClick={onFechar}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={() => onGuardar(d)}>
            Guardar dados
          </Button>
        </>
      }
    >
      {item ? (
        <div className="recrut">
          <div className="recrut-importar__arquivo-da-janela">
            <IconeDocumento tamanho={16} />
            <span className="recrut-banco__pessoa-texto">
              <strong>{item.arquivo.name}</strong>
              <span className="recrut__mudo">
                {tamanhoLegivel(item.arquivo.size)}
              </span>
            </span>
            <Button variant="secondary" onClick={abrirArquivo}>
              Abrir arquivo
            </Button>
          </div>
          <CamposDaPessoa
            dados={d}
            erros={erros}
            bloqueado={false}
            rotulo="correção"
            arranjo="formulario"
            onMudar={(k, v) => setD((x) => ({ ...x, [k]: v }))}
          />
        </div>
      ) : null}
    </Sheet>
  );
}

function LinhaDoArquivo({
  item,
  bloqueado,
  onMudar,
  onRemover,
}: {
  readonly item: Item;
  readonly bloqueado: boolean;
  readonly onMudar: (campo: keyof DadosDigitados, valor: string) => void;
  readonly onRemover: () => void;
}) {
  return (
    <li className="recrut__arquivo">
      <div className="recrut__cabecalho">
        <span>
          <strong>{item.arquivo.name}</strong>{" "}
          <span className="recrut__mudo">
            {tamanhoLegivel(item.arquivo.size)}
          </span>
        </span>
        <Button variant="subtle" disabled={bloqueado} onClick={onRemover}>
          <IconeRemover tamanho={16} />
          Remover
        </Button>
      </div>
      <CamposDaPessoa
        dados={item.dados}
        erros={Object.fromEntries(
          item.erros.map((e) => [e.campo, textoDoMotivo(e.motivo)]),
        )}
        bloqueado={bloqueado}
        rotulo={item.arquivo.name}
        onMudar={onMudar}
      />
    </li>
  );
}

/**
 * Os campos da pessoa (importação, cadastro e edição no perfil). Em
 * "formulario" (janelas), na ordem da referência: Nome e Sobrenome, E-mail,
 * CPF e Telefone, Cidade e UF, Cargo e a Experiência em pílulas; em "linha"
 * (lista da importação), uma grade compacta.
 */
export function CamposDaPessoa({
  dados,
  erros,
  bloqueado,
  rotulo,
  arranjo = "linha",
  onMudar,
}: {
  readonly dados: DadosDigitados;
  readonly erros: Record<string, string>;
  readonly bloqueado: boolean;
  /** Distingue os campos de cada arquivo para leitores de tela. */
  readonly rotulo: string;
  readonly arranjo?: "linha" | "formulario";
  readonly onMudar: (campo: keyof DadosDigitados, valor: string) => void;
}) {
  const campo = (
    k: Exclude<keyof DadosDigitados, "uf" | "experiencia" | "cpf" | "telefone">,
    texto: string,
    extra: Record<string, unknown> = {},
    classe?: string,
  ) => (
    <label className={classe ? `recrut__campo ${classe}` : "recrut__campo"}>
      <span>{texto}</span>
      <input
        className="recrut__campo-texto"
        value={dados[k]}
        disabled={bloqueado}
        autoComplete="off"
        aria-label={`${texto} (${rotulo})`}
        aria-invalid={erros[k] ? true : undefined}
        onChange={(e) => onMudar(k, e.target.value)}
        {...extra}
      />
      {erros[k] ? (
        <span className="recrut__erro" role="alert">
          {erros[k]}
        </span>
      ) : null}
    </label>
  );
  // T232 — CPF e telefone sempre com máscara, inclusive no que chegou
  // sem pontuação; a API grava só os dígitos.
  const cpf = (classe?: string) => (
    <label className={classe ? `recrut__campo ${classe}` : "recrut__campo"}>
      <span>CPF</span>
      <input
        className="recrut__campo-texto"
        value={mascararCpf(dados.cpf)}
        disabled={bloqueado}
        autoComplete="off"
        inputMode="numeric"
        maxLength={14}
        placeholder="000.000.000-00"
        aria-label={`CPF (${rotulo})`}
        aria-invalid={erros.cpf ? true : undefined}
        onChange={(e) => onMudar("cpf", mascararCpf(e.target.value))}
      />
      {erros.cpf ? (
        <span className="recrut__erro" role="alert">
          {erros.cpf}
        </span>
      ) : null}
    </label>
  );
  const telefone = (
    <label className="recrut__campo">
      <span>Telefone com DDD</span>
      <CampoMascarado
        className="recrut__campo-texto"
        mascara="telefone"
        value={telefoneNoCampo(dados.telefone)}
        onValorChange={(v) => onMudar("telefone", v)}
        disabled={bloqueado}
        placeholder="(00) 00000-0000"
        aria-label={`Telefone com DDD (${rotulo})`}
        aria-invalid={erros.telefone ? true : undefined}
      />
      {erros.telefone ? (
        <span className="recrut__erro" role="alert">
          {erros.telefone}
        </span>
      ) : null}
    </label>
  );
  const uf = (
    <label className="recrut__campo">
      <span>UF</span>
      <ListaDeEscolha
        aria-label={`UF (${rotulo})`}
        opcoes={[
          { valor: "", rotulo: "—" },
          ...UFS.map((u) => ({ valor: u, rotulo: u })),
        ]}
        valor={dados.uf}
        onMudar={(v) => onMudar("uf", v)}
        disabled={bloqueado}
      />
    </label>
  );
  if (arranjo === "formulario") {
    const inteiro = "recrut-campos__inteiro";
    return (
      <div className="recrut-campos">
        {campo("nome", "Nome *")}
        {campo("sobrenome", "Sobrenome")}
        {campo("email", "E-mail *", { type: "email" }, inteiro)}
        {cpf()}
        {telefone}
        {campo("cidade", "Cidade")}
        {uf}
        {campo(
          "cargoDesejado",
          "Cargo ou área de interesse",
          { placeholder: "Ex.: Analista de Departamento Pessoal" },
          inteiro,
        )}
        <fieldset className={`recrut-banco__grupo ${inteiro}`}>
          <legend>Experiência</legend>
          <div
            className="recrut-banco__pilulas"
            role="radiogroup"
            aria-label={`Experiência (${rotulo})`}
          >
            {(Object.keys(EXPERIENCIAS) as Experiencia[]).map((e) => (
              <button
                key={e}
                type="button"
                role="radio"
                className="recrut__chip"
                aria-checked={dados.experiencia === e}
                aria-pressed={dados.experiencia === e}
                disabled={bloqueado}
                onClick={() =>
                  onMudar("experiencia", dados.experiencia === e ? "" : e)
                }
              >
                {EXPERIENCIAS[e]}
              </button>
            ))}
          </div>
        </fieldset>
      </div>
    );
  }
  return (
    <div className="recrut__arquivo-campos">
      {campo("nome", "Nome *")}
      {campo("sobrenome", "Sobrenome")}
      {campo("email", "E-mail *", { type: "email" })}
      {cpf()}
      {telefone}
      {campo("cidade", "Cidade")}
      {uf}
      {campo("cargoDesejado", "Cargo desejado")}
      <label className="recrut__campo">
        <span>Experiência</span>
        <ListaDeEscolha
          aria-label={`Experiência (${rotulo})`}
          opcoes={[
            { valor: "", rotulo: "Não informada" },
            ...Object.entries(EXPERIENCIAS).map(([valor, r]) => ({
              valor,
              rotulo: r,
            })),
          ]}
          valor={dados.experiencia}
          onMudar={(v) => onMudar("experiencia", v)}
          disabled={bloqueado}
        />
      </label>
    </div>
  );
}

/** O que a janela "Cadastrar pessoa" devolve ao terminar. */
export interface CadastroFeito {
  readonly id: string;
  readonly nome: string;
  /** Entrou também na vaga escolhida. */
  readonly vaga: boolean;
  /** Cadastrou, mas não deu para pôr na vaga. */
  readonly falhaNaVaga: boolean;
}

/** Recusa o currículo anexado no cadastro (mesmas regras da importação). */
export function problemaDoCurriculoAnexado(f: File | null): string | null {
  return f ? problemaDoArquivo(f.name, f.size) : null;
}

/**
 * D-39 e T232 (R-24): cadastrar uma pessoa no banco, com currículo e vaga
 * opcionais. Quem já está no banco (mesmo CPF ou, sem ele, o mesmo e-mail)
 * não é duplicado: a janela avisa e oferece abrir o cadastro existente.
 */
export function JanelaDeCadastrarPessoa({
  cliente,
  aberta,
  onFechar,
  onAbrirExistente,
  onFeito,
}: {
  readonly cliente: ClienteDoRecrutamento;
  readonly aberta: boolean;
  readonly onFechar: () => void;
  readonly onAbrirExistente: (id: string) => void;
  readonly onFeito: (r: CadastroFeito) => void;
}) {
  const [d, setD] = useState<DadosDigitados>(DADOS_VAZIOS);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [vagaId, setVagaId] = useState("");
  const [vagas, setVagas] = useState<{ valor: string; rotulo: string }[]>([]);
  const [consentimento, setConsentimento] = useState(false);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [existente, setExistente] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [geral, setGeral] = useState("");
  const escolher = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!aberta) return;
    setD(DADOS_VAZIOS);
    setArquivo(null);
    setVagaId("");
    setConsentimento(false);
    setErros({});
    setExistente(null);
    setGeral("");
    let vivo = true;
    cliente
      .listarVagas()
      .then(
        (l) =>
          vivo &&
          setVagas(
            l.vagas
              .filter((v) => v.situacao === "publicada")
              .map((v) => ({
                valor: v.id,
                rotulo: [v.titulo, [v.cidade, v.uf].filter(Boolean).join(", ")]
                  .filter(Boolean)
                  .join(" · "),
              })),
          ),
      )
      .catch(() => vivo && setVagas([]));
    return () => {
      vivo = false;
    };
  }, [aberta, cliente]);

  const problemaDoArquivoAnexado = problemaDoCurriculoAnexado(arquivo);

  async function salvar() {
    if (!consentimento) {
      setGeral("Confirme a base legal para guardar os dados.");
      return;
    }
    if (problemaDoArquivoAnexado) return;
    setOcupado(true);
    setErros({});
    setGeral("");
    const pessoa = pessoaDoRh(d, true);
    const nome = pessoa.nome;
    try {
      if (arquivo) {
        // Com currículo: confere antes para não mexer em quem já está no banco.
        const c = await cliente.conferirImportacao([pessoa]);
        const item = c.itens[0];
        if (item?.situacao === "com_problema") {
          setErros(
            Object.fromEntries(
              item.erros.map((x) => [x.campo, textoDoMotivo(x.motivo)]),
            ),
          );
          return;
        }
        if (item?.situacao === "ja_no_banco" && item.talentoId) {
          setExistente(item.talentoId);
          return;
        }
        const r = await cliente.importarCurriculo(
          { ...pessoa, manual: true },
          arquivo,
          vagaId || null,
        );
        onFeito({ id: r.talentoId, nome, vaga: !!vagaId, falhaNaVaga: false });
        return;
      }
      const r = await cliente.cadastrarPessoa(pessoa);
      if (r.jaNoBanco) {
        setExistente(r.id);
        return;
      }
      let falhaNaVaga = false;
      if (vagaId) {
        try {
          await cliente.adicionarAVaga(r.id, vagaId);
        } catch {
          falhaNaVaga = true;
        }
      }
      onFeito({ id: r.id, nome, vaga: !!vagaId && !falhaNaVaga, falhaNaVaga });
    } catch (e) {
      if (e instanceof ErroDoRecrutamento && e.campos.length > 0) {
        setErros(
          Object.fromEntries(
            e.campos.map((x) => [x.campo, textoDoMotivo(x.motivo)]),
          ),
        );
      } else
        setGeral(
          "Não foi possível cadastrar. Nada foi gravado; tente de novo.",
        );
    } finally {
      setOcupado(false);
    }
  }

  const alterado =
    JSON.stringify(d) !== JSON.stringify(DADOS_VAZIOS) || arquivo !== null;
  return (
    <Dialog
      aberto={aberta}
      titulo="Cadastrar pessoa"
      descricao="Para currículos que chegaram por indicação, e-mail ou evento. Nome e e-mail são obrigatórios."
      icone={<IconeAdicionarPessoa tamanho={20} />}
      bloqueado={ocupado}
      alterado={alterado}
      onFechar={onFechar}
      rodape={
        <FormActions>
          <Button variant="secondary" onClick={onFechar} disabled={ocupado}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            onClick={() => void salvar()}
            disabled={ocupado || !consentimento || existente !== null}
            aria-busy={ocupado}
          >
            {ocupado ? "Cadastrando…" : "Cadastrar"}
          </Button>
        </FormActions>
      }
    >
      <div className="recrut">
        <CamposDaPessoa
          dados={d}
          erros={erros}
          bloqueado={ocupado}
          rotulo="cadastro"
          arranjo="formulario"
          onMudar={(k, v) => {
            setD((x) => ({ ...x, [k]: v }));
            if (k === "email" || k === "cpf") setExistente(null);
          }}
        />
        {existente ? (
          <div className="recrut-banco__ja-no-banco" role="alert">
            <span>Esta pessoa já está no banco com este CPF ou e-mail.</span>
            <Button
              variant="secondary"
              onClick={() => onAbrirExistente(existente)}
            >
              Abrir cadastro
            </Button>
          </div>
        ) : null}
        <div className="recrut__campo">
          <span>Currículo (opcional)</span>
          <input
            ref={escolher}
            type="file"
            accept={ACEITOS}
            hidden
            onChange={(e) => {
              setArquivo(e.target.files?.[0] ?? null);
              e.target.value = "";
            }}
          />
          <div className="recrut-importar__arquivo-da-janela">
            <IconeEnviarArquivo tamanho={16} />
            <span className="recrut-banco__pessoa-texto">
              <span>
                {arquivo
                  ? `${arquivo.name} · ${tamanhoLegivel(arquivo.size)}`
                  : "Nenhum arquivo"}
              </span>
            </span>
            <Button
              variant="secondary"
              disabled={ocupado}
              onClick={() => escolher.current?.click()}
            >
              {arquivo ? "Trocar" : "Escolher"}
            </Button>
          </div>
          {problemaDoArquivoAnexado ? (
            <span className="recrut__erro" role="alert">
              {problemaDoArquivoAnexado}
            </span>
          ) : (
            <span className="recrut__contador">
              PDF, Word ou imagem, até 10 MB.
            </span>
          )}
        </div>
        <label className="recrut__campo">
          <span>Adicionar também a uma vaga (opcional)</span>
          <ListaDeEscolha
            aria-label="Adicionar também a uma vaga"
            opcoes={[
              { valor: "", rotulo: "Nenhuma, só guardar no banco" },
              ...vagas,
            ]}
            valor={vagaId}
            onMudar={setVagaId}
            disabled={ocupado}
          />
        </label>
        <label className="recrut-importar__consentimento">
          <input
            type="checkbox"
            checked={consentimento}
            onChange={(e) => setConsentimento(e.target.checked)}
          />
          <span>
            Confirmo que a pessoa autorizou a empresa a guardar estes dados para
            processos seletivos.
          </span>
        </label>
        {geral ? (
          <p className="recrut__erro" role="alert">
            {geral}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}

/**
 * T231 — R-26 e o cadastro pelo RH (D-36..D-39). Importar currículos: até 50
 * arquivos por vez (10 MB cada); para cada um o RH informa nome e e-mail
 * (os outros dados são opcionais) e confirma a base do consentimento. A
 * conferência separa Prontos, Já no banco e Com problema; a importação manda
 * um arquivo de cada vez (antivírus no servidor) e mostra o resultado de
 * cada um. Aberta pela vaga, a pessoa entra também em Inscritos.
 *
 * A janela "Cadastrar pessoa" (sem currículo) fica aqui também.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { FormActions, StatusBadge } from "../../components";
import { Button, Dialog, ListaDeEscolha } from "../../ui";
import {
  IconeAdicionarPessoa,
  IconeEnviarArquivo,
  IconeRemover,
} from "../../ui/icones";
import { useEdicaoEmAndamento } from "../../app/edicoesPendentes";
import { useGuardaDeSaida } from "../../app/guardaDeSaida";
import {
  ErroDoRecrutamento,
  type ClienteDoRecrutamento,
  type Experiencia,
  type PessoaDoRh,
  type SituacaoDaConferencia,
} from "../../api/recrutamentoClient";
import { plural } from "../../format/plural";
import { useAvisar } from "../pesquisas/avisos";
import { EXPERIENCIAS, tamanhoLegivel, UFS } from "./regrasDoRecrutamento";
import {
  RECRUTAMENTO_TITULO_ID,
  type RotaDeRecrutamento,
} from "./rotasDeRecrutamento";

export const LIMITE_DE_ARQUIVOS = 50;
export const LIMITE_DO_ARQUIVO = 10 * 1024 * 1024;
const ACEITOS = ".pdf,.doc,.docx,.png,.jpg,.jpeg,.webp,.heic";
const EXTENSOES = ["pdf", "doc", "docx", "png", "jpg", "jpeg", "webp", "heic"];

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

const SITUACAO: Readonly<
  Record<
    SituacaoDaConferencia,
    { rotulo: string; variante: "success" | "info" | "danger" }
  >
> = {
  pronto: { rotulo: "Pronto", variante: "success" },
  ja_no_banco: { rotulo: "Já no banco", variante: "info" },
  com_problema: { rotulo: "Com problema", variante: "danger" },
};

type Resultado =
  | { tipo: "ok"; jaNoBanco: boolean; emVerificacao: boolean }
  | { tipo: "falha"; texto: string };

interface Item {
  readonly chave: number;
  readonly arquivo: File;
  dados: DadosDigitados;
  situacao: SituacaoDaConferencia | null;
  erros: Record<string, string>;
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
  const [itens, setItens] = useState<Item[]>([]);
  const [recusados, setRecusados] = useState<string[]>([]);
  const [consentimento, setConsentimento] = useState(false);
  const [tituloDaVaga, setTituloDaVaga] = useState<string | null>(null);
  const [vagaFechada, setVagaFechada] = useState(false);
  const [ocupado, setOcupado] = useState<"conferindo" | "importando" | null>(
    null,
  );
  const [aviso, setAviso] = useState("");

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
  useEdicaoEmAndamento("Importar currículos", {
    pendente: pendentes.length > 0,
    salvando: ocupado !== null,
  });

  function adicionar(lista: FileList | null) {
    if (!lista) return;
    const novos: Item[] = [];
    const fora: string[] = [];
    for (const arquivo of Array.from(lista)) {
      const problema = problemaDoArquivo(arquivo.name, arquivo.size);
      if (problema) {
        fora.push(`${arquivo.name}: ${problema}`);
        continue;
      }
      if (itens.length + novos.length >= LIMITE_DE_ARQUIVOS) {
        fora.push(
          `${arquivo.name}: passa do limite de ${LIMITE_DE_ARQUIVOS} arquivos por vez.`,
        );
        continue;
      }
      novos.push({
        chave: proxima.current++,
        arquivo,
        dados: { ...DADOS_VAZIOS, ...nomeSugerido(arquivo.name) },
        situacao: null,
        erros: {},
        resultado: null,
      });
    }
    setItens((x) => [...x, ...novos]);
    setRecusados(fora);
    setAviso("");
  }

  function mudar(chave: number, campo: keyof DadosDigitados, valor: string) {
    setItens((x) =>
      x.map((i) =>
        i.chave === chave
          ? {
              ...i,
              dados: { ...i.dados, [campo]: valor },
              situacao: null,
              erros: {},
            }
          : i,
      ),
    );
  }

  const conferidos =
    pendentes.length > 0 && pendentes.every((i) => i.situacao !== null);
  const aImportar = pendentes.filter(
    (i) => i.situacao === "pronto" || i.situacao === "ja_no_banco",
  );

  async function conferir() {
    if (pendentes.length === 0) return;
    setOcupado("conferindo");
    setAviso("");
    try {
      const r = await cliente.conferirImportacao(
        pendentes.map((i) => pessoaDoRh(i.dados, consentimento)),
      );
      const porChave = new Map(
        pendentes.map((i, n) => [i.chave, r.itens[n]] as const),
      );
      setItens((x) =>
        x.map((i) => {
          const c = porChave.get(i.chave);
          return c
            ? {
                ...i,
                situacao: c.situacao,
                erros: Object.fromEntries(
                  c.erros.map((e) => [e.campo, textoDoMotivo(e.motivo)]),
                ),
              }
            : i;
        }),
      );
    } catch {
      setAviso("Não foi possível conferir. Nada foi importado; tente de novo.");
    } finally {
      setOcupado(null);
    }
  }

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
    const resumo = resumoDaImportacao(resultados);
    avisar(
      resumo,
      resultados.some((r) => r.tipo === "falha") ? { tom: "erro" } : {},
    );
  }

  const titulo = vagaId
    ? `Importar currículos${tituloDaVaga ? ` para ${tituloDaVaga}` : " para a vaga"}`
    : "Importar currículos";

  function voltar() {
    guarda.solicitarSaida({
      executar: () =>
        onNavegar(
          vagaId
            ? { tela: "vaga", vagaId, aba: "candidatos", vista: "quadro" }
            : { tela: "banco" },
        ),
    });
  }

  const contagem = useMemo(() => {
    const c = { pronto: 0, ja_no_banco: 0, com_problema: 0 };
    for (const i of pendentes) if (i.situacao) c[i.situacao]++;
    return c;
  }, [pendentes]);

  return (
    <div className="recrut">
      <div className="recrut__cabecalho">
        <div>
          <h1 id={RECRUTAMENTO_TITULO_ID} tabIndex={-1}>
            {titulo}
          </h1>
          <p className="recrut__subtitulo">
            {vagaId
              ? "Cada pessoa entra no banco de talentos e em Inscritos desta vaga."
              : "Cada pessoa entra no banco de talentos da empresa."}{" "}
            Até {LIMITE_DE_ARQUIVOS} arquivos por vez, de até 10 MB cada (PDF,
            Word ou imagem). O nome vem do nome do arquivo: confira.
          </p>
        </div>
        <div className="recrut__acoes">
          <Button variant="secondary" onClick={voltar}>
            {vagaId ? "Voltar à vaga" : "Voltar ao banco"}
          </Button>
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
          <Button
            variant="primary"
            disabled={ocupado !== null || vagaFechada}
            onClick={() => entrada.current?.click()}
          >
            <IconeEnviarArquivo tamanho={16} />
            Escolher arquivos
          </Button>
        </div>
      </div>

      {vagaFechada ? (
        <p className="recrut__erro" role="alert">
          A vaga não está aberta. Reabra a vaga ou importe para o banco de
          talentos.
        </p>
      ) : null}
      {recusados.length > 0 ? (
        <div className="recrut__erro" role="alert">
          <p>
            {plural(recusados.length, "arquivo ficou", "arquivos ficaram")} de
            fora:
          </p>
          <ul>
            {recusados.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {itens.length === 0 ? (
        <p className="recrut__mudo">
          Escolha os arquivos para começar. Os dados de cada pessoa são
          preenchidos por você: o sistema não lê o conteúdo do currículo.
        </p>
      ) : (
        <ul className="recrut__arquivos" aria-label="Arquivos escolhidos">
          {itens.map((i) => (
            <LinhaDoArquivo
              key={i.chave}
              item={i}
              bloqueado={ocupado !== null || i.resultado?.tipo === "ok"}
              onMudar={(campo, valor) => mudar(i.chave, campo, valor)}
              onRemover={() =>
                setItens((x) => x.filter((y) => y.chave !== i.chave))
              }
            />
          ))}
        </ul>
      )}

      {pendentes.length > 0 ? (
        <section className="recrut__secao" aria-label="Importação">
          <label className="recrut__arquivo-campos">
            <input
              type="checkbox"
              checked={consentimento}
              onChange={(e) => setConsentimento(e.target.checked)}
            />
            <span>
              Confirmo que a empresa pode guardar estes currículos (a pessoa os
              enviou à empresa ou autorizou o uso em processos seletivos).
            </span>
          </label>
          {conferidos ? (
            <p className="recrut__mudo" role="status">
              {[
                plural(contagem.pronto, "pronto", "prontos"),
                `${contagem.ja_no_banco} já no banco (os dados são completados)`,
                plural(contagem.com_problema, "com problema", "com problema"),
              ].join(" · ")}
            </p>
          ) : null}
          {aviso ? (
            <p className="recrut__erro" role="alert">
              {aviso}
            </p>
          ) : null}
          <FormActions>
            <Button
              variant="secondary"
              disabled={ocupado !== null}
              onClick={() => void conferir()}
            >
              {ocupado === "conferindo" ? "Conferindo…" : "Conferir dados"}
            </Button>
            <Button
              variant="primary"
              disabled={
                ocupado !== null ||
                !conferidos ||
                aImportar.length === 0 ||
                !consentimento ||
                vagaFechada
              }
              onClick={() => void importar()}
            >
              {ocupado === "importando"
                ? "Importando…"
                : `Importar ${plural(aImportar.length, "currículo", "currículos")}`}
            </Button>
          </FormActions>
        </section>
      ) : itens.length > 0 ? (
        <p className="recrut__mudo" role="status">
          {resumoDaImportacao(itens.map((i) => i.resultado))}.
        </p>
      ) : null}
    </div>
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
  const r = item.resultado;
  return (
    <li className="recrut__arquivo">
      <div className="recrut__cabecalho">
        <span>
          <strong>{item.arquivo.name}</strong>{" "}
          <span className="recrut__mudo">
            {tamanhoLegivel(item.arquivo.size)}
          </span>
        </span>
        <span className="recrut__acoes">
          {r?.tipo === "ok" ? (
            <StatusBadge variant="success">
              {r.jaNoBanco ? "Importado (já estava no banco)" : "Importado"}
              {r.emVerificacao ? " · arquivo em verificação" : ""}
            </StatusBadge>
          ) : r?.tipo === "falha" ? (
            <StatusBadge variant="danger">{r.texto}</StatusBadge>
          ) : item.situacao ? (
            <StatusBadge variant={SITUACAO[item.situacao].variante}>
              {SITUACAO[item.situacao].rotulo}
            </StatusBadge>
          ) : null}
          {r?.tipo !== "ok" ? (
            <Button variant="subtle" disabled={bloqueado} onClick={onRemover}>
              <IconeRemover tamanho={16} />
              Remover
            </Button>
          ) : null}
        </span>
      </div>
      {r?.tipo !== "ok" ? (
        <CamposDaPessoa
          dados={item.dados}
          erros={item.erros}
          bloqueado={bloqueado}
          rotulo={item.arquivo.name}
          onMudar={onMudar}
        />
      ) : null}
    </li>
  );
}

/** Os campos da pessoa (importação, cadastro e edição no perfil). */
export function CamposDaPessoa({
  dados,
  erros,
  bloqueado,
  rotulo,
  onMudar,
}: {
  readonly dados: DadosDigitados;
  readonly erros: Record<string, string>;
  readonly bloqueado: boolean;
  /** Distingue os campos de cada arquivo para leitores de tela. */
  readonly rotulo: string;
  readonly onMudar: (campo: keyof DadosDigitados, valor: string) => void;
}) {
  const campo = (
    k: Exclude<keyof DadosDigitados, "uf" | "experiencia">,
    texto: string,
    extra: Record<string, unknown> = {},
  ) => (
    <label className="recrut__campo">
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
  return (
    <div className="recrut__arquivo-campos">
      {campo("nome", "Nome *")}
      {campo("sobrenome", "Sobrenome")}
      {campo("email", "E-mail *", { type: "email" })}
      {campo("telefone", "Telefone com DDD", { inputMode: "tel" })}
      {campo("cpf", "CPF", { inputMode: "numeric" })}
      {campo("cidade", "Cidade")}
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

/** D-39: cadastrar uma pessoa no banco, sem currículo. */
export function JanelaDeCadastrarPessoa({
  cliente,
  aberta,
  onFechar,
  onFeito,
}: {
  readonly cliente: ClienteDoRecrutamento;
  readonly aberta: boolean;
  readonly onFechar: () => void;
  readonly onFeito: (r: { id: string; jaNoBanco: boolean }) => void;
}) {
  const [d, setD] = useState<DadosDigitados>(DADOS_VAZIOS);
  const [consentimento, setConsentimento] = useState(false);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [ocupado, setOcupado] = useState(false);
  const [geral, setGeral] = useState("");

  useEffect(() => {
    if (!aberta) return;
    setD(DADOS_VAZIOS);
    setConsentimento(false);
    setErros({});
    setGeral("");
  }, [aberta]);

  async function salvar() {
    if (!consentimento) {
      setGeral("Confirme a base legal para guardar os dados.");
      return;
    }
    setOcupado(true);
    setErros({});
    setGeral("");
    try {
      onFeito(await cliente.cadastrarPessoa(pessoaDoRh(d, true)));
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

  const alterado = JSON.stringify(d) !== JSON.stringify(DADOS_VAZIOS);
  return (
    <Dialog
      aberto={aberta}
      titulo="Cadastrar pessoa"
      descricao="Entra no banco de talentos sem currículo. Nome e e-mail são obrigatórios."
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
            disabled={ocupado || !consentimento}
          >
            Cadastrar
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
          onMudar={(k, v) => setD((x) => ({ ...x, [k]: v }))}
        />
        <label className="recrut__arquivo-campos">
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

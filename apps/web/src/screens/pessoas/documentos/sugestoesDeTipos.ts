import type {
  RespostaTipoDocumento,
  TipoDocumentoPersonalizadoApi,
} from "../../../api/colaboradoresClient";

/**
 * T217 (R1-06) — sugestões ao digitar o nome de um tipo próprio: um
 * catálogo próprio de documentos que empresas costumam pedir além da lista
 * do vínculo, com a orientação e o jeito de responder já preenchidos (tudo
 * editável). Busca sem diferenciar maiúsculas nem acentos; o que a empresa já
 * tem ativo não é sugerido de novo.
 */

export interface SugestaoDeTipo {
  readonly nome: string;
  readonly orientacao: string;
  readonly resposta: RespostaTipoDocumento;
  readonly frenteVerso?: boolean;
}

export const SUGESTOES_DE_TIPOS: readonly SugestaoDeTipo[] = [
  {
    nome: "Cartão do SUS",
    orientacao: "Informe os 15 números do cartão.",
    resposta: "texto",
  },
  {
    nome: "PIS/PASEP ou NIS",
    orientacao: "O número aparece no aplicativo da Carteira de Trabalho.",
    resposta: "texto",
  },
  {
    nome: "Chave Pix para pagamento",
    orientacao: "CPF, e-mail, telefone ou chave aleatória em seu nome.",
    resposta: "texto",
  },
  {
    nome: "Comprovante de conta bancária",
    orientacao: "Cartão, extrato ou tela do aplicativo com agência e conta.",
    resposta: "arquivo",
  },
  {
    nome: "Certificado de curso ou treinamento",
    orientacao: "Exigido para o cargo; envie o certificado completo.",
    resposta: "arquivo",
  },
  {
    nome: "Registro em conselho profissional",
    orientacao: "Carteira do conselho de classe, dos dois lados.",
    resposta: "arquivo",
    frenteVerso: true,
  },
  {
    nome: "Carteira de motorista (CNH)",
    orientacao: "Para cargos que dirigem veículo da empresa.",
    resposta: "arquivo",
    frenteVerso: true,
  },
  {
    nome: "Carteira de vacinação",
    orientacao: "A carteira da própria pessoa, com as doses registradas.",
    resposta: "arquivo",
  },
  {
    nome: "Certidão de antecedentes criminais",
    orientacao: "Emitida pela internet nos últimos 90 dias.",
    resposta: "arquivo",
  },
  {
    nome: "Termo de confidencialidade assinado",
    orientacao: "Baixe o modelo, assine e envie de volta.",
    resposta: "arquivo",
  },
  {
    nome: "Termo de entrega de EPI",
    orientacao: "Assinado na entrega dos equipamentos de proteção.",
    resposta: "arquivo",
  },
  {
    nome: "Declaração de dependentes para o IR",
    orientacao: "Quem a pessoa declara como dependente no Imposto de Renda.",
    resposta: "arquivo",
  },
];

const semAcento = (texto: string) =>
  texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("pt-BR").trim();

/**
 * Até `limite` sugestões cujo nome contém o que foi digitado (ao menos 2
 * letras), sem as que já existem como tipo ativo da empresa.
 */
export function sugestoesPara(
  digitado: string,
  existentes: readonly Pick<
    TipoDocumentoPersonalizadoApi,
    "nome" | "arquivado"
  >[],
  limite = 5,
): SugestaoDeTipo[] {
  const busca = semAcento(digitado);
  if (busca.length < 2) return [];
  const ocupados = new Set(
    existentes.filter((t) => !t.arquivado).map((t) => semAcento(t.nome)),
  );
  return SUGESTOES_DE_TIPOS.filter(
    (s) =>
      semAcento(s.nome).includes(busca) && !ocupados.has(semAcento(s.nome)),
  ).slice(0, limite);
}

/**
 * T232 — regras puras da ficha do candidato: a pergunta do roteiro de
 * entrevista criada pelo RH (sem IA), a anotação da resposta e o documento
 * extra da candidatura ("Que documento é?"). Recusa com o código estável
 * `dados_invalidos` e os campos (nunca o valor enviado).
 */
import { RecusaDoRecrutamentoException } from "./recusa-do-recrutamento";
import {
  textoLimpo,
  textoLongo,
  type ErroDoCampo,
} from "./regras-recrutamento";

/** Os blocos do roteiro, na ordem da entrevista. */
export const BLOCOS_DO_ROTEIRO = ["experiencia", "pontos", "fit"] as const;
export type BlocoDoRoteiro = (typeof BLOCOS_DO_ROTEIRO)[number];

export const LIMITES_DO_ROTEIRO = {
  perguntaMin: 3,
  pergunta: 500,
  verifica: 80,
  sinal: 120,
  sinais: 5,
  anotacao: 4000,
} as const;

export interface PerguntaDoRoteiro {
  readonly bloco: BlocoDoRoteiro;
  readonly pergunta: string;
  readonly verifica: string | null;
  readonly bomSinal: string[];
  readonly alerta: string[];
}

const tamanho = (t: string) => [...t].length;

function sinais(bruto: unknown, campo: string, erros: ErroDoCampo[]): string[] {
  if (bruto === undefined || bruto === null) return [];
  if (!Array.isArray(bruto)) {
    erros.push({ campo, motivo: "invalido" });
    return [];
  }
  const itens = bruto.map(textoLimpo).filter((s) => s !== "");
  if (itens.length > LIMITES_DO_ROTEIRO.sinais) {
    erros.push({ campo, motivo: "muitos" });
  } else if (itens.some((s) => tamanho(s) > LIMITES_DO_ROTEIRO.sinal)) {
    erros.push({ campo, motivo: "longo" });
  }
  return itens;
}

/** A pergunta do roteiro enviada pelo RH (criar ou editar). */
export function perguntaDoRoteiro(corpo: unknown): PerguntaDoRoteiro {
  const c = (
    typeof corpo === "object" && corpo !== null ? corpo : {}
  ) as Record<string, unknown>;
  const erros: ErroDoCampo[] = [];
  const pergunta = textoLongo(c.pergunta);
  if (tamanho(pergunta) < LIMITES_DO_ROTEIRO.perguntaMin) {
    erros.push({
      campo: "pergunta",
      motivo: pergunta === "" ? "obrigatorio" : "curto",
    });
  } else if (tamanho(pergunta) > LIMITES_DO_ROTEIRO.pergunta) {
    erros.push({ campo: "pergunta", motivo: "longo" });
  }
  const bloco = (BLOCOS_DO_ROTEIRO as readonly unknown[]).includes(c.bloco)
    ? (c.bloco as BlocoDoRoteiro)
    : null;
  if (!bloco) erros.push({ campo: "bloco", motivo: "invalido" });
  const verifica = textoLimpo(c.verifica);
  if (tamanho(verifica) > LIMITES_DO_ROTEIRO.verifica) {
    erros.push({ campo: "verifica", motivo: "longo" });
  }
  const bomSinal = sinais(c.bomSinal, "bomSinal", erros);
  const alerta = sinais(c.alerta, "alerta", erros);
  if (erros.length > 0 || !bloco) {
    throw new RecusaDoRecrutamentoException("dados_invalidos", erros);
  }
  return {
    bloco,
    pergunta,
    verifica: verifica === "" ? null : verifica,
    bomSinal,
    alerta,
  };
}

/** A anotação da resposta (vazia apaga). */
export function anotacaoDaPergunta(bruto: unknown): string | null {
  const texto = textoLongo(bruto);
  if (tamanho(texto) > LIMITES_DO_ROTEIRO.anotacao) {
    throw new RecusaDoRecrutamentoException("dados_invalidos", [
      { campo: "texto", motivo: "longo" },
    ]);
  }
  return texto === "" ? null : texto;
}

/**
 * Os documentos da lista ("Que documento é?"). `outro` pede um nome
 * (2 a 80 letras).
 */
export const TIPOS_DE_DOCUMENTO = {
  ctps_digital: "Carteira de Trabalho Digital",
  identidade: "Documento de identidade",
  cpf: "CPF",
  pis: "PIS/PASEP ou NIS",
  titulo_eleitor: "Título de eleitor",
  reservista: "Certificado de reservista",
  comprovante_residencia: "Comprovante de residência",
  certidao_civil: "Certidão de nascimento ou casamento",
  foto_3x4: "Foto 3x4",
  escolaridade: "Comprovante de escolaridade",
  exame_admissional: "Exame admissional (ASO)",
  dados_bancarios: "Dados bancários",
  certidao_filhos: "Certidão de nascimento dos filhos",
  vacinacao_filhos: "Caderneta de vacinação dos filhos",
} as const;

export const ROTULO_MINIMO = 2;
export const ROTULO_MAXIMO = 80;

/** O tipo e o nome do documento extra; recusa o que não serve. */
export function documentoDaCandidatura(
  tipo: unknown,
  rotulo: unknown,
): { tipo: string; rotulo: string } {
  if (typeof tipo === "string" && tipo in TIPOS_DE_DOCUMENTO) {
    return {
      tipo,
      rotulo: TIPOS_DE_DOCUMENTO[tipo as keyof typeof TIPOS_DE_DOCUMENTO],
    };
  }
  if (tipo === "outro") {
    const nome = textoLimpo(rotulo);
    if (tamanho(nome) < ROTULO_MINIMO || tamanho(nome) > ROTULO_MAXIMO) {
      throw new RecusaDoRecrutamentoException("dados_invalidos", [
        {
          campo: "rotulo",
          motivo:
            nome === ""
              ? "obrigatorio"
              : tamanho(nome) < ROTULO_MINIMO
                ? "curto"
                : "longo",
        },
      ]);
    }
    return { tipo: "outro", rotulo: nome };
  }
  throw new RecusaDoRecrutamentoException("dados_invalidos", [
    { campo: "tipo", motivo: "invalido" },
  ]);
}

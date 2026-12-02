/**
 * T224 — apoio dos testes das telas Meus dados, Editar, Férias, Solicitações
 * e Alterar senha: o contexto do Portal com um perfil sintético.
 */
import type { ReactNode } from "react";
import { vi } from "vitest";
import type { DadosDoPortal, PerfilDoPortal } from "../../api/portalClient";
import { ProvedorDoPortal, type ContextoDoPortal } from "./contextoDoPortal";

export const PERFIL_SINTETICO: PerfilDoPortal = {
  nome: "Ana Sintética Souza",
  emailLogin: "ana.sintetica@example.test",
  empresa: { nome: "Empresa Sintética", codigo: "SIN", cnpj: null },
  temEscala: false,
  cargo: "Analista",
  departamento: "Operações",
  tipoVinculo: "clt",
  admissao: "2024-03-10",
  matricula: "001",
  pendencias: { pesquisas: 0, pedidosEmAberto: 0, alteracaoPendente: false },
};

export function contextoFalso(
  extra: Partial<ContextoDoPortal> = {},
): ContextoDoPortal {
  return {
    perfil: PERFIL_SINTETICO,
    recarregarPerfil: vi.fn(),
    navegar: vi.fn(),
    abrirAlterarSenha: vi.fn(),
    sair: vi.fn(),
    celular: false,
    ...extra,
  };
}

export function comPortal(ui: ReactNode, contexto = contextoFalso()) {
  return <ProvedorDoPortal value={contexto}>{ui}</ProvedorDoPortal>;
}

export const DADOS_SINTETICOS: DadosDoPortal = {
  nomeCompleto: "Ana Sintética Souza",
  contasBancarias: [],
  formacoes: [],
  pessoais: {
    dataNascimento: "1990-01-15",
    genero: "feminino",
    estadoCivil: null,
    cpf: "52998224725",
    rg: null,
  },
  contatos: {
    emailPessoal: "ana.sintetica@example.test",
    celular: "+5511900000000",
    telefone: null,
  },
  endereco: {
    cep: "01001000",
    logradouro: "Rua Sintética",
    numero: "10",
    complemento: null,
    bairro: "Centro",
    cidade: "São Paulo",
    estado: "SP",
  },
  emergencia: { nome: null, telefone: null },
  contrato: {
    tipo: "clt",
    cargo: "Analista",
    admissao: "2024-03-10",
    matricula: "001",
    jornadaSemanalHoras: 44,
    escala: null,
  },
  pendente: null,
  ultimaDecidida: null,
  salarios: [],
  dependentes: [],
};

/**
 * T220 — listas fechadas e regras do cadastro do colaborador usadas fora da
 * tela do Novo colaborador (importação por planilha, ficha, listagem). Eram
 * definidas em `NovaAdmissaoScreen.tsx`, que continua a reexportá-las; vivem
 * aqui para que módulos puros (como o leitor da planilha) não carreguem a
 * tela inteira.
 */

export const OPCOES_NIVEL = [
  { codigo: "sem_nivel", rotulo: "Sem nível" },
  { codigo: "primeiro_emprego", rotulo: "Primeiro emprego" },
  { codigo: "junior", rotulo: "Júnior" },
  { codigo: "pleno", rotulo: "Pleno" },
  { codigo: "senior", rotulo: "Sênior" },
  { codigo: "lider_tecnico", rotulo: "Líder técnico" },
  { codigo: "coordenador", rotulo: "Coordenador" },
  { codigo: "gerente", rotulo: "Gerente" },
  { codigo: "head", rotulo: "Head" },
  { codigo: "diretor", rotulo: "Diretor" },
  { codigo: "vp", rotulo: "VP" },
  { codigo: "c_level", rotulo: "C-Level" },
] as const;

/** Escalas: nome e descrição (dias de trabalho no mês). */
export const OPCOES_ESCALA = [
  { codigo: "nao_informada", nome: "Não informada", descricao: "" },
  {
    codigo: "5x2",
    nome: "5x2",
    descricao: "Dias fixos na semana · Segunda a sexta, folga sábado e domingo",
  },
  {
    codigo: "6x1",
    nome: "6x1",
    descricao:
      "Dias fixos na semana · Seis dias de trabalho e uma folga · 26 dias no mês",
  },
  {
    codigo: "semana_espanhola",
    nome: "Semana espanhola",
    descricao:
      "Dias fixos na semana · Semanas de 5 e 6 dias alternadas (sábado sim, sábado não) · 24 dias no mês",
  },
  {
    codigo: "4x3",
    nome: "4x3",
    descricao:
      "Dias fixos na semana · Quatro dias de trabalho e três de folga · 17 dias no mês",
  },
  {
    codigo: "fim_de_semana",
    nome: "Fim de semana",
    descricao: "Dias fixos na semana · Só sábado e domingo · 9 dias no mês",
  },
  {
    codigo: "5x1",
    nome: "5x1",
    descricao:
      "Revezamento em dias · Cinco dias de trabalho e uma folga, em rodízio · 25 dias no mês",
  },
  {
    codigo: "6x2",
    nome: "6x2",
    descricao:
      "Revezamento em dias · Seis dias de trabalho e duas folgas · 23 dias no mês",
  },
  {
    codigo: "4x2",
    nome: "4x2",
    descricao:
      "Revezamento em dias · Quatro dias de trabalho e duas folgas · 20 dias no mês",
  },
  {
    codigo: "2x2",
    nome: "2x2",
    descricao:
      "Revezamento em dias · Dois dias de trabalho e dois de folga · 15 dias no mês",
  },
  {
    codigo: "3x3",
    nome: "3x3",
    descricao:
      "Revezamento em dias · Três dias de trabalho e três de folga · 15 dias no mês",
  },
  {
    codigo: "4x4",
    nome: "4x4",
    descricao:
      "Revezamento em dias · Quatro dias de trabalho e quatro de folga · 15 dias no mês",
  },
  {
    codigo: "12x36",
    nome: "12x36",
    descricao:
      "Plantão em horas · 12 horas de trabalho e 36 de descanso · 15 dias no mês",
  },
  {
    codigo: "12x60",
    nome: "12x60",
    descricao:
      "Plantão em horas · 12 horas de trabalho e 60 de descanso · 10 dias no mês",
  },
  {
    codigo: "12x72",
    nome: "12x72",
    descricao:
      "Plantão em horas · 12 horas de trabalho e 72 de descanso · 9 dias no mês",
  },
  {
    codigo: "18x36",
    nome: "18x36",
    descricao:
      "Plantão em horas · 18 horas de trabalho e 36 de descanso · 13 dias no mês",
  },
  {
    codigo: "24x48",
    nome: "24x48",
    descricao:
      "Plantão em horas · 24 horas de trabalho e 48 de descanso · 10 dias no mês",
  },
  {
    codigo: "24x72",
    nome: "24x72",
    descricao:
      "Plantão em horas · 24 horas de trabalho e 72 de descanso · 8 dias no mês",
  },
  {
    codigo: "7x7",
    nome: "7x7",
    descricao:
      "Embarque e alojamento · Sete dias embarcado e sete de folga · 15 dias no mês",
  },
  {
    codigo: "14x14",
    nome: "14x14",
    descricao:
      "Embarque e alojamento · 14 dias embarcado e 14 de folga · 15 dias no mês",
  },
  {
    codigo: "14x21",
    nome: "14x21",
    descricao:
      "Embarque e alojamento · 14 dias embarcado e 21 de folga · 12 dias no mês",
  },
  {
    codigo: "15x15",
    nome: "15x15",
    descricao:
      "Embarque e alojamento · 15 dias de trabalho e 15 de folga · 15 dias no mês",
  },
  {
    codigo: "20x10",
    nome: "20x10",
    descricao:
      "Embarque e alojamento · 20 dias de trabalho e 10 de folga · 20 dias no mês",
  },
  {
    codigo: "21x21",
    nome: "21x21",
    descricao:
      "Embarque e alojamento · 21 dias de trabalho e 21 de folga · 15 dias no mês",
  },
  {
    codigo: "28x28",
    nome: "28x28",
    descricao:
      "Embarque e alojamento · 28 dias de trabalho e 28 de folga · 15 dias no mês",
  },
  {
    codigo: "outra",
    nome: "Outra",
    descricao: "Outra · Escala diferente: benefícios usam os dias úteis do mês",
  },
] as const;

/** Gênero em lista fechada (o código vai ao servidor). */
export const OPCOES_GENERO = [
  { codigo: "feminino", rotulo: "Feminino" },
  { codigo: "masculino", rotulo: "Masculino" },
  { codigo: "outro", rotulo: "Não binário" },
  { codigo: "prefiro_nao_informar", rotulo: "Prefiro não informar" },
] as const;

/** Estado civil: o texto da opção é o que fica gravado. */
export const OPCOES_ESTADO_CIVIL = [
  "Solteiro(a)",
  "Casado(a)",
  "Divorciado(a)",
  "Viúvo(a)",
  "União estável",
] as const;

/** Dígitos verificadores do CPF (a mesma regra do servidor). */
export function cpfValido(digitos: string): boolean {
  if (!/^\d{11}$/.test(digitos) || /^(\d)\1{10}$/.test(digitos)) return false;
  const n = [...digitos].map(Number);
  const dv = (quantos: number) => {
    let soma = 0;
    for (let i = 0; i < quantos; i++) soma += n[i]! * (quantos + 1 - i);
    const resto = (soma * 10) % 11;
    return resto === 10 ? 0 : resto;
  };
  return dv(9) === n[9] && dv(10) === n[10];
}

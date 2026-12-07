/**
 * T232 — Página de carreiras de exemplo ("Ver um exemplo" na criação da
 * página). Empresa, vagas e textos fictícios, montados no navegador: nada
 * vai ao servidor.
 */
import type {
  CarreirasPublicas,
  ResumoDaVagaPublica,
} from "../../api/recrutamentoPublicoClient";

const DIA = 24 * 60 * 60 * 1000;

function vaga(
  codigo: string,
  titulo: string,
  extra: Partial<ResumoDaVagaPublica>,
  diasAtras: number,
  agora: Date,
): ResumoDaVagaPublica {
  return {
    codigo,
    slug: titulo
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, ""),
    titulo,
    area: null,
    areaNome: null,
    nivelNome: null,
    modeloNome: "Presencial",
    regimeNome: "CLT",
    cidade: "Curitiba",
    uf: "PR",
    publicadaEm: new Date(agora.getTime() - diasAtras * DIA).toISOString(),
    salario: null,
    ...extra,
  };
}

export function carreirasDeExemplo(
  agora: Date = new Date(),
): CarreirasPublicas {
  return {
    empresa: {
      nome: "Empresa Exemplo",
      cidade: "Curitiba",
      uf: "PR",
      porte: "11_50",
    },
    pagina: {
      codigo: "000000",
      slug: "empresa-exemplo",
      bancoAberto: true,
      marca: {
        nome: "Empresa Exemplo",
        frase: "Comércio e serviços desde 2010",
        cor: null,
        corTexto: null,
        logo: false,
        capa: false,
        versao: "exemplo",
      },
      contato: "Fale com o RH pelo canal informado na vaga.",
      apresentacao:
        "Somos uma empresa fictícia, criada só para mostrar como fica a página. Aqui entra um texto curto sobre a empresa: o que ela faz, como é o dia a dia e o que valoriza nas pessoas.",
      informacoes: [
        "Horário flexível",
        "Plano de saúde",
        "Vale-refeição",
        "Treinamentos internos",
      ],
      site: "https://www.example.com",
      linkedin: "https://www.example.com/linkedin",
      instagram: "https://www.example.com/instagram",
      youtube: null,
      facebook: null,
      textoConvite: null,
    },
    vagas: [
      vaga(
        "900001",
        "Analista de Departamento Pessoal",
        {
          area: "rh",
          areaNome: "Recursos Humanos",
          nivelNome: "Pleno",
          modeloNome: "Híbrido",
          salario: { minimo: 4200, maximo: 5200 },
        },
        2,
        agora,
      ),
      vaga(
        "900002",
        "Atendente de loja",
        {
          area: "comercial",
          areaNome: "Comercial",
          nivelNome: "Júnior",
          salario: { minimo: 2100, maximo: null },
        },
        5,
        agora,
      ),
      vaga(
        "900003",
        "Analista de Marketing",
        {
          area: "marketing",
          areaNome: "Marketing",
          nivelNome: "Sênior",
          modeloNome: "Remoto",
          cidade: null,
          uf: null,
        },
        9,
        agora,
      ),
    ],
  };
}

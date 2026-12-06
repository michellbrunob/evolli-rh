/**
 * T231 — regras puras da fatia 2 do Recrutamento: resumo do envio da
 * pesquisa, endereço da página de carreiras, formulário do editor, dados da
 * importação e do cadastro, planilhas sem CPF e o resumo dos indicadores.
 * Dados sintéticos.
 */
import { describe, expect, it } from "vitest";
import type {
  CandidatoParaExportar,
  IndicadoresDaVaga,
  PaginaDoEditor,
  TalentoParaExportar,
} from "../../api/recrutamentoClient";
import { lerAbasXlsx } from "../pessoas/importacao/planilhaXlsx";
import {
  planilhaDeCandidatos,
  planilhaDoBanco,
  resumoDosIndicadores,
} from "./arquivosDoRecrutamento";
import {
  DADOS_VAZIOS,
  nomeSugerido,
  pessoaDoRh,
  problemaDoArquivo,
  resumoDaImportacao,
  textoDoMotivo,
} from "./ImportarCurriculos";
import { edicaoDe, limparEndereco, textoDoEndereco } from "./PaginaDeCarreiras";
import { resumoDoEnvio } from "./PesquisaAoCandidato";
import { detalhesDoCartaz } from "./regrasDoRecrutamento";

describe("T231 — resumo do envio da pesquisa", () => {
  it("conta enviados, já recebidos, sem CPF e fora do processo, com plural", () => {
    expect(
      resumoDoEnvio({
        enviadas: 1,
        jaTinham: 0,
        semCpf: 0,
        foraDoProcesso: 0,
        naFila: 1,
      }),
    ).toBe("1 convite enviado");
    expect(
      resumoDoEnvio({
        enviadas: 3,
        jaTinham: 2,
        semCpf: 1,
        foraDoProcesso: 1,
        naFila: 3,
      }),
    ).toBe(
      "3 convites enviados · 2 candidatos já tinham recebido · 1 candidato sem CPF · 1 candidato fora do processo (reprovado ou contratado)",
    );
    expect(
      resumoDoEnvio({
        enviadas: 0,
        jaTinham: 1,
        semCpf: 0,
        foraDoProcesso: 0,
        naFila: 0,
      }),
    ).toBe("Nenhum convite novo · 1 candidato já tinha recebido");
  });
});

describe("T231 — endereço da página de carreiras", () => {
  it("limpa acentos, maiúsculas e símbolos", () => {
    expect(limparEndereco("Empresa Ação & Cia")).toBe("empresa-acao-cia");
    expect(limparEndereco("a".repeat(80))).toHaveLength(60);
  });

  it("cada motivo tem o seu texto; livre não tem texto", () => {
    expect(textoDoEndereco(null)).toBe("");
    expect(textoDoEndereco("curto")).toMatch(/pelo menos 3/);
    expect(textoDoEndereco("longo")).toMatch(/no máximo 60/);
    expect(textoDoEndereco("sem_letra")).toMatch(/letra/);
    expect(textoDoEndereco("em_uso")).toMatch(/em uso/);
  });

  it("o formulário traz o guardado, as informações uma por linha e as vagas fora", () => {
    const d: PaginaDoEditor = {
      pagina: {
        codigo: "1234",
        slug: "empresa-teste",
        nomeNaPagina: null,
        frase: "Frase",
        apresentacao: null,
        informacoes: ["Um", "Dois"],
        corMarca: "#112233",
        site: null,
        linkedin: null,
        instagram: null,
        youtube: null,
        contato: null,
        ordemVagas: "area",
        bancoAberto: false,
        textoConvite: null,
        logo: false,
        capa: false,
        versao: "x",
      },
      sugestao: "outra",
      vagas: [
        {
          id: "v1",
          titulo: "A",
          area: null,
          cidade: null,
          uf: null,
          publicadaEm: null,
          ocultaNaCarreira: true,
        },
        {
          id: "v2",
          titulo: "B",
          area: null,
          cidade: null,
          uf: null,
          publicadaEm: null,
          ocultaNaCarreira: false,
        },
      ],
    };
    const f = edicaoDe(d);
    expect(f.slug).toBe("empresa-teste");
    expect(f.informacoes).toBe("Um\nDois");
    expect(f.nomeNaPagina).toBe("");
    expect(f.bancoAberto).toBe(false);
    expect(f.ordemVagas).toBe("area");
    expect(f.vagasOcultas).toEqual(["v1"]);
    expect(edicaoDe({ ...d, pagina: null }).slug).toBe("outra");
  });
});

describe("T231 — importação e cadastro pelo RH", () => {
  it("só o preenchido vai ao servidor; CPF só com dígitos", () => {
    expect(
      pessoaDoRh(
        { ...DADOS_VAZIOS, nome: " Ana ", email: "a@exemplo.test" },
        false,
      ),
    ).toEqual({ nome: "Ana", email: "a@exemplo.test", consentimento: false });
    expect(
      pessoaDoRh(
        {
          ...DADOS_VAZIOS,
          nome: "Ana",
          email: "a@exemplo.test",
          cpf: "123.456.789-09",
          uf: "MG",
          experiencia: "ate_2_anos",
        },
        true,
      ),
    ).toEqual({
      nome: "Ana",
      email: "a@exemplo.test",
      cpf: "12345678909",
      uf: "MG",
      experiencia: "ate_2_anos",
      consentimento: true,
    });
  });

  it("recusa formato, arquivo vazio e acima de 10 MB", () => {
    expect(problemaDoArquivo("cv.pdf", 1000)).toBeNull();
    expect(problemaDoArquivo("CV.DOCX", 1000)).toBeNull();
    expect(problemaDoArquivo("foto.heic", 1000)).toBeNull();
    expect(problemaDoArquivo("cv.exe", 1000)).toBe("Formato não aceito.");
    expect(problemaDoArquivo("cv", 1000)).toBe("Formato não aceito.");
    expect(problemaDoArquivo("cv.pdf", 0)).toBe("O arquivo está vazio.");
    expect(problemaDoArquivo("cv.pdf", 10 * 1024 * 1024)).toBeNull();
    expect(problemaDoArquivo("cv.pdf", 10 * 1024 * 1024 + 1)).toBe(
      "Passa de 10 MB.",
    );
  });

  it("o resumo conta importados e falhas com plural", () => {
    expect(
      resumoDaImportacao([
        { tipo: "ok", jaNoBanco: false, emVerificacao: false },
        { tipo: "ok", jaNoBanco: true, emVerificacao: true },
        { tipo: "falha", texto: "x" },
        null,
      ]),
    ).toBe("2 currículos importados · 1 falhou");
    expect(resumoDaImportacao([null])).toBe("Nenhum currículo importado");
  });

  it("o nome sugerido sai do nome do arquivo, sem as palavras de currículo", () => {
    expect(nomeSugerido("CV_ana_DE_souza-2026.pdf")).toEqual({
      nome: "Ana",
      sobrenome: "de Souza",
    });
    expect(nomeSugerido("curriculo.docx")).toEqual({ nome: "", sobrenome: "" });
    expect(nomeSugerido("Bia")).toEqual({ nome: "Bia", sobrenome: "" });
  });

  it("repetido no lote tem texto próprio", () => {
    expect(textoDoMotivo("repetido")).toMatch(/Repetido/);
    expect(textoDoMotivo("qualquer")).toBe("Confira o valor.");
  });
});

describe("T231 — cartaz e planilhas", () => {
  it("o cartaz traz área, nível, local e regime, sem datas", () => {
    expect(
      detalhesDoCartaz({
        area: "ti",
        nivel: null,
        modeloTrabalho: "presencial",
        cidade: "Cidade Teste",
        uf: "MG",
        regime: "clt",
      }),
    ).toBe("TI · Presencial · Cidade Teste – MG · CLT");
  });

  it("as planilhas de candidatos e do banco não têm coluna de CPF", async () => {
    const c: CandidatoParaExportar = {
      nome: "Ana",
      sobrenome: "Teste",
      email: "ana@exemplo.test",
      telefone: null,
      cidade: null,
      uf: null,
      etapa: "triagem",
      etapaDesde: "2026-11-01T12:00:00.000Z",
      criadoEm: "2026-11-01T12:00:00.000Z",
      origem: "importacao",
      experiencia: null,
      reprovadaEm: null,
      motivo: null,
      contratado: false,
    };
    const t: TalentoParaExportar = {
      nome: "Bia",
      sobrenome: null,
      email: "bia@exemplo.test",
      telefone: null,
      cidade: null,
      uf: null,
      cargoDesejado: null,
      experiencia: null,
      origem: "cadastrado_rh",
      criadoEm: "2026-11-01T12:00:00.000Z",
      situacao: "sem_processo",
      ultimaVaga: null,
      etapaAtual: null,
      vagas: 0,
    };
    const agora = new Date("2026-11-11T12:00:00.000Z");
    const cand = await lerAbasXlsx(planilhaDeCandidatos("Vaga", [c], agora));
    const banco = await lerAbasXlsx(planilhaDoBanco([t], agora));
    for (const abas of [cand, banco]) {
      const cabecalho = Object.values(abas)[0]![0]!;
      expect(cabecalho.join("|")).not.toMatch(/CPF|CEP|Bairro/i);
    }
    const linha = cand["Candidatos"]![1]!;
    expect(linha[0]).toBe("Ana Teste");
    expect(linha).toContain("Importação");
    expect(banco["Banco de talentos"]![1]).toContain("Cadastrado pelo RH");
  });

  it("T232 — planilha do banco: uma linha por candidatura e a aba Resumo", async () => {
    const base: TalentoParaExportar = {
      nome: "Caio",
      sobrenome: "Teste",
      email: "caio@exemplo.test",
      telefone: null,
      cidade: "Curitiba",
      uf: "PR",
      cargoDesejado: null,
      experiencia: null,
      origem: "candidatura",
      criadoEm: "2026-10-01T12:00:00.000Z",
      situacao: "ja_participou",
      ultimaVaga: null,
      etapaAtual: null,
      vagas: 2,
      candidaturas: [
        {
          vaga: "Vaga A",
          vagaCidade: "Curitiba",
          vagaUf: "PR",
          vagaSituacao: "publicada",
          etapa: "reprovados",
          etapaDesde: "2026-11-01T12:00:00.000Z",
          criadoEm: "2026-10-30T12:00:00.000Z",
          reprovadaEm: "2026-11-05T12:00:00.000Z",
          contratado: false,
          motivo: "Perfil diferente",
        },
        {
          vaga: "Vaga B",
          vagaCidade: null,
          vagaUf: null,
          vagaSituacao: "encerrada",
          etapa: "entrevista",
          etapaDesde: "2026-11-08T12:00:00.000Z",
          criadoEm: "2026-11-01T12:00:00.000Z",
          reprovadaEm: null,
          contratado: false,
          motivo: null,
        },
      ],
    };
    const semVaga: TalentoParaExportar = {
      ...base,
      nome: "Dani",
      email: "dani@exemplo.test",
      candidaturas: [],
    };
    const agora = new Date("2026-11-11T12:00:00.000Z");
    const abas = await lerAbasXlsx(planilhaDoBanco([base, semVaga], agora));
    const linhas = abas["Banco de talentos"]!;
    expect(linhas).toHaveLength(4);
    const cab = linhas[0]!;
    const col = (l: readonly unknown[], nome: string) => l[cab.indexOf(nome)];
    const [a, b, d] = [linhas[1]!, linhas[2]!, linhas[3]!];
    expect(col(a, "Vaga")).toBe("Vaga A");
    expect(col(a, "Local da vaga")).toBe("Curitiba, PR");
    expect(col(a, "Resultado")).toBe("Reprovado");
    expect(col(a, "Motivo da reprovação")).toBe("Perfil diferente");
    // Até a reprovação: 4 dias na etapa, 6 no processo.
    expect(String(col(a, "Dias na etapa"))).toBe("4");
    expect(String(col(a, "Dias no processo"))).toBe("6");
    expect(col(b, "Situação da vaga")).toBe("Encerrada");
    expect(col(b, "Resultado")).toBe("Vaga encerrada");
    expect(String(col(b, "Dias na etapa"))).toBe("3");
    expect(col(d, "Nome")).toBe("Dani Teste");
    expect(col(d, "Vaga")).toBe("Banco de talentos");
    const resumo = abas["Resumo"]!.map((l) => l.map(String).join("|"));
    expect(resumo).toContain("Talentos únicos|2");
    expect(resumo).toContain("Total de candidaturas|2");
    expect(resumo).toContain("Etapa: Entrevista|1");
  });

  it("o resumo dos indicadores usa traço sem dado e plural nos dias", () => {
    const i = {
      total: 3,
      ultimos7: 1,
      emAndamento: 2,
      semTriagem: 1,
      taxaAprovacao: null,
      tempoAteDecidir: 1,
      gargalo: { etapa: "triagem", dias: 4 },
      diasSemCandidatura: 0,
      tempoAberta: { dias: 10, mediaEmpresa: null },
      reprovacoes: { total: 1, retornoPorEmail: 100 },
    } as unknown as IndicadoresDaVaga;
    const r = Object.fromEntries(resumoDosIndicadores(i));
    expect(r["Taxa de aprovação"]).toBe("—");
    expect(r["Tempo médio até decidir"]).toBe("1 dia");
    expect(r["Etapa mais lenta"]).toBe("Triagem (4 dias)");
    expect(r["Média da empresa para contratar"]).toBe("—");
    expect(r["Reprovações com retorno por e-mail"]).toBe("100%");
  });
});

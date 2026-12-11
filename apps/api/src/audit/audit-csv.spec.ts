import { montarCsvAuditoria } from "./audit-csv";
import type { EventoDeAuditoriaConsultado } from "./audit.service";

function evento(
  parcial: Partial<EventoDeAuditoriaConsultado> = {},
): EventoDeAuditoriaConsultado {
  return {
    id: "evt-1",
    occurredAt: new Date("2026-12-11T15:04:05.000Z"),
    actorType: "user",
    actorUserId: "user-1",
    actorSystemId: null,
    actorRole: "master_tecnico",
    companyId: "empresa-1",
    unitId: null,
    teamId: null,
    action: "pessoas_salario_atualizado",
    resource: "alteracao_salarial",
    resourceId: "reg-1",
    ip: "203.0.113.5",
    userAgent: "Navegador de teste",
    result: "success",
    requestId: "req-1",
    correlationId: null,
    createdAt: new Date("2026-12-11T15:04:05.000Z"),
    actorNome: "Pessoa Sintética",
    empresaNome: "Empresa Sintética",
    ...parcial,
  };
}

/** T250 (A3) — exportação da trilha em CSV para planilha em português. */
describe("montarCsvAuditoria (T250)", () => {
  it("abre com BOM e cabeçalho em português separado por ponto e vírgula", () => {
    const csv = montarCsvAuditoria([]);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    const [cabecalho] = csv.slice(1).split("\r\n");
    expect(cabecalho).toBe(
      "Data e hora;Quem fez;Perfil;Empresa;Ação;Código da ação;Recurso;Registro;Resultado;IP;Navegador;Request id",
    );
  });

  it("uma linha por evento, data no fuso de Brasília e rótulos legíveis", () => {
    const csv = montarCsvAuditoria([evento()]);
    const linhas = csv.slice(1).split("\r\n");
    expect(linhas).toHaveLength(2);
    expect(linhas[1]).toBe(
      "11/12/2026 12:04:05;Pessoa Sintética;Master técnico;Empresa Sintética;Pessoas › salário atualizado;pessoas_salario_atualizado;alteracao_salarial;reg-1;Concluída;203.0.113.5;Navegador de teste;req-1",
    );
  });

  it("protege campos com separador, aspas e quebra de linha", () => {
    const csv = montarCsvAuditoria([
      evento({ userAgent: 'Nav; "x"\nlinha', actorNome: null }),
    ]);
    const corpo = csv.slice(1);
    expect(corpo).toContain('"Nav; ""x""\nlinha"');
  });

  it("neutraliza fórmula de planilha no início do campo", () => {
    const csv = montarCsvAuditoria([
      evento({ userAgent: "=HYPERLINK(1)", actorNome: "+soma" }),
    ]);
    expect(csv).toContain("'=HYPERLINK(1)");
    expect(csv).toContain("'+soma");
  });

  it("evento do sistema sem pessoa e sem empresa sai com campos vazios coerentes", () => {
    const csv = montarCsvAuditoria([
      evento({
        actorType: "system",
        actorUserId: null,
        actorSystemId: "auth-service:login",
        actorRole: null,
        actorNome: null,
        companyId: null,
        empresaNome: null,
        ip: null,
        userAgent: null,
        resourceId: null,
      }),
    ]);
    const linha = csv.slice(1).split("\r\n")[1]!;
    expect(linha.split(";").slice(1, 4)).toEqual([
      "auth-service:login",
      "Sistema",
      "",
    ]);
  });
});

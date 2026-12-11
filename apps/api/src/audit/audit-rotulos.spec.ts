import { AUDIT_ACTIONS } from "./audit.types";
import {
  listarAcoesComRotulo,
  rotuloDaAcao,
  rotuloDoPerfil,
  rotuloDoResultado,
} from "./audit-rotulos";

/**
 * T250 — rótulos em português da trilha. Sem eles a tela mostraria códigos
 * (`pessoas_salario_atualizado`); com eles, "Pessoas › salário atualizado".
 */
describe("rótulos da trilha de auditoria (T250)", () => {
  it("toda ação fechada tem rótulo legível: sem sublinhado, iniciado em maiúscula", () => {
    for (const acao of AUDIT_ACTIONS) {
      const rotulo = rotuloDaAcao(acao);
      expect(rotulo).not.toMatch(/_/);
      expect(rotulo.charAt(0)).toBe(
        rotulo.charAt(0).toLocaleUpperCase("pt-BR"),
      );
      expect(rotulo.length).toBeGreaterThan(3);
    }
  });

  it("ações de conta e sessão têm rótulo próprio", () => {
    expect(rotuloDaAcao("login_succeeded")).toBe("Entrada no sistema");
    expect(rotuloDaAcao("login_failed")).toBe("Entrada recusada");
    expect(rotuloDaAcao("audit_log_read")).toBe("Consulta à auditoria");
    expect(rotuloDaAcao("authorization_denied")).toBe("Acesso negado");
  });

  it("ações de módulo viram 'Módulo › resto', com acentos", () => {
    expect(rotuloDaAcao("pessoas_salario_atualizado")).toBe(
      "Pessoas › salário atualizado",
    );
    expect(rotuloDaAcao("organizacao_unidade_organizacional_criada")).toBe(
      "Estrutura › unidade organizacional criada",
    );
    expect(rotuloDaAcao("pessoas_ausencia_aprovada")).toBe(
      "Pessoas › ausência aprovada",
    );
    expect(rotuloDaAcao("pessoas_politica_ferias_criada")).toBe(
      "Pessoas › política férias criada",
    );
  });

  it("código desconhecido não quebra: devolve o próprio código legível", () => {
    expect(rotuloDaAcao("algo_novo")).toBe("Algo novo");
  });

  it("lista de ações para o filtro: todas, uma vez, em ordem alfabética do rótulo", () => {
    const lista = listarAcoesComRotulo();
    expect(lista).toHaveLength(AUDIT_ACTIONS.length);
    expect(new Set(lista.map((a) => a.codigo)).size).toBe(AUDIT_ACTIONS.length);
    const rotulos = lista.map((a) => a.rotulo);
    expect(rotulos).toEqual(
      [...rotulos].sort((a, b) => a.localeCompare(b, "pt-BR")),
    );
  });

  it("perfil e resultado em português", () => {
    expect(rotuloDoPerfil("master_tecnico")).toBe("Master técnico");
    expect(rotuloDoPerfil("rh")).toBe("RH");
    expect(rotuloDoPerfil(null)).toBe("Sistema");
    expect(rotuloDoResultado("success")).toBe("Concluída");
    expect(rotuloDoResultado("failure")).toBe("Falhou");
    expect(rotuloDoResultado("denied")).toBe("Negada");
  });
});

import {
  assuntoDasBoasVindas,
  montarBoasVindasDaConta,
  primeiroNomeDe,
} from "./boas-vindas-da-conta";
import { MARCADOR_DA_URL } from "./modelo-email";

const M = MARCADOR_DA_URL;

/** O trecho do HTML dentro do elemento marcado com `data-evolli`. */
function trechoDe(html: string, marca: string): string {
  const i = html.indexOf(`data-evolli="${marca}"`);
  if (i < 0) return "";
  const fim = html.indexOf(`data-evolli="fim-${marca}"`, i);
  return html.slice(i, fim < 0 ? undefined : fim);
}

/** T244 — R-01 a R-15: as boas-vindas da conta do painel (dados sintéticos). */
describe("T244 — boas-vindas da conta do painel", () => {
  const convite = montarBoasVindasDaConta({
    nome: "Ana Maria Sintética",
    empresa: "Empresa <Sintética>",
    papel: "RH",
    acesso: { tipo: "convite", token: "tok+en/1" },
    ano: 2026,
  });
  const comSenha = montarBoasVindasDaConta({
    nome: null,
    empresa: "Empresa Exemplo",
    papel: "Gestor",
    acesso: { tipo: "senha" },
    ano: 2026,
  });

  it("R-12: assunto com o primeiro nome; sem nome, a forma antiga", () => {
    expect(assuntoDasBoasVindas("Ana Maria", "Empresa X")).toBe(
      "Boas-vindas ao Evolli, Ana",
    );
    expect(assuntoDasBoasVindas(null, "Empresa X")).toBe(
      "Sua conta no Evolli para a Empresa X está pronta",
    );
    expect(assuntoDasBoasVindas(null, null)).toBe(
      "Sua conta no Evolli está pronta",
    );
    expect(primeiroNomeDe("  Ana   Maria ")).toBe("Ana");
    expect(primeiroNomeDe("   ")).toBeNull();
    expect(primeiroNomeDe(null)).toBeNull();
  });

  it("R-12: pré-cabeçalho escondido com a ação e a validade (convite)", () => {
    const pre = convite.html.match(
      /<div style="display:none[^"]*"[^>]*>([^<]*)</,
    );
    expect(pre?.[1]).toContain("Crie sua senha");
    expect(pre?.[1]).toContain("7 dias");
    expect(comSenha.html).not.toMatch(/display:none[^>]*>[^<]*7 dias/);
  });

  it("R-02/R-03: topo com logo, pílula de conta pronta e título com o nome na cor da marca", () => {
    const topo = trechoDe(convite.html, "topo");
    expect(topo).toContain(`<img src="${M}/email/evolli-logo.png"`);
    expect(topo).toContain('alt="Evolli"');
    expect(topo).toContain("Sua conta está pronta");
    expect(topo).toMatch(
      /<h1[^>]*>Boas-vindas ao Evolli,<br><span style="color:#0066cc">Ana<\/span><\/h1>/,
    );
    expect(topo).toContain(
      "A Empresa &lt;Sintética&gt; criou uma conta para você com o perfil RH.",
    );
    // Sem nome: nada de "undefined", "null" nem vírgula pendurada.
    const topoSemNome = trechoDe(comSenha.html, "topo");
    expect(topoSemNome).toMatch(
      /<h1[^>]*>Boas-vindas<br>ao <span style="color:#0066cc">Evolli<\/span><\/h1>/,
    );
    expect(comSenha.html).not.toMatch(/undefined|null/);
  });

  it("R-04: convite — botão de criar senha com a seta em círculo, selos e endereço para copiar", () => {
    const link = `${M}/#/redefinir-senha?token=tok%2Ben%2F1&amp;convite=1`;
    const botao = trechoDe(convite.html, "botao");
    expect(botao).toContain(`href="${link}"`);
    expect(botao).toContain("Criar minha senha");
    expect(botao).toMatch(/border-radius:\d+px[^"]*">&rarr;<\/span>/);
    const selos = trechoDe(convite.html, "selos");
    expect(selos).toContain("Vale 7 dias");
    expect(selos).toContain("Uso único");
    const copiar = trechoDe(convite.html, "copiar");
    expect(copiar).toContain("O botão não abriu?");
    expect(copiar).toContain(link);
    expect(convite.texto).toContain(
      `Criar minha senha: ${M}/#/redefinir-senha?token=tok%2Ben%2F1&convite=1`,
    );
    expect(convite.texto).toContain("Vale 7 dias · Uso único");
  });

  it("D3: conta criada com senha — botão para entrar, sem link de senha nem selos de validade", () => {
    const botao = trechoDe(comSenha.html, "botao");
    expect(botao).toContain(`href="${M}/#/"`);
    expect(botao).toContain("Acessar o Evolli");
    expect(comSenha.html).not.toContain("redefinir-senha");
    expect(comSenha.html).not.toContain("Vale 7 dias");
    expect(trechoDe(comSenha.html, "selos")).toBe("");
    expect(trechoDe(comSenha.html, "copiar")).toBe("");
    expect(comSenha.texto).toContain(`Acessar o Evolli: ${M}/#/`);
    expect(comSenha.texto).not.toMatch(/token|senha nova/i);
  });

  it("R-05: prévia da tela do sistema em HTML, sem imagem", () => {
    const tela = trechoDe(convite.html, "tela");
    expect(tela).not.toBe("");
    expect(tela).not.toMatch(/<img/i);
    for (const item of ["Início", "Colaboradores", "Escala", "Férias"]) {
      expect(tela).toContain(item);
    }
    expect(tela).toContain("Olá, Ana");
  });

  it("R-06/R-07: segurança — rótulo, título, LGPD, link da privacidade e 4 selos verdadeiros", () => {
    const seg = trechoDe(convite.html, "seguranca");
    expect(seg).toContain("SEGURANÇA");
    expect(seg).toMatch(/<h2[^>]*>/);
    expect(seg).toContain("LGPD");
    expect(seg).toContain(`href="${M}/#/privacidade"`);
    expect(seg.match(/data-evolli="selo-circular"/g)).toHaveLength(4);
    // Nada de certificação que o Evolli não tem.
    expect(convite.html).not.toMatch(/SOC ?2|ISO ?27001|AES-256|AICPA/i);
  });

  it("R-08: sem a faixa de números de marketing", () => {
    expect(convite.html).not.toMatch(/mensalidade|R\$|\+\s*\d|empresas usam/i);
  });

  it("R-09: módulos reais do Evolli em grade 2 × 3", () => {
    const mod = trechoDe(convite.html, "modulos");
    expect(mod).toContain("O que você encontra no Evolli");
    expect(mod.match(/data-evolli="modulo"/g)).toHaveLength(6);
    for (const nome of [
      "Colaboradores",
      "Escala de trabalho",
      "Férias",
      "Portal do colaborador",
      "Pesquisas",
      "Recrutamento",
    ]) {
      expect(mod).toContain(nome);
    }
    expect(mod).not.toMatch(/folha|benefício|holerites? de/i);
  });

  it("R-10: fechamento manda ao Suporte do sistema e assina como Equipe Evolli", () => {
    const fim = trechoDe(convite.html, "fechamento");
    expect(fim).toContain(`href="${M}/#/suporte"`);
    expect(fim).toContain("Equipe Evolli");
    expect(fim).not.toMatch(/responder este e-mail|responda/i);
  });

  it("R-11/D4: rodapé — logo, o que é o Evolli, links do sistema, LGPD, motivo, envio único e ano", () => {
    const rod = trechoDe(convite.html, "rodape");
    expect(rod).toContain(`<img src="${M}/email/evolli-logo.png"`);
    expect(rod).toContain(`href="${M}/#/">Acessar o Evolli`);
    expect(rod).toContain(`href="${M}/#/suporte">Suporte`);
    expect(rod).toContain(`href="${M}/#/ajuda">Central de ajuda`);
    expect(rod).toContain(`href="${M}/#/privacidade">Política de privacidade`);
    expect(rod).toContain("LGPD");
    expect(rod).toContain(
      "Você recebeu este e-mail porque a Empresa &lt;Sintética&gt; criou uma conta para você no Evolli. Ele é enviado uma única vez.",
    );
    expect(rod).toContain("&copy; 2026 Evolli");
    expect(rod).not.toMatch(/linkedin|instagram|youtube|wa\.me|whatsapp/i);
    expect(convite.texto).toContain("© 2026 Evolli");
  });

  it("R-13: texto puro na ordem dos blocos, com endereços completos", () => {
    const t = convite.texto;
    const ordem = [
      "Sua conta está pronta",
      "Boas-vindas ao Evolli, Ana",
      "Criar minha senha:",
      "O botão não abriu?",
      "SEGURANÇA",
      "O que você encontra no Evolli",
      "Ficou com alguma dúvida?",
      "Equipe Evolli",
      "© 2026 Evolli",
    ].map((x) => t.indexOf(x));
    expect(ordem.every((i) => i >= 0)).toBe(true);
    expect([...ordem].sort((a, b) => a - b)).toEqual(ordem);
    expect(t).toContain(`${M}/#/privacidade`);
    expect(t).not.toMatch(/<\/?(a|p|div|span|table|tr|td|br|h\d|img)\b/i);
  });

  it("R-01/R-14/R-15: 600 px, celular, esquema de cor e só imagens do próprio sistema", () => {
    const h = convite.html;
    expect(h).toContain('name="viewport"');
    expect(h).toContain('name="color-scheme" content="light only"');
    expect(h).toMatch(/@media \(max-width: ?620px\)/);
    expect(h).toMatch(/width="600"[^>]*max-width:600px/);
    for (const img of h.match(/<img [^>]*>/g) ?? []) {
      expect(img).toContain(`src="${M}/email/`);
    }
    expect(h).not.toMatch(/utm_|https?:\/\//i);
  });

  it("escapa o que vem do cadastro", () => {
    const e = montarBoasVindasDaConta({
      nome: "<b>Zé</b>",
      empresa: "A & B",
      papel: "DP",
      acesso: { tipo: "senha" },
    });
    expect(e.html).toContain("&lt;b&gt;Zé&lt;/b&gt;");
    expect(e.html).not.toContain("<b>Zé");
    expect(e.html).toContain("A &amp; B");
  });
});

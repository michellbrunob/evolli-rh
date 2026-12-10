import { MARCADOR_DA_URL } from "../email/modelo-email";
import {
  assuntoDoConvite,
  caminhoDaAtivacao,
  iniciaisDaEmpresa,
  montarEmailDoConvite,
} from "./email-do-convite";

const M = MARCADOR_DA_URL;

/** O trecho do HTML dentro do elemento marcado com `data-evolli`. */
function trechoDe(html: string, marca: string): string {
  const i = html.indexOf(`data-evolli="${marca}"`);
  if (i < 0) return "";
  const fim = html.indexOf(`data-evolli="fim-${marca}"`, i);
  return html.slice(i, fim < 0 ? undefined : fim);
}

/** T224 / T244 — o e-mail do convite do Portal (dados sintéticos). */
describe("e-mail do convite do Portal", () => {
  const email = montarEmailDoConvite({
    primeiroNome: "Ana",
    empresa: "Empresa <Sintética>",
    token: "tok+en/1",
    ano: 2026,
  });

  it("T226 — D4 / T244 — R-23: assunto com o primeiro nome, a empresa e o Portal", () => {
    expect(assuntoDoConvite("Ana", "Empresa X")).toBe(
      "Ana, a Empresa X liberou seu acesso ao Portal do Colaborador",
    );
    const pre = email.html.match(
      /<div style="display:none[^"]*"[^>]*>([^<]*)</,
    );
    expect(pre?.[1]).toContain("3 passos");
    expect(pre?.[1]).toContain("7 dias");
  });

  it("o link de ativação leva o token no fragmento, codificado", () => {
    expect(caminhoDaAtivacao("tok+en/1")).toBe(
      "#/portal/ativar?token=tok%2Ben%2F1",
    );
    expect(email.html).toContain(`${M}/#/portal/ativar?token=tok%2Ben%2F1`);
    expect(email.texto).toContain(`${M}/#/portal/ativar?token=tok%2Ben%2F1`);
  });

  it("escapa o que vem do cadastro", () => {
    expect(email.html).toContain("Empresa &lt;Sintética&gt;");
    expect(email.html).not.toContain("<Sintética>");
  });

  it("R-16: topo da marca em degradê com anéis, logo branco e o celular com cabeçalho na cor da marca", () => {
    const topo = trechoDe(email.html, "topo");
    expect(topo).toMatch(/linear-gradient\(135deg,#0066cc/);
    expect(topo).toContain(`<img src="${M}/email/evolli-logo-branco.png"`);
    expect(topo.match(/data-evolli="anel"/g)).toHaveLength(2);
    const celular = trechoDe(email.html, "celular");
    const cabeca = trechoDe(celular, "cabeca-celular");
    expect(cabeca).toContain("9:41");
    expect(cabeca).toContain("Olá, Ana");
    expect(cabeca).toContain("Empresa &lt;Sintética&gt;");
    expect(cabeca).toContain("background-color:#0066cc");
    expect(celular.match(/data-evolli="atalho"/g)).toHaveLength(4);
    expect(celular.match(/data-evolli="icone"/g)).toHaveLength(4);
    for (const t of ["Holerite", "Novo", "Férias", "Benefícios", "Pesquisas"]) {
      expect(celular).toContain(t);
    }
  });

  it("R-17/R-18: pílula do Portal, título em duas linhas, botão e selos dentro do topo", () => {
    const topo = trechoDe(email.html, "topo");
    expect(topo).toContain(">Portal do Colaborador</td>");
    expect(topo).toMatch(
      /<h1[^>]*>Seu acesso ao<br>Portal do Colaborador<\/h1>/,
    );
    expect(topo).toContain("liberou seu acesso ao Portal do Colaborador");
    expect(topo).toContain("Confirmar meu e-mail");
    const selos = trechoDe(topo, "selos");
    expect(selos).toContain("Vale por 7 dias");
    expect(selos).toContain("Uso único");
    expect(selos.match(/data-evolli="icone-selo"/g)).toHaveLength(2);
    expect(email.texto).toContain("Vale por 7 dias · Uso único");
  });

  it("R-19: como funciona — 3 passos numerados em cartões ligados por traço", () => {
    const passos = trechoDe(email.html, "passos");
    expect(email.html).toContain("COMO FUNCIONA");
    expect(passos.match(/data-evolli="passo"/g)).toHaveLength(3);
    expect(passos.match(/data-evolli="traco"/g)).toHaveLength(2);
    for (const t of [
      "Confirme o e-mail",
      "Informe seu CPF",
      "Crie sua senha",
    ]) {
      expect(passos).toContain(t);
    }
  });

  it("R-20: o endereço para copiar numa caixa própria", () => {
    const copiar = trechoDe(email.html, "copiar");
    expect(copiar).toContain("O BOTÃO NÃO ABRIU?");
    expect(copiar).toContain(`${M}/#/portal/ativar?token=tok%2Ben%2F1`);
  });

  it("R-21: segurança com escudo e o aviso do CPF", () => {
    const aviso = trechoDe(email.html, "aviso");
    expect(aviso).toContain("Não reconhece este convite?");
    expect(aviso).toContain(
      "Nenhum dado é liberado sem a confirmação do seu CPF",
    );
    expect(aviso).toContain('data-evolli="escudo"');
    expect(aviso).not.toContain("Dúvidas sobre o Portal?");
  });

  it("R-22: dúvidas, assinatura do RH com monograma e o rodapé novo em nome da empresa", () => {
    expect(email.html).toContain(
      "Dúvidas sobre o Portal? Fale com o RH da sua empresa.",
    );
    const assinatura = trechoDe(email.html, "assinatura");
    expect(assinatura).toContain(">ES<");
    expect(assinatura).toContain("RH da Empresa &lt;Sintética&gt;");
    expect(assinatura).toContain("Enviado pelo Evolli");
    expect(iniciaisDaEmpresa("Empresa Exemplo Ltda.")).toBe("EL");
    expect(iniciaisDaEmpresa("123")).toBe("RH");
    const rod = trechoDe(email.html, "rodape");
    expect(rod).toContain(`<img src="${M}/email/evolli-logo.png"`);
    expect(rod).toContain(`href="${M}/#/">Acessar o Evolli`);
    expect(rod).toContain(`href="${M}/#/privacidade">Política de privacidade`);
    expect(rod).toContain("LGPD");
    expect(rod).toContain(
      "Enviado pelo Evolli em nome da Empresa &lt;Sintética&gt;. Você recebeu este e-mail porque a Empresa &lt;Sintética&gt; cadastrou você no Evolli.",
    );
    expect(rod).toContain("&copy; 2026 Evolli");
    expect(rod).not.toMatch(
      /linkedin|instagram|youtube|wa\.me|whatsapp|ISO \d|SOC \d/i,
    );
    expect(email.texto).toContain(`Acessar o Evolli: ${M}/#/`);
    expect(email.texto).toContain("© 2026 Evolli");
  });

  it("R-24: 600 px, celular, esquema de cor, só imagens do sistema e sem rastreador", () => {
    const h = email.html;
    expect(h).toContain('name="color-scheme" content="light only"');
    expect(h).toMatch(/@media \(max-width: ?620px\)/);
    expect(h).toMatch(/width="600"[^>]*max-width:600px/);
    for (const img of h.match(/<img [^>]*>/g) ?? []) {
      expect(img).toContain(`src="${M}/email/`);
    }
    expect(h).not.toMatch(/utm_|https?:\/\//i);
    expect(email.texto).not.toMatch(
      /<\/?(a|p|div|span|table|tr|td|br|h\d|img)\b/i,
    );
  });
});

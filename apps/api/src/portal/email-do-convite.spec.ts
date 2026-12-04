import { MARCADOR_DA_URL } from "../email/modelo-email";
import {
  assuntoDoConvite,
  caminhoDaAtivacao,
  iniciaisDaEmpresa,
  montarEmailDoConvite,
} from "./email-do-convite";

/** O trecho do HTML dentro do elemento marcado com `data-evolli`. */
function trechoDe(html: string, marca: string): string {
  const i = html.indexOf(`data-evolli="${marca}"`);
  if (i < 0) return "";
  const fim = html.indexOf(`data-evolli="fim-${marca}"`, i);
  return html.slice(i, fim < 0 ? undefined : fim);
}

/** T224 — o e-mail do convite (dados sintéticos). */
describe("e-mail do convite do Portal", () => {
  const email = montarEmailDoConvite({
    primeiroNome: "Ana",
    empresa: "Empresa <Sintética>",
    token: "tok+en/1",
  });

  it("T226 — D4: assunto com o primeiro nome, a empresa e o Portal (texto próprio)", () => {
    expect(assuntoDoConvite("Ana", "Empresa X")).toBe(
      "Ana, a Empresa X liberou seu acesso ao Portal do Colaborador",
    );
  });

  it("T226 — D5: rodapé do Evolli (o sistema, acesso, LGPD, em nome da empresa, motivo e ano)", () => {
    const rodape = trechoDe(email.html, "rodape");
    expect(rodape).toContain("Evolli");
    expect(rodape).toContain("Acessar o Evolli");
    expect(rodape).toContain(`href="${MARCADOR_DA_URL}/#/"`);
    expect(rodape).toContain("LGPD");
    expect(rodape).toContain(
      "Enviado pelo Evolli em nome da Empresa &lt;Sintética&gt;.",
    );
    expect(rodape).toContain(
      "Você recebeu este e-mail porque a Empresa &lt;Sintética&gt; cadastrou você no Evolli.",
    );
    expect(rodape).toMatch(/&copy; \d{4} Evolli/);
    expect(email.texto).toContain("Acessar o Evolli:");
    expect(email.texto).toMatch(/© \d{4} Evolli/);
    // Nada de terceiros: sem redes sociais, telefone ou selos de certificação.
    expect(rodape).not.toMatch(
      /linkedin|instagram|youtube|wa\.me|whatsapp|ISO \d|SOC \d/i,
    );
  });

  it("o link de ativação leva o token no fragmento, codificado", () => {
    expect(caminhoDaAtivacao("tok+en/1")).toBe(
      "#/portal/ativar?token=tok%2Ben%2F1",
    );
    expect(email.html).toContain(
      `${MARCADOR_DA_URL}/#/portal/ativar?token=tok%2Ben%2F1`,
    );
    expect(email.texto).toContain(
      `${MARCADOR_DA_URL}/#/portal/ativar?token=tok%2Ben%2F1`,
    );
  });

  it("escapa o que vem do cadastro", () => {
    expect(email.html).toContain("Empresa &lt;Sintética&gt;");
    expect(email.html).not.toContain("<Sintética>");
  });

  it("traz validade, uso único, os passos e o aviso de segurança", () => {
    for (const trecho of [
      "Vale por 7 dias",
      "Uso único",
      "Informe seu CPF",
      "Crie sua senha",
      "Nenhum dado é liberado sem a confirmação do seu CPF",
      "RH da Empresa &lt;Sintética&gt;",
    ]) {
      expect(email.html).toContain(trecho);
    }
    expect(email.texto).toContain("Vale por 7 dias · Uso único");
  });

  it("D-26: topo da marca e o celular com a saudação e os 4 atalhos", () => {
    // Topo colorido com a marca (texto, sem imagem).
    expect(email.html).toMatch(/data-evolli="topo"[^>]*>[\s\S]*Evolli/);
    // Moldura do celular: saudação, empresa e os atalhos, com o selo Novo.
    expect(email.html).toContain('data-evolli="celular"');
    expect(email.html).toContain("Olá, Ana");
    for (const t of [
      "Holerite",
      "Todo mês, com o PDF",
      "Novo",
      "Férias",
      "Saldo e pedidos",
      "Benefícios",
      "Pesquisas",
    ]) {
      expect(email.html).toContain(t);
    }
  });

  it("F-28: o bloco colorido leva o celular (9:41, cantos arredondados, atalhos em lista com ícone), o título, o texto e o botão", () => {
    const topo = trechoDe(email.html, "topo");
    expect(topo).toMatch(/linear-gradient/);
    // Círculos concêntricos decorativos em volta do celular.
    expect(topo.match(/data-evolli="anel"/g)?.length).toBe(2);
    const celular = trechoDe(email.html, "celular");
    expect(celular).toContain("9:41");
    expect(celular).toMatch(/border-radius:\s*\d+px/);
    // Um atalho por linha, cada um com ícone.
    const atalhos = celular.match(/data-evolli="atalho"/g) ?? [];
    expect(atalhos).toHaveLength(4);
    expect(celular.match(/data-evolli="icone"/g)?.length).toBe(4);
    // Título, texto e botão dentro do bloco colorido.
    expect(topo).toContain("Seu acesso ao Portal está pronto");
    expect(topo).toContain("Confirmar meu e-mail");
    expect(topo).toContain("liberou seu acesso ao Portal do Colaborador");
  });

  it("F-29: os 3 passos numa linha, ligados por traço; selos com ícone", () => {
    const passos = trechoDe(email.html, "passos");
    expect(passos.match(/data-evolli="passo"/g)?.length).toBe(3);
    expect(passos.match(/data-evolli="traco"/g)?.length).toBe(2);
    // O 1º círculo destacado (fundo cheio), os outros claros.
    expect(passos).toMatch(/data-evolli="passo"[^>]*data-destaque="sim"/);
    const selos = trechoDe(email.html, "selos");
    expect(selos.match(/data-evolli="icone-selo"/g)?.length).toBe(2);
  });

  it("F-30: dúvidas à parte do aviso de segurança; assinatura com avatar da empresa", () => {
    const aviso = trechoDe(email.html, "aviso");
    expect(aviso).toContain("Não reconhece este convite?");
    expect(aviso).not.toContain("Dúvidas sobre o Portal?");
    expect(email.html).toContain(
      "Dúvidas sobre o Portal? Fale com o RH da sua empresa.",
    );
    const assinatura = trechoDe(email.html, "assinatura");
    expect(assinatura).toContain(">ES<");
    expect(assinatura).toContain("RH da Empresa &lt;Sintética&gt;");
    expect(assinatura).toContain("Enviado pelo Evolli");
    expect(iniciaisDaEmpresa("Empresa Exemplo Ltda.")).toBe("EL");
    expect(iniciaisDaEmpresa("123")).toBe("RH");
  });

  it("sem imagem nem rastreador", () => {
    expect(email.html).not.toMatch(/<img/i);
    expect(email.html).not.toMatch(/utm_/i);
  });
});

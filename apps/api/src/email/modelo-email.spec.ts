import {
  comEnderecoDoSistema,
  corDoTextoSobre,
  corValida,
  MARCADOR_DA_URL,
  montarEmail,
  urlDoSistemaValida,
} from "./modelo-email";

describe("T221 — R-04: modelo visual único", () => {
  const e = montarEmail({
    empresa: "Empresa <Sintética>",
    titulo: "Convite para a pesquisa",
    paragrafos: ["Olá, Ana.", "Responda até sexta."],
    acao: { rotulo: "Responder", caminho: "#/p/abc" },
    observacao: "O link vale por 20 minutos.",
  });

  it("tem empresa, título, texto, botão e rodapé automático", () => {
    expect(e.html).toContain("Empresa &lt;Sintética&gt;");
    expect(e.html).toContain("Convite para a pesquisa");
    expect(e.html).toContain("Responda até sexta.");
    expect(e.html).toContain(`href="${MARCADOR_DA_URL}/#/p/abc"`);
    expect(e.html).toContain("e-mail automático");
    expect(e.texto).toContain(`Responder: ${MARCADOR_DA_URL}/#/p/abc`);
    expect(e.texto).toContain("e-mail automático");
  });

  it("sem imagem nem rastreador (D5)", () => {
    expect(e.html).not.toMatch(/<img/i);
  });

  it("escapa o conteúdo", () => {
    const x = montarEmail({
      empresa: "E",
      titulo: "<script>",
      paragrafos: ['"a" & b'],
    });
    expect(x.html).not.toContain("<script>");
    expect(x.html).toContain("&quot;a&quot; &amp; b");
  });

  it("o endereço do sistema entra só no envio", () => {
    expect(
      comEnderecoDoSistema(e.html, "https://rh.example.com/", "html"),
    ).toContain('href="https://rh.example.com/#/p/abc"');
    expect(
      comEnderecoDoSistema(e.texto, "https://rh.example.com", "texto"),
    ).toContain("https://rh.example.com/#/p/abc");
  });

  it("T221 — cores personalizadas: só #RRGGBB, com texto legível no botão", () => {
    const x = montarEmail({
      empresa: "E",
      titulo: "t",
      paragrafos: ["p"],
      acao: { rotulo: "Responder", caminho: "#/p/x" },
      cores: { principal: "#FDE047", fundo: "#0f766e" },
    });
    expect(x.html).toContain("background:#0f766e");
    expect(x.html).toContain("background:#fde047;color:#111827");
    const escura = montarEmail({
      empresa: "E",
      titulo: "t",
      paragrafos: ["p"],
      acao: { rotulo: "R", caminho: "#/" },
      cores: { principal: "#1f2937" },
    });
    expect(escura.html).toContain("background:#1f2937;color:#ffffff");
    const ruim = montarEmail({
      empresa: "E",
      titulo: "t",
      paragrafos: ["p"],
      cores: { principal: "red;}</style><script>", fundo: "url(x)" },
    });
    expect(ruim.html).not.toContain("<script>");
    expect(ruim.html).not.toContain("url(x)");
    expect(corValida("#abc")).toBeNull();
    expect(corDoTextoSobre("#ffffff")).toBe("#111827");
  });

  it("aceita só endereço http(s) sem credenciais", () => {
    expect(urlDoSistemaValida("https://rh.example.com")).toBe(true);
    expect(urlDoSistemaValida("http://localhost:5173")).toBe(true);
    expect(urlDoSistemaValida("javascript:alert(1)")).toBe(false);
    expect(urlDoSistemaValida("https://u:s@rh.example.com")).toBe(false);
    expect(urlDoSistemaValida("rh.example.com")).toBe(false);
  });
});

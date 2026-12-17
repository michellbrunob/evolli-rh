import { createTransport } from "nodemailer";
import { destinoPermitido } from "./regras-email";

/**
 * T256 — o domínio que a lista permitida confere precisa ser o domínio para o
 * qual o nodemailer entrega. No nodemailer 6, um endereço com @ dentro da
 * parte local entre aspas (aceito pelo `@IsEmail()`) passava na lista pelo
 * domínio do fim e era entregue a outro domínio (GHSA-mm7p-fcc7-pg87). O
 * transporte JSON do próprio nodemailer monta o mesmo envelope do SMTP, sem
 * rede.
 */
describe("T256 — destinatário do nodemailer e lista permitida", () => {
  const transporte = createTransport({ jsonTransport: true });

  async function envelopeDe(para: string): Promise<string[]> {
    const r = await transporte.sendMail({
      from: "no-reply@permitido.test",
      to: para,
      subject: "teste",
      text: "teste",
    });
    return r.envelope.to as string[];
  }

  function dominioDe(endereco: string): string {
    return endereco.slice(endereco.lastIndexOf("@")).toLowerCase();
  }

  it.each([
    '"vitima@externo.test x"@permitido.test',
    '"a@externo.test"@permitido.test',
  ])("parte local com @ entre aspas não muda o domínio: %s", async (para) => {
    expect(destinoPermitido(para, ["@permitido.test"], false)).toBe(true);
    const envelope = await envelopeDe(para);
    expect(envelope).toHaveLength(1);
    expect(dominioDe(envelope[0]!)).toBe("@permitido.test");
  });

  it("endereço comum sai como foi pedido", async () => {
    expect(await envelopeDe("ana@permitido.test")).toEqual([
      "ana@permitido.test",
    ]);
  });
});

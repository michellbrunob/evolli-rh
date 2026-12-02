import { destinoDaResposta, type PedidoComSugestao } from "./regras-sugestao";

const COM_SUGESTAO: PedidoComSugestao = {
  status: "ajuste_sugerido",
  sugestaoInicio: "2027-02-01",
  sugestaoFim: "2027-02-10",
  pedidoPelaPessoa: true,
};

describe("T224 — resposta à sugestão de outras datas", () => {
  it("aceitar: as datas sugeridas e a fila do RH", () => {
    expect(destinoDaResposta(COM_SUGESTAO, "aceitar")).toEqual({
      status: "aguardando_rh",
      inicio: "2027-02-01",
      fim: "2027-02-10",
    });
  });

  it("recusar: cancela o pedido", () => {
    expect(destinoDaResposta(COM_SUGESTAO, "recusar")).toEqual({
      status: "cancelada",
    });
  });

  it("sem sugestão, fora do ajuste ou pedido de outra pessoa: nada a responder", () => {
    for (const p of [
      { ...COM_SUGESTAO, sugestaoInicio: null },
      { ...COM_SUGESTAO, sugestaoFim: null },
      { ...COM_SUGESTAO, status: "aguardando_rh" },
      { ...COM_SUGESTAO, status: "aprovada" },
      { ...COM_SUGESTAO, pedidoPelaPessoa: false },
    ]) {
      expect(destinoDaResposta(p, "aceitar")).toBeNull();
      expect(destinoDaResposta(p, "recusar")).toBeNull();
    }
  });
});

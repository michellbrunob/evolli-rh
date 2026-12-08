import {
  LIMITES_DO_CALENDARIO,
  conferirCamposDaOcorrencia,
  conferirEvento,
  conferirEventoDoMural,
  ehLink,
  participantesNovos,
} from "./regras-evento";

const U1 = "11111111-1111-4111-8111-111111111111";
const C1 = "22222222-2222-4222-8222-222222222222";

const base = {
  tipo: "reuniao",
  titulo: "  Alinhamento   semanal ",
  data: "2026-12-07",
  inicio: "09:00",
  fim: "10:00",
  local: "Sala 2",
  anotacao: "Pauta\r\n\r\n\r\nitens",
  visibilidade: "equipe",
  prioridade: null,
  recorrencia: {
    tipo: "nenhuma",
    intervalo: 1,
    dias: null,
    ate: null,
    vezes: null,
  },
  participantes: { usuarioIds: [U1, U1], colaboradorIds: [C1] },
};

const campos = (r: ReturnType<typeof conferirEvento>) =>
  r.ok ? [] : r.erros.map((e) => e.campo);

describe("T234 — validação do evento (R-10, R-11, R-14)", () => {
  it("normaliza e aceita o evento completo", () => {
    const r = conferirEvento(base);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.valor).toMatchObject({
      tipo: "reuniao",
      titulo: "Alinhamento semanal",
      data: "2026-12-07",
      inicio: "09:00",
      fim: "10:00",
      local: "Sala 2",
      anotacao: "Pauta\n\nitens",
      visibilidade: "equipe",
      prioridade: null,
      recorrencia: {
        tipo: "nenhuma",
        intervalo: 1,
        dias: null,
        ate: null,
        vezes: null,
      },
      participantes: { usuarioIds: [U1], colaboradorIds: [C1] },
    });
  });

  it("dia inteiro: sem início nem fim", () => {
    const r = conferirEvento({ ...base, inicio: null, fim: null });
    expect(r.ok).toBe(true);
  });

  it("título obrigatório e até 200; mensagem própria em português", () => {
    const r = conferirEvento({ ...base, titulo: "   " });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.erros[0]).toEqual({
      campo: "titulo",
      mensagem: "Dê um título ao evento.",
    });
    expect(
      campos(conferirEvento({ ...base, titulo: "a".repeat(201) })),
    ).toEqual(["titulo"]);
    expect(conferirEvento({ ...base, titulo: "a".repeat(200) }).ok).toBe(true);
  });

  it("tipo, data e horas válidas; fim depois do início", () => {
    expect(campos(conferirEvento({ ...base, tipo: "ausencia" }))).toEqual([
      "tipo",
    ]);
    expect(campos(conferirEvento({ ...base, data: "2026-02-30" }))).toEqual([
      "data",
    ]);
    expect(campos(conferirEvento({ ...base, inicio: "9h" }))).toEqual([
      "inicio",
    ]);
    expect(campos(conferirEvento({ ...base, fim: "09:00" }))).toEqual(["fim"]);
    expect(campos(conferirEvento({ ...base, fim: "08:30" }))).toEqual(["fim"]);
    expect(campos(conferirEvento({ ...base, inicio: null }))).toEqual([
      "inicio",
    ]);
    // Só o início: o fim fica em aberto.
    expect(conferirEvento({ ...base, fim: null }).ok).toBe(true);
  });

  it("local até 300 e anotação até 2000", () => {
    expect(campos(conferirEvento({ ...base, local: "x".repeat(301) }))).toEqual(
      ["local"],
    );
    expect(
      campos(conferirEvento({ ...base, anotacao: "x".repeat(2001) })),
    ).toEqual(["anotacao"]);
  });

  it("quem vê: só eu ou equipe (toda a empresa vai pelo Mural)", () => {
    expect(
      campos(conferirEvento({ ...base, visibilidade: "empresa" })),
    ).toEqual(["visibilidade"]);
    expect(conferirEvento({ ...base, visibilidade: "privado" }).ok).toBe(true);
  });

  it("tarefa: sem horário e sem local, prioridade e só colaboradores", () => {
    const tarefa = {
      ...base,
      tipo: "tarefa",
      inicio: null,
      fim: null,
      local: null,
      prioridade: "alta",
      participantes: { usuarioIds: [], colaboradorIds: [C1] },
    };
    const ok = conferirEvento(tarefa);
    expect(ok.ok && ok.valor.prioridade).toBe("alta");
    expect(
      campos(conferirEvento({ ...tarefa, inicio: "09:00", fim: null })),
    ).toEqual(["inicio"]);
    expect(campos(conferirEvento({ ...tarefa, local: "Sala" }))).toEqual([
      "local",
    ]);
    expect(
      campos(conferirEvento({ ...tarefa, prioridade: "urgente" })),
    ).toEqual(["prioridade"]);
    expect(
      campos(
        conferirEvento({
          ...tarefa,
          participantes: { usuarioIds: [U1], colaboradorIds: [] },
        }),
      ),
    ).toEqual(["participantes"]);
    // Fora da tarefa, a prioridade é ignorada.
    const reuniao = conferirEvento({ ...base, prioridade: "alta" });
    expect(reuniao.ok && reuniao.valor.prioridade).toBeNull();
  });

  it("até 50 pessoas e ids válidos", () => {
    const muitos = Array.from(
      { length: 51 },
      (_, i) => `22222222-2222-4222-8222-${String(i).padStart(12, "0")}`,
    );
    expect(
      campos(
        conferirEvento({
          ...base,
          participantes: { usuarioIds: [], colaboradorIds: muitos },
        }),
      ),
    ).toEqual(["participantes"]);
    expect(
      campos(
        conferirEvento({
          ...base,
          participantes: { usuarioIds: ["x"], colaboradorIds: [] },
        }),
      ),
    ).toEqual(["participantes"]);
    expect(LIMITES_DO_CALENDARIO.participantes).toBe(50);
  });

  describe("repetição", () => {
    const comRec = (r: Record<string, unknown>) =>
      conferirEvento({
        ...base,
        recorrencia: { intervalo: 1, dias: null, ate: null, vezes: null, ...r },
      });

    it("aceita as formas válidas e normaliza", () => {
      const r = comRec({ tipo: "semanal", intervalo: 2, dias: [3, 1, 1] });
      expect(r.ok && r.valor.recorrencia).toEqual({
        tipo: "semanal",
        intervalo: 2,
        dias: [1, 3],
        ate: null,
        vezes: null,
      });
      const m = comRec({ tipo: "mensal", dias: [1], vezes: 12 });
      expect(m.ok && m.valor.recorrencia).toEqual({
        tipo: "mensal",
        intervalo: 1,
        dias: null,
        ate: null,
        vezes: 12,
      });
    });

    it("T234 — data final igual ao início: a série de uma data só vale", () => {
      const r = comRec({ tipo: "diaria", ate: "2026-12-07" });
      expect(r.ok && r.valor.recorrencia).toEqual({
        tipo: "diaria",
        intervalo: 1,
        dias: null,
        ate: "2026-12-07",
        vezes: null,
      });
    });

    it("recusa tipo, intervalo, dias, data final, vezes e os dois fins", () => {
      expect(campos(comRec({ tipo: "quinzenal" }))).toEqual([
        "recorrencia.tipo",
      ]);
      expect(campos(comRec({ tipo: "diaria", intervalo: 13 }))).toEqual([
        "recorrencia.intervalo",
      ]);
      expect(campos(comRec({ tipo: "diaria", intervalo: 0 }))).toEqual([
        "recorrencia.intervalo",
      ]);
      expect(campos(comRec({ tipo: "semanal", dias: [] }))).toEqual([
        "recorrencia.dias",
      ]);
      expect(campos(comRec({ tipo: "semanal", dias: [7] }))).toEqual([
        "recorrencia.dias",
      ]);
      expect(campos(comRec({ tipo: "diaria", ate: "2026-12-06" }))).toEqual([
        "recorrencia.ate",
      ]);
      expect(campos(comRec({ tipo: "diaria", vezes: 501 }))).toEqual([
        "recorrencia.vezes",
      ]);
      expect(campos(comRec({ tipo: "diaria", vezes: 0 }))).toEqual([
        "recorrencia.vezes",
      ]);
      expect(
        campos(comRec({ tipo: "diaria", vezes: 3, ate: "2026-12-31" })),
      ).toEqual(["recorrencia"]);
    });
  });

  describe("Toda a empresa (Mural)", () => {
    const mural = {
      titulo: "Confraternização",
      data: "2026-12-18",
      inicio: "18:00",
      fim: "22:00",
      local: "https://exemplo.test/sala",
      texto: "Venha!",
    };

    it("aceita e reconhece o link (online)", () => {
      const r = conferirEventoDoMural(mural);
      expect(r.ok && r.valor).toEqual({
        titulo: "Confraternização",
        data: "2026-12-18",
        inicio: "18:00",
        fim: "22:00",
        local: "https://exemplo.test/sala",
        texto: "Venha!",
        online: true,
      });
      expect(ehLink("Sala 2")).toBe(false);
    });

    it("exige horário; título até 80 e local até 120", () => {
      const c = (r: ReturnType<typeof conferirEventoDoMural>) =>
        r.ok ? [] : r.erros.map((e) => e.campo);
      expect(c(conferirEventoDoMural({ ...mural, inicio: null }))).toEqual([
        "inicio",
      ]);
      // Dia inteiro (sem início nem fim) não vale no Mural.
      const diaInteiro = conferirEventoDoMural({
        ...mural,
        inicio: null,
        fim: null,
      });
      expect(diaInteiro.ok ? null : diaInteiro.erros).toEqual([
        {
          campo: "inicio",
          mensagem: "Evento para toda a empresa precisa de horário.",
        },
      ]);
      expect(
        c(conferirEventoDoMural({ ...mural, titulo: "t".repeat(81) })),
      ).toEqual(["titulo"]);
      expect(
        c(conferirEventoDoMural({ ...mural, local: "l".repeat(121) })),
      ).toEqual(["local"]);
      expect(c(conferirEventoDoMural({ ...mural, fim: "17:00" }))).toEqual([
        "fim",
      ]);
    });
  });

  describe("campos de uma data só", () => {
    it("aceita parcial e recusa o que a série recusaria", () => {
      const ok = conferirCamposDaOcorrencia({ titulo: " Novo " }, "reuniao");
      expect(ok.ok && ok.valor).toEqual({ titulo: "Novo" });
      const r = conferirCamposDaOcorrencia(
        { data: "2026-13-01", inicio: "10:00", fim: "09:00" },
        "reuniao",
      );
      expect(r.ok ? [] : r.erros.map((e) => e.campo)).toEqual(["data", "fim"]);
      const t = conferirCamposDaOcorrencia({ inicio: "10:00" }, "tarefa");
      expect(t.ok).toBe(false);
    });
  });
});

describe("T234 — participantes novos (quem já estava continua)", () => {
  const U2 = "33333333-3333-4333-8333-333333333333";
  const C2 = "44444444-4444-4444-8444-444444444444";
  it("só os que não estavam no evento são conferidos", () => {
    expect(
      participantesNovos(
        { usuarioIds: [U1], colaboradorIds: [C1] },
        { usuarioIds: [U1, U2], colaboradorIds: [C1, C2] },
      ),
    ).toEqual({ usuarioIds: [U2], colaboradorIds: [C2] });
  });
  it("sem mudança de pessoas: nada a conferir", () => {
    expect(
      participantesNovos(
        { usuarioIds: [U1], colaboradorIds: [C1] },
        { usuarioIds: [U1], colaboradorIds: [C1] },
      ),
    ).toEqual({ usuarioIds: [], colaboradorIds: [] });
  });
  it("conta e colaborador são listas separadas", () => {
    expect(
      participantesNovos(
        { usuarioIds: [C1], colaboradorIds: [U1] },
        { usuarioIds: [U1], colaboradorIds: [C1] },
      ),
    ).toEqual({ usuarioIds: [U1], colaboradorIds: [C1] });
  });
});

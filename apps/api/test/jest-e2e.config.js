module.exports = {
  rootDir: ".",
  testEnvironment: "node",
  testRegex: ".e2e-spec.ts$",
  // T255 — cada suíte sobe o próprio PostgreSQL (Testcontainers). Sem teto,
  // o Jest usa núcleos - 1 processos: numa máquina de 12 núcleos são 11
  // contêineres ao mesmo tempo, o que já derrubou o Docker local. Na CI
  // (4 vCPU) o padrão já é 3, então o teto de 4 não muda nada lá.
  maxWorkers: 4,
  setupFiles: ["<rootDir>/setup-env.ts"],
  transform: {
    "^.+\\.(t|j)s$": "ts-jest",
  },
};

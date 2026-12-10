import { plainToInstance } from "class-transformer";
import { validateSync } from "class-validator";
import { CreateUserDto } from "./create-user.dto";

/** T244 — D2: o nome é opcional na criação da conta. */
describe("CreateUserDto — nome opcional", () => {
  const erros = (corpo: object) =>
    validateSync(
      plainToInstance(CreateUserDto, {
        email: "a@example.test",
        role: "rh",
        ...corpo,
      }),
    ).map((e) => e.property);

  it("sem nome, vazio ou nulo: aceita", () => {
    expect(erros({})).toEqual([]);
    expect(erros({ nome: "" })).toEqual([]);
    expect(erros({ nome: null })).toEqual([]);
  });

  it("nome válido é aceito e normalizado; sem letra é recusado", () => {
    const dto = plainToInstance(CreateUserDto, {
      email: "a@example.test",
      role: "rh",
      nome: "  Gil   Sintético ",
    });
    expect(validateSync(dto)).toEqual([]);
    expect(dto.nome).toBe("Gil Sintético");
    expect(erros({ nome: "123" })).toEqual(["nome"]);
  });
});

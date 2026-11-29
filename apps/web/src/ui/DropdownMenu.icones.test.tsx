/**
 * T217 (R2-10) — menu com itens com e sem ícone: o item sem ícone reserva o
 * espaço do ícone e os rótulos ficam alinhados. Vale para todo menu do
 * sistema (componente compartilhado); a regra mora no CSS da camada.
 */
import { fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "./index";

const css = () =>
  readFileSync("src/ui/estilos.css", "utf8").replace(/\r\n/g, "\n");

function Menu() {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger>Ações</DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuItem icone={<svg data-testid="icone" />}>
          Trocar arquivo
        </DropdownMenuItem>
        <DropdownMenuItem>Verificar de novo</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

async function abrir() {
  fireEvent.pointerDown(screen.getByRole("button", { name: "Ações" }), {
    button: 0,
    ctrlKey: false,
    pointerType: "mouse",
  });
  return screen.findAllByRole("menuitem");
}

describe("DropdownMenu (T217, R2-10) — ícones alinhados", () => {
  it("o ícone do item vai num espaço próprio, decorativo, antes do rótulo", async () => {
    render(<Menu />);
    const [comIcone] = await abrir();
    const espaco = comIcone!.firstElementChild as HTMLElement;
    expect(espaco).toHaveAttribute("data-icone-do-item");
    expect(espaco).toHaveAttribute("aria-hidden", "true");
    expect(espaco.querySelector('[data-testid="icone"]')).not.toBeNull();
    expect(comIcone).toHaveTextContent("Trocar arquivo");
  });

  it("todo item tem a classe do item do menu (a regra de alinhamento a usa)", async () => {
    render(<Menu />);
    const itens = await abrir();
    for (const item of itens) expect(item).toHaveClass("ev-menu__item");
    expect(itens[1]!.querySelector("[data-icone-do-item]")).toBeNull();
  });

  it("CSS: o espaço do ícone tem largura fixa e o item sem ícone reserva a mesma largura", () => {
    const texto = css();
    expect(texto).toMatch(
      /\.ev-menu__icone \{[^}]*inline-size: var\(--menu-icone\);[^}]*flex: none;/,
    );
    expect(texto).toMatch(
      /\.ev-menu:has\(\.ev-menu__item > \[data-icone-do-item\], \.ev-menu__item > svg\)\s+\.ev-menu__item:not\(:has\(> \[data-icone-do-item\], > svg\)\)::before \{[^}]*content: "";[^}]*inline-size: var\(--menu-icone\);/,
    );
    expect(texto).toMatch(/--menu-icone: 1rem;/);
  });
});

/**
 * Menu ⋯ no celular e no tablet: o menu abre acima do menu lateral (31/40)
 * e das janelas (100), e abaixo da guarda de saída (110).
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

const camadaDoMenuLateral = () => {
  const css = readFileSync("src/app/app-shell.css", "utf8");
  return Math.max(
    ...[...css.matchAll(/z-index:\s*(\d+)/g)].map((m) => Number(m[1])),
  );
};

describe("camada do menu suspenso", () => {
  it("abre acima do menu lateral e das janelas, abaixo da guarda de saída", async () => {
    render(
      <DropdownMenu>
        <DropdownMenuTrigger>Ações</DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem>Editar</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>,
    );
    fireEvent.pointerDown(screen.getByRole("button", { name: "Ações" }), {
      button: 0,
      ctrlKey: false,
      pointerType: "mouse",
    });
    const menu = await screen.findByRole("menu");
    const camada = Number(/ev:z-\[(\d+)\]/.exec(menu.className)?.[1] ?? 0);
    expect(camada).toBeGreaterThan(camadaDoMenuLateral());
    expect(camada).toBeGreaterThan(100);
    expect(camada).toBeLessThan(110);
  });
});

/**
 * T222 — R-01: as abas do módulo Desenvolvimento (PDI e Reuniões 1:1). Cada
 * aba é uma rota (`#/desenvolvimento` e `#/desenvolvimento/1a1`): voltar,
 * recarregar e compartilhar o link funcionam. Setas trocam de aba.
 */
import type { RotaDeDesenvolvimento } from "./rotasDeDesenvolvimento";

type Aba = "pdi" | "reunioes";

const ABAS: readonly { valor: Aba; rotulo: string }[] = [
  { valor: "pdi", rotulo: "PDI" },
  { valor: "reunioes", rotulo: "Reuniões 1:1" },
];

export function AbasDoDesenvolvimento({
  atual,
  onNavegar,
}: {
  readonly atual: Aba;
  readonly onNavegar: (rota: RotaDeDesenvolvimento) => void;
}) {
  const ir = (a: Aba) =>
    onNavegar(a === "pdi" ? { tela: "lista" } : { tela: "reunioes" });
  return (
    <div
      className="desenvolvimento__abas"
      role="tablist"
      aria-label="Áreas do Desenvolvimento"
    >
      {ABAS.map((a) => (
        <button
          key={a.valor}
          type="button"
          role="tab"
          id={`desenvolvimento-area-${a.valor}`}
          aria-selected={atual === a.valor}
          tabIndex={atual === a.valor ? 0 : -1}
          className="desenvolvimento__aba evolli-aba"
          onClick={() => {
            if (a.valor !== atual) ir(a.valor);
          }}
          onKeyDown={(e) => {
            if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
            e.preventDefault();
            ir(atual === "pdi" ? "reunioes" : "pdi");
          }}
        >
          {a.rotulo}
        </button>
      ))}
    </div>
  );
}

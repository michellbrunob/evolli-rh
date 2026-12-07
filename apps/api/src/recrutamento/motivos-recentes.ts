/**
 * T232 — R-14: "Usados recentemente" no topo da escolha do motivo da
 * reprovação. Os 3 motivos mais usados nas últimas reprovações da empresa
 * (o empate fica com o mais recente). Motivo próprio arquivado e "Outro"
 * ficam de fora. Puro: o serviço lê as reprovações e os motivos ativos.
 */

/** `vezes`: quantas reprovações recentes usaram o motivo ("3 vezes"). */
export type MotivoRecente = (
  { codigo: string; nome: string } | { proprioId: string; nome: string }
) & { vezes?: number };

export function motivosRecentes(
  /** As reprovações, da mais recente para a mais antiga. */
  reprovacoes: readonly {
    motivoReprovacao: string | null;
    motivoProprioId: string | null;
  }[],
  propriosAtivos: readonly { id: string; nome: string }[],
  nomeDoPadrao: (codigo: string) => string | null,
  limite = 3,
): MotivoRecente[] {
  const contagem = new Map<
    string,
    { motivo: MotivoRecente; vezes: number; ordem: number }
  >();
  reprovacoes.forEach((r, ordem) => {
    let chave: string;
    let motivo: MotivoRecente;
    if (r.motivoProprioId) {
      const p = propriosAtivos.find((x) => x.id === r.motivoProprioId);
      if (!p) return;
      chave = `proprio:${p.id}`;
      motivo = { proprioId: p.id, nome: p.nome };
    } else {
      const codigo = r.motivoReprovacao;
      if (!codigo || codigo === "outro" || codigo === "proprio") return;
      const nome = nomeDoPadrao(codigo);
      if (!nome) return;
      chave = codigo;
      motivo = { codigo, nome };
    }
    const atual = contagem.get(chave);
    if (atual) atual.vezes += 1;
    else contagem.set(chave, { motivo, vezes: 1, ordem });
  });
  return [...contagem.values()]
    .sort((a, b) => b.vezes - a.vezes || a.ordem - b.ordem)
    .slice(0, limite)
    .map((x) => ({ ...x.motivo, vezes: x.vezes }));
}

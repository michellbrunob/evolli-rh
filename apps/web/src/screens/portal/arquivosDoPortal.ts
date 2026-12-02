/**
 * T224 — abrir um arquivo da própria pessoa numa aba nova ("Ver"). A rota do
 * Portal entrega o arquivo como anexo; para ver sem baixar, a tela busca o
 * conteúdo com a sessão e abre uma URL local temporária. Nada fica guardado.
 */
export async function verArquivo(
  url: string,
  abrir: (endereco: string) => unknown = (e) =>
    window.open(e, "_blank", "noopener"),
): Promise<boolean> {
  try {
    const res = await fetch(url, {
      credentials: "same-origin",
      cache: "no-store",
    });
    if (!res.ok) return false;
    const blob = await res.blob();
    const local = URL.createObjectURL(blob);
    abrir(local);
    // A aba nova já leu a URL; ela some depois de um minuto.
    setTimeout(() => URL.revokeObjectURL(local), 60_000);
    return true;
  } catch {
    return false;
  }
}

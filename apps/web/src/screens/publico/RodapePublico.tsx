/**
 * T224 — o rodapé das telas públicas (ativação, primeiro acesso e as páginas
 * institucionais): ano e marca, a frase de ambiente seguro e os links de
 * Termos de uso, Privacidade e Central de ajuda.
 */
import { IconeSeguranca } from "../../ui/icones";

export const ROTAS_INSTITUCIONAIS = {
  termos: "#/termos",
  privacidade: "#/privacidade",
  ajuda: "#/ajuda",
} as const;

export function RodapePublico() {
  return (
    <footer className="acesso-portal__rodape">
      <span>© {new Date().getFullYear()} Evolli</span>
      <span className="acesso-portal__rodape-seguro">
        <IconeSeguranca tamanho={16} />
        Ambiente seguro: seus dados servem só para confirmar o vínculo com a
        empresa.
      </span>
      <nav aria-label="Informações" className="acesso-portal__rodape-links">
        <a href={ROTAS_INSTITUCIONAIS.termos}>Termos de uso</a>
        <a href={ROTAS_INSTITUCIONAIS.privacidade}>Privacidade</a>
        <a href={ROTAS_INSTITUCIONAIS.ajuda}>Central de ajuda</a>
      </nav>
    </footer>
  );
}

/**
 * T227 — "Sobre o Evolli", aberto pelo menu da conta: a versão em uso, a data
 * da publicação e o identificador da release (versão + SHA curto), que o
 * suporte pede. Só leitura, sem requisição: tudo vem do bundle aberto.
 *
 * Janela do Evolli (`Dialog`): foco no título ao abrir, Escape e o "Fechar"
 * do cabeçalho fecham, o foco volta ao menu da conta.
 */
import { Dialog } from "../ui";
import { IconeInformacao } from "../ui/icones";
import {
  RELEASE_DO_BUNDLE,
  dataDaRelease,
  rotuloDaVersao,
  type ReleaseDoBundle,
} from "./release";
import "./SobreOEvolli.css";

export interface SobreOEvolliProps {
  readonly aberto: boolean;
  readonly onFechar: () => void;
  readonly release?: ReleaseDoBundle;
}

export function SobreOEvolli({
  aberto,
  onFechar,
  release = RELEASE_DO_BUNDLE,
}: SobreOEvolliProps) {
  return (
    <Dialog
      aberto={aberto}
      titulo="Sobre o Evolli"
      descricao="Sistema de gestão de pessoas para RH e DP."
      icone={<IconeInformacao tamanho={20} />}
      onFechar={onFechar}
    >
      <dl className="sobre-evolli__dados">
        <div className="sobre-evolli__linha">
          <dt>Versão</dt>
          <dd>{rotuloDaVersao(release.versao)}</dd>
        </div>
        <div className="sobre-evolli__linha">
          <dt>Publicada em</dt>
          <dd>{dataDaRelease(release.publicadaEm)}</dd>
        </div>
        <div className="sobre-evolli__linha">
          <dt>Identificador da release</dt>
          <dd>
            <code className="sobre-evolli__codigo">{release.releaseId}</code>
          </dd>
        </div>
      </dl>
      <p className="sobre-evolli__nota">
        Ao falar com o suporte, informe o identificador da release.
      </p>
    </Dialog>
  );
}

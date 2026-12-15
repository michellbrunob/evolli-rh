/**
 * T209 — padrão de todo formulário de cadastro em etapas (decisão da
 * proprietária de 2026-11-17), extraído da moldura do Novo colaborador:
 *
 * - cabeçalho da página: voltar, título, descrição e uma ação opcional;
 * - etapas à esquerda (no desktop), cada uma com número, nome e subtítulo;
 *   só as já alcançadas são botões;
 * - a etapa atual: título, descrição e o selo "Etapa N de M", com fade na
 *   troca (sem animação para quem pede menos movimento);
 * - conteúdo por seções (`SecaoDoCadastro`) e linhas (`LinhaDoCadastro`):
 *   rótulo e ajuda à esquerda, campos à direita, divisor fino entre linhas;
 * - rodapé fixo: a barra de progresso com "% concluído" e as ações.
 *
 * Quem usa decide a validação: ir adiante passa pelo `onSubmit` do
 * formulário (Enter num campo ou o botão principal).
 */
import { useId, type FormEvent, type MouseEvent, type ReactNode } from "react";
import {
  IconeAvancar,
  IconeCalendario,
  IconeEmail,
  IconeTelefone,
  IconeVoltar,
} from "../../ui/icones";
import { Button } from "../Button";
import { PageHeader } from "../PageHeader";
import { IconButton } from "../../ui";
import "./CadastroEmEtapas.css";
import "../FormField.css";

export interface EtapaDoCadastro {
  readonly titulo: string;
  readonly subtitulo: string;
  readonly descricao: ReactNode;
}

type EstadoDaEtapa = "atual" | "concluida" | "visitada" | "pendente";

const ROTULO_DO_ESTADO: Readonly<Record<EstadoDaEtapa, string>> = {
  atual: "etapa atual",
  concluida: "concluída",
  visitada: "visitada",
  pendente: "não iniciada",
};

export interface CadastroEmEtapasProps {
  /** Id do título da página (o shell foca por ele). */
  readonly tituloId: string;
  readonly titulo: string;
  readonly descricao: string;
  readonly rotuloVoltar: string;
  readonly onVoltarDaPagina: () => void;
  readonly acaoDoCabecalho?: ReactNode;
  /** T216 — ícone ao lado do título (ex.: o do modelo da pesquisa). */
  readonly iconeDoCabecalho?: ReactNode;
  readonly etapas: readonly EtapaDoCadastro[];
  /** Índice da etapa atual. */
  readonly atual: number;
  /** Maior etapa já alcançada (as anteriores ficam navegáveis). */
  readonly alcancada: number;
  readonly onIrParaEtapa: (indice: number) => void;
  /** Avançar ou concluir (o envio do formulário). */
  readonly onSubmit: (evento: FormEvent<HTMLFormElement>) => void;
  /** Rótulo do botão principal na última etapa. */
  readonly rotuloConcluir: string;
  /** Enviando: botões travados. */
  readonly ocupado?: boolean;
  /** Mensagem geral (falha de envio), acima do rodapé. */
  readonly mensagem?: ReactNode;
  /** Título da etapa atual, quando ele depende do que foi digitado. */
  readonly tituloDaEtapa?: string;
  /**
   * Um painel por etapa, TODOS montados (só o atual visível): nada do que foi
   * digitado sai do documento. Sem `paineis`, `children` é o conteúdo da
   * etapa atual.
   */
  readonly paineis?: readonly ReactNode[];
  /** Id do título de cada etapa (para quem move o foco até ele). */
  readonly idDoTituloDaEtapa?: (indice: number) => string;
  /** Entre o cabeçalho da página e o formulário (ex.: o aviso do rascunho). */
  readonly aposCabecalho?: ReactNode;
  /** No topo da coluna do conteúdo, antes da etapa (ex.: a empresa ativa). */
  readonly antesDoConteudo?: ReactNode;
  /** Classe a mais na raiz (estilos próprios da tela). */
  readonly className?: string;
  /** Nome acessível do formulário. */
  readonly rotuloDoFormulario?: string;
  /** Id do botão principal (quem move o foco até ele). */
  readonly idBotaoPrincipal?: string;
  /** Trava só o botão principal (ex.: dados ainda carregando). */
  readonly principalDesabilitado?: boolean;
  /**
   * T216 — no lugar da barra de progresso, um resumo da etapa ao lado do
   * botão principal ("3 perguntas · 2 obrigatórias"); `null` só tira a barra.
   * Sem a prop, a barra de "% concluído" continua.
   */
  readonly resumoDoRodape?: ReactNode;
  /**
   * T218 (P3-15) — dica curta antes dos botões, sem tirar a barra de
   * progresso (ex.: por que o botão principal está desabilitado).
   */
  readonly dicaDoRodape?: ReactNode;
  /** T216 — o rótulo do botão de avançar ("Próximo: Participantes"). */
  readonly rotuloDoProximo?: string;
  /** Ações à esquerda, ao lado do "% concluído" (ex.: Salvar rascunho). */
  readonly acoesDoProgresso?: ReactNode;
  /** Mostra "Cancelar" também depois da 1ª etapa, antes de "Voltar". */
  readonly cancelarEmTodaEtapa?: boolean;
  /**
   * T232 — edição por seções livres (ex.: vaga já publicada): o rodapé fica
   * só com "Cancelar" e o botão principal, sem "Voltar".
   */
  readonly semVoltar?: boolean;
  /** T232 — nome da coluna de etapas ("Seções" na edição por seções). */
  readonly rotuloDasEtapas?: string;
  /**
   * T232 — no lugar do selo "Etapa N de M" (ex.: "Última alteração: 05/12");
   * `null` tira o selo. Sem a prop, o selo continua.
   */
  readonly seloDaEtapa?: ReactNode;
  /** T232 — ações logo antes do botão principal (ex.: Salvar como rascunho). */
  readonly antesDoPrincipal?: ReactNode;
  readonly children?: ReactNode;
}

export function CadastroEmEtapas({
  tituloId,
  titulo,
  descricao,
  rotuloVoltar,
  onVoltarDaPagina,
  acaoDoCabecalho,
  iconeDoCabecalho,
  etapas,
  atual,
  alcancada,
  onIrParaEtapa,
  onSubmit,
  rotuloConcluir,
  ocupado = false,
  mensagem,
  tituloDaEtapa,
  paineis,
  idDoTituloDaEtapa,
  aposCabecalho,
  antesDoConteudo,
  className,
  rotuloDoFormulario,
  idBotaoPrincipal,
  principalDesabilitado = false,
  resumoDoRodape,
  dicaDoRodape,
  rotuloDoProximo,
  acoesDoProgresso,
  cancelarEmTodaEtapa = false,
  semVoltar = false,
  rotuloDasEtapas = "Etapas",
  seloDaEtapa,
  antesDoPrincipal,
  children,
}: CadastroEmEtapasProps) {
  const base = useId();
  const idDoTitulo = (indice: number) =>
    idDoTituloDaEtapa ? idDoTituloDaEtapa(indice) : `${base}-etapa-${indice}`;
  const idProgresso = `${base}-progresso`;
  const ultima = atual === etapas.length - 1;

  /** Título, descrição e o selo "Etapa N de M" de uma etapa. */
  function cabecalhoDaEtapa(indice: number) {
    const etapa = etapas[indice]!;
    return (
      <header className="cadastro-etapas__etapa-cabecalho">
        <div className="cadastro-etapas__etapa-textos">
          <h2
            id={idDoTitulo(indice)}
            className="cadastro-etapas__etapa-titulo"
            tabIndex={-1}
          >
            <span className="cadastro-etapas__so-leitor">
              Etapa {indice + 1} de {etapas.length}:{" "}
            </span>
            {indice === atual && tituloDaEtapa ? tituloDaEtapa : etapa.titulo}
          </h2>
          <p className="cadastro-etapas__etapa-descricao">{etapa.descricao}</p>
        </div>
        {seloDaEtapa === undefined ? (
          <span className="cadastro-etapas__etapa-selo" aria-hidden="true">
            Etapa {indice + 1} de {etapas.length}
          </span>
        ) : seloDaEtapa === null ? null : (
          <span className="cadastro-etapas__etapa-selo">{seloDaEtapa}</span>
        )}
      </header>
    );
  }
  const progresso = Math.round(((atual + 1) / etapas.length) * 100);

  return (
    <div
      className={className ? `cadastro-etapas ${className}` : "cadastro-etapas"}
    >
      <header className="cadastro-etapas__cabecalho">
        <IconButton
          label={rotuloVoltar}
          icon={<IconeVoltar tamanho={18} />}
          className="cadastro-etapas__voltar"
          onClick={onVoltarDaPagina}
        />
        {iconeDoCabecalho}
        <PageHeader
          headingLevel={1}
          titleId={tituloId}
          title={titulo}
          description={descricao}
          actions={acaoDoCabecalho}
        />
      </header>

      {aposCabecalho}

      <form
        className="cadastro-etapas__form"
        noValidate
        onSubmit={onSubmit}
        {...(rotuloDoFormulario ? { "aria-label": rotuloDoFormulario } : {})}
      >
        <div className="cadastro-etapas__corpo">
          <nav
            className="cadastro-etapas__etapas"
            aria-label={
              rotuloDasEtapas === "Etapas"
                ? "Etapas do cadastro"
                : rotuloDasEtapas
            }
          >
            <p className="cadastro-etapas__etapas-rotulo" aria-hidden="true">
              {rotuloDasEtapas}
            </p>
            <ol className="cadastro-etapas__etapas-lista">
              {etapas.map((e, indice) => {
                const estado: EstadoDaEtapa =
                  indice === atual
                    ? "atual"
                    : indice < alcancada
                      ? "concluida"
                      : indice === alcancada
                        ? "visitada"
                        : "pendente";
                const conteudo = (
                  <>
                    <span
                      className="cadastro-etapas__etapa-marcador"
                      aria-hidden="true"
                    >
                      {estado === "concluida" ? <IconeConcluida /> : indice + 1}
                    </span>
                    <span
                      className="cadastro-etapas__etapa-nome"
                      aria-hidden="true"
                    >
                      {e.titulo}
                      <span className="cadastro-etapas__etapa-sub">
                        {e.subtitulo}
                      </span>
                    </span>
                    <span className="cadastro-etapas__so-leitor">
                      {`Etapa ${indice + 1}: ${e.titulo}, ${ROTULO_DO_ESTADO[estado]}`}
                    </span>
                  </>
                );
                return (
                  <li
                    key={e.titulo}
                    className={`cadastro-etapas__etapa-item cadastro-etapas__etapa-item--${estado}`}
                  >
                    {estado === "concluida" || estado === "visitada" ? (
                      <button
                        type="button"
                        className="cadastro-etapas__etapa-passo"
                        disabled={ocupado}
                        onClick={() => onIrParaEtapa(indice)}
                      >
                        {conteudo}
                      </button>
                    ) : (
                      <span
                        className="cadastro-etapas__etapa-passo"
                        {...(estado === "atual"
                          ? { "aria-current": "step" as const }
                          : {})}
                      >
                        {conteudo}
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>
          </nav>

          <div className="cadastro-etapas__conteudo">
            {antesDoConteudo}
            {paineis ? (
              paineis.map((painel, indice) => (
                <section
                  key={indice}
                  className="cadastro-etapas__etapa"
                  aria-labelledby={idDoTitulo(indice)}
                  hidden={indice !== atual}
                >
                  {cabecalhoDaEtapa(indice)}
                  {painel}
                </section>
              ))
            ) : (
              // A `key` remonta a etapa na troca: é o que dispara o fade.
              <section
                key={atual}
                className="cadastro-etapas__etapa"
                aria-labelledby={idDoTitulo(atual)}
              >
                {cabecalhoDaEtapa(atual)}
                {children}
              </section>
            )}
            {mensagem}
          </div>
        </div>

        <div className="cadastro-etapas__rodape">
          {resumoDoRodape === undefined ? (
            <div className="cadastro-etapas__progresso">
              <progress
                className="cadastro-etapas__progresso-barra"
                max={100}
                value={progresso}
                aria-labelledby={idProgresso}
              />
              <p id={idProgresso} className="cadastro-etapas__progresso-texto">
                {progresso}% concluído
              </p>
              {acoesDoProgresso ? (
                <span className="cadastro-etapas__progresso-acoes">
                  {acoesDoProgresso}
                </span>
              ) : null}
            </div>
          ) : acoesDoProgresso ? (
            <div className="cadastro-etapas__progresso">
              <span className="cadastro-etapas__progresso-acoes">
                {acoesDoProgresso}
              </span>
            </div>
          ) : null}
          <div
            className={
              resumoDoRodape === undefined
                ? "cadastro-etapas__rodape-acoes"
                : "cadastro-etapas__rodape-acoes cadastro-etapas__rodape-acoes--com-resumo"
            }
          >
            {dicaDoRodape ? (
              <span className="cadastro-etapas__rodape-resumo">
                {dicaDoRodape}
              </span>
            ) : null}
            {atual === 0 || semVoltar ? (
              <Button
                type="button"
                variant="subtle"
                onClick={onVoltarDaPagina}
                disabled={ocupado}
              >
                Cancelar
              </Button>
            ) : (
              <>
                {cancelarEmTodaEtapa ? (
                  <Button
                    type="button"
                    variant="subtle"
                    onClick={onVoltarDaPagina}
                    disabled={ocupado}
                  >
                    Cancelar
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant={cancelarEmTodaEtapa ? "secondary" : "subtle"}
                  onClick={() => onIrParaEtapa(atual - 1)}
                  disabled={ocupado}
                >
                  Voltar
                </Button>
              </>
            )}
            {resumoDoRodape ? (
              <span className="cadastro-etapas__rodape-resumo">
                {resumoDoRodape}
              </span>
            ) : null}
            {antesDoPrincipal}
            <Button
              type="submit"
              variant="primary"
              disabled={ocupado || principalDesabilitado}
              {...(idBotaoPrincipal ? { id: idBotaoPrincipal } : {})}
              onClick={(evento) => {
                // Duplo clique em "Próxima etapa" não pode cair no "Concluir".
                if (evento.detail > 1) evento.preventDefault();
              }}
            >
              {ultima ? (
                rotuloConcluir
              ) : rotuloDoProximo ? (
                rotuloDoProximo
              ) : (
                <>
                  Próxima etapa
                  <IconeAvancar
                    className="cadastro-etapas__seta"
                    tamanho={16}
                  />
                </>
              )}
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}

/** Uma seção da etapa: título e descrição, e as linhas. */
export function SecaoDoCadastro({
  titulo,
  descricao,
  id: idPedido,
  children,
}: {
  readonly titulo: string;
  readonly descricao: ReactNode;
  /** Id do título (quando a tela o referencia). */
  readonly id?: string;
  readonly children: ReactNode;
}) {
  const gerado = useId();
  const id = idPedido ?? gerado;
  return (
    <section className="cadastro-etapas__secao" aria-labelledby={id}>
      <header className="cadastro-etapas__secao-cabecalho">
        <h3 id={id} className="cadastro-etapas__secao-titulo">
          {titulo}
        </h3>
        <p className="cadastro-etapas__secao-descricao">{descricao}</p>
      </header>
      {children}
    </section>
  );
}

/**
 * Uma linha: rótulo e ajuda à esquerda, campos à direita. Com `paraId`, o
 * rótulo é o `<label>` do campo; sem ele (dois campos lado a lado), a linha é
 * um grupo nomeado pelo rótulo, e cada campo tem o próprio nome.
 */
export function LinhaDoCadastro({
  rotulo,
  ajuda,
  paraId,
  dica,
  grupo = true,
  obrigatorio = false,
  children,
}: {
  readonly rotulo: string;
  readonly ajuda?: string;
  readonly paraId?: string;
  /** Ajuda extra ao lado do rótulo (ex.: o "?" de um campo). */
  readonly dica?: ReactNode;
  /**
   * Sem `paraId`, a linha é um grupo nomeado pelo rótulo. `false` quando o
   * único campo dela já tem nome próprio: o rótulo fica só visual.
   */
  readonly grupo?: boolean;
  /** Marca de campo obrigatório, a mesma do FormField (visual + leitor). */
  readonly obrigatorio?: boolean;
  readonly children: ReactNode;
}) {
  const base = useId();
  const marca = obrigatorio ? (
    <>
      <span className="evolli-field__required" aria-hidden="true">
        {" *"}
      </span>
      <span className="evolli-field__sr"> (obrigatório)</span>
    </>
  ) : null;
  const idRotulo = `${base}-rotulo`;
  return (
    <div
      className="cadastro-etapas__linha-cadastro"
      {...(paraId || !grupo
        ? {}
        : { role: "group", "aria-labelledby": idRotulo })}
    >
      <div className="cadastro-etapas__linha-rotulo">
        <div className="cadastro-etapas__linha-cabeca">
          {paraId ? (
            <label
              id={idRotulo}
              htmlFor={paraId}
              className="cadastro-etapas__linha-titulo"
            >
              {rotulo}
              {marca}
            </label>
          ) : (
            <p id={idRotulo} className="cadastro-etapas__linha-titulo">
              {rotulo}
              {marca}
            </p>
          )}
          {dica}
        </div>
        {ajuda ? <p className="cadastro-etapas__linha-ajuda">{ajuda}</p> : null}
      </div>
      <div className="cadastro-etapas__linha-campos">{children}</div>
    </div>
  );
}

const ICONES_DA_CAIXA = {
  email: IconeEmail,
  telefone: IconeTelefone,
  data: IconeCalendario,
} as const;

/**
 * T247 (AJ-12) — o campo com um ícone de 16px à esquerda (e, se houver, um
 * texto à direita, como a idade), na mesma caixa de 42px dos demais campos,
 * como na referência. O ícone é só ilustração; o nome do campo segue no
 * rótulo.
 */
export function CaixaComIcone({
  icone,
  sufixo,
  children,
}: {
  readonly icone: keyof typeof ICONES_DA_CAIXA;
  readonly sufixo?: string;
  readonly children: ReactNode;
}) {
  const Icone = ICONES_DA_CAIXA[icone];
  // T247 (AJ-15) — na data, clicar no ícone ou no campo abre o calendário do
  // navegador (digitar continua valendo); só de leitura, não abre.
  const abrirCalendario =
    icone === "data"
      ? (evento: MouseEvent<HTMLDivElement>) => {
          const campo =
            evento.currentTarget.querySelector<HTMLInputElement>(
              "input[type='date']",
            );
          if (!campo || campo.readOnly || campo.disabled) return;
          campo.focus();
          try {
            campo.showPicker();
          } catch {
            // Navegador sem showPicker ou que recusou: fica a digitação.
          }
        }
      : undefined;
  return (
    // O clique só complementa: o campo continua focável e digitável.
    <div
      className="cadastro-etapas__com-prefixo cadastro-etapas__com-icone"
      onClick={abrirCalendario}
    >
      <span className="cadastro-etapas__icone-do-campo" aria-hidden="true">
        <Icone tamanho={16} />
      </span>
      {children}
      {sufixo ? (
        <span className="cadastro-etapas__sufixo-do-campo">{sufixo}</span>
      ) : null}
    </div>
  );
}

/**
 * T247 (AJ-12) — a idade em anos completos a partir de "AAAA-MM-DD", como a
 * referência mostra ao lado da data de nascimento. Vazia sem data válida ou
 * com data no futuro.
 */
export function textoDaIdade(iso: string, hoje: Date = new Date()): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return "";
  const [ano, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const nascimento = new Date(ano, mes - 1, dia);
  if (
    nascimento.getFullYear() !== ano ||
    nascimento.getMonth() !== mes - 1 ||
    nascimento.getDate() !== dia ||
    nascimento > hoje
  ) {
    return "";
  }
  let idade = hoje.getFullYear() - ano;
  if (
    hoje.getMonth() < mes - 1 ||
    (hoje.getMonth() === mes - 1 && hoje.getDate() < dia)
  ) {
    idade -= 1;
  }
  if (idade < 1) return "Menos de 1 ano";
  return idade === 1 ? "1 ano" : `${idade} anos`;
}

function IconeConcluida() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M3.5 8.5l3 3 6-7" />
    </svg>
  );
}

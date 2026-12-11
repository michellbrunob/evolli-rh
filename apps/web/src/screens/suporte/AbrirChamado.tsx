/**
 * T238 — R-180: abrir chamado. Seções com o rótulo à esquerda e o campo à
 * direita; rodapé fixo com Cancelar e Enviar chamado. Erros por campo só
 * depois da primeira tentativa.
 */
import { type ReactNode, useId, useState } from "react";
import {
  type AnexoDoSuporte,
  AREAS_DO_SUPORTE,
  type AreaDoSuporte,
  type ClienteDoSuporte,
  ErroDoSuporte,
  LIMITES_DO_SUPORTE,
  type TipoDeChamado,
  TIPOS_DE_CHAMADO,
} from "../../api/suporteClient";
import { useEdicaoEmAndamento } from "../../app/edicoesPendentes";
import { Button, PageHeader } from "../../components";
import { mascararTelefone } from "../../format/mascaras";
import { formatarInteiro } from "../../format/moeda";
import { ListaDeEscolha } from "../../ui";
import { IconeVoltar } from "../../ui/icones";
import { CaixaDeAnexos } from "./CaixaDeAnexos";
import { SUPORTE_TITULO_ID } from "./ListaDeChamados";
import { MENSAGEM_DO_CAMPO } from "./regrasDoSuporte";
import type { PreenchimentoDoNovo } from "./rotasDeSuporte";

const EXPLICACAO_DO_TIPO: Readonly<Record<TipoDeChamado, string>> = {
  duvida: "Não sabe como fazer algo no sistema.",
  problema: "Algo deu erro ou não funciona como deveria.",
  sugestao: "Uma ideia para melhorar o sistema.",
  feedback: "O que você achou do sistema ou do atendimento.",
  outro: "Qualquer outro assunto.",
};

const OPCOES_DE_TIPO = TIPOS_DE_CHAMADO.map((t) => ({
  valor: t.valor,
  rotulo: t.rotulo,
  descricao: EXPLICACAO_DO_TIPO[t.valor],
}));

const OPCOES_DE_AREA = AREAS_DO_SUPORTE.map((a) => ({
  valor: a.valor,
  rotulo: a.rotulo,
}));

function Linha({
  id,
  rotulo,
  ajuda,
  obrigatorio = false,
  children,
}: {
  readonly id: string;
  readonly rotulo: string;
  readonly ajuda?: string;
  readonly obrigatorio?: boolean;
  readonly children: ReactNode;
}) {
  return (
    <div className="suporte__linha">
      <div className="suporte__linha-rotulo">
        <label id={`${id}-rotulo`} htmlFor={id}>
          {rotulo}
          {obrigatorio ? <span aria-hidden="true"> *</span> : null}
        </label>
        {ajuda ? <p className="suporte__ajuda">{ajuda}</p> : null}
      </div>
      <div className="suporte__linha-campo">{children}</div>
    </div>
  );
}

function Erro({
  id,
  texto,
}: {
  readonly id: string;
  readonly texto?: string | undefined;
}) {
  if (!texto) return null;
  return (
    <p className="suporte__erro" id={id}>
      {texto}
    </p>
  );
}

export function AbrirChamado({
  cliente,
  preenchimento,
  email,
  telefoneSugerido,
  onCancelar,
  onAberto,
}: {
  readonly cliente: ClienteDoSuporte;
  readonly preenchimento: PreenchimentoDoNovo;
  readonly email: string;
  readonly telefoneSugerido: string | null;
  readonly onCancelar: () => void;
  readonly onAberto: (numero: number) => void;
}) {
  const base = useId();
  const id = (s: string) => `${base}-${s}`;
  const [tipo, setTipo] = useState<TipoDeChamado | "">(
    preenchimento.tipo ?? "",
  );
  const [area, setArea] = useState<AreaDoSuporte | "">(
    preenchimento.area ?? "",
  );
  const [relato, setRelato] = useState(preenchimento.mensagem ?? "");
  const [telefone, setTelefone] = useState(
    telefoneSugerido ? mascararTelefone(telefoneSugerido) : "",
  );
  const [anexos, setAnexos] = useState<readonly AnexoDoSuporte[]>([]);
  const [tentou, setTentou] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [doServidor, setDoServidor] = useState<Record<string, string>>({});
  const [falha, setFalha] = useState<string | null>(null);

  const alterado =
    tipo !== (preenchimento.tipo ?? "") ||
    area !== (preenchimento.area ?? "") ||
    relato !== (preenchimento.mensagem ?? "") ||
    anexos.length > 0;
  useEdicaoEmAndamento("Abrir chamado", {
    pendente: alterado && !enviando,
    salvando: enviando,
  });

  const tamanho = relato.trim().length;
  const digitos = telefone.replace(/\D/g, "");
  const erros: Record<string, string> = {};
  if (!tipo) erros.tipo = MENSAGEM_DO_CAMPO.tipo_obrigatorio!;
  if (!area) erros.area = MENSAGEM_DO_CAMPO.area_obrigatoria!;
  if (tamanho < LIMITES_DO_SUPORTE.relatoMinimo)
    erros.relato = MENSAGEM_DO_CAMPO.relato_curto!;
  if (tamanho > LIMITES_DO_SUPORTE.relatoMaximo)
    erros.relato = MENSAGEM_DO_CAMPO.relato_longo!;
  if (digitos && digitos.length !== 10 && digitos.length !== 11)
    erros.telefone = MENSAGEM_DO_CAMPO.telefone_invalido!;
  for (const [campo, motivo] of Object.entries(doServidor)) {
    erros[campo] ??= MENSAGEM_DO_CAMPO[motivo] ?? "Confira este campo.";
  }
  const visivel = (campo: string) => (tentou ? erros[campo] : undefined);

  async function enviar() {
    setTentou(true);
    setFalha(null);
    setDoServidor({});
    if (Object.keys(erros).some((k) => k !== "anexos")) return;
    if (!tipo || !area) return;
    setEnviando(true);
    try {
      const { numero } = await cliente.abrir({
        tipo,
        area,
        relato: relato.trim(),
        ...(digitos ? { telefone: digitos } : {}),
        ...(anexos.length ? { anexoIds: anexos.map((a) => a.id) } : {}),
      });
      onAberto(numero);
    } catch (e) {
      if (e instanceof ErroDoSuporte && Object.keys(e.campos).length > 0) {
        setDoServidor({ ...e.campos });
      } else {
        setFalha("Não foi possível enviar o chamado. Tente de novo.");
      }
      setEnviando(false);
    }
  }

  const quantos = Object.keys(erros).length;

  return (
    <div className="suporte suporte--formulario">
      <button type="button" className="suporte__voltar" onClick={onCancelar}>
        <IconeVoltar tamanho={16} />
        Suporte
      </button>
      <PageHeader
        headingLevel={1}
        titleId={SUPORTE_TITULO_ID}
        title="Abrir chamado"
        description="Conte o que precisa. A equipe de suporte responde por aqui e avisa no seu e-mail."
      />
      <form
        className="suporte__formulario"
        noValidate
        aria-label="Abrir chamado"
        onSubmit={(e) => {
          e.preventDefault();
          void enviar();
        }}
      >
        <section className="suporte__secao" aria-labelledby={id("s1")}>
          <h2 id={id("s1")} className="suporte__secao-titulo">
            Sobre o chamado
          </h2>
          <Linha id={id("tipo")} rotulo="Tipo" obrigatorio>
            <ListaDeEscolha
              id={id("tipo")}
              aria-labelledby={`${id("tipo")}-rotulo`}
              opcoes={OPCOES_DE_TIPO}
              valor={tipo}
              vazio="Escolha o tipo"
              direcao="abaixo"
              aria-invalid={!!visivel("tipo")}
              {...(visivel("tipo")
                ? { "aria-describedby": id("tipo-erro") }
                : {})}
              onMudar={(v) => setTipo(v as TipoDeChamado)}
            />
            <Erro id={id("tipo-erro")} texto={visivel("tipo")} />
          </Linha>
          <Linha id={id("area")} rotulo="Área do sistema" obrigatorio>
            <ListaDeEscolha
              id={id("area")}
              aria-labelledby={`${id("area")}-rotulo`}
              opcoes={OPCOES_DE_AREA}
              valor={area}
              vazio="Escolha a área"
              direcao="abaixo"
              aria-invalid={!!visivel("area")}
              {...(visivel("area")
                ? { "aria-describedby": id("area-erro") }
                : {})}
              onMudar={(v) => setArea(v as AreaDoSuporte)}
            />
            <Erro id={id("area-erro")} texto={visivel("area")} />
          </Linha>
        </section>

        <section className="suporte__secao" aria-labelledby={id("s2")}>
          <h2 id={id("s2")} className="suporte__secao-titulo">
            O que aconteceu?
          </h2>
          <Linha
            id={id("relato")}
            rotulo="Relato"
            ajuda="Diga o que tentou fazer, o que apareceu na tela e o que esperava."
            obrigatorio
          >
            <textarea
              id={id("relato")}
              className="suporte__texto"
              rows={7}
              value={relato}
              maxLength={LIMITES_DO_SUPORTE.relatoMaximo}
              aria-invalid={!!visivel("relato")}
              aria-describedby={`${id("relato-conta")} ${id("relato-aviso")}${visivel("relato") ? ` ${id("relato-erro")}` : ""}`}
              onChange={(e) => setRelato(e.target.value)}
            />
            <div className="suporte__texto-rodape">
              <span className="suporte__ajuda" id={id("relato-aviso")}>
                Nunca mande senha nem CPF completo no chamado.
              </span>
              <span className="suporte__contador" id={id("relato-conta")}>
                {formatarInteiro(relato.length)}/
                {formatarInteiro(LIMITES_DO_SUPORTE.relatoMaximo)}
              </span>
            </div>
            <Erro id={id("relato-erro")} texto={visivel("relato")} />
          </Linha>
          <Linha
            id={id("anexos")}
            rotulo="Prints e arquivos"
            ajuda="Opcional. Um print da tela ajuda a entender o problema."
          >
            <CaixaDeAnexos
              id={id("anexos")}
              anexos={anexos}
              onMudar={setAnexos}
              cliente={cliente}
              desabilitado={enviando}
            />
            <Erro id={id("anexos-erro")} texto={visivel("anexos")} />
          </Linha>
        </section>

        <section className="suporte__secao" aria-labelledby={id("s3")}>
          <h2 id={id("s3")} className="suporte__secao-titulo">
            Contato
          </h2>
          <Linha
            id={id("email")}
            rotulo="E-mail"
            ajuda="O da sua conta. Para trocar, fale com quem administra o acesso da sua empresa."
          >
            <input
              id={id("email")}
              className="suporte__campo"
              value={email}
              readOnly
              aria-readonly="true"
            />
          </Linha>
          <Linha
            id={id("telefone")}
            rotulo="Telefone"
            ajuda="Opcional. Só se precisarmos falar com você."
          >
            <input
              id={id("telefone")}
              className="suporte__campo"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              value={telefone}
              placeholder="(00) 00000-0000"
              aria-invalid={!!visivel("telefone")}
              aria-describedby={
                visivel("telefone") ? id("telefone-erro") : undefined
              }
              onChange={(e) => setTelefone(mascararTelefone(e.target.value))}
            />
            <Erro id={id("telefone-erro")} texto={visivel("telefone")} />
          </Linha>
        </section>

        <footer className="pagina-secoes__rodape suporte__rodape">
          <p className="suporte__rodape-texto" role="status">
            {falha ??
              (tentou && quantos > 0
                ? quantos === 1
                  ? "Confira 1 campo."
                  : `Confira ${quantos} campos.`
                : "A equipe de suporte responde por aqui, em dias úteis.")}
          </p>
          <Button
            type="button"
            variant="subtle"
            disabled={enviando}
            onClick={onCancelar}
          >
            Cancelar
          </Button>
          <Button type="submit" disabled={enviando} aria-busy={enviando}>
            {enviando ? "Enviando…" : "Enviar chamado"}
          </Button>
        </footer>
      </form>
    </div>
  );
}

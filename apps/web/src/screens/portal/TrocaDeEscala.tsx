/**
 * T224 — "Pedir troca" na Minha escala: troca de turno ou folga num dia a
 * partir de amanhã, com um recado para o RH. O pedido vai primeiro ao gestor
 * (quando há gestor direto) e depois ao RH, que decide e ajusta o quadro.
 * Os pedidos de troca da pessoa ficam listados com o selo da situação.
 */
import { useId, useState } from "react";
import {
  cancelarMeuPedido,
  ErroDoPortal,
  fazerPedido,
  listarMeusPedidos,
  type PedidoAoRh,
  type SituacaoDoPedidoDoPortal,
} from "../../api/portalClient";
import { Button, StatusBadge, type StatusVariant } from "../../components";
import { diaCivilDeHoje, diaPorExtensoComSemana } from "../../format/data";
import { Sheet } from "../../ui";
import { dataDigitadaParaIso } from "../../format/dataDigitada";
import { IconeEnviar, IconeJornada } from "../../ui/icones";
import { CampoDeData } from "./CampoDeData";
import "./TrocaDeEscala.css";
import { Cartao, useCarga } from "./componentesDoPortal";
import { GarantirAvisos, useAvisar } from "../../ui/avisos";

const LIMITE = 500;

const SITUACAO: Readonly<
  Record<SituacaoDoPedidoDoPortal, { rotulo: string; variante: StatusVariant }>
> = {
  aguardando_gestor: { rotulo: "Aguardando o gestor", variante: "warning" },
  pendente: { rotulo: "Aguardando o RH", variante: "warning" },
  aprovada: { rotulo: "Aprovada", variante: "success" },
  recusada: { rotulo: "Recusada", variante: "danger" },
  cancelada: { rotulo: "Cancelada", variante: "neutral" },
};

const ROTULO_DO_TIPO = { turno: "Troca de turno", folga: "Folga" } as const;

/** Amanhã (o primeiro dia que dá para pedir). */
function amanha(): string {
  const d = new Date(`${diaCivilDeHoje()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

type Erros = Partial<
  Record<"tipo" | "dia" | "diaDesejado" | "mensagem", string>
>;

const MENSAGEM_DO_CAMPO = {
  tipo: { obrigatorio: "Escolha o que você quer pedir." },
  dia: {
    obrigatorio: "Escolha o dia.",
    invalido: "Escolha um dia a partir de amanhã.",
  },
  diaDesejado: { invalido: "Escolha um dia a partir de amanhã." },
  mensagem: {
    obrigatorio: "Conte ao RH o motivo.",
    longo_demais: `Use até ${LIMITE} caracteres.`,
  },
} as const;

export function PedidosDeTroca(props: { readonly podePedir: boolean }) {
  // T247 (AJ-24): montada sozinha (testes), ganha o próprio provedor.
  return (
    <GarantirAvisos>
      <PedidosDeTrocaInterno {...props} />
    </GarantirAvisos>
  );
}

function PedidosDeTrocaInterno({ podePedir }: { readonly podePedir: boolean }) {
  const { dados, recarregar } = useCarga(listarMeusPedidos);
  const [aberto, setAberto] = useState(false);
  // Só a falha, para o leitor de tela; o êxito vai ao aviso flutuante.
  const [aviso, setAviso] = useState("");
  const avisar = useAvisar();
  const trocas = (dados ?? []).filter((p) => p.tipo === "troca_escala");

  const cancelar = async (p: PedidoAoRh) => {
    try {
      await cancelarMeuPedido(p.id);
      // T247 (AJ-24): êxito no aviso flutuante.
      setAviso("");
      avisar("Pedido de troca cancelado.");
    } catch {
      setAviso("Não foi possível cancelar agora. Tente de novo.");
    }
    recarregar();
  };

  return (
    <>
      <p className="portal-so-leitor" role="status">
        {aviso}
      </p>
      {podePedir ? (
        <div className="portal-escala__troca">
          <Button type="button" onClick={() => setAberto(true)}>
            Pedir troca
          </Button>
        </div>
      ) : null}
      {trocas.length > 0 ? (
        <Cartao titulo="Seus pedidos de troca" rotuloId="portal-escala-trocas">
          <ul className="portal-lista">
            {trocas.map((p) => {
              const c = p.conteudo as {
                tipo?: "turno" | "folga";
                dia?: string;
                mensagem?: string;
              };
              const s = SITUACAO[p.situacao];
              const aberta =
                p.situacao === "pendente" || p.situacao === "aguardando_gestor";
              const titulo = `${c.tipo ? ROTULO_DO_TIPO[c.tipo] : "Troca"}${
                c.dia ? ` em ${diaPorExtensoComSemana(c.dia)}` : ""
              }`;
              return (
                <li
                  key={p.id}
                  className="portal-lista__item portal-escala__troca-item"
                >
                  <span className="portal-lista__texto">
                    <p className="portal-lista__titulo">{titulo}</p>
                    {c.mensagem ? (
                      <p className="portal-lista__sub">{c.mensagem}</p>
                    ) : null}
                    {p.situacao === "recusada" && p.motivoRecusa ? (
                      <p className="portal-lista__sub">
                        Motivo do RH: {p.motivoRecusa}
                      </p>
                    ) : null}
                  </span>
                  <StatusBadge variant={s.variante}>{s.rotulo}</StatusBadge>
                  {aberta ? (
                    <Button
                      type="button"
                      variant="subtle"
                      aria-label={`Cancelar: ${titulo}`}
                      onClick={() => void cancelar(p)}
                    >
                      Cancelar
                    </Button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </Cartao>
      ) : null}
      <GavetaDeTroca
        aberto={aberto}
        onFechar={() => setAberto(false)}
        onEnviado={(p) => {
          setAberto(false);
          // T247 (AJ-24): êxito no aviso flutuante.
          setAviso("");
          if (p.situacao === "aguardando_gestor") {
            avisar("Pedido enviado.", {
              texto: "Ele vai primeiro ao seu gestor e depois ao RH.",
            });
          } else {
            avisar("Pedido enviado ao RH.");
          }
          recarregar();
        }}
      />
    </>
  );
}

function GavetaDeTroca({
  aberto,
  onFechar,
  onEnviado,
}: {
  readonly aberto: boolean;
  readonly onFechar: () => void;
  readonly onEnviado: (p: PedidoAoRh) => void;
}) {
  const id = useId();
  const [tipo, setTipo] = useState<"turno" | "folga">("turno");
  // P-02 — o texto digitado (dd/mm/aaaa); o ISO sai dele.
  const [textoDia, setTextoDia] = useState("");
  const [textoDesejado, setTextoDesejado] = useState("");
  const dia = dataDigitadaParaIso(textoDia) ?? (textoDia ? "invalido" : "");
  const diaDesejado =
    dataDigitadaParaIso(textoDesejado) ?? (textoDesejado ? "invalido" : "");
  const [mensagem, setMensagem] = useState("");
  const [erros, setErros] = useState<Erros>({});
  const [falha, setFalha] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const minimo = amanha();

  const limpar = () => {
    setTipo("turno");
    setTextoDia("");
    setTextoDesejado("");
    setMensagem("");
    setErros({});
    setFalha(null);
  };
  const fechar = () => {
    limpar();
    onFechar();
  };

  const enviar = async () => {
    const novos: Erros = {};
    if (!dia) novos.dia = MENSAGEM_DO_CAMPO.dia.obrigatorio;
    else if (dia === "invalido" || dia < minimo)
      novos.dia = MENSAGEM_DO_CAMPO.dia.invalido;
    if (diaDesejado && (diaDesejado === "invalido" || diaDesejado < minimo)) {
      novos.diaDesejado = MENSAGEM_DO_CAMPO.diaDesejado.invalido;
    }
    if (!mensagem.trim())
      novos.mensagem = MENSAGEM_DO_CAMPO.mensagem.obrigatorio;
    setErros(novos);
    setFalha(null);
    if (Object.keys(novos).length > 0 || enviando) return;
    setEnviando(true);
    try {
      const p = await fazerPedido("troca_escala", {
        tipo,
        dia,
        ...(diaDesejado ? { diaDesejado } : {}),
        mensagem: mensagem.trim(),
      });
      limpar();
      onEnviado(p);
    } catch (e) {
      if (e instanceof ErroDoPortal && e.campos.length > 0) {
        const doServidor: Erros = {};
        for (const c of e.campos) {
          const texto = (
            MENSAGEM_DO_CAMPO as Readonly<
              Record<string, Readonly<Record<string, string>>>
            >
          )[c.campo]?.[c.motivo];
          if (texto) doServidor[c.campo as keyof Erros] = texto;
        }
        setErros(doServidor);
        if (Object.keys(doServidor).length === 0) {
          setFalha("Confira os dados do pedido.");
        }
      } else {
        setFalha("Não foi possível enviar agora. Tente de novo.");
      }
    } finally {
      setEnviando(false);
    }
  };

  const campo = (nome: keyof Erros) =>
    erros[nome]
      ? { "aria-invalid": true, "aria-describedby": `${id}-${nome}-erro` }
      : {};
  const Erro = ({ nome }: { nome: keyof Erros }) =>
    erros[nome] ? (
      <p id={`${id}-${nome}-erro`} className="portal-escala__erro">
        {erros[nome]}
      </p>
    ) : null;

  return (
    <Sheet
      aberto={aberto}
      titulo="Pedir troca"
      subtitulo="Vai ao seu gestor (se houver) e ao RH."
      icone={<IconeJornada tamanho={20} />}
      onFechar={fechar}
      bloqueado={enviando}
      alterado={textoDia !== "" || mensagem !== ""}
      rodape={
        <div className="portal-escala__rodape">
          <Button
            type="button"
            variant="secondary"
            onClick={fechar}
            disabled={enviando}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            onClick={() => void enviar()}
            disabled={enviando}
            aria-busy={enviando}
          >
            <IconeEnviar tamanho={16} />
            {enviando ? "Enviando…" : "Enviar pedido"}
          </Button>
        </div>
      }
    >
      <div className="portal-escala__form">
        <fieldset className="portal-escala__campo">
          <legend>O que você quer pedir?</legend>
          <div className="portal-pilulas">
            {(["turno", "folga"] as const).map((t) => (
              <button
                key={t}
                type="button"
                className="portal-pilula"
                aria-pressed={tipo === t}
                onClick={() => setTipo(t)}
              >
                {ROTULO_DO_TIPO[t]}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="portal-escala__datas">
          <CampoDeData
            id={`${id}-dia`}
            rotulo="Dia"
            obrigatorio
            valor={textoDia}
            min={minimo}
            onMudar={setTextoDia}
            {...(erros.dia ? { erro: erros.dia } : {})}
          />
          <CampoDeData
            id={`${id}-desejado`}
            rotulo="Dia desejado (opcional)"
            valor={textoDesejado}
            min={minimo}
            onMudar={setTextoDesejado}
            {...(erros.diaDesejado ? { erro: erros.diaDesejado } : {})}
          />
        </div>
        <div className="portal-escala__campo">
          <label htmlFor={`${id}-mensagem`}>
            Mensagem para o RH <span aria-hidden="true">*</span>
          </label>
          <textarea
            id={`${id}-mensagem`}
            rows={4}
            maxLength={LIMITE}
            value={mensagem}
            onChange={(e) => setMensagem(e.target.value)}
            {...campo("mensagem")}
          />
          <p className="portal-escala__contador" aria-live="polite">
            {mensagem.length}/{LIMITE}
          </p>
          <Erro nome="mensagem" />
        </div>
        {falha ? (
          <p className="portal-escala__erro" role="alert">
            {falha}
          </p>
        ) : null}
      </div>
    </Sheet>
  );
}

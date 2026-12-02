/**
 * T224 — Solicitações (D5): tudo o que a pessoa pediu, num lugar só — os
 * pedidos de férias e ausências, as alterações de dados e as solicitações
 * que o RH registrou na Central para o vínculo dela (só leitura). Pedidos
 * novos saem de Férias e ausências e de Editar meus dados.
 */
import { Button, StatusBadge, type StatusVariant } from "../../components";
import { obterSolicitacoes } from "../../api/portalClient";
import { formatarDiaCivil, formatarInstante } from "../../format/data";
import { plural } from "../../format/plural";
import {
  IconeAviao,
  IconeEditar,
  IconeFaltaJustificada,
} from "../../ui/icones";
import {
  CabecalhoDaTela,
  Carregando,
  Cartao,
  FalhaAoCarregar,
  useCarga,
} from "./componentesDoPortal";
import { usePortal } from "./contextoDoPortal";
import {
  codigoLegivel,
  ROTULO_DA_ALTERACAO,
  ROTULO_DO_STATUS,
  rotuloDoTipo,
  VARIANTE_DA_ALTERACAO,
  VARIANTE_DO_STATUS,
} from "./textosDoPortal";

const TIPO_DA_CENTRAL: Readonly<Record<string, string>> = {
  contestacao_ajuste_ponto: "Ajuste de ponto",
  ausencia: "Ausência",
  ferias: "Férias",
  atualizacao_cadastral: "Atualização cadastral",
  atestado: "Atestado",
  beneficios: "Benefícios",
};

const SITUACAO_DA_CENTRAL: Readonly<
  Record<string, { rotulo: string; variante: StatusVariant }>
> = {
  rascunho: { rotulo: "Rascunho", variante: "neutral" },
  enviada: { rotulo: "Enviada", variante: "info" },
  em_revisao_rh: { rotulo: "Em análise no RH", variante: "warning" },
  aguardando_informacao: {
    rotulo: "Aguardando informação",
    variante: "warning",
  },
  encaminhada_para_operacao_rh: { rotulo: "Encaminhada", variante: "success" },
  recusada: { rotulo: "Recusada", variante: "danger" },
  cancelada: { rotulo: "Cancelada", variante: "neutral" },
};

export function SolicitacoesPortal() {
  const { navegar } = usePortal();
  const carga = useCarga(obterSolicitacoes);
  const d = carga.dados;
  const pedidos = d?.ausencias.filter((a) => a.pedidoPorVoce) ?? [];
  const total = d ? pedidos.length + d.alteracoes.length + d.central.length : 0;

  return (
    <>
      <CabecalhoDaTela
        tela="solicitacoes"
        subtitulo="Tudo o que você pediu ao RH e a situação de cada pedido."
        acoes={
          <>
            <Button
              type="button"
              variant="secondary"
              onClick={() => navegar("ferias")}
            >
              <IconeAviao tamanho={16} />
              Pedir férias ou ausência
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => navegar("editar-dados")}
            >
              <IconeEditar tamanho={16} />
              Pedir alteração de dados
            </Button>
          </>
        }
      />
      {carga.estado === "falha" ? (
        <FalhaAoCarregar onTentar={carga.recarregar} />
      ) : !d ? (
        <Carregando />
      ) : total === 0 ? (
        <Cartao>
          <div className="portal-vazio">
            <IconeFaltaJustificada tamanho={32} />
            <p className="portal-vazio__titulo">
              Você ainda não fez nenhum pedido
            </p>
            <p>
              Os pedidos de férias, de ausência e de alteração dos seus dados
              aparecem aqui, com a resposta do RH.
            </p>
          </div>
        </Cartao>
      ) : (
        <>
          <Cartao
            titulo="Férias e ausências"
            rotuloId="solicitacoes-ausencias"
            acao={<Contagem n={pedidos.length} />}
          >
            {pedidos.length === 0 ? (
              <p className="portal-lista__sub">
                Nenhum pedido de férias ou ausência.
              </p>
            ) : (
              <ul className="portal-lista">
                {pedidos.map((a) => (
                  <li key={a.id} className="portal-lista__item">
                    <div className="portal-lista__texto">
                      <p className="portal-lista__titulo">
                        {rotuloDoTipo(a.tipo)}
                      </p>
                      <p className="portal-lista__sub">
                        {formatarDiaCivil(a.inicio)}
                        {a.fim && a.fim !== a.inicio
                          ? ` a ${formatarDiaCivil(a.fim)}`
                          : ""}
                        {" · pedido em "}
                        {formatarInstante(a.registradoEm)}
                      </p>
                    </div>
                    <StatusBadge variant={VARIANTE_DO_STATUS[a.status]}>
                      {ROTULO_DO_STATUS[a.status]}
                    </StatusBadge>
                  </li>
                ))}
              </ul>
            )}
          </Cartao>
          <Cartao
            titulo="Alterações de dados"
            rotuloId="solicitacoes-alteracoes"
            acao={<Contagem n={d.alteracoes.length} />}
          >
            {d.alteracoes.length === 0 ? (
              <p className="portal-lista__sub">
                Nenhum pedido de alteração de dados.
              </p>
            ) : (
              <ul className="portal-lista">
                {d.alteracoes.map((a) => (
                  <li key={a.id} className="portal-lista__item">
                    <div className="portal-lista__texto">
                      <p className="portal-lista__titulo">
                        {a.mudancas.map((m) => m.rotulo).join(", ") ||
                          "Alteração de dados"}
                      </p>
                      <p className="portal-lista__sub">
                        Pedido em {formatarInstante(a.pedidoEm)}
                        {a.situacao === "recusada" && a.motivoRecusa
                          ? ` · Motivo: ${a.motivoRecusa}`
                          : ""}
                      </p>
                    </div>
                    <StatusBadge variant={VARIANTE_DA_ALTERACAO[a.situacao]}>
                      {ROTULO_DA_ALTERACAO[a.situacao]}
                    </StatusBadge>
                  </li>
                ))}
              </ul>
            )}
          </Cartao>
          {d.central.length > 0 ? (
            <Cartao
              titulo="Registradas pelo RH"
              rotuloId="solicitacoes-central"
              acao={<Contagem n={d.central.length} />}
            >
              <ul className="portal-lista">
                {d.central.map((s) => {
                  const sit = SITUACAO_DA_CENTRAL[s.situacao] ?? {
                    rotulo: codigoLegivel(s.situacao),
                    variante: "neutral" as const,
                  };
                  return (
                    <li key={s.id} className="portal-lista__item">
                      <div className="portal-lista__texto">
                        <p className="portal-lista__titulo">
                          {TIPO_DA_CENTRAL[s.tipo] ?? codigoLegivel(s.tipo)}
                        </p>
                        <p className="portal-lista__sub">
                          Registrada em {formatarInstante(s.criadaEm)}
                        </p>
                      </div>
                      <StatusBadge variant={sit.variante}>
                        {sit.rotulo}
                      </StatusBadge>
                    </li>
                  );
                })}
              </ul>
              <p className="portal-faixa">
                Estas solicitações são acompanhadas pelo RH; aqui você só
                consulta a situação.
              </p>
            </Cartao>
          ) : null}
        </>
      )}
    </>
  );
}

function Contagem({ n }: { readonly n: number }) {
  return (
    <span className="portal-lista__sub">{plural(n, "pedido", "pedidos")}</span>
  );
}

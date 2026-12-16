/**
 * T258 (entrega 7, P-49) — "De quem é esta página?": a página de um lado e a
 * busca do outro, com as sugestões primeiro. Quem já tem holerite: juntar as
 * páginas num PDF só ou trocar o que está em conferência.
 */
import { useCallback, useEffect, useState } from "react";
import type {
  ClienteDosHolerites,
  Holerite,
  HoleritesDaFolha,
} from "../../../api/holeritesClient";
import { Button, Modal, StatusBadge } from "../../../components";
import { cpfDaBusca } from "../regrasDaPlanilha";
import { mensagemDoErro } from "../textosDaFolha";
import { VisorDePdf } from "./VisorDePdf";
import { impressaoDe } from "./arquivosDoEnvio";
import { guardarHolerites } from "./guardarHolerites";
import { juntarPdfs } from "./pdfNoNavegador";
import {
  donoDaPaginaAnterior,
  emConferencia,
  naBusca,
} from "./regrasDosHolerites";
import { MOTIVO_SEM_DONO, paginasNoTexto } from "./textosDosHolerites";

const VISIVEIS = 8;

interface Candidata {
  readonly colaboradorId: string;
  readonly nome: string;
  readonly matricula: string | null;
  readonly cpf: string | null;
  readonly naFolha: boolean;
}

/** A página e o holerite que a pessoa já tem, num PDF só. */
async function juntar(
  cliente: ClienteDosHolerites,
  folhaId: string,
  pagina: Holerite,
  atual: Holerite,
): Promise<void> {
  const bytes = await juntarPdfs([
    await cliente.arquivo(folhaId, atual.id),
    await cliente.arquivo(folhaId, pagina.id),
  ]);
  const lidos = atual.leitura.liquido !== null;
  const r = await guardarHolerites({
    cliente,
    folhaId,
    tipo: atual.tipo,
    // Não é um envio da contabilidade: foi o RH que montou este PDF.
    origem: "individual",
    arquivos: [
      {
        nome: atual.arquivoOrigem,
        paginas: atual.paginas.length + pagina.paginas.length,
        tamanho: bytes.length,
        impressao: await impressaoDe(bytes),
      },
    ],
    itens: [
      {
        id: crypto.randomUUID(),
        colaboradorId: atual.colaboradorId,
        partes: [...atual.paginas, ...pagina.paginas].map((p) => ({
          arquivo: 0,
          pagina: p,
          recorte: null,
        })),
        leitura: {
          ...atual.leitura,
          // O total pode estar justamente na página que faltava.
          ...(lidos
            ? {}
            : {
                proventos: pagina.leitura.proventos,
                descontos: pagina.leitura.descontos,
                liquido: pagina.leitura.liquido,
              }),
          avisos: [
            ...atual.leitura.avisos.filter(
              (a) =>
                a !== "totais_ilegiveis" || pagina.leitura.liquido === null,
            ),
            "pagina_juntada",
          ],
        },
        troca: [atual.id, pagina.id],
      },
    ],
    montar: async () => bytes,
  });
  if (r.falhas[0]) throw new FalhaAoJuntar(r.falhas[0].motivo);
}

class FalhaAoJuntar extends Error {}

export function JanelaDeLigar({
  cliente,
  folhaId,
  dados,
  holerite,
  onDescartar,
  onFechar,
  onFeito,
}: {
  readonly cliente: ClienteDosHolerites;
  readonly folhaId: string;
  readonly dados: HoleritesDaFolha;
  /** A página sem dono, ou o holerite ligado à pessoa errada. */
  readonly holerite: Holerite;
  /** A página não é de ninguém: descartar sem sair daqui. */
  readonly onDescartar: (() => void) | null;
  readonly onFechar: () => void;
  readonly onFeito: (titulo: string) => void;
}) {
  const [busca, setBusca] = useState("");
  const [escolhida, setEscolhida] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const ler = useCallback(
    () => cliente.arquivo(folhaId, holerite.id),
    [cliente, folhaId, holerite.id],
  );

  // A empresa inteira: a página pode ser de alguém fora da folha do mês.
  const [pessoas, setPessoas] = useState<readonly Candidata[]>(() =>
    dados.pessoas.map((p) => ({
      ...p,
      cpf: null,
      naFolha: p.folhaPessoaId !== null,
    })),
  );
  useEffect(() => {
    let vale = true;
    cliente
      .cadastro(folhaId)
      .then((c) => {
        if (vale)
          setPessoas(
            c.pessoas.map((p) => ({
              colaboradorId: p.colaboradorId,
              nome: p.nome,
              matricula: p.matriculas[0] ?? null,
              cpf: p.cpf?.replace(/\D/g, "") ?? null,
              naFolha: p.naFolha,
            })),
          );
      })
      // Sem o cadastro, segue com quem está na folha.
      .catch(() => undefined);
    return () => {
      vale = false;
    };
  }, [cliente, folhaId]);

  const anterior = donoDaPaginaAnterior(dados, holerite);
  const pista = (id: string): string | null =>
    holerite.leitura.sugestoes.includes(id)
      ? holerite.leitura.motivoSemDono === "cpf_repetido_no_cadastro"
        ? "Mesmo CPF no cadastro"
        : "Nome ou matrícula na página"
      : id === anterior
        ? "Dona da página anterior"
        : null;
  const jaTem = (id: string) =>
    dados.holerites.find(
      (h) =>
        h.colaboradorId === id &&
        h.tipo === holerite.tipo &&
        h.id !== holerite.id &&
        emConferencia(h),
    ) ?? null;
  const cpf = cpfDaBusca(busca);
  const candidatas = pessoas
    .filter(
      (p) =>
        p.colaboradorId !== holerite.colaboradorId &&
        (cpf ? p.cpf === cpf : naBusca(p, busca)),
    )
    .sort(
      (a, b) =>
        Number(pista(b.colaboradorId) !== null) -
          Number(pista(a.colaboradorId) !== null) ||
        Number(b.naFolha) - Number(a.naFolha) ||
        a.nome.localeCompare(b.nome, "pt-BR"),
    );
  const visiveis = candidatas.slice(0, VISIVEIS);
  const pessoa = pessoas.find((p) => p.colaboradorId === escolhida);
  const atual = escolhida ? jaTem(escolhida) : null;

  async function fazer(acao: "ligar" | "juntar" | "trocar") {
    if (!pessoa || ocupado) return;
    setOcupado(true);
    setErro(null);
    try {
      if (acao === "juntar") await juntar(cliente, folhaId, holerite, atual!);
      else
        await cliente.ligar(folhaId, holerite.id, {
          colaboradorId: pessoa.colaboradorId,
          ...(acao === "trocar" ? { substituirAtual: true } : {}),
        });
      onFeito(
        acao === "juntar"
          ? `Página juntada ao holerite de ${pessoa.nome}`
          : `Holerite ligado a ${pessoa.nome}`,
      );
    } catch (e) {
      setErro(
        e instanceof FalhaAoJuntar
          ? e.message
          : mensagemDoErro(e, "Não foi possível ligar agora."),
      );
      setOcupado(false);
    }
  }

  const motivo = holerite.leitura.motivoSemDono;
  return (
    <Modal
      aberto
      largura="larga"
      titulo={
        holerite.colaboradorId
          ? "De quem é este holerite?"
          : "De quem é esta página?"
      }
      descricao={`${paginasNoTexto(holerite)}${motivo ? ` · ${MOTIVO_SEM_DONO[motivo].texto}` : ""}`}
      onFechar={onFechar}
      bloqueado={ocupado}
      rodape={
        atual ? (
          <>
            <Button
              variant="secondary"
              disabled={ocupado}
              onClick={() => void fazer("trocar")}
            >
              Trocar pelo desta página
            </Button>
            <Button
              disabled={ocupado}
              aria-busy={ocupado || undefined}
              onClick={() => void fazer("juntar")}
            >
              Juntar ao holerite atual
            </Button>
          </>
        ) : (
          <>
            {onDescartar ? (
              <Button variant="subtle" disabled={ocupado} onClick={onDescartar}>
                Descartar a página
              </Button>
            ) : null}
            <Button variant="secondary" disabled={ocupado} onClick={onFechar}>
              Cancelar
            </Button>
            <Button
              disabled={ocupado || !pessoa}
              aria-busy={ocupado || undefined}
              onClick={() => void fazer("ligar")}
            >
              Ligar
            </Button>
          </>
        )
      }
    >
      <div className="holerites__ligar">
        <VisorDePdf nome="Página do envio" ler={ler} />
        <div className="folha__formulario">
          {holerite.leitura.cpfMascarado ? (
            <p className="folha__suave">
              {`CPF na página: ${holerite.leitura.cpfMascarado}`}
            </p>
          ) : null}
          <input
            type="search"
            className="folha__busca"
            aria-label="Buscar pessoa"
            placeholder="Buscar por nome, matrícula ou CPF"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
          <fieldset className="folha__opcoes">
            <legend className="folha__so-leitor">Pessoa</legend>
            {visiveis.map((p) => {
              const dica = pista(p.colaboradorId);
              return (
                <label key={p.colaboradorId} className="folha__opcao">
                  <input
                    type="radio"
                    name="dono"
                    checked={p.colaboradorId === escolhida}
                    onChange={() => setEscolhida(p.colaboradorId)}
                  />
                  <span>
                    {p.nome}
                    <span className="folha__suave">
                      {[
                        p.matricula ? `Matrícula ${p.matricula}` : null,
                        p.naFolha ? null : "fora da folha deste mês",
                        jaTem(p.colaboradorId) ? "já tem holerite" : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                    {dica ? (
                      <span className="folha__selos">
                        <StatusBadge variant="info">{dica}</StatusBadge>
                      </span>
                    ) : null}
                  </span>
                </label>
              );
            })}
          </fieldset>
          {candidatas.length === 0 ? (
            <p className="folha__suave">
              Ninguém com esse nome, matrícula ou CPF.
            </p>
          ) : candidatas.length > VISIVEIS ? (
            <p className="folha__suave">
              {`Mostrando ${VISIVEIS} de ${candidatas.length}. Busque pelo nome para achar outra pessoa.`}
            </p>
          ) : null}
          {atual && pessoa ? (
            <p className="folha__nota">
              <span>
                {`${pessoa.nome} já tem um holerite deste tipo em conferência. Junte esta página a ele ou troque um pelo outro.`}
              </span>
            </p>
          ) : null}
          {erro ? (
            <p className="folha__erro" role="alert">
              {erro}
            </p>
          ) : null}
        </div>
      </div>
    </Modal>
  );
}

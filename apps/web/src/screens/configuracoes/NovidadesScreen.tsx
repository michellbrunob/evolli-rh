/**
 * T227 — Configurações › Novidades: o histórico de versões do Evolli, com
 * data, resumo e impactos práticos. O conteúdo é o arquivo versionado
 * `versao/novidades.ts` (sem editor administrativo); a versão em uso é a do
 * bundle aberto, marcada com "Em uso".
 *
 * Só leitura, sem requisição própria. Mesma moldura das outras telas de
 * Configurações (cabeçalho, navegação interna e painel).
 */
import { PageHeader, StatusBadge } from "../../components";
import { plural } from "../../format/plural";
import { NOVIDADES, type Novidade } from "../../versao/novidades";
import {
  RELEASE_DO_BUNDLE,
  dataDaRelease,
  rotuloDaVersao,
} from "../../versao/release";
import "./MeuPerfilScreen.css";
import "./NovidadesScreen.css";
import { NavegacaoConfiguracoes } from "./NavegacaoConfiguracoes";

/** `id` do `h1` da tela — o título que recebe o foco ao abrir. */
export const NOVIDADES_TITULO_ID = "configuracoes-novidades-titulo";
const SECAO_TITULO_ID = "configuracoes-novidades-secao-titulo";

export interface NovidadesScreenProps {
  /** A conta alcança Configurações › Empresas (item na navegação). */
  readonly mostrarEmpresas?: boolean;
  /** Substituíveis nos testes. */
  readonly novidades?: readonly Novidade[];
  readonly versaoEmUso?: string;
}

export function NovidadesScreen({
  mostrarEmpresas = false,
  novidades = NOVIDADES,
  versaoEmUso = RELEASE_DO_BUNDLE.versao,
}: NovidadesScreenProps) {
  return (
    <div className="configuracoes">
      <PageHeader
        headingLevel={1}
        titleId={NOVIDADES_TITULO_ID}
        title="Configurações"
        description="A sua conta de acesso ao Evolli."
      />

      <div className="configuracoes__corpo">
        <NavegacaoConfiguracoes
          atual="novidades"
          mostrarEmpresas={mostrarEmpresas}
        />

        <section
          className="configuracoes__painel"
          aria-labelledby={SECAO_TITULO_ID}
        >
          <div className="configuracoes__cabecalho">
            <h2 className="configuracoes__titulo" id={SECAO_TITULO_ID}>
              Novidades
            </h2>
            <p className="configuracoes__texto">
              O que mudou em cada versão do Evolli. Você está usando a{" "}
              {rotuloDaVersao(versaoEmUso)}.
            </p>
          </div>

          <ol className="novidades__lista">
            {novidades.map((novidade) => {
              const tituloId = `novidades-versao-${novidade.versao}`;
              const emUso = novidade.versao === versaoEmUso;
              return (
                <li key={novidade.versao}>
                  <article
                    className="novidades__versao"
                    aria-labelledby={tituloId}
                  >
                    <header className="novidades__cabecalho">
                      <h3 className="novidades__titulo" id={tituloId}>
                        {rotuloDaVersao(novidade.versao)}
                      </h3>
                      <p className="novidades__data">
                        Publicada em{" "}
                        <time dateTime={novidade.data}>
                          {dataDaRelease(novidade.data)}
                        </time>
                      </p>
                      {emUso ? (
                        <StatusBadge variant="info">Em uso</StatusBadge>
                      ) : null}
                    </header>
                    <p className="novidades__resumo">{novidade.resumo}</p>
                    <h4 className="novidades__subtitulo">
                      Na prática (
                      {plural(novidade.impactos.length, "item", "itens")})
                    </h4>
                    <ul className="novidades__impactos">
                      {novidade.impactos.map((impacto) => (
                        <li key={impacto}>{impacto}</li>
                      ))}
                    </ul>
                  </article>
                </li>
              );
            })}
          </ol>
        </section>
      </div>
    </div>
  );
}

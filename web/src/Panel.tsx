import type { Territorio } from "./types";

type Props = {
  all: Territorio[];
  filtered: Territorio[];
  selected: Territorio | null;
  query: string;
  uf: string;
  bioma: string;
  fase: string;
  ufs: string[];
  biomas: string[];
  fases: string[];
  updatedAt: string | null;
  source: string | null;
  compact?: boolean;
  onQuery: (value: string) => void;
  onUf: (value: string) => void;
  onBioma: (value: string) => void;
  onFase: (value: string) => void;
  onClear: () => void;
  onSelect: (id: number) => void;
  onDetail: () => void;
  onAbout: () => void;
};

const SOURCE_LABEL: Record<string, string> = {
  live: "dados ao vivo",
  disk: "cache local",
  seed: "base embarcada",
  memory: "memória",
};

function formatNumber(value: number) {
  return value.toLocaleString("pt-BR");
}

export default function Panel({
  all,
  filtered,
  selected,
  query,
  uf,
  bioma,
  fase,
  ufs,
  biomas,
  fases,
  updatedAt,
  source,
  compact = false,
  onQuery,
  onUf,
  onBioma,
  onFase,
  onClear,
  onSelect,
  onDetail,
  onAbout,
}: Props) {
  const active = Boolean(query || uf || bioma || fase);
  const props = selected?.properties;

  return (
    <div className={compact ? "panel panel--compact" : "panel"}>
      {!compact && (
        <header className="topbar">
          <a className="brand" href="#explorar" aria-label="Terras, início">
            <span className="brand__mark" aria-hidden="true">
              ◒
            </span>
            Terras
          </a>
          <nav className="topbar__nav" aria-label="Navegação principal">
            <a href="#explorar">Explorar</a>
            <button type="button" onClick={onAbout}>
              Sobre os dados
            </button>
          </nav>
        </header>
      )}

      <main className="panel__scroll">
        {!compact && (
          <section className="hero">
            <p className="eyebrow">Mapa dos povos indígenas do Brasil</p>
            <h1>
              Territórios que contam <em>histórias</em>.
            </h1>
            <p className="hero__sub">
              Explore a presença, a diversidade e os territórios dos povos
              indígenas no Brasil.
            </p>
          </section>
        )}

        <section className="filters" aria-label="Busca e filtros">
          <label className="search">
            <span className="search__icon" aria-hidden="true">
              ⌕
            </span>
            <input
              type="search"
              value={query}
              onChange={(event) => onQuery(event.target.value)}
              placeholder="Nome do território ou povo"
              aria-label="Nome do território ou povo"
            />
          </label>

          <div className="selects">
            <label className="select">
              <span>Estado</span>
              <select value={uf} onChange={(event) => onUf(event.target.value)}>
                <option value="">Todos</option>
                {ufs.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>
            <label className="select">
              <span>Bioma</span>
              <select
                value={bioma}
                onChange={(event) => onBioma(event.target.value)}
              >
                <option value="">Todos</option>
                {biomas.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>
            <label className="select">
              <span>Situação</span>
              <select
                value={fase}
                onChange={(event) => onFase(event.target.value)}
              >
                <option value="">Todas as situações</option>
                {fases.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {active && (
            <button type="button" className="clear" onClick={onClear}>
              Limpar filtros
            </button>
          )}
        </section>

        <section className="results" id="explorar">
          <div className="results__head">
            <h2>Seleção de territórios</h2>
            <span className="results__count">{filtered.length}</span>
          </div>
          <p className="results__sub">
            {active
              ? "Resultados para os filtros atuais."
              : "Territórios da Funai, com população do Censo 2022 quando disponível."}
          </p>

          <ul className="territory-list">
            {filtered.slice(0, 120).map((territory) => {
              const item = territory.properties;
              const isSelected = item.id === selected?.properties.id;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    className={isSelected ? "territory is-selected" : "territory"}
                    aria-pressed={isSelected}
                    onClick={() => onSelect(item.id)}
                  >
                    <span className="territory__main">
                      <strong>{item.nome}</strong>
                      <small>
                        {item.uf}
                        {item.bioma ? ` · ${item.bioma}` : ""}
                      </small>
                    </span>
                    <span className="territory__side">
                      {item.populacao !== null && (
                        <span className="territory__pop">
                          {formatNumber(item.populacao)}
                        </span>
                      )}
                      <span className="territory__chevron" aria-hidden="true">
                        ›
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {filtered.length === 0 && (
            <p className="empty">
              Nenhum território encontrado. Ajuste a busca ou os filtros.
            </p>
          )}
          {filtered.length > 120 && (
            <p className="more">
              Mostrando 120 de {formatNumber(filtered.length)}. Refine a busca
              para ver outros territórios.
            </p>
          )}
        </section>

        {selected && props && (
          <article className="highlight" aria-label="Território em destaque">
            <p className="highlight__eyebrow">Em destaque</p>
            <h3>{props.nome}</h3>
            <p className="highlight__where">
              {props.uf}
              {props.bioma ? ` · ${props.bioma}` : ""}
            </p>
            {props.povos.length > 0 && (
              <p className="highlight__povos">{props.povos.join(" · ")}</p>
            )}
            <p className="highlight__pop">
              {props.populacao !== null
                ? `${formatNumber(props.populacao)} pessoas residentes`
                : "Sem dado do Censo 2022"}
              {props.populacaoIndigena !== null && (
                <span>
                  {" "}
                  · {formatNumber(props.populacaoIndigena)} indígenas
                </span>
              )}
            </p>
            <button type="button" className="highlight__link" onClick={onDetail}>
              Conheça os povos e a história <span aria-hidden="true">→</span>
            </button>
          </article>
        )}

        {!compact && (
          <footer className="panel__footer">
            <span>
              {all.length} territórios · Funai + IBGE (Censo 2022)
              {source ? ` · ${SOURCE_LABEL[source] ?? source}` : ""}
            </span>
            {updatedAt && (
              <time dateTime={updatedAt}>
                Atualizado em{" "}
                {new Date(updatedAt).toLocaleDateString("pt-BR", {
                  day: "2-digit",
                  month: "short",
                  year: "numeric",
                })}
              </time>
            )}
            <small>Limites aproximados — não substituem a demarcação oficial.</small>
          </footer>
        )}
      </main>
    </div>
  );
}

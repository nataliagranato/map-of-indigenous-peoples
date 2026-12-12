import { useEffect, useMemo, useRef, useState } from "react";
import Panel from "./Panel";
import MapView from "./MapView";
import type { Territorio, TerritoriosResponse } from "./types";

const norm = (value: string) =>
  value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

const DEFAULT_ID = 50901;

function useIsMobile() {
  const [mobile, setMobile] = useState(
    () => window.matchMedia("(max-width: 760px)").matches
  );
  useEffect(() => {
    const query = window.matchMedia("(max-width: 760px)");
    const update = () => setMobile(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return mobile;
}

export default function App() {
  const [data, setData] = useState<TerritoriosResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState("");
  const [uf, setUf] = useState("");
  const [bioma, setBioma] = useState("");
  const [fase, setFase] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [sheet, setSheet] = useState<"peek" | "half" | "full">("peek");
  const [dragHeight, setDragHeight] = useState<number | null>(null);
  const detail = useRef<HTMLDialogElement>(null);
  const about = useRef<HTMLDialogElement>(null);
  const sheetRef = useRef<HTMLElement>(null);
  const drag = useRef<{ startY: number; startHeight: number } | null>(null);
  const dragged = useRef(false);
  const isMobile = useIsMobile();

  useEffect(() => {
    const controller = new AbortController();
    setError(null);
    fetch("/api/territorios", { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json() as Promise<TerritoriosResponse>;
      })
      .then((payload) => {
        setData(payload);
        const preferred =
          payload.features.find((item) => item.properties.id === DEFAULT_ID) ??
          payload.features.find((item) => item.properties.populacao !== null);
        setSelectedId(preferred?.properties.id ?? null);
      })
      .catch((reason: Error) => {
        if (reason.name !== "AbortError") setError(reason.message);
      });
    return () => controller.abort();
  }, [attempt]);

  const features = data?.features ?? [];

  const ufs = useMemo(
    () =>
      [...new Set(features.flatMap((item) => item.properties.uf.split(/\s*,\s*/)))]
        .filter(Boolean)
        .sort(),
    [features]
  );
  const biomas = useMemo(
    () =>
      [...new Set(features.map((item) => item.properties.bioma).filter(Boolean))]
        .sort() as string[],
    [features]
  );
  const fases = useMemo(
    () =>
      [...new Set(features.map((item) => item.properties.fase).filter(Boolean))].sort(),
    [features]
  );

  const filtered = useMemo(() => {
    const term = norm(query.trim());
    return features.filter((item) => {
      const props = item.properties;
      if (uf && !props.uf.split(/\s*,\s*/).includes(uf)) return false;
      if (bioma && props.bioma !== bioma) return false;
      if (fase && props.fase !== fase) return false;
      if (!term) return true;
      return (
        norm(props.nome).includes(term) ||
        props.povos.some((povo) => norm(povo).includes(term)) ||
        norm(props.uf).includes(term)
      );
    });
  }, [features, query, uf, bioma, fase]);

  const selected = useMemo(
    () => features.find((item) => item.properties.id === selectedId) ?? null,
    [features, selectedId]
  );

  useEffect(() => {
    if (filtered.length === 0) {
      if (selectedId !== null) setSelectedId(null);
      return;
    }
    if (!filtered.some((item) => item.properties.id === selectedId)) {
      setSelectedId(filtered[0].properties.id);
    }
  }, [filtered, selectedId]);

  const clear = () => {
    setQuery("");
    setUf("");
    setBioma("");
    setFase("");
  };

  const select = (id: number) => {
    setSelectedId(id);
    if (isMobile) setSheet("peek");
  };

  const openDetail = () => {
    if (selected) detail.current?.showModal();
  };

  const onPointerDown = (event: React.PointerEvent) => {
    const height = sheetRef.current?.getBoundingClientRect().height;
    if (!height) return;
    dragged.current = false;
    drag.current = { startY: event.clientY, startHeight: height };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: React.PointerEvent) => {
    if (!drag.current) return;
    const delta = drag.current.startY - event.clientY;
    if (Math.abs(delta) > 4) dragged.current = true;
    const max = window.innerHeight * 0.92;
    const next = drag.current.startHeight + delta;
    setDragHeight(Math.max(96, Math.min(max, next)));
  };

  const onPointerUp = () => {
    if (!drag.current) return;
    const height = dragHeight ?? drag.current.startHeight;
    const viewport = window.innerHeight;
    drag.current = null;
    setDragHeight(null);
    if (height < 180) setSheet("peek");
    else if (height < viewport * 0.72) setSheet("half");
    else setSheet("full");
  };

  // O mapa monta junto com o app: os tiles da LCP começam a baixar em paralelo
  // com o JSON, em vez de esperar por ele.
  const boot = (
    <main className="status status--inline">
      <span className="status__mark" aria-hidden="true">
        ◒
      </span>
      <h1>Terras</h1>
      <p>Carregando territórios da Funai e do Censo 2022…</p>
    </main>
  );

  const panel = (
    <Panel
      all={features}
      filtered={filtered}
      selected={selected}
      query={query}
      uf={uf}
      bioma={bioma}
      fase={fase}
      ufs={ufs}
      biomas={biomas}
      fases={fases}
      updatedAt={data?.updatedAt ?? null}
      source={data?.source ?? null}
      compact={isMobile}
      onQuery={setQuery}
      onUf={setUf}
      onBioma={setBioma}
      onFase={setFase}
      onClear={clear}
      onSelect={select}
      onDetail={openDetail}
      onAbout={() => about.current?.showModal()}
    />
  );

  if (error) {
    return (
      <main className="status">
        <h1>Não foi possível carregar os territórios</h1>
        <p>{error}</p>
        <button type="button" onClick={() => setAttempt((value) => value + 1)}>
          Tentar novamente
        </button>
      </main>
    );
  }

  return (
    <>
      {isMobile ? (
        <div className="mobile">
          <MapView
            territorios={filtered}
            selectedId={selectedId}
            onSelect={select}
          />
          <header className="mobile__bar">
            <span className="brand brand--light">
              <span className="brand__mark" aria-hidden="true">
                ◒
              </span>
              Terras
            </span>
            <div className="mobile__actions">
              {sheet !== "peek" && (
                <button type="button" onClick={() => setSheet("peek")}>
                  Mapa
                </button>
              )}
              <button type="button" onClick={() => about.current?.showModal()}>
                Sobre
              </button>
            </div>
          </header>

          <section
            ref={sheetRef}
            className={`sheet sheet--${sheet}${dragHeight ? " sheet--dragging" : ""}`}
            style={dragHeight ? { height: dragHeight } : undefined}
          >
            <button
              type="button"
              className="sheet__handle"
              aria-label="Arraste para expandir ou recolher o painel"
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onClick={() => {
                if (dragged.current) {
                  dragged.current = false;
                  return;
                }
                setSheet((state) => (state === "peek" ? "full" : "peek"));
              }}
            >
              <span />
            </button>

            <div className="sheet__peek">
              <div>
                <h2>Encontre um território</h2>
                <p>
                  {data
                    ? `${filtered.length.toLocaleString("pt-BR")} territórios · Funai`
                    : "Carregando territórios da Funai…"}
                </p>
              </div>
              {data && (
                <button
                  type="button"
                  className="sheet__see"
                  onClick={() => setSheet("full")}
                >
                  Ver {filtered.length.toLocaleString("pt-BR")}
                </button>
              )}
            </div>

            <div className="sheet__body">{data ? panel : boot}</div>
          </section>
        </div>
      ) : (
        <div className="desktop">
          {data ? panel : boot}
          <MapView
            territorios={filtered}
            selectedId={selectedId}
            onSelect={select}
          />
        </div>
      )}

      <dialog ref={detail} className="dialog" onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}>
        {selected && (
          <article className="dialog__card">
            <p className="eyebrow">Território indígena</p>
            <h2>{selected.properties.nome}</h2>
            <p className="dialog__where">
              {selected.properties.uf}
              {selected.properties.bioma ? ` · ${selected.properties.bioma}` : ""}
            </p>
            <dl>
              <div>
                <dt>Povos</dt>
                <dd>{selected.properties.povos.join(", ") || "Não informado"}</dd>
              </div>
              <div>
                <dt>Municípios</dt>
                <dd>{selected.properties.municipio.replaceAll(" e ", ", ")}</dd>
              </div>
              <div>
                <dt>Situação fundiária</dt>
                <dd>
                  {selected.properties.fase}
                  {selected.properties.modalidade
                    ? ` · ${selected.properties.modalidade}`
                    : ""}
                </dd>
              </div>
              <div>
                <dt>Superfície</dt>
                <dd>
                  {selected.properties.areaHa.toLocaleString("pt-BR", {
                    maximumFractionDigits: 0,
                  })}{" "}
                  ha
                </dd>
              </div>
              <div>
                <dt>População (Censo 2022)</dt>
                <dd>
                  {selected.properties.populacao !== null
                    ? `${selected.properties.populacao.toLocaleString("pt-BR")} residentes`
                    : "Sem dado para este território"}
                  {selected.properties.populacaoIndigena !== null &&
                    ` · ${selected.properties.populacaoIndigena.toLocaleString("pt-BR")} indígenas`}
                </dd>
              </div>
              <div>
                <dt>Coordenação regional</dt>
                <dd>{selected.properties.cr || "Não informada"}</dd>
              </div>
            </dl>
            <p className="dialog__note">
              Fonte: FUNAI (poligonais) e IBGE, Censo 2022 (tabela 9719). Limites
              aproximados — não substituem a demarcação oficial.
            </p>
            <form method="dialog">
              <button type="submit" className="dialog__close">
                Fechar
              </button>
            </form>
          </article>
        )}
      </dialog>

      <dialog ref={about} className="dialog" onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}>
        <article className="dialog__card">
          <p className="eyebrow">Sobre os dados</p>
          <h2>Um Brasil, muitos povos.</h2>
          <p>
            Este explorador reúne os territórios indígenas reconhecidos pela
            FUNAI e a população residente apurada pelo Censo 2022 do IBGE,
            quando disponível para a terra indígena.
          </p>
          <dl>
            <div>
              <dt>Territórios</dt>
              <dd>
                FUNAI — GeoServer, camada <code>Funai:tis_poligonais</code>.
              </dd>
            </div>
            <div>
              <dt>População</dt>
              <dd>
                IBGE — SIDRA, tabela 9719, nível de Terra Indígena (2022).
              </dd>
            </div>
            <div>
              <dt>Biomas</dt>
              <dd>IBGE — CREN, camada <code>CREN:lm_bioma_250</code>.</dd>
            </div>
          </dl>
          <p className="dialog__note">
            As geometrias são simplificadas para visualização. Limites
            aproximados — não substituem a demarcação oficial. Ausência de dado
            populacional significa que não há correspondência na tabela do
            Censo, não que a terra seja desocupada.
          </p>
          <form method="dialog">
            <button type="submit" className="dialog__close">
              Entendi
            </button>
          </form>
        </article>
      </dialog>
    </>
  );
}

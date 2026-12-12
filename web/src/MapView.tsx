import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import type { Territorio } from "./types";

type Props = {
  territorios: Territorio[];
  selectedId: number | null;
  onSelect: (id: number) => void;
};

const LIGHT =
  "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}";
const SATELLITE =
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";

export default function MapView({ territorios, selectedId, onSelect }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.GeoJSON | null>(null);
  const light = useRef<L.TileLayer | null>(null);
  const satellite = useRef<L.TileLayer | null>(null);
  const onSelectRef = useRef(onSelect);
  const didFit = useRef(false);
  const [satelliteOn, setSatelliteOn] = useState(false);
  onSelectRef.current = onSelect;

  useEffect(() => {
    if (!container.current || map.current) return;
    const instance = L.map(container.current, {
      center: [-14, -51],
      zoom: 4,
      zoomControl: false,
      minZoom: 3,
      maxZoom: 16,
      worldCopyJump: true,
      // Canvas em vez de SVG: 667 polígonos viram um canvas só, sem 667 nós no
      // DOM (o relatório apontou 1.819 elementos, 667 deles em <g>).
      preferCanvas: true,
    });
    light.current = L.tileLayer(LIGHT, {
      attribution:
        'Tiles &copy; <a href="https://www.esri.com/">Esri</a> — Esri, HERE, Garmin, &copy; OpenStreetMap contributors',
      maxZoom: 16,
    }).addTo(instance);
    satellite.current = L.tileLayer(SATELLITE, {
      attribution: "Imagens &copy; Esri, Maxar, Earthstar Geographics",
      maxZoom: 19,
    });
    L.control.zoom({ position: "bottomright" }).addTo(instance);
    map.current = instance;
    requestAnimationFrame(() => instance.invalidateSize());
    return () => {
      instance.remove();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
    const on = satelliteOn;
    if (on && !instance.hasLayer(satellite.current!)) {
      instance.removeLayer(light.current!);
      satellite.current!.addTo(instance);
    }
    if (!on && !instance.hasLayer(light.current!)) {
      instance.removeLayer(satellite.current!);
      light.current!.addTo(instance);
    }
    light.current!.setOpacity(on ? 0 : 1);
  }, [satelliteOn]);

  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
    layer.current?.remove();
    layer.current = L.geoJSON(territorios as never, {
      style: (feature) => {
        const selected = feature?.properties?.id === selectedId;
        return {
          color: selected ? "#2F4A41" : "#3C584F",
          weight: selected ? 2.4 : 0.7,
          opacity: selected ? 1 : 0.55,
          fillColor: selected ? "#EEF8AB" : "#3C584F",
          fillOpacity: selected ? 0.6 : 0.16,
        };
      },
      onEachFeature: (feature, item) => {
        item.on("click", () => onSelectRef.current(feature.properties.id));
        item.bindTooltip(feature.properties.nome, { sticky: true });
      },
    }).addTo(instance);
    if (territorios.length === 1) {
      instance.fitBounds(layer.current.getBounds(), { padding: [40, 40], maxZoom: 9 });
    }
  }, [territorios]);

  useEffect(() => {
    layer.current?.eachLayer((item) => {
      const selected = (item as L.Path & { feature?: Territorio }).feature?.properties.id === selectedId;
      (item as L.Path).setStyle({
        color: selected ? "#2F4A41" : "#3C584F",
        weight: selected ? 2.4 : 0.7,
        opacity: selected ? 1 : 0.55,
        fillColor: selected ? "#EEF8AB" : "#3C584F",
        fillOpacity: selected ? 0.6 : 0.16,
      });
      if (selected) (item as L.Path).bringToFront();
    });
  }, [selectedId]);

  useEffect(() => {
    const feature = territorios.find((item) => item.properties.id === selectedId);
    if (!feature || !map.current) return;
    // Primeira carga mantém o Brasil inteiro; só aproxima em seleção explícita.
    if (!didFit.current) {
      didFit.current = true;
      return;
    }
    const bounds = L.geoJSON(feature as never).getBounds();
    const mobile = window.matchMedia("(max-width: 760px)").matches;
    map.current.fitBounds(bounds, {
      paddingTopLeft: mobile ? [24, 120] : [40, 40],
      paddingBottomRight: mobile ? [24, 260] : [40, 40],
      maxZoom: 8,
      animate: true,
    });
  }, [selectedId, territorios]);

  return (
    <div className="map">
      <div ref={container} className="map-canvas" aria-label="Mapa dos territórios indígenas" />
      <div className="map-tools">
        <button
          type="button"
          className={satelliteOn ? "chip chip--on" : "chip"}
          onClick={() => setSatelliteOn((value) => !value)}
          aria-pressed={satelliteOn}
        >
          {satelliteOn ? "Mapa claro" : "Satélite"}
        </button>
      </div>
      <div className="map-legend">
        <span className="map-legend__swatch" /> Território indígena
        <small>Limites aproximados — não substituem a demarcação oficial.</small>
      </div>
    </div>
  );
}

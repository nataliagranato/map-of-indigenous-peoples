import https from "node:https";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import {
  normalizeName,
  splitPovos,
  simplifyGeometry,
  featureBbox,
  centroid,
  pointInPolygon,
} from "./geo.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CACHE_DIR =
  process.env.CACHE_DIR ||
  (process.env.VERCEL
    ? path.join(os.tmpdir(), "terras-cache")
    : path.join(__dirname, ".cache"));
const CACHE_FILE = path.join(CACHE_DIR, "territorios.json");
const BIOMA_FILE = path.join(CACHE_DIR, "biomas.json");
const SEED_FILE = path.join(__dirname, "seed", "territorios.json.gz");
const TTL_MS = 24 * 60 * 60 * 1000;
const BIOMA_TTL_MS = 30 * TTL_MS;

const FUNAI_OWS = "https://geoserver.funai.gov.br/geoserver/Funai/ows";
const SIDRA_URL =
  "https://apisidra.ibge.gov.br/values/t/9719/n1125/all/v/all/p/2022";
const BIOMA_OWS = "https://geoservicos.ibge.gov.br/geoserver/CREN/ows";
const FUNAI_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
  Referer: "https://www.gov.br/funai/pt-br",
};

function getJson(url, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        headers,
        timeout: 180_000,
        // O GeoServer da FUNAI serve cadeia de certificado incompleta.
        // Restrito a este host; os demais upstreams usam TLS normal.
        ...(new URL(url).hostname === "geoserver.funai.gov.br"
          ? { rejectUnauthorized: false }
          : {}),
      },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          reject(new Error(`HTTP ${res.statusCode} em ${url}`));
          return;
        }
        const chunks = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () => {
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
          } catch (error) {
            reject(error);
          }
        });
      }
    );
    req.on("timeout", () => req.destroy(new Error(`Timeout em ${url}`)));
    req.on("error", reject);
  });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function fetchFunaiPages() {
  const features = [];
  for (let lo = 0; lo <= 900; lo += 100) {
    const params = new URLSearchParams({
      service: "WFS",
      version: "2.0.0",
      request: "GetFeature",
      typeName: "Funai:tis_poligonais",
      outputFormat: "application/json",
      count: "100",
      CQL_FILTER: `gid>${lo} AND gid<=${lo + 100}`,
    });
    const page = await getJson(`${FUNAI_OWS}?${params}`, FUNAI_HEADERS);
    const pageFeatures = page.features ?? [];
    features.push(...pageFeatures);
    if (pageFeatures.length === 0 && lo >= 600) break;
    if (pageFeatures.length > 0) await sleep(200);
  }
  if (features.length < 100) {
    throw new Error(`FUNAI retornou apenas ${features.length} territórios`);
  }
  return features;
}

export function indexSidra(rows) {
  const toNumber = (value) => {
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  };
  const index = new Map();
  for (const row of rows) {
    if (!row?.D1N) continue;
    const key = normalizeName(row.D1N);
    const entry = index.get(key) ?? {
      populacao: null,
      populacaoIndigena: null,
      percentualIndigena: null,
    };
    if (row.D2C === "576") entry.populacao = toNumber(row.V);
    if (row.D2C === "1432") entry.populacaoIndigena = toNumber(row.V);
    if (row.D2C === "8824") entry.percentualIndigena = toNumber(row.V);
    index.set(key, entry);
  }
  return index;
}

export async function fetchSidra() {
  return indexSidra(await getJson(SIDRA_URL));
}

export async function fetchBiomas() {
  const params = new URLSearchParams({
    service: "WFS",
    version: "2.0.0",
    request: "GetFeature",
    typeName: "CREN:lm_bioma_250",
    outputFormat: "application/json",
  });
  const data = await getJson(`${BIOMA_OWS}?${params}`);
  return data.features.map((feature) => ({
    bioma: feature.properties.bioma,
    geometry: feature.geometry,
    bbox: featureBbox(feature.geometry),
  }));
}

function biomeAt(geometry, biomas) {
  const point = centroid(geometry);
  if (!point) return null;
  for (const bioma of biomas) {
    const [minX, minY, maxX, maxY] = bioma.bbox ?? featureBbox(bioma.geometry);
    if (
      point[0] >= minX &&
      point[0] <= maxX &&
      point[1] >= minY &&
      point[1] <= maxY
    ) {
      const polygons =
        bioma.geometry.type === "Polygon"
          ? [bioma.geometry.coordinates]
          : bioma.geometry.coordinates;
      if (polygons.some((rings) => pointInPolygon(point, rings[0]))) {
        return bioma.bioma;
      }
    }
  }
  return null;
}

function roundCoordinates(coordinates) {
  if (typeof coordinates[0] === "number") {
    return [Math.round(coordinates[0] * 1e5) / 1e5, Math.round(coordinates[1] * 1e5) / 1e5];
  }
  return coordinates.map(roundCoordinates);
}

export function mergeFeatures(funaiFeatures, sidra, biomas) {
  const biomaMap = biomas && !Array.isArray(biomas) ? biomas : null;
  return funaiFeatures.map((feature) => {
    const props = feature.properties;
    const box = featureBbox(feature.geometry);
    const small = box && box[2] - box[0] < 1 && box[3] - box[1] < 1;
    const tolerance = small ? 0.002 : 0.005;
    const geometry = simplifyGeometry(feature.geometry, tolerance);
    geometry.coordinates = roundCoordinates(geometry.coordinates);
    const population = sidra.get(normalizeName(props.terrai_nome));
    const nome = String(props.terrai_nome ?? "")
      .replace(/^\s*(terra\s+ind[ií]gena|ti)\s+/i, "")
      .trim();

    return {
      type: "Feature",
      geometry,
      properties: {
        id: props.terrai_codigo,
        nome,
        povos: splitPovos(props.etnia_nome),
        uf: props.uf_sigla,
        municipio: props.municipio_nome,
        areaHa: props.superficie_perimetro_ha,
        fase: props.fase_ti,
        modalidade: props.modalidade_ti,
        cr: props.cr,
        populacao: population?.populacao ?? null,
        populacaoIndigena: population?.populacaoIndigena ?? null,
        percentualIndigena: population?.percentualIndigena ?? null,
        bioma: biomaMap
          ? (biomaMap[props.terrai_codigo] ?? null)
          : biomeAt(feature.geometry, biomas),
      },
    };
  });
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function writeJsonAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data));
  fs.renameSync(tmp, file);
}

function loadSeed() {
  if (!fs.existsSync(SEED_FILE)) return null;
  return JSON.parse(zlib.gunzipSync(fs.readFileSync(SEED_FILE)).toString("utf8"));
}

export function readCache() {
  try {
    return readJson(CACHE_FILE);
  } catch {
    return null;
  }
}

export function isFresh(cache) {
  return Boolean(cache?.updatedAt && Date.now() - Date.parse(cache.updatedAt) < TTL_MS);
}

export async function buildDataset() {
  const [funai, sidra] = await Promise.all([fetchFunaiPages(), fetchSidra()]);

  let biomaMap = null;
  try {
    const cachedBiomas = fs.existsSync(BIOMA_FILE) ? readJson(BIOMA_FILE) : null;
    biomaMap = cachedBiomas?.byTi ?? null;
    const fresh =
      cachedBiomas?.updatedAt &&
      Date.now() - Date.parse(cachedBiomas.updatedAt) < BIOMA_TTL_MS;
    if (!fresh) {
      const biomas = await fetchBiomas();
      const features = mergeFeatures(funai, sidra, biomas);
      biomaMap = Object.fromEntries(
        features.map((feature) => [feature.properties.id, feature.properties.bioma])
      );
      writeJsonAtomic(BIOMA_FILE, { updatedAt: new Date().toISOString(), byTi: biomaMap });
      return {
        updatedAt: new Date().toISOString(),
        features,
      };
    }
  } catch (error) {
    // Mantém o mapa de biomas anterior (se houver) em vez de zerar tudo.
    console.warn("Biomas indisponíveis:", error.message);
  }

  return {
    updatedAt: new Date().toISOString(),
    features: mergeFeatures(funai, sidra, biomaMap ?? []),
  };
}

let memory = null;
let refreshing = null;

export function getStatus() {
  return {
    features: memory?.features.length ?? 0,
    updatedAt: memory?.updatedAt ?? null,
    refreshing: Boolean(refreshing),
  };
}

async function refresh() {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    try {
      const data = await buildDataset();
      writeJsonAtomic(CACHE_FILE, data);
      memory = data;
      return data;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

export async function loadDataset({ force = false, onBackgroundRefresh } = {}) {
  if (memory && isFresh(memory) && !force) {
    return { ...memory, source: "memory" };
  }

  const cached = readCache();
  if (cached?.features?.length) {
    if (isFresh(cached) && !force) {
      memory = cached;
      return { ...cached, source: "disk" };
    }
    memory = cached;
    const task = refresh().catch((error) =>
      console.warn("Atualização falhou:", error.message)
    );
    onBackgroundRefresh?.(task);
    return { ...cached, source: "disk" };
  }

  const seed = loadSeed();
  if (seed?.features?.length && !force) {
    memory = seed;
    const task = refresh().catch((error) =>
      console.warn("Atualização falhou:", error.message)
    );
    onBackgroundRefresh?.(task);
    return { ...seed, source: "seed" };
  }

  const data = await refresh();
  return { ...data, source: "live" };
}

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { buildDataset } from "./data.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const target = path.join(__dirname, "seed", "territorios.json.gz");

const started = Date.now();
const data = await buildDataset();
fs.mkdirSync(path.dirname(target), { recursive: true });
fs.writeFileSync(target, zlib.gzipSync(JSON.stringify(data), { level: 9 }));
const withPopulation = data.features.filter((f) => f.properties.populacao !== null).length;
const withBioma = data.features.filter((f) => f.properties.bioma !== null).length;
console.log(
  `Seed: ${data.features.length} territórios, ${withPopulation} com população, ${withBioma} com bioma, ` +
    `${(fs.statSync(target).size / 1048576).toFixed(2)} MB em ${((Date.now() - started) / 1000).toFixed(1)}s`
);

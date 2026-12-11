import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

/**
 * Valida e normaliza uma string SemVer (removendo prefixo opcional `v`).
 */
export function normalizeVersion(raw) {
  if (typeof raw !== "string") {
    throw new Error("Versão inválida: informe uma string SemVer (ex.: 1.2.0).");
  }
  const normalized = raw.trim().replace(/^v/i, "");
  if (!SEMVER_RE.test(normalized)) {
    throw new Error(
      `Versão SemVer inválida "${raw}". Use o formato X.Y.Z ou X.Y.Z-prerelease.`
    );
  }
  return normalized;
}

function updateJsonVersion(filePath, version, { includeRootPackage = false } = {}) {
  const raw = fs.readFileSync(filePath, "utf8");
  const eol = raw.includes("\r\n") ? "\r\n" : "\n";
  const parsed = JSON.parse(raw);
  parsed.version = version;
  if (includeRootPackage && parsed.packages && parsed.packages[""]) {
    parsed.packages[""].version = version;
  }
  const serialized = JSON.stringify(parsed, null, 2).replace(/\n/g, eol) + eol;
  fs.writeFileSync(filePath, serialized, "utf8");
}

function updateChartVersion(filePath, version) {
  const raw = fs.readFileSync(filePath, "utf8");
  const eol = raw.includes("\r\n") ? "\r\n" : "\n";
  const lines = raw.split(/\r?\n/);
  let sawVersion = false;
  let sawAppVersion = false;

  const updatedLines = lines.map((line) => {
    if (/^version:\s*/.test(line)) {
      sawVersion = true;
      return `version: ${version}`;
    }
    if (/^appVersion:\s*/.test(line)) {
      sawAppVersion = true;
      return `appVersion: "${version}"`;
    }
    return line;
  });

  if (!sawVersion || !sawAppVersion) {
    throw new Error(
      `Chart.yaml inválido em ${filePath}: campos version e appVersion são obrigatórios.`
    );
  }

  fs.writeFileSync(filePath, updatedLines.join(eol), "utf8");
}

/**
 * Atualiza a versão em `package.json`, `package-lock.json` e `kubernetes/charts/terras/Chart.yaml`.
 */
export function bumpVersion(rootDir, rawVersion) {
  const version = normalizeVersion(rawVersion);
  const pkgPath = path.join(rootDir, "package.json");
  const lockPath = path.join(rootDir, "package-lock.json");
  const chartPath = path.join(
    rootDir,
    "kubernetes",
    "charts",
    "terras",
    "Chart.yaml"
  );

  updateJsonVersion(pkgPath, version);
  const updated = ["package.json"];

  if (fs.existsSync(lockPath)) {
    updateJsonVersion(lockPath, version, { includeRootPackage: true });
    updated.push("package-lock.json");
  }

  updateChartVersion(chartPath, version);
  updated.push("kubernetes/charts/terras/Chart.yaml");

  return { version, updated };
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const raw = process.argv[2];
  if (!raw) {
    console.error("Uso: node scripts/bump-version.js <versao-semver>");
    process.exit(1);
  }
  try {
    const result = bumpVersion(process.cwd(), raw);
    console.log(
      `Versão atualizada para ${result.version}: ${result.updated.join(", ")}`
    );
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}

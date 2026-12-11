import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const DOCKER_TAG_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
export const IMAGE_REPO = "nataliagranato/map-of-indigenous-peoples";

/**
 * Valida uma tag de imagem Docker para evitar caracteres ou formatos inválidos.
 */
export function validateTag(raw) {
  if (typeof raw !== "string") {
    throw new Error("Tag inválida: informe uma string não vazia.");
  }
  const tag = raw.trim();
  if (!DOCKER_TAG_RE.test(tag)) {
    throw new Error(
      `Tag Docker inválida "${raw}". Use apenas [A-Za-z0-9._-] começando com caractere alfanumérico.`
    );
  }
  return tag;
}

function updateValuesYaml(filePath, tag) {
  const raw = fs.readFileSync(filePath, "utf8");
  const eol = raw.includes("\r\n") ? "\r\n" : "\n";
  const lines = raw.split(/\r?\n/);
  let inImageBlock = false;
  let sawRepo = false;
  let updated = false;

  const nextLines = lines.map((line) => {
    if (/^image:\s*$/.test(line)) {
      inImageBlock = true;
      sawRepo = false;
      return line;
    }
    if (inImageBlock && /^\S/.test(line)) {
      inImageBlock = false;
    }
    if (inImageBlock && new RegExp(`^\\s+repository:\\s*${IMAGE_REPO}\\s*$`).test(line)) {
      sawRepo = true;
      return line;
    }
    if (inImageBlock && sawRepo && /^(\s+)tag:\s*.*$/.test(line)) {
      updated = true;
      return line.replace(/^(\s+)tag:\s*.*$/, `$1tag: ${tag}`);
    }
    return line;
  });

  if (!updated) {
    throw new Error(
      `Bloco image.tag para ${IMAGE_REPO} não encontrado em ${filePath}.`
    );
  }

  const next = nextLines.join(eol);
  if (next === raw) return false;
  fs.writeFileSync(filePath, next, "utf8");
  return true;
}

function updateImageReference(filePath, tag) {
  const raw = fs.readFileSync(filePath, "utf8");
  const pattern = new RegExp(
    `^(\\s*image:\\s*)${IMAGE_REPO}(?::[^\\s#]+)?(\\s*(?:#.*)?)$`,
    "m"
  );
  if (!pattern.test(raw)) {
    throw new Error(
      `Imagem ${IMAGE_REPO} não encontrada em ${filePath}.`
    );
  }
  const next = raw.replace(pattern, `$1${IMAGE_REPO}:${tag}$2`);
  if (next === raw) return false;
  fs.writeFileSync(filePath, next, "utf8");
  return true;
}

/**
 * Atualiza a tag da imagem Docker no values.yaml do chart Helm, no manifesto
 * 04-deployment.yaml e no docker-compose.yml, retornando apenas os arquivos
 * efetivamente modificados.
 */
export function updateK8sImageTag(rootDir, rawTag) {
  const tag = validateTag(rawTag);
  const valuesRel = "kubernetes/charts/terras/values.yaml";
  const deployRel = "kubernetes/manifestos/04-deployment.yaml";
  const composeRel = "docker-compose.yml";

  const updated = [];
  if (updateValuesYaml(path.join(rootDir, valuesRel), tag)) {
    updated.push(valuesRel);
  }
  if (updateImageReference(path.join(rootDir, deployRel), tag)) {
    updated.push(deployRel);
  }
  if (updateImageReference(path.join(rootDir, composeRel), tag)) {
    updated.push(composeRel);
  }
  return { tag, updated };
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const raw = process.argv[2];
  if (!raw) {
    console.error("Uso: node scripts/update-k8s-image.js <tag>");
    process.exit(1);
  }
  try {
    const result = updateK8sImageTag(process.cwd(), raw);
    if (result.updated.length === 0) {
      console.log(`Manifestos já estão na tag ${result.tag}.`);
    } else {
      console.log(
        `Tag atualizada para ${result.tag}: ${result.updated.join(", ")}`
      );
    }
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}

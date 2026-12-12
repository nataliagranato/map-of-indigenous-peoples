import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// O Lighthouse pontua dois arquivos estáticos em "Navegação agêntica":
// llms.txt precisa de H1 e ao menos um link; ard.json precisa de entries válidas.
const publicDir = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "web",
  "public"
);

test("llms.txt tem H1 e links, como o Lighthouse exige", () => {
  const content = fs.readFileSync(path.join(publicDir, "llms.txt"), "utf8");
  assert.match(content, /^#[^\S\r\n]+.+/m, "falta o H1");
  assert.match(content, /\[[^[\]]+\]\([^)]+\)/, "falta um link");
  assert.ok(content.length >= 50);
});

test("ard.json é um manifesto ARD com entries completas", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(publicDir, "ard.json"), "utf8"));
  assert.ok(Array.isArray(manifest.entries) && manifest.entries.length > 0);

  for (const entry of manifest.entries) {
    assert.match(entry.identifier, /^urn:air:[a-zA-Z0-9.-]+:/);
    assert.ok(entry.displayName);
    assert.ok(entry.type);
    assert.equal("url" in entry, !("data" in entry), "url e data são exclusivos");
    assert.ok(entry.representativeQueries.length >= 2 && entry.representativeQueries.length <= 5);
  }
});

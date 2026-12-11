import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { bumpVersion, normalizeVersion } from "../../scripts/bump-version.js";

test("normalizeVersion aceita SemVer com ou sem prefixo v e rejeita entradas inválidas", () => {
  assert.equal(normalizeVersion("1.2.3"), "1.2.3");
  assert.equal(normalizeVersion("v1.2.3"), "1.2.3");
  assert.equal(normalizeVersion("  V2.0.0-rc.1 "), "2.0.0-rc.1");

  for (const invalid of ["", "1.2", "latest", "v1.2.3; rm -rf", null]) {
    assert.throws(() => normalizeVersion(invalid));
  }
});

test("bumpVersion atualiza package.json, package-lock.json e Chart.yaml", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "terras-bump-"));
  try {
    const chartDir = path.join(tmpDir, "kubernetes", "charts", "terras");
    fs.mkdirSync(chartDir, { recursive: true });

    fs.writeFileSync(
      path.join(tmpDir, "package.json"),
      JSON.stringify({ name: "terras", version: "1.0.0" }, null, 2) + "\n"
    );
    fs.writeFileSync(
      path.join(tmpDir, "package-lock.json"),
      JSON.stringify(
        {
          name: "terras",
          version: "1.0.0",
          lockfileVersion: 3,
          packages: { "": { name: "terras", version: "1.0.0" } },
        },
        null,
        2
      ) + "\n"
    );
    fs.writeFileSync(
      path.join(chartDir, "Chart.yaml"),
      "apiVersion: v2\r\nname: terras\r\nversion: 0.1.0\r\nappVersion: \"1.0.0\"\r\n"
    );

    const result = bumpVersion(tmpDir, "v1.3.0");
    assert.equal(result.version, "1.3.0");
    assert.deepEqual(result.updated, [
      "package.json",
      "package-lock.json",
      "kubernetes/charts/terras/Chart.yaml",
    ]);

    const pkg = JSON.parse(
      fs.readFileSync(path.join(tmpDir, "package.json"), "utf8")
    );
    const lock = JSON.parse(
      fs.readFileSync(path.join(tmpDir, "package-lock.json"), "utf8")
    );
    const chart = fs.readFileSync(path.join(chartDir, "Chart.yaml"), "utf8");

    assert.equal(pkg.version, "1.3.0");
    assert.equal(lock.version, "1.3.0");
    assert.equal(lock.packages[""].version, "1.3.0");
    assert.match(chart, /^version: 1\.3\.0\r\n/m);
    assert.match(chart, /^appVersion: "1\.3\.0"\r\n/m);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

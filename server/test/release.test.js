import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { bumpVersion, normalizeVersion } from "../../scripts/bump-version.js";
import {
  updateK8sImageTag,
  validateTag,
} from "../../scripts/update-k8s-image.js";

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

test("validateTag aceita tags Docker válidas e rejeita entradas inválidas", () => {
  assert.equal(validateTag("a1b2c"), "a1b2c");
  assert.equal(validateTag("  1.2.0-rc.1 "), "1.2.0-rc.1");

  for (const invalid of ["", "   ", "-bad", "tag com espaco", "bad:tag", null]) {
    assert.throws(() => validateTag(invalid));
  }
});

test("updateK8sImageTag atualiza values.yaml, 04-deployment.yaml e docker-compose.yml de forma idempotente", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "terras-k8s-"));
  try {
    const chartDir = path.join(tmpDir, "kubernetes", "charts", "terras");
    const manifestDir = path.join(tmpDir, "kubernetes", "manifestos");
    fs.mkdirSync(chartDir, { recursive: true });
    fs.mkdirSync(manifestDir, { recursive: true });

    fs.writeFileSync(
      path.join(chartDir, "values.yaml"),
      [
        "replicaCount: 1",
        "",
        "image:",
        "  repository: nataliagranato/map-of-indigenous-peoples",
        "  tag: latest",
        "  pullPolicy: IfNotPresent",
        "",
      ].join("\n")
    );
    fs.writeFileSync(
      path.join(manifestDir, "04-deployment.yaml"),
      [
        "      containers:",
        "        - name: terras",
        "          image: nataliagranato/map-of-indigenous-peoples:69167",
        "          imagePullPolicy: IfNotPresent",
        "",
      ].join("\r\n")
    );
    fs.writeFileSync(
      path.join(tmpDir, "docker-compose.yml"),
      [
        "services:",
        "  terras:",
        "    build: .",
        "    image: nataliagranato/map-of-indigenous-peoples:latest",
        "    ports:",
        '      - "${HOST_PORT:-8787}:8787"',
        "",
      ].join("\r\n")
    );

    const first = updateK8sImageTag(tmpDir, "51c72");
    assert.equal(first.tag, "51c72");
    assert.deepEqual(first.updated, [
      "kubernetes/charts/terras/values.yaml",
      "kubernetes/manifestos/04-deployment.yaml",
      "docker-compose.yml",
    ]);

    const values = fs.readFileSync(path.join(chartDir, "values.yaml"), "utf8");
    const deploy = fs.readFileSync(
      path.join(manifestDir, "04-deployment.yaml"),
      "utf8"
    );
    const compose = fs.readFileSync(
      path.join(tmpDir, "docker-compose.yml"),
      "utf8"
    );
    assert.match(values, /^  tag: 51c72$/m);
    assert.match(
      deploy,
      /^          image: nataliagranato\/map-of-indigenous-peoples:51c72\r\n/m
    );
    assert.match(
      compose,
      /^    image: nataliagranato\/map-of-indigenous-peoples:51c72\r\n/m
    );

    const second = updateK8sImageTag(tmpDir, "51c72");
    assert.deepEqual(second.updated, []);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

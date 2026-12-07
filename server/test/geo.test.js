import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeName,
  splitPovos,
  simplifyGeometry,
  pointInPolygon,
  featureBbox,
} from "../geo.js";

test("normalizeName remove acento, caixa, pontuação e prefixo Terra Indígena", () => {
  assert.equal(normalizeName("Terra Indígena Yanomami"), "yanomami");
  assert.equal(normalizeName("  TI  Raposa Serra do Sol "), "raposa serra do sol");
  assert.equal(normalizeName("Guarani Kaiowá"), "guarani kaiowa");
  assert.equal(normalizeName("Rio Paru D'Este"), "rio paru d este");
});

test("splitPovos separa por 'e' e vírgula, sem duplicar", () => {
  assert.deepEqual(splitPovos("Yanomami e Ye'kwana"), ["Yanomami", "Ye'kwana"]);
  assert.deepEqual(splitPovos("Terena,Guarani Kaiowá"), ["Terena", "Guarani Kaiowá"]);
  assert.deepEqual(splitPovos("Yanomami e Yanomami"), ["Yanomami"]);
  assert.deepEqual(splitPovos(""), []);
});

test("simplifyGeometry reduz pontos e mantém anel fechado", () => {
  const ring = [
    [0, 0],
    [1, 0.0001],
    [2, 0],
    [2, 2],
    [0, 2],
    [0, 0],
  ];
  const out = simplifyGeometry(
    { type: "Polygon", coordinates: [ring] },
    0.01
  );
  assert.equal(out.type, "Polygon");
  const simplified = out.coordinates[0];
  assert.ok(simplified.length < ring.length);
  assert.deepEqual(simplified[0], simplified.at(-1));
  assert.ok(simplified.length >= 4);
});

test("simplifyGeometry preserva MultiPolygon e feições pequenas", () => {
  const small = [
    [0, 0],
    [0.001, 0],
    [0.001, 0.001],
    [0, 0.001],
    [0, 0],
  ];
  const out = simplifyGeometry(
    { type: "MultiPolygon", coordinates: [[small], [small]] },
    0.01
  );
  assert.equal(out.type, "MultiPolygon");
  assert.equal(out.coordinates.length, 2);
  assert.ok(out.coordinates[0][0].length >= 4);
});

test("pointInPolygon distingue dentro e fora", () => {
  const ring = [
    [0, 0],
    [2, 0],
    [2, 2],
    [0, 2],
    [0, 0],
  ];
  assert.equal(pointInPolygon([1, 1], ring), true);
  assert.equal(pointInPolygon([3, 1], ring), false);
});

test("featureBbox cobre todas as coordenadas", () => {
  const bbox = featureBbox({
    type: "Polygon",
    coordinates: [
      [
        [-70, -10],
        [-60, -10],
        [-60, 5],
        [-70, 5],
        [-70, -10],
      ],
    ],
  });
  assert.deepEqual(bbox, [-70, -10, -60, 5]);
});

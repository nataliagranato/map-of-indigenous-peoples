import test from "node:test";
import assert from "node:assert/strict";
import { indexSidra, mergeFeatures } from "../data.js";

const square = (x, y, size = 2) => [
  [
    [x, y],
    [x + size, y],
    [x + size, y + size],
    [x, y + size],
    [x, y],
  ],
];

test("indexSidra agrupa variáveis por nome normalizado", () => {
  const rows = [
    { D1N: "Yanomami", D2C: "576", V: "27228" },
    { D1N: "Yanomami", D2C: "1432", V: "27000" },
    { D1N: "Yanomami", D2C: "8824", V: "99.16" },
    { D1N: "Outra", D2C: "576", V: "-" },
  ];
  const index = indexSidra(rows);
  assert.deepEqual(index.get("yanomami"), {
    populacao: 27228,
    populacaoIndigena: 27000,
    percentualIndigena: 99.16,
  });
  assert.deepEqual(index.get("outra").populacao, null);
});

test("mergeFeatures junta população, povos, bioma e simplifica geometria", () => {
  const funai = [
    {
      type: "Feature",
      geometry: { type: "Polygon", coordinates: square(-70, -10) },
      properties: {
        terrai_codigo: 1,
        terrai_nome: "Terra Indígena Yanomami",
        etnia_nome: "Yanomami e Ye'kwana",
        municipio_nome: "São Gabriel",
        uf_sigla: "AM",
        superficie_perimetro_ha: 100,
        fase_ti: "Regularizada",
        modalidade_ti: "Tradicionalmente ocupada",
        cr: "CR-AM",
      },
    },
    {
      type: "Feature",
      geometry: { type: "Polygon", coordinates: square(-50, -20) },
      properties: {
        terrai_codigo: 2,
        terrai_nome: "Sem Censo",
        etnia_nome: "",
        municipio_nome: "X",
        uf_sigla: "MT",
        superficie_perimetro_ha: 50,
        fase_ti: "Em Estudo",
        modalidade_ti: "",
        cr: "CR-MT",
      },
    },
  ];
  const sidra = indexSidra([
    { D1N: "Yanomami", D2C: "576", V: "27228" },
    { D1N: "Yanomami", D2C: "1432", V: "27000" },
    { D1N: "Yanomami", D2C: "8824", V: "99.16" },
  ]);
  const biomas = [
    { bioma: "Amazônia", geometry: { type: "Polygon", coordinates: square(-75, -15, 30) } },
  ];

  const out = mergeFeatures(funai, sidra, biomas, 0.001);
  assert.equal(out.length, 2);
  const yanomami = out[0];
  assert.equal(yanomami.properties.id, 1);
  assert.equal(yanomami.properties.nome, "Yanomami");
  assert.deepEqual(yanomami.properties.povos, ["Yanomami", "Ye'kwana"]);
  assert.equal(yanomami.properties.populacao, 27228);
  assert.equal(yanomami.properties.populacaoIndigena, 27000);
  assert.equal(yanomami.properties.bioma, "Amazônia");
  assert.equal(out[1].properties.populacao, null);
  assert.equal(out[1].properties.bioma, null);
  assert.equal(out[1].properties.povos.length, 0);
});

# Terras

Explorador editorial dos territórios indígenas do Brasil. Mapa com os 667
territórios da FUNAI, população do Censo 2022 (IBGE/SIDRA) quando disponível,
busca por território ou povo e filtros por estado, bioma e situação fundiária.

## Rodar

```bash
npm install
npm run seed    # opcional: regenera a base embarcada a partir das APIs
npm run dev     # Vite em :5173, API em :8787
```

Produção:

```bash
npm run build
npm start       # http://localhost:8787
```

Testes do núcleo geoespacial e do merge de dados:

```bash
npm test
```

## Dados

- **Territórios** — FUNAI, GeoServer WFS `Funai:tis_poligonais`. Exige
  `Referer: https://www.gov.br/funai/pt-br`; o certificado do host está
  incompleto e é aceito sem verificação apenas nessa conexão.
- **População** — IBGE/SIDRA, tabela 9719, nível Terra Indígena (2022):
  residentes, indígenas e percentual.
- **Biomas** — IBGE/CREN, WFS `CREN:lm_bioma_250`, associado pelo centróide.

O servidor mantém cache em memória e em disco (24 h) e serve
`server/seed/territorios.json.gz` quando ainda não há cache. A base embarcada é
substituída após uma atualização ao vivo bem-sucedida.

## Estrutura

```
server/
  index.js       API (/api/territorios, /api/health, /api/atualizar)
  data.js        clientes FUNAI/SIDRA/biomas, merge e cache
  geo.js         normalização, RDP, point-in-polygon, bbox
  build-seed.js  gera server/seed/territorios.json.gz
  test/          node:test
web/
  src/App.tsx    estado, filtros, bottom sheet mobile
  src/Panel.tsx  painel, lista, card em destaque
  src/MapView.tsx Leaflet + satélite
  src/styles.css
```

## Limitações

As geometrias são simplificadas para visualização. **Limites aproximados — não
substituem a demarcação oficial.** Ausência de população significa que não há
correspondência na tabela do Censo, não que a terra seja desocupada.

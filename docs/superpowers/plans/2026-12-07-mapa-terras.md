# Terras — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (native) to implement task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Construir o app "Terras" — explorador dos 667 territórios indígenas do Brasil com dados ao vivo da FUNAI e do Censo 2022.

**Architecture:** Um pacote npm. Express (`server/`) pagina a FUNAI WFS, faz join com o SIDRA/IBGE, simplifica os polígonos e serve `/api/territorios` com cache em memória/disco e seed gzip. React + Vite (`web/`) renderiza lista, mapa Leaflet e painel, com layout desktop e bottom sheet mobile.

**Tech Stack:** Node 20, Express 5, Vite 7, React 19, TypeScript, Leaflet 1.9, CSS puro.

**Spec:** `docs/superpowers/specs/2026-12-07-mapa-terras-design.md`

## Global Constraints

- Todo texto de interface em pt-BR.
- Paleta: `#F8FAF7`, `#E6EFEB`, `#2F4A41`, `#3C584F`, `#F5F6EC`, `#EEF8AB`.
- Fontes Fraunces (display) e Inter (corpo) via Google Fonts.
- Nenhum dado de população inventado: ausência = `null` + "Sem dado do Censo 2022".
- Aviso fixo: "Limites aproximados — não substituem a demarcação oficial."
- `rejectUnauthorized:false` somente no host da FUNAI.
- Sem dependências de UI, state manager ou bottom-sheet.

## Review Focus

- Upstream FUNAI 403/offline → app deve abrir pelo seed/cache.
- Nome de TI sem correspondência no Censo → card não pode exibir 0 nem quebrar.
- Polígono muito pequeno (Jaraguá) → simplificação não pode sumir com a feição.
- Mobile: sheet não pode cobrir o mapa a ponto de impedir o toque no polígono.
- Busca com acento/caixa ("yanomami", "YÃNOMAMI") → deve encontrar.

---

### Task 1: Scaffold e servidor de saúde

**Files:** `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `.gitignore`, `web/src/main.tsx`, `web/src/App.tsx`, `server/index.js`

**Interfaces:**
- Produz: `GET /api/health` → `{status:"ok", features:number, updatedAt:string|null}`.
- Produz: `npm run dev` (Vite 5173 com proxy `/api` → 8787) e `npm run build`/`npm start`.

- [ ] Criar `package.json` com scripts `dev`, `build`, `start`, `test`; deps `express`, `compression`; devDeps `vite`, `@vitejs/plugin-react`, `typescript`, `leaflet`, `@types/leaflet`, `@types/react`, `@types/react-dom`, `concurrently`.
- [ ] Criar `vite.config.ts` com root `web`, build `outDir ../dist`, proxy `/api` para `http://localhost:8787`.
- [ ] Criar `server/index.js` com Express, `compression()`, `GET /api/health` e estáticos de `dist` em produção.
- [ ] Rodar `npm install`, `npm run build` e `curl localhost:8787/api/health`; esperado 200 com `features:0`.

### Task 2: Núcleo geoespacial testado

**Files:** `server/geo.js`, `server/test/geo.test.js`

**Interfaces:**
- `normalizeName(s: string): string`
- `splitPovos(s: string): string[]`
- `simplifyGeometry(geometry, tolerance: number): geometry`
- `pointInPolygon(point: [number,number], ring: number[][]): boolean`
- `featureBbox(geometry): [number,number,number,number]`

- [ ] Escrever testes: normalização remove acento/caixa/pontuação; `"Yanomami e Ye'kwana"` → 2 povos; RDP reduz pontos e preserva anel fechado; PIP dentro/fora; bbox.
- [ ] Rodar `node --test server/test/geo.test.js`; esperado falhar por módulo ausente.
- [ ] Implementar `server/geo.js` (RDP iterativo, sem deps).
- [ ] Rodar testes; esperado PASS.

### Task 3: Pipeline de dados e API

**Files:** `server/data.js`, `server/index.js`, `server/test/data.test.js`

**Interfaces:**
- `buildDataset({fetchImpl?}): Promise<{updatedAt, features}>` — busca FUNAI paginada (count=100, CQL por gid, Referer), SIDRA t/9719 n1125, biomas; join; simplifica; retorna FeatureCollection.
- `loadDataset(): Promise<{updatedAt, features, source:"memory"|"disk"|"seed"|"live"}>` — stale-while-revalidate.
- `GET /api/territorios` → `{updatedAt, source, features}`.

- [ ] Teste de join: dado FUNAI `{terrai_nome:"Yanomami"}` e SIDRA `{D1N:"Yanomami", V:"27228"}`, produz `populacao:27228`; nome ausente → `null`.
- [ ] Implementar `fetchFunai()` paginado com pausa 200 ms e headers exigidos.
- [ ] Implementar `fetchSidra()` (v576/v1432/v8824) e `fetchBiomas()` (cache 30 dias, PIP no centróide).
- [ ] Implementar cache disco `server/.cache/territorios.json`, seed `server/seed/territorios.json.gz` e fallback.
- [ ] Rodar testes e `curl /api/territorios`; esperado ~667 features, Yanomami com população.

### Task 4: Gerar seed

**Files:** `server/seed/territorios.json.gz`

- [ ] Rodar o pipeline uma vez (`node server/build-seed.js` ou script npm) e gerar o gzip.
- [ ] Iniciar servidor sem rede (renomear cache) e confirmar `features > 600` e `source:"seed"`.

### Task 5: Shell da interface

**Files:** `web/src/App.tsx`, `web/src/api.ts`, `web/src/types.ts`, `web/src/components/{Header,Hero,Filters,TerritoryList,TerritoryCard,Footer}.tsx`, `web/src/styles.css`

**Interfaces:**
- `useTerritories(): {features, selectedId, setSelectedId, query, setQuery, filters, setFilter, loading, error}`.
- `TerritoryProperties` com `id,nome,povos,uf,municipio,areaHa,fase,modalidade,populacao,populacaoIndigena,bioma`.

- [ ] Implementar fetch de `/api/territorios` com loading/erro/retry.
- [ ] Implementar busca normalizada (nome + povos) e filtros UF/bioma/fase combinados.
- [ ] Implementar layout desktop (header, hero, filtros, lista, card, rodapé) fiel ao protótipo.
- [ ] Verificar `npm run build` e render no navegador.

### Task 6: Mapa Leaflet

**Files:** `web/src/components/MapView.tsx`, `web/src/App.tsx`, `web/src/styles.css`

- [ ] Criar mapa com CARTO Positron, atribuição, zoom e `preferCanvas:true`.
- [ ] Adicionar camada GeoJSON com hover, clique e seleção (lima), `fitBounds` inicial no Brasil.
- [ ] Adicionar toggle satélite (Esri World Imagery) e legenda.
- [ ] Verificar visualmente: 667 feições, seleção sincronizada com lista/card.

### Task 7: Mobile bottom sheet

**Files:** `web/src/components/BottomSheet.tsx`, `web/src/styles.css`

- [ ] Implementar 3 estados (peek/meio/cheio) via CSS + pointer events, com handle acessível.
- [ ] Reorganizar layout < 1024 px: mapa cheio + sheet; esconder sidebar.
- [ ] Verificar em 430×932: toque no mapa, arraste do sheet, lista rolável.

### Task 8: Estados, sobre os dados e acessibilidade

**Files:** `web/src/components/{About,EmptyState,ErrorState}.tsx`, `web/src/styles.css`

- [ ] Modal "Sobre os dados" com fontes, metodologia, aviso e links.
- [ ] Estado vazio com limpar filtros; erro com retry; aviso de cache antigo.
- [ ] Labels, foco visível, `aria-live` na contagem e no card; contraste AA.

### Task 9: Verificação final

- [ ] `npm test`, `npm run build`, `curl /api/health` e `/api/territorios`.
- [ ] Navegador real: busca "yanomami", filtro UF=RR, seleção, satélite, mobile.
- [ ] Conferir fontes/atribuições e aviso de limites.
- [ ] Commits por task no branch `main`.

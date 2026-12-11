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

## Docker

```bash
docker build -t nataliagranato/map-of-indigenous-peoples:local .
docker run --rm -p 8787:8787 nataliagranato/map-of-indigenous-peoples:local

HOST_PORT=18787 docker compose up -d --build   # compose
```

O CI publica `nataliagranato/map-of-indigenous-peoples` com a tag formada pelos
5 primeiros caracteres do commit e `latest` na branch padrão.

## Kubernetes (Helm)

```bash
helm upgrade --install terras kubernetes/charts/terras \
  --namespace terras --create-namespace \
  --set image.tag=<sha-curto>

kubectl -n terras port-forward svc/terras 8787:80
```

O chart roda com `readOnlyRootFilesystem`, usuário `1000` e `/tmp` em
`emptyDir`; só `server/.cache` precisa de escrita. Para manter o cache de 24 h
entre restarts, ative `cache.persistence.enabled`. Ingress desligado por
padrão (`ingress.enabled=true` + `ingress.hosts[0].host`).

## Vercel

A aplicação está publicada em produção em <https://map-of-indigenous-peoples.vercel.app>, com pipeline automatizada de **Preview** (a cada PR/branch) e **Production** (na `main`), configurada via `vercel.json` e `api/index.js`:

- **Variáveis e proteção:** `REFRESH_SECRET` configurada em **Production** e **Preview** na Vercel para autenticar `POST /api/atualizar` (sem ela, o endpoint falha fechado com `503`).
- **Bypass de automação:** `VERCEL_AUTOMATION_BYPASS_SECRET` cadastrado nos secrets do GitHub Actions para permitir que o smoke test acesse deployments protegidos por Vercel Authentication.
- **Deployment Checks (Production Blocking):** `check` (`.github/workflows/ci.yml` — `typecheck`, `test` e `build`) e `smoke` (`.github/workflows/vercel-smoke.yml` — validação de `/`, `/api/health`, `/api/territorios` e bloqueio de `/api/atualizar` sem token).
- **Branch Protection (`main`):** exige Pull Request e aprovação do status check `check` antes do merge.

Para forçar a atualização dos dados em produção:

```bash
curl -X POST -H "Authorization: Bearer $REFRESH_SECRET" https://map-of-indigenous-peoples.vercel.app/api/atualizar
```

## Releases

As releases são automatizadas por tags SemVer (`v*.*.*`):

1. **Preparar a versão:** rode localmente `npm run release:bump -- 1.1.0` (atualiza `package.json`, `package-lock.json` e `kubernetes/charts/terras/Chart.yaml`) e abra um PR para `main`, ou execute o workflow manual **Prepare Release** na aba **Actions** do GitHub *(requer habilitar **Allow GitHub Actions to create and approve pull requests** em **Settings → Actions → General**)*.
2. **Publicar a tag:** após o merge do PR na `main`, crie e envie a tag:

   ```bash
   git checkout main && git pull
   git tag -a v1.1.0 -m "Release v1.1.0"
   git push origin v1.1.0
   ```

O push da tag dispara:
- **Release** ([.github/workflows/release.yml](.github/workflows/release.yml)): executa `typecheck`, `test`, `build` e `helm lint`, gera release notes categorizadas via [.github/release.yml](.github/release.yml), cria a GitHub Release e anexa `terras-1.1.0.tgz` + `SHA256SUMS.txt`.
- **Docker** ([.github/workflows/docker.yml](.github/workflows/docker.yml)): publica a imagem com tags SemVer (`1.1.0`, `1.1`, `1`) além da tag curta do commit e, após o push no Docker Hub (tanto na `main` quanto em tags `v*`), abre um PR com automerge atualizando [values.yaml](kubernetes/charts/terras/values.yaml) (`image.tag`), [04-deployment.yaml](kubernetes/manifestos/04-deployment.yaml) (`image`) e [docker-compose.yml](docker-compose.yml) (`services.terras.image`). Se você exigir revisões obrigatórias na `main`, cadastre o secret opcional `AUTO_PR_TOKEN` (PAT com escopo `repo` + `workflow`) para aprovação automática cruzada.

## Limitações

As geometrias são simplificadas para visualização. **Limites aproximados — não
substituem a demarcação oficial.** Ausência de população significa que não há
correspondência na tabela do Censo, não que a terra seja desocupada.

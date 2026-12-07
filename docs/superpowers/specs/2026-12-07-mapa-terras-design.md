# Terras — Mapa dos Povos Indígenas do Brasil

## Intenção

App web editorial para explorar os territórios indígenas brasileiros com dados
oficiais ao vivo. Fiel às três telas do protótipo Figma "Terras": explorador
desktop, mapa mobile e painel expandido mobile.

Público: pessoas interessadas em conhecer os povos e territórios indígenas,
uso educacional. Sucesso = encontrar um território por nome/estado/situação,
lê-lo no mapa e ver povo, população e situação fundiária sem ambiguidade sobre
a fonte e os limites do dado.

## Não-objetivos

- Não é mapa de línguas, etnografia completa nem laudo fundiário.
- Sem login, cadastro, edição ou comentários.
- Sem mapa vetorial de biomas na interface (apenas o campo para filtro).
- Sem histórico temporal nem comparação entre censos.

## Decisões tomadas com a usuária

1. **Escopo:** todos os 667 territórios da FUNAI; população do Censo 2022
   quando houver correspondência (573 TIs no SIDRA).
2. **Consumo:** proxy Node próprio com cache + dados ao vivo.

## Abordagens consideradas

| Abordagem | Prós | Contras |
|---|---|---|
| **A. GeoJSON simplificado no servidor** (escolhida) | Controle total do visual, hover/clique, filtro no cliente, sem depender de tile a cada pan | Servidor baixa ~47 MB e simplifica 1x/dia; bordas aproximadas |
| B. WMS raster da FUNAI como overlay | Payload mínimo, sempre atual | Estilo fixo, sem seleção por polígono, proxy de cada tile, sem filtro no cliente |
| C. Snapshot estático gerado por script | Deploy em qualquer host estático, zero servidor | Dados congelados até rebuild; a usuária pediu proxy ao vivo |

A abordagem A foi escolhida porque o protótipo depende de polígonos com
estados visuais (normal, hover, selecionado) e porque 667 feições simplificadas
cabem em ~0,3 MB gzip — viável para um único download por sessão.

## Arquitetura

```
navegador
  └─ React + Vite (web/)  ──/api──►  Express (server/)
                                      ├─ FUNAI WFS  (paginado por gid)
                                      ├─ IBGE SIDRA t/9719 (n1125)
                                      └─ IBGE WFS biomas (cache 30 dias)
                                     cache em memória + disco (24 h)
```

Um único pacote npm na raiz (`package.json`), sem monorepo/workspaces.

### Servidor (`server/index.js`, Node 20 + Express)

- `GET /api/territorios` → FeatureCollection simplificada, com propriedades
  já enriquecidas (população, bioma). Cache em memória + arquivo
  `server/.cache/territorios.json`.
  - Fresco (< 24 h): responde do cache.
  - Vencido: responde o cache antigo e atualiza em background
    (stale-while-revalidate). Sem cache: busca e só então responde.
- `GET /api/health` → estado do cache e horário da última atualização.
- `GET /api/atualizar` (POST) → força atualização; usado em testes/manutenção.
- Estáticos: em produção serve `web/dist`.

**Upstream FUNAI**

- `https://geoserver.funai.gov.br/geoserver/Funai/ows` com `Referer:
  https://www.gov.br/funai/pt-br` (sem ele: 403 do nginx).
- Paginação por `CQL_FILTER=gid>N AND gid<=N+100` + `count=100`; 7 requisições,
  ~47 MB, pausa de 200 ms entre elas. Requisição sem `count` também retorna 403.
- Certificado da FUNAI tem cadeia incompleta: usar `rejectUnauthorized: false`
  **somente** para esse host, com comentário e justificativa no código.
- Simplificação Douglas-Peucker própria (~30 linhas), tolerância adaptativa:
  0,002° para feições com bbox < 1°, 0,005° para as demais. Resultado medido:
  1,0–1,7 MB cru, 0,3–0,5 MB gzip.
- Manter apenas os campos usados: `terrai_codigo`, `terrai_nome`,
  `etnia_nome`, `municipio_nome`, `uf_sigla`, `superficie_perimetro_ha`,
  `fase_ti`, `modalidade_ti`, `cr`.

**Upstream IBGE**

- `https://apisidra.ibge.gov.br/values/t/9719/n1125/all/v/all/p/2022` →
  variável `576` = pessoas residentes; `1432` = pessoas indígenas residentes;
  `8824` = percentual indígena. O join é por nome normalizado (sem acento,
  caixa baixa, pontuação e prefixo "terra indígena"). Cobertura medida:
  570/667. Sem correspondência:
  `populacao = null` e a UI mostra "Sem dado do Censo 2022".
- Biomas: `https://geoservicos.ibge.gov.br/geoserver/CREN/ows` camada
  `CREN:lm_bioma_250`. Baixar 1x/30 dias, simplificar para point-in-polygon
  e guardar apenas o mapa `terrai_codigo → bioma`. Se falhar, `bioma = null`
  e o filtro mostra só "Todos".

**Povos por território**

`etnia_nome` vem como "A e B" ou "A,B". O servidor separa em lista
(`povos: ["A", "B"]`) e a busca casa qualquer um dos nomes.

**Bootstrap para produção**

A WAF da FUNAI pode bloquear IPs de datacenter. Além do cache de 24 h, o
repositório inclui um seed compactado (`server/seed/territorios.json.gz`,
~0,5 MB) gerado na implementação. O servidor usa o seed quando não há cache,
e só substitui após atualização ao vivo bem-sucedida. Assim o deploy funciona
mesmo se o upstream recusar a origem do servidor.

**Modelo de uma feição**

```json
{
  "type": "Feature",
  "properties": {
    "id": 101,
    "nome": "Acapuri de Cima",
    "povo": "Kokama",
    "uf": "AM",
    "municipio": "Fonte Boa",
    "areaHa": 18393.94,
    "fase": "Regularizada",
    "modalidade": "Tradicionalmente ocupada",
    "cr": "COORDENACAO REGIONAL DO ALTO SOLIMOES",
    "populacao": 1234,
    "populacaoIndigena": 1200,
    "bioma": "Amazônia"
  },
  "geometry": { "type": "MultiPolygon", "coordinates": [] }
}
```

## Interface

### Desktop (≥ 1024 px)

- Header: logo "Terras", nav "Explorar" / "Sobre os dados", assinatura
  "Um Brasil, muitos povos."
- Hero: título serif "Territórios que contam histórias." + subtítulo.
- Barra: busca por nome/povo, selects Estado, Bioma, Situação.
- Grade de 3 colunas: painel de seleção (6 primeiros resultados + contagem),
  mapa (centro, maior), card de detalhe à direita.
- Mapa: Leaflet, tiles CARTO Positron, toggle satélite (Esri World Imagery),
  legenda, botões de zoom, atribuição.
- Card de detalhe: povo, UF, população indígena/total, área, fase, município,
  CR e botão "Ver no mapa".
- Rodapé: "Territórios vivos. Histórias que seguem." + fontes + aviso de
  limites aproximados.

### Mobile (< 1024 px)

- Mapa em tela cheia; header compacto.
- Bottom sheet com três estados (peek / meio / cheio), arrastável por
  pointer events, sem biblioteca.
- No estado peek: busca, filtros e card em destaque. Ao subir: lista.
- Aviso fixo: "Limites aproximados — não substituem a demarcação oficial."

### Comportamentos

- Busca e filtros 100% no cliente sobre as 667 feições (sem ida ao servidor).
- Selecionar na lista ou clicar no polígono centraliza o mapa e atualiza o card.
- Hover destaca o polígono; selecionado usa o acento lima do protótipo.
- Estado vazio: "Nenhum território encontrado" + botão limpar filtros.
- Erro de API: mensagem com botão "Tentar novamente"; se houver cache antigo,
  o app continua funcionando com aviso de dados de <hora>.
- URL não carrega estado (sem deep link) no MVP.

### Tokens visuais

```
fundo        #F8FAF7
sage         #E6EFEB
verde        #2F4A41 / #3C584F
creme        #F5F6EC
acento       #EEF8AB
texto suave  #6B7C74
raio         16px (cards), 999px (pílulas)
display      Fraunces (Google Fonts)
corpo        Inter (Google Fonts)
```

## Acessibilidade e conteúdo

- Labels em todos os inputs, foco visível, navegação por teclado na lista.
- Contraste mínimo AA; texto do mapa com contorno claro.
- `aria-live` na contagem de resultados e no card de detalhe.
- Aviso explícito: dados oficiais, mas limites simplificados e população do
  Censo 2022; terras em estudo podem aparecer.

## Testes e verificação

- `node --test`: normalização/join de nomes, simplificação preserva anéis,
  point-in-polygon de bioma.
- `npm run build` limpo (tsc + vite).
- Verificação real no navegador: carregar 667 feições, buscar "Yanomami",
  filtrar por UF e situação, clicar no polígono, alternar satélite, testar
  layout mobile.
- `curl /api/health` e `/api/territorios` com cache quente e frio.

## Riscos e mitigação

| Risco | Mitigação |
|---|---|
| WAF da FUNAI bloqueia (403) | proxy com Referer, paging com count, cache em disco, pausa entre chamadas |
| Certificado incompleto da FUNAI | `rejectUnauthorized:false` restrito ao host, documentado |
| Upstream fora do ar | servir cache vencido + aviso na UI |
| Join de nomes incompleto (97 TIs) | campo nulo explícito; nunca inventar população |
| Simplificação distorce bordas | aviso permanente; tolerância menor para territórios pequenos |
| 667 polígonos pesados no Leaflet | renderer canvas + simplificação + gzip |

## Critérios de aceite

1. Os 667 territórios aparecem no mapa e na lista.
2. Busca por nome/povo e filtros de UF, bioma e situação funcionam juntos.
3. Selecionar um território mostra povo, população (ou "sem dado"), área,
   fase e localização.
4. Layout desktop e mobile fiéis ao protótipo (paleta, hierarquia, sheet).
5. App funciona com cache mesmo se a FUNAI estiver indisponível.
6. Fontes e aviso de limites visíveis.

## Liberdade do builder

- Copy exata dos textos secundários, ícones, animações e espaçamentos finos.
- Estratégia de cache em disco (arquivo único) e formato interno.
- Componentização interna do React.

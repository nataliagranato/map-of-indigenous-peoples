import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../app.js";

const savedEnv = {
  REFRESH_SECRET: process.env.REFRESH_SECRET,
  NODE_ENV: process.env.NODE_ENV,
  VERCEL: process.env.VERCEL,
};

function restoreEnvKey(key, value) {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
}

afterEach(() => {
  restoreEnvKey("REFRESH_SECRET", savedEnv.REFRESH_SECRET);
  restoreEnvKey("NODE_ENV", savedEnv.NODE_ENV);
  restoreEnvKey("VERCEL", savedEnv.VERCEL);
});

async function withServer(app, fn) {
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const { port } = server.address();
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test("GET /api/health retorna status ok com no-store", async () => {
  const app = createApp({
    getStatus: () => ({ features: 667, updatedAt: "2026-01-01T00:00:00.000Z", refreshing: false }),
  });

  await withServer(app, async (base) => {
    const res = await fetch(`${base}/api/health`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("cache-control"), "no-store");
    assert.deepEqual(await res.json(), {
      status: "ok",
      features: 667,
      updatedAt: "2026-01-01T00:00:00.000Z",
      refreshing: false,
    });
  });
});

test("GET /api/territorios ajusta CDN TTL para seed vs live e aciona waitUntil na Vercel", async () => {
  process.env.VERCEL = "1";
  let source = "seed";
  const waited = [];
  const bgPromise = Promise.resolve();

  const app = createApp({
    loadDataset: async ({ onBackgroundRefresh } = {}) => {
      if (source === "seed") onBackgroundRefresh?.(bgPromise);
      return {
        updatedAt: "2026-01-01T00:00:00.000Z",
        source,
        features: [{ type: "Feature", properties: { id: 1 } }],
      };
    },
    waitUntil: (promise) => waited.push(promise),
  });

  await withServer(app, async (base) => {
    const seedRes = await fetch(`${base}/api/territorios`);
    assert.equal(seedRes.status, 200);
    assert.equal(seedRes.headers.get("vercel-cache-tag"), "territorios");
    assert.match(seedRes.headers.get("vercel-cdn-cache-control") ?? "", /s-maxage=60/);
    assert.equal(waited.length, 1);
    assert.equal(waited[0], bgPromise);

    source = "live";
    const liveRes = await fetch(`${base}/api/territorios`);
    assert.equal(liveRes.status, 200);
    assert.equal(liveRes.headers.get("vercel-cache-tag"), "territorios");
    assert.match(liveRes.headers.get("vercel-cdn-cache-control") ?? "", /s-maxage=86400/);
  });
});

test("POST /api/atualizar exige Bearer REFRESH_SECRET quando configurado", async () => {
  process.env.REFRESH_SECRET = "segredo-super-seguro";
  process.env.VERCEL = "1";
  let calls = 0;
  const invalidated = [];

  const app = createApp({
    loadDataset: async ({ force } = {}) => {
      if (force) calls += 1;
      return { updatedAt: "2026-01-01T00:00:00.000Z", source: "live", features: [] };
    },
    getStatus: () => ({ features: 667, updatedAt: "2026-01-01T00:00:00.000Z", refreshing: false }),
    invalidateByTag: async (tag) => invalidated.push(tag),
  });

  await withServer(app, async (base) => {
    const missing = await fetch(`${base}/api/atualizar`, { method: "POST" });
    assert.equal(missing.status, 401);
    assert.equal(missing.headers.get("www-authenticate"), "Bearer");

    const wrong = await fetch(`${base}/api/atualizar`, {
      method: "POST",
      headers: { Authorization: "Bearer segredo-super-errado" },
    });
    assert.equal(wrong.status, 401);

    const diffLen = await fetch(`${base}/api/atualizar`, {
      method: "POST",
      headers: { Authorization: "Bearer curto" },
    });
    assert.equal(diffLen.status, 401);
    assert.equal(calls, 0);

    const ok = await fetch(`${base}/api/atualizar`, {
      method: "POST",
      headers: { Authorization: "Bearer segredo-super-seguro" },
    });
    assert.equal(ok.status, 200);
    assert.equal(calls, 1);
    assert.deepEqual(invalidated, ["territorios"]);
  });
});

test("POST /api/atualizar falha fechado (503) em produção sem REFRESH_SECRET e permite em dev local", async () => {
  delete process.env.REFRESH_SECRET;
  let calls = 0;

  const app = createApp({
    loadDataset: async ({ force } = {}) => {
      if (force) calls += 1;
      return { updatedAt: "2026-01-01T00:00:00.000Z", source: "live", features: [] };
    },
    getStatus: () => ({ features: 10, updatedAt: "2026-01-01T00:00:00.000Z", refreshing: false }),
  });

  await withServer(app, async (base) => {
    process.env.NODE_ENV = "production";
    delete process.env.VERCEL;
    const prodRes = await fetch(`${base}/api/atualizar`, { method: "POST" });
    assert.equal(prodRes.status, 503);
    assert.equal(calls, 0);

    delete process.env.NODE_ENV;
    process.env.VERCEL = "1";
    const vercelRes = await fetch(`${base}/api/atualizar`, { method: "POST" });
    assert.equal(vercelRes.status, 503);
    assert.equal(calls, 0);

    delete process.env.VERCEL;
    const devRes = await fetch(`${base}/api/atualizar`, { method: "POST" });
    assert.equal(devRes.status, 200);
    assert.equal(calls, 1);
  });
});

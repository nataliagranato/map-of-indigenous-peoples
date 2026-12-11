import crypto from "node:crypto";
import path from "node:path";
import express from "express";
import compression from "compression";
import {
  getStatus as defaultGetStatus,
  loadDataset as defaultLoadDataset,
} from "./data.js";

function isAuthorizedRefresh(req) {
  const secret = (process.env.REFRESH_SECRET ?? "").trim();
  if (!secret) {
    if (process.env.VERCEL || process.env.NODE_ENV === "production") {
      return {
        ok: false,
        status: 503,
        body: { error: "Endpoint desabilitado: REFRESH_SECRET não configurado." },
      };
    }
    return { ok: true };
  }

  const header = req.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match) {
    return {
      ok: false,
      status: 401,
      challenge: true,
      body: { error: "Não autorizado." },
    };
  }

  const provided = Buffer.from(match[1], "utf8");
  const expected = Buffer.from(secret, "utf8");
  if (
    provided.byteLength !== expected.byteLength ||
    !crypto.timingSafeEqual(provided, expected)
  ) {
    return {
      ok: false,
      status: 401,
      challenge: true,
      body: { error: "Não autorizado." },
    };
  }

  return { ok: true };
}

/**
 * Cria a instância Express da API Terras, reutilizável no servidor HTTP
 * tradicional (`server/index.js`) e na Vercel Function (`api/index.js`).
 */
export function createApp({
  loadDataset = defaultLoadDataset,
  getStatus = defaultGetStatus,
  waitUntil,
  invalidateByTag,
  serveStatic = false,
  distDir,
} = {}) {
  const app = express();
  app.use(compression());

  app.get("/api/health", (_req, res) => {
    res.set("Cache-Control", "no-store");
    res.json({ status: "ok", ...getStatus() });
  });

  app.get("/api/territorios", async (_req, res) => {
    try {
      const data = await loadDataset({
        onBackgroundRefresh: (promise) => {
          if (process.env.VERCEL) waitUntil?.(promise);
        },
      });
      res.set("Vercel-Cache-Tag", "territorios");
      if (data.source === "seed") {
        res.set("Cache-Control", "public, max-age=30");
        res.set(
          "Vercel-CDN-Cache-Control",
          "public, s-maxage=60, stale-while-revalidate=300"
        );
      } else {
        res.set("Cache-Control", "public, max-age=300");
        res.set(
          "Vercel-CDN-Cache-Control",
          "public, s-maxage=86400, stale-while-revalidate=3600"
        );
      }
      res.json({
        updatedAt: data.updatedAt,
        source: data.source,
        features: data.features,
      });
    } catch (error) {
      res.set("Cache-Control", "no-store");
      res.status(502).json({
        error: "Não foi possível carregar os territórios.",
        detail: error.message,
      });
    }
  });

  app.post("/api/atualizar", async (req, res) => {
    const auth = isAuthorizedRefresh(req);
    if (!auth.ok) {
      res.set("Cache-Control", "no-store");
      if (auth.challenge) res.set("WWW-Authenticate", "Bearer");
      return res.status(auth.status).json(auth.body);
    }

    try {
      await loadDataset({ force: true });
      if (process.env.VERCEL && invalidateByTag) {
        try {
          await invalidateByTag("territorios");
        } catch (error) {
          console.warn(
            "Falha ao invalidar cache CDN:",
            error?.message ?? error
          );
        }
      }
      res.set("Cache-Control", "no-store");
      res.json({ status: "ok", ...getStatus() });
    } catch (error) {
      res.set("Cache-Control", "no-store");
      res.status(502).json({
        error: "Atualização falhou.",
        detail: error.message,
      });
    }
  });

  if (serveStatic && distDir) {
    app.use(express.static(distDir));
    app.get(/.*/, (_req, res) =>
      res.sendFile(path.join(distDir, "index.html"))
    );
  }

  return app;
}

export default createApp;

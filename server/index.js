import express from "express";
import compression from "compression";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getStatus, loadDataset } from "./data.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(compression());

app.get("/api/health", (_req, res) => res.json({ status: "ok", ...getStatus() }));

app.get("/api/territorios", async (_req, res) => {
  try {
    const data = await loadDataset();
    res.json({
      updatedAt: data.updatedAt,
      source: data.source,
      features: data.features,
    });
  } catch (error) {
    res.status(502).json({ error: "Não foi possível carregar os territórios.", detail: error.message });
  }
});

app.post("/api/atualizar", async (_req, res) => {
  try {
    await loadDataset({ force: true });
    res.json({ status: "ok", ...getStatus() });
  } catch (error) {
    res.status(502).json({ error: "Atualização falhou.", detail: error.message });
  }
});

if (process.env.NODE_ENV === "production") {
  const dist = path.join(__dirname, "..", "dist");
  app.use(express.static(dist));
  app.get(/.*/, (_req, res) => res.sendFile(path.join(dist, "index.html")));
}

const port = Number(process.env.PORT) || 8787;
app.listen(port, () => console.log(`Terras API em http://localhost:${port}`));

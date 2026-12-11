import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "./app.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = createApp({
  serveStatic: process.env.NODE_ENV === "production",
  distDir: path.join(__dirname, "..", "dist"),
});

const port = Number(process.env.PORT) || 8787;
app.listen(port, () => console.log(`Terras API em http://localhost:${port}`));

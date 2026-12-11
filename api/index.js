import { invalidateByTag, waitUntil } from "@vercel/functions";
import { createApp } from "../server/app.js";

export default createApp({
  waitUntil,
  invalidateByTag,
  serveStatic: false,
});

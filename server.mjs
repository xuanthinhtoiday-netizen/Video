import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleMetaProxy } from './server/proxyHandler.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;

app.use((req, res, next) => {
  if (req.url.startsWith('/api/meta/') || req.url.startsWith('/api/proxy-media')) {
    handleMetaProxy(req, res, next);
  } else {
    next();
  }
});

const distDir = path.join(__dirname, 'dist');
app.use(express.static(distDir));

app.use((_req, res) => {
  res.sendFile(path.join(distDir, 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Muse Studio running at http://localhost:${PORT}`);
});

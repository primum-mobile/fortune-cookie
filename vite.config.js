import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SETTINGS_FILE = path.join(__dirname, 'dev-panel-settings.json');

function readSettingsFile() {
  try {
    if (!fs.existsSync(SETTINGS_FILE)) {
      return { updatedAt: 0, values: {} };
    }
    const raw = fs.readFileSync(SETTINGS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      return { updatedAt: 0, values: {} };
    }
    return {
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0,
      values: parsed.values && typeof parsed.values === 'object' ? parsed.values : {},
    };
  } catch {
    return { updatedAt: 0, values: {} };
  }
}

function attachDevPanelSettingsMiddleware(server) {
  server.middlewares.use('/api/dev-panel-settings', (req, res, next) => {
    if (req.method === 'GET') {
      const current = readSettingsFile();
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Cache-Control', 'no-store');
      res.end(JSON.stringify(current));
      return;
    }

    if (req.method === 'POST') {
      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
        if (body.length > 256 * 1024) {
          req.destroy();
        }
      });
      req.on('end', () => {
        try {
          const incoming = JSON.parse(body || '{}');
          const incomingUpdatedAt =
            typeof incoming.updatedAt === 'number' ? incoming.updatedAt : Date.now();
          const incomingValues =
            incoming.values && typeof incoming.values === 'object' && !Array.isArray(incoming.values)
              ? incoming.values
              : {};

          const existing = readSettingsFile();
          if (existing.updatedAt > incomingUpdatedAt) {
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ status: 'ignored-older', data: existing }));
            return;
          }

          const payload = {
            updatedAt: incomingUpdatedAt,
            values: incomingValues,
          };
          const tmpFile = `${SETTINGS_FILE}.tmp`;
          fs.writeFileSync(tmpFile, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
          fs.renameSync(tmpFile, SETTINGS_FILE);

          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ status: 'saved', data: payload }));
        } catch (err) {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: String(err?.message || err) }));
        }
      });
      return;
    }

    next();
  });
}

function devPanelSettingsPlugin() {
  return {
    name: 'dev-panel-settings-persistence',
    configureServer(server) {
      attachDevPanelSettingsMiddleware(server);
    },
    configurePreviewServer(server) {
      attachDevPanelSettingsMiddleware(server);
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [devPanelSettingsPlugin()],
  server: {
    port: 5173,
    strictPort: false,
  },
});

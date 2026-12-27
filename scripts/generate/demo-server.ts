import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';

const PORT = Number.parseInt(process.env.DEMO_PORT || '5173', 10);
const DEMO_DIR = realpathSync(resolve(process.cwd(), 'tests/fixtures/demo-pages'));
const servePreview = process.env.E2E_SERVE_PREVIEW === '1';
const buildRoot = resolve(process.env.E2E_BUILD_ROOT || '.output');
const previewPath = /^\/__e2e__\/(chrome|firefox|safari)\/(.+)$/;

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

const server = createServer((req, res) => {
  // CORS headers for extension testing
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  let requestPath: string;
  try {
    // Decode before resolving so encoded traversal and separators are subject
    // to the same containment check as literal path segments.
    requestPath = decodeURIComponent((req.url?.split('?')[0] || '/').split('#')[0]);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain' });
    res.end('400 Bad Request');
    return;
  }

  if (servePreview && requestPath === '/__e2e__/ready') {
    res.writeHead(204);
    res.end();
    return;
  }

  const preview = servePreview ? previewPath.exec(requestPath) : null;
  const base = preview ? resolve(buildRoot, `${preview[1]}-mv3`) : DEMO_DIR;
  let relativePath = preview?.[2] ?? requestPath.replace(/^\/demo\//, '/').replace(/^\//, '');
  if (!preview && (!relativePath || relativePath === 'index.html')) {
    relativePath = 'signup-social.html';
  }
  if (preview && relativePath === 'background.html') {
    res.writeHead(200, { 'Content-Type': MIME_TYPES['.html'] });
    res.end(
      '<!doctype html><html><head><meta charset="utf-8"></head><body><script src="background.js"></script></body></html>'
    );
    return;
  }

  const filePath = resolve(base, relativePath);
  if (isOutsideRoot(relative(base, filePath))) {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('404 Not Found');
    return;
  }

  if (existsSync(filePath)) {
    try {
      const resolvedFilePath = realpathSync(filePath);
      if (isOutsideRoot(relative(realpathSync(base), resolvedFilePath))) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('404 Not Found');
        return;
      }
      const content = readFileSync(resolvedFilePath);
      const ext = extname(resolvedFilePath);
      const mimeType = MIME_TYPES[ext] || 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': mimeType });
      res.end(content);
      return;
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain' });
      res.end(`Internal Server Error: ${err instanceof Error ? err.message : String(err)}`);
      return;
    }
  }

  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('404 Not Found');
});

function isOutsideRoot(pathFromRoot: string): boolean {
  return (
    isAbsolute(pathFromRoot) ||
    pathFromRoot === '' ||
    pathFromRoot === '..' ||
    pathFromRoot.startsWith(`..${sep}`)
  );
}

server.listen(PORT, 'localhost', () => {
  console.log(`[DemoServer] Serving demo showcase pages on http://localhost:${PORT}/demo/`);
});

/**
 * Minimal static file server for local preview testing (serves the project
 * root). Usage: bun ../scripts/lib/serve-static.ts [port]  (default 8765)
 *
 * Loopback only, and confined to the served root: it has no authentication, so
 * it must not be reachable from the network or hand out dotfiles (`.env`).
 */
import { realpathSync, statSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';

/**
 * The real file a request path names under `root`, or null when it is missing,
 * a dotfile, or resolves (lexically or through a symlink) outside the root.
 */
export function resolveStaticPath(root: string, pathname: string): string | null {
  const inside = (base: string, target: string): boolean => {
    const rel = relative(base, target);
    return (
      !isAbsolute(rel) &&
      rel !== '..' &&
      !rel.startsWith(`..${sep}`) &&
      !rel.split(sep).some((part) => part.startsWith('.'))
    );
  };
  try {
    const base = realpathSync(root);
    let target = resolve(base, `.${decodeURIComponent(pathname)}`);
    if (!inside(base, target)) return null;
    if (statSync(target).isDirectory()) target = join(target, 'index.html');
    const real = realpathSync(target);
    return inside(base, real) && statSync(real).isFile() ? real : null;
  } catch {
    return null; // missing file or malformed escape
  }
}

export function serveStatic(root: string, port: number, index = '/index.html') {
  return Bun.serve({
    hostname: '127.0.0.1',
    port,
    fetch(req) {
      const { pathname } = new URL(req.url);
      const file = resolveStaticPath(root, pathname === '/' ? index : pathname);
      return file ? new Response(Bun.file(file)) : new Response('Not found', { status: 404 });
    },
  });
}

if (import.meta.main) {
  const server = serveStatic(
    process.cwd(),
    Number(process.argv[2] ?? 8765),
    '/tests/visual/preview-responsive-button-layout.html'
  );
  console.log(`Serving project root on http://127.0.0.1:${server.port}`);
}

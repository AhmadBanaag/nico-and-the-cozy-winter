import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ogg': 'audio/ogg',
  '.flac': 'audio/flac',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
};

function resolvePublicPath(url) {
  const pathname = decodeURIComponent(new URL(url, 'http://localhost').pathname);
  if (pathname === '/' || pathname === '/index.html') return resolve(root, 'index.html');
  if (pathname.startsWith('/src/')) return resolve(root, `.${pathname}`);
  if (pathname.startsWith('/assets/')) return resolve(root, `.${pathname}`);
  return null;
}

const server = createServer(async (request, response) => {
  const path = resolvePublicPath(request.url || '/');
  if (!path || !(path.startsWith(resolve(root, 'src') + sep) || path.startsWith(resolve(root, 'assets') + sep) || path === resolve(root, 'index.html'))) {
    response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    response.end('Not found');
    return;
  }
  try {
    const body = await readFile(path);
    response.writeHead(200, { 'content-type': mime[extname(path)] || 'application/octet-stream', 'cache-control': 'no-cache' });
    response.end(body);
  } catch {
    response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    response.end('Not found');
  }
});

const port = Number(process.env.PORT || 4173);
server.listen(port, '127.0.0.1', () => {
  console.log(`Nico and the Cozy Winter: http://127.0.0.1:${port}`);
});
server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.log(`Port ${port} is already in use. Open http://127.0.0.1:${port} or set PORT to use another port.`);
    return;
  }
  throw error;
});

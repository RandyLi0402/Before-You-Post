import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../dist/', import.meta.url));
const port = Number(process.env.PORT || 8503);
const mime = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.wasm':'application/wasm','.tflite':'application/octet-stream','.gz':'application/gzip','.txt':'text/plain; charset=utf-8'};
const server = http.createServer(async (req, res) => {
  const headers = {'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'};
  if (req.method !== 'GET' && req.method !== 'HEAD') {res.writeHead(405,headers);res.end('Read-only static application.');return;}
  try {
    const url = new URL(req.url, 'http://127.0.0.1');
    const pathname = decodeURIComponent(url.pathname);
    const path = resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
    if (!path.startsWith(root.endsWith(sep)?root:root+sep)) throw new Error('not found');
    if (!(await stat(path)).isFile()) throw new Error('not found');
    const data = await readFile(path);
    res.writeHead(200, {...headers,'Content-Type':mime[extname(path)] || 'application/octet-stream','Content-Length':data.length});
    res.end(req.method === 'HEAD' ? undefined : data);
  } catch {res.writeHead(404,headers);res.end('Not found');}
});
server.listen(port, '127.0.0.1', () => console.log(`BeforeYouPost: http://127.0.0.1:${server.address().port}/`));
process.on('SIGINT',()=>server.close(()=>process.exit(0)));

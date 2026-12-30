import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)));
const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT || 8088);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};
const TEXT_EXT = new Set(['.html', '.css', '.js', '.mjs', '.json', '.svg']);

const server = createServer(async (req, res) => {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Method Not Allowed');
      return;
    }
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    let pathname = decodeURIComponent(url.pathname);
    if (pathname.endsWith('/')) pathname += 'index.html';
    const file = normalize(join(ROOT, pathname));
    if (file !== ROOT && !file.startsWith(ROOT + sep)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Forbidden');
      return;
    }
    const info = await stat(file).catch(() => null);
    if (!info || !info.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not Found');
      return;
    }
    const ext = extname(file).toLowerCase();
    let data = await readFile(file);
    const headers = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      // 图片等素材长缓存，保证“后台预加载 → 切换时命中缓存”；页面与代码每次校验。
      'Cache-Control': pathname.startsWith('/assets/')
        ? 'public, max-age=2592000, immutable'
        : 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    };
    if (TEXT_EXT.has(ext) && /\bgzip\b/i.test(req.headers['accept-encoding'] || '')) {
      data = gzipSync(data);
      headers['Content-Encoding'] = 'gzip';
      headers['Vary'] = 'Accept-Encoding';
    }
    headers['Content-Length'] = data.length;
    res.writeHead(200, headers);
    if (req.method === 'HEAD') res.end();
    else res.end(data);
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Server Error: ' + err.message);
  }
});

server.listen(PORT, HOST, () => {
  console.log(`瓜牙拼装间本地预览：http://${HOST}:${PORT}/`);
  console.log('（手机同一 Wi-Fi 访问：HOST=0.0.0.0 node serve.mjs，再用电脑局域网 IP 打开）');
});

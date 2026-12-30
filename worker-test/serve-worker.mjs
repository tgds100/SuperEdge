/* 直接运行打包产物 _worker.js 的本地验收服务（不碰 src，也不进 src/site）
 * 用法：node worker-test/serve-worker.mjs [端口，默认 8788]
 * 与 serve.mjs（预览沙盒，带演示 POST）不同：这里跑的是真实部署文件，
 * 代理路径对任何普通 HTTP（含带 Key 的 POST）一律 401，隧道只走 WebSocket。 */
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';

const root = new URL('../', import.meta.url);
const port = Number(process.argv[2]) || 8788;
const runDir = join(tmpdir(), 'sb-worker-run-' + process.pid);

rmSync(runDir, { recursive: true, force: true });
mkdirSync(runDir, { recursive: true });

writeFileSync(join(runDir, 'sockets.mjs'), `
export const connect = () => { throw new Error('local runner has no real outbound socket'); };
`, 'utf8');

const code = readFileSync(new URL('_worker.js', root), 'utf8')
  .replace(/from 'cloudflare:sockets'/g, "from './sockets.mjs'");
writeFileSync(join(runDir, 'worker.mjs'), code, 'utf8');

const worker = (await import(pathToFileURL(join(runDir, 'worker.mjs')).href)).default;

const server = createServer(async (req, res) => {
  try {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      if (Array.isArray(v)) v.forEach(x => headers.append(k, x));
      else if (v !== undefined) headers.set(k, v);
    }
    const url = 'http://127.0.0.1:' + port + (req.url || '/');
    const init = { method: req.method, headers };
    if (body && req.method !== 'GET' && req.method !== 'HEAD') init.body = body;
    const r = await worker.fetch(new Request(url, init), {}, {});
    const outHeaders = {};
    r.headers.forEach((v, k) => { outHeaders[k] = v; });
    const buf = Buffer.from(await r.arrayBuffer());
    res.writeHead(r.status, outHeaders);
    res.end(buf);
  } catch (e) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Local runner error: ' + e.message);
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log('真实产物 _worker.js 本地验收服务: http://127.0.0.1:' + port + '/');
});

process.on('exit', () => { try { rmSync(runDir, { recursive: true, force: true }); } catch {} });

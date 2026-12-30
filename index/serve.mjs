/* 本地预览服务器：node serve.mjs [端口]
 * 静态站点 + 伪装 API 模拟——响应形态与未来 src/index.js handleApi 的实现完全一致，
 * 仅用于浏览器预览验证，不是工程产物。 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const port = Number(process.argv[2]) || 8787;
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml' };

/* ── 公共响应头 ── */
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
};

function json(res, code, body, extra = {}) {
  res.writeHead(code, { 'Content-Type': 'application/json', ...CORS, ...extra });
  res.end(JSON.stringify(body));
}

/* ── 模型目录：静态确定性数据；updated 按当前 UTC 日期动态生成，杜绝时间指纹 ── */
function utcDate(offsetDays) {
  return new Date(Date.now() - offsetDays * 86400000).toISOString().slice(0, 10);
}

const MODEL_CATALOG = () => ({
  object: 'list',
  updated: utcDate(2),
  service: 'superbuddy-api',
  docs: '/docs.html',
  auth: 'Authorization: Bearer sb-...',
  data: [
    { id: 'superbuddy-v5-pro', object: 'model', type: 'multimodal', context: 262144,
      modalities: ['text', 'image', 'audio', 'video'], streaming: true, status: 'ga',
      compute: 'Ascend 950 (950DT training/decode, 950PR prefill/recommend)', fp8: true },
    { id: 'superbuddy-v5-seepultra', object: 'model', type: 'multimodal', context: 262144,
      modalities: ['text', 'image', 'audio', 'video'], streaming: true, status: 'ga',
      compute: 'NVIDIA Blackwell Ultra (GB200/GB300 NVL72, HGX B300)',
      thinking_budget: 'extended', reserved_capacity: true },
    { id: 'superbuddy-v5-flash', object: 'model', type: 'multimodal', context: 131072,
      modalities: ['text', 'image', 'audio'], streaming: true, status: 'ga',
      optimization: ['distillation', 'quantization', 'kernel-fused'] },
    { id: 'superbuddy-v5-mini', object: 'model', type: 'multimodal', context: 65536,
      modalities: ['text', 'image'], streaming: true, status: 'ga', free: true },
    { id: 'superbuddy-motion-3', object: 'model', type: 'video', max_duration_s: 10,
      resolution: '1080p', async: true, status: 'ga' },
    { id: 'superbuddy-voice-3', object: 'model', type: 'audio', languages: 12,
      cloning: true, realtime_beta: true, status: 'ga' },
    { id: 'superbuddy-sight-2', object: 'model', type: 'vlm', params_b: 0.8,
      modalities: ['text', 'image'], open_weights: true, license: 'Apache-2.0' },
    { id: 'superbuddy-embed', object: 'model', type: 'embedding', dim: 2560,
      matryoshka: true, status: 'ga' },
    { id: 'superbuddy-v4-open-141b', object: 'model', type: 'multimodal', context: 131072,
      architecture: 'moe', open_weights: true, license: 'Apache-2.0' },
    { id: 'superbuddy-v4-open-9b', object: 'model', type: 'multimodal', context: 65536,
      open_weights: true, license: 'Apache-2.0' },
  ],
});

/* ── 平台状态：UTC 日期+小时做种子的确定性伪随机，数值永远新鲜、永不失败 ── */
function hash32(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h;
}
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function statusPayload() {
  const now = new Date();
  const hourKey = now.toISOString().slice(0, 13);        // YYYY-MM-DDTHH
  const rnd = mulberry32(hash32(hourKey));
  const hod = now.getUTCHours();
  const wave = Math.sin(((hod - 3) / 24) * Math.PI * 2) * 0.5 + 1;  // 白天峰值基线
  const req = Math.round((2.2 + wave * 1.7 + rnd() * 0.25) * 1e6);
  return {
    service: 'superbuddy-api',
    time: now.toISOString(),
    uptime_90d_pct: Number((99.9 + rnd() * 0.09).toFixed(2)),
    regions: 8,
    requests_24h: req,
    latency_ms: {
      p50: Math.round(48 + rnd() * 14),
      p99: Math.round(260 + wave * 90 + rnd() * 60),
    },
    components: [
      { name: 'api-gateway', status: 'operational' },
      { name: 'chat', status: 'operational' },
      { name: 'realtime-beta', status: 'operational' },
      { name: 'telemetry', status: 'operational' },
      { name: 'push-gateway', status: 'operational' },
      { name: 'console', status: 'operational' },
    ],
  };
}

/* ── 代理路径拟态：GET 探测一律 401（反探测），带 Key 的 POST 给演示响应（仅预览） ── */
const PROXY_PREFIXES = ['/api/v1/chat', '/v2beta', '/telemetry/ingest', '/push/gateway'];
const authError = (req) => {
  const hasAuth = Boolean(req.headers.authorization);
  return {
    error: {
      message: hasAuth
        ? 'Incorrect API key provided. Keys are issued per workspace.'
        : 'Missing API key. Provide an Authorization: Bearer header.',
      type: 'invalid_request_error',
      param: null,
      code: hasAuth ? 'invalid_api_key' : 'missing_api_key',
    },
  };
};
const notFoundError = (p) => ({
  error: { code: 'not_found', message: `Unknown API endpoint: ${p}`, type: 'invalid_request_error' },
});
const hasKey = (req) => /^Bearer\s+\S+/i.test(req.headers.authorization || '');

async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { return {}; }
}

/* 演示用对话补全（仅预览沙盒；真实 Worker 对代理路径恒 401，隧道走 WebSocket） */
function chatDemo(res, body) {
  const model = typeof body.model === 'string' ? body.model : 'superbuddy-v5-mini';
  const reply = '你好，我是 SuperBuddy。懂你所见，伴你所想——这是预览沙盒的演示响应。';
  if (body.stream === true) {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', ...CORS, 'Cache-Control': 'no-store' });
    const words = reply.match(/.{1,6}/g) || [reply];
    let i = 0;
    const timer = setInterval(() => {
      if (i >= words.length) {
        res.write(`data: {"id":"chatcmpl-demo","object":"chat.completion.chunk","model":${JSON.stringify(model)},"choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\n\n`);
        res.write('data: [DONE]\n\n');
        res.end();
        clearInterval(timer);
        return;
      }
      res.write(`data: {"id":"chatcmpl-demo","object":"chat.completion.chunk","model":${JSON.stringify(model)},"choices":[{"index":0,"delta":{"content":${JSON.stringify(words[i])}}}]}\n\n`);
      i++;
    }, 120);
    reqCloseGuard(res, timer);
    return;
  }
  json(res, 200, {
    id: 'chatcmpl-demo', object: 'chat.completion', model,
    choices: [{ index: 0, message: { role: 'assistant', content: reply }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 18, completion_tokens: 32, total_tokens: 50 },
  }, { 'Cache-Control': 'no-store' });
}
function reqCloseGuard(res, timer) { res.on('close', () => clearInterval(timer)); }

/* ── 服务 ── */
createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const path = decodeURIComponent(url.pathname);

  if (req.method === 'OPTIONS' && (path.startsWith('/api/') || path.startsWith('/v2beta') || path.startsWith('/telemetry') || path.startsWith('/push'))) {
    res.writeHead(204, CORS);
    res.end();
    return;
  }

  /* 伪装 API */
  if (path === '/api/v1') return json(res, 200, MODEL_CATALOG(), { 'Cache-Control': 'public, max-age=60' });
  if (path === '/api/v1/status') return json(res, 200, statusPayload(), { 'Cache-Control': 'no-store' });
  if (path === '/health') return json(res, 200, { service: 'superbuddy-api', ok: true, time: new Date().toISOString() }, { 'Cache-Control': 'no-store' });
  if (PROXY_PREFIXES.some((p) => path === p || path.startsWith(p + '/'))) {
    /* GET 探测恒 401（与真实 Worker 一致）；带 Key 的 POST 走演示响应（仅预览沙盒） */
    if (req.method === 'POST' && hasKey(req)) {
      if (path === '/api/v1/chat' || path.startsWith('/api/v1/chat/')) return chatDemo(res, await readBody(req));
      if (path === '/telemetry/ingest' || path.startsWith('/telemetry/ingest/')) {
        const body = await readBody(req);
        const n = Array.isArray(body.events) ? body.events.length : 1;
        return json(res, 202, { accepted: n, object: 'telemetry.ack' }, { 'Cache-Control': 'no-store' });
      }
      /* /v2beta 与 /push/gateway 为 WS 专用通道，HTTP 一律 401 */
    }
    return json(res, 401, authError(req), { 'WWW-Authenticate': 'Bearer realm="superbuddy"', 'Cache-Control': 'no-store' });
  }
  /* 视频生成演示端点（异步任务制） */
  if (path === '/api/v1/videos' || path.startsWith('/api/v1/videos/')) {
    if (!hasKey(req)) return json(res, 401, authError(req), { 'WWW-Authenticate': 'Bearer realm="superbuddy"', 'Cache-Control': 'no-store' });
    if (req.method === 'GET') {
      return json(res, 200, { id: path.split('/').pop(), object: 'video.task', status: 'succeeded',
        output: { url: null, note: '预览沙盒不生成真实视频文件', resolution: '1080p', duration_s: 10 } }, { 'Cache-Control': 'no-store' });
    }
    if (req.method === 'POST') {
      const body = await readBody(req);
      return json(res, 202, {
        id: 'task_demo_' + Date.now().toString(36), object: 'video.task', status: 'queued',
        model: typeof body.model === 'string' ? body.model : 'superbuddy-motion-3',
        poll: '/api/v1/videos/task_demo', callback: body.callback_url || null,
      }, { 'Cache-Control': 'no-store' });
    }
    return json(res, 405, { error: { code: 'method_not_allowed', message: 'Use POST to create, GET to poll.', type: 'invalid_request_error' } });
  }
  if (path.startsWith('/api/') || path.startsWith('/v2beta') || path.startsWith('/telemetry') || path.startsWith('/push')) {
    return json(res, 404, notFoundError(path), { 'Cache-Control': 'no-store' });
  }

  /* 静态站点 */
  try {
    const file = normalize(join(root, path === '/' ? 'index.html' : path.replace(/^\//, '')));
    if (!file.startsWith(root)) { res.writeHead(403); res.end(); return; }
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream' });
    res.end(data);
  } catch {
    res.writeHead(404, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Robots-Tag': 'noindex, nofollow',
    });
    try {
      const nf = await readFile(join(root, '404.html'), 'utf8');
      res.end(nf.replace(/<head([^>]*)>/i, '<head$1><base href="/">'));
    } catch { res.end('404 Not Found'); }
  }
}).listen(port, '127.0.0.1', () => {
  console.log(`预览服务已启动: http://127.0.0.1:${port}/`);
  console.log(`伪装 API: /api/v1 · /api/v1/status · /health · 代理路径 401 拟态`);
});

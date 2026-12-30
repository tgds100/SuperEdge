/**
 * SuperEdge-Pro 旗舰版 · 全站唯一入口
 *
 * 唯一直面 HTTP 的模块：路由分发、面板鉴权、门面接口、门面站回落。
 *
 * 分发顺序，判定即伪装：
 *   ① POST /auth、POST /auth/logout        面板会话签发与注销
 *   ② 非 WebSocket 请求
 *        根路径带正确暗号 → 无会话回登录页，有会话才下发面板
 *        /api/v1、/health、代理路径 → 门面 JSON
 *        其余 → 门面站静态资源，未命中回 404 页
 *   ③ 是 WebSocket 但路径不在白名单 → 同样回 404，不暴露「此处支持 WebSocket」
 *   ④ 路径命中 → 解析策略、升级连接、交由会话层
 *      策略写错或会话数已满 → 也回 404，不回任何错误信息
 */

import { CFG } from './config.js';
import { matchRoute, parseStrategy } from './core.js';
import { runSession, sessionAvailable } from './session.js';
import { renderPanel, renderSignin } from './panel-render.js';

const ENC = new TextEncoder();

/* ══ 1. 面板会话 ════════════════════════════════════════════ */

const SESSION_COOKIE = 'sid';
const SESSION_TTL = 12 * 3600;      // 会话有效期 12 小时
const AUTH_WINDOW = 600 * 1000;     // 失败计数窗口 10 分钟
const AUTH_LIMIT = 10;              // 窗口内最多失败次数
const AUTH_FAIL_DELAY = 400;        // 失败后固定延迟，抬高试错成本
const AUTH_MAP_MAX = 256;           // 失败计数条目上限

const AUTH_HEADERS = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

const HTML_HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex, nofollow',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
};

const safeEqual = (a, b) => {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
};

const toB64url = bytes => {
  const u8 = new Uint8Array(bytes);
  let bin = '';
  for (let i = 0; i < u8.length; i++) bin += String.fromCharCode(u8[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const fromB64url = s => {
  const b = s.replace(/-/g, '+').replace(/_/g, '/');
  const pad = b.length % 4 ? '='.repeat(4 - (b.length % 4)) : '';
  const bin = atob(b + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

/* 会话签名密钥：SHA-256("se-session|<节点标识>|<口令>")，单实例内复用 */
let _sessionKey = null;
const sessionKey = () => {
  if (!_sessionKey) {
    _sessionKey = (async () => {
      const material = await crypto.subtle.digest(
        'SHA-256',
        ENC.encode('se-session|' + CFG.id + '|' + CFG.panelPin)
      );
      return crypto.subtle.importKey(
        'raw', material, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']
      );
    })();
  }
  return _sessionKey;
};

/* Token 结构：<过期秒>.<base64url(HMAC(过期秒))>，服务端不存任何会话状态 */
const createSession = async () => {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL;
  const key = await sessionKey();
  const sig = await crypto.subtle.sign('HMAC', key, ENC.encode(String(exp)));
  return exp + '.' + toB64url(sig);
};

const verifySession = async token => {
  if (!token) return false;
  const dot = token.indexOf('.');
  if (dot < 1) return false;
  const rawExp = token.slice(0, dot);
  if (!/^\d{1,12}$/.test(rawExp)) return false;
  if (+rawExp <= Math.floor(Date.now() / 1000)) return false;
  let sig;
  try { sig = fromB64url(token.slice(dot + 1)); } catch { return false; }
  try {
    const key = await sessionKey();
    return await crypto.subtle.verify('HMAC', key, sig, ENC.encode(rawExp));
  } catch {
    return false;
  }
};

const readCookie = (req, name) => {
  const raw = req.headers.get('Cookie') || '';
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    if (part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return '';
};

const hasSession = req => verifySession(readCookie(req, SESSION_COOKIE));

const secureFlag = url => (url.protocol === 'https:' ? '; Secure' : '');

const sessionCookie = (token, url) =>
  `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL}${secureFlag(url)}`;

const clearCookie = url =>
  `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureFlag(url)}`;

/* 按来源地址固定窗口统计失败次数：只记失败，正常登录与注销不消耗额度。
 * 单实例内存计数，跨实例不共享（够用且零存储）。 */
const authFailures = new Map();

const pruneFailures = now => {
  for (const [key, rec] of authFailures) {
    if (now >= rec.reset) authFailures.delete(key);
  }
};

const authLimited = ip => {
  const now = Date.now();
  pruneFailures(now);
  const rec = authFailures.get(ip);
  return !!rec && rec.count >= AUTH_LIMIT;
};

const recordAuthFailure = ip => {
  const now = Date.now();
  pruneFailures(now);
  const rec = authFailures.get(ip);
  if (!rec) {
    if (authFailures.size >= AUTH_MAP_MAX) {
      const first = authFailures.keys().next().value;
      if (first !== undefined) authFailures.delete(first);
    }
    authFailures.set(ip, { count: 1, reset: now + AUTH_WINDOW });
  } else {
    rec.count++;
  }
};

const clearAuthFailures = ip => authFailures.delete(ip);

/* Cloudflare Workers 一定带 CF-Connecting-IP；本地模拟无该头，落回 local */
const clientIp = req => req.headers.get('CF-Connecting-IP') || 'local';

const FORM_TYPES = new Set(['application/x-www-form-urlencoded', 'multipart/form-data']);

/* POST /auth：口令正确即签发会话。
 *   · 原生表单提交（禁用 JS 也能用）：303 跳回面板入口
 *   · fetch 提交（JSON）：204，由页面脚本自行刷新 */
const handleSignin = async (req, url) => {
  const ip = clientIp(req);
  if (authLimited(ip)) {
    return new Response(null, { status: 429, headers: { ...AUTH_HEADERS, 'Retry-After': '600' } });
  }

  const ct = (req.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
  const isForm = FORM_TYPES.has(ct);
  let pin = '';
  try {
    if (isForm) {
      const fd = await req.formData();
      pin = String(fd.get('pin') || '');
    } else {
      const body = await req.json();
      pin = body && typeof body === 'object' ? String(body.pin || '') : '';
    }
  } catch {
    pin = '';
  }

  if (!safeEqual(pin, CFG.panelPin)) {
    recordAuthFailure(ip);
    await new Promise(r => setTimeout(r, AUTH_FAIL_DELAY));
    if (isForm) return renderSignin('口令不正确');
    return new Response(null, { status: 401, headers: AUTH_HEADERS });
  }

  clearAuthFailures(ip);
  const token = await createSession();
  const headers = { ...AUTH_HEADERS, 'Set-Cookie': sessionCookie(token, url) };
  return isForm
    ? new Response(null, {
      status: 303,
      headers: { ...headers, Location: '/?panel=' + encodeURIComponent(CFG.panelKey) },
    })
    : new Response(null, { status: 204, headers });
};

/* POST /auth/logout：清 Cookie 即失效，服务端无需记录 */
const handleSignout = url => new Response(null, {
  status: 204,
  headers: { ...AUTH_HEADERS, 'Set-Cookie': clearCookie(url) },
});

/* ══ 2. 门面接口 ════════════════════════════════════════════ */

const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Access-Control-Allow-Origin': '*',
  'X-Robots-Tag': 'noindex, nofollow',
};

const json = (status, body, extra) => new Response(
  JSON.stringify(body),
  { status, headers: extra ? { ...JSON_HEADERS, ...extra } : JSON_HEADERS }
);

const API_V1_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'public, max-age=60',
  'X-Content-Type-Options': 'nosniff',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'X-Robots-Tag': 'noindex, nofollow',
};

const API_STATUS_HEADERS = { ...API_V1_HEADERS, 'Cache-Control': 'no-store' };

/* 模型目录：纯静态确定性数据，无外呼、无缓存状态；updated 取当前 UTC 日期减 2 天，杜绝写死日期 */
const utcDate = offsetDays => new Date(Date.now() - offsetDays * 86400000).toISOString().slice(0, 10);

const MODEL_LIST = [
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
];

const catalogPayload = () => ({
  object: 'list',
  updated: utcDate(2),
  service: 'superbuddy-api',
  docs: '/docs.html',
  auth: 'Authorization: Bearer sb-...',
  data: MODEL_LIST,
});

/* 平台运行指标：UTC 日期+小时做种子的确定性伪随机，同一小时内指标稳定、跨小时自然波动 */
const hash32 = str => {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h;
};

const mulberry32 = seed => () => {
  seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const statusPayload = () => {
  const now = new Date();
  const rnd = mulberry32(hash32(now.toISOString().slice(0, 13)));
  const wave = Math.sin(((now.getUTCHours() - 3) / 24) * Math.PI * 2) * 0.5 + 1;
  return {
    service: 'superbuddy-api',
    time: now.toISOString(),
    uptime_90d_pct: Number((99.9 + rnd() * 0.09).toFixed(2)),
    regions: 8,
    requests_24h: Math.round((2.2 + wave * 1.7 + rnd() * 0.25) * 1e6),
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
};

/* 统一的鉴权失败出口：没带 Authorization 报缺 key，带了但不认得报 key 无效 */
const authFailure = req => {
  const hasAuth = req.headers.get('Authorization');
  return json(401, {
    error: {
      message: hasAuth
        ? 'Incorrect API key provided. Keys are issued per workspace.'
        : 'Missing API key. Provide an Authorization: Bearer header.',
      type: 'invalid_request_error',
      param: null,
      code: hasAuth ? 'invalid_api_key' : 'missing_api_key',
    },
  }, { 'WWW-Authenticate': 'Bearer realm="superbuddy"' });
};

const methodNotAllowed = allow => json(405, {
  error: {
    message: `Method not allowed. This endpoint accepts ${allow}.`,
    type: 'invalid_request_error',
    param: null,
    code: 'method_not_allowed',
  },
}, { Allow: allow });

const handleApi = async (req, url) => {
  const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') || '/' : url.pathname;
  const method = req.method;
  const isRead = method === 'GET' || method === 'HEAD';

  if (path === '/api/v1') {
    if (method === 'OPTIONS') return new Response(null, { status: 204, headers: API_V1_HEADERS });
    if (!isRead) return methodNotAllowed('GET, HEAD');
    return new Response(method === 'HEAD' ? null : JSON.stringify(catalogPayload()), { status: 200, headers: API_V1_HEADERS });
  }

  /* 注意：必须放在 /api/ 前缀 JSON 404 兜底之前 */
  if (path === '/api/v1/status') {
    if (method === 'OPTIONS') return new Response(null, { status: 204, headers: API_STATUS_HEADERS });
    if (!isRead) return methodNotAllowed('GET, HEAD');
    return new Response(method === 'HEAD' ? null : JSON.stringify(statusPayload()), { status: 200, headers: API_STATUS_HEADERS });
  }

  if (path === '/health') {
    if (!isRead) return methodNotAllowed('GET, HEAD');
    return json(200, {
      status: 'ok',
      service: 'superbuddy-api',
      region: 'auto',
      timestamp: new Date().toISOString(),
    });
  }

  /* 代理路径被当成普通 HTTP 访问：一律按「需要鉴权」回应，不给任何可用信息 */
  for (const p of CFG.pathPrefix) {
    if (path === p || path.startsWith(p + '/')) return authFailure(req);
  }

  /* 前缀命中但端点不存在：保持 JSON 错误体，别退回 HTML 404 */
  if (path.startsWith('/api/') || path.startsWith('/telemetry/') || path.startsWith('/push/')) {
    return json(404, {
      error: {
        message: `Unknown endpoint: ${method} ${path}`,
        type: 'invalid_request_error',
        param: null,
        code: 'not_found',
      },
    });
  }

  return null;
};

/* ══ 3. 门面站 ══════════════════════════════════════════════ */

const siteNotFound = env => (env && env.ASSETS && env.ASSETS.notFound)
  ? env.ASSETS.notFound()
  : new Response('Not Found', { status: 404 });

const serveSite = async (req, env) => {
  if (!env || !env.ASSETS) return siteNotFound(env);
  const res = await env.ASSETS.fetch(req);
  return res.status === 404 ? siteNotFound(env) : res;
};

/* ══ 4. 入口 ════════════════════════════════════════════════ */

export default {
  async fetch(req, env) {
    const url = new URL(req.url);

    // ① 鉴权接口：与门面、面板完全分离，只有 POST 精确命中才处理
    if (req.method === 'POST' && url.pathname === '/auth') return handleSignin(req, url);
    if (req.method === 'POST' && url.pathname === '/auth/logout') return handleSignout(url);

    // ② 普通 HTTP：扫描器、爬虫、误访问者看到的是一个正常的产品站点
    if ((req.headers.get('Upgrade') || '').toLowerCase() !== 'websocket') {
      if (url.pathname === '/' && url.searchParams.get('panel') === CFG.panelKey) {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          return new Response(null, { status: 405, headers: { ...AUTH_HEADERS, Allow: 'GET, HEAD' } });
        }
        if (!(await hasSession(req))) return renderSignin('');
        return new Response(req.method === 'HEAD' ? null : renderPanel(), { status: 200, headers: HTML_HEADERS });
      }
      const api = await handleApi(req, url);
      if (api) return api;
      return serveSite(req, env);
    }

    // ③ 握手指向错误路径或损坏的 token 尾段时只给 404，绝不回落到 URL 查询串或直连
    const route = matchRoute(url.pathname);
    if (!route || (route.token && !route.params)) return siteNotFound(env);

    // ④ 策略写错、会话数已满：都按 404 处理，不回任何错误信息
    const parsed = parseStrategy(route.token ? route.params : (route.params || url.searchParams));
    if (parsed.error) return siteNotFound(env);
    if (!sessionAvailable()) return siteNotFound(env);

    const [client, server] = Object.values(new WebSocketPair());
    server.accept({ allowHalfOpen: true });
    server.binaryType = 'arraybuffer';

    runSession(server, req, parsed.value);

    // 101 必须由 Worker 自己构造：状态码 + 挂上 client 侧 socket，客户端才算升级完成
    return new Response(null, {
      status: 101,
      webSocket: client,
      headers: { 'Sec-WebSocket-Extensions': '' },
    });
  },
};

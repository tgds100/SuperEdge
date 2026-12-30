/**
 * SuperEdge Pro 独立审计脚本（只读取项目，不改动项目任何文件；在项目根目录运行：node tests/audit.mjs）
 * 运行：node audit.mjs
 *
 * 覆盖：内核模糊测试、HTTP/鉴权、会话上限、背压、打包器一致性、产物端到端、
 *      面板模板注入等安全/健壮性排查。
 */
import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync, statSync, copyFileSync, appendFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash, createHmac } from 'node:crypto';
import { spawnSync } from 'node:child_process';

const SELF = dirname(fileURLToPath(import.meta.url));
const dbg = m => { if (process.env.AUDIT_DEBUG) appendFileSync(join(SELF, 'progress.log'), m + '\n'); };
dbg('top');
const ROOT = join(SELF, '..');
const SIM = join(SELF, '.audit-sim');
const SIM2 = join(SELF, '.audit-sim-bp');
const SIMX = join(SELF, '.audit-sim-xss');
const SIMX2 = join(SELF, '.audit-sim-badpath1');
const SIMX3 = join(SELF, '.audit-sim-badpath2');
const COPY = join(SELF, 'proj-copy');
const FIX = join(SELF, 'proj-fixed');

const cred = JSON.parse(readFileSync(join(ROOT, 'build', 'credentials.json'), 'utf8'));
const enc = new TextEncoder();
dbg('cred ok');

/* ══ 断言与记录 ══════════════════════════════════════════ */
let pass = 0;
const fails = [];
const findings = [];
const obs = [];
let group = '';
const G = n => { group = n; };
const ok = (c, label, detail) => { dbg('assert:' + label); if (c) pass++; else fails.push(`[${group}] ${label}${detail ? ' —— ' + detail : ''}`); };
const eq = (a, b, label) => ok(a === b, label, `期望 ${JSON.stringify(b)}，实际 ${JSON.stringify(a)}`);
const observe = (k, v) => { dbg('observe:' + k); obs.push(`${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`); };
const finding = (label, detail) => { dbg('finding:' + label); findings.push(`${label}${detail ? ' —— ' + detail : ''}`); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
// 注：本机 Node 22 构建的 cpSync 在含中文的绝对路径上会在原生层崩溃（0xC0000409），改用逐文件复制
const copyDir = (src, dst) => {
  mkdirSync(dst, { recursive: true });
  for (const n of readdirSync(src)) {
    const s = join(src, n), d = join(dst, n);
    if (statSync(s).isDirectory()) copyDir(s, d); else copyFileSync(s, d);
  }
};
const waitFor = async (fn, ms = 1500) => { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return true; await sleep(5); } return false; };

/* ══ 平台桩：sockets / WebSocketPair / 101 Response ══════ */
const SOCKETS_SRC = `let handler = null; let lastState = null; let calls = []; let flags = {};
export const __setFlags = f => { flags = { ...flags, ...f }; };
export const __resetFlags = () => { flags = {}; };
export const __setHandler = fn => { handler = fn; lastState = null; };
export const __last = () => lastState;
export const __calls = () => calls;
export const __clearCalls = () => { calls = []; };
const makeEchoSocket = () => {
  let ctrl = null; let closed = false;
  const readable = new ReadableStream({ type: 'bytes', start(c) { ctrl = c; } });
  const writable = new WritableStream({
    write(chunk) {
      if (closed) return;
      const u8 = chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk);
      try { ctrl.enqueue(u8.slice()); } catch {}
    },
  });
  return { readable, writable, opened: Promise.resolve(), close() { if (closed) return; closed = true; try { ctrl.close(); } catch {} } };
};
const makeScriptedSocket = opts => {
  let ctrl = null, closed = false;
  const state = { opts, writes: [], closed: false, onWrite: null };
  const readable = new ReadableStream({ type: 'bytes', start(c) { ctrl = c; } });
  const push = u8 => { if (closed || !ctrl) return; try { ctrl.enqueue(u8 instanceof Uint8Array ? u8 : new Uint8Array(u8)); } catch {} };
  const finish = () => { if (closed) return; closed = true; state.closed = true; try { ctrl.close(); } catch {} };
  const writable = new WritableStream({
    write(chunk) {
      if (flags.throwOnWrite) { state.writes.push(new Uint8Array(0)); throw new Error('stub write failure'); }
      if (closed) return;
      const u8 = chunk instanceof Uint8Array ? new Uint8Array(chunk) : new Uint8Array(chunk);
      state.writes.push(u8);
      if (state.onWrite) state.onWrite(u8, push, finish);
    },
    close() { finish(); },
  });
  const sock = { readable, writable, opened: Promise.resolve(), close() { finish(); } };
  if (handler) handler(opts, state, push, finish);
  return { sock, state };
};
export const connect = opts => {
  const o = opts || {};
  calls.push(o);
  if (handler) { const s = makeScriptedSocket(o); lastState = s.state; return s.sock; }
  return makeEchoSocket();
};
`;

globalThis.__wsStuck = false;
globalThis.WebSocketPair = function () {
  const mk = isServer => {
    const ws = {
      readyState: 0, binaryType: 'arraybuffer', _ls: {}, _pending: [], _partner: null, _buf: 0, _isServer: !!isServer,
      get bufferedAmount() { return this._buf; },
      accept() { this.readyState = 1; if (this._partner) this._partner.readyState = 1; },
      addEventListener(t, fn) {
        (this._ls[t] = this._ls[t] || []).push(fn);
        if (t === 'message' && this._pending.length) { const q = this._pending.splice(0); for (const ev of q) fn(ev); }
      },
      send(d) {
        if (this.readyState !== 1) throw new Error('ws not open');
        if (globalThis.__wsStuck && this._isServer) this._buf += (d && (d.byteLength ?? d.length)) || 0;
        this._partner._emit('message', { data: d });
      },
      close() {
        if (this.readyState === 3) return;
        this.readyState = 3;
        this._emit('close', {});
        try { this._partner.close(); } catch {}
      },
      _emit(t, ev) {
        const ls = this._ls[t] || [];
        if (!ls.length && t === 'message') { this._pending.push(ev); return; }
        for (const fn of ls) fn(ev);
      },
    };
    return ws;
  };
  const a = mk(false), b = mk(true);
  a._partner = b; b._partner = a;
  return { 0: a, 1: b };
};

{
  const Real = globalThis.Response;
  globalThis.Response = class extends Real {
    constructor(body, init) {
      if (init && init.status === 101) {
        super(null, { ...init, status: 200 });
        Object.defineProperty(this, 'status', { get: () => 101, configurable: true });
        if (init.webSocket) this.webSocket = init.webSocket;
      } else {
        super(body, init);
      }
    }
  };
}

/* ══ 模块树构建 ═══════════════════════════════════════════ */
dbg('polyfills done');
const applyCfgCred = (src, c) => {
  const map = { id: c.id, pass: c.pass, panelKey: c.panelKey, panelPin: c.panelPin };
  let out = src;
  for (const k of Object.keys(map)) {
    out = out.replace(new RegExp(`(\\b${k}\\s*:\\s*)'[^']*'`), (m, p1) => `${p1}'${map[k]}'`);
  }
  return out;
};
const toPlaceholderCfg = src => applyCfgCred(src, {
  id: '__SE_ID__', pass: '__SE_PASS__', panelKey: '__SE_KEY__', panelPin: '__SE_PIN__',
});

function buildTree(dir, opts = {}) {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'sockets.mjs'), SOCKETS_SRC, 'utf8');
  const c = opts.cred || cred;
  const rewrite = (name, extra) => {
    let s = readFileSync(join(ROOT, 'src', name), 'utf8');
    s = s.replace(/from '\.\/([A-Za-z0-9_-]+)\.js'/g, "from './$1.mjs'");
    s = s.replace(/from 'cloudflare:sockets'/g, "from './sockets.mjs'");
    if (extra) s = extra(s);
    writeFileSync(join(dir, name.replace(/\.js$/, '.mjs')), s, 'utf8');
    return s;
  };
  rewrite('config.js', s => {
    let out = applyCfgCred(s, c);
    if (opts.config) out = opts.config(out);
    return out;
  });
  for (const f of ['core.js', 'session.js', 'panel-render.js', 'index.js']) rewrite(f);
}

buildTree(SIM);
dbg('tree built');
const walk = (dir, base = dir) => {
  const out = [];
  for (const n of readdirSync(dir)) {
    const full = join(dir, n);
    if (statSync(full).isDirectory()) out.push(...walk(full, base));
    else out.push('/' + relative(base, full).split('\\').join('/'));
  }
  return out;
};
const panelMap = {};
for (const k of walk(join(ROOT, 'src', 'panel-ui'))) panelMap[k] = readFileSync(join(ROOT, 'src', 'panel-ui', k.slice(1)), 'utf8');
globalThis.__PANEL = panelMap;
const siteMap = {};
for (const k of walk(join(ROOT, 'src', 'site'))) siteMap[k] = readFileSync(join(ROOT, 'src', 'site', k.slice(1)), 'utf8');
const ENV = {
  ASSETS: {
    async fetch(r) {
      const url = new URL(r.url);
      let p = url.pathname;
      try { p = decodeURIComponent(p); } catch {}
      if (p === '/' || p === '') p = '/index.html';
      else if (p.endsWith('/')) p += 'index.html';
      const body = siteMap[p];
      if (body === undefined) return this.notFound();
      return new Response(body, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    },
    notFound() {
      return new Response(siteMap['/404.html'].replace(/<head([^>]*)>/i, '<head$1><base href="/">'), { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    },
  },
};

dbg('env ready');
const core = await import(pathToFileURL(join(SIM, 'core.mjs')).href);
dbg('core imported');
const panelMod = await import(pathToFileURL(join(SIM, 'panel-render.mjs')).href);
const stub = await import(pathToFileURL(join(SIM, 'sockets.mjs')).href);
const index = (await import(pathToFileURL(join(SIM, 'index.mjs')).href)).default;
dbg('modules imported');
const realFetch = globalThis.fetch;

/* ══ 报文构造工具 ═════════════════════════════════════════ */
const idB = (() => {
  const hex = cred.id.replace(/-/g, '');
  const a = new Uint8Array(16);
  for (let i = 0; i < 16; i++) a[i] = parseInt(hex.substr(i * 2, 2), 16);
  return a;
})();
const u8cat = (...arrs) => {
  const out = new Uint8Array(arrs.reduce((n, a) => n + a.length, 0));
  let o = 0;
  for (const a of arrs) { out.set(a, o); o += a.length; }
  return out;
};
const port2 = p => new Uint8Array([(p >> 8) & 255, p & 255]);
const buildVless = (o = {}) => {
  const { ver = 0, id = idB, addons = new Uint8Array(0), cmd = 1, port = 443, atyp = 1, addr = new Uint8Array([1, 1, 1, 1]), payload = new Uint8Array(0) } = o;
  const head = [new Uint8Array([ver]), id, new Uint8Array([addons.length]), addons, new Uint8Array([cmd]), port2(port), new Uint8Array([atyp])];
  if (atyp === 2) head.push(new Uint8Array([addr.length]), addr); else head.push(addr);
  head.push(payload);
  return u8cat(...head);
};
const passHashHex = createHash('sha224').update(cred.pass, 'utf8').digest('hex');
dbg('passHash ok ' + passHashHex.length);
const trojanHead = (o = {}) => {
  const { atyp = 1, addr = new Uint8Array([1, 1, 1, 1]), port = 443, payload = new Uint8Array(0), cmd = 1 } = o;
  const parts = [enc.encode(passHashHex), new Uint8Array([0x0d, 0x0a, cmd, atyp])];
  if (atyp === 3) parts.push(new Uint8Array([addr.length]), addr); else parts.push(addr);
  parts.push(port2(port), new Uint8Array([0x0d, 0x0a]), payload);
  return u8cat(...parts);
};
const b64url = u8 => Buffer.from(u8).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const makeTok = (raw, uuid = cred.id) => {
  const key = Buffer.from(uuid.replace(/-/g, ''), 'hex');
  const b = Buffer.from(raw, 'utf8');
  for (let i = 0; i < b.length; i++) b[i] ^= key[i & 15];
  return b.toString('base64url');
};
const req = (path, init) => new Request('https://example.workers.dev' + path, init);
const wsReq = (path, headers) => new Request('https://example.workers.dev' + path, { headers: { Upgrade: 'websocket', ...(headers || {}) } });

/* ══ 1. 内核健壮性与边界 ══════════════════════════════════ */
G('1 内核 · 健壮性与边界');
dbg('enter section 1');
{
  ok(core.relay(buildVless({ payload: enc.encode('x') }))?.proto === 'vless', '构造器自检：VLESS 正常解析');
  ok(core.relay(trojanHead({ payload: enc.encode('x') }))?.proto === 'trojan', '构造器自检：Trojan 正常解析');
  dbg('self-check done');

  let threw = 0, seed = 42;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  for (let i = 0; i < 4000; i++) {
    const len = Math.floor(rnd() * 96);
    const b = new Uint8Array(len);
    for (let j = 0; j < len; j++) b[j] = Math.floor(rnd() * 256);
    try { core.isHead(b); core.relay(b); } catch (e) { threw++; }
  }
  eq(threw, 0, '4000 条随机噪声首包：isHead/relay 不抛异常');
  dbg('fuzz done');
  let threw2 = 0;
  for (const head of [buildVless({ payload: new Uint8Array(8) }), trojanHead({ payload: new Uint8Array(8) })]) {
    for (let n = 0; n <= head.length; n++) {
      try { core.isHead(head.subarray(0, n)); core.relay(head.subarray(0, n)); } catch (e) { threw2++; }
    }
  }
  eq(threw2, 0, '两种协议首包按所有截断长度遍历：不抛异常');
  dbg('trunc done');

  const v2 = core.relay(buildVless({ ver: 2 }));
  observe('VLESS 首字节版本', v2 ? 'version=2 被接受（未校验版本字节）' : 'version=2 被拒');
  const emptyDom = core.relay(buildVless({ atyp: 2, addr: new Uint8Array(0), payload: new Uint8Array([1]) }));
  observe('VLESS 空域名（ATYP=2 长度 0）', emptyDom ? `解析成功，host=${JSON.stringify(emptyDom.host)}（空主机名进入建连阶段）` : '返回 null');
  const crlfDom = core.relay(buildVless({ atyp: 2, addr: enc.encode('a\r\nX: 1') }));
  observe('VLESS 域名含 CRLF', crlfDom ? `原样进入 host（长度 ${crlfDom.host.length}）` : '返回 null');
  dbg('before connectToTarget crlf');

  const stratGh = core.parseStrategy(new URLSearchParams('gh=http://1.2.3.4:8080')).value;
  stub.__clearCalls();
  let msg = '';
  try { await core.connectToTarget('evil.com\r\nX: 1', 443, 2, stratGh); } catch (e) { msg = String(e && e.message || e); }
  ok(/invalid target host/.test(msg), 'HTTP CONNECT 拒绝含 CRLF 的目标 host', msg);
  eq(stub.__calls().length, 0, '非法 host 在建立代理连接前即被拒绝');
  dbg('crlf done');

  stub.__setFlags({ throwOnWrite: true });
  stub.__setHandler(() => {});
  let wmsg = '';
  try { await core.connectToTarget('example.com', 443, 2, stratGh); } catch (e) { wmsg = String(e && e.message || e); }
  ok(!!wmsg, 'HTTP 隧道写请求失败会向上抛错', wmsg);
  ok(stub.__last() && stub.__last().closed === true, 'HTTP 隧道写请求失败后底层 socket 已关闭（无连接泄漏）');
  stub.__setFlags({ throwOnWrite: false });
  stub.__setHandler(null);
  dbg('leak test done');

  stub.__setHandler((opts, state, push) => {
    state.onWrite = () => {
      if (state.writes.length === 1) push(new Uint8Array([5, 0]));
      else push(new Uint8Array([5, 0, 0, 9, 0]));
    };
  });
  const stratS5 = core.parseStrategy(new URLSearchParams('g5=socks5://9.9.9.9:1080')).value;
  let s5msg = '';
  try { await core.connectToTarget('example.com', 443, 2, stratS5); } catch (e) { s5msg = String(e && e.message || e); }
  ok(/S5 bad reply/.test(s5msg), 'SOCKS5 非法 ATYP 应答报错拒绝', s5msg);
  ok(stub.__last().closed === true, 'SOCKS5 应答异常后底层 socket 已关闭');
  stub.__setHandler(null);
  dbg('s5 test done');

  const P = q => core.parseStrategy(new URLSearchParams(q));
  ok(P('ll=').value.profileKey === 'default', 'll 空值回落默认档');
  ok(!!P('s5=&socks5=1.2.3.4:1080').value.localSocks, 's5 为空、别名 socks5 有值时取别名');
  ok(!!P('unknown=1').value && !P('unknown=1').value.globalGW, '未知策略键被忽略（按默认直连解析）');
  const ipEnc = P('ip=' + encodeURIComponent(encodeURIComponent('[2001:db8::1]:8443')));
  ok(ipEnc.value && ipEnc.value.gwIP.address === '2001:db8::1' && ipEnc.value.gwIP.port === 8443, 'ip 参数双重编码后 IPv6 地址与端口正确');

  const tkUnknown = core.matchRoute('/api/v1/chat/' + makeTok('foo=bar&baz=1'));
  ok(tkUnknown && tkUnknown.token === true && tkUnknown.params === null, 'Token 解密后无已知策略键：按失败处理（params=null）');
  const tkMixed = core.matchRoute('/api/v1/chat/' + makeTok('foo=bar&ll=2'));
  ok(tkMixed && tkMixed.params && tkMixed.params.get('ll') === '2' && tkMixed.params.get('foo') === 'bar', 'Token 含未知键+已知键：解码成功，未知键保留');
  const incUpper = core.matchRoute('/api/v1/chat%3Fll=1');
  ok(incUpper && incUpper.params && incUpper.params.get('ll') === '1', '%3F 大写编码的内联查询串同样识别');
  const tkNoEq = core.matchRoute('/api/v1/chat/' + makeTok('ll0'));
  ok(tkNoEq && tkNoEq.token === true && tkNoEq.params === null, 'Token 明文缺少等号：判失败');
  const tkEmptyTail = core.matchRoute('/v2beta/');
  ok(tkEmptyTail && tkEmptyTail.token === true && tkEmptyTail.params === null, '/v2beta/ 空尾段判 token 失败（404）');
  dbg('section 1 done');
}

/* ══ 2. HTTP 层：门面接口、零外呼与鉴权 ════════════════════ */
G('2 HTTP 层 · 门面接口与零外呼');
dbg('enter section 2');
{
  let calls = 0;
  globalThis.fetch = async () => { calls++; return new Response('{"unexpected":true}', { status: 200 }); };
  const expA = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);
  const r1 = await index.fetch(req('/api/v1'), ENV);
  eq(r1.status, 200, '/api/v1 模型目录返回 200');
  ok((r1.headers.get('content-type') || '').includes('application/json'), '/api/v1 返回 JSON');
  ok((r1.headers.get('access-control-allow-origin') || '') === '*', '/api/v1 CORS 允许 *');
  ok((r1.headers.get('cache-control') || '').includes('max-age=60'), '/api/v1 缓存 60 秒');
  ok((r1.headers.get('x-robots-tag') || '').includes('noindex'), '/api/v1 带 noindex 防收录');
  const j1 = JSON.parse(await r1.text());
  const expB = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);
  ok(j1.object === 'list' && j1.service === 'superbuddy-api' && j1.docs === '/docs.html', '/api/v1 目录顶层字段正确');
  ok(Array.isArray(j1.data) && j1.data.length === 10, '/api/v1 目录包含 10 个模型条目');
  ok(['superbuddy-v5-pro', 'superbuddy-v5-seepultra', 'superbuddy-v5-flash', 'superbuddy-v5-mini',
      'superbuddy-motion-3', 'superbuddy-voice-3', 'superbuddy-sight-2', 'superbuddy-embed',
      'superbuddy-v4-open-141b', 'superbuddy-v4-open-9b'].every(id => j1.data.some(m => m.id === id)), '/api/v1 十款模型 id 齐全');
  ok(j1.data.find(m => m.id === 'superbuddy-v5-pro').compute.includes('Ascend 950') &&
     j1.data.find(m => m.id === 'superbuddy-v5-seepultra').compute.includes('Blackwell Ultra') &&
     j1.data.find(m => m.id === 'superbuddy-v5-mini').free === true, 'V5-Pro 昇腾 / SeepUltra Blackwell / Mini 免费定位字段正确');
  ok(j1.updated === expA || j1.updated === expB, '/api/v1 updated 为动态 UTC 日期减 2 天');

  const rHead = await index.fetch(req('/api/v1', { method: 'HEAD' }), ENV);
  eq(rHead.status, 200, '/api/v1 HEAD 200');
  eq(await rHead.text(), '', '/api/v1 HEAD 无响应体');

  const rh = await index.fetch(req('/api/v1', { method: 'OPTIONS' }), ENV);
  eq(rh.status, 204, '/api/v1 OPTIONS 204');
  ok((rh.headers.get('access-control-allow-origin') || '') === '*', '/api/v1 OPTIONS CORS 允许 *');
  ok(!!rh.headers.get('access-control-allow-methods') && !!rh.headers.get('access-control-allow-headers'), 'OPTIONS 预检含 Allow-Methods 与 Allow-Headers');

  const rPost = await index.fetch(req('/api/v1', { method: 'POST' }), ENV);
  eq(rPost.status, 405, '/api/v1 POST 返回 405');
  eq(rPost.headers.get('allow'), 'GET, HEAD', '/api/v1 405 带 Allow 头');

  const rs1 = await index.fetch(req('/api/v1/status'), ENV);
  eq(rs1.status, 200, '/api/v1/status 返回 200（未被 /api/ 404 兜底截走）');
  ok((rs1.headers.get('cache-control') || '') === 'no-store', '/api/v1/status no-store');
  const sj1 = JSON.parse(await rs1.text());
  ok(sj1.service === 'superbuddy-api' && sj1.regions === 8 && typeof sj1.uptime_90d_pct === 'number' && sj1.uptime_90d_pct >= 99.9 && sj1.uptime_90d_pct <= 100, '/api/v1/status uptime 与区域指标合理');
  ok(typeof sj1.requests_24h === 'number' && sj1.requests_24h > 1e6 && typeof sj1.latency_ms.p50 === 'number' && typeof sj1.latency_ms.p99 === 'number', '/api/v1/status 请求量与延迟字段合理');
  ok(Array.isArray(sj1.components) && sj1.components.length === 6 && sj1.components.every(c => c.status === 'operational'), '/api/v1/status 六个组件全部 operational');
  const hA = new Date().toISOString().slice(0, 13);
  const rs2 = await index.fetch(req('/api/v1/status'), ENV);
  const sj2 = JSON.parse(await rs2.text());
  const hB = new Date().toISOString().slice(0, 13);
  ok(hA !== hB || (sj1.requests_24h === sj2.requests_24h && sj1.uptime_90d_pct === sj2.uptime_90d_pct && sj1.latency_ms.p50 === sj2.latency_ms.p50), '同一 UTC 小时内状态指标确定性一致');

  const rsOpt = await index.fetch(req('/api/v1/status', { method: 'OPTIONS' }), ENV);
  eq(rsOpt.status, 204, '/api/v1/status OPTIONS 204');
  const rsPost = await index.fetch(req('/api/v1/status', { method: 'POST' }), ENV);
  eq(rsPost.status, 405, '/api/v1/status POST 405');
  const rsSlash = await index.fetch(req('/api/v1/status/'), ENV);
  eq(rsSlash.status, 200, '/api/v1/status/ 尾斜杠归一化 200');

  const rh2 = await index.fetch(req('/health'), ENV);
  eq(rh2.status, 200, '/health 200');
  const hj = await rh2.json();
  ok(hj.status === 'ok' && hj.service === 'superbuddy-api' && typeof hj.timestamp === 'string', '/health 返回 superbuddy-api 健康状态');

  const r401a = await index.fetch(req('/api/v1/chat'), ENV);
  eq(r401a.status, 401, '代理路径无 Authorization 返回 401');
  eq(r401a.headers.get('www-authenticate'), 'Bearer realm="superbuddy"', '401 WWW-Authenticate realm 为 superbuddy');
  eq((await r401a.json()).error.code, 'missing_api_key', '无 Authorization 报 missing_api_key');
  const r401b = await index.fetch(req('/api/v1/chat', { headers: { Authorization: 'Bearer wrong' } }), ENV);
  eq((await r401b.json()).error.code, 'invalid_api_key', '带无效 Authorization 报 invalid_api_key');
  const r401c = await index.fetch(req('/api/v1/chat', { method: 'POST', headers: { Authorization: 'Bearer demo', 'Content-Type': 'application/json' }, body: '{"model":"superbuddy-v5-mini"}' }), ENV);
  eq(r401c.status, 401, '真实 Worker 代理路径带 Key 的 HTTP POST 仍恒 401（无预览演示逻辑混入）');
  const rV2 = await index.fetch(req('/v2beta'), ENV);
  eq(rV2.status, 401, '/v2beta 普通 HTTP GET 同样 401');

  const rNf = await index.fetch(req('/api/v1/unknown'), ENV);
  eq(rNf.status, 404, '未知 /api/ 端点返回 404');
  eq((await rNf.json()).error.code, 'not_found', '未知端点 JSON 404 code 为 not_found');

  eq(calls, 0, '全部门面接口与 401/404 零外部网络请求');
  globalThis.fetch = realFetch;
}

G('2b HTTP 层 · 伪装与资源边界');
{
  const rHome = await index.fetch(req('/'), ENV);
  eq(rHome.status, 200, '首页 200');
  ok((await rHome.text()).includes('SuperBuddy'), '首页为门面站');
  {
    const pages = ['/', '/index.html', '/products.html', '/docs.html', '/pricing.html', '/status.html', '/help.html', '/about.html', '/privacy.html', '/terms.html'];
    let pagesOk = true, cleanOk = true, relOk = true;
    for (const p of pages) {
      const r = await index.fetch(req(p), ENV);
      const t = await r.text();
      if (r.status !== 200 || !t.includes('SuperBuddy')) pagesOk = false;
      if (/观澜|guanlan|frankfurter|2026104377|沪ICP备/i.test(t)) cleanOk = false;
      for (const m of t.matchAll(/(?:href|src)="([^"]+)"/g)) {
        const u = m[1];
        if (/^(https?:|mailto:|tel:|javascript:)/i.test(u) && !/^https:\/\/(t\.me\/tgds100|t\.me\/tgds_chat|github\.com\/tgds100\/SuperEdge)$/.test(u)) relOk = false;
      }
    }
    ok(pagesOk, '门面站十个页面全部 200 且含新品牌');
    ok(cleanOk, '门面站全部页面无观澜/guanlan/frankfurter/旧备案号残留');
    ok(relOk, '门面站链接全为相对路径或指定外链（无写死本站域名/mailto/tel）');
  }
  for (const p of ['/..%2f..%2fpackage.json', '/%2e%2e/%2e%2e/etc/passwd', '/css/..%2fcss/style.css']) {
    const r = await index.fetch(req(p), ENV);
    eq(r.status, 404, `编码穿越路径 ${p} 返回 404`);
  }
  const rHead = await index.fetch(req('/', { method: 'HEAD' }), ENV);
  eq(rHead.status, 200, 'HEAD / 200');
  const rPostHome = await index.fetch(req('/', { method: 'POST' }), ENV);
  observe('POST / 门面站返回状态', String(rPostHome.status));
  const rSlash = await index.fetch(req('/api/v1//'), ENV);
  eq(rSlash.status, 200, '/api/v1// 归一化为 /api/v1');
  const rChatSlash = await index.fetch(req('/api/v1/chat/'), ENV);
  eq(rChatSlash.status, 401, '/api/v1/chat/ 按代理路径回 401');
  const rPg = await index.fetch(req('/push/gateway/x', { method: 'POST' }), ENV);
  eq(rPg.status, 401, 'POST /push/gateway/x 同样按代理路径回 401');
  const rTel = await index.fetch(req('/telemetry/x'), ENV);
  eq(rTel.status, 404, '/telemetry/x 未知端点 404');
  ok((rTel.headers.get('content-type') || '').includes('application/json'), '/telemetry/x 404 为 JSON 而非 HTML');
  const rPanelPost = await index.fetch(req('/?panel=' + cred.panelKey, { method: 'POST' }), ENV);
  eq(rPanelPost.status, 405, '面板入口 POST 405');
}

G('2c 鉴权 · 会话 Cookie 与限流');
{
  const rSign = await index.fetch(req('/?panel=' + cred.panelKey), ENV);
  eq(rSign.status, 200, '正确暗号回登录页');
  ok((rSign.headers.get('x-frame-options') || '') === 'DENY', '登录页 X-Frame-Options: DENY');
  const good = await index.fetch(req('/auth', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin: cred.panelPin }),
  }), ENV);
  eq(good.status, 204, 'JSON 登录 204');
  const sc = good.headers.get('Set-Cookie') || '';
  ok(/sid=/.test(sc) && /HttpOnly/.test(sc) && /SameSite=Lax/.test(sc) && /Secure/.test(sc), 'HTTPS 登录 Cookie 含 Secure/HttpOnly/SameSite=Lax');
  const cookie = sc.split(';')[0];
  const panelR = await index.fetch(req('/?panel=' + cred.panelKey, { headers: { Cookie: cookie } }), ENV);
  eq(panelR.status, 200, '带会话进面板');
  const panelHtml = await panelR.text();
  ok(panelHtml.includes('id="ptype-group"') && panelHtml.includes(cred.id), '面板含工作区与 PANEL_DATA 凭据');
  ok((panelR.headers.get('x-frame-options') || '') === 'DENY' && (panelR.headers.get('cache-control') || '').includes('no-store'), '面板响应安全头齐全');

  const httpReq = new Request('http://node.example.com/auth', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin: cred.panelPin }),
  });
  const httpGood = await index.fetch(httpReq, ENV);
  const httpSc = httpGood.headers.get('Set-Cookie') || '';
  ok(httpGood.status === 204 && /sid=/.test(httpSc) && !/Secure/.test(httpSc), 'HTTP 请求登录 Cookie 不带 Secure');

  const mat = createHash('sha256').update('se-session|' + cred.id + '|' + cred.panelPin).digest();
  const sig = exp => createHmac('sha256', mat).update(String(exp)).digest('base64url');
  const now = Math.floor(Date.now() / 1000);
  const expiredToken = (now - 10) + '.' + sig(now - 10);
  const rExp = await index.fetch(req('/?panel=' + cred.panelKey, { headers: { Cookie: 'sid=' + expiredToken } }), ENV);
  ok((await rExp.text()).includes('name="pin"'), '过期签名 Token 被拒回登录页');
  const tampered = (now + 3600) + '.' + sig(now + 3600).slice(0, -2) + 'AA';
  const rTam = await index.fetch(req('/?panel=' + cred.panelKey, { headers: { Cookie: 'sid=' + tampered } }), ENV);
  ok((await rTam.text()).includes('name="pin"'), '篡改签名 Token 被拒回登录页');

  const lo = await index.fetch(req('/auth/logout', { method: 'POST' }), ENV);
  eq(lo.status, 204, '登出 204');
  ok((lo.headers.get('Set-Cookie') || '').includes('Max-Age=0'), '登出清 Cookie');
  const rAfter = await index.fetch(req('/?panel=' + cred.panelKey, { headers: { Cookie: cookie } }), ENV);
  observe('登出后复用旧 Cookie 仍可进面板（无状态会话不可吊销）', String(rAfter.status === 200));

  const idxRL = (await import(pathToFileURL(join(SIM, 'index.mjs')).href + '?rl')).default;
  let rlBad = 0;
  for (let i = 0; i < 10; i++) {
    const r = await idxRL.fetch(req('/auth', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '9.9.9.9' },
      body: JSON.stringify({ pin: 'wrong-pin-xxxx' }),
    }), ENV);
    if (r.status === 401) rlBad++;
  }
  eq(rlBad, 10, '同一来源 IP 前 10 次错误口令均 401');
  const r11 = await idxRL.fetch(req('/auth', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '9.9.9.9' },
    body: JSON.stringify({ pin: 'wrong-pin-xxxx' }),
  }), ENV);
  eq(r11.status, 429, '第 11 次失败触发 429');
  ok((r11.headers.get('retry-after') || '') === '600', '429 带 Retry-After: 600');
  const rBlockedGood = await idxRL.fetch(req('/auth', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '9.9.9.9' },
    body: JSON.stringify({ pin: cred.panelPin }),
  }), ENV);
  eq(rBlockedGood.status, 429, '限流窗口内即使口令正确仍 429');
  const rOtherIp = await idxRL.fetch(req('/auth', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '8.8.8.8' },
    body: JSON.stringify({ pin: cred.panelPin }),
  }), ENV);
  eq(rOtherIp.status, 204, '其他来源 IP 不受限流影响');
}

/* ══ 3. WebSocket 会话与资源上限 ══════════════════════════ */
G('3 WebSocket · 会话上限/回收/ED/帧类型');
{
  const clients = [];
  let allOk = true;
  for (let i = 0; i < 32; i++) {
    const r = await index.fetch(wsReq('/api/v1/chat'), ENV);
    if (r.status !== 101) { allOk = false; break; }
    clients.push(r.webSocket);
  }
  ok(allOk, '连续建立 32 条会话均 101');
  const r33 = await index.fetch(wsReq('/api/v1/chat'), ENV);
  eq(r33.status, 404, '第 33 条会话超限回 404（伪装）');
  clients[0].close();
  await sleep(20);
  const rAgain = await index.fetch(wsReq('/api/v1/chat'), ENV);
  eq(rAgain.status, 101, '关闭一条后名额释放，新握手恢复 101');
  const extraClient = rAgain.webSocket;
  for (const c of clients) { try { c.close(); } catch {} }
  try { extraClient.close(); } catch {}
  await sleep(40);

  let gOk = 0, gClosed = 0;
  for (let i = 0; i < 35; i++) {
    const r = await index.fetch(wsReq('/api/v1/chat'), ENV);
    if (r.status !== 101) break;
    gOk++;
    const c = r.webSocket;
    let closed = false;
    c.addEventListener('close', () => { closed = true; });
    c.send(new Uint8Array([9, 9, 9]));
    if (await waitFor(() => closed, 300)) gClosed++;
  }
  eq(gOk, 35, '35 次非法首包握手全部 101（会话计数无泄漏）');
  eq(gClosed, 35, '非法首包后连接均被服务端关闭');

  const rV = await index.fetch(wsReq('/api/v1/chat?ll=0'), ENV);
  eq(rV.status, 101, 'VLESS 回显握手 101');
  const cv = rV.webSocket, gotV = [];
  cv.addEventListener('message', e => gotV.push(e.data));
  cv.send(buildVless({ port: 443, addr: new Uint8Array([1, 2, 3, 4]), payload: enc.encode('audit-echo') }));
  ok(await waitFor(() => gotV.length >= 2), 'VLESS 收到响应头与回显');
  if (gotV.length >= 2) {
    eq(Buffer.from(gotV[0]).toString('hex'), '0000', 'VLESS 响应头 00 00');
    eq(Buffer.from(gotV[1]).toString(), 'audit-echo', 'VLESS 回显内容');
  }
  cv.close();

  const rT = await index.fetch(wsReq('/push/gateway'), ENV);
  eq(rT.status, 101, 'Trojan 回显握手 101');
  const ct = rT.webSocket, gotT = [];
  ct.addEventListener('message', e => gotT.push(e.data));
  ct.send(trojanHead({ atyp: 1, addr: new Uint8Array([5, 6, 7, 8]), port: 443, payload: enc.encode('audit-trojan') }));
  ok(await waitFor(() => gotT.length >= 1), 'Trojan 收到回显');
  if (gotT.length >= 1) {
    eq(Buffer.from(gotT[0]).toString(), 'audit-trojan', 'Trojan 回显内容');
    eq(gotT.length, 1, 'Trojan 不发送响应头');
  }
  ct.close();

  const big = new Uint8Array(9000);
  big.set(buildVless({ payload: new Uint8Array(0) }));
  const rED = await index.fetch(wsReq('/telemetry/ingest', { 'Sec-WebSocket-Protocol': b64url(big) }), ENV);
  eq(rED.status, 101, '超长 Early Data 头握手仍 101');
  const ced = rED.webSocket, gotED = [];
  ced.addEventListener('message', e => gotED.push(e.data));
  await sleep(60);
  eq(gotED.length, 0, '超过 maxED 的 Sec-WebSocket-Protocol 被忽略（未当首包处理）');
  ced.send(buildVless({ payload: enc.encode('after-ed') }));
  ok(await waitFor(() => gotED.length >= 2), '超长 ED 被忽略后正常首包仍可建立隧道');
  if (gotED.length >= 2) eq(Buffer.from(gotED[1]).toString(), 'after-ed', '忽略超长 ED 后回显正常');
  ced.close();

  const rTxt = await index.fetch(wsReq('/v2beta'), ENV);
  const ctx = rTxt.webSocket;
  const gotTxt = [];
  ctx.addEventListener('message', e => gotTxt.push(e.data));
  let sendThrew = false;
  try { ctx.send('hello'); } catch (e) { sendThrew = true; }
  await sleep(60);
  ok(!sendThrew && ctx.readyState === 1, '文本帧被忽略且不抛异常，连接保持打开等待二进制帧');
  ctx.send(buildVless({ payload: enc.encode('after-text') }));
  ok(await waitFor(() => gotTxt.length >= 2), '文本帧之后改发二进制首包仍能正常建连');
  if (gotTxt.length >= 2) eq(Buffer.from(gotTxt[1]).toString(), 'after-text', '文本帧后的二进制回显正常');
  ctx.close();
}

/* ══ 3b. 背压（小阈值副本）═════════════════════════════════ */
G('3b 背压 · 停滞与硬断链（小阈值副本）');
{
  buildTree(SIM2, {
    config: s => s
      .replace('dnStall: 30000,', 'dnStall: 120,')
      .replace('dnPoll: 4,', 'dnPoll: 2,')
      .replace('dnPollMax: 20,', 'dnPollMax: 8,')
      .replace('dnHigh: 6 * 1024 * 1024,', 'dnHigh: 20000,')
      .replace('dnLow: 1.5 * 1024 * 1024,', 'dnLow: 5000,'),
  });
  const bp = (await import(pathToFileURL(join(SIM2, 'index.mjs')).href)).default;
  globalThis.__wsStuck = true;
  const run = async (payloadLen, budgetMs) => {
    const r = await bp.fetch(new Request('https://example.workers.dev/api/v1/chat?ll=0', { headers: { Upgrade: 'websocket' } }), {});
    if (r.status !== 101) return { status: r.status };
    const c = r.webSocket;
    let closed = false, closedAt = 0;
    const t0 = Date.now();
    c.addEventListener('close', () => { closed = true; closedAt = Date.now(); });
    c.send(buildVless({ payload: new Uint8Array(payloadLen).fill(65) }));
    const okClosed = await waitFor(() => closed, budgetMs);
    return { status: 101, closed: okClosed, ms: (closedAt || Date.now()) - t0 };
  };
  const s1 = await run(33000, 1200);
  ok(s1.closed === true, '待发数据超高压水线但未过硬水位：超过 dnStall(120ms) 断链', JSON.stringify(s1));
  observe('背压停滞断链耗时', s1.ms + 'ms');
  const s2 = await run(50000, 500);
  ok(s2.closed === true, '待发数据超过硬水位：立即断链', JSON.stringify(s2));
  observe('硬水位断链耗时', s2.ms + 'ms');
  globalThis.__wsStuck = false;
  await sleep(40);
}

/* ══ 4. 打包器一致性（全部在副本内操作）═══════════════════ */
G('4 打包器 · 产物一致性与随机凭据');
{
  rmSync(COPY, { recursive: true, force: true });
  copyDir(join(ROOT, 'src'), join(COPY, 'src'));
  copyDir(join(ROOT, 'build'), join(COPY, 'build'));
  const b1 = spawnSync(process.execPath, ['build/bundle.mjs'], { cwd: COPY, encoding: 'utf8' });
  ok(b1.status === 0, '副本中重新打包成功', ((b1.stderr || '') + (b1.stdout || '')).slice(-500));
  const out1 = readFileSync(join(COPY, '_worker.js'), 'utf8');
  const cred1 = JSON.parse(readFileSync(join(COPY, 'build', 'credentials.json'), 'utf8'));
  ok(!out1.includes('__SE_'), '副本产物无 __SE_ 占位符残留');
  ok(out1.includes('id: \'' + cred1.id + '\'') && out1.includes('pass: \'' + cred1.pass + '\''), '副本产物注入凭据与副本 credentials.json 一致');
  eq(out1.split('\n').filter(l => /^\s*(\/\/|\/\*|\*\/)/.test(l)).length, 0, '副本产物注释行 0');
  ok((b1.stdout || '').includes('语法检查  通过'), '打包器末尾语法自检通过');
  observe('打包输出摘要', (b1.stdout || '').split('\n').filter(l => /版本|模块|静态资源|产物|注释行|语法检查/.test(l)).join(' | ').replace(/\s+/g, ' '));

  const swap = (text, from, to) => {
    let s = text;
    for (const k of ['id', 'pass', 'panelKey', 'panelPin']) s = s.split(from[k]).join(to[k]);
    return s;
  };
  const cur = readFileSync(join(ROOT, '_worker.js'), 'utf8');
  const curNorm = swap(cur, cred, cred1);
  let diffHint = '';
  if (curNorm !== out1) {
    let i = 0;
    while (i < curNorm.length && i < out1.length && curNorm[i] === out1[i]) i++;
    diffHint = `首个差异位置 ${i}：当前=${JSON.stringify(curNorm.slice(Math.max(0, i - 30), i + 60))} 新=${JSON.stringify(out1.slice(Math.max(0, i - 30), i + 60))}`;
  }
  ok(curNorm === out1, '当前 _worker.js 与用当前 src 重新打包的结果一致', diffHint);

  const b2 = spawnSync(process.execPath, ['build/bundle.mjs'], { cwd: COPY, encoding: 'utf8' });
  ok(b2.status === 0, '副本第二次打包成功');
  const out2 = readFileSync(join(COPY, '_worker.js'), 'utf8');
  const cred2 = JSON.parse(readFileSync(join(COPY, 'build', 'credentials.json'), 'utf8'));
  const isUuid = s => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(s);
  const tokenOk = s => typeof s === 'string' && s.length === 16 && /^[A-Za-z0-9]+$/.test(s) && !/[iIl1o0O]/.test(s);
  ok(['id', 'pass', 'panelKey', 'panelPin'].every(k => cred2[k] !== cred1[k]), '连续两次打包四项凭据全部轮换（与源码示例值无关）');
  ok(isUuid(cred1.id) && ['pass', 'panelKey', 'panelPin'].every(k => tokenOk(cred1[k])), '随机凭据格式：id 标准 36 位 UUID，三项口令 16 位且剔除 i I l 1 o 0 O');
  ok(swap(out1, cred1, cred2) === out2, '除凭据外两次打包产物逐字节一致（构建确定性）');

  /* 占位符模式（随机轮换）单独在占位符副本中验证 */
  rmSync(FIX, { recursive: true, force: true });
  copyDir(join(ROOT, 'src'), join(FIX, 'src'));
  copyDir(join(ROOT, 'build'), join(FIX, 'build'));
  writeFileSync(join(FIX, 'src', 'config.js'), toPlaceholderCfg(readFileSync(join(FIX, 'src', 'config.js'), 'utf8')), 'utf8');
  const bR1 = spawnSync(process.execPath, ['build/bundle.mjs'], { cwd: FIX, encoding: 'utf8' });
  const outR1 = readFileSync(join(FIX, '_worker.js'), 'utf8');
  const credR1 = JSON.parse(readFileSync(join(FIX, 'build', 'credentials.json'), 'utf8'));
  const bR2 = spawnSync(process.execPath, ['build/bundle.mjs'], { cwd: FIX, encoding: 'utf8' });
  const outR2 = readFileSync(join(FIX, '_worker.js'), 'utf8');
  const credR2 = JSON.parse(readFileSync(join(FIX, 'build', 'credentials.json'), 'utf8'));
  ok(bR1.status === 0 && bR2.status === 0, '占位符模式连续两次打包成功');
  ok(['id', 'pass', 'panelKey', 'panelPin'].every(k => credR2[k] !== credR1[k]), '占位符模式连续两次打包四项凭据全部轮换');
  ok(swap(outR1, credR1, credR2) === outR2, '占位符模式除凭据外两次打包逐字节一致');

  rmSync(FIX, { recursive: true, force: true });
  copyDir(join(ROOT, 'src'), join(FIX, 'src'));
  copyDir(join(ROOT, 'build'), join(FIX, 'build'));
  let cfgSrc = readFileSync(join(FIX, 'src', 'config.js'), 'utf8');
  const fixed = { id: '11111111-1111-4111-8111-111111111111', pass: 'FixedPass12345', panelKey: 'FixedPanelKey99', panelPin: 'FixedPanelPin99' };
  cfgSrc = applyCfgCred(cfgSrc, fixed);
  writeFileSync(join(FIX, 'src', 'config.js'), cfgSrc, 'utf8');
  const bf = spawnSync(process.execPath, ['build/bundle.mjs'], { cwd: FIX, encoding: 'utf8' });
  ok(bf.status === 0, '源码写入字面量示例凭据时副本打包成功');
  const outFix = readFileSync(join(FIX, '_worker.js'), 'utf8');
  const credFix = JSON.parse(readFileSync(join(FIX, 'build', 'credentials.json'), 'utf8'));
  ok(['id', 'pass', 'panelKey', 'panelPin'].every(k => credFix[k] !== fixed[k]) && !outFix.includes(fixed.id) && !outFix.includes(fixed.pass) && !outFix.includes(fixed.panelKey) && !outFix.includes(fixed.panelPin), '源码字面量仅作示例：四项全被随机凭据覆盖，源码值未进入产物');
  ok(outFix.includes("id: '" + credFix.id + "'") && outFix.includes("pass: '" + credFix.pass + "'") && outFix.includes("panelKey: '" + credFix.panelKey + "'") && outFix.includes("panelPin: '" + credFix.panelPin + "'"), '字面量源码模式下产物注入值与 credentials.json 完全一致');
  ok((bf.stdout || '').includes('已随机生成并写入') && !outFix.includes('__SE_'), '字面量源码模式摘要提示已随机生成，产物无占位符残留');
  ok(isUuid(credFix.id) && ['pass', 'panelKey', 'panelPin'].every(k => tokenOk(credFix[k])), '字面量源码模式生成的凭据同样满足 UUID 与 55 字符集规则');
  ok(swap(out1, cred1, credFix) === outFix, '无论源码示例值是什么，除凭据外产物逐字节一致（示例值不影响构建）');
}

/* ══ 4b. 面板模板注入与配置校验缺口 ══════════════════════ */
G('4b 面板模板 · 配置注入转义与配置校验');
{
  const evilCred = {
    id: '22222222-2222-4222-8222-222222222222',
    pass: 'Abcd1234</script><script>window.__pwn=1</script>',
    panelKey: 'EvilPanelKey9999', panelPin: 'EvilPanelPin9999',
  };
  buildTree(SIMX, { cred: evilCred });
  const xmod = await import(pathToFileURL(join(SIMX, 'panel-render.mjs')).href);
  const xhtml = xmod.renderPanel();
  const scriptCount = (xhtml.match(/<script\b/g) || []).length;
  eq(scriptCount, 3, '含 </script> 的口令渲染面板后 script 段数仍为 3（标签未被闭合）');
  ok(!xhtml.includes('<script>window.__pwn') && !xhtml.includes('</script><script>window.__pwn'), '面板 HTML 不含可执行的注入脚本标签');
  const dm = xhtml.match(/var PANEL_DATA = (.*);<\/script>/);
  let dp = null; try { dp = JSON.parse(dm[1]); } catch {}
  ok(!!dp && dp.trojanPass === evilCred.pass, 'PANEL_DATA 转义后 JSON 可正常解析且口令原值不丢失');
  ok(xhtml.includes('\\u003c/script>'), 'PANEL_DATA 中的 < 已转义为 \\u003c');

  const badPathErr = async (dir, badPath) => {
    buildTree(dir, {
      cred: evilCred,
      config: s => s.replace(/pathPrefix:\s*\[[\s\S]*?\],/, `pathPrefix: [\n    '/api/v1/chat',\n    '${badPath}',\n  ],`),
    });
    try { await import(pathToFileURL(join(dir, 'config.mjs')).href); return ''; } catch (e) { return String(e && e.message || e); }
  };
  const errSpace = await badPathErr(SIMX2, '/has space');
  ok(/pathPrefix/.test(errSpace), 'assertCfg 拒绝含空格的 pathPrefix', errSpace || '未抛错');
  const errTag = await badPathErr(SIMX3, '/x</script><script>window.__pwn=2</script>');
  ok(/pathPrefix/.test(errTag), 'assertCfg 拒绝含 HTML 特殊字符的 pathPrefix', errTag || '未抛错');
}

/* ══ 5. 产物运行时端到端 ══════════════════════════════════ */
G('5 产物运行时 · 端到端冒烟');
{
  const prodSrc = readFileSync(join(ROOT, '_worker.js'), 'utf8').replace(/from 'cloudflare:sockets'/g, "from './sockets.mjs'");
  writeFileSync(join(SIM, 'worker.mjs'), prodSrc, 'utf8');
  stub.__setHandler(null);
  stub.__resetFlags();
  stub.__clearCalls();
  const w = (await import(pathToFileURL(join(SIM, 'worker.mjs')).href)).default;

  const rh = await w.fetch(new Request('https://x/'), {}, undefined);
  eq(rh.status, 200, '产物首页 200');
  ok((await rh.text()).includes('SuperBuddy'), '产物首页为门面站');
  const r404 = await w.fetch(new Request('https://x/nope'), {}, undefined);
  eq(r404.status, 404, '产物未知路径 404');
  ok((await r404.text()).includes('<base href="/">'), '产物 404 注入 base href');

  let apiCalls = 0;
  const prevFetch = globalThis.fetch;
  globalThis.fetch = async () => { apiCalls++; return new Response('{"mock":"artifact"}', { status: 200 }); };
  const ra = await w.fetch(new Request('https://x/api/v1'), {}, undefined);
  const raJ = ra.status === 200 ? JSON.parse(await ra.text()) : {};
  ok(ra.status === 200 && raJ.object === 'list' && Array.isArray(raJ.data) && raJ.data.length === 10, '产物 /api/v1 返回模型目录');
  const rs = await w.fetch(new Request('https://x/api/v1/status'), {}, undefined);
  const rsJ = rs.status === 200 ? JSON.parse(await rs.text()) : {};
  ok(rs.status === 200 && rsJ.service === 'superbuddy-api' && Array.isArray(rsJ.components), '产物 /api/v1/status 返回平台状态');
  const rhealth = await w.fetch(new Request('https://x/health'), {}, undefined);
  ok(rhealth.status === 200 && (await rhealth.json()).service === 'superbuddy-api', '产物 /health service 为 superbuddy-api');
  const r401p = await w.fetch(new Request('https://x/api/v1/chat'), {}, undefined);
  ok(r401p.status === 401 && r401p.headers.get('www-authenticate') === 'Bearer realm="superbuddy"' && (await r401p.json()).error.code === 'missing_api_key', '产物代理路径普通 HTTP 401 带 superbuddy realm');
  const rSiteClean = await w.fetch(new Request('https://x/docs.html'), {}, undefined);
  ok(rSiteClean.status === 200 && !(await rSiteClean.text()).includes('观澜'), '产物内嵌文档页为新版且无旧品牌残留');
  eq(apiCalls, 0, '产物门面接口全程零外部网络请求');
  globalThis.fetch = prevFetch;

  const signin = await w.fetch(new Request('https://x/?panel=' + cred.panelKey), {}, undefined);
  const signinHtml = await signin.text();
  eq(signin.status, 200, '产物正确暗号回登录页');
  ok(signinHtml.includes('name="pin"') && signinHtml.includes('SuperEdge Pro 节点配置系统'), '产物登录页内容正确');
  const wrong = await w.fetch(new Request('https://x/?panel=' + cred.panelKey + 'x'), {}, undefined);
  ok((await wrong.text()).includes('SuperBuddy'), '产物错误暗号回门面首页');

  const login = await w.fetch(new Request('https://x/auth', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '7.7.7.7' },
    body: JSON.stringify({ pin: cred.panelPin }),
  }), {}, undefined);
  eq(login.status, 204, '产物登录 204');
  const ck = (login.headers.get('Set-Cookie') || '').split(';')[0];
  const pr = await w.fetch(new Request('https://x/?panel=' + cred.panelKey, { headers: { Cookie: ck } }), {}, undefined);
  const phtml = await pr.text();
  eq(pr.status, 200, '产物面板 200');
  const prodVer = (readFileSync(join(ROOT, '_worker.js'), 'utf8').match(/const __APP_VERSION = '([^']+)'/) || [])[1];
  ok(!!prodVer && phtml.includes('"version":"' + prodVer + '"') && phtml.includes(cred.id), '产物面板含 PANEL_DATA 版本与节点标识');
  ok(phtml.includes('https://qr.tgds.eu.org/api/qrcode') && phtml.includes('function checkFormRepresentable'), '产物内嵌面板脚本完整（二维码接口、Token 工具逻辑均在）');
  ok(!phtml.includes('__SE_') && !phtml.includes('__PANEL'), '产物面板无占位符残留');

  const rw = await w.fetch(new Request('https://x/api/v1/chat', { headers: { Upgrade: 'websocket' } }), {}, undefined);
  eq(rw.status, 101, '产物 WS 握手 101');
  const cw = rw.webSocket, got = [];
  cw.addEventListener('message', e => got.push(e.data));
  cw.send(buildVless({ payload: enc.encode('artifact-echo') }));
  ok(await waitFor(() => got.length >= 2, 1500), '产物隧道回显走通');
  if (got.length >= 2) eq(Buffer.from(got[1]).toString(), 'artifact-echo', '产物 VLESS 回显内容');
  cw.close();

  const goodTok = makeTok('ll=1');
  const rt = await w.fetch(new Request('https://x/v2beta/' + goodTok + '?ed=2560', { headers: { Upgrade: 'websocket' } }), {}, undefined);
  eq(rt.status, 101, '产物 Path Token 握手 101');
  try { rt.webSocket.close(); } catch {}
  const badTok = goodTok.slice(0, -2) + (goodTok.endsWith('zz') ? 'yy' : 'zz');
  const rb = await w.fetch(new Request('https://x/v2beta/' + badTok, { headers: { Upgrade: 'websocket' } }), {}, undefined);
  eq(rb.status, 404, '产物坏 Token 握手 404');
  globalThis.fetch = prevFetch;
}

/* ══ 清理临时树 & 汇总 ═════════════════════════════════════ */
for (const d of [SIM, SIM2, SIMX, SIMX2, SIMX3, COPY, FIX]) { try { rmSync(d, { recursive: true, force: true }); } catch {} }

console.log('\n=== 审计通过断言 ' + pass + ' 项 ===');
if (obs.length) {
  console.log('\n--- 观察记录 ---');
  for (const o of obs) console.log('  · ' + o);
}
if (findings.length) {
  console.log('\n--- 确认的风险/缺陷（' + findings.length + ' 项）---');
  for (const f of findings) console.log('  ! ' + f);
}
if (fails.length) {
  console.log('\n=== 断言失败 ' + fails.length + ' 项 ===');
  for (const f of fails) console.log('  ✗ ' + f);
  process.exit(1);
}
console.log('\n断言全部通过；风险/缺陷与观察项见上。');

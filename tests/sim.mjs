/**
 * SuperEdge Pro · 回归模拟器（在项目根目录运行：node tests/sim.mjs）
 *
 * 用法：node scripts/sim.mjs
 *
 * 做法：把 src/ 下的模块改写成一个可在 Node 里直接 import 的临时模块树，
 * 用假的 cloudflare:sockets（回显 socket）与假的 WebSocketPair 顶替平台 API，
 * 然后对内核、HTTP 层、WebSocket 握手与隧道回显逐项断言。
 *
 * 覆盖不到的只有真实部署环境的行为：边缘 TLS、WS 升级握手、真实网络背压、
 * 平台并发出站限制。那部分必须部署后用客户端实测。
 */

import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';

const SELF = dirname(fileURLToPath(import.meta.url));
const ROOT = join(SELF, '..');
const SRC = join(ROOT, 'src');
const SIM = join(SELF, '.sim');

/* ══ 准备临时模块树 ═════════════════════════════════════════ */

rmSync(SIM, { recursive: true, force: true });
mkdirSync(SIM, { recursive: true });

const cred = JSON.parse(readFileSync(join(ROOT, 'build', 'credentials.json'), 'utf8'));

const rewrite = (name, extra) => {
  let s = readFileSync(join(SRC, name), 'utf8');
  s = s.replace(/from '\.\/([A-Za-z0-9_-]+)\.js'/g, "from './$1.mjs'");
  s = s.replace(/from 'cloudflare:sockets'/g, "from './sockets.mjs'");
  if (extra) s = extra(s);
  writeFileSync(join(SIM, name.replace(/\.js$/, '.mjs')), s, 'utf8');
};

rewrite('config.js', s => {
  const map = { id: cred.id, pass: cred.pass, panelKey: cred.panelKey, panelPin: cred.panelPin };
  for (const k of Object.keys(map)) {
    s = s.replace(new RegExp(`(\\b${k}\\s*:\\s*)'[^']*'`), (m, p1) => `${p1}'${map[k]}'`);
  }
  return s;
});
rewrite('core.js');
rewrite('session.js');
rewrite('panel-render.js');
rewrite('index.js');

/* 回显 socket：写进去什么，读出来就是什么。用来验证双向泵是否接通。
 * 另提供脚本桩钩子：__setHandler 非空时，由 handler(opts, state, push, finish)
 * 定制服务端应答（如分片返回、指定 secureTransport 断言），测完须恢复为 null。 */
writeFileSync(join(SIM, 'sockets.mjs'), `
let connectCount = 0;
let handler = null;
let lastState = null;
const calls = [];
export const getConnectCount = () => connectCount;
export const __setHandler = fn => { handler = fn; lastState = null; };
export const __last = () => lastState;
export const __calls = () => calls;
export const __clearCalls = () => { calls.length = 0; };

const makeEchoSocket = () => {
  let ctrl = null;
  let closed = false;
  const readable = new ReadableStream({ type: 'bytes', start(c) { ctrl = c; } });
  const writable = new WritableStream({
    write(chunk) {
      if (closed) return;
      const u8 = chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk);
      try { ctrl.enqueue(u8.slice()); } catch {}
    },
  });
  return {
    readable,
    writable,
    opened: Promise.resolve(),
    close() {
      if (closed) return;
      closed = true;
      try { ctrl.close(); } catch {}
    },
  };
};

const makeScriptedSocket = opts => {
  let ctrl = null, closed = false;
  const state = { opts, writes: [], closed: false, onWrite: null };
  const readable = new ReadableStream({ type: 'bytes', start(c) { ctrl = c; } });
  const push = u8 => {
    if (closed || !ctrl) return;
    try { ctrl.enqueue(u8 instanceof Uint8Array ? u8 : new Uint8Array(u8)); } catch {}
  };
  const finish = () => {
    if (closed) return;
    closed = true;
    state.closed = true;
    try { ctrl.close(); } catch {}
  };
  const writable = new WritableStream({
    write(chunk) {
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
  connectCount++;
  const o = opts || {};
  calls.push(o);
  if (handler) {
    const s = makeScriptedSocket(o);
    lastState = s.state;
    return s.sock;
  }
  return makeEchoSocket();
};
`, 'utf8');

/* 假 WebSocketPair：两端互相转发，测试从 client 侧注入与读取。
 * 真实客户端会缓冲「监听器挂上之前收到的帧」，这里照做：
 * 否则 Early Data 场景下，同步发出的 VLESS 响应头会在测试挂监听器前就丢掉。 */
globalThis.WebSocketPair = function () {
  const mk = () => ({
    readyState: 0,
    bufferedAmount: 0,
    binaryType: 'arraybuffer',
    _ls: { message: [], close: [], error: [] },
    _pending: [],
    _partner: null,
    accept() { this.readyState = 1; if (this._partner) this._partner.readyState = 1; },
    addEventListener(t, fn) {
      (this._ls[t] ||= []).push(fn);
      if (t === 'message' && this._pending.length) {
        const q = this._pending.splice(0);
        for (const ev of q) fn(ev);
      }
    },
    send(d) {
      if (this.readyState !== 1) throw new Error('ws not open');
      this._partner._emit('message', { data: d });
    },
    close() {
      if (this.readyState === 3) return;
      this.readyState = 3;
      this._emit('close', {});
      this._partner.close();
    },
    _emit(t, ev) {
      const ls = this._ls[t] || [];
      if (!ls.length && t === 'message') { this._pending.push(ev); return; }
      for (const fn of ls) fn(ev);
    },
  });
  const a = mk(), b = mk();
  a._partner = b; b._partner = a;
  return { 0: a, 1: b };
};

/* Node 的 Response 拒绝 101（那是 Workers 升级握手专用的状态码），
 * 这里用一层替身把它放行，并把 webSocket 挂到实例上。
 * 只影响模拟器，不影响产物。 */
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

/* 面板资源与门面站：与打包器同样方式内嵌。 */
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
for (const k of walk(join(SRC, 'panel-ui'))) panelMap[k] = readFileSync(join(SRC, 'panel-ui', k.slice(1)), 'utf8');
globalThis.__PANEL = panelMap;

const siteMap = {};
for (const k of walk(join(SRC, 'site'))) siteMap[k] = readFileSync(join(SRC, 'site', k.slice(1)), 'utf8');

const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8' };

const ASSETS = {
  async fetch(req) {
    const url = new URL(req.url);
    let p = url.pathname;
    try { p = decodeURIComponent(p); } catch {}
    if (p === '/' || p === '') p = '/index.html';
    else if (p.endsWith('/')) p += 'index.html';
    const body = siteMap[p];
    if (body === undefined) return this.notFound();
    const dot = p.lastIndexOf('.');
    const ext = dot >= 0 ? p.slice(dot).toLowerCase() : '';
    return new Response(body, {
      status: 200,
      headers: { 'Content-Type': MIME[ext] || 'application/octet-stream' },
    });
  },
  notFound() {
    const html = siteMap['/404.html'];
    return new Response(html.replace(/<head([^>]*)>/i, '<head$1><base href="/">'), {
      status: 404,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
  },
};

const ENV = { ASSETS };

/* ══ 载入模块 ═══════════════════════════════════════════════ */

const core = await import(pathToFileURL(join(SIM, 'core.mjs')).href);
const panelMod = await import(pathToFileURL(join(SIM, 'panel-render.mjs')).href);
const sockStub = await import(pathToFileURL(join(SIM, 'sockets.mjs')).href);
const index = (await import(pathToFileURL(join(SIM, 'index.mjs')).href)).default;

/* ══ 断言框架 ═══════════════════════════════════════════════ */

let pass = 0;
const fails = [];
let group = '';

const G = name => { group = name; };
const ok = (cond, label, detail) => {
  if (cond) { pass++; return; }
  fails.push(`[${group}] ${label}${detail ? ' —— ' + detail : ''}`);
};
const eq = (a, b, label) => ok(a === b, label, `期望 ${JSON.stringify(b)}，实际 ${JSON.stringify(a)}`);

const enc = new TextEncoder();
const hex = u8 => Array.from(u8).map(b => b.toString(16).padStart(2, '0')).join('');

const uuidBytes = (() => {
  const out = new Uint8Array(16);
  let p = 0;
  for (let i = 0; i < 16; i++) {
    let c = cred.id.charCodeAt(p++);
    if (c === 45) c = cred.id.charCodeAt(p++);
    const h = (c > 64 ? c + 9 : c) & 0xF;
    c = cred.id.charCodeAt(p++);
    if (c === 45) c = cred.id.charCodeAt(p++);
    out[i] = (h << 4) | ((c > 64 ? c + 9 : c) & 0xF);
  }
  return out;
})();

/* 纯 JS SHA-224，仅用于构造 Trojan 首包（与内核实现互相独立验证） */
const sha224ref = (() => {
  const K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
  const r = (n, b) => ((n >>> b) | (n << (32 - b))) >>> 0;
  return s => {
    s = unescape(encodeURIComponent(s));
    const l = s.length * 8;
    s += String.fromCharCode(0x80);
    while ((s.length * 8) % 512 !== 448) s += String.fromCharCode(0);
    const h = [0xc1059ed8, 0x367cd507, 0x3070dd17, 0xf70e5939, 0xffc00b31, 0x68581511, 0x64f98fa7, 0xbefa4fa4];
    const hi = Math.floor(l / 0x100000000), lo = l & 0xFFFFFFFF;
    s += String.fromCharCode((hi >>> 24) & 255, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255,
      (lo >>> 24) & 255, (lo >>> 16) & 255, (lo >>> 8) & 255, lo & 255);
    const w = [];
    for (let i = 0; i < s.length; i += 4) {
      w.push((s.charCodeAt(i) << 24) | (s.charCodeAt(i + 1) << 16) | (s.charCodeAt(i + 2) << 8) | s.charCodeAt(i + 3));
    }
    for (let i = 0; i < w.length; i += 16) {
      const x = new Array(64).fill(0);
      for (let j = 0; j < 16; j++) x[j] = w[i + j];
      for (let j = 16; j < 64; j++) {
        const s0 = r(x[j - 15], 7) ^ r(x[j - 15], 18) ^ (x[j - 15] >>> 3);
        const s1 = r(x[j - 2], 17) ^ r(x[j - 2], 19) ^ (x[j - 2] >>> 10);
        x[j] = (x[j - 16] + s0 + x[j - 7] + s1) >>> 0;
      }
      let [a, b, c, d, e, f, g, h0] = h;
      for (let j = 0; j < 64; j++) {
        const S1 = r(e, 6) ^ r(e, 11) ^ r(e, 25);
        const ch = (e & f) ^ (~e & g);
        const t1 = (h0 + S1 + ch + K[j] + x[j]) >>> 0;
        const S0 = r(a, 2) ^ r(a, 13) ^ r(a, 22);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + maj) >>> 0;
        h0 = g; g = f; f = e; e = (d + t1) >>> 0;
        d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + b) >>> 0; h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0;
      h[4] = (h[4] + e) >>> 0; h[5] = (h[5] + f) >>> 0; h[6] = (h[6] + g) >>> 0; h[7] = (h[7] + h0) >>> 0;
    }
    let out = '';
    for (let i = 0; i < 7; i++) for (let j = 24; j >= 0; j -= 8) out += ((h[i] >>> j) & 255).toString(16).padStart(2, '0');
    return out;
  };
})();

const passHash = enc.encode(sha224ref(cred.pass));

const vlessHead = (atyp, addrBytes, port, payload) => {
  const head = [0, ...uuidBytes, 0, 1, (port >> 8) & 255, port & 255, atyp];
  const out = new Uint8Array(head.length + addrBytes.length + payload.length);
  out.set(head, 0);
  out.set(addrBytes, head.length);
  out.set(payload, head.length + addrBytes.length);
  return out;
};

const trojanHead = (atyp, addrBytes, port, payload) => {
  const head = [...passHash, 0x0d, 0x0a, 1, atyp];
  const tail = [(port >> 8) & 255, port & 255, 0x0d, 0x0a];
  const out = new Uint8Array(head.length + addrBytes.length + tail.length + payload.length);
  out.set(head, 0);
  out.set(addrBytes, head.length);
  out.set(tail, head.length + addrBytes.length);
  out.set(payload, head.length + addrBytes.length + tail.length);
  return out;
};

const cat = (...arrs) => {
  const n = arrs.reduce((a, b) => a + b.length, 0);
  const out = new Uint8Array(n);
  let o = 0;
  for (const a of arrs) { out.set(a, o); o += a.length; }
  return out;
};

const b64url = u8 => Buffer.from(u8).toString('base64')
  .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const waitFor = async (fn, ms = 3000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (fn()) return true;
    await new Promise(r => setTimeout(r, 10));
  }
  return false;
};

const req = (path, init) => new Request('https://example.workers.dev' + path, init);

const wsReq = (path, headers) => new Request('https://example.workers.dev' + path, {
  headers: { Upgrade: 'websocket', ...headers },
});

/* ══ A. 内核 · 协议解析 ═════════════════════════════════════ */

G('协议解析');

{
  const p = enc.encode('hello');
  const ip4 = new Uint8Array([1, 2, 3, 4]);
  const dom = cat(new Uint8Array([11]), enc.encode('example.com'));
  const ip6 = new Uint8Array(16).fill(0x20);
  ip6[15] = 1;

  const v4 = core.relay(vlessHead(1, ip4, 443, p));
  ok(v4 && v4.proto === 'vless' && v4.host === '1.2.3.4' && v4.port === 443, 'VLESS IPv4');
  eq(v4.dataOffset, vlessHead(1, ip4, 443, p).length - p.length, 'VLESS IPv4 载荷偏移');

  const vd = core.relay(vlessHead(2, dom, 8443, p));
  ok(vd && vd.host === 'example.com' && vd.port === 8443 && vd.atyp === 2, 'VLESS 域名');

  const v6 = core.relay(vlessHead(3, ip6, 443, p));
  ok(v6 && v6.atyp === 3 && v6.host.startsWith('['), 'VLESS IPv6');

  const t4 = core.relay(trojanHead(1, ip4, 443, p));
  ok(t4 && t4.proto === 'trojan' && t4.host === '1.2.3.4', 'Trojan IPv4');
  eq(t4.dataOffset, trojanHead(1, ip4, 443, p).length - p.length, 'Trojan IPv4 载荷偏移');

  const td = core.relay(trojanHead(3, dom, 443, p));
  ok(td && td.proto === 'trojan' && td.host === 'example.com' && td.atyp === 2, 'Trojan 域名（ATYP 3 归一化为 2）');

  const t6 = core.relay(trojanHead(4, ip6, 443, p));
  ok(t6 && t6.proto === 'trojan' && t6.atyp === 3, 'Trojan IPv6（ATYP 4 归一化为 3）');

  ok(!core.relay(vlessHead(1, ip4, 443, p).slice(0, 20)), '过短首包被拒');
  ok(!core.relay(new Uint8Array(80)), '全零首包被拒');
  ok(!core.relay(cat(new Uint8Array([0]), new Uint8Array(16).fill(9), new Uint8Array(70))), 'UUID 不符被拒');
  ok(!core.relay(cat(enc.encode('0'.repeat(56)), new Uint8Array([0x0d, 0x0a, 1, 1, 1, 2, 3, 4, 0, 1, 0x0d, 0x0a]))),
    'Trojan 密码哈希不符被拒');

  const badCmd = vlessHead(1, ip4, 443, p);
  badCmd[18] = 2;
  ok(!core.relay(badCmd), 'VLESS 非 TCP 命令被拒');

  ok(core.isHead(vlessHead(1, ip4, 443, p)), 'isHead 认 VLESS');
  ok(core.isHead(trojanHead(1, ip4, 443, p)), 'isHead 认 Trojan');
  ok(!core.isHead(new Uint8Array(80)), 'isHead 拒垃圾数据');
}

/* ══ B. 内核 · SHA-224 ═══════════════════════════════════════ */

G('SHA-224');
{
  /* 用内核自己的实现算一次，与 NIST 标准向量比对。
     借 Trojan 首包解析间接取用：构造一个哈希正确的头，看能否解析通过。 */
  const vector = sha224ref('abc');
  eq(vector, '23097d223405d8228642a477bda255b32aadbce4bda0b3f7e36c9da7', '参考实现对上 NIST 向量 abc');
  eq(sha224ref(''), 'd14a028c2a3a2bc9476102bb288234c415a2b01f828ea62ac5b3e42f', '参考实现对上 NIST 空串');
  /* 内核用的是同一份常量表与同一套流程：密码哈希与参考实现一致即说明移植无误 */
  ok(core.relay(trojanHead(1, new Uint8Array([1, 1, 1, 1]), 443, new Uint8Array(0))),
    '内核密码哈希与参考实现一致');
}

/* ══ C. 内核 · 路由匹配 ═════════════════════════════════════ */

G('路由匹配');
{
  ok(core.matchRoute('/api/v1/chat') !== null, '完全相等命中');
  ok(core.matchRoute('/api/v1/chat')?.token === false, '精确命中标记为非 token 路径');
  const emptyTail = core.matchRoute('/api/v1/chat/');
  ok(emptyTail && emptyTail.token === true && emptyTail.params === null, '空前缀尾段标记为 token 失败而非回落查询串');
  ok(core.matchRoute('/api/v1/chatx') === null, '前缀后无斜杠不命中');
  ok(core.matchRoute('/api/v1/chatter') === null, '相似前缀不命中');
  ok(core.matchRoute('/nope') === null, '未知路径不命中');
  ok(core.matchRoute('/') === null, '根路径不命中');

  /* 部分客户端把 ? 编码成 %3F 塞进路径，其余字符保持原样 */
  const inline = core.matchRoute('/api/v1/chat%3Fed=2560&ll=1');
  ok(inline && inline.token === false && inline.params && inline.params.get('ll') === '1', '%3F 内联查询串被解出');

  /* 策略 token：XOR + base64url */
  const raw = enc.encode('s5=socks5://1.2.3.4:1080&ll=2');
  const ct = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) ct[i] = raw[i] ^ uuidBytes[i & 15];
  const tok = core.matchRoute('/telemetry/ingest/' + b64url(ct));
  ok(tok && tok.token === true && tok.params && tok.params.get('s5') === 'socks5://1.2.3.4:1080', '策略 token 解码');
  eq(tok.params.get('ll'), '2', '策略 token 里的 ll');

  const junk = core.matchRoute('/push/gateway/' + b64url(enc.encode('not-a-token')));
  ok(junk && junk.token === true && junk.params === null, '无法解码的单段尾段标记为 token 失败（拒绝回落直连）');

  const multi = core.matchRoute('/api/v1/chat/a/b?s5=socks5://1.2.3.4:1080');
  ok(multi && multi.token === false && multi.params === null, '多级路径保持普通路由语义不误判为 token');

  const tokInline = core.matchRoute('/api/v1/chat/' + b64url(ct) + '%3Fed=2560&s5=socks5://9.9.9.9:1080');
  ok(tokInline && tokInline.token === true && tokInline.params.get('s5') === 'socks5://1.2.3.4:1080' && tokInline.params.get('ll') === '2',
    '%3F 内联参数与 token 合并时以 token 内参数为准');

  const directTokRaw = enc.encode('ll=0');
  const directTokCt = new Uint8Array(directTokRaw.length);
  for (let i = 0; i < directTokRaw.length; i++) directTokCt[i] = directTokRaw[i] ^ uuidBytes[i & 15];
  const directTok = core.matchRoute('/api/v1/chat/' + b64url(directTokCt));
  ok(directTok && directTok.token && directTok.params && directTok.params.get('ll') === '0', '纯直连 ll token 也能正常解码');
}

/* ══ D. 内核 · 策略解析 ═════════════════════════════════════ */

G('策略解析');
{
  const P = q => core.parseStrategy(new URLSearchParams(q));

  const d = P('');
  ok(d.value && d.value.profileKey === 'default' && !d.value.globalGW && !d.value.localSocks,
    '空参数即纯直连');

  ok(P('ll=1').value.profileKey === 'lowLat', 'll=1 低延迟档');
  ok(P('ll=2').value.profileKey === 'highSpeed', 'll=2 高速档');
  ok(P('ll=3').value.profileKey === 'saving', 'll=3 省流档');
  ok(P('ll=9').error, '非法 ll 被拒绝而不是回落默认');
  ok(P('ll=abc').error, '非数字 ll 被拒绝');

  ok(P('s5=socks5://1.2.3.4:1080').value.localSocks, 's5 局部 SOCKS5');
  ok(P('socks5=1.2.3.4:1080').value.localSocks, 'Flash 长参数名 socks5 且补协议');
  ok(P('h=http://1.2.3.4:8080').value.localHttp, 'h 局部 HTTP');
  ok(P('http=1.2.3.4:8080').value.localHttp, 'Flash 长参数名 http 且补协议');
  ok(P('ip=1.2.3.4:443').value.gwIP.address === '1.2.3.4', 'ip 中转');
  ok(P('proxyip=1.2.3.4').value.gwIP.port === 443, 'proxyip 默认端口 443');
  ok(P('g5=socks5://1.2.3.4:1080').value.globalGW, 'g5 全局 SOCKS5');
  ok(P('gh=http://1.2.3.4:8080').value.globalGW, 'gh 全局 HTTP');

  /* 关键回归：写错协议必须拒绝，不能静默退回直连 */
  ok(P('s5=http://1.2.3.4:1080').error, 's5 写成 http 被拒绝（不退回直连）');
  ok(P('h=socks5://1.2.3.4:1080').error, 'h 写成 socks5 被拒绝');
  ok(P('g5=ftp://1.2.3.4').error, '未知协议被拒绝');
  ok(P('s5=').value && !P('s5=').value.localSocks, '空值视为未填');
  ok(P('ip=1.2.3.4:notaport').error, 'ip 端口非数字被拒绝');

  const both = P('g5=socks5://1.2.3.4:1080&gh=http://5.6.7.8:8080');
  ok(!both.value && !!both.error, 'g5 与 gh 同时存在时报错而不是静默取 g5');

  const auth = P('s5=socks5://user:pass@1.2.3.4:1080');
  ok(auth.value && auth.value.localSocks.cfg.username === 'user', '带认证的代理地址');

  ok(P('g5=socks5://1.2.3.4:1080&s5=5.6.7.8:1080').error, 'g5 与 s5 混用被拒绝');
  ok(P('gh=http://1.2.3.4:8080&ip=9.9.9.9:443').error, 'gh 与 ip 混用被拒绝');
  ok(P('gh=http://1.2.3.4:8080&h=5.6.7.8:8080').error, 'gh 与 h 混用被拒绝');
  ok(P('s5=1.2.3.4:1080&socks5=5.6.7.8:1080').error, 's5 与别名 socks5 重复指定被拒绝');
  ok(P('h=1.2.3.4:8080&http=5.6.7.8:8080').error, 'h 与别名 http 重复指定被拒绝');
  ok(P('ip=1.2.3.4:443&proxyip=5.6.7.8:443').error, 'ip 与别名 proxyip 重复指定被拒绝');

  const multi = P('s5=1.2.3.4:1080&h=5.6.7.8:8080&ip=9.9.9.9:443&ll=1');
  ok(multi.value && multi.value.localSocks && multi.value.localHttp && multi.value.gwIP && !multi.value.globalGW,
    's5 + h + ip 三路备用并存合法解析');

  ok(P('s5=1.2.3.4:0').error, '端口 0 被拒绝');
  ok(P('s5=1.2.3.4:99999').error, '端口 99999 被拒绝');
  ok(P('s5=1.2.3.4:65535').value, '端口 65535 合法');
  ok(P('s5=:1080').error, '空主机名被拒绝');
  ok(P('s5=1.2.3.4:1080/path').error, '代理地址带路径被拒绝');
  ok(P('ip=1.2.3.4:0').error, 'proxyip 端口 0 被拒绝');
  ok(P('s5=[abc]:1080').error, '方括号内非 IPv6 地址被拒绝');
  const v6p = P('s5=[2001:db8::1]:1080');
  ok(v6p.value && v6p.value.localSocks.cfg.hostname === '2001:db8::1' && v6p.value.localSocks.cfg.port === 1080,
    '带方括号 IPv6 代理地址解析正确');

  ok(P('h=https://proxy.example.com:8443').value.localHttp.cfg.tls === true, 'https:// 记录 tls=true');
  ok(P('h=http://proxy.example.com:8080').value.localHttp.cfg.tls === false, 'http:// 记录 tls=false');
  ok(P('s5=socks5h://proxy.example.com:1080').value.localSocks.cfg.hostname === 'proxy.example.com', 'socks5h:// 仍归为 SOCKS5');

  const spDec = new URLSearchParams();
  spDec.set('s5', 'socks5://u%40x:p%3A%40%25@1.2.3.4:1080');
  const decR = core.parseStrategy(spDec);
  ok(decR.value && decR.value.localSocks.cfg.username === 'u@x' && decR.value.localSocks.cfg.password === 'p:@%',
    '代理凭据做一层 URL 解码（%40/%3A/%25）');

  const spPct = new URLSearchParams();
  spPct.set('s5', 'socks5://user:100%pass@1.2.3.4:1080');
  const pctR = core.parseStrategy(spPct);
  ok(pctR.value && pctR.value.localSocks.cfg.password === '100%pass', '不完整的 % 转义解码失败时按原值保留');

  const spEmptyU = new URLSearchParams();
  spEmptyU.set('s5', 'socks5://:onlypass@1.2.3.4:1080');
  const euR = core.parseStrategy(spEmptyU);
  ok(euR.value && euR.value.localSocks.cfg._s5Auth && euR.value.localSocks.cfg._s5Auth.length === 11,
    '空用户名带密码仍生成 SOCKS5 认证包（不被当作无认证）');

  const plainPass = 'p@ss:字';
  const fullLinkVal = 'socks5://user:' + encodeURIComponent(plainPass) + '@1.2.3.4:1080';
  const rt = P('s5=' + encodeURIComponent(fullLinkVal));
  ok(rt.value && rt.value.localSocks.cfg.password === plainPass, '面板编码后的链接凭据完整往返（含中文与特殊字符）');

  const spLong = new URLSearchParams();
  spLong.set('s5', 'socks5://user:' + 'a'.repeat(256) + '@1.2.3.4:1080');
  ok(!!core.parseStrategy(spLong).error, '解码后密码超 255 字节被拒绝');
}

/* ══ E. HTTP 层 ═════════════════════════════════════════════ */

G('门面站');
{
  const r1 = await index.fetch(req('/'), ENV);
  eq(r1.status, 200, '首页 200');
  ok((await r1.text()).includes('SuperBuddy'), '首页是门面站内容');

  const r2 = await index.fetch(req('/about.html'), ENV);
  eq(r2.status, 200, '关于页 200');

  const r3 = await index.fetch(req('/css/style.css'), ENV);
  eq(r3.status, 200, '样式表 200');
  ok(r3.headers.get('Content-Type').includes('text/css'), '样式表 MIME 正确');

  const r4 = await index.fetch(req('/不存在'), ENV);
  eq(r4.status, 404, '未知路径 404');
  const html4 = await r4.text();
  ok(html4.includes('<base href="/">'), '404 页注入了 base href');
  ok(html4.includes('SuperBuddy'), '404 页是门面站外观');
}

G('门面接口');
{
  const r1 = await index.fetch(req('/api/v1'), ENV);
  eq(r1.status, 200, '/api/v1 返回 200');
  ok(r1.headers.get('Content-Type').includes('application/json'), '/api/v1 是 JSON');
  const j1 = await r1.json();
  ok(j1 && j1.object === 'list' && Array.isArray(j1.data) && j1.data.some(m => m.id === 'superbuddy-v5-mini'), '/api/v1 是模型目录结构');

  const r2 = await index.fetch(req('/health'), ENV);
  eq(r2.status, 200, '/health 200');
  ok((await r2.json()).status === 'ok', '/health 内容正常');

  const r3 = await index.fetch(req('/api/v1/chat'), ENV);
  eq(r3.status, 401, '代理路径按普通 HTTP 访问返回 401');
  eq((await r3.json()).error.code, 'missing_api_key', '401 报文结构');

  const r4 = await index.fetch(req('/api/v1/chat', { headers: { Authorization: 'Bearer x' } }), ENV);
  eq((await r4.json()).error.code, 'invalid_api_key', '带 key 的 401 报文');

  const r5 = await index.fetch(req('/telemetry/ingest'), ENV);
  eq(r5.status, 401, '第二条接入路径同样 401');

  const r6 = await index.fetch(req('/api/v9/unknown'), ENV);
  eq(r6.status, 404, '未知 API 端点 404');
  ok(r6.headers.get('Content-Type').includes('application/json'), '未知端点保持 JSON 而非 HTML');
}

G('面板鉴权');
{
  const r1 = await index.fetch(req('/'), ENV);
  ok((await r1.text()).includes('SuperBuddy'), '不带暗号看到的是门面站');

  const r2 = await index.fetch(req('/?panel=wrongkey'), ENV);
  ok((await r2.text()).includes('SuperBuddy'), '暗号错误同样看到门面站，不泄露面板存在');

  const r3 = await index.fetch(req('/?panel=' + cred.panelKey), ENV);
  eq(r3.status, 200, '暗号正确返回登录页');
  const html3 = await r3.text();
  ok(html3.includes('name="pin"'), '登录页是原生表单');
  ok(html3.includes('SuperEdge Pro 节点配置系统') && html3.includes('验证并进入系统') && !html3.includes('节点控制台'), '登录页品牌与按钮文案已同步更新');
  ok(!html3.includes(cred.id), '登录页不含节点标识');
  ok(!html3.includes(cred.pass), '登录页不含 Trojan 密码');

  const bad = await index.fetch(req('/auth', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'pin=wrongpin',
  }), ENV);
  eq(bad.status, 401, '口令错误返回 401');
  ok(!(bad.headers.get('Set-Cookie') || '').includes('sid='), '口令错误不签发会话');

  const good = await index.fetch(req('/auth', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'pin=' + encodeURIComponent(cred.panelPin),
  }), ENV);
  eq(good.status, 303, '口令正确返回 303 跳转');
  const setCookie = good.headers.get('Set-Cookie') || '';
  ok(setCookie.includes('sid='), '签发了会话 Cookie');
  ok(setCookie.includes('HttpOnly'), 'Cookie 是 HttpOnly');
  eq(good.headers.get('Location'), '/?panel=' + encodeURIComponent(cred.panelKey), '跳回面板入口');

  const token = setCookie.split(';')[0];

  const r4 = await index.fetch(req('/?panel=' + cred.panelKey, { headers: { Cookie: token } }), ENV);
  eq(r4.status, 200, '带会话进入面板');
  const html4 = await r4.text();
  ok(html4.includes(cred.id), '面板含节点标识');
  ok(html4.includes('value="trojan"'), '面板可选 Trojan');
  ok(html4.includes('value="vless"'), '面板可选 VLESS');
  ok(html4.includes('sing-box'), '面板可导出 sing-box');
  ok(html4.includes('https://qr.tgds.eu.org/api/qrcode') && !html4.includes('<img src="https://'), '二维码仅按需请求自建接口，无预加载外链图片');

  const fake = await index.fetch(req('/?panel=' + cred.panelKey, {
    headers: { Cookie: 'sid=' + Math.floor(Date.now() / 1000 + 3600) + '.AAAA' },
  }), ENV);
  ok((await fake.text()).includes('name="pin"'), '伪造签名回到登录页');

  const out = await index.fetch(req('/auth/logout', { method: 'POST' }), ENV);
  eq(out.status, 204, '注销返回 204');
  ok((out.headers.get('Set-Cookie') || '').includes('Max-Age=0'), '注销清除 Cookie');

  const js = await index.fetch(req('/auth', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pin: cred.panelPin }),
  }), ENV);
  eq(js.status, 204, 'JSON 提交返回 204');

  /* 限流：同一来源连续失败 10 次后必须被挡 */
  let limited = false;
  for (let i = 0; i < 12; i++) {
    const r = await index.fetch(req('/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: 'nope' }),
    }), ENV);
    if (r.status === 429) { limited = true; break; }
  }
  ok(limited, '连续失败触发限流 429');
}

/* ══ F. WebSocket 层 ════════════════════════════════════════ */

G('握手与隧道');
{
  const r1 = await index.fetch(wsReq('/nope'), ENV);
  eq(r1.status, 404, '路径未命中的握手回 404');

  const r2 = await index.fetch(wsReq('/api/v1/chat?ll=9'), ENV);
  eq(r2.status, 404, '策略写错的握手回 404（不暴露错误）');

  const r3 = await index.fetch(wsReq('/api/v1/chat?s5=http://1.2.3.4:1080'), ENV);
  eq(r3.status, 404, '出站协议写错的握手回 404');

  const r4 = await index.fetch(wsReq('/api/v1/chat'), ENV);
  eq(r4.status, 101, '路径命中返回 101');
  ok(r4.webSocket, '101 挂上了客户端 socket');
  eq(r4.headers.get('Sec-WebSocket-Extensions'), '', '101 附带扩展头');
  r4.webSocket.close();

  const makeTok = text => {
    const rb = enc.encode(text);
    const cb = new Uint8Array(rb.length);
    for (let i = 0; i < rb.length; i++) cb[i] = rb[i] ^ uuidBytes[i & 15];
    return b64url(cb);
  };

  const goodTok = makeTok('ll=1&s5=' + encodeURIComponent('socks5://1.2.3.4:1080'));
  const rt1 = await index.fetch(wsReq('/api/v1/chat/' + goodTok + '?ed=2560'), ENV);
  eq(rt1.status, 101, '合法 token 混合路径握手返回 101');
  rt1.webSocket && rt1.webSocket.close();

  const rt2 = await index.fetch(wsReq('/api/v1/chat/' + goodTok + '?g5=socks5://9.9.9.9:1080&ll=99'), ENV);
  eq(rt2.status, 101, 'token 成功时外层查询串参数不覆盖 token（外层 ll=99/g5 被忽略）');
  rt2.webSocket && rt2.webSocket.close();

  const badTokens = [
    goodTok.slice(0, -3) + 'AAA',
    b64url(enc.encode('random-junk-without-key')),
    'abc',
    '',
  ];
  for (const bt of badTokens) {
    const rb = await index.fetch(wsReq('/api/v1/chat/' + bt), ENV);
    eq(rb.status, 404, '损坏/随机/空 token 返回 404（bt 长度 ' + bt.length + '）');
    const rb2 = await index.fetch(wsReq('/api/v1/chat/' + bt + '?ll=0'), ENV);
    eq(rb2.status, 404, '损坏 token 即使外层带合法查询串也返回 404，不静默直连');
  }

  const badInTok = makeTok('ll=0&s5=' + encodeURIComponent('http://1.2.3.4:8080'));
  const rb3 = await index.fetch(wsReq('/api/v1/chat/' + badInTok + '?ed=2560'), ENV);
  eq(rb3.status, 404, 'token 内策略写错（s5 填 http）返回 404');

  const rtMulti = await index.fetch(wsReq('/api/v1/chat/a/b?ll=1'), ENV);
  eq(rtMulti.status, 101, '多级路径带查询串保持兼容返回 101');
  rtMulti.webSocket && rtMulti.webSocket.close();
}

/* VLESS 回显 */
{
  const r = await index.fetch(wsReq('/api/v1/chat'), ENV);
  const client = r.webSocket;
  const got = [];
  client.addEventListener('message', e => got.push(e.data));
  client.send(vlessHead(1, new Uint8Array([1, 2, 3, 4]), 443, enc.encode('hello-vless')));

  const done = await waitFor(() => got.length >= 2);
  ok(done, 'VLESS 收到响应头与回显', `收到 ${got.length} 帧`);
  if (done) {
    eq(hex(got[0]), '0000', 'VLESS 响应头两字节');
    eq(Buffer.from(got[1]).toString(), 'hello-vless', 'VLESS 载荷回显');
  }
  client.close();
}

/* Trojan 回显：不应有响应头 */
{
  const r = await index.fetch(wsReq('/push/gateway?ll=1'), ENV);
  const client = r.webSocket;
  const got = [];
  client.addEventListener('message', e => got.push(e.data));
  client.send(trojanHead(1, new Uint8Array([5, 6, 7, 8]), 443, enc.encode('hello-trojan')));

  const done = await waitFor(() => got.length >= 1);
  ok(done, 'Trojan 收到回显');
  if (done) {
    eq(Buffer.from(got[0]).toString(), 'hello-trojan', 'Trojan 载荷回显');
    ok(got.length === 1, 'Trojan 不发响应头');
  }
  client.close();
}

/* Early Data */
{
  const head = vlessHead(2, cat(new Uint8Array([11]), enc.encode('example.com')), 443, enc.encode('early-data'));
  const r = await index.fetch(wsReq('/telemetry/ingest', { 'Sec-WebSocket-Protocol': b64url(head) }), ENV);
  eq(r.status, 101, '带 Early Data 的握手返回 101');
  const client = r.webSocket;
  const got = [];
  client.addEventListener('message', e => got.push(e.data));
  const done = await waitFor(() => got.length >= 2);
  ok(done, 'Early Data 走通', `收到 ${got.length} 帧`);
  if (done) eq(Buffer.from(got[1]).toString(), 'early-data', 'Early Data 载荷回显');
  client.close();
}

/* 非法首包 */
{
  const r = await index.fetch(wsReq('/v2beta'), ENV);
  const client = r.webSocket;
  let closed = false;
  client.addEventListener('close', () => { closed = true; });
  client.send(new Uint8Array(64).fill(7));
  ok(await waitFor(() => closed), '非法首包导致连接关闭');
}

/* 多包上行 */
{
  const r = await index.fetch(wsReq('/api/v1/chat?ll=2'), ENV);
  const client = r.webSocket;
  const got = [];
  client.addEventListener('message', e => got.push(e.data));
  client.send(vlessHead(1, new Uint8Array([9, 9, 9, 9]), 443, new Uint8Array(0)));
  await waitFor(() => got.length >= 1);
  const parts = ['part-one|', 'part-two|', 'part-three'];
  for (const p of parts) client.send(enc.encode(p));
  const done = await waitFor(() => {
    const total = got.slice(1).reduce((a, b) => a + b.byteLength, 0);
    return total >= 26;
  });
  ok(done, '多包上行全部送达', `累计 ${got.slice(1).reduce((a, b) => a + b.byteLength, 0)} 字节`);
  if (done) {
    const merged = Buffer.concat(got.slice(1).map(b => Buffer.from(b))).toString();
    eq(merged, parts.join(''), '多包上行顺序与内容正确');
  }
  client.close();
}

/* ══ F2. 出站握手（脚本桩模拟代理侧分片与应答） ═══════════════ */

G('代理握手链路（脚本桩）');
{
  const profile = { stagger: 50, stageTimeout: 800, totalTimeout: 1500 };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const spOne = (k, v) => {
    const sp = new URLSearchParams();
    sp.set(k, v);
    const r = core.parseStrategy(sp);
    if (r.error) throw new Error('测试参数本身不合法: ' + r.error);
    return r.value;
  };
  const connectVia = async (host, port, atyp, strat) => {
    const r = await core.connectToTarget(host, port, atyp, strat);
    return r && r.sock ? r.sock : r;
  };

  const s5Script = (opts, replyParts) => (sockOpts, state, push) => {
    let phase = 0;
    state.onWrite = () => {
      if (phase === 0) {
        phase = 1;
        if (opts.method === 0) { push(new Uint8Array([5, 0])); return; }
        if (opts.method === 0xff) { push(new Uint8Array([5, 0xff])); return; }
        if (opts.method === 2) { push(new Uint8Array([5, 2])); return; }
      } else if (phase === 1 && opts.method === 2) {
        phase = 2;
        push(new Uint8Array(opts.authOk === false ? [1, 1] : [1, 0]));
        return;
      }
      (async () => {
        for (const part of replyParts) {
          await sleep(5);
          push(part);
        }
      })();
    };
  };

  const expectReject = async (fn, msgPart, label) => {
    let msg = '';
    try { await fn(); } catch (e) { msg = String(e && e.message || e); }
    ok(msg.includes(msgPart), label, `实际错误信息：${msg || '（未抛错）'}`);
  };

  try {
    /* 1. SOCKS5 IPv4 应答 5+5 分片，末片带首批业务数据 */
    {
      const full = new Uint8Array([5, 0, 0, 1, 127, 0, 0, 1, 0x1f, 0x90]);
      const tail = enc.encode('TAIL');
      sockStub.__setHandler(s5Script({ method: 0 }, [full.slice(0, 5), cat(full.slice(5), tail)]));
      const gw = spOne('g5', 'socks5://1.2.3.4:1080').globalGW;
      const s = await connectVia('1.2.3.4', 443, 1, { globalGW: gw, profile });
      ok(!!s, 'SOCKS5 5+5 分片应答握手成功（不挂起）');
      const pre = core.PREFIX_MAP.get(s);
      ok(pre && new TextDecoder().decode(pre) === 'TAIL', 'SOCKS5 分片合并后应答尾数据完整保留');
      ok(sockStub.__last().writes[0].join(',') === '5,1,0', '无认证 SOCKS5 只发方法 0 协商包');
      s.close();
    }

    /* 2. SOCKS5 域名 BND.ADDR（ATYP=3）三段分片 */
    {
      const full = new Uint8Array([5, 0, 0, 3, 3, 97, 98, 99, 0, 80]);
      sockStub.__setHandler(s5Script({ method: 0 }, [full.slice(0, 5), full.slice(5, 8), full.slice(8)]));
      const gw = spOne('g5', 'socks5://127.0.0.1:1080').globalGW;
      const s = await connectVia('example.com', 443, 2, { globalGW: gw, profile });
      ok(!!s, 'SOCKS5 ATYP=3 域名应答三段分片合并成功');
      s.close();
    }

    /* 3. SOCKS5 用户名密码认证 + 空用户名带密码 */
    {
      sockStub.__setHandler(s5Script({ method: 2 }, [new Uint8Array([5, 0, 0, 1, 0, 0, 0, 0, 0, 80])]));
      const local = spOne('s5', 'socks5://user:pass@1.2.3.4:1080').localSocks;
      const s = await connectVia('1.2.3.4', 443, 1, { globalGW: { type: 'S5', cfg: local.cfg }, profile });
      const w = sockStub.__last().writes;
      ok(w.length >= 3 && w[0].join(',') === '5,2,0,2' && w[1][0] === 1 && w[1][1] === 4, '有凭据时发送方法 2 并完成用户名密码认证');
      s.close();

      sockStub.__setHandler(s5Script({ method: 2 }, [new Uint8Array([5, 0, 0, 1, 0, 0, 0, 0, 0, 80])]));
      const localEmpty = spOne('s5', 'socks5://:onlypass@1.2.3.4:1080').localSocks;
      const s2 = await connectVia('1.2.3.4', 443, 1, { globalGW: { type: 'S5', cfg: localEmpty.cfg }, profile });
      ok(sockStub.__last().writes.length >= 3, '空用户名带密码同样走认证流程');
      s2.close();
    }

    /* 4. SOCKS5 三类拒绝分支 */
    {
      sockStub.__setHandler(s5Script({ method: 2 }, []));
      await expectReject(
        () => connectVia('1.2.3.4', 443, 1, { globalGW: spOne('g5', '1.2.3.4:1080').globalGW, profile }),
        'S5 requires auth', '代理要求认证但无凭据时报 S5 requires auth'
      );
      ok(sockStub.__last().closed, '认证失败后底层 socket 已关闭');

      sockStub.__setHandler(s5Script({ method: 0xff }, []));
      await expectReject(
        () => connectVia('1.2.3.4', 443, 1, { globalGW: spOne('g5', '1.2.3.4:1080').globalGW, profile }),
        'S5 method rejected', '代理返回 0xff 拒绝方法时报错'
      );

      sockStub.__setHandler(s5Script({ method: 2, authOk: false }, []));
      await expectReject(
        () => connectVia('1.2.3.4', 443, 1, { globalGW: spOne('g5', 'socks5://u:wrong@1.2.3.4:1080').globalGW, profile }),
        'S5 auth failed', '密码错误时认证失败报错'
      );
    }

    /* 5. HTTP CONNECT：HTTPS 真 TLS、HTTP 明文、IPv6 括号与 UTF-8 Basic */
    const httpScript = (...chunks) => (opts, state, push) => {
      state.onWrite = () => {
        (async () => {
          for (const c of chunks) { await sleep(5); push(c); }
        })();
      };
    };

    {
      sockStub.__setHandler(httpScript(
        enc.encode('HTTP/1.1 200 Connection established\r\nX-Test: 1\r\n'),
        enc.encode('\r\nHTTPTAIL')
      ));
      const gw = spOne('gh', 'https://proxy.example.com:8443').globalGW;
      const s = await connectVia('example.com', 443, 2, { globalGW: gw, profile });
      ok(sockStub.__last().opts.secureTransport === 'on', 'https:// 代理建连开启 secureTransport=on');
      const head = new TextDecoder().decode(sockStub.__last().writes[0]);
      ok(head.startsWith('CONNECT example.com:443 HTTP/1.1\r\n'), 'HTTP CONNECT 请求行格式正确');
      const pre = core.PREFIX_MAP.get(s);
      ok(pre && new TextDecoder().decode(pre) === 'HTTPTAIL', 'HTTP 隧道响应头分片解析与尾随数据保留');
      s.close();
    }

    {
      sockStub.__setHandler(httpScript(enc.encode('HTTP/1.1 200 OK\r\n\r\n')));
      const gw = spOne('gh', 'http://proxy.example.com:8080').globalGW;
      const s1 = await connectVia('[2001:db8::1]', 443, 3, { globalGW: gw, profile });
      ok(sockStub.__last().opts.secureTransport === 'off', 'http:// 代理建连 secureTransport=off');
      ok(new TextDecoder().decode(sockStub.__last().writes[0]).startsWith('CONNECT [2001:db8::1]:443 HTTP/1.1\r\n'),
        'HTTP CONNECT 目标 IPv6 带方括号');
      s1.close();

      sockStub.__setHandler(httpScript(enc.encode('HTTP/1.1 200 OK\r\n\r\n')));
      const s2 = await connectVia('2001:db8::2', 443, 3, { globalGW: gw, profile });
      ok(new TextDecoder().decode(sockStub.__last().writes[0]).startsWith('CONNECT [2001:db8::2]:443 HTTP/1.1\r\n'),
        'HTTP CONNECT 裸 IPv6 入参自动补方括号');
      s2.close();
    }

    {
      sockStub.__setHandler(httpScript(enc.encode('HTTP/1.1 200 OK\r\n\r\n')));
      const gw = spOne('gh', 'http://u%40ser:p%3Ass%25%E4%B8%AD@127.0.0.1:8080').globalGW;
      const s = await connectVia('1.2.3.4', 80, 1, { globalGW: gw, profile });
      const expected = Buffer.from('u@ser:p:ss%中', 'utf8').toString('base64');
      const head = new TextDecoder().decode(sockStub.__last().writes[0]);
      ok(head.includes(`Proxy-Authorization: Basic ${expected}\r\n`), '中文与特殊字符 Basic 认证按 UTF-8 字节编码且不抛异常');
      s.close();
    }
  } catch (e) {
    ok(false, '脚本桩测试块抛出未预期异常', String(e && e.stack || e));
  } finally {
    sockStub.__setHandler(null);
  }
}

/* ══ F3. 面板交互与导出（轻量 DOM 桩） ═══════════════════════ */

G('面板控制台交互与导出');
{
  const html = panelMod.renderPanel();
  ok(html.includes('id="ptype-group"') && html.includes('name="ptype"') && html.includes('id="out-link"'),
    '面板渲染为新版配置工作区（协议卡 + 出站卡片 + 右侧输出栏）');
  ok(html.includes('<title>SuperEdge Pro 节点配置系统</title>') && html.includes('SuperEdge Pro 节点配置系统 · 私有面板') && !html.includes('节点控制台'),
    '面板标题与品牌已更名为 SuperEdge Pro 节点配置系统且无旧名残留');
  ok(!html.includes('__SE_') && !html.includes('__PANEL') && !html.includes('__LL_OPTIONS__') && !html.includes('__PATH_OPTIONS__'),
    '面板模板占位符已全部替换');
  ok(html.includes('详细') || (html.includes('使用说明') && html.includes('互斥') && html.includes('Early Data')),
    '面板包含详细使用说明与关键机制文案');
  const cfgMod = await import(pathToFileURL(join(SIM, 'config.mjs')).href);
  ok(html.includes('"version":"' + cfgMod.APP_VERSION + '"'), '面板 PANEL_DATA 版本号与 config 的 APP_VERSION 一致');
  ok(!html.includes(cred.panelPin) && !html.includes(cred.panelKey), '面板 HTML 不含 PIN 与面板暗号明文');
  {
    const visibleHtml = html.slice(html.indexOf('<body>'), html.indexOf('<script>var PANEL_DATA'));
    const legacy = ['体检', '回填', '已就绪', '待修正', '互斥红线', '实际出口', '当前 Host', 'parseStrategy', 'decodeToken', 'matchRoute', '锁定'];
    const hits = legacy.filter(w => visibleHtml.includes(w));
    ok(hits.length === 0, '面板可见文案不再出现旧术语与旧状态名', hits.join('、'));
    const foldMatch = visibleHtml.match(/<details class="fold metric-fold">([\s\S]*?)<\/details>/);
    const foldText = foldMatch ? foldMatch[1] : '';
    const foldNames = [...foldText.matchAll(/<b>([^<]+)<\/b>/g)].map(m => m[1]).filter(n => n.indexOf('补充') !== 0);
    const expectedNames = ['单次读取块', '下行合包', '上行合包', '背压高水位', '备用错峰', '出站总超时'];
    ok(JSON.stringify(foldNames) === JSON.stringify(expectedNames), '六个参数说明与表格六行同名同序', foldNames.join(' / '));
    ok(foldText.includes('不是 TLS 握手') && foldText.includes('动态收紧（不在上表）'), '出站总超时注明非 TLS 握手，动态收紧标为表外补充');
  }

  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  eq(scripts.length, 3, '面板包含主题预置、数据注入、交互三段脚本');

  const bodyHtml = html.slice(html.indexOf('<body>'));
  const parseAttrs = str => {
    const a = {};
    const re = /([a-zA-Z-]+)(?:="([^"]*)")?/g;
    let m;
    while ((m = re.exec(str))) a[m[1]] = m[2] === undefined ? '' : m[2];
    return a;
  };
  const makeEl = (tag, attrs) => {
    const store = { ...attrs };
    const listeners = {};
    const el = {
      tagName: tag.toUpperCase(), tag, id: attrs.id || '',
      value: attrs.value || '', textContent: '', innerHTML: '',
      hidden: 'hidden' in attrs, disabled: 'disabled' in attrs,
      checked: 'checked' in attrs, src: '', title: '', style: {},
      get className() { return [...el._cls].join(' '); },
      set className(v) { el._cls = new Set(String(v).split(/\s+/).filter(Boolean)); },
      _cls: new Set((attrs.class || '').split(/\s+/).filter(Boolean)),
      classList: {
        add(...cs) { cs.forEach(c => el._cls.add(c)); },
        remove(...cs) { cs.forEach(c => el._cls.delete(c)); },
        toggle(c, force) {
          const want = force === undefined ? !el._cls.has(c) : !!force;
          if (want) el._cls.add(c); else el._cls.delete(c);
          return want;
        },
        contains(c) { return el._cls.has(c); },
      },
      setAttribute(k, v) { store[k] = String(v); },
      getAttribute(k) { return k in store ? store[k] : null; },
      removeAttribute(k) { delete store[k]; },
      addEventListener(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); },
      fire(ev, evt) { (listeners[ev] || []).forEach(fn => fn.call(el, evt === undefined ? { key: '' } : evt)); },
      select() {}, click() { el.fire('click'); },
    };
    return el;
  };

  const els = new Map();
  for (const [, tag, attrStr] of bodyHtml.matchAll(/<([a-zA-Z0-9]+)\b([^>]*\bid="[^"]+"[^>]*)>/g)) {
    const a = parseAttrs(attrStr);
    if (a.id) els.set(a.id, makeEl(tag, a));
  }
  const qrZoomImg = makeEl('img', {});
  els.get('qr-zoom').querySelector = sel => (sel === 'img' ? qrZoomImg : null);

  const radioGroups = {};
  for (const m of bodyHtml.matchAll(/<input\b([^>]*\btype="radio"[^>]*)>/g)) {
    const a = parseAttrs(m[1]);
    if (!a.name) continue;
    const el = makeEl('input', a);
    el.name = a.name; el.value = a.value || '';
    el.checked = Object.prototype.hasOwnProperty.call(a, 'checked');
    (radioGroups[a.name] = radioGroups[a.name] || []).push(el);
  }
  const railLinks = [];
  for (const m of bodyHtml.matchAll(/<a\b([^>]*\bclass="rail-item[^"]*"[^>]*)>/g)) {
    railLinks.push(makeEl('a', parseAttrs(m[1])));
  }
  const miniBtns = [...els.values()].filter(e => e.tag === 'button' && (' ' + (e.getAttribute('class') || '') + ' ').includes(' mini '));

  let timers = [], fetchUrls = [], downloads = [], lastBlobText = null, urlSeq = 1;
  const winListeners = {};
  const documentObj = {
    documentElement: makeEl('html', {}),
    body: { appendChild() {}, removeChild() {} },
    getElementById: id => els.get(id) || null,
    querySelectorAll(sel) {
      const rm = sel.match(/^input\[name="([^"]+)"\]$/);
      if (rm) return radioGroups[rm[1]] || [];
      if (sel === '.rail-item') return railLinks;
      if (sel === 'button.mini') return miniBtns;
      return [];
    },
    querySelector(sel) {
      const cm = sel.match(/^input\[name="([^"]+)"\]:checked$/);
      if (cm) return (radioGroups[cm[1]] || []).find(e => e.checked) || null;
      if (sel.startsWith('#')) return els.get(sel.slice(1)) || null;
      return null;
    },
    addEventListener(ev, fn) { (winListeners[ev] = winListeners[ev] || []).push(fn); },
    createElement(tag) {
      const e = makeEl(tag, {});
      if (tag === 'a') e.click = () => { downloads.push(e.download); };
      return e;
    },
    execCommand() { return true; },
  };
  const storeLS = {};
  const locationObj = {
    hostname: 'node.example.com', host: 'node.example.com', port: '', protocol: 'https:',
    href: 'https://node.example.com/?panel=x', replace(u) { this.replacedTo = u; }, reload() {},
  };
  const context = {
    window: { PANEL_DATA: null, matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }) },
    document: documentObj,
    localStorage: { getItem: k => (k in storeLS ? storeLS[k] : null), setItem: (k, v) => { storeLS[k] = String(v); } },
    location: locationObj,
    navigator: { clipboard: { writeText: () => Promise.resolve() } },
    fetch: url => { fetchUrls.push(String(url)); return Promise.resolve({ ok: true, blob: () => Promise.resolve({ size: 100 }) }); },
    Blob: class { constructor(parts, opts) { this.parts = parts; this.opts = opts; } },
    URL: { createObjectURL: () => 'blob:mock-' + (urlSeq++), revokeObjectURL() {} },
    setTimeout: (fn, ms) => { const h = { fn, ms, cleared: false }; timers.push(h); return h; },
    clearTimeout: h => { if (h) h.cleared = true; },
    setInterval: () => 1,
    TextEncoder,
    TextDecoder,
    URLSearchParams,
    btoa: s => Buffer.from(s, 'binary').toString('base64'),
    atob: s => Buffer.from(s, 'base64').toString('binary'),
    console,
  };
  context.window.document = documentObj;
  context.window.location = locationObj;
  context.window.localStorage = context.localStorage;
  context.window.navigator = context.navigator;
  context.window.URL = context.URL;
  vm.createContext(context);
  vm.runInContext(scripts[0], context);
  const dataMatch = scripts[1].match(/var PANEL_DATA = ([\s\S]*);/);
  context.window.PANEL_DATA = JSON.parse(dataMatch[1]);
  vm.runInContext(scripts[2], context);

  const $ = id => els.get(id);
  const CFG_PATHS = (radioGroups.path || []).map(e => e.value);
  const CFG_PATH0 = CFG_PATHS[0];
  const setRadio = (name, value) => {
    (radioGroups[name] || []).forEach(el => { el.checked = el.value === value; });
    (radioGroups[name] || []).forEach(el => { if (el.checked) el.fire('change'); });
  };
  const runTimers = () => { const l = timers; timers = []; l.forEach(t => { if (!t.cleared) t.fn(); }); };
  const flushMicro = () => new Promise(r => setImmediate(r));
  const innerQ = () => {
    const p = decodeURIComponent($('out-path').value);
    const qi = p.indexOf('?');
    return new URLSearchParams(qi >= 0 ? p.slice(qi + 1) : '');
  };

  /* 1. 初始状态与凭据打码 */
  ok($('out-link').value.startsWith('vless://' + cred.id + '@node.example.com:443?'), '初始生成 VLESS 链接且连当前域名');
  ok($('out-path').value === CFG_PATH0 + '?ll=0&ed=2560', '初始 path 为 ll 在前、ed=2560 在末尾');
  ok($('path-token') && $('path-token').checked === false, 'Path Token 开关存在且默认关闭');
  ok($('id-uuid').textContent.includes('****') && !$('id-uuid').textContent.includes(cred.id), '凭据默认打码不直接展示全文');
  ok(!$('gen-btn').classList.contains('dirty') && $('nm').value === '', '初始非脏状态且默认备注为空');
  $('id-eye').fire('click');
  ok($('id-uuid').textContent === cred.id, '点击显示后展示完整凭据');
  $('id-eye').fire('click');
  ok($('id-uuid').textContent.includes('****'), '再次点击恢复打码');

  /* 2. 协议切换 */
  setRadio('proto', 'trojan');
  ok($('gen-btn').classList.contains('dirty'), '切换协议标脏');
  ok($('top-state').textContent === '未更新' && $('state').textContent === '未更新', '顶栏与输出栏状态统一为未更新');
  ok($('proto-tag').textContent === 'Trojan' && $('id-cred-key').textContent === 'Trojan 密码', '协议切换同步身份标签');
  $('gen-btn').fire('click');
  ok($('out-link').value.startsWith('trojan://' + encodeURIComponent(cred.pass) + '@node.example.com:443?'), 'Trojan 链接生成正确');
  ok($('out-link-label').textContent === 'Trojan 链接', '输出栏链接标题同步为 Trojan');

  /* 3. 出站卡片与粘贴链接自动拆分 */
  setRadio('ptype', 'h');
  ok($('f-proxy').classList.contains('open') && $('pscheme-wrap').hidden === false, '选 HTTP 备用展开凭据并显示协议开关');
  setRadio('ptype', 's5');
  ok($('pscheme-wrap').hidden === true, 'SOCKS5 下隐藏 http/https 开关');
  ok($('s5scheme-wrap').hidden === false && documentObj.querySelector('input[name="s5scheme"]:checked').value === 'socks5',
    'SOCKS5 卡片显示 socks5/socks5h 单选且默认 socks5://');
  setRadio('s5scheme', 'socks5h');
  $('pr-host').value = '1.2.3.4:1080';
  $('pr-user').value = '';
  $('pr-pass').value = '';
  $('gen-btn').fire('click');
  ok(innerQ().get('s5') === 'socks5h://1.2.3.4:1080', '选择 socks5h:// 后生成链接保留 socks5h 前缀');
  ok($('ptype-hint').innerHTML.includes('socks5h://'), 'SOCKS5 提示框显示当前选择的协议写法');
  setRadio('s5scheme', 'socks5');
  $('gen-btn').fire('click');
  ok(innerQ().get('s5') === 'socks5://1.2.3.4:1080', '切回 socks5:// 后生成链接回到 socks5 前缀');
  $('pr-link').value = 'socks5://alice:p%40ss@1.2.3.4:1081';
  $('pr-link').fire('input');
  runTimers();
  ok($('pr-host').value === '1.2.3.4:1081' && $('pr-user').value === 'alice' && $('pr-pass').value === 'p@ss',
    '粘贴代理链接自动拆分地址、用户名与密码并解码');
  $('pr-link').value = 'socks5h://dave:pw@9.8.7.6:1080';
  $('pr-link').fire('input');
  runTimers();
  ok(documentObj.querySelector('input[name="s5scheme"]:checked').value === 'socks5h' && $('pr-host').value === '9.8.7.6:1080',
    '粘贴 socks5h:// 链接自动选中 socks5h:// 选项');
  $('gen-btn').fire('click');
  ok(innerQ().get('s5') === 'socks5h://dave:pw@9.8.7.6:1080', '粘贴 socks5h 链接后生成的 s5 参数保留 socks5h://');
  setRadio('ptype', 'gh');
  $('pr-link').value = 'socks5://bob:123@[2001:db8::1]:1080';
  $('pr-link').fire('input');
  runTimers();
  ok(documentObj.querySelector('input[name="ptype"]:checked').value === 'g5' &&
    documentObj.querySelector('input[name="s5scheme"]:checked').value === 'socks5', '跨协议粘贴自动切换到对应全局卡片并同步写法');
  $('gen-btn').fire('click');
  eq(innerQ().get('g5'), 'socks5://bob:123@[2001:db8::1]:1080', 'IPv6 代理地址带括号写入 g5 参数');

  setRadio('ptype', 'gh');
  $('pr-link').value = 'https://carol:topsecret@proxy.local:8443';
  $('pr-link').fire('input');
  runTimers();
  ok(documentObj.querySelector('input[name="pscheme"]:checked').value === 'https', 'https 链接自动选中 https://');
  $('gen-btn').fire('click');
  eq(innerQ().get('gh'), 'https://carol:topsecret@proxy.local:8443', 'gh 参数保留 https:// 前缀');

  /* 4. 不静默退回直连 */
  setRadio('ptype', 's5');
  $('pr-host').value = '';
  $('gen-btn').fire('click');
  ok($('out-link').value === '' && $('out-err').textContent.includes('代理地址') && $('state').textContent === '参数有误' && $('top-state').textContent === '参数有误',
    '代理地址留空拒绝生成并标参数有误，不退回直连');
  setRadio('ptype', 'ip');
  $('ip-host').value = '9.9.9.9:443';
  $('ip-host').fire('input');
  $('gen-btn').fire('click');
  ok($('out-link').value !== '' && innerQ().get('ip') === '9.9.9.9:443', '补全 proxyip 地址后正常生成');

  /* 5. 优选地址与 SNI/Host 分离、多档位 */
  setRadio('ptype', 'direct');
  setRadio('ll', '2');
  const altPath = CFG_PATHS[1] || CFG_PATH0;
  setRadio('path', altPath);
  $('sv-addr').value = '104.16.1.1';
  $('sv-port').value = '8443';
  $('nm').value = '测试节点';
  $('gen-btn').fire('click');
  ok($('out-link').value.includes('@104.16.1.1:8443?'), '链接连接地址用优选地址与端口');
  ok($('out-link').value.includes('sni=node.example.com') && $('out-link').value.includes('host=node.example.com'),
    'SNI 与 WS Host 保持 Worker 域名');
  ok(innerQ().get('ll') === '2' && decodeURIComponent($('out-path').value).startsWith(altPath), '档位与路径卡片写入查询串');

  /* 6. 导出配置与链接一致 */
  context.URL.createObjectURL = blob => { if (blob.parts) lastBlobText = blob.parts.join(''); return 'blob:x'; };
  $('expsb').fire('click');
  const sb = JSON.parse(lastBlobText);
  ok(sb.outbounds[0].type === 'trojan' && sb.outbounds[0].server === '104.16.1.1' && sb.outbounds[0].server_port === 8443,
    'sing-box 导出协议、优选地址与端口正确');
  ok(sb.outbounds[0].tls.server_name === 'node.example.com' && sb.outbounds[0].transport.path === $('out-path').value,
    'sing-box 导出 SNI 与链接内层 path 完全一致');
  ok(sb.outbounds[0].transport.max_early_data === 2560 && sb.outbounds[0].transport.early_data_header_name === 'Sec-WebSocket-Protocol',
    'sing-box 导出带原生 Early Data 字段（max_early_data 与 Sec-WebSocket-Protocol）');
  ok(sb.outbounds[0].transport.path.endsWith('&ed=2560'), '非 token 模式下 ed 位于 path 查询串最后一位');
  $('expxr').fire('click');
  const xr = JSON.parse(lastBlobText);
  ok(xr.outbounds[0].protocol === 'trojan' && xr.outbounds[0].streamSettings.wsSettings.path === sb.outbounds[0].transport.path,
    'Xray 导出 ws path 与 sing-box 一致');

  /* 6b. Path Token 隐藏出站参数 */
  {
    setRadio('ptype', 's5');
    $('pr-link').value = 'socks5://alice:topsecret123@1.2.3.4:1081';
    $('pr-link').fire('input');
    runTimers();
    $('path-token').checked = true;
    $('path-token').fire('change');
    ok($('gen-btn').classList.contains('dirty'), '勾选 Path Token 后标记为待更新');
    $('gen-btn').fire('click');

    const tp = $('out-path').value;
    const curSelPath = documentObj.querySelector('input[name="path"]:checked').value;
    ok(tp.startsWith(curSelPath + '/') && tp.endsWith('?ed=2560'), 'token 链接为 路径/token?ed=2560 混合形态');
    ok(!tp.includes('topsecret123') && !tp.includes('1.2.3.4') && !tp.includes('socks5'), 'token 路径不含明文代理地址与密码');

    const m = core.matchRoute(tp.split('?')[0]);
    ok(m && m.token === true && m.params, '生成的 token 路径可被服务端 matchRoute 解出');
    eq(m.params.get('s5'), 'socks5://alice:topsecret123@1.2.3.4:1081', 'token 内代理链接与面板填写完全一致');
    const ps = core.parseStrategy(m.params);
    ok(ps.value && ps.value.localSocks && !ps.value.globalGW, 'token 策略经 parseStrategy 解析为 SOCKS5 备用');

    const u = new URL($('out-link').value);
    const linkPath = decodeURIComponent(u.searchParams.get('path'));
    ok(linkPath === tp, '分享链接内层 path 与 out-path 一致且为 token 路径');
    ok(!$('out-link').value.includes('topsecret123'), '整条分享链接不含明文代理密码');

    $('expsb').fire('click');
    const tsb = JSON.parse(lastBlobText);
    eq(tsb.outbounds[0].transport.path, tp, 'token 模式下 sing-box 导出 path 与链接一致');
    ok(!lastBlobText.includes('topsecret123'), 'token 模式下 sing-box 导出文件不含明文代理密码');
    eq(tsb.outbounds[0].transport.max_early_data, 2560, 'token 模式下 sing-box 仍开启原生 Early Data');

    $('expxr').fire('click');
    const txr = JSON.parse(lastBlobText);
    eq(txr.outbounds[0].streamSettings.wsSettings.path, tp, 'token 模式下 Xray 导出 path 与链接一致');

    $('pr-pass').value = 'x'.repeat(1100);
    $('gen-btn').fire('click');
    ok($('out-path').value === '' && $('out-err').textContent.includes('1024'), '超长 token 触发 1024 长度护栏');
    $('pr-pass').value = 'topsecret123';

    $('path-token').checked = false;
    $('path-token').fire('change');
    $('gen-btn').fire('click');
    ok($('out-path').value.indexOf('?ll=') > 0 && !core.matchRoute($('out-path').value.split('?')[0]).token,
      '取消勾选后恢复普通查询串路径');
  }

  /* 7. 二维码、主题、重置、锁定 */
  fetchUrls = [];
  $('qr-gen').fire('click');
  await flushMicro(); await flushMicro();
  ok(fetchUrls.length === 1 && fetchUrls[0].startsWith('https://qr.tgds.eu.org/api/qrcode?text=') && fetchUrls[0].includes('format=svg'),
    '二维码按需请求自建 SVG 接口');
  ok($('qr-img').hidden === false && $('qr-img').src.startsWith('blob:'), '二维码 Blob 图片展示');
  $('qr-img').fire('click');
  ok($('qr-zoom').classList.contains('open'), '二维码点击放大弹层开启');

  $('theme-btn').fire('click');
  $('theme-btn').fire('click');
  ok(storeLS['ui-theme'] === 'dark' && documentObj.documentElement.classList.contains('theme-dark'), '主题切换写入中性的 ui-theme 并生效');

  $('path-token').checked = true;
  $('reset-btn').fire('click');
  ok($('out-link').value.startsWith('vless://' + cred.id + '@node.example.com:443') &&
    documentObj.querySelector('input[name="ptype"]:checked').value === 'direct' &&
    documentObj.querySelector('input[name="s5scheme"]:checked').value === 'socks5' &&
    $('path-token').checked === false, '重置恢复纯直连 VLESS、socks5:// 默认写法并关闭 Path Token');

  /* ── Token 工具：双向实时同步 + 反向解析 + 主面板回填 ── */
  ok(html.includes('id="tool-menu-btn"') && html.includes('id="tool-modal"') &&
    html.includes('id="tm-strategy"') && html.includes('id="tm-token"') && html.includes('id="rp-input"'),
    '顶栏工具菜单与新版双页签 Token 工具弹窗已渲染');

  $('tool-menu-btn').fire('click');
  ok($('tool-menu').hidden === false && $('tool-menu-btn').getAttribute('aria-expanded') === 'true', '点击工具按钮展开下拉菜单');
  fetchUrls = [];
  $('tool-token-btn').fire('click');
  ok($('tool-menu').hidden === true && $('tool-modal').classList.contains('open'), '点击 Token 工具打开弹窗并收起菜单');
  ok(!$('tm-pane-sync').hidden && $('tm-pane-parse').hidden, '弹窗默认打开「Token 双向同步」页签');
  eq($('tm-uuid').value, cred.id, '工具默认密钥为本节点 UUID');
  ok($('tm-strategy').value === 'll=0' && /^[A-Za-z0-9_-]+$/.test($('tm-token').value), '首次打开自动以主面板当前参数生成示例 Token');

  // 1. 策略串 -> Token 实时编码（直接写原始代理地址，含密码特殊字符）
  const looseStrategy = 'll=2&s5=socks5://alice:p@ss@1.2.3.4:1081';
  $('tm-strategy').value = looseStrategy;
  $('tm-strategy').fire('input');
  const encTok = $('tm-token').value;
  ok(/^[A-Za-z0-9_-]+$/.test(encTok) && encTok.length > 10, '输入原始代理策略串无需手工编码即可实时生成 base64url Token');
  eq($('tm-strategy').value, looseStrategy, '实时编码不改动用户正在输入的策略串文本');
  ok($('tm-fullpath').value.startsWith(CFG_PATH0 + '/' + encTok + '?ed=2560'), '实时生成完整 Path 为 接入路径/token?ed=2560');
  ok($('tm-verdict').classList.contains('ok'), '合法策略体检结论为可通过');
  ok($('tm-detail').innerHTML.includes('SOCKS5 备用') && $('tm-detail').innerHTML.includes('1.2.3.4:1081') && $('tm-detail').innerHTML.includes('alice'),
    '解码明细显示代理类型、地址与用户名');
  ok(!$('tm-detail').innerHTML.includes('p@ss') && $('tm-detail').innerHTML.includes('••••••'), '密码默认打码不直接显示');
  $('tm-eye').fire('click');
  ok($('tm-detail').innerHTML.includes('p@ss'), '点击显示凭据后展示解码后的密码');
  ok(decodeURIComponent($('tm-link').value).includes('path=' + $('tm-fullpath').value), '右侧预览链接 path 与完整 Path 一致');

  const routeInfo = core.matchRoute(CFG_PATH0 + '/' + encTok);
  ok(routeInfo && routeInfo.token && routeInfo.params, '服务端 matchRoute 能把工具生成的 Token 解析为 token 模式');
  eq(routeInfo.params.get('ll'), '2', '服务端解码出正确档位 ll=2');
  eq(routeInfo.params.get('s5'), 'socks5://alice:p%40ss@1.2.3.4:1081', '工具内部代理 URL 编码与主面板 buildProxyUrl 完全一致（密码只编码一次）');
  const hs1 = await index.fetch(wsReq($('tm-fullpath').value), ENV);
  eq(hs1.status, 101, '双向同步页实时生成的 Token Path 可被服务端真实握手接受（101）');
  if (hs1.webSocket) hs1.webSocket.close();

  // 密码含 & 不会被参数分隔符截断
  $('tm-strategy').value = 's5=socks5://u:p&ss@1.2.3.4:1080';
  $('tm-strategy').fire('input');
  const routeAmp = core.matchRoute($('tm-fullpath').value.split('?')[0]);
  eq(routeAmp.params.get('s5'), 'socks5://u:p%26ss@1.2.3.4:1080', '密码中包含 & 时按非键值分隔处理并正确编码');

  // 2. Token -> 策略串 反向实时同步
  const backToken = $('tm-token').value;
  $('tm-strategy').value = 'll=1';
  $('tm-strategy').fire('input');
  $('tm-token').value = backToken;
  $('tm-token').fire('input');
  eq(new URLSearchParams($('tm-strategy').value).get('s5'), 'socks5://u:p%26ss@1.2.3.4:1080', '修改 Token 框立即反向解码并同步覆盖上方策略串');

  // 坏 Token 不清掉已写策略串，且清空派生链接防误复制；改 UUID 按最后编辑侧（Token）重算
  $('tm-token').value = backToken + '!';
  $('tm-token').fire('input');
  ok($('tm-token').getAttribute('aria-invalid') === 'true' && $('tm-verdict').classList.contains('bad') &&
    $('tm-verdict').textContent.includes('解码失败') && $('tm-fullpath').value === '', '截断/篡改 Token 标红报错并清空 Path 与链接预览');
  ok($('tm-strategy').value.includes('s5='), 'Token 解码失败时保留上方已写策略串不被清空');

  $('tm-token').value = encTok;
  $('tm-token').fire('input');
  $('tm-uuid').value = '11111111-2222-4333-8444-555555555555';
  $('tm-uuid').fire('input');
  ok($('tm-verdict').classList.contains('bad') && $('tm-verdict').textContent.includes('解码失败'), '改 UUID 时按最后编辑的 Token 侧重算，密钥不符报错不吐乱码');
  $('tm-reset-uuid').fire('click');
  eq($('tm-uuid').value, cred.id, '点「本节点」恢复默认密钥 UUID');
  ok($('tm-verdict').classList.contains('ok'), '恢复正确 UUID 后自动按 Token 重算并解码通过');
  eq(new URLSearchParams($('tm-strategy').value).get('s5'), 'socks5://alice:p%40ss@1.2.3.4:1081', '恢复 UUID 后策略串内容准确还原');

  $('tm-uuid').value = 'not-a-uuid';
  $('tm-uuid').fire('input');
  ok($('tm-verdict').textContent.includes('UUID 格式不正确'), '非法格式 UUID 明确提示格式错误');
  $('tm-reset-uuid').fire('click');

  // 3. 体检红线：互斥、未知键、非法档位与服务端 404 行为一致
  $('tm-strategy').value = 'g5=socks5://1.2.3.4:1080&h=http://5.6.7.8:8080';
  $('tm-strategy').fire('input');
  ok($('tm-verdict').classList.contains('bad') && $('tm-verdict').textContent.includes('404') && $('tm-token').value !== '',
    '互斥组合体检明确提示服务端 404（即使 Token 本身可编码）');
  const badHs = await index.fetch(wsReq($('tm-fullpath').value), ENV);
  eq(badHs.status, 404, '互斥策略 Token 在服务端实测握手返回 404（体检预判准确）');

  $('tm-strategy').value = 'foo=bar';
  $('tm-strategy').fire('input');
  ok($('tm-verdict').classList.contains('bad') && $('tm-verdict').textContent.includes('策略键'), '不含已知策略键时体检提示服务端 decodeToken 会拒绝');
  $('tm-strategy').value = 'll=9';
  $('tm-strategy').fire('input');
  ok($('tm-verdict').classList.contains('bad') && $('tm-verdict').textContent.includes('ll=9'), '非法 ll 档位值体检标红');

  $('tm-path-prefix').value = '/custom/prefix';
  $('tm-path-prefix').fire('input');
  ok($('tm-fullpath').value.startsWith('/custom/prefix/'), '修改预览接入路径前缀后完整 Path 立即跟随更新');
  $('tm-path-prefix').value = CFG_PATH0;
  $('tm-path-prefix').fire('input');

  // 4. 快捷组装小工具
  $('tm-clear').fire('click');
  ok($('tm-strategy').value === '' && $('tm-token').value === '' && $('tm-verdict').classList.contains('info'), '清空按钮同时清空策略串与 Token');
  $('tm-b-ll').value = '2';
  $('tm-b-type').value = 's5';
  $('tm-b-val').value = 'socks5://bob:pass%40x@5.6.7.8:1080';
  $('tm-b-add').fire('click');
  ok($('tm-strategy').value.includes('ll=2') && $('tm-strategy').value.includes('s5=socks5://bob:pass@x@5.6.7.8:1080') && $('tm-verdict').classList.contains('ok'),
    '快捷组装自动拆分代理链接并合并 ll 与出站参数');
  const routeBuilder = core.matchRoute($('tm-fullpath').value.split('?')[0]);
  eq(routeBuilder.params.get('s5'), 'socks5://bob:pass%40x@5.6.7.8:1080', '快捷组装含特殊字符密码生成 Token 后服务端参数精确还原');

  $('tm-b-type').value = 'h';
  $('tm-b-val').value = 'socks5://1.2.3.4:1080';
  const beforeMismatch = $('tm-strategy').value;
  $('tm-b-add').fire('click');
  ok($('tm-b-hint').textContent.includes('不符') && $('tm-strategy').value === beforeMismatch, '快捷组装拦截代理协议与所选类型不符的写入');

  $('tm-b-type').value = 's5';
  $('tm-b-val').value = 'socks5h://dave:pw@9.8.7.6:1080';
  $('tm-b-add').fire('click');
  ok($('tm-strategy').value.includes('s5=socks5h://dave:pw@9.8.7.6:1080') && $('tm-verdict').classList.contains('ok'),
    '快捷组装粘贴 socks5h:// 链接保留 socks5h 写法且校验通过');
  $('tm-b-val').value = '9.8.7.6:1080';
  $('tm-b-add').fire('click');
  ok($('tm-strategy').value.includes('s5=socks5://9.8.7.6:1080'), '快捷组装纯 host:port 默认补 socks5://');

  $('tm-b-type').value = 'direct';
  $('tm-b-val').value = '';
  $('tm-b-add').fire('click');
  ok($('tm-strategy').value.indexOf('s5=') === -1 && $('tm-verdict').classList.contains('ok'), '快捷组装选纯直连清除全部出站参数');

  setRadio('ptype', 'gh');
  setRadio('pscheme', 'https');
  $('pr-host').value = '9.9.9.9:8080';
  $('pr-user').value = 'u1';
  $('pr-pass').value = 'pw1';
  setRadio('ll', '1');
  $('tm-from-form').fire('click');
  ok($('tm-strategy').value.includes('ll=1') && $('tm-strategy').value.includes('gh=https://u1:pw1@9.9.9.9:8080') && $('tm-verdict').classList.contains('ok'),
    '「导入主面板当前配置」把面板表单准确转成可读策略串');
  $('reset-btn').fire('click');

  // 5. 应用到主面板并生成链接（含异密钥保护、多路组合保护）
  $('tm-uuid').value = '11111111-2222-4333-8444-555555555555';
  $('tm-uuid').fire('input');
  $('tm-apply').fire('click');
  ok($('tool-modal').classList.contains('open') && $('tm-apply-status').textContent.includes('密钥 UUID') && $('tm-apply-status').classList.contains('bad'),
    '非本节点 UUID 密钥直接回填被拦截并说明原因（防止静默换密钥）');
  $('tm-reset-uuid').fire('click');

  $('tm-strategy').value = looseStrategy;
  $('tm-strategy').fire('input');
  $('tm-path-prefix').value = CFG_PATH0;
  $('tm-path-prefix').fire('input');
  $('tm-apply').fire('click');
  ok(!$('tool-modal').classList.contains('open'), '回填成功后自动关闭工具弹窗');
  ok($('path-token').checked === true, '回填后主面板自动勾选 Path Token');
  eq(documentObj.querySelector('input[name="ptype"]:checked').value, 's5', '回填 s5 策略后主面板选卡为 SOCKS5 备用');
  eq(documentObj.querySelector('input[name="ll"]:checked').value, '2', '回填后主面板档位为 ll=2');
  eq($('pr-host').value, '1.2.3.4:1081', '回填后主面板代理地址正确');
  eq($('pr-user').value, 'alice', '回填后主面板用户名正确');
  eq($('pr-pass').value, 'p@ss', '回填后主面板密码精确解码');
  ok($('out-path').value.startsWith(CFG_PATH0 + '/') && $('out-path').value.endsWith('?ed=2560') && !$('gen-btn').classList.contains('dirty'),
    '回填后主面板立即重新生成链接（非脏状态）');
  const hs2 = await index.fetch(wsReq($('out-path').value), ENV);
  eq(hs2.status, 101, '回填主面板后生成的链接 Path 服务端握手 101');
  if (hs2.webSocket) hs2.webSocket.close();
  ok(!$('panel-toast').hidden && $('panel-toast').textContent.includes('已开启 Path Token'), '回填成功弹出主面板结果提示条');

  // 服务端允许多路局部并存，但主面板单选表达不了 -> 不静默覆盖
  $('tool-token-btn').fire('click');
  $('tm-strategy').value = 's5=socks5://1.2.3.4:1080&h=http://5.6.7.8:8080';
  $('tm-strategy').fire('input');
  ok($('tm-verdict').classList.contains('ok'), 's5+h 多路局部策略服务端体检本身合法');
  const ptypeBeforeBlock = documentObj.querySelector('input[name="ptype"]:checked').value;
  $('tm-apply').fire('click');
  ok($('tool-modal').classList.contains('open') && $('tm-apply-status').textContent.includes('多路局部备用') &&
    documentObj.querySelector('input[name="ptype"]:checked').value === ptypeBeforeBlock,
    '多路局部备用无法被主面板单选表达时拒绝回填并保持原表单不变');

  // 6. 页签切换 + 链接反向解析字段拆分与逐行复制
  $('tm-tab-parse').fire('click');
  ok($('tm-pane-sync').hidden && !$('tm-pane-parse').hidden && $('tm-tab-parse').getAttribute('aria-selected') === 'true',
    '切换到「链接反向解析」页签并更新 aria-selected');

  const rpTokPath = CFG_PATH0 + '/' + encTok + '?ed=2560';
  const rpLink = 'vless://' + cred.id + '@node.example.com:443?security=tls&sni=node.example.com&host=node.example.com&type=ws&path=' +
    encodeURIComponent(rpTokPath) + '#' + encodeURIComponent('香港优选 01');
  $('rp-input').value = rpLink;
  $('rp-input').fire('input');
  eq($('rp-v-proto').value, 'VLESS', '反向解析拆出协议');
  eq($('rp-v-cred').value, cred.id, '反向解析拆出 UUID');
  eq($('rp-v-server').value, 'node.example.com:443', '反向解析拆出服务器地址端口');
  eq($('rp-v-name').value, '香港优选 01', '反向解析解码备注名');
  eq($('rp-v-prefix').value, CFG_PATH0, '反向解析识别接入路径前缀');
  eq($('rp-v-token').value, encTok, '反向解析拆出 Token 尾段');
  ok($('rp-verdict').classList.contains('ok') && $('rp-apply').disabled === false && $('rp-to-sync').disabled === false,
    '合法 Token 链接解析后体检通过并开放回填/同步按钮');
  ok(!$('rp-detail').innerHTML.includes('p@ss') && $('rp-detail').innerHTML.includes('••••••'), '反向解析明细密码默认打码');
  $('rp-eye').fire('click');
  ok($('rp-detail').innerHTML.includes('p@ss'), '反向解析显示凭据开关生效');

  $('rp-c-server').fire('click');
  await flushMicro();
  eq($('rp-c-server').textContent, '已复制', '每行独立复制按钮触发复制成功反馈');

  // 外层查询串忽略提示（Token 模式）
  $('rp-input').value = CFG_PATH0 + '/' + encTok + '?g5=' + encodeURIComponent('socks5://evil:1080');
  $('rp-input').fire('input');
  ok($('rp-v-strategy').value.indexOf('evil') === -1 && $('rp-meta').textContent.includes('忽略外层') && $('rp-verdict').classList.contains('ok'),
    'Token 模式下外层 ? 参数被忽略并给出提示（与服务端一致）');

  // 多级尾段按普通路径查询串处理（与服务端 matchRoute 一致）
  $('rp-input').value = CFG_PATH0 + '/a/b?ll=1';
  $('rp-input').fire('input');
  ok($('rp-verdict').classList.contains('info') && $('rp-v-strategy').value === 'll=1', '多级尾段识别为普通路径并读取查询串参数（与服务端一致）');

  // 末尾空斜杠服务端实测 404，工具同步标 bad
  $('rp-input').value = CFG_PATH0 + '/';
  $('rp-input').fire('input');
  const hsSlash = await index.fetch(wsReq(CFG_PATH0 + '/'), ENV);
  eq(hsSlash.status, 404, '验证服务端对前缀后空斜杠确实返回 404');
  ok($('rp-verdict').classList.contains('bad') && $('rp-verdict').textContent.includes('空斜杠') && $('rp-apply').disabled,
    '工具同步标出空斜杠 404 并禁用回填');

  $('rp-input').value = '/not-a-prefix/abc';
  $('rp-input').fire('input');
  ok($('rp-verdict').classList.contains('bad') && $('rp-apply').disabled === true, '非预设接入前缀路径标 404 并禁用回填');

  // 7. 普通查询串链接一键转 Token + 回填主面板闭环
  const plainPath = CFG_PATH0 + '?ll=3&s5=' + encodeURIComponent('socks5://7.7.7.7:1080');
  const plainLink = 'vless://' + cred.id + '@node.example.com:443?security=tls&type=ws&path=' + encodeURIComponent(plainPath) + '#普通查询';
  $('rp-input').value = plainLink;
  $('rp-input').fire('input');
  ok($('rp-verdict').classList.contains('info') && $('rp-v-strategy').value.includes('ll=3') && $('rp-v-token').value.includes('未使用 Token'),
    '普通查询串链接标明未使用 Token 且可直接拆出参数');
  $('rp-to-sync').fire('click');
  ok(!$('tm-pane-sync').hidden && $('tm-pane-parse').hidden, '「送到双向同步页」自动切回同步页签');
  ok($('tm-token').value !== '' && $('tm-verdict').classList.contains('ok') && $('tm-strategy').value.includes('ll=3'),
    '明文查询串送入同步页后实时转为合法 Token');
  const hsConverted = await index.fetch(wsReq($('tm-fullpath').value), ENV);
  eq(hsConverted.status, 101, '查询串转 Token 后的 Path 服务端握手 101');
  if (hsConverted.webSocket) hsConverted.webSocket.close();

  // 反向解析直接回填主面板（含优选地址/端口/备注/Trojan 或 https 代理）
  $('tm-tab-sync').fire('click');
  const fullStrategy = 'll=1&gh=https://u:p@8.8.8.8:443';
  $('tm-strategy').value = fullStrategy;
  $('tm-strategy').fire('input');
  const fpForBackfill = $('tm-fullpath').value;
  $('tm-tab-parse').fire('click');
  const backLink = 'vless://' + cred.id + '@1.1.1.1:2053?security=tls&sni=node.example.com&host=node.example.com&type=ws&path=' +
    encodeURIComponent(fpForBackfill) + '#' + encodeURIComponent('解析回填节点');
  $('rp-input').value = backLink;
  $('rp-input').fire('input');
  ok($('rp-verdict').classList.contains('ok'), '待回填的节点链接解析体检通过');
  $('rp-apply').fire('click');
  ok(!$('tool-modal').classList.contains('open'), '反向解析回填成功后关闭弹窗');
  eq($('sv-addr').value, '1.1.1.1', '回填保留链接服务器地址为优选地址');
  eq($('sv-port').value, '2053', '回填保留链接服务器端口');
  eq($('nm').value, '解析回填节点', '回填保留链接备注名称');
  eq(documentObj.querySelector('input[name="ptype"]:checked').value, 'gh', '回填 gh 参数映射为 HTTP 全局卡片');
  eq(documentObj.querySelector('input[name="pscheme"]:checked').value, 'https', '回填 https:// 代理保留 TLS 协议开关');
  eq($('pr-host').value, '8.8.8.8:443', '回填 HTTP 全局代理地址正确');
  ok($('out-link').value.indexOf('@1.1.1.1:2053') !== -1 && $('out-link').value.includes(encodeURIComponent('解析回填节点')),
    '回填后生成的链接包含正确的服务器地址与备注');
  const hsBack = await index.fetch(wsReq($('out-path').value), ENV);
  eq(hsBack.status, 101, '反向解析回填后生成的链接 Path 服务端握手 101');
  if (hsBack.webSocket) hsBack.webSocket.close();

  // 异节点 VLESS 链接自动切换密钥 UUID 解码
  const otherUuid = '11111111-2222-4333-8444-555555555555';
  $('tm-tab-sync').fire('click');
  $('tm-uuid').value = otherUuid;
  $('tm-uuid').fire('input');
  $('tm-strategy').value = 'll=3';
  $('tm-strategy').fire('input');
  const otherPath = $('tm-fullpath').value;
  $('tm-tab-parse').fire('click');
  $('rp-input').value = 'vless://' + otherUuid + '@other.example.com:443?security=tls&type=ws&path=' + encodeURIComponent(otherPath) + '#外部节点';
  $('rp-input').fire('input');
  ok($('tm-uuid').value === otherUuid && $('rp-verdict').classList.contains('ok') && $('rp-v-strategy').value === 'll=3',
    '粘贴其他节点 VLESS 链接自动使用其 UUID 解码 Token 成功');
  ok($('rp-backfill-note').textContent.includes('链接 UUID 与本节点不同'), '异节点链接明确提示回填后将换用本节点凭据');
  eq(fetchUrls.length, 0, 'Token 工具全程零网络请求');

  // 反向解析回填保留 socks5h:// 写法
  $('tm-tab-sync').fire('click');
  $('tm-reset-uuid').fire('click');
  $('tm-strategy').value = 'll=1&s5=socks5h://u:p@1.2.3.4:1080';
  $('tm-strategy').fire('input');
  const fpS5h = $('tm-fullpath').value;
  $('tm-tab-parse').fire('click');
  $('rp-input').value = fpS5h;
  $('rp-input').fire('input');
  ok($('rp-verdict').classList.contains('ok'), 'socks5h 策略 Token 反向解析校验通过');
  $('rp-apply').fire('click');
  ok(documentObj.querySelector('input[name="s5scheme"]:checked').value === 'socks5h' && $('pr-host').value === '1.2.3.4:1080',
    '反向解析应用后主面板选中 socks5h:// 选项');
  ok(!$('tool-modal').classList.contains('open') && core.matchRoute($('out-path').value.split('?')[0]).params.get('s5') === 'socks5h://u:p@1.2.3.4:1080',
    '反向解析应用后生成的 Token 路径保留 socks5h:// 前缀');

  // 弹窗关闭防误触、滚动位置恢复与 Esc 分层处理
  $('tm-close').fire('click');
  ok(!$('tool-modal').classList.contains('open'), '点关闭按钮关闭工具弹窗');
  $('tool-token-btn').fire('click');
  const modalEl = $('tool-modal');
  modalEl.fire('pointerdown', { target: modalEl });
  modalEl.fire('pointerup', { target: $('tm-close') });
  modalEl.fire('click', { target: modalEl });
  ok(modalEl.classList.contains('open'), '按下在遮罩、松开在弹窗内不关闭弹窗（防拖选误触）');
  modalEl.fire('pointerdown', { target: $('tm-close') });
  modalEl.fire('pointerup', { target: modalEl });
  modalEl.fire('click', { target: modalEl });
  ok(modalEl.classList.contains('open'), '按下在弹窗内、松开在遮罩不关闭弹窗');
  modalEl.fire('pointerdown', { target: modalEl });
  modalEl.fire('pointerup', { target: modalEl });
  modalEl.fire('click', { target: modalEl });
  ok(!modalEl.classList.contains('open'), '按下与松开都落在遮罩上才关闭弹窗');

  $('tool-token-btn').fire('click');
  $('tm-pane-sync').scrollTop = 240;
  $('tm-close').fire('click');
  $('tool-token-btn').fire('click');
  ok($('tm-pane-sync').scrollTop === 240, '重新打开弹窗恢复上次滚动位置');

  let blurred = false;
  $('tm-strategy').blur = function () { blurred = true; };
  documentObj.activeElement = $('tm-strategy');
  (winListeners.keydown || []).forEach(fn => fn({ key: 'Escape', isComposing: true }));
  ok($('tool-modal').classList.contains('open') && !blurred, '输入法组合期间 Esc 不关闭弹窗也不退焦点');
  (winListeners.keydown || []).forEach(fn => fn({ key: 'Escape' }));
  ok($('tool-modal').classList.contains('open') && blurred, '焦点在输入框时第一次 Esc 只退出焦点');
  documentObj.activeElement = documentObj.body;
  (winListeners.keydown || []).forEach(fn => fn({ key: 'Escape' }));
  ok(!$('tool-modal').classList.contains('open'), '再按一次 Esc 关闭工具弹窗');
  documentObj.activeElement = undefined;
  $('reset-btn').fire('click');

  setRadio('ptype', 'gh');
  ok($('ptype-hint').innerHTML.includes('hint-list') && $('ptype-hint').innerHTML.includes('HTTP 全局'),
    '出站提示框渲染结构化标题、要点列表与适用场景说明');
  setRadio('pscheme', 'https');
  ok($('ptype-hint').classList.contains('warn') && $('ptype-hint').innerHTML.includes('证书'),
    'HTTP 全局切 https:// 时提示框变黄并说明证书校验');
  $('pr-host').value = '1.2.3.4:8080';
  $('path-token').checked = true;
  $('gen-btn').fire('click');
  ok($('sum-token').textContent === 'Path Token', '勾选 Path Token 后生成同步更新右侧参数形态摘要');
  const beforeShortcut = $('out-link').value;
  $('nm').value = '快捷键测试';
  (winListeners.keydown || []).forEach(fn => fn({ key: 'Enter', ctrlKey: true, preventDefault() {} }));
  ok($('out-link').value !== beforeShortcut && $('out-link').value.includes(encodeURIComponent('快捷键测试')) && !$('gen-btn').classList.contains('dirty'),
    'Ctrl+Enter 快捷键触发重新生成链接');

  fetchUrls = [];
  $('lock-btn').fire('click');
  await flushMicro();
  ok(fetchUrls[0] === '/auth/logout', '锁定按钮请求注销会话');
}

/* ══ G. 构建产物冒烟 ═════════════════════════════════════════
 *
 * 上面测的是 src/ 下的源码，真正部署的是打包后的 _worker.js。
 * 这里把产物原样载入跑一遍，确认打包器把模块包成 IIFE、把 config 提升到顶部、
 * 把门面站与面板资源内嵌之后，行为与源码一致。 */
G('产物冒烟');
{
  const prod = readFileSync(join(ROOT, '_worker.js'), 'utf8')
    .replace(/from 'cloudflare:sockets'/g, "from './sockets.mjs'");
  writeFileSync(join(SIM, 'worker.mjs'), prod, 'utf8');
  const w = (await import(pathToFileURL(join(SIM, 'worker.mjs')).href)).default;

  const r1 = await w.fetch(new Request('https://x/'), {}, undefined);
  eq(r1.status, 200, '产物首页 200');
  ok((await r1.text()).includes('SuperBuddy'), '产物首页是门面站');

  const r2 = await w.fetch(new Request('https://x/nope'), {}, undefined);
  eq(r2.status, 404, '产物未知路径 404');
  ok((await r2.text()).includes('<base href="/">'), '产物 404 注入了 base href');

  const r3 = await w.fetch(new Request('https://x/?panel=' + cred.panelKey), {}, undefined);
  ok((await r3.text()).includes('name="pin"'), '产物面板入口回登录页');

  const r4 = await w.fetch(new Request('https://x/health'), {}, undefined);
  eq(r4.status, 200, '产物 /health 200');

  const r5 = await w.fetch(new Request('https://x/api/v1/chat', { headers: { Upgrade: 'websocket' } }), {}, undefined);
  eq(r5.status, 101, '产物握手 101');

  const client = r5.webSocket;
  const got = [];
  client.addEventListener('message', e => got.push(e.data));
  client.send(vlessHead(1, new Uint8Array([1, 1, 1, 1]), 443, enc.encode('product-echo')));
  const done = await waitFor(() => got.length >= 2);
  ok(done, '产物隧道回显走通', `收到 ${got.length} 帧`);
  if (done) eq(Buffer.from(got[1]).toString(), 'product-echo', '产物隧道回显内容');
  client.close();
}

/* ══ 结果 ═══════════════════════════════════════════════════ */

rmSync(SIM, { recursive: true, force: true });

console.log(`\n通过 ${pass} 项`);
if (fails.length) {
  console.log(`失败 ${fails.length} 项：\n`);
  for (const f of fails) console.log('  ✗ ' + f);
  process.exit(1);
}
console.log('全部通过');
console.log('\n覆盖不到：边缘 TLS、真实 WS 升级握手、真实网络背压、平台并发出站限制。');
console.log('这部分必须部署后用客户端实测。');

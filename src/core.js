/**
 * SuperEdge-Pro 旗舰版 · 内核层
 *
 * 职责：协议解析 + 出站建连。不感知 HTTP、不持有会话状态、不写任何日志。
 *
 * 协议：VLESS 与 Trojan 共用一条接入路径，首包自动识别。
 *   VLESS   判据：第 1..16 字节等于节点 UUID
 *   Trojan  判据：前 56 字节等于 SHA-224(密码) 的十六进制串，且第 56、57 字节是 CRLF
 * 两者不会互相误判：Trojan 的哈希是 56 个 ASCII 十六进制字符，
 * 而 VLESS 的首字节只可能是 0 或 1。
 *
 * 两套 ATYP 编码不同（VLESS 1/2/3，Trojan 1/3/4），解析后统一归一化为
 * 1=IPv4 / 2=域名 / 3=IPv6，出站层永远看不到原始 ATYP 字节。
 */

import { connect } from 'cloudflare:sockets';
import { CFG, PROFILES, LL_MAP } from './config.js';

const ENC = new TextEncoder();
const DEC = new TextDecoder();

const S5_GREET_NOAUTH = new Uint8Array([5, 1, 0]);
const S5_GREET_AUTH = new Uint8Array([5, 2, 0, 2]);
const HTTP_TAIL = ENC.encode('User-Agent: Mozilla/5.0\r\nConnection: keep-alive\r\n\r\n');

/* 握手阶段代理返回的尾随数据（HTTP 隧道响应体、SOCKS5 应答多出的字节），
 * 用 WeakMap 挂在 socket 上，连上之后由会话层回放给客户端。 */
export const PREFIX_MAP = new WeakMap();

/* ══ 1. 协议层 ══════════════════════════════════════════════ */

const hexNibble = c => (c > 64 ? c + 9 : c) & 0xF;

/* UUID → 16 字节。顶层算一次，之后每个首包只做 16 次字节比较。 */
const idB = new Uint8Array(16);
for (let i = 0, p = 0, c, h; i < 16; i++) {
  c = CFG.id.charCodeAt(p++); if (c === 45) c = CFG.id.charCodeAt(p++);
  h = hexNibble(c);
  c = CFG.id.charCodeAt(p++); if (c === 45) c = CFG.id.charCodeAt(p++);
  idB[i] = (h << 4) | hexNibble(c);
}

const matchID = c => {
  for (let i = 0; i < 16; i++) if (c[1 + i] !== idB[i]) return false;
  return true;
};

/**
 * SHA-224 纯 JavaScript 实现。
 * Workers 的 crypto.subtle 不提供 SHA-224，只能自己算。
 * 移植自线上跑通的 Flash(Trojan) v1.0.3，常量表与初始值不得改动。
 */
function sha224(s) {
  const K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
  const r = (n, b) => ((n >>> b) | (n << (32 - b))) >>> 0;

  s = unescape(encodeURIComponent(s));
  const l = s.length * 8;
  s += String.fromCharCode(0x80);
  while ((s.length * 8) % 512 !== 448) s += String.fromCharCode(0);

  const h = [0xc1059ed8, 0x367cd507, 0x3070dd17, 0xf70e5939, 0xffc00b31, 0x68581511, 0x64f98fa7, 0xbefa4fa4];
  const hi = Math.floor(l / 0x100000000), lo = l & 0xFFFFFFFF;
  s += String.fromCharCode(
    (hi >>> 24) & 0xFF, (hi >>> 16) & 0xFF, (hi >>> 8) & 0xFF, hi & 0xFF,
    (lo >>> 24) & 0xFF, (lo >>> 16) & 0xFF, (lo >>> 8) & 0xFF, lo & 0xFF
  );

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
    h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + b) >>> 0;
    h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0; h[5] = (h[5] + f) >>> 0;
    h[6] = (h[6] + g) >>> 0; h[7] = (h[7] + h0) >>> 0;
  }

  let hex = '';
  for (let i = 0; i < 7; i++) {
    for (let j = 24; j >= 0; j -= 8) hex += ((h[i] >>> j) & 0xFF).toString(16).padStart(2, '0');
  }
  return hex;
}

/* Trojan 密码哈希：顶层算一次，56 字节小写十六进制 */
const PASS_HASH_BYTES = ENC.encode(sha224(CFG.pass).toLowerCase());

const matchTrojan = c => {
  for (let i = 0; i < 56; i++) if (c[i] !== PASS_HASH_BYTES[i]) return false;
  return c[56] === 0x0d && c[57] === 0x0a;
};

/**
 * 读取「[长度前缀?]地址」段。
 * domainAt / ipv6At 是该协议里域名与 IPv6 的 ATYP 取值 —— 两个协议这两处不同，
 * 读完之后统一归一化为 1=IPv4 / 2=域名 / 3=IPv6。
 */
const readAddr = (c, at, t, domainAt, ipv6At) => {
  let len, atyp, start = at;
  if (t === 1) { len = 4; atyp = 1; }
  else if (t === domainAt) {
    if (at >= c.length) return null;
    len = c[at]; atyp = 2; start = at + 1;
  }
  else if (t === ipv6At) { len = 16; atyp = 3; }
  else return null;
  const end = start + len;
  if (end > c.length) return null;
  return { atyp, addrBytes: c.subarray(start, end), end };
};

const formatAddr = (atyp, b) => {
  if (atyp === 1) return `${b[0]}.${b[1]}.${b[2]}.${b[3]}`;
  if (atyp === 2) return DEC.decode(b);
  return `[${Array.from({ length: 8 }, (_, i) => ((b[i * 2] << 8) | b[i * 2 + 1]).toString(16)).join(':')}]`;
};

/* VLESS 首部：[版本:1][UUID:16][附加长度:1][附加:n][命令:1][端口:2][ATYP:1][地址:var][载荷] */
const vlessParse = c => {
  const o = 19 + c[17];
  if (o + 3 > c.length) return null;
  if (c[o - 1] !== 1) return null;
  const port = (c[o] << 8) | c[o + 1];
  const a = readAddr(c, o + 3, c[o + 2], 2, 3);
  if (!a) return null;
  return { proto: 'vless', atyp: a.atyp, addrBytes: a.addrBytes, port, dataOffset: a.end };
};

/* Trojan 首部：[哈希:56][CRLF:2][命令:1][ATYP:1][地址:var][端口:2][CRLF:2][载荷] */
const trojanParse = c => {
  if (c[58] !== 1) return null;
  /* 58 是命令字节，59 是 ATYP，地址从 60 开始 */
  const a = readAddr(c, 60, c[59], 3, 4);
  if (!a) return null;
  const p = a.end;
  if (p + 4 > c.length) return null;
  const port = (c[p] << 8) | c[p + 1];
  if (c[p + 2] !== 0x0d || c[p + 3] !== 0x0a) return null;
  return { proto: 'trojan', atyp: a.atyp, addrBytes: a.addrBytes, port, dataOffset: p + 4 };
};

/** 首包是否为合法协议头（只做身份判定，不做完整解析）。 */
export const isHead = c => {
  if (!c || c.length < 24) return false;
  if (c.length >= 65 && matchTrojan(c)) return true;
  return matchID(c);
};

/**
 * 解析首包。成功返回 { proto, host, port, atyp, dataOffset }，失败返回 null。
 * host 已经是可直接用于建连的字符串，atyp 已归一化。
 */
export const relay = c => {
  if (!c || c.length < 24) return null;
  let r = null;
  if (c.length >= 65 && matchTrojan(c)) r = trojanParse(c);
  else if (matchID(c)) r = vlessParse(c);
  if (!r) return null;
  r.host = formatAddr(r.atyp, r.addrBytes);
  return r;
};

/* ══ 2. 代理地址解析 ════════════════════════════════════════ */

export const b64urlDecode = str => {
  let b64 = str.replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4) b64 += '=';
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

const decPart = s => {
  try { return decodeURIComponent(s); } catch { return s; }
};

const validPort = p => Number.isInteger(p) && p >= 1 && p <= 65535;

const parseAddressPort = (seg, dflt) => {
  if (!seg || typeof seg !== 'string') return null;
  let host, port;
  if (seg.startsWith('[')) {
    const m = seg.match(/^\[([^\]]+)\](?::(\d+))?$/);
    if (!m) return null;
    host = m[1];
    if (host.indexOf(':') === -1) return null;
    port = m[2] ? +m[2] : dflt;
  } else {
    const c = seg.indexOf(':');
    if (c === -1) {
      host = seg;
      port = dflt;
    } else {
      if (seg.indexOf(':', c + 1) !== -1) return null;
      host = seg.slice(0, c);
      const p = seg.slice(c + 1);
      if (!/^\d+$/.test(p)) return null;
      port = +p;
    }
  }
  if (!host || /[\s\\/?#@]/.test(host)) return null;
  if (!validPort(port)) return null;
  return [host, port];
};

const bytesToB64 = u8 => {
  let bin = '';
  for (let i = 0; i < u8.length; i++) bin += String.fromCharCode(u8[i]);
  return btoa(bin);
};

const parseAuthHost = (raw, dfltPort) => {
  let username = '', password = '', hostPart = raw;
  const at = raw.lastIndexOf('@');
  const hasAuth = at !== -1;
  if (hasAuth) {
    const authPart = raw.substring(0, at);
    hostPart = raw.substring(at + 1);
    const i = authPart.indexOf(':');
    if (i !== -1) {
      username = decPart(authPart.substring(0, i));
      password = decPart(authPart.substring(i + 1));
    } else {
      username = decPart(authPart);
    }
  }

  const hp = parseAddressPort(hostPart, dfltPort);
  if (!hp) return null;
  const cfg = { username, password, hostname: hp[0], port: hp[1] };

  if (hasAuth) {
    const ub = ENC.encode(username), pb = ENC.encode(password);
    if (ub.length > 255 || pb.length > 255) return null;
    const buf = new Uint8Array(3 + ub.length + pb.length);
    buf[0] = 1; buf[1] = ub.length; buf.set(ub, 2);
    buf[2 + ub.length] = pb.length; buf.set(pb, 3 + ub.length);
    cfg._s5Auth = buf;
    cfg._httpAuth = bytesToB64(ENC.encode(`${username}:${password}`));
  }
  return cfg;
};

const parseProxyURL = raw => {
  if (!raw) return null;
  const m = raw.match(/^(socks5h?|https?):\/\/(.+)$/i);
  if (!m) return null;
  const scheme = m[1].toLowerCase();
  const type = scheme.startsWith('socks5') ? 'S5' : 'H';
  const cfg = parseAuthHost(m[2], type === 'S5' ? 1080 : 8080);
  if (!cfg) return null;
  cfg.tls = scheme === 'https';
  return { type, cfg };
};

const parseIPv6Into = (s, buf, off) => {
  const str = s.startsWith('[') ? s.slice(1, -1) : s;
  const dbl = str.indexOf('::');
  let head, tail;
  if (dbl >= 0) {
    head = str.slice(0, dbl).split(':').filter(Boolean);
    tail = str.slice(dbl + 2).split(':').filter(Boolean);
  } else {
    head = str.split(':');
    tail = [];
  }
  const g = [...head];
  while (g.length < 8 - tail.length) g.push('0');
  g.push(...tail);
  for (let i = 0; i < 8; i++) {
    const n = parseInt(g[i] || '0', 16);
    buf[off + i * 2] = (n >> 8) & 0xff;
    buf[off + i * 2 + 1] = n & 0xff;
  }
};

/* ══ 3. 出站 · SOCKS5 ═══════════════════════════════════════ */

const buildS5Connect = (atyp, host, port) => {
  let len, hb = null;
  if (atyp === 1) len = 10;
  else if (atyp === 2) { hb = ENC.encode(host); len = 7 + hb.length; }
  else len = 22;

  const buf = new Uint8Array(len);
  buf[0] = 5; buf[1] = 1; buf[2] = 0;
  let o = 3;
  if (atyp === 1) {
    buf[o++] = 1;
    const p = host.split('.');
    buf[o++] = +p[0]; buf[o++] = +p[1]; buf[o++] = +p[2]; buf[o++] = +p[3];
  } else if (atyp === 2) {
    buf[o++] = 3; buf[o++] = hb.length; buf.set(hb, o); o += hb.length;
  } else {
    buf[o++] = 4; parseIPv6Into(host, buf, o); o += 16;
  }
  buf[o++] = (port >> 8) & 0xff;
  buf[o++] = port & 0xff;
  return buf;
};

const s5ReplyLen = r => {
  if (!r || r.length < 5) return -1;
  const t = r[3];
  if (t === 1) return 10;
  if (t === 4) return 22;
  if (t === 3) return 7 + r[4];
  return -1;
};

/* 读满 n 字节。SOCKS5 应答通常一次到达，但 TCP 分片时不能假定。 */
const readFull = async (r, n) => {
  let buf = new Uint8Array(0);
  while (buf.length < n) {
    const { value, done } = await r.read();
    if (done) throw new Error('S5 stream closed');
    if (!value || !value.byteLength) continue;
    const tmp = new Uint8Array(buf.length + value.length);
    tmp.set(buf); tmp.set(value, buf.length);
    buf = tmp;
    if (buf.length > 8192) throw new Error('S5 reply too large');
  }
  return buf;
};

async function s5Connect(atyp, host, port, cfg) {
  const { hostname, port: gp, _s5Auth } = cfg;
  const useAuth = !!_s5Auth;
  const sock = connect({ hostname, port: gp });
  if (sock.opened) await sock.opened;

  const w = sock.writable.getWriter();
  const r = sock.readable.getReader();
  try {
    await w.write(useAuth ? S5_GREET_AUTH : S5_GREET_NOAUTH);
    let resp = await readFull(r, 2);
    if (resp[1] === 0xff) throw new Error('S5 method rejected');
    if (resp[1] === 2) {
      if (!_s5Auth) throw new Error('S5 requires auth');
      await w.write(_s5Auth);
      resp = await readFull(r, 2);
      if (resp[1] !== 0) throw new Error('S5 auth failed');
    } else if (resp[1] !== 0) throw new Error('S5 method refused');

    await w.write(buildS5Connect(atyp, host, port));
    resp = await readFull(r, 5);
    if (resp[1] !== 0) throw new Error('S5 connect failed');

    const rl = s5ReplyLen(resp);
    if (rl < 0) throw new Error('S5 bad reply');
    if (rl > resp.length) {
      const more = await readFull(r, rl - resp.length);
      const merged = new Uint8Array(resp.length + more.length);
      merged.set(resp, 0);
      merged.set(more, resp.length);
      resp = merged;
    }

    /* 应答可能与首批数据同包到达，多出来的字节不能丢 */
    if (resp.byteLength > rl) PREFIX_MAP.set(sock, resp.slice(rl));
    return sock;
  } catch (e) {
    try { sock.close(); } catch {}
    throw e;
  } finally {
    try { w.releaseLock(); } catch {}
    try { r.releaseLock(); } catch {}
  }
}

/* ══ 4. 出站 · HTTP 隧道 ════════════════════════════════════ */

const findHeaderEnd = buf => {
  for (let i = 0; i + 3 < buf.length; i++) {
    if (buf[i] === 0x0d && buf[i + 1] === 0x0a && buf[i + 2] === 0x0d && buf[i + 3] === 0x0a) return i + 4;
  }
  return -1;
};

async function hTunnelConnect(host, port, cfg) {
  const { hostname, port: gp, _httpAuth, tls } = cfg;
  if (/[\r\n]/.test(host)) throw new Error('invalid target host');
  const sock = connect({ hostname, port: gp, secureTransport: tls ? 'on' : 'off' });
  if (sock.opened) await sock.opened;

  const target = host.includes(':') && !host.startsWith('[')
    ? `[${host}]:${port}`
    : `${host}:${port}`;
  const head = `CONNECT ${target} HTTP/1.1\r\nHost: ${target}\r\n` +
    (_httpAuth ? `Proxy-Authorization: Basic ${_httpAuth}\r\n` : '');
  const hb = ENC.encode(head);
  const req = new Uint8Array(hb.length + HTTP_TAIL.length);
  req.set(hb); req.set(HTTP_TAIL, hb.length);

  const w = sock.writable.getWriter();
  try {
    await w.write(req);
  } catch (e) {
    /* 写请求失败时连接还没有交给上层，必须在这里关掉，否则 socket 泄漏 */
    try { sock.close(); } catch {}
    throw e;
  } finally {
    try { w.releaseLock(); } catch {}
  }

  const r = sock.readable.getReader();
  let buf = new Uint8Array(0), locked = true;
  try {
    for (;;) {
      const { value, done } = await r.read();
      if (done) throw new Error('tunnel closed');
      if (!value || !value.byteLength) continue;
      const tmp = new Uint8Array(buf.length + value.length);
      tmp.set(buf); tmp.set(value, buf.length);
      buf = tmp;
      if (buf.length > 65536) throw new Error('tunnel resp too large');
      const idx = findHeaderEnd(buf);
      if (idx < 0) continue;
      const status = DEC.decode(buf.subarray(0, idx)).split('\r\n')[0];
      if (!/^HTTP\/1\.[01]\s+2\d\d/.test(status)) throw new Error('tunnel refused');
      locked = false;
      r.releaseLock();
      if (buf.length > idx) PREFIX_MAP.set(sock, buf.slice(idx));
      return sock;
    }
  } catch (e) {
    if (locked) { try { r.releaseLock(); } catch {} }
    try { sock.close(); } catch {}
    throw e;
  }
}

/* ══ 5. 出站 · 竞速 ═════════════════════════════════════════ */

const sproutDirect = (h, p) => {
  const s = connect({ hostname: h, port: p });
  return s.opened ? s.opened.then(() => s) : Promise.resolve(s);
};

const sproutIP = async ({ address, port }) => {
  const s = connect({ hostname: address, port });
  if (s.opened) await s.opened;
  return s;
};

/* 多路直连取最快的一路。落败的连接在自身建连成功时关闭，
 * 若一直连不上，则由 directLoserTimeout 兜底。 */
const raceDirect = (h, p, concur) => {
  if (concur <= 1) return sproutDirect(h, p);
  const ts = Array.from({ length: concur }, () => sproutDirect(h, p));
  return Promise.any(ts).then(w => {
    for (const t of ts) {
      let done = false;
      const closeIt = s => {
        if (done || s === w) return;
        done = true;
        try { s.close(); } catch {}
      };
      t.then(closeIt, () => { done = true; });
      setTimeout(() => { if (!done) t.then(closeIt, () => {}); }, CFG.directLoserTimeout);
    }
    return w;
  });
};

const closeResult = r => {
  try { (r?.sock ?? r)?.close(); } catch {}
};

const withTimeout = (fn, ms, label) => {
  let t0 = 0, expired = false;
  const p = Promise.resolve().then(fn);
  p.then(r => { if (expired) closeResult(r); }, () => {});
  const t = new Promise((_, rej) => {
    t0 = setTimeout(() => { expired = true; rej(new Error(label + ' timeout')); }, ms);
  });
  return Promise.race([p, t]).finally(() => { if (t0) clearTimeout(t0); });
};

/* 错峰竞速：第一路立刻发起，之后每隔 staggerMs 追加一路；
 * 任一路胜出即定，其余的在各自落定后关闭。 */
const raceHappy = (stages, staggerMs, totalMs, stageMs) => {
  return new Promise((resolve, reject) => {
    let settled = false, failed = 0, nextIdx = 0, timer = 0, deadline = 0;

    const cleanup = () => {
      if (timer) { clearTimeout(timer); timer = 0; }
      if (deadline) { clearTimeout(deadline); deadline = 0; }
    };
    const finish = r => {
      if (settled) { closeResult(r); return; }
      settled = true; cleanup(); resolve(r);
    };

    const launch = () => {
      if (settled) return;
      if (timer) { clearTimeout(timer); timer = 0; }
      if (nextIdx >= stages.length) return;
      const idx = nextIdx++;
      withTimeout(stages[idx], stageMs, 'stage' + idx).then(finish, () => {
        if (settled) return;
        failed++;
        if (failed === stages.length) { settled = true; cleanup(); reject(new Error('all stages failed')); return; }
        launch();
      });
      if (nextIdx < stages.length) timer = setTimeout(launch, staggerMs);
    };

    deadline = setTimeout(() => {
      if (settled) return;
      settled = true; cleanup(); reject(new Error('total timeout'));
    }, totalMs);

    launch();
  });
};

/* ══ 6. 出站 · 失败缓存与统一出口 ═══════════════════════════ */

const FAIL_CACHE = new Map();

const markFail = key => {
  const now = Date.now();
  if (FAIL_CACHE.has(key)) FAIL_CACHE.delete(key);
  else if (FAIL_CACHE.size >= CFG.failCacheMax) {
    const first = FAIL_CACHE.keys().next().value;
    if (first !== undefined) FAIL_CACHE.delete(first);
  }
  FAIL_CACHE.set(key, now + CFG.failTTL);
};

const isFailed = key => {
  const exp = FAIL_CACHE.get(key);
  if (!exp) return false;
  if (exp < Date.now()) { FAIL_CACHE.delete(key); return false; }
  return true;
};

/* 直连并发路数：常态 concur，上一轮出站整体失败后临时升到 concurBurst，
 * 一旦成功立刻回落。isolate 内共享，跨实例不共享。 */
let concurState = CFG.concur;

/**
 * 按策略建立到目标的连接。成功返回 socket，失败抛错。
 * 全局出站（g5/gh）独占，不参与竞速；其余情况下直连与备用线路错峰竞速。
 */
export const connectToTarget = (host, port, atyp, strategy) => {
  const { globalGW, localSocks, localHttp, gwIP, profile } = strategy;
  const { stagger, stageTimeout, totalTimeout } = profile;

  if (globalGW) {
    const fn = globalGW.type === 'S5'
      ? () => s5Connect(atyp, host, port, globalGW.cfg)
      : () => hTunnelConnect(host, port, globalGW.cfg);
    return withTimeout(fn, stageTimeout, 'globalGW');
  }

  const key = `${host}:${port}`;
  const mkStage = (fn, via) => () => fn().then(sock => ({ sock, via }));

  const directStage = mkStage(() => raceDirect(host, port, concurState), 'direct');
  const backups = [];
  if (localSocks) backups.push(mkStage(() => s5Connect(atyp, host, port, localSocks.cfg), 'backup'));
  if (localHttp) backups.push(mkStage(() => hTunnelConnect(host, port, localHttp.cfg), 'backup'));
  if (gwIP) backups.push(mkStage(() => sproutIP(gwIP), 'backup'));

  const onOk = s => { if (concurState !== CFG.concur) concurState = CFG.concur; return s; };
  const onErr = e => { if (concurState !== CFG.concurBurst) concurState = CFG.concurBurst; throw e; };

  if (!backups.length) {
    return withTimeout(directStage, stageTimeout, 'direct').then(r => onOk(r.sock), onErr);
  }

  const ordered = isFailed(key) ? [...backups, directStage] : [directStage, ...backups];
  if (ordered.length > CFG.maxStages) ordered.length = CFG.maxStages;

  return raceHappy(ordered, stagger, totalTimeout, stageTimeout).then(
    r => {
      if (r.via === 'direct') FAIL_CACHE.delete(key); else markFail(key);
      return onOk(r.sock);
    },
    e => { markFail(key); return onErr(e); }
  );
};

/* ══ 7. 路由匹配与策略解析 ══════════════════════════════════ */

const STRATEGY_KEYS = new Set(['s5', 'socks5', 'h', 'http', 'g5', 'gh', 'ip', 'proxyip', 'll']);

/* 策略 token：把查询串用 UUID 做 XOR 再 base64url 编码，塞进路径段，
 * 链接里不再出现明文代理地址。 */
const decodeToken = tail => {
  try {
    const ct = b64urlDecode(tail);
    if (!ct.length) return null;
    for (let i = 0; i < ct.length; i++) ct[i] ^= idB[i & 15];
    const raw = DEC.decode(ct);
    if (!raw || raw.indexOf('=') === -1) return null;
    const sp = new URLSearchParams(raw);
    for (const k of sp.keys()) if (STRATEGY_KEYS.has(k)) return sp;
  } catch {}
  return null;
};

/**
 * 路径命中判定。命中规则：与某条接入路径完全相等，或「前缀 + /」后跟尾段。
 * 返回 null 表示未命中；否则返回 { token, params }：
 * - token=false：普通路径（精确匹配、多级尾段或内联查询），params 为空时由调用方用 URL 查询串；
 * - token=true：单段尾段按策略 token 处理，解出则 params 有效（不采用外层查询串），
 *   解不出则 params=null，调用方必须拒绝连接（404），严禁静默回落直连。
 */
export const matchRoute = pathname => {
  let path = pathname, inline = null;
  const q = pathname.toLowerCase().indexOf('%3f');
  if (q >= 0) { path = pathname.slice(0, q); inline = pathname.slice(q + 3); }

  for (const p of CFG.pathPrefix) {
    if (path === p) return { token: false, params: inline ? new URLSearchParams(inline) : null };
    if (path.length > p.length && path.charCodeAt(p.length) === 47 && path.startsWith(p)) {
      const tail = path.slice(p.length + 1);
      if (tail.indexOf('/') !== -1) {
        return { token: false, params: inline ? new URLSearchParams(inline) : null };
      }
      const decoded = tail ? decodeToken(tail) : null;
      if (!decoded) return { token: true, params: null };
      if (inline) {
        const merged = new URLSearchParams(inline);
        for (const [k, v] of decoded) merged.set(k, v);
        return { token: true, params: merged };
      }
      return { token: true, params: decoded };
    }
  }
  return null;
};

const readProxy = (sp, keys, want, scheme) => {
  for (const k of keys) {
    const raw = sp.get(k);
    if (raw === null || raw === '') continue;
    const full = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : scheme + raw;
    const p = parseProxyURL(full);
    if (!p) return { error: `参数 ${k} 不是合法的代理地址` };
    if (p.type !== want) return { error: `参数 ${k} 需要 ${scheme} 协议` };
    return { value: p };
  }
  return { value: null };
};

/**
 * 解析出站策略。成功返回 { value }，配置写错返回 { error }。
 * 刻意不做「写错就退回直连」——那会让用户以为流量走了代理，实际走的是直连。
 */
export const parseStrategy = sp => {
  const llRaw = sp.get('ll') || '0';
  const profileKey = LL_MAP[llRaw];
  if (!profileKey) {
    return { error: `参数 ll=${llRaw} 不存在，可用值 ${Object.keys(LL_MAP).join(' / ')}` };
  }

  const s = {
    profile: PROFILES[profileKey],
    profileKey,
    globalGW: null,
    localSocks: null,
    localHttp: null,
    gwIP: null,
  };

  const nonEmpty = k => {
    const v = sp.get(k);
    return v !== null && v !== '';
  };

  for (const [a, b] of [['s5', 'socks5'], ['h', 'http'], ['ip', 'proxyip']]) {
    if (nonEmpty(a) && nonEmpty(b)) return { error: `参数 ${a} 与别名 ${b} 不能重复指定` };
  }
  if (nonEmpty('g5') && nonEmpty('gh')) {
    return { error: '参数 g5 与 gh 不能同时指定（全局出站只能二选一）' };
  }
  const hasGlobal = nonEmpty('g5') || nonEmpty('gh');
  const hasLocal = nonEmpty('s5') || nonEmpty('socks5') || nonEmpty('h') || nonEmpty('http') ||
    nonEmpty('ip') || nonEmpty('proxyip');
  if (hasGlobal && hasLocal) {
    return { error: '全局出站参数（g5/gh）不能与局部备用参数（s5/h/ip）混用' };
  }

  const g5 = readProxy(sp, ['g5'], 'S5', 'socks5://');
  if (g5.error) return g5;
  const gh = readProxy(sp, ['gh'], 'H', 'http://');
  if (gh.error) return gh;
  s.globalGW = g5.value || gh.value;

  const s5 = readProxy(sp, ['s5', 'socks5'], 'S5', 'socks5://');
  if (s5.error) return s5;
  s.localSocks = s5.value;

  const h = readProxy(sp, ['h', 'http'], 'H', 'http://');
  if (h.error) return h;
  s.localHttp = h.value;

  const ipRaw = sp.get('ip') || sp.get('proxyip');
  if (ipRaw) {
    let dec = ipRaw;
    try { dec = decodeURIComponent(ipRaw); } catch {}
    const a = parseAddressPort(dec, 443);
    if (!a) return { error: '参数 ip 不是合法的 host:port' };
    s.gwIP = { address: a[0], port: a[1] };
  }

  return { value: s };
};

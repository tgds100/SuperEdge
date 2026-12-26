/**
 * SuperEdge-Pro 旗舰版 · 会话层
 *
 * 职责：单条 WebSocket 连接的双向数据泵。不处理 HTTP 路由、不写任何日志。
 *
 * 状态机（沿用线上验证过的 A 系骨架）：
 *   客户端消息 → sow 进上行队列 → thresh 串行消费
 *   首个包解析出协议头并建连 → 之后每包直接写入 socket
 *   socket 可读流 → mill 按档位合包 → 发回客户端
 *   任一侧出错或关闭 → wither 统一收尾（幂等）
 *
 * 三处相对 A 系的改动：
 *   1. 背压增加硬断链水位（来自 UltraSpeed），超出直接断，防止单会话吃光内存
 *   2. 上下行水位都按当前会话数分摊预算，多人同时用时自动收紧
 *   3. 合包等待与背压轮询的起始间隔从 1ms 提到 4ms / 2ms，降低长连接累计唤醒次数
 */

import { CFG } from './config.js';
import { relay, isHead, b64urlDecode, connectToTarget, PREFIX_MAP } from './core.js';

const VLESS_RESP_V0 = new Uint8Array([0, 0]);
const VLESS_RESP_V1 = new Uint8Array([1, 0]);

/* ══ 1. 会话计数与内存预算 ══════════════════════════════════ */

let activeSessions = 0;

/** 是否还能接纳新连接。入口层在升级前调用，超限时按伪装 404 处理。 */
export const sessionAvailable = () => activeSessions < CFG.sessionMax;

/* 上行队列配额：总预算按会话数分摊，单会话不低于 upMin。 */
const getUpLimit = () => Math.max(
  CFG.upMin,
  Math.floor(CFG.upBudget / Math.max(1, activeSessions))
);

/* 下行水位：单会话时等于档位原值，多会话时按预算收紧，低水位保持 4:1。 */
const getDownLimit = profile => {
  const n = Math.max(1, activeSessions);
  const high = Math.min(profile.dnHigh, Math.max(CFG.dnMin, Math.floor(CFG.dnBudget / n)));
  const low = Math.min(profile.dnLow, high >> 2);
  return { high, low, hard: Math.floor(high * CFG.dnHardRatio) };
};

/* ══ 2. 缓冲与合包 ══════════════════════════════════════════ */

/* 环形队列 + 定长合包缓冲。cpy=1 时输出独立副本（WebSocket.send 之后原缓冲会被复用）。 */
const mkK = (cap, cpy = 0) => {
  let q = [], h = 0, b = 0, buf = null;
  const e = () => h >= q.length;
  const trim = () => { if (h > 32 && h * 2 >= q.length) { q = q.slice(h); h = 0; } };
  const clear = () => { q = []; h = 0; b = 0; };
  const take = () => {
    if (e()) return null;
    const d = q[h]; q[h++] = undefined; b -= d.byteLength; trim(); return d;
  };
  const sow = d => {
    const n = d?.byteLength || 0;
    return !n || (q.push(d), b += n, 1);
  };
  const pack = d => {
    d ||= take();
    if (!d || e()) return [d, 0];
    let n = d.byteLength, j = h;
    while (j < q.length) {
      const x = q[j], nn = n + x.byteLength;
      if (nn > cap) break;
      n = nn; j++;
    }
    if (j === h) return [d, 0];
    const out = buf ||= new Uint8Array(cap);
    out.set(d);
    for (let o = d.byteLength; h < j;) {
      const x = q[h]; q[h++] = undefined; b -= x.byteLength;
      out.set(x, o); o += x.byteLength;
    }
    trim();
    const u = out.subarray(0, n);
    return [cpy ? u.slice() : u, 1];
  };
  return { e, get b() { return b; }, clear, take, sow, pack };
};

const mkQ = cap => {
  const k = mkK(cap);
  return {
    get empty() { return k.e(); },
    get b() { return k.b; },
    clear: k.clear,
    sow: k.sow,
    bundle: d => k.pack(d),
  };
};

/* 下行合包：攒够 dnPack 或等到超时才发，避免小包刷帧。
 * gen 记录入队次数，用来判断等待期间有没有新数据进来。 */
const mkDn = (w, profile) => {
  const cap = profile.dnPack;
  const tail = profile.dnTail;
  const maxRetry = profile.dnQr;
  const lowLat = profile.lowLat;
  const low = Math.max(4096, tail * 12);
  const k = mkK(cap, 1);
  let tp = 0, gen = 0, qk = 0, qr = 0;

  const reap = () => {
    if (tp) { clearTimeout(tp); tp = 0; }
    qr = 0;
    for (;;) {
      const [u] = k.pack();
      if (!u) break;
      w.send(u);
    }
  };

  const ripen = () => {
    if (k.e() || tp) return;
    if (k.b >= cap || cap - k.b < tail) return reap();
    if (lowLat || maxRetry === 0) return reap();
    tp = setTimeout(() => {
      tp = 0;
      if (k.e()) return;
      if (k.b >= cap || cap - k.b < tail) return reap();
      if (qr < maxRetry && (gen !== qk || k.b < low)) { qr++; qk = gen; return ripen(); }
      reap();
    }, CFG.dnRipen);
  };

  return {
    send(u) {
      let o = 0;
      const n = u?.byteLength || 0;
      if (!n) return;
      while (o < n) {
        const m = Math.min(cap - k.b, n - o);
        if (!m) { reap(); continue; }
        k.sow(o || m !== n ? u.subarray(o, o + m) : u);
        gen++; o += m;
        if (k.b >= cap || cap - k.b < tail) reap();
        else ripen();
      }
    },
    reap,
  };
};

/* ══ 3. 下行泵 ══════════════════════════════════════════════ */

/* 背压：待发数据超过高水位就暂停读取 socket，降到低水位再继续。
 * 超过硬水位直接抛错断链——这说明客户端已经收不动了，继续攒只会吃光内存。 */
const drainDownstream = async (w, profile) => {
  if (typeof w.bufferedAmount !== 'number') return;
  const lim = getDownLimit(profile);
  if (w.bufferedAmount <= lim.high) return;
  const t0 = Date.now();
  let delay = CFG.dnPoll;
  for (;;) {
    const a = w.bufferedAmount;
    if (a > lim.hard) throw new Error('downstream hard limit');
    if (a <= lim.low) return;
    if (w.readyState !== 1) throw new Error('ws closed during drain');
    if (Date.now() - t0 > CFG.dnStall) throw new Error('downstream stalled');
    await new Promise(r => setTimeout(r, delay));
    delay = Math.min(delay * 1.5, CFG.dnPollMax);
  }
};

const mill = async (rd, w, profile) => {
  const chunkSize = profile.chunk;
  const r = rd.getReader({ mode: 'byob' });
  const tx = mkDn(w, profile);
  let buf = new ArrayBuffer(chunkSize);
  try {
    for (;;) {
      await drainDownstream(w, profile);
      const { done, value: v } = await r.read(new Uint8Array(buf, 0, chunkSize));
      if (done) break;
      if (!v?.byteLength) continue;
      if (v.byteLength >= (chunkSize >> 1)) {
        /* 大块直接发，不进合包缓冲 */
        tx.reap(); w.send(v); buf = new ArrayBuffer(chunkSize);
      } else {
        tx.send(v.slice()); buf = v.buffer;
      }
    }
    tx.reap();
  } catch {
    /* 连接已断或被背压终止，由 finally 收尾 */
  } finally {
    try { tx.reap(); } catch {}
    try { r.releaseLock(); } catch {}
  }
};

/* ══ 4. 会话状态机 ══════════════════════════════════════════ */

/* Early Data 走 sec-websocket-protocol 子协议头。
 * 只接受能通过协议头判定的候选，其余跳过等第一条真实消息。 */
const parseED = req => {
  const raw = req.headers.get('sec-websocket-protocol') || '';
  if (!raw) return null;
  const limit = CFG.maxED * 4 / 3 + 4;
  for (const c of raw.split(',')) {
    const s = c.trim();
    if (!s || s.length > limit) continue;
    try {
      const t = b64urlDecode(s);
      if (t.byteLength <= CFG.maxED && isHead(t)) return t;
    } catch {}
  }
  return null;
};

const toU8 = d => d instanceof Uint8Array ? d
  : ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength)
  : new Uint8Array(d);

export const runSession = (server, req, strategy) => {
  activeSessions++;
  if (server.readyState !== 1) { activeSessions--; return; }

  const ed = parseED(req);
  const profile = strategy.profile;
  const uq = mkQ(profile.upPack);

  let curW = null, sock = null, closed = false, busy = false;

  const wither = () => {
    if (closed) return;
    closed = true;
    activeSessions--;
    uq.clear();
    try { curW?.releaseLock(); } catch {}
    try { sock?.close(); } catch {}
    try { server.close(); } catch {}
  };

  const sow = d => {
    const u = toU8(d), n = u.byteLength;
    if (!n) return 1;
    if (uq.b + n > getUpLimit()) { wither(); return 0; }
    if (uq.sow(u)) return 1;
    wither();
    return 0;
  };

  const thresh = async () => {
    if (busy || closed) return;
    busy = true;
    try {
      for (;;) {
        if (closed) break;

        if (!sock) {
          const [d] = uq.bundle();
          if (!d) break;
          const r = relay(d);
          if (!r) { wither(); break; }

          /* VLESS 要回两字节响应头，Trojan 不回任何东西 */
          if (r.proto === 'vless') {
            server.send(d[0] === 0 ? VLESS_RESP_V0 : d[0] === 1 ? VLESS_RESP_V1 : new Uint8Array([d[0], 0]));
          }

          const payload = d.subarray(r.dataOffset);

          try {
            sock = await connectToTarget(r.host, r.port, r.atyp, strategy);

            if (closed) {
              try { sock?.close(); } catch {}
              sock = null;
              break;
            }
            if (!sock) { wither(); break; }

            const pfx = PREFIX_MAP.get(sock);
            if (pfx) { PREFIX_MAP.delete(sock); try { server.send(pfx); } catch {} }

            curW = sock.writable.getWriter();
            if (payload?.byteLength) await curW.write(payload);

            mill(sock.readable, server, profile).finally(() => wither());
          } catch {
            wither();
            break;
          }
          continue;
        }

        const [d] = uq.bundle();
        if (!d) break;
        try { await curW.write(d); }
        catch { wither(); break; }
      }
    } finally {
      busy = false;
      if (!closed && !uq.empty) queueMicrotask(thresh);
    }
  };

  try {
    if (ed && sow(ed)) thresh();

    server.addEventListener('message', e => {
      if (!closed && sow(e.data)) thresh();
    });
    server.addEventListener('close', wither);
    server.addEventListener('error', wither);
  } catch {
    wither();
  }
};

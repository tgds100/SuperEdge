/**
 * SuperEdge-Pro 旗舰版 · 配置层
 *
 * 本文件零依赖，打包时会被提升到产物最顶部，
 * 在 Cloudflare 在线编辑器里第一屏就能看到已注入的凭据与可调参数。
 *
 * 下方四项凭据只是示例值：每次执行 node build/bundle.mjs 打包时，
 *   打包器都会随机生成一套全新凭据，覆盖注入到产物顶部对应位置，并同步写入
 *   build/credentials.json（忘记凭据时可在那里查询，或打开产物顶部 CFG 查看）。
 *   源码里的示例值不会进入产物，也不会被回写；用法细节见 build/打包工具.md。
 */

export const APP_VERSION = '2.2.0';

export const CFG = {
  // ─── 身份 ───
  id: '84f07c1a-a99b-414e-9554-bfd6c97d798b',        // VLESS 节点标识，标准 36 位 UUID（示例值，打包时被随机凭据覆盖）
  pass: 'fQSngyM6NZKNVjAr',    // Trojan 密码，明文，长度 ≥ 8（示例值，打包时被随机凭据覆盖）

  // ─── 面板安全 ───
  panelKey: 'kou7bSZ8i4XQEmdf', // 入口暗号：/?panel=<panelKey> 才会出现登录页（示例值，打包时被随机凭据覆盖）
  panelPin: 'YGtSANyK6cdVZbNb', // 登录口令，服务端校验，长度 ≥ 8（示例值，打包时被随机凭据覆盖）

  // ─── 路由 ───
  // 接入路径。命名模仿常见 API 服务的长连接端点，分散被探测封锁的风险。
  // 每条都是有效入口，面板以卡片单选呈现；命中规则为「完全相等」或「前缀 + /」。
  pathPrefix: [
    '/api/v1/chat',
    '/v2beta',
    '/telemetry/ingest',
    '/push/gateway',
  ],

  // ─── 协议 ───
  maxED: 8 * 1024,        // Early Data 上限（走 sec-websocket-protocol 子协议头）

  // ─── 出站 ───
  concur: 2,              // 直连并发路数（常态）
  concurBurst: 3,         // 直连并发路数（上一轮出站失败后的临时值，成功即回落）
  directLoserTimeout: 1500, // 直连竞速中落败连接的兜底关闭时间（毫秒）
  failTTL: 30000,         // 出站失败缓存有效期（毫秒）
  failCacheMax: 128,      // 失败缓存条目上限，超出按最早写入淘汰
  maxStages: 5,           // 竞速阶段数上限（实际最多 4 个：直连 / SOCKS5 / HTTP / proxyip）

  // ─── 下行背压 ───
  dnStall: 30000,         // 高水位停滞超时：超过这么久还没降下来就断开（毫秒）
  dnPoll: 4,              // 背压轮询起始间隔（毫秒）
  dnPollMax: 20,          // 背压轮询间隔上限（毫秒），每轮 ×1.5 递增
  dnRipen: 2,             // 合包等待间隔（毫秒），每档最多重试 profile.dnQr 次
  dnHardRatio: 2,         // 硬断链水位 = 有效高水位 × 该倍数

  // ─── 内存预算（128MB/isolate，留 32MB 给运行时） ───
  upBudget: 48 * 1024 * 1024,   // 上行队列总预算，按当前会话数分摊
  upMin: 2 * 1024 * 1024,       // 单会话上行队列下限
  dnBudget: 48 * 1024 * 1024,   // 下行待发数据总预算，按当前会话数分摊
  dnMin: 512 * 1024,            // 单会话下行高水位下限
  sessionMax: 32,               // 会话数硬上限（安全阀），超出直接拒绝新连接
};

/**
 * 传输档位。四档参数全部来自线上跑通的项目，未经实测不改数值。
 *
 *   saving     取自 Flash v1.0.3：小缓冲、低并发、长超时，省资源
 *   default    取自金丝雀 v1.9.3 默认档（高水位已从 8MB 调到 6MB）
 *   lowLat     取自金丝雀 v1.9.3 交互档：关闭合包等待，立即发送
 *   highSpeed  取自金丝雀 v1.9.3 下载档（高水位已从 16MB 调到 10MB）
 *
 * 字段含义：
 *   chunk          下行单次读取上限（BYOB 缓冲）
 *   dnPack         下行合包容量
 *   dnTail         合包剩余不足这么多字节时直接发，不再等
 *   dnQr           合包等待重试次数，0 表示立即发送
 *   lowLat         true 时完全关闭合包等待
 *   upPack         上行合包容量
 *   dnHigh/dnLow   下行背压高/低水位，4:1
 *   stagger        出站竞速错峰间隔
 *   stageTimeout   单路出站超时
 *   totalTimeout   出站总超时
 */
export const PROFILES = {
  saving: {
    chunk: 32 * 1024,
    dnPack: 16 * 1024,
    dnTail: 512,
    dnQr: 1,
    lowLat: false,
    upPack: 16 * 1024,
    dnHigh: 2 * 1024 * 1024,
    dnLow: 512 * 1024,
    stagger: 800,
    stageTimeout: 5000,
    totalTimeout: 10000,
  },
  default: {
    chunk: 64 * 1024,
    dnPack: 48 * 1024,
    dnTail: 1024,
    dnQr: 3,
    lowLat: false,
    upPack: 32 * 1024,
    dnHigh: 6 * 1024 * 1024,
    dnLow: 1.5 * 1024 * 1024,
    stagger: 1000,
    stageTimeout: 3500,
    totalTimeout: 6000,
  },
  lowLat: {
    chunk: 32 * 1024,
    dnPack: 8 * 1024,
    dnTail: 256,
    dnQr: 0,
    lowLat: true,
    upPack: 8 * 1024,
    dnHigh: 2 * 1024 * 1024,
    dnLow: 512 * 1024,
    stagger: 200,
    stageTimeout: 1500,
    totalTimeout: 3000,
  },
  highSpeed: {
    chunk: 256 * 1024,
    dnPack: 256 * 1024,
    dnTail: 8 * 1024,
    dnQr: 4,
    lowLat: false,
    upPack: 64 * 1024,
    dnHigh: 10 * 1024 * 1024,
    dnLow: 2.5 * 1024 * 1024,
    stagger: 1500,
    stageTimeout: 6000,
    totalTimeout: 12000,
  },
};

/* ll 参数 → profile 键。不填等价于 ll=0。 */
export const LL_MAP = {
  '0': 'default',
  '1': 'lowLat',
  '2': 'highSpeed',
  '3': 'saving',
};

/* ── 启动期校验：配错就在部署时炸，不留到线上表现为「连不上」 ── */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const assertCfg = () => {
  if (!UUID_RE.test(CFG.id)) {
    throw new Error('CFG.id 不是合法 UUID（应形如 12345678-1234-1234-1234-123456789abc）');
  }
  if (typeof CFG.pass !== 'string' || CFG.pass.length < 8) {
    throw new Error('CFG.pass 长度必须 ≥ 8');
  }
  if (typeof CFG.panelKey !== 'string' || CFG.panelKey.length < 8) {
    throw new Error('CFG.panelKey 长度必须 ≥ 8');
  }
  if (typeof CFG.panelPin !== 'string' || CFG.panelPin.length < 8) {
    throw new Error('CFG.panelPin 长度必须 ≥ 8');
  }

  if (!Array.isArray(CFG.pathPrefix) || CFG.pathPrefix.length === 0) {
    throw new Error('CFG.pathPrefix 必须是非空数组');
  }
  if (CFG.pathPrefix.length > 6) {
    throw new Error('CFG.pathPrefix 建议不超过 6 条');
  }
  for (const p of CFG.pathPrefix) {
    if (typeof p !== 'string' || !p.startsWith('/')) {
      throw new Error('CFG.pathPrefix 每项必须以 / 开头');
    }
    if (/[?#]/.test(p)) {
      throw new Error('CFG.pathPrefix 不能含 ? 或 #（参数串由客户端拼接，不写进路径）');
    }
    if (!/^\/[A-Za-z0-9._~-]+(\/[A-Za-z0-9._~-]+)*$/.test(p)) {
      throw new Error('CFG.pathPrefix 每项只能含字母数字与 - . _ ~ /，不能有空白、HTML 特殊字符、连续斜杠或结尾斜杠');
    }
  }
  for (let i = 0; i < CFG.pathPrefix.length; i++) {
    for (let j = 0; j < CFG.pathPrefix.length; j++) {
      if (i !== j && CFG.pathPrefix[j].startsWith(CFG.pathPrefix[i] + '/')) {
        throw new Error('CFG.pathPrefix 存在嵌套前缀，命中规则会歧义');
      }
    }
  }

  if (!(CFG.concur >= 1 && CFG.concur <= 4)) {
    throw new Error('CFG.concur 必须在 1..4');
  }
  if (!(CFG.concurBurst >= CFG.concur && CFG.concurBurst <= 5)) {
    throw new Error('CFG.concurBurst 必须 >= concur 且 <= 5');
  }
  if (!(CFG.dnPoll >= 1 && CFG.dnPollMax >= CFG.dnPoll && CFG.dnPollMax <= 200)) {
    throw new Error('CFG.dnPoll / dnPollMax 取值不合法');
  }
  if (!(CFG.dnRipen >= 1 && CFG.dnRipen <= 50)) {
    throw new Error('CFG.dnRipen 应在 1..50 毫秒');
  }
  if (!(CFG.dnHardRatio >= 1.2 && CFG.dnHardRatio <= 4)) {
    throw new Error('CFG.dnHardRatio 应在 1.2..4');
  }
  if (!(CFG.sessionMax >= 1 && CFG.sessionMax <= 256)) {
    throw new Error('CFG.sessionMax 应在 1..256');
  }
  if (!(CFG.upMin > 0 && CFG.upMin <= CFG.upBudget)) {
    throw new Error('必须满足 0 < upMin <= upBudget');
  }
  if (!(CFG.dnMin > 0 && CFG.dnMin <= CFG.dnBudget)) {
    throw new Error('必须满足 0 < dnMin <= dnBudget');
  }

  for (const [key, p] of Object.entries(PROFILES)) {
    if (!(p.dnLow > 0 && p.dnLow < p.dnHigh)) {
      throw new Error(`PROFILES.${key}: 必须满足 0 < dnLow < dnHigh`);
    }
    if (!(p.chunk >= 8 * 1024 && p.chunk <= 512 * 1024)) {
      throw new Error(`PROFILES.${key}: chunk 应在 8KB..512KB`);
    }
    if (!(p.dnPack >= 1024 && p.dnPack <= 512 * 1024)) {
      throw new Error(`PROFILES.${key}: dnPack 应在 1KB..512KB`);
    }
    if (!(p.dnTail >= 0 && p.dnTail < p.dnPack)) {
      throw new Error(`PROFILES.${key}: 必须满足 0 <= dnTail < dnPack`);
    }
    if (!(p.dnQr >= 0 && p.dnQr <= 8)) {
      throw new Error(`PROFILES.${key}: dnQr 应在 0..8`);
    }
    if (!(p.stageTimeout > 0 && p.stageTimeout <= p.totalTimeout)) {
      throw new Error(`PROFILES.${key}: 必须满足 0 < stageTimeout <= totalTimeout`);
    }
  }

  for (const [ll, key] of Object.entries(LL_MAP)) {
    if (!PROFILES[key]) {
      throw new Error(`LL_MAP[${ll}] 指向不存在的 profile：${key}`);
    }
  }
};

assertCfg();

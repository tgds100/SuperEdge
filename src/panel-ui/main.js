(function () {
  'use strict';

  var D = window.PANEL_DATA || {};
  var $ = function (id) { return document.getElementById(id); };
  var EARLY_DATA = 2560;
  var IDLE_MS = 15 * 60 * 1000;
  var THEME_KEY = 'ui-theme';
  var QR_API = 'https://qr.tgds.eu.org/api/qrcode';

  var PTYPE_HINT = {
    direct: {
      title: '纯直连（direct）：零中转开销，出口为 Cloudflare 边缘节点',
      desc: '不携带任何代理参数，服务端直接用 cloudflare:sockets 连接目标地址。延迟最低、速度最快，也不需要任何额外服务器。',
      points: [
        '出口 IP：目标网站看到的是 Cloudflare 节点的出口 IP，而不是你的本地宽带 IP。',
        '主要短板：Workers 的 TCP 出站封锁了 Cloudflare 自有网段 IP，访问托管在 Cloudflare 上的站点时直连必然失败。',
        '适用建议：日常访问非 CF 托管的网站、流媒体首选；如果经常遇到特定 CF 站点打不开，改用下方备用或 proxyip 模式。'
      ]
    },
    ip: {
      title: 'proxyip 中转（ip）：直连失败时交给 TCP 中转站代连',
      desc: 'proxyip 不解析 SOCKS/HTTP 协议，只接收 Cloudflare 发来的原始 TCP 流并透传给真实目标，因此开销小、兼容所有 TCP 流量。',
      points: [
        '触发时机：与直连错峰竞速（首发直连，间隔「备用错峰」毫秒后追加 proxyip）；一旦某目标直连失败，30 秒失败缓存期内该目标优先走 proxyip。',
        '出口 IP：对外显示 proxyip 服务器的 IP；目标域名由 Cloudflare 侧解析后连接 proxyip，再由 proxyip 按收到的地址连接目标。',
        '质量风险：第三方公共 proxyip 无稳定性与隐私保证，别人理论上能看到你访问的目标 IP 与流量特征，重要场景建议自建。'
      ]
    },
    s5: {
      title: 'SOCKS5 备用（s5）：直连为主，直连失败时由 SOCKS5 代理接管',
      desc: '平时仍优先走直连；只有直连慢、超时或被目标拒绝时，SOCKS5 代理才接管连接。兼顾日常速度和异常线路的可用性。',
      points: [
        '竞速与记忆：按当前档位「备用错峰」间隔启动代理竞速，谁先用谁；直连失败的目标进入 30 秒失败缓存，缓存期内代理排在第一顺位，直连一旦成功立即清除记录。',
        '域名解析：目标域名通过 SOCKS5 远端解析指令交给代理服务器解析，可绕过本地/CF 侧对目标域名的 DNS 污染。',
        '连接方式：Worker 到代理之间是明文 SOCKS5 TCP（本模式不提供 socks5 加密开关，敏感网络慎用不可信代理）。'
      ]
    },
    h: {
      title: 'HTTP 备用（h）：直连优先，通过 HTTP CONNECT 隧道接管',
      desc: '行为与「SOCKS5 备用」一致（直连优先、失败缓存 30 秒、错峰竞速），只是把备用通道换成 HTTP 代理的 CONNECT 方法。',
      points: [
        '隧道原理：Worker 向代理发送 CONNECT 目标:端口 建立双向隧道，之后的 VLESS/Trojan 业务数据原样穿过隧道。',
        'http:// 与 https://：http:// 为明文连接代理；https:// 会先与代理建立 TLS 加密连接再发 CONNECT，适合代理地址本身需要防窃听的场景。',
        '证书校验：选 https:// 时 Cloudflare 严格校验代理证书有效性，自签或域名不符的证书会导致握手失败（下方提示框会变黄提醒）。'
      ]
    },
    g5: {
      title: 'SOCKS5 全局（g5）：独占模式，所有流量都走指定代理',
      desc: '不参与直连竞速、不走失败缓存回退，每一个目标连接都由 Worker 先连你的 SOCKS5 代理再转发到目标。',
      points: [
        '固定出口：目标网站看到的永远是这台 SOCKS5 代理的出口 IP，不再暴露 Cloudflare 出口特征，适合对来源 IP 有白名单或地区要求的服务。',
        '代价：所有流量都多一跳代理中转，延迟和带宽完全取决于这台代理的质量；代理宕机时节点整体不可用，不会自动回落直连。',
        '与其他出站方式互斥：g5 不能与 s5 / h / ip / gh 同时写入策略。面板单选已自动保证只生成 g5 一个策略键。'
      ]
    },
    gh: {
      title: 'HTTP 全局（gh）：独占模式，所有流量都走 HTTP CONNECT 代理',
      desc: '与 SOCKS5 全局同理，完全放弃直连，所有目标连接统一通过 HTTP 代理的 CONNECT 隧道建立。',
      points: [
        '固定出口：对外出口 IP 固定为该代理服务器的 IP；目标域名由代理端解析连接。',
        'http:// 与 https://：http:// 明文连代理、https:// 加密连代理（校验代理证书）。注意 https:// 只加密「Worker 到代理」这一段，端到端业务本身由 TLS 或协议自身保护。',
        '与其他出站方式互斥：gh 不能与 s5 / h / ip / g5 同时写入策略。若代理只监听内网或特定端口，确认 Workers 能公网访问该地址端口。'
      ]
    }
  };

  var LL_SCENE = {
    '0': '均衡（默认档）：64KB 读取块 + 48KB 下行合包，背压高水位 6MB，备用错峰 1 秒，出站总超时 6 秒。适合日常网页、视频与混合流量，在吞吐、延迟和内存占用之间取中点。',
    '1': '低延迟：完全关闭下行合包等待，收到立即发送；读取块 32KB，备用错峰缩短到 200 毫秒、单路超时 1.5 秒、总超时 3 秒。适合 SSH、远程桌面、游戏与实时语音；代价是交互响应更敏感，备用线路接管更快但也更容易在弱网下提前切换。',
    '2': '高速下载：256KB 大块读取 + 256KB 大合包，背压高水位放宽到 10MB，单路超时 6 秒、总超时 12 秒（错峰 1.5 秒）。为大文件、应用商店与网盘吞吐设计；单会话缓冲占用最高，多人同时跑满下载时会触发内存预算动态收紧。',
    '3': '省流：32KB 读取块 + 16KB 小合包，背压高水位 2MB，备用错峰拉长到 800 毫秒、总超时放宽到 10 秒。小包聚合更克制、排队容忍度更高，适合弱网抖动线路或流量与资源敏感场景；极限吞吐低于均衡档。'
  };

  var LL_ROWS = [
    ['单次读取块', 'chunk', 'byte'],
    ['下行合包', 'dnPack', 'byte'],
    ['上行合包', 'upPack', 'byte'],
    ['背压高水位', 'dnHigh', 'byte'],
    ['备用错峰', 'stagger', 'ms'],
    ['出站总超时', 'totalTimeout', 'ms']
  ];

  var locking = false;
  var dirty = false;
  var idShown = false;
  var idTimer = 0;
  var lastAct = Date.now();
  var copyTimers = {};
  var qrUrl = '';
  var qrSeq = 0;
  var qrLink = '';
  var themeMode = 'system';
  var mql = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  function credential() {
    return proto() === 'trojan' ? (D.trojanPass || '') : (D.nodeId || '');
  }

  function proto() {
    var el = document.querySelector('input[name="proto"]:checked');
    return el ? el.value : 'vless';
  }

  function ptypeVal() {
    var el = document.querySelector('input[name="ptype"]:checked');
    return el ? el.value : 'direct';
  }

  function setPtype(v) {
    document.querySelectorAll('input[name="ptype"]').forEach(function (el) {
      el.checked = el.value === v;
    });
  }

  function llv() {
    var el = document.querySelector('input[name="ll"]:checked');
    return el ? el.value : '0';
  }

  function setLL(v) {
    document.querySelectorAll('input[name="ll"]').forEach(function (el) {
      el.checked = el.value === v;
    });
  }

  var customPathOverride = '';

  function pathVal() {
    if (customPathOverride) return customPathOverride;
    var el = document.querySelector('input[name="path"]:checked');
    return el ? el.value : (D.paths && D.paths[0]) || '';
  }

  function setPath(v) {
    customPathOverride = '';
    document.querySelectorAll('input[name="path"]').forEach(function (el) {
      el.checked = el.value === v;
    });
    renderCustomPathNote();
  }

  function renderCustomPathNote() {
    var box = $('path-custom-note');
    if (!box) return;
    box.hidden = !customPathOverride;
    $('path-custom-text').textContent = customPathOverride
      ? '当前使用 Token 工具写入的非预设路径前缀：' + customPathOverride + '。仅当该前缀也配置在服务端 CFG.pathPrefix 中时才能握手成功。'
      : '';
  }

  function applyPrefixToForm(prefix) {
    var p = String(prefix || '').trim();
    if (!p) return;
    if (p.charAt(0) !== '/') p = '/' + p;
    if ((D.paths || []).indexOf(p) !== -1) {
      setPath(p);
    } else {
      customPathOverride = p;
      document.querySelectorAll('input[name="path"]').forEach(function (el) { el.checked = false; });
      renderCustomPathNote();
    }
  }

  var toastTimer = 0;
  function showToast(text, ms) {
    var el = $('panel-toast');
    if (!el) return;
    el.textContent = text;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, ms || 6000);
  }

  function pschemeVal() {
    var el = document.querySelector('input[name="pscheme"]:checked');
    return el ? el.value : 'http';
  }

  function setPscheme(v) {
    document.querySelectorAll('input[name="pscheme"]').forEach(function (el) {
      el.checked = el.value === v;
    });
  }

  function s5schemeVal() {
    var el = document.querySelector('input[name="s5scheme"]:checked');
    return el && el.value === 'socks5h' ? 'socks5h' : 'socks5';
  }

  function setS5scheme(v) {
    var val = v === 'socks5h' ? 'socks5h' : 'socks5';
    document.querySelectorAll('input[name="s5scheme"]').forEach(function (el) {
      el.checked = el.value === val;
    });
  }

  function checkedLabel(name) {
    var el = document.querySelector('input[name="' + name + '"]:checked');
    return el ? (el.getAttribute('data-label') || el.value) : '—';
  }

  function trimNum(n) {
    return String(+n.toFixed(2));
  }

  function fmtBytes(n) {
    if (typeof n !== 'number') return '—';
    if (n >= 1048576) return trimNum(n / 1048576) + ' MB';
    if (n >= 1024) return trimNum(n / 1024) + ' KB';
    return n + ' B';
  }

  function fmtMs(n) {
    if (typeof n !== 'number') return '—';
    return n >= 1000 ? trimNum(n / 1000) + ' s' : n + ' ms';
  }

  function maskId(s) {
    if (!s) return '';
    return s.length > 12 ? s.slice(0, 4) + ' **** ' + s.slice(-4) : '••••••••••••';
  }

  function renderId() {
    $('id-uuid').textContent = idShown ? credential() : maskId(credential());
    var btn = $('id-eye');
    btn.textContent = idShown ? '隐藏' : '显示';
    btn.setAttribute('aria-label', btn.textContent + $('id-cred-key').textContent);
    $('id-cred-key').textContent = proto() === 'trojan' ? 'Trojan 密码' : '节点 UUID';
  }

  function toggleId() {
    idShown = !idShown;
    clearTimeout(idTimer);
    if (idShown) {
      idTimer = setTimeout(function () { idShown = false; renderId(); }, 10000);
    }
    renderId();
  }

  function readTheme() {
    try {
      var v = localStorage.getItem(THEME_KEY);
      themeMode = v === 'light' || v === 'dark' ? v : 'system';
    } catch (e) { themeMode = 'system'; }
  }

  function applyTheme() {
    var dark = themeMode === 'dark' || (themeMode === 'system' && mql && mql.matches);
    document.documentElement.classList.toggle('theme-dark', !!dark);
    var btn = $('theme-btn');
    if (!btn) return;
    btn.textContent = themeMode === 'dark' ? '暗色' : themeMode === 'light' ? '明亮' : '自动';
    btn.setAttribute('aria-label', '当前主题：' + btn.textContent + '，点击切换');
  }

  function cycleTheme() {
    themeMode = themeMode === 'system' ? 'light' : themeMode === 'light' ? 'dark' : 'system';
    try {
      if (themeMode === 'system') localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, themeMode);
    } catch (e) {}
    applyTheme();
  }

  function lock() {
    if (locking) return;
    locking = true;
    fetch('/auth/logout', { method: 'POST', credentials: 'same-origin' }).then(
      function () { try { location.replace(location.href); } catch (e) {} },
      function () { try { location.replace(location.href); } catch (e) {} }
    );
  }

  function initIdle() {
    ['pointerdown', 'keydown', 'input'].forEach(function (ev) {
      document.addEventListener(ev, function () { lastAct = Date.now(); }, { passive: true });
    });
    setInterval(function () {
      if (Date.now() - lastAct >= IDLE_MS) lock();
    }, 30000);
  }

  function uf() {
    var t = ptypeVal();
    var isProxy = t === 's5' || t === 'h' || t === 'g5' || t === 'gh';
    var isHttp = t === 'h' || t === 'gh';
    var isSocks = isProxy && !isHttp;
    $('f-ip').classList.toggle('open', t === 'ip');
    $('f-proxy').classList.toggle('open', isProxy);
    $('pscheme-wrap').hidden = !isHttp;
    if ($('s5scheme-wrap')) $('s5scheme-wrap').hidden = !isSocks;
    $('pr-link').placeholder = isHttp
      ? 'http://user:pass@host:port 或 https://...'
      : s5schemeVal() + '://user:pass@host:port';
  }

  function ph() {
    var t = ptypeVal();
    var box = $('ptype-hint');
    var info = PTYPE_HINT[t];
    if (!info) { box.textContent = ''; return; }
    var isHttps = (t === 'h' || t === 'gh') && pschemeVal() === 'https';
    var html = '<div class="hint-title">' + info.title + '</div>' +
      '<p class="hint-desc">' + info.desc + '</p>' +
      '<ul class="hint-list">' + info.points.map(function (p) { return '<li>' + p + '</li>'; }).join('') + '</ul>';
    if (t === 'h' || t === 'gh') {
      html += '<div class="hint-scheme">当前选择的代理连接协议为 ' + pschemeVal() + '://' +
        (isHttps ? '（TLS 加密连代理，代理证书必须通过公网 CA 校验）' : '（明文连代理，业务层本身有 TLS 加密但代理认证凭据在 CONNECT 头中传输）') + '</div>';
    } else if (t === 's5' || t === 'g5') {
      html += '<div class="hint-scheme">当前选择的代理连接协议为 ' + s5schemeVal() + '://（socks5:// 与 socks5h:// 等价，目标域名均交由代理端解析）</div>';
    }
    box.innerHTML = html;
    box.classList.toggle('warn', isHttps);
  }

  function renderLL() {
    var v = llv();
    var box = $('ll-hint');
    box.textContent = LL_SCENE[v] || '';
    box.classList.toggle('warn', v !== '0');

    var table = $('ll-table');
    var data = (D.profiles || {})[v];
    if (!data) { table.hidden = true; table.innerHTML = ''; return; }
    var html = '';
    LL_ROWS.forEach(function (row) {
      var raw = data[row[1]];
      var val = row[2] === 'ms' ? fmtMs(raw) : fmtBytes(raw);
      html += '<div class="ll-row"><span>' + row[0] + '</span><b>' + val + '</b></div>';
    });
    table.innerHTML = html;
    table.hidden = false;
  }

  function safeDecode(s) {
    try { return decodeURIComponent(s); } catch (e) { return s; }
  }

  function parseLink(raw) {
    var m = String(raw || '').trim().match(/^(socks5h?|http|https):\/\/(?:([^@]*)@)?(\[[^\]]+\]|[^:\/?#@]+)(?::(\d{1,5}))?\/?$/i);
    if (!m) return null;
    var scheme = m[1].toLowerCase();
    var socks = scheme.indexOf('socks') === 0;
    var user = '', pass = '';
    if (m[2] !== undefined) {
      var ci = m[2].indexOf(':');
      if (ci !== -1) {
        user = safeDecode(m[2].slice(0, ci));
        pass = safeDecode(m[2].slice(ci + 1));
      } else {
        user = safeDecode(m[2]);
      }
    }
    var port = m[4] ? +m[4] : (socks ? 1080 : 8080);
    if (port < 1 || port > 65535) return null;
    return { socks: socks, socksh: scheme === 'socks5h', tls: scheme === 'https', host: m[3], port: String(port), user: user, pass: pass };
  }

  function applyLink(raw) {
    var p = parseLink(raw);
    if (!p) return false;
    var cur = ptypeVal();
    var global = cur === 'g5' || cur === 'gh';
    setPtype(p.socks ? (global ? 'g5' : 's5') : (global ? 'gh' : 'h'));
    $('pr-host').value = p.host + ':' + p.port;
    $('pr-user').value = p.user;
    $('pr-pass').value = p.pass;
    setPscheme(p.tls ? 'https' : 'http');
    setS5scheme(p.socksh ? 'socks5h' : 'socks5');
    $('pr-link').value = '';
    uf();
    ph();
    generate();
    return true;
  }

  function buildProxyUrl(kind) {
    var hRaw = $('pr-host').value.trim();
    if (hRaw.indexOf('://') !== -1) {
      var parsed = parseLink(hRaw);
      if (!parsed) return { error: '代理地址栏填写了无法识别的链接，请改填 host:port' };
      $('pr-host').value = parsed.host + ':' + parsed.port;
      $('pr-user').value = parsed.user;
      $('pr-pass').value = parsed.pass;
      if (parsed.socks) setS5scheme(parsed.socksh ? 'socks5h' : 'socks5');
      else setPscheme(parsed.tls ? 'https' : 'http');
      hRaw = $('pr-host').value;
    }
    if (!hRaw) return { error: '请填写代理地址' };
    var okShape = /^\[[^\]]+\](?::\d{1,5})?$/.test(hRaw) || /^[^\s\/:?#@\[\]]+(?::\d{1,5})?$/.test(hRaw);
    if (!okShape) return { error: '代理地址格式不正确（应为 host:port，IPv6 须带方括号）' };
    var pm = hRaw.match(/:(\d{1,5})$/);
    if (pm) {
      var pn = +pm[1];
      if (pn < 1 || pn > 65535) return { error: '代理端口需为 1-65535 的整数' };
    }

    var isHttp = kind === 'h' || kind === 'gh';
    var scheme = isHttp ? pschemeVal() : s5schemeVal();
    var user = $('pr-user').value;
    var pass = $('pr-pass').value;
    var auth = '';
    if (user || pass) {
      auth = encodeURIComponent(user) + (pass ? ':' + encodeURIComponent(pass) : '') + '@';
    }
    return { value: scheme + '://' + auth + hRaw };
  }

  var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  var STRATEGY_KEYS = { s5: 1, socks5: 1, h: 1, http: 1, g5: 1, gh: 1, ip: 1, proxyip: 1, ll: 1 };
  var LL_NAMES = { '0': '均衡', '1': '低延迟', '2': '高速下载', '3': '省流' };

  function uuidKeyBytes(uuid) {
    var clean = String(uuid || '').trim();
    if (!UUID_RE.test(clean)) return null;
    var hex = clean.replace(/-/g, '');
    var key = new Uint8Array(16);
    for (var i = 0; i < 16; i++) key[i] = parseInt(hex.substr(i * 2, 2), 16);
    return key;
  }

  function encodeTokenWith(query, uuid) {
    var key = uuidKeyBytes(uuid);
    if (!key) throw new Error('UUID 格式不正确');
    var raw = new TextEncoder().encode(query);
    var bin = '';
    for (var j = 0; j < raw.length; j++) bin += String.fromCharCode(raw[j] ^ key[j & 15]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function encodeToken(query) {
    return encodeTokenWith(query, D.nodeId || '');
  }

  function buildPath() {
    var t = ptypeVal();
    var ps = ['ll=' + llv()];

    if (t === 'ip') {
      var ip = $('ip-host').value.trim();
      if (!ip) return { error: '已选择 proxyip 中转，请填写 proxyip 地址' };
      if (/\s/.test(ip) || !/^\[[^\]]+\](:\d{1,5})?$|^[^\s:\/?#@\[\]]+(:\d{1,5})?$/.test(ip)) {
        return { error: 'proxyip 格式应为 host 或 host:port（IPv6 带方括号）' };
      }
      var ipm = ip.match(/:(\d{1,5})$/);
      if (ipm && (+ipm[1] < 1 || +ipm[1] > 65535)) return { error: 'proxyip 端口需为 1-65535 的整数' };
      ps.push('ip=' + encodeURIComponent(ip));
    } else if (t !== 'direct') {
      var px = buildProxyUrl(t);
      if (px.error) return px;
      ps.push(t + '=' + encodeURIComponent(px.value));
    }

    var out;
    if ($('path-token').checked) {
      out = pathVal() + '/' + encodeToken(ps.join('&')) + '?ed=' + EARLY_DATA;
    } else {
      out = pathVal() + '?' + ps.concat(['ed=' + EARLY_DATA]).join('&');
    }
    if (out.length > 1024) return { error: '生成的 Path 超过 1024 字符，请缩短代理地址或密码' };
    return { value: out };
  }

  function server() {
    var err = $('sv-err');
    var addr = $('sv-addr').value.trim();
    var port = $('sv-port').value.trim();
    err.textContent = '';

    addr = addr.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').split(/[/?#]/)[0];
    var m = addr.match(/^(\[[^\]]+\])(?::(\d{1,5}))?$/);
    if (m) {
      addr = m[1];
      if (!port && m[2]) port = m[2];
    } else {
      m = addr.match(/^([^:\[\]]+):(\d{1,5})$/);
      if (m) {
        addr = m[1];
        if (!port) port = m[2];
      }
    }
    if (!addr) addr = location.hostname || location.host;
    if ((addr.match(/:/g) || []).length > 1 && addr.charAt(0) !== '[') addr = '[' + addr + ']';
    if (!/^[A-Za-z0-9._\[\]:-]+$/.test(addr)) {
      err.textContent = '服务器地址格式不正确，请填 IP 或域名（不含协议与路径）';
      return null;
    }
    if (!port) port = location.port || '443';
    if (!/^\d{1,5}$/.test(port) || +port < 1 || +port > 65535) {
      err.textContent = '端口需为 1-65535 的整数';
      return null;
    }
    return { addr: addr, port: port };
  }

  function buildLink(path, target) {
    if (!target) return '';
    var host = location.host;
    var name = $('nm').value.trim() || (location.hostname || host);
    var q = 'security=tls&sni=' + encodeURIComponent(host) +
      '&type=ws&host=' + encodeURIComponent(host) +
      '&path=' + encodeURIComponent(path);
    if (proto() === 'trojan') {
      return 'trojan://' + encodeURIComponent(D.trojanPass) + '@' + target.addr + ':' + target.port + '?' + q + '#' + encodeURIComponent(name);
    }
    return 'vless://' + D.nodeId + '@' + target.addr + ':' + target.port + '?encryption=none&' + q + '#' + encodeURIComponent(name);
  }

  function syncSummary() {
    $('sum-proto').textContent = checkedLabel('proto');
    $('sum-ptype').textContent = checkedLabel('ptype');
    $('sum-ll').textContent = checkedLabel('ll');
    $('sum-path').textContent = pathVal() || '—';
    $('sum-path').title = $('out-path').value || '';
    if ($('sum-token')) {
      $('sum-token').textContent = $('path-token').checked ? 'Path Token' : '明文查询';
      $('sum-token').title = $('path-token').checked ? '策略参数编码为路径尾段，外层仅保留 ?ed=2560' : '策略参数以查询串形式跟在路径后';
    }
    $('out-link-label').textContent = proto() === 'trojan' ? 'Trojan 链接' : 'VLESS 链接';
  }

  function setState(mode) {
    var state = $('state'), action = $('action-state'), pill = $('top-state');
    if (mode === 'ok') {
      state.className = 'tag ok'; state.textContent = '已生成';
      action.className = 'tag ok'; action.textContent = '已生成';
      pill.className = 'pill ok'; pill.textContent = '已生成';
    } else if (mode === 'dirty') {
      state.className = 'tag stale'; state.textContent = '未更新';
      action.className = 'tag stale'; action.textContent = '未更新';
      pill.className = 'pill stale'; pill.textContent = '未更新';
    } else {
      state.className = 'tag stale'; state.textContent = '参数有误';
      action.className = 'tag stale'; action.textContent = '参数有误';
      pill.className = 'pill stale'; pill.textContent = '参数有误';
    }
  }

  function generate() {
    var target = server();
    var pathRes = buildPath();
    if (!target || pathRes.error) {
      var msg = pathRes.error || $('sv-err').textContent || '参数有误';
      $('out-link').value = '';
      $('out-path').value = '';
      $('id-server').textContent = '未生成';
      $('out-err').textContent = msg;
      syncSummary();
      clearQR('参数修正并重新生成链接后可生成二维码', false);
      dirty = true;
      setState('error');
      return false;
    }
    var link = buildLink(pathRes.value, target);
    $('out-err').textContent = '';
    $('out-path').value = pathRes.value;
    $('out-link').value = link;
    $('id-server').textContent = target.addr + ':' + target.port;
    syncSummary();
    if (link !== qrLink) {
      var hadQR = !!qrLink;
      qrLink = '';
      clearQR(hadQR ? '参数已变更，旧二维码作废，请点击下方按钮重新生成' : '点击按钮后生成，未点击前不发起外部请求', false);
    }
    dirty = false;
    $('gen-btn').classList.remove('dirty');
    $('gen-btn').textContent = '生成链接';
    setState('ok');
    return true;
  }

  function markDirty() {
    if (dirty) return;
    if (qrLink) {
      qrLink = '';
      clearQR('参数已变更，请重新生成二维码', false);
    }
    dirty = true;
    $('gen-btn').classList.add('dirty');
    $('gen-btn').textContent = '参数已修改 · 点击更新';
    setState('dirty');
  }

  function clearQR(text, isErr) {
    qrSeq++;
    if (qrUrl && typeof URL !== 'undefined' && URL.revokeObjectURL) {
      try { URL.revokeObjectURL(qrUrl); } catch (e) {}
      qrUrl = '';
    }
    var img = $('qr-img');
    img.hidden = true;
    img.removeAttribute('src');
    var tip = $('qr-tip');
    tip.className = 'qr-tip' + (isErr ? ' err' : '');
    tip.textContent = text;
    var btn = $('qr-gen');
    btn.disabled = false;
    btn.textContent = '生成二维码';
  }

  function makeQR() {
    var link = $('out-link').value;
    if (!link) {
      clearQR('链接未生成，请先修正参数并生成链接', true);
      return;
    }
    var seq = ++qrSeq;
    var btn = $('qr-gen');
    var tip = $('qr-tip');
    var img = $('qr-img');
    btn.disabled = true;
    btn.textContent = '生成中…';
    tip.className = 'qr-tip';
    tip.textContent = '正在请求二维码服务…';
    img.hidden = true;

    fetch(QR_API + '?text=' + encodeURIComponent(link) + '&level=M&size=320&format=svg')
      .then(function (r) { if (!r.ok) throw new Error('qr'); return r.blob(); })
      .then(function (blob) {
        if (seq !== qrSeq) return;
        if (qrUrl && URL.revokeObjectURL) { try { URL.revokeObjectURL(qrUrl); } catch (e) {} }
        qrUrl = URL.createObjectURL(blob);
        img.src = qrUrl;
        img.hidden = false;
        qrLink = link;
        tip.textContent = '手机扫码导入 · 点击放大';
        btn.disabled = false;
        btn.textContent = '重新生成二维码';
      })
      .catch(function () {
        if (seq !== qrSeq) return;
        clearQR('二维码生成失败，请重试或直接复制上方链接', true);
      });
  }

  function singbox(path, target) {
    var host = location.host;
    var tag = $('nm').value.trim() || location.hostname || host;
    var p = proto();
    var ob = {
      type: p,
      tag: tag,
      server: target.addr.replace(/^\[|\]$/g, ''),
      server_port: +target.port,
      tls: { enabled: true, server_name: host },
      transport: {
        type: 'ws',
        path: path,
        headers: { Host: host },
        max_early_data: EARLY_DATA,
        early_data_header_name: 'Sec-WebSocket-Protocol'
      }
    };
    if (p === 'trojan') ob.password = D.trojanPass;
    else ob.uuid = D.nodeId;
    return JSON.stringify({ outbounds: [ob] }, null, 2);
  }

  function xray(path, target) {
    var host = location.host;
    var addr = target.addr.replace(/^\[|\]$/g, '');
    var port = +target.port;
    var tag = $('nm').value.trim() || location.hostname || host;
    var p = proto();
    var ob = {
      protocol: p,
      tag: tag,
      streamSettings: {
        network: 'ws',
        security: 'tls',
        tlsSettings: { serverName: host },
        wsSettings: { type: 'ws', path: path, headers: { Host: host } }
      }
    };
    if (p === 'trojan') {
      ob.settings = { servers: [{ address: addr, port: port, password: D.trojanPass }] };
    } else {
      ob.settings = {
        vnext: [{ address: addr, port: port, users: [{ id: D.nodeId, encryption: 'none' }] }]
      };
    }
    return JSON.stringify({ outbounds: [ob] }, null, 2);
  }

  function download(name, text) {
    var blob = new Blob([text], { type: 'application/json;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) {} }, 0);
  }

  function exportCfg(kind) {
    if (!generate()) return;
    var path = $('out-path').value;
    var t = server();
    if (!path || !t) return;
    var tag = ($('nm').value.trim() || location.hostname || 'node').replace(/[^\w.-]+/g, '_');
    download(kind === 'sb' ? tag + '-sing-box.json' : tag + '-xray.json', kind === 'sb' ? singbox(path, t) : xray(path, t));
  }

  function copy(text, btn) {
    if (!text) return;
    function done() {
      btn.textContent = '已复制';
      clearTimeout(copyTimers[btn.id]);
      copyTimers[btn.id] = setTimeout(function () { btn.textContent = btn.getAttribute('data-label-copy') || '复制'; }, 1600);
    }
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch (e) {}
      document.body.removeChild(ta);
      done();
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else {
      fallback();
    }
  }

  /* ── Token 工具（纯本地计算：双向实时同步 + 链接反向解析 + 主面板回填） ── */

  var tmLastEdit = 'strategy'; // 'strategy' | 'token'：修改 UUID 时优先重算最后编辑的一侧
  var tmTab = 'sync';
  var tmScroll = { sync: 0, parse: 0 };
  var tmPwShown = false;
  var tmParams = null;
  var rpPwShown = false;
  var rpParams = null;
  var rpState = null;
  var RP_DEFAULT_NOTE = '「送到双向同步页」会把解码出的策略串放入「Token 双向同步」页签实时重编码（普通查询串链接可借此一键转成 Path Token）。「应用到主面板并生成链接」会覆盖主面板当前表单，自动设置 Path Token 开关并重新生成链接。';
  var RP_KEYS = [
    ['proto', 'rp-v-proto', 'rp-c-proto'],
    ['cred', 'rp-v-cred', 'rp-c-cred'],
    ['server', 'rp-v-server', 'rp-c-server'],
    ['sni', 'rp-v-sni', 'rp-c-sni'],
    ['name', 'rp-v-name', 'rp-c-name'],
    ['prefix', 'rp-v-prefix', 'rp-c-prefix'],
    ['token', 'rp-v-token', 'rp-c-token'],
    ['strategy', 'rp-v-strategy', 'rp-c-strategy']
  ];

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function decPart(s) {
    try { return decodeURIComponent(s); } catch (e) { return s; }
  }

  function parseAddrPort(seg, dflt) {
    if (!seg || typeof seg !== 'string') return null;
    var host, port, m, c, p;
    if (seg.charAt(0) === '[') {
      m = seg.match(/^\[([^\]]+)\](?::(\d+))?$/);
      if (!m || m[1].indexOf(':') === -1) return null;
      host = m[1];
      port = m[2] ? +m[2] : dflt;
    } else {
      c = seg.indexOf(':');
      if (c === -1) { host = seg; port = dflt; }
      else {
        if (seg.indexOf(':', c + 1) !== -1) return null;
        host = seg.slice(0, c);
        p = seg.slice(c + 1);
        if (!/^\d+$/.test(p)) return null;
        port = +p;
      }
    }
    if (!host || /[\s\\/?#@]/.test(host)) return null;
    if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
    return [host, port];
  }

  function parseAuthHostInfo(raw, dfltPort) {
    var username = '', password = '', hostPart = raw;
    var at = raw.lastIndexOf('@');
    var hasAuth = at !== -1;
    if (hasAuth) {
      var authPart = raw.substring(0, at);
      hostPart = raw.substring(at + 1);
      var i = authPart.indexOf(':');
      if (i !== -1) {
        username = decPart(authPart.substring(0, i));
        password = decPart(authPart.substring(i + 1));
      } else username = decPart(authPart);
    }
    var hp = parseAddrPort(hostPart, dfltPort);
    if (!hp) return null;
    if (hasAuth) {
      var enc = new TextEncoder();
      if (enc.encode(username).length > 255 || enc.encode(password).length > 255) return null;
    }
    return { username: username, password: password, hasAuth: hasAuth, hostname: hp[0], port: hp[1] };
  }

  function parseProxyInfo(raw) {
    if (!raw) return null;
    var m = raw.match(/^(socks5h?|https?):\/\/(.+)$/i);
    if (!m) return null;
    var scheme = m[1].toLowerCase();
    var type = scheme.indexOf('socks5') === 0 ? 'S5' : 'H';
    var cfg = parseAuthHostInfo(m[2], type === 'S5' ? 1080 : 8080);
    if (!cfg) return null;
    cfg.scheme = scheme;
    cfg.tls = scheme === 'https';
    cfg.type = type;
    return cfg;
  }

  function b64urlToBytes(str) {
    if (!str || !/^[A-Za-z0-9_-]+$/.test(str)) {
      throw new Error('Token 含非法字符（仅允许 A-Z a-z 0-9 - _）或为空');
    }
    var s = str.replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    var bin;
    try { bin = atob(s); } catch (e) { throw new Error('Token 的 base64 编码损坏（长度或填充不合法）'); }
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function hasKnownStrategyKey(sp) {
    for (var k in STRATEGY_KEYS) {
      if (Object.prototype.hasOwnProperty.call(STRATEGY_KEYS, k) && sp.has(k)) return true;
    }
    return false;
  }

  function decodeTokenStrict(token, uuid) {
    var key = uuidKeyBytes(uuid);
    if (!key) throw new Error('UUID 格式不正确（应为 8-4-4-4-12 的十六进制 UUID）');
    var ct = b64urlToBytes(token);
    if (!ct.length) throw new Error('Token 解码后为空');
    var pt = new Uint8Array(ct.length);
    for (var i = 0; i < ct.length; i++) pt[i] = ct[i] ^ key[i % 16];
    var raw;
    try { raw = new TextDecoder('utf-8', { fatal: true }).decode(pt); }
    catch (e) { throw new Error('密钥 UUID 不匹配，或 Token 被截断/篡改（还原结果不是合法文本）'); }
    if (raw.indexOf('=') === -1) throw new Error('密钥 UUID 不匹配，或 Token 不是策略串（缺少 = 号）');
    var sp = new URLSearchParams(raw);
    if (!hasKnownStrategyKey(sp)) throw new Error('密钥 UUID 不匹配，或 Token 不含已知策略键（s5/h/ip/g5/gh/ll 等）');
    return { raw: raw, params: sp };
  }

  /* 与 src/core.js 的 parseStrategy 同序同规则，返回错误信息数组 */
  function validateStrategy(sp) {
    var errors = [];
    var llRaw = sp.get('ll') || '0';
    var profiles = D.profiles || {};
    if (!Object.prototype.hasOwnProperty.call(profiles, llRaw)) {
      return ['参数 ll=' + llRaw + ' 不存在，可用值 ' + Object.keys(profiles).join(' / ')];
    }
    function nonEmpty(k) { var v = sp.get(k); return v !== null && v !== ''; }
    var pairs = [['s5', 'socks5'], ['h', 'http'], ['ip', 'proxyip']];
    for (var i = 0; i < pairs.length; i++) {
      if (nonEmpty(pairs[i][0]) && nonEmpty(pairs[i][1])) {
        errors.push('参数 ' + pairs[i][0] + ' 与别名 ' + pairs[i][1] + ' 不能重复指定');
      }
    }
    if (nonEmpty('g5') && nonEmpty('gh')) errors.push('参数 g5 与 gh 不能同时指定（全局出站只能二选一）');
    var hasGlobal = nonEmpty('g5') || nonEmpty('gh');
    var hasLocal = nonEmpty('s5') || nonEmpty('socks5') || nonEmpty('h') || nonEmpty('http') || nonEmpty('ip') || nonEmpty('proxyip');
    if (hasGlobal && hasLocal) errors.push('全局出站参数（g5/gh）不能与局部备用参数（s5/h/ip）混用');

    function checkProxy(keys, want, scheme) {
      for (var j = 0; j < keys.length; j++) {
        var k = keys[j], raw = sp.get(k);
        if (raw === null || raw === '') continue;
        var full = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : scheme + raw;
        var p = parseProxyInfo(full);
        if (!p) { errors.push('参数 ' + k + ' 不是合法的代理地址'); return; }
        if (p.type !== want) { errors.push('参数 ' + k + ' 需要 ' + scheme + ' 协议'); return; }
      }
    }
    checkProxy(['g5'], 'S5', 'socks5://');
    checkProxy(['gh'], 'H', 'http://');
    checkProxy(['s5', 'socks5'], 'S5', 'socks5://');
    checkProxy(['h', 'http'], 'H', 'http://');

    var ipRaw = sp.get('ip') || sp.get('proxyip');
    if (ipRaw && !parseAddrPort(decPart(ipRaw), 443)) errors.push('参数 ip 不是合法的 host:port');
    return errors;
  }

  function fmtHostPort(host, port) {
    var h = String(host);
    if (h.indexOf(':') !== -1 && h.charAt(0) !== '[') h = '[' + h + ']';
    return h + ':' + port;
  }

  function proxyDetailHtml(raw, label, shown) {
    var full = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : (label.indexOf('SOCKS5') === 0 ? 'socks5://' : 'http://') + raw;
    var p = parseProxyInfo(full);
    if (!p) return label + '：<span class="tm-code">' + escHtml(raw) + '</span>（地址无法解析）';
    var authText = p.hasAuth
      ? ('用户名 <span class="tm-code">' + escHtml(p.username || '（空）') + '</span>，密码 <span class="tm-code">' +
        (shown ? escHtml(p.password) : '••••••') + '</span>')
      : '无认证';
    return label + '：地址 <span class="tm-code">' + escHtml(fmtHostPort(p.hostname, p.port)) + '</span>（' + escHtml(p.scheme) + '）<br>' + authText;
  }

  function renderDetailInto(boxId, eyeId, sp, shown) {
    var rows = [];
    var hasCred = false;
    var seen = {};
    sp.forEach(function (val, key) {
      if (seen[key]) return;
      seen[key] = true;
      var row = '';
      if (key === 'll') {
        row = '<b>ll=' + escHtml(val || '0') + '</b>传输档位：' + escHtml(LL_NAMES[val || '0'] || '自定义值');
      } else if (key === 's5' || key === 'socks5') {
        row = '<b>' + escHtml(key) + '</b>' + proxyDetailHtml(val, 'SOCKS5 备用', shown);
        hasCred = true;
      } else if (key === 'h' || key === 'http') {
        row = '<b>' + escHtml(key) + '</b>' + proxyDetailHtml(val, 'HTTP 备用（CONNECT）', shown);
        hasCred = true;
      } else if (key === 'g5') {
        row = '<b>g5</b>' + proxyDetailHtml(val, 'SOCKS5 全局', shown);
        hasCred = true;
      } else if (key === 'gh') {
        row = '<b>gh</b>' + proxyDetailHtml(val, 'HTTP 全局（CONNECT）', shown);
        hasCred = true;
      } else if (key === 'ip' || key === 'proxyip') {
        var a = parseAddrPort(decPart(val), 443);
        row = '<b>' + escHtml(key) + '</b>proxyip 中转：地址 <span class="tm-code">' + escHtml(a ? fmtHostPort(a[0], a[1]) : val) + '</span>';
      } else {
        row = '<b>' + escHtml(key) + '</b>未识别的参数 <span class="tm-code">' + escHtml(val) + '</span>（服务端忽略此键）';
      }
      rows.push('<div class="tm-row">' + row + '</div>');
    });
    $(boxId).innerHTML = rows.join('') || '<div class="tm-row">无策略参数（默认纯直连 + 均衡档）</div>';
    $(eyeId).hidden = !hasCred;
    $(eyeId).textContent = shown ? '隐藏凭据' : '显示凭据';
  }

  function setVerdict(id, kind, text) {
    var el = $(id);
    el.className = 'tm-verdict ' + kind;
    el.textContent = text;
  }

  /* 策略串松散解析与规范化：允许直接写原始代理地址，%XX 按标准 URL 规则解码一次 */
  function splitLoosePairs(input) {
    var s = String(input || '').trim().replace(/^\?/, '');
    if (!s) return [];
    return s.split(/&(?=[A-Za-z_][A-Za-z0-9_-]*=)/).filter(function (seg) { return seg.trim() !== ''; });
  }

  function parseLooseMap(input) {
    var pairs = splitLoosePairs(input);
    var map = new Map();
    for (var i = 0; i < pairs.length; i++) {
      var seg = pairs[i];
      var eq = seg.indexOf('=');
      if (eq === -1) {
        var kOnly = decPart(seg.trim());
        if (kOnly) map.set(kOnly, '');
      } else {
        var k = decPart(seg.slice(0, eq).trim());
        var v = decPart(seg.slice(eq + 1).trim());
        if (k) map.set(k, v);
      }
    }
    return map;
  }

  // 生成与服务端 buildProxyUrl 完全一致的内部代理 URL（用户凭据编码一次）
  function buildInnerProxyUrl(raw) {
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) return raw;
    var p = parseProxyInfo(raw);
    if (!p) return raw;
    var auth = '';
    if (p.hasAuth || p.username || p.password) {
      auth = encodeURIComponent(p.username) + (p.password ? ':' + encodeURIComponent(p.password) : '') + '@';
    }
    return p.scheme + '://' + auth + fmtHostPort(p.hostname, p.port);
  }

  var PROXY_STRATEGY_KEYS = { s5: 1, socks5: 1, h: 1, http: 1, g5: 1, gh: 1 };

  function canonicalQueryFromInput(input) {
    var map = parseLooseMap(input);
    var parts = [];
    map.forEach(function (v, k) {
      var val = PROXY_STRATEGY_KEYS[k] ? buildInnerProxyUrl(v) : v;
      parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(val));
    });
    return { query: parts.join('&'), map: map };
  }

  function currentTmPrefix() {
    var p = $('tm-path-prefix').value.trim();
    if (!p) p = pathVal();
    if (p.charAt(0) !== '/') p = '/' + p;
    return p.replace(/\/+$/, '');
  }

  function tmPreviewTarget() {
    return server() || { addr: (location.hostname || location.host || '127.0.0.1'), port: location.port || '443' };
  }

  function writeTmPreviewPath(tok) {
    var fp = tok ? (currentTmPrefix() + '/' + tok + '?ed=' + EARLY_DATA) : '';
    $('tm-fullpath').value = fp;
    $('tm-link').value = fp ? buildLink(fp, tmPreviewTarget()) : '';
    return fp;
  }

  function syncFromStrategy() {
    var text = $('tm-strategy').value;
    var uuid = $('tm-uuid').value.trim();
    tmPwShown = false;
    if (!text.trim()) {
      $('tm-token').value = '';
      writeTmPreviewPath('');
      tmParams = new URLSearchParams('');
      renderDetailInto('tm-detail', 'tm-eye', tmParams, false);
      setVerdict('tm-verdict', 'info', '策略串为空。可直接输入如 ll=2&s5=socks5://user:pass@1.2.3.4:1080，或点击上方「导入主面板当前配置」。');
      $('tm-meta').textContent = '';
      return;
    }
    if (!uuidKeyBytes(uuid)) {
      $('tm-token').value = '';
      writeTmPreviewPath('');
      tmParams = null;
      renderDetailInto('tm-detail', 'tm-eye', new URLSearchParams(''), false);
      setVerdict('tm-verdict', 'bad', '密钥 UUID 格式不正确（应为 8-4-4-4-12 十六进制 UUID），无法编码 Token。');
      $('tm-meta').textContent = '';
      return;
    }
    var canon = canonicalQueryFromInput(text);
    var sp = new URLSearchParams(canon.query);
    var tok = encodeTokenWith(canon.query, uuid);
    $('tm-token').value = tok;
    tmParams = sp;
    var errors = validateStrategy(sp);
    var knownOk = hasKnownStrategyKey(sp);
    if (!canon.map.size) {
      setVerdict('tm-verdict', 'bad', '未识别到有效的 key=value 参数，服务端无法解析该策略串，握手会返回 404。');
    } else if (!knownOk) {
      setVerdict('tm-verdict', 'bad', '策略串不含服务端认识的策略键（ll / s5 / h / ip / g5 / gh 等），服务端会拒绝并返回 404。');
    } else if (errors.length) {
      setVerdict('tm-verdict', 'bad', '参数校验未通过，服务端握手会返回 404：' + errors.join('；'));
    } else {
      var note = canon.query === text.trim() ? '' : '（已自动完成标准 URL 编码，上方保持你的原始输入不变）';
      setVerdict('tm-verdict', 'ok', '参数校验通过，已实时生成 Token，服务端可正常握手。' + note);
    }
    renderDetailInto('tm-detail', 'tm-eye', sp, false);
    var fp = writeTmPreviewPath(tok);
    $('tm-meta').textContent = '实际编码查询串：' + (canon.query || '（空）') + ' · Token 长度：' + tok.length + ' 字符 · 完整 Path 长度：' + fp.length +
      (fp.length > 1024 ? '（超过 1024 字符上限，可能被拒绝）' : ' 字符');
  }

  function syncFromToken() {
    var tok = $('tm-token').value.trim();
    var uuid = $('tm-uuid').value.trim();
    tmPwShown = false;
    if (!tok) {
      $('tm-strategy').value = '';
      writeTmPreviewPath('');
      tmParams = new URLSearchParams('');
      renderDetailInto('tm-detail', 'tm-eye', tmParams, false);
      setVerdict('tm-verdict', 'info', 'Token 已清空。可粘贴新的 Token 自动解码，或直接在上方的策略串里输入参数。');
      $('tm-meta').textContent = '';
      return;
    }
    if (!uuidKeyBytes(uuid)) {
      $('tm-token').setAttribute('aria-invalid', 'true');
      writeTmPreviewPath('');
      setVerdict('tm-verdict', 'bad', '密钥 UUID 格式不正确（应为 8-4-4-4-12 十六进制 UUID），无法解码 Token。');
      return;
    }
    try {
      var dec = decodeTokenStrict(tok, uuid);
      $('tm-token').removeAttribute('aria-invalid');
      $('tm-strategy').value = dec.raw;
      tmParams = dec.params;
      var errors = validateStrategy(dec.params);
      if (errors.length) setVerdict('tm-verdict', 'bad', 'Token 解码成功，但服务端策略校验会拒绝（握手 404）：' + errors.join('；'));
      else setVerdict('tm-verdict', 'ok', 'Token 解码成功，参数校验通过（已同步到上方策略串，可直接修改文字重新生成 Token）。');
      renderDetailInto('tm-detail', 'tm-eye', dec.params, false);
      var fp = writeTmPreviewPath(tok);
      $('tm-meta').textContent = 'Token 长度：' + tok.length + ' 字符 · 解码策略串长度：' + dec.raw.length + ' 字符 · 完整 Path 长度：' + fp.length +
        (fp.length > 1024 ? '（超过 1024 字符上限，可能被拒绝）' : ' 字符');
    } catch (e) {
      $('tm-token').setAttribute('aria-invalid', 'true');
      tmParams = null;
      // 保留上方已写策略串不被坏 Token 清掉，但清空派生链接避免误复制
      writeTmPreviewPath('');
      renderDetailInto('tm-detail', 'tm-eye', new URLSearchParams(''), false);
      setVerdict('tm-verdict', 'bad', 'Token 解码失败（上方策略串保持原样未改动）：' + (e.message || '无效 Token'));
      $('tm-meta').textContent = '';
    }
  }

  function fillStrategyFromMainForm() {
    var t = ptypeVal();
    var parts = ['ll=' + llv()];
    if (t === 'ip') {
      var ip = $('ip-host').value.trim();
      if (!ip) return { error: '主面板当前选择 proxyip 中转，但中转地址为空，请先填写地址。' };
      parts.push('ip=' + ip);
    } else if (t !== 'direct') {
      var px = buildProxyUrl(t);
      if (px.error) return { error: '主面板代理信息不完整：' + px.error };
      parts.push(t + '=' + safeDecode(px.value));
    }
    return { query: parts.join('&') };
  }

  function setTmApplyStatus(text, isErr) {
    var el = $('tm-apply-status');
    el.className = 'tm-hint' + (isErr ? ' bad' : '');
    el.textContent = text;
  }

  function applyBuilder() {
    var llSel = $('tm-b-ll').value;
    var typeSel = $('tm-b-type').value;
    var valRaw = $('tm-b-val').value.trim();
    var hint = $('tm-b-hint');
    if (!llSel && !typeSel) {
      hint.textContent = '请至少选择一个档位或出站方式后再写入。';
      return;
    }
    var map = parseLooseMap($('tm-strategy').value);
    if (llSel !== '') map.set('ll', llSel);

    if (typeSel === 'direct') {
      ['s5', 'socks5', 'h', 'http', 'ip', 'proxyip', 'g5', 'gh'].forEach(function (k) { map.delete(k); });
    } else if (typeSel) {
      if (!valRaw) {
        hint.textContent = '请在下方输入框粘贴代理链接或填写 host:port 后再写入该出站方式。';
        return;
      }
      if (typeSel === 'ip') {
        var ipClean = valRaw.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').split(/[/?#]/)[0];
        var hp = parseAddrPort(ipClean, 443);
        if (!hp) { hint.textContent = 'proxyip 地址格式不正确：应为 host 或 host:port（IPv6 带方括号，端口 1-65535）。'; return; }
        map.delete('proxyip');
        map.set('ip', fmtHostPort(hp[0], hp[1]));
      } else {
        var wantSocks = typeSel === 's5' || typeSel === 'g5';
        if (/^[a-z][a-z0-9+.-]*:\/\//i.test(valRaw)) {
          var parsed = parseLink(valRaw);
          if (!parsed) { hint.textContent = '代理链接格式无法识别，请检查是否为 socks5://user:pass@host:1080 或 http://host:8080。'; return; }
          if (parsed.socks !== wantSocks) {
            hint.textContent = '链接协议与所选出站不符：当前选的是 ' + (wantSocks ? 'SOCKS5' : 'HTTP') + '，但粘贴的是 ' + (parsed.socks ? 'SOCKS5' : 'HTTP') + ' 代理。';
            return;
          }
          var scheme = wantSocks ? (parsed.socksh ? 'socks5h' : 'socks5') : (parsed.tls ? 'https' : 'http');
          var auth = (parsed.user || parsed.pass) ? (parsed.user + (parsed.pass ? ':' + parsed.pass : '') + '@') : '';
          var hostOnly = parsed.host.replace(/^\[|\]$/g, '');
          map.set(typeSel, scheme + '://' + auth + fmtHostPort(hostOnly, +parsed.port));
        } else {
          var hp2 = parseAddrPort(valRaw, wantSocks ? 1080 : 8080);
          if (!hp2) { hint.textContent = '代理地址格式不正确，支持纯 host:port 或带协议头的完整链接（IPv6 带方括号）。'; return; }
          map.set(typeSel, (wantSocks ? 'socks5://' : 'http://') + fmtHostPort(hp2[0], hp2[1]));
        }
        if (typeSel === 's5') map.delete('socks5');
        if (typeSel === 'h') map.delete('http');
      }
    }

    var parts = [];
    map.forEach(function (v, k) { parts.push(k + '=' + v); });
    $('tm-strategy').value = parts.join('&');
    $('tm-b-val').value = '';
    tmLastEdit = 'strategy';
    hint.textContent = '已合并写入策略串并重新生成 Token（下方校验结果已同步刷新）。';
    syncFromStrategy();
  }

  /* ── 链接反向解析 ── */

  function parseShareLink(raw) {
    var m = String(raw || '').trim().match(/^(vless|trojan):\/\/([^@\/\s?#]+)@([^\/\s?#]+)(?:\?([^#]*))?(?:#([\s\S]*))?$/i);
    if (!m) return null;
    var sp = new URLSearchParams(m[4] || '');
    var hp = parseAddrPort(m[3], 443);
    return {
      proto: m[1].toLowerCase(),
      cred: decPart(m[2]),
      serverHost: hp ? hp[0] : m[3],
      serverPort: hp ? String(hp[1]) : '',
      hostOk: !!hp,
      name: m[5] !== undefined ? safeDecode(m[5]) : '',
      sni: sp.get('sni') || sp.get('host') || '',
      wsPath: sp.get('path') || ''
    };
  }

  // 与服务端 matchRoute 完全一致的路由与尾段判定
  function analyzeWsPath(wsPath, uuid) {
    var raw = String(wsPath || '').trim();
    if (raw && raw.charAt(0) !== '/') raw = '/' + raw;
    var outerQuery = '';
    var qi = raw.indexOf('?');
    if (qi >= 0) { outerQuery = raw.slice(qi + 1); raw = raw.slice(0, qi); }
    var inlineQuery = '';
    var low = raw.toLowerCase().indexOf('%3f');
    if (low >= 0) { inlineQuery = raw.slice(low + 3); raw = raw.slice(0, low); }
    var cleanPath = raw;

    var prefix = '';
    var paths = D.paths || [];
    for (var i = 0; i < paths.length; i++) {
      var p = paths[i];
      if (cleanPath === p || (cleanPath.length > p.length && cleanPath.indexOf(p + '/') === 0)) { prefix = p; break; }
    }
    if (!prefix) {
      return {
        kind: 'invalid', prefix: '', token: '', fullPath: wsPath, params: null, strategyText: '',
        outerQuery: outerQuery, inlineQuery: inlineQuery,
        message: '路径未命中任何预设接入路径（' + paths.join(' / ') + '），服务端路由校验直接返回 404'
      };
    }

    var tail = cleanPath.length > prefix.length ? cleanPath.slice(prefix.length + 1) : '';
    if (tail.indexOf('/') !== -1) {
      var qMulti = inlineQuery ? inlineQuery : outerQuery;
      return {
        kind: 'plain', prefix: prefix, token: '', fullPath: wsPath, params: new URLSearchParams(qMulti || ''),
        strategyText: qMulti, multiLevel: true, outerQuery: outerQuery, inlineQuery: inlineQuery
      };
    }
    if (cleanPath.length > prefix.length && tail === '') {
      return {
        kind: 'invalid', prefix: prefix, token: '', fullPath: wsPath, params: null, strategyText: '',
        outerQuery: outerQuery, inlineQuery: inlineQuery,
        message: '路径末尾多了一个空斜杠段（' + prefix + '/），服务端将其视为损坏的 Token 尾段而返回 404（去掉末尾斜杠即恢复正常）'
      };
    }
    if (!tail) {
      var useQ = inlineQuery ? inlineQuery : outerQuery;
      return {
        kind: 'plain', prefix: prefix, token: '', fullPath: wsPath, params: new URLSearchParams(useQ || ''),
        strategyText: useQ, exactMatch: true, outerQuery: outerQuery, inlineQuery: inlineQuery
      };
    }
    try {
      var dec = decodeTokenStrict(tail, uuid);
      var merged = dec.params;
      if (inlineQuery) {
        merged = new URLSearchParams(inlineQuery);
        dec.params.forEach(function (v, k) { merged.set(k, v); });
      }
      return {
        kind: 'token', prefix: prefix, token: tail, fullPath: wsPath, params: merged,
        strategyText: dec.raw, outerQuery: outerQuery, inlineQuery: inlineQuery
      };
    } catch (e) {
      return {
        kind: 'invalid', prefix: prefix, token: tail, fullPath: wsPath, params: null, strategyText: '',
        outerQuery: outerQuery, inlineQuery: inlineQuery,
        message: 'Token 尾段解码失败：' + (e.message || '无效 Token') + '（服务端此时直接返回 404，不会改用外层查询串）'
      };
    }
  }

  function checkFormRepresentable(sp) {
    var active = [];
    function nonEmpty(k) { var v = sp.get(k); return v !== null && v !== ''; }
    if (nonEmpty('g5')) active.push('g5');
    if (nonEmpty('gh')) active.push('gh');
    if (nonEmpty('s5') || nonEmpty('socks5')) active.push('s5');
    if (nonEmpty('h') || nonEmpty('http')) active.push('h');
    if (nonEmpty('ip') || nonEmpty('proxyip')) active.push('ip');
    if (active.length > 1) {
      return {
        ok: false,
        msg: '策略同时启用了多路局部备用（' + active.join(' + ') + '），服务端支持并存竞速，但主面板出站卡片为单选，无法完整表达。为避免丢失线路，工具不会改写主面板表单——请直接使用上方生成的完整 Path 或节点链接。'
      };
    }
    return { ok: true, active: active, single: active[0] || 'direct' };
  }

  function setRpRow(key, val) {
    RP_KEYS.forEach(function (pair) {
      if (pair[0] === key) $(pair[1]).value = val == null ? '' : String(val);
    });
  }

  function updateRpButtonsAndNote(notePrefix) {
    var btnApply = $('rp-apply'), btnSync = $('rp-to-sync');
    var notes = [];
    var canApply = false;
    var canSync = false;

    if (rpState && rpState.params && rpState.kind !== 'invalid') {
      var sErr = validateStrategy(rpState.params);
      var rep = checkFormRepresentable(rpState.params);
      canSync = true;
      canApply = sErr.length === 0 && rep.ok;
      rpState.useToken = rpState.kind === 'token';
      if (!rep.ok) notes.push(rep.msg);
      if (sErr.length) notes.push('参数校验未通过：' + sErr.join('；'));
      if (rpState.kind === 'plain') notes.push('源路径使用明文查询串，应用后「隐藏出站参数（Path Token）」保持关闭；如需改成 Token，点「送到双向同步页」即可自动转换。');
      else notes.push('应用后将开启「隐藏出站参数（Path Token）」。');
      if (rpState.link) {
        if (rpState.link.proto === 'vless' && rpState.link.cred && rpState.link.cred !== D.nodeId) {
          notes.push('链接 UUID 与本节点不同：应用后生成的链接使用本节点 UUID 与本节点密钥加密。');
        }
        if (rpState.link.proto === 'trojan' && rpState.link.cred && rpState.link.cred !== D.trojanPass) {
          notes.push('链接密码与本节点 Trojan 密码不同：应用后生成的链接使用本节点 Trojan 密码。');
        }
        if (rpState.link.sni && rpState.link.sni !== (location.host || '')) {
          notes.push('原链接 SNI（' + rpState.link.sni + '）与当前面板域名不同：主面板生成链接的 SNI 固定使用当前面板域名。');
        }
      }
      if (rpState.prefix && (D.paths || []).indexOf(rpState.prefix) === -1) {
        notes.push('接入前缀 ' + rpState.prefix + ' 不在预设单选项中，应用后作为自定义前缀写入（需服务端 CFG.pathPrefix 同样包含它）。');
      }
    } else {
      notes.push('解析出合法且服务端接受的策略参数后，才能应用到主面板或送去双向同步。');
    }

    btnApply.disabled = !canApply;
    btnSync.disabled = !canSync;
    $('rp-backfill-note').textContent = (notePrefix ? notePrefix + ' ' : '') + (notes.length ? notes.join(' ') : RP_DEFAULT_NOTE);
  }

  function runReverseParse() {
    var raw = $('rp-input').value.trim();
    rpPwShown = false;
    rpParams = null;
    rpState = null;
    if (!raw) {
      setVerdict('rp-verdict', 'info', '粘贴链接后自动拆分字段并解码 Token。');
      $('rp-meta').textContent = '';
      RP_KEYS.forEach(function (pair) { $(pair[1]).value = ''; });
      renderDetailInto('rp-detail', 'rp-eye', new URLSearchParams(''), false);
      updateRpButtonsAndNote('');
      return;
    }

    var link = null;
    var uuid = $('tm-uuid').value.trim();
    var a = null;
    var extraNotes = [];

    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) {
      link = parseShareLink(raw);
      if (!link || !link.hostOk) {
        setVerdict('rp-verdict', 'bad', '链接格式无法识别：仅支持合法的 vless:// 或 trojan:// 链接（地址端口需正确，IPv6 须带方括号）。');
        $('rp-meta').textContent = '';
        RP_KEYS.forEach(function (pair) { $(pair[1]).value = ''; });
        renderDetailInto('rp-detail', 'rp-eye', new URLSearchParams(''), false);
        updateRpButtonsAndNote('链接解析失败。');
        return;
      }
      if (link.proto === 'vless' && UUID_RE.test(link.cred) && link.cred.toLowerCase() !== uuid.toLowerCase()) {
        uuid = link.cred;
        $('tm-uuid').value = uuid;
        extraNotes.push('已自动把解码密钥 UUID 切换为该链接的 UUID（「Token 双向同步」页签的密钥也一并更新）。');
        // 同步页若已有内容，跟随新密钥重算保持一致
        if ($('tm-strategy').value.trim()) { tmLastEdit = 'strategy'; syncFromStrategy(); }
        else if ($('tm-token').value.trim()) { tmLastEdit = 'token'; syncFromToken(); }
      } else if (link.proto === 'trojan') {
        extraNotes.push('Trojan 链接凭据是密码而非 UUID，Token 解码仍使用「Token 双向同步」页签里的密钥 UUID（' + uuid + '）。');
      }
      var wsPath = link.wsPath || pathVal();
      if (!link.wsPath) extraNotes.push('链接未包含 path 参数，暂按主面板当前接入路径分析。');
      a = analyzeWsPath(wsPath, uuid);
    } else if (raw.charAt(0) === '/') {
      a = analyzeWsPath(raw, uuid);
      extraNotes.push('输入为完整 Path（非完整链接），协议、凭据与服务器地址字段留空，应用时沿用主面板当前值。');
    } else {
      var prefixBare = pathVal();
      try {
        var bare = decodeTokenStrict(raw, uuid);
        a = {
          kind: 'token', prefix: prefixBare, token: raw,
          fullPath: prefixBare + '/' + raw + '?ed=' + EARLY_DATA,
          params: bare.params, strategyText: bare.raw, outerQuery: '', inlineQuery: ''
        };
      } catch (e) {
        a = {
          kind: 'invalid', prefix: prefixBare, token: raw, fullPath: '',
          params: null, strategyText: '', outerQuery: '', inlineQuery: '',
          message: 'Token 解码失败：' + (e.message || '无效 Token')
        };
      }
      extraNotes.push('输入按纯 Token 处理，完整 Path 的接入前缀取当前面板路径 ' + prefixBare + '。');
    }

    var linkServer = '';
    if (link && link.serverHost) {
      var sh = link.serverHost.indexOf(':') !== -1 ? '[' + link.serverHost + ']' : link.serverHost;
      linkServer = sh + ':' + link.serverPort;
    }
    setRpRow('proto', link ? link.proto.toUpperCase() : '');
    setRpRow('cred', link ? link.cred : '');
    setRpRow('server', linkServer);
    setRpRow('sni', link ? link.sni : '');
    setRpRow('name', link ? link.name : '');
    setRpRow('prefix', a.prefix || '');
    setRpRow('token', a.token || (a.kind === 'plain' ? '（未使用 Token，参数在查询串中）' : ''));
    setRpRow('strategy', a.params ? a.strategyText : '');

    var meta = extraNotes.slice();
    meta.push('接入前缀：' + (a.prefix || '未命中'));
    if (a.token) meta.push('Token 长度：' + a.token.length + ' 字符');
    if (a.kind === 'token' && a.outerQuery) meta.push('外层 ? 查询串存在（服务端在 Token 模式下忽略外层策略参数）：' + a.outerQuery);
    if (a.inlineQuery) meta.push('%3F 内联参数已按服务端规则合并（同名键 Token 内优先）');
    $('rp-meta').textContent = meta.join(' · ');

    if (a.kind === 'invalid') {
      rpState = a;
      a.params = null;
      rpParams = null;
      renderDetailInto('rp-detail', 'rp-eye', new URLSearchParams(''), false);
      setVerdict('rp-verdict', 'bad', '服务端握手会返回 404：' + a.message);
      updateRpButtonsAndNote('当前内容无法作为合法连接使用。');
      return;
    }

    rpParams = a.params;
    renderDetailInto('rp-detail', 'rp-eye', a.params, false);
    rpState = {
      kind: a.kind, prefix: a.prefix, token: a.token, fullPath: a.fullPath,
      params: new URLSearchParams(a.params.toString()), strategyText: a.strategyText,
      link: link, uuid: uuid
    };
    var errors = validateStrategy(a.params);
    if (errors.length) {
      setVerdict('rp-verdict', 'bad', '服务端会拒绝连接（握手返回 404）：' + errors.join('；'));
    } else if (a.kind === 'plain') {
      var desc = a.strategyText
        ? (a.multiLevel ? '多级尾段按普通路径处理，策略参数取自查询串（未使用 Token）。' : '这是普通明文查询串路径（未使用 Path Token），参数直接跟在 ? 后。')
        : '纯接入路径且未携带任何查询参数，服务端按「纯直连 + 均衡档 ll=0」处理。';
      setVerdict('rp-verdict', 'info', desc + ' 参数校验通过。');
    } else {
      setVerdict('rp-verdict', 'ok', 'Token 解码成功，参数校验通过（服务端策略校验可通过，不会因此返回 404）。');
    }
    updateRpButtonsAndNote('');
  }

  function setProtoRadio(v) {
    if (v !== 'vless' && v !== 'trojan') return;
    document.querySelectorAll('input[name="proto"]').forEach(function (el) {
      el.checked = el.value === v;
    });
    onProtoChange(false);
  }

  function applyParamsToMainForm(opts) {
    var sp = new URLSearchParams(opts.params.toString());
    var errors = validateStrategy(sp);
    if (errors.length) return { ok: false, msg: '服务端策略校验未通过，已拒绝应用：' + errors.join('；') };
    var rep = checkFormRepresentable(sp);
    if (!rep.ok) return { ok: false, msg: rep.msg };
    var t = rep.single;

    var proxyInfo = null;
    if (t === 's5' || t === 'h' || t === 'g5' || t === 'gh') {
      var raw = t === 's5' ? (sp.get('s5') || sp.get('socks5'))
        : t === 'h' ? (sp.get('h') || sp.get('http')) : sp.get(t);
      var full = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw
        : ((t === 's5' || t === 'g5') ? 'socks5://' : 'http://') + raw;
      proxyInfo = parseProxyInfo(full);
      if (!proxyInfo) return { ok: false, msg: '代理地址解析失败，未改动主面板表单。' };
    }

    if (opts.proto === 'vless' || opts.proto === 'trojan') setProtoRadio(opts.proto);
    setPtype(t);
    if (proxyInfo) {
      $('pr-host').value = fmtHostPort(proxyInfo.hostname, proxyInfo.port);
      $('pr-user').value = proxyInfo.username;
      $('pr-pass').value = proxyInfo.password;
      $('pr-link').value = '';
      if (t === 's5' || t === 'g5') setS5scheme(proxyInfo.scheme === 'socks5h' ? 'socks5h' : 'socks5');
      else setPscheme(proxyInfo.tls ? 'https' : 'http');
    }
    if (t === 'ip') {
      $('ip-host').value = decPart(sp.get('ip') || sp.get('proxyip'));
    }
    setLL(sp.get('ll') || '0');

    if (opts.name !== null && opts.name !== undefined) $('nm').value = opts.name;
    if (opts.serverHost) $('sv-addr').value = opts.serverHost;
    if (opts.serverPort) $('sv-port').value = String(opts.serverPort);
    $('sv-err').textContent = '';

    if (opts.prefix) applyPrefixToForm(opts.prefix);
    $('path-token').checked = !!opts.useToken;

    uf();
    ph();
    renderLL();
    if (!generate()) {
      return { ok: false, msg: '已写入主面板表单，但生成链接未成功：' + ($('out-err').textContent || '请检查主面板参数') };
    }
    return { ok: true };
  }

  function switchToolTab(name) {
    tmTab = name === 'parse' ? 'parse' : 'sync';
    var syncOn = tmTab === 'sync';
    $('tm-tab-sync').className = syncOn ? 'tm-tab active' : 'tm-tab';
    $('tm-tab-sync').setAttribute('aria-selected', syncOn ? 'true' : 'false');
    $('tm-tab-parse').className = syncOn ? 'tm-tab' : 'tm-tab active';
    $('tm-tab-parse').setAttribute('aria-selected', syncOn ? 'false' : 'true');
    $('tm-pane-sync').hidden = !syncOn;
    $('tm-pane-parse').hidden = syncOn;
  }

  function saveToolScroll() {
    var s = $('tm-pane-sync'), p = $('tm-pane-parse');
    if (s) tmScroll.sync = s.scrollTop || 0;
    if (p) tmScroll.parse = p.scrollTop || 0;
  }

  function restoreToolScroll() {
    var s = $('tm-pane-sync'), p = $('tm-pane-parse');
    if (s && tmTab === 'sync') s.scrollTop = tmScroll.sync || 0;
    if (p && tmTab === 'parse') p.scrollTop = tmScroll.parse || 0;
  }

  function openToolModal() {
    $('tool-menu').hidden = true;
    $('tool-menu-btn').setAttribute('aria-expanded', 'false');
    $('tm-uuid').value = D.nodeId || '';
    $('tm-path-prefix').value = pathVal();
    $('tm-b-ll').value = '';
    $('tm-b-type').value = '';
    $('tool-modal').classList.add('open');
    $('tool-modal').setAttribute('aria-hidden', 'false');
    if (!$('tm-strategy').value.trim() && !$('tm-token').value.trim()) {
      var init = fillStrategyFromMainForm();
      $('tm-strategy').value = init.query || 'll=0';
    }
    setTmApplyStatus('把策略串里的档位、出站方式、代理地址与账号密码、接入前缀写入主面板卡片（会覆盖当前填写内容），自动勾选 Path Token 并立即生成链接。', false);
    tmLastEdit = 'strategy';
    syncFromStrategy();
    switchToolTab(tmTab);
    restoreToolScroll();
    setTimeout(restoreToolScroll, 30);
    if (!$('tm-pane-parse').hidden && $('rp-input').value.trim()) runReverseParse();
  }

  function closeToolModal() {
    saveToolScroll();
    $('tool-modal').classList.remove('open');
    $('tool-modal').setAttribute('aria-hidden', 'true');
  }

  function focusMainOutput() {
    var el = $('out-link');
    if (el && typeof el.scrollIntoView === 'function') {
      try { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {}
    }
  }

  function bindToolUI() {
    $('tool-menu-btn').addEventListener('click', function () {
      var menu = $('tool-menu');
      menu.hidden = !menu.hidden;
      this.setAttribute('aria-expanded', menu.hidden ? 'false' : 'true');
    });
    $('tool-token-btn').addEventListener('click', openToolModal);
    $('tm-close').addEventListener('click', closeToolModal);
    /* 遮罩关闭防误触：按下与松开都落在遮罩本身才关闭；
       在弹窗里拖选文字、拖滚动条、滑动结束松手到遮罩上都不会误关 */
    var modalEl = $('tool-modal');
    var maskDown = false;
    modalEl.addEventListener('pointerdown', function (e) { maskDown = !!(e && e.target === modalEl); });
    modalEl.addEventListener('pointerup', function (e) {
      if (!(e && e.target === modalEl)) maskDown = false;
    });
    modalEl.addEventListener('pointercancel', function () { maskDown = false; });
    modalEl.addEventListener('click', function (e) {
      var shouldClose = maskDown && !!e && e.target === modalEl;
      maskDown = false;
      if (shouldClose) closeToolModal();
    });

    $('tm-tab-sync').addEventListener('click', function () { switchToolTab('sync'); });
    $('tm-tab-parse').addEventListener('click', function () { switchToolTab('parse'); });

    $('tm-uuid').addEventListener('input', function () {
      if (tmLastEdit === 'token' && $('tm-token').value.trim()) syncFromToken();
      else syncFromStrategy();
    });
    $('tm-reset-uuid').addEventListener('click', function () {
      $('tm-uuid').value = D.nodeId || '';
      if (tmLastEdit === 'token' && $('tm-token').value.trim()) syncFromToken();
      else syncFromStrategy();
    });
    $('tm-strategy').addEventListener('input', function () {
      tmLastEdit = 'strategy';
      syncFromStrategy();
    });
    $('tm-token').addEventListener('input', function () {
      tmLastEdit = 'token';
      syncFromToken();
    });
    $('tm-path-prefix').addEventListener('input', function () {
      var t = $('tm-token').getAttribute('aria-invalid') === 'true' ? '' : $('tm-token').value.trim();
      writeTmPreviewPath(t);
    });

    $('tm-clear').addEventListener('click', function () {
      $('tm-strategy').value = '';
      tmLastEdit = 'strategy';
      syncFromStrategy();
    });
    $('tm-from-form').addEventListener('click', function () {
      var res = fillStrategyFromMainForm();
      if (res.error) { setTmApplyStatus(res.error, true); return; }
      $('tm-strategy').value = res.query;
      $('tm-path-prefix').value = pathVal();
      tmLastEdit = 'strategy';
      setTmApplyStatus('已导入主面板当前配置到策略串，修改后会实时重新生成 Token。', false);
      syncFromStrategy();
    });
    $('tm-b-add').addEventListener('click', applyBuilder);

    $('tm-eye').addEventListener('click', function () {
      tmPwShown = !tmPwShown;
      renderDetailInto('tm-detail', 'tm-eye', tmParams || new URLSearchParams(''), tmPwShown);
    });

    $('tm-copy-plain').addEventListener('click', function () { copy($('tm-strategy').value, this); });
    $('tm-copy-token').addEventListener('click', function () { copy($('tm-token').value, this); });
    $('tm-copy-path').addEventListener('click', function () { copy($('tm-fullpath').value, this); });
    $('tm-copy-link').addEventListener('click', function () { copy($('tm-link').value, this); });

    $('tm-apply').addEventListener('click', function () {
      var keyUuid = $('tm-uuid').value.trim().toLowerCase();
      if (keyUuid !== String(D.nodeId || '').toLowerCase()) {
        setTmApplyStatus('当前密钥 UUID 与本节点 UUID 不同：主面板生成链接固定用本节点 UUID 加密，直接应用会悄悄换掉 Token 密钥。请点击上方「本节点」恢复密钥后再应用，或直接复制上方「完整 Path / 节点链接」使用。', true);
        return;
      }
      var canon = canonicalQueryFromInput($('tm-strategy').value);
      if (!canon.query || !hasKnownStrategyKey(new URLSearchParams(canon.query))) {
        setTmApplyStatus('策略串为空或不含服务端认识的策略键，请先填写有效参数。', true);
        return;
      }
      var sp = new URLSearchParams(canon.query);
      var res = applyParamsToMainForm({
        params: sp, proto: null, name: null, serverHost: null, serverPort: null,
        prefix: $('tm-path-prefix').value.trim() || pathVal(), useToken: true
      });
      if (!res.ok) {
        setTmApplyStatus(res.msg, true);
        setVerdict('tm-verdict', 'bad', res.msg);
        return;
      }
      closeToolModal();
      showToast('已将 Token 工具策略串应用到主面板并生成新链接（已开启 Path Token）。');
      focusMainOutput();
    });

    // 反向解析页
    $('rp-input').addEventListener('input', runReverseParse);
    $('rp-clear').addEventListener('click', function () {
      $('rp-input').value = '';
      runReverseParse();
    });
    $('rp-eye').addEventListener('click', function () {
      rpPwShown = !rpPwShown;
      renderDetailInto('rp-detail', 'rp-eye', rpParams || new URLSearchParams(''), rpPwShown);
    });
    RP_KEYS.forEach(function (pair) {
      var valId = pair[1];
      $(pair[2]).addEventListener('click', function () { copy($(valId).value, this); });
    });

    $('rp-to-sync').addEventListener('click', function () {
      if (this.disabled || !rpState || !rpState.params || rpState.kind === 'invalid') return;
      $('tm-strategy').value = rpState.params.toString();
      if (rpState.prefix) $('tm-path-prefix').value = rpState.prefix;
      tmLastEdit = 'strategy';
      switchToolTab('sync');
      syncFromStrategy();
      setTmApplyStatus('已从反向解析结果载入策略串并生成 Token，可继续修改参数后应用到主面板。', false);
    });

    $('rp-apply').addEventListener('click', function () {
      if (this.disabled || !rpState || !rpState.params || rpState.kind === 'invalid') return;
      var link = rpState.link;
      var useToken = rpState.useToken;
      var res = applyParamsToMainForm({
        params: rpState.params,
        proto: link ? link.proto : null,
        name: link ? link.name : null,
        serverHost: link && link.hostOk ? link.serverHost : null,
        serverPort: link && link.hostOk ? link.serverPort : null,
        prefix: rpState.prefix || pathVal(),
        useToken: useToken
      });
      if (!res.ok) {
        setVerdict('rp-verdict', 'bad', res.msg);
        updateRpButtonsAndNote('未应用：');
        return;
      }
      var tip = '已从链接反向解析应用到主面板并生成新链接（' + (useToken ? 'Path Token' : '明文查询串') + '）。';
      if (link && link.proto === 'vless' && link.cred && link.cred !== D.nodeId) {
        tip += '注意：原链接 UUID 不同，新链接已换用本节点凭据。';
      }
      closeToolModal();
      showToast(tip);
      focusMainOutput();
    });
  }

  function reset() {
    document.querySelectorAll('input[name="proto"]').forEach(function (el) {
      el.checked = el.value === 'vless';
    });
    setPtype('direct');
    $('ip-host').value = '';
    $('pr-link').value = '';
    $('pr-host').value = '';
    $('pr-user').value = '';
    $('pr-pass').value = '';
    setPscheme('http');
    setS5scheme('socks5');
    $('nm').value = '';
    $('sv-addr').value = '';
    $('sv-port').value = '';
    $('sv-err').textContent = '';
    $('path-token').checked = false;
    $('pr-link').value = '';
    setLL('0');
    var firstPath = (D.paths && D.paths[0]) || '';
    setPath(firstPath);
    onProtoChange(false);
    uf();
    ph();
    renderLL();
    generate();
  }

  function onProtoChange(mark) {
    idShown = false;
    clearTimeout(idTimer);
    $('proto-tag').textContent = proto() === 'trojan' ? 'Trojan' : 'VLESS';
    renderId();
    if (mark !== false) markDirty();
  }

  function bind() {
    document.querySelectorAll('input[name="proto"]').forEach(function (el) {
      el.addEventListener('change', function () { onProtoChange(true); });
    });
    document.querySelectorAll('input[name="ptype"]').forEach(function (el) {
      el.addEventListener('change', function () { uf(); ph(); markDirty(); });
    });
    document.querySelectorAll('input[name="ll"]').forEach(function (el) {
      el.addEventListener('change', function () { renderLL(); markDirty(); });
    });
    document.querySelectorAll('input[name="pscheme"]').forEach(function (el) {
      el.addEventListener('change', function () { ph(); markDirty(); });
    });
    document.querySelectorAll('input[name="s5scheme"]').forEach(function (el) {
      el.addEventListener('change', function () { uf(); ph(); markDirty(); });
    });
    document.querySelectorAll('input[name="path"]').forEach(function (el) {
      el.addEventListener('change', function () {
        customPathOverride = '';
        renderCustomPathNote();
        markDirty();
      });
    });
    $('path-custom-clear').addEventListener('click', function () {
      setPath((D.paths && D.paths[0]) || '');
      markDirty();
    });

    ['ip-host', 'pr-host', 'pr-user', 'pr-pass', 'nm', 'sv-addr', 'sv-port'].forEach(function (id) {
      $(id).addEventListener('input', function () {
        if (id === 'sv-addr' || id === 'sv-port') $('sv-err').textContent = '';
        markDirty();
      });
    });

    var timer = 0;
    $('pr-link').addEventListener('input', function () {
      var value = this.value;
      clearTimeout(timer);
      timer = setTimeout(function () { applyLink(value); }, 300);
    });

    $('path-token').addEventListener('change', markDirty);
    $('gen-btn').addEventListener('click', function () { generate(); });
    $('reset-btn').addEventListener('click', reset);
    $('cp-cred').addEventListener('click', function () { copy(credential(), this); });
    $('id-eye').addEventListener('click', toggleId);
    $('qr-gen').addEventListener('click', makeQR);
    $('cp-link').addEventListener('click', function () { copy($('out-link').value, this); });
    $('cp-path').addEventListener('click', function () { copy($('out-path').value, this); });
    $('expsb').addEventListener('click', function () { exportCfg('sb'); });
    $('expxr').addEventListener('click', function () { exportCfg('xr'); });
    bindToolUI();

    $('qr-img').addEventListener('click', function () {
      if (!this.src) return;
      var zoom = $('qr-zoom');
      zoom.querySelector('img').src = this.src;
      zoom.classList.add('open');
      zoom.setAttribute('aria-hidden', 'false');
    });
    $('qr-zoom').addEventListener('click', function () {
      this.classList.remove('open');
      this.setAttribute('aria-hidden', 'true');
    });

    var links = Array.prototype.slice.call(document.querySelectorAll('.rail-item'));
    var blocks = links.map(function (a) {
      return document.querySelector(a.getAttribute('href'));
    });
    function activate(i) {
      links.forEach(function (a, k) { a.classList.toggle('is-active', k === i); });
    }
    links.forEach(function (a, i) {
      a.addEventListener('click', function () { activate(i); });
    });
    if (typeof IntersectionObserver !== 'undefined') {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (!en.isIntersecting) return;
          activate(blocks.indexOf(en.target));
        });
      }, { rootMargin: '-30% 0px -55% 0px', threshold: 0 });
      blocks.forEach(function (b) { if (b) io.observe(b); });
    }
  }

  $('sv-addr').placeholder = location.hostname || '当前域名';
  $('sv-port').placeholder = location.port || '443';
  $('id-host').textContent = location.host || '未知';
  document.querySelectorAll('button.mini').forEach(function (b) {
    b.setAttribute('data-label-copy', b.textContent);
  });

  document.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      if ($('tool-modal') && $('tool-modal').classList.contains('open')) return;
      if (e.preventDefault) e.preventDefault();
      generate();
      return;
    }
    if (e.key === 'Escape') {
      if (e.isComposing || e.keyCode === 229) return;
      var zoom = $('qr-zoom');
      zoom.classList.remove('open');
      zoom.setAttribute('aria-hidden', 'true');
      var modal = $('tool-modal');
      if (modal && modal.classList.contains('open')) {
        var ae = document.activeElement;
        if (ae && ae !== document.body && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName || '')) {
          if (typeof ae.blur === 'function') ae.blur();
          return;
        }
        closeToolModal();
        $('tool-menu').hidden = true;
        $('tool-menu-btn').setAttribute('aria-expanded', 'false');
        return;
      }
      $('tool-menu').hidden = true;
      $('tool-menu-btn').setAttribute('aria-expanded', 'false');
    }
  });

  $('lock-btn').addEventListener('click', lock);
  $('theme-btn').addEventListener('click', cycleTheme);

  readTheme();
  applyTheme();
  if (mql) {
    if (mql.addEventListener) mql.addEventListener('change', applyTheme);
    else if (mql.addListener) mql.addListener(applyTheme);
  }
  bind();
  uf();
  ph();
  renderLL();
  onProtoChange(false);
  initIdle();
  generate();
})();

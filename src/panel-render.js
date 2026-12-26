/**
 * SuperEdge-Pro 旗舰版 · 面板渲染层
 *
 * 职责：服务端拼装面板页与登录页 HTML（renderPanel / renderSignin 导出的响应）。
 * 不处理 HTTP 路由与会话：面板资源由打包器内嵌为全局 __PANEL，路由与鉴权在 index.js。
 */

import { CFG, PROFILES, LL_MAP, APP_VERSION } from './config.js';

const esc = s => String(s)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

const PATH_OPTIONS = CFG.pathPrefix
  .map((p, i) => `<label class="opt mono"><input type="radio" name="path" value="${esc(p)}"${i === 0 ? ' checked' : ''}><span class="opt-body"><b>${esc(p)}</b></span></label>`)
  .join('');

const LL_LABEL = {
  default: ['均衡', '默认 · 日常综合'],
  lowLat: ['低延迟', '交互优先'],
  highSpeed: ['高速下载', '吞吐优先'],
  saving: ['省流', '弱网 · 低占用'],
};

const LL_OPTIONS = Object.entries(LL_MAP)
  .map(([ll, key]) => {
    const item = LL_LABEL[key] || [key, ''];
    return `<label class="opt"><input type="radio" name="ll" value="${esc(ll)}" data-label="${esc(item[0])}"${ll === '0' ? ' checked' : ''}><span class="opt-body"><b>${esc(item[0])}</b><em>ll=${esc(ll)} · ${esc(item[1])}</em></span></label>`;
  })
  .join('');

const LL_DATA = Object.fromEntries(
  Object.entries(LL_MAP).map(([ll, key]) => {
    const p = PROFILES[key];
    return [ll, {
      chunk: p.chunk,
      dnPack: p.dnPack,
      upPack: p.upPack,
      dnHigh: p.dnHigh,
      stagger: p.stagger,
      totalTimeout: p.totalTimeout,
    }];
  })
);

const PANEL_DATA = {
  nodeId: CFG.id,
  trojanPass: CFG.pass,
  paths: CFG.pathPrefix,
  profiles: LL_DATA,
  version: APP_VERSION,
};

/* 内联进 <script> 时必须把 < 转成 \u003c，否则凭据或路径里的 </script> 会提前闭合脚本标签；
 * \u003c 在 JSON 字符串里与 < 等价，JSON.parse 之后仍是原值。 */
const jsonForScript = v => JSON.stringify(v)
  .replace(/</g, '\\u003c')
  .replace(/\u2028/g, '\\u2028')
  .replace(/\u2029/g, '\\u2029');

let _panel = null;

export const renderPanel = () => {
  if (_panel) return _panel;
  _panel = __PANEL['/index.html']
    .split('<!--__STYLE__-->').join(`<style>${__PANEL['/style.css']}</style>`)
    .split('<!--__DATA__-->').join(`<script>var PANEL_DATA = ${jsonForScript(PANEL_DATA)};</script>`)
    .split('<!--__SCRIPT__-->').join(`<script>${__PANEL['/main.js']}</script>`)
    .split('__APP_VER__').join(APP_VERSION)
    .split('__PATH_OPTIONS__').join(PATH_OPTIONS)
    .split('__LL_OPTIONS__').join(LL_OPTIONS);
  return _panel;
};

export const renderSignin = err => {
  const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<meta name="color-scheme" content="light dark">
<title>SuperEdge Pro 节点配置系统</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{font:14px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;
background:radial-gradient(900px 480px at 10% 0%,rgba(79,70,229,.14),transparent 60%),#eef1f8;color:#0d1522;
display:flex;align-items:center;justify-content:center;min-height:100vh;padding:24px}
form{width:100%;max-width:390px;background:#fff;border:1px solid #e2e8f2;border-radius:18px;padding:30px 28px 24px;
box-shadow:0 22px 48px -32px rgba(13,21,34,.45),0 1px 2px rgba(13,21,34,.05)}
.brand{display:flex;align-items:center;gap:9px;font-size:11px;font-weight:600;letter-spacing:1.2px;color:#4f46e5;margin-bottom:12px}
.mark{width:18px;height:18px;border-radius:6px;background:linear-gradient(145deg,#4f46e5,#22d3ee);display:inline-block}
h1{font-size:19px;font-weight:650;margin-bottom:8px;letter-spacing:-.2px;line-height:1.4}
.sub{font-size:12.5px;color:#54637d;margin-bottom:22px;line-height:1.65}
label{display:block;font-size:12.5px;font-weight:600;color:#54637d;margin-bottom:6px}
input{width:100%;height:42px;padding:0 12px;border:1px solid #ccd6e5;border-radius:9px;font-size:14px;
background:#f6f8fd;color:#0d1522;outline:none;transition:border-color .15s,box-shadow .15s}
input:focus{border-color:#4f46e5;background:#fff;box-shadow:0 0 0 3px rgba(79,70,229,.16)}
button{width:100%;height:42px;margin-top:16px;padding:0 12px;border:0;border-radius:9px;background:#4f46e5;color:#fff;font-size:14px;font-weight:600;cursor:pointer}
button:hover{background:#4338ca}
.tips{margin-top:20px;padding:11px 13px;background:#f6f8fd;border:1px solid #e2e8f2;border-radius:10px;font-size:11.5px;line-height:1.75;color:#6b7b93}
.tips p{margin:0}
.err{margin-top:12px;font-size:12.5px;color:#b91c1c;min-height:18px}
@media(prefers-color-scheme:dark){
body{background:radial-gradient(900px 480px at 10% 0%,rgba(124,124,245,.12),transparent 60%),#080d16;color:#e8eef8}
form{background:#101826;border-color:#1b2739;box-shadow:0 22px 48px -30px rgba(0,0,0,.85)}
.brand,.guide{color:#9595ff}.sub{color:#9aa8bd}label{color:#9aa8bd}
input{background:#0c1420;border-color:#29384f;color:#e8eef8}input:focus{background:#101826;border-color:#7c7cf5;box-shadow:0 0 0 3px rgba(124,124,245,.24)}
.tips{background:#0c1420;border-color:#1b2739;color:#7b8ca4}.err{color:#f87171}
}
</style>
</head>
<body>
<form method="POST" action="/auth">
<input type="hidden" name="next" value="1">
<div class="brand"><span class="mark"></span>PRIVATE MANAGEMENT PANEL</div>
<h1>SuperEdge Pro 节点配置系统</h1>
<p class="sub">本面板用于配置节点协议、出站线路与传输参数。访问口令仅提交给服务端校验，通过后签发加密会话 Cookie（HttpOnly），口令本身不写入浏览器存储。</p>
<label for="pin">访问口令</label>
<input id="pin" name="pin" type="password" autocomplete="current-password" autofocus>
<button type="submit">验证并进入系统</button>
<p class="err">${esc(err || '')}</p>
<div class="tips">
<p>· 安全限流：同一来源地址 10 分钟内连续输错 10 次将暂时限制登录。</p>
<p>· 会话有效期 12 小时；进入面板后连续 15 分钟无操作会自动注销。</p>
<p>· 请确认当前浏览器地址栏为 HTTPS，避免口令与凭据在传输中泄露。</p>
</div>
</form>
</body>
</html>`;
  return new Response(html, {
    status: err ? 401 : 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
    },
  });
};

/**
 * 单文件打包脚本
 *
 * 用法：双击 build/打包.bat，或在项目根目录执行  node build/bundle.mjs
 * 输入：项目根 src/ 整个工程目录
 * 输出：项目根目录下的 _worker.js（部署文件，直接粘贴到 Cloudflare）
 *
 * 产物不含任何注释：每个模块的源码在打包前先跑一遍词法剔除，把 // 与
 * /* *\/ 注释挖掉（字符串、模板字符串、正则字面量内部的内容一律保留）。
 * 挖空整行注释时连行删除，块注释按内部换行数补偿，避免破坏自动分号插入。
 *
 * 特殊处理 src/config.js：它不参与模块编号，而是被提升到产物最顶部，
 * 让使用者在 Cloudflare 在线编辑器里第一屏就能看到注入后的凭据与可调参数。
 * 提升后其导出处于全局作用域，core/session/panel-render/index 中的引用无需解构即可命中。
 *
 * 为什么自己写而不用 esbuild：
 * 项目模块数量固定、全部是具名导出、没有任何第三方依赖，一个确定性打包器
 * 足够用，产物完全可读可审，也不必为了打包再装一堆 npm 依赖。
 *
 * 打包过程：
 *   1. 读入每个模块，先剔除注释
 *   2. 从 src/index.js 出发做依赖图 DFS，得到拓扑序（被依赖者在前）
 *   3. 每个模块包进一个 IIFE 做作用域隔离 —— 同名局部变量不会互相覆盖
 *   4. 模块内的 import 语句改写为对前序模块返回值的解构
 *   5. src/site 与 src/panel-ui 下全部静态文件分别内嵌为 __SITE / __PANEL 字符串表
 *   6. 入口外面套一层 fetch，把内联资产注入 env.ASSETS
 *   7. 打包完成后自动做语法自检，不通过直接报错退出
 *
 * 版本号来源：src/config.js 的 APP_VERSION。
 *
 * 工程结构（五模块 + 静态资源）：
 *   src/config.js        配置层，零依赖，提升到产物顶部
 *   src/core.js          协议解析与出站建连，仅依赖 config
 *   src/session.js       传输接入与双向泵，依赖 core 与 config
 *   src/panel-render.js  面板与登录页 HTML 的服务端拼装，依赖 config
 *   src/index.js         唯一入口，依赖 session、panel-render 与 config
 *   src/panel-ui/        面板页面资源（index.html / style.css / main.js），内嵌为字符串表
 *   src/site/            官网静态资产，内嵌为字符串表
 * 依赖方向单向，由下方的循环依赖检测强制保证。
 */

import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, resolve, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { randomUUID, randomBytes } from 'node:crypto';

/* 本脚本在 build/ 下，ROOT 指向项目根目录 */
const SELF = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(SELF, '..');
const ENTRY = join(ROOT, 'src', 'index.js');
const SITE_DIR = join(ROOT, 'src', 'site');
const PANEL_DIR = join(ROOT, 'src', 'panel-ui');
const DEFAULTS = join(ROOT, 'src', 'config.js');
const VARS = join(ROOT, 'src', 'config.js');
const OUT = join(ROOT, '_worker.js');
const CRED = join(SELF, 'credentials.json');

const IMPORT_RE = /import\s*\{([\s\S]*?)\}\s*from\s*['"]([^'"]+)['"]\s*;?[ \t]*\r?\n?/g;
const EXPORT_RE = /^export\s+(async\s+function|function|const|let|var|class)\s+([A-Za-z_$][\w$]*)/gm;
const DEFAULT_RE = /^export\s+default\s+/m;

/* ── 前置检查 ───────────────────────────────────────────── */

if (!statSync(ENTRY, { throwIfNoEntry: false })) {
  console.error(`[错误] 找不到入口 ${relative(ROOT, ENTRY)}，请确认工程目录完整（src/index.js 存在）。`);
  process.exit(1);
}
if (!statSync(VARS, { throwIfNoEntry: false })) {
  console.error(`[错误] 找不到 ${relative(ROOT, VARS)}，变量块无法注入。`);
  process.exit(1);
}
if (!statSync(PANEL_DIR, { throwIfNoEntry: false })) {
  console.error(`[错误] 找不到面板资源目录 ${relative(ROOT, PANEL_DIR)}。`);
  process.exit(1);
}

/* ══ 部署凭据（在变量块提升之后处理，见下方） ═══════════════ */

/* ══ 注释剔除 ═════════════════════════════════════════════
 *
 * 手写词法扫描，逐字符推进，状态机覆盖：
 *   code / 单引号串 / 双引号串 / 模板串 / 行注释 / 块注释 / 正则字面量
 *
 * 三个容易出事的地方：
 *   1. 模板串里的 ${} 可以嵌套，且嵌套层里可能又有字符串、对象字面量、
 *      甚至另一个模板串 —— 用花括号深度栈管理，退出时才能正确回到模板态。
 *   2. 除号与正则字面量都以 / 开头，必须看前一个有效记号判断。
 *   3. 自动分号插入依赖换行，所以块注释按内部换行数补回同样多的换行；
 *      整行注释连行删除是安全的，因为上一行的换行仍然保留。
 */

const REGEX_OK_CHAR = new Set([
  '', '(', ',', '=', ':', '[', '!', '&', '|', '?', '{', '}', ';',
  '+', '-', '*', '%', '^', '~', '<', '>',
]);
const REGEX_OK_WORD = new Set([
  'return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void',
  'case', 'do', 'else', 'yield', 'await', 'throw',
]);

const isIdentChar = c =>
  (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c === '_' || c === '$';
const isSpaceChar = c => c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '\f' || c === '\v';

/* 去掉尾部空格。只对代码行调用：注释前面残留的对齐空格属于代码空白，
 * 而字符串字面量内部的空格在引号里，不在尾部，不会被动到。 */
function rtrimTail(s) {
  let k = s.length;
  while (k > 0 && (s[k - 1] === ' ' || s[k - 1] === '\t')) k--;
  return k === s.length ? s : s.slice(0, k);
}

function stripComments(src) {
  const n = src.length;
  let out = '';
  let state = 'code';
  const tplStack = [];
  let prevSig = '';
  let prevWord = '';
  let lineWhole = false;
  let blockWhole = false;
  let blockNl = 0;
  let skipSpaceToNewline = false;

  let i = 0;
  while (i < n) {
    const c = src[i];

    if (state === 'line') {
      if (c === '\n') {
        state = 'code';
        if (!lineWhole) out += '\n';
        lineWhole = false;
      }
      i++;
      continue;
    }

    if (state === 'block') {
      if (c === '*' && src[i + 1] === '/') {
        i += 2;
        state = 'code';
        if (blockWhole) skipSpaceToNewline = true;
        else if (blockNl > 0) out += '\n'.repeat(blockNl);
        blockWhole = false;
        blockNl = 0;
        continue;
      }
      if (c === '\n') blockNl++;
      i++;
      continue;
    }

    if (state === 'sq' || state === 'dq') {
      out += c;
      if (c === '\\') { out += src[i + 1] || ''; i += 2; continue; }
      if ((state === 'sq' && c === "'") || (state === 'dq' && c === '"')) state = 'code';
      i++;
      continue;
    }

    if (state === 'tpl') {
      if (c === '\\') { out += c + (src[i + 1] || ''); i += 2; continue; }
      if (c === '`') { out += c; state = 'code'; i++; continue; }
      if (c === '$' && src[i + 1] === '{') { out += '${'; tplStack.push(0); state = 'code'; i += 2; continue; }
      out += c;
      i++;
      continue;
    }

    /* state === 'code' */
    if (skipSpaceToNewline) {
      if (c === ' ' || c === '\t' || c === '\r' || c === '\n') { i++; continue; }
      skipSpaceToNewline = false;
    }

    if (c === '/' && src[i + 1] === '/') {
      const lineStart = out.lastIndexOf('\n') + 1;
      lineWhole = out.slice(lineStart).trim() === '';
      out = lineWhole ? out.slice(0, lineStart) : rtrimTail(out);
      state = 'line';
      i += 2;
      continue;
    }

    if (c === '/' && src[i + 1] === '*') {
      const lineStart = out.lastIndexOf('\n') + 1;
      blockWhole = out.slice(lineStart).trim() === '';
      out = blockWhole ? out.slice(0, lineStart) : rtrimTail(out);
      blockNl = 0;
      state = 'block';
      i += 2;
      continue;
    }

    if (c === '/' && (REGEX_OK_CHAR.has(prevSig) || REGEX_OK_WORD.has(prevWord))) {
      let j = i + 1;
      let inClass = false;
      let closed = false;
      while (j < n) {
        const d = src[j];
        if (d === '\\') { j += 2; continue; }
        if (d === '\n') break;
        if (d === '[') inClass = true;
        else if (d === ']') inClass = false;
        else if (d === '/' && !inClass) { closed = true; break; }
        j++;
      }
      if (closed) {
        j++;
        while (j < n && ((src[j] >= 'a' && src[j] <= 'z') || (src[j] >= 'A' && src[j] <= 'Z'))) j++;
        out += src.slice(i, j);
        i = j;
        prevSig = '/';
        prevWord = '';
        continue;
      }
    }

    if (c === "'") state = 'sq';
    else if (c === '"') state = 'dq';
    else if (c === '`') state = 'tpl';
    else if (c === '{' && tplStack.length) tplStack[tplStack.length - 1]++;
    else if (c === '}' && tplStack.length) {
      if (tplStack[tplStack.length - 1] === 0) { tplStack.pop(); state = 'tpl'; }
      else tplStack[tplStack.length - 1]--;
    }

    out += c;
    if (isIdentChar(c)) prevWord += c;
    else if (!isSpaceChar(c)) prevWord = '';
    if (!isSpaceChar(c)) prevSig = c;
    i++;
  }

  return out;
}

/* ── 依赖图 ─────────────────────────────────────────────── */

const mods = new Map();
const order = [];
const externalImports = new Set();
let seq = 0;
let varsRec = null;

function visit(file) {
  if (mods.has(file)) return mods.get(file).id;

  const id = seq++;
  const rec = { id, file, deps: [], names: [], body: '', hasDefault: false, hoisted: false };
  mods.set(file, rec);

  let src = stripComments(readFileSync(file, 'utf8'));

  const deps = [];
  src = src.replace(IMPORT_RE, (whole, names, spec) => {
    if (!spec.startsWith('.')) {
      /* 运行时外部模块（cloudflare:sockets）：import 声明只能出现在模块顶层，
       * 而模块体会被包进 IIFE，所以这里摘出来统一放到产物最顶部。 */
      externalImports.add(whole.trim());
      return '';
    }
    const abs = resolve(dirname(file), spec);
    deps.push({ abs, names: names.replace(/\s+/g, ' ').trim().replace(/\s+as\s+/g, ': ') });
    return '';
  });
  rec.deps = deps;

  for (const d of deps) {
    if (!mods.has(d.abs) && !statSync(d.abs, { throwIfNoEntry: false })) {
      throw new Error(`依赖不存在：${relative(ROOT, d.abs)}（来自 ${relative(ROOT, file)}）`);
    }
    visit(d.abs);
  }

  src = src.replace(EXPORT_RE, (whole, kind, name) => {
    rec.names.push(name);
    return `${kind} ${name}`;
  });

  src = src.replace(DEFAULT_RE, () => {
    rec.hasDefault = true;
    return 'const __default_export = ';
  });

  rec.body = src.trimEnd();
  order.push(rec);
  return id;
}

visit(ENTRY);

/* 变量块单独提升：不包 IIFE，直接放产物顶部，方便在线编辑 */
varsRec = mods.get(VARS);
if (!varsRec) {
  console.error(`[错误] ${relative(ROOT, VARS)} 没有被任何模块引用，变量块不会出现在产物里。`);
  process.exit(1);
}
varsRec.hoisted = true;

/* ══ 部署凭据 ═══════════════════════════════════════════════
 *
 * 默认在 src/config.js 写 __SE_ID__ / __SE_PASS__ / __SE_KEY__ / __SE_PIN__ 占位符：
 * 每次构建重新生成随机凭据，注入产物并写入 build/credentials.json。
 * 若某项被改成字面量（固定凭据），沿用 config.js 里写死的值；
 * credentials.json 始终记录产物实际使用的一组凭据（含固定与随机混合的情况）。
 *
 * 字符集刻意剔除了容易看混的 I O l 0 1 和 URL 里需要转义的符号。
 */

const genToken = n => {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const b = randomBytes(n);
  let s = '';
  for (let i = 0; i < n; i++) s += A[b[i] % A.length];
  return s;
};

const CRED_FIELDS = [
  ['id', '__SE_ID__', () => randomUUID()],
  ['pass', '__SE_PASS__', () => genToken(16)],
  ['panelKey', '__SE_KEY__', () => genToken(16)],
  ['panelPin', '__SE_PIN__', () => genToken(16)],
];
const cred = {};
const fixedCred = [];
for (const [key, placeholder, gen] of CRED_FIELDS) {
  const m = varsRec.body.match(new RegExp(`\\b${key}\\s*:\\s*(['"])([^'"]*)\\1`));
  if (m && m[2] !== placeholder) {
    cred[key] = m[2];
    fixedCred.push(key);
  } else {
    cred[key] = gen();
  }
}
writeFileSync(CRED, JSON.stringify(cred, null, 2) + '\n', 'utf8');

/* 用函数形式替换，避免凭据里的 $ 被当成替换占位符。 */
const injectCred = src => src
  .replace('__SE_ID__', () => cred.id)
  .replace('__SE_PASS__', () => cred.pass)
  .replace('__SE_KEY__', () => cred.panelKey)
  .replace('__SE_PIN__', () => cred.panelPin);

/* 依赖必须是单向的：若某模块引用了排在自己后面的模块，说明存在循环依赖，
 * 打包成 IIFE 后会在初始化阶段抛「变量未初始化」，而且部署后才暴露。 */
{
  const pos = new Map(order.map((r, i) => [r.id, i]));
  for (let i = 0; i < order.length; i++) {
    const rec = order[i];
    if (rec.hoisted) continue;
    for (const d of rec.deps) {
      const target = mods.get(d.abs);
      if (target.hoisted) continue;
      if (pos.get(target.id) > i) {
        throw new Error(
          `循环依赖：${relative(ROOT, rec.file)} 依赖 ${relative(ROOT, target.file)}，` +
          `但后者排在前者之后。请把共用部分抽到更底层的模块。`,
        );
      }
    }
  }
}

/* ── 版本号（单一来源：src/config.js） ──── */

const verMatch = readFileSync(DEFAULTS, 'utf8').match(/APP_VERSION\s*=\s*['"]([^'"]+)['"]/);
if (!verMatch) {
  console.error('[错误] src/config.js 里没有 APP_VERSION，无法确定版本号。');
  process.exit(1);
}
const VERSION = verMatch[1];

/* ── 静态资源 ───────────────────────────────────────────── */

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function walk(dir, base = dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full, base));
    else out.push('/' + relative(base, full).split('\\').join('/'));
  }
  return out;
}

const siteFiles = walk(SITE_DIR).sort();
const siteMap = {};
for (const key of siteFiles) {
  siteMap[key] = readFileSync(join(SITE_DIR, key.slice(1)), 'utf8');
}

/* 面板资源同样内嵌为字符串表，由全局 __PANEL 提供给 panel-render.js 拼装。 */
const panelFiles = walk(PANEL_DIR).sort();
const panelMap = {};
for (const key of panelFiles) {
  panelMap[key] = readFileSync(join(PANEL_DIR, key.slice(1)), 'utf8');
}

/* 内嵌进 JS 字符串表时把 </ 转义掉，避免内容里出现 </script> 之类片段时
 * 在某些宿主环境（内联进 HTML 的场景）提前结束标签。 */
const embed = obj => JSON.stringify(obj)
  .replace(/<\//g, '<\\/')
  .replace(/\u2028/g, '\\u2028')
  .replace(/\u2029/g, '\\u2029');

/* ── 生成 ───────────────────────────────────────────────── */

const lines = [];
for (const imp of externalImports) lines.push(imp);
if (externalImports.size) lines.push('');
lines.push(`const __APP_VERSION = '${VERSION}';`);
lines.push('');
lines.push(injectCred(varsRec.body));
lines.push('');
lines.push('const __SITE = ' + embed(siteMap) + ';');
lines.push('');
lines.push('const __PANEL = ' + embed(panelMap) + ';');
lines.push('');
lines.push('const __MIME = ' + JSON.stringify(MIME) + ';');
lines.push('');
lines.push(`const INLINE_ASSETS = {
  async fetch(req) {
    const url = new URL(req.url);
    let p = url.pathname;
    try { p = decodeURIComponent(p); } catch {}
    if (p === '/' || p === '') p = '/index.html';
    else if (p.endsWith('/')) p += 'index.html';
    const body = __SITE[p];
    if (body === undefined) return this.notFound();
    const dot = p.lastIndexOf('.');
    const ext = dot >= 0 ? p.slice(dot).toLowerCase() : '';
    const headers = {
      'Content-Type': __MIME[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' ? 'public, max-age=60' : 'public, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
    };
    if (req.method === 'HEAD') return new Response(null, { status: 200, headers });
    return new Response(body, { status: 200, headers });
  },
  notFound() {
    const html = __SITE['/404.html'];
    if (html === undefined) return new Response('Not Found', { status: 404 });
    return new Response(html.replace(/<head([^>]*)>/i, '<head$1><base href="/">'), {
      status: 404,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'X-Robots-Tag': 'noindex, nofollow',
      },
    });
  },
};`);
lines.push('');

for (const rec of order) {
  if (rec.hoisted) continue;
  lines.push(`const __m${rec.id} = (() => {`);
  for (const d of rec.deps) {
    const target = mods.get(d.abs);
    if (target.hoisted) continue;
    lines.push(`  const { ${d.names} } = __m${target.id};`);
  }
  lines.push(rec.body);
  const rets = [...rec.names];
  if (rec.hasDefault) rets.push('default: __default_export');
  lines.push(`  return { ${rets.join(', ')} };`);
  lines.push('})();');
  lines.push('');
}

const entry = mods.get(ENTRY);
lines.push(`const __entry = __m${entry.id}.default;`);
lines.push('');
lines.push('export default {');
lines.push('  async fetch(request, env, ctx) {');
lines.push('    const bound = Object.assign({}, env, { ASSETS: INLINE_ASSETS });');
lines.push('    return __entry.fetch(request, bound, ctx);');
lines.push('  },');
lines.push('};');
lines.push('');

const code = lines.join('\n');
writeFileSync(OUT, code, 'utf8');

/* ── 产物自检：语法必须通过，否则不要拿去部署 ──────────── */

const check = spawnSync(process.execPath, ['--check', OUT], { encoding: 'utf8' });
const bytes = Buffer.byteLength(code, 'utf8');
const kb = (bytes / 1024).toFixed(1);
const commentLines = code.split('\n').filter(l => /^\s*(\/\/|\/\*|\*\/)/.test(l)).length;

console.log(`版本      v${VERSION}`);
console.log(`模块      ${order.length - 1} 个（另含顶部变量块）`);
console.log(`静态资源  门面站 ${siteFiles.length} 个 / 面板 ${panelFiles.length} 个`);
console.log(`产物      ${relative(ROOT, OUT).split('\\').join('/')}    ${kb} KB`);
console.log(`注释行    ${commentLines} 行`);
const credRel = relative(ROOT, CRED).split('\\').join('/');
if (fixedCred.length === 0) {
  console.log(`凭据      已重新生成并写入 ${credRel}`);
  console.log('          面板入口 /?panel=<panelKey>，口令与节点标识都在该文件里');
  console.log('          注意：每次打包都会换一组凭据，旧链接与旧面板入口立即失效');
} else if (fixedCred.length === CRED_FIELDS.length) {
  console.log(`凭据      固定凭据（来自 src/config.js），实际值已同步写入 ${credRel}`);
} else {
  console.log(`凭据      ${fixedCred.join(' / ')} 沿用 src/config.js 固定值，其余已重新生成；实际值写入 ${credRel}`);
}

if (check.status !== 0) {
  console.error('\n[失败] 产物语法检查未通过，请勿部署：');
  console.error((check.stderr || check.stdout || '').trim());
  process.exit(1);
}

console.log('语法检查  通过');
console.log('\n部署：打开 Cloudflare Workers → 编辑代码 → 全选替换为 _worker.js 内容 → 部署');

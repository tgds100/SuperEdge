/**
 * 生成项目根目录下的 panel-preview.html（演示凭据版，不含真实凭据）。
 * 运行：node gen-preview.mjs
 */
import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SELF = dirname(fileURLToPath(import.meta.url));
const ROOT = join(SELF, '..');
const TMP = join(SELF, '.preview-tree');
const DEMO = {
  id: 'a1b2c3d4-5e6f-4a7b-8c9d-0e1f2a3b4c5d',
  pass: 'DEMO-PASSWORD-CHANGE-ME',
  panelKey: 'DEMO-PANEL-KEY-CHANGE-ME',
  panelPin: 'DEMO-PANEL-PIN-CHANGE-ME',
};

rmSync(TMP, { recursive: true, force: true });
mkdirSync(TMP, { recursive: true });
for (const f of ['config.js', 'panel-render.js']) {
  let s = readFileSync(join(ROOT, 'src', f), 'utf8');
  s = s.replace(/from '\.\/([A-Za-z0-9_-]+)\.js'/g, "from './$1.mjs'");
  if (f === 'config.js') {
    const map = { id: DEMO.id, pass: DEMO.pass, panelKey: DEMO.panelKey, panelPin: DEMO.panelPin };
    for (const k of Object.keys(map)) {
      s = s.replace(new RegExp(`(\\b${k}\\s*:\\s*)'[^']*'`), (m, p1) => `${p1}'${map[k]}'`);
    }
  }
  writeFileSync(join(TMP, f.replace(/\.js$/, '.mjs')), s, 'utf8');
}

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

const { renderPanel } = await import(pathToFileURL(join(TMP, 'panel-render.mjs')).href);
const html = renderPanel();
writeFileSync(join(ROOT, 'panel-preview.html'), html, 'utf8');
rmSync(TMP, { recursive: true, force: true });

const real = JSON.parse(readFileSync(join(ROOT, 'build', 'credentials.json'), 'utf8'));
console.log('bytes', Buffer.byteLength(html, 'utf8'));
console.log('version', (html.match(/"version":"([^"]+)"/) || [])[1]);
console.log('demoId', html.includes(DEMO.id), 'demoPass', html.includes(DEMO.pass));
console.log('leaksRealCred', html.includes(real.id) || html.includes(real.pass) || html.includes(real.panelKey) || html.includes(real.panelPin));

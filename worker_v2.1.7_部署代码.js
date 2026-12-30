import { connect } from 'cloudflare:sockets';

const __APP_VERSION = '2.1.7';

const APP_VERSION = '2.1.7';

const CFG = {
  id: '84f07c1a-a99b-414e-9554-bfd6c97d798b',
  pass: 'fQSngyM6NZKNVjAr',

  panelKey: 'kou7bSZ8i4XQEmdf',
  panelPin: 'YGtSANyK6cdVZbNb',

  pathPrefix: [
    '/api/v1/chat',
    '/v2beta',
    '/telemetry/ingest',
    '/push/gateway',
  ],

  maxED: 8 * 1024,

  concur: 2,
  concurBurst: 3,
  directLoserTimeout: 1500,
  failTTL: 30000,
  failCacheMax: 128,
  maxStages: 5,

  dnStall: 30000,
  dnPoll: 4,
  dnPollMax: 20,
  dnRipen: 2,
  dnHardRatio: 2,

  upBudget: 48 * 1024 * 1024,
  upMin: 2 * 1024 * 1024,
  dnBudget: 48 * 1024 * 1024,
  dnMin: 512 * 1024,
  sessionMax: 32,
};

const PROFILES = {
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

const LL_MAP = {
  '0': 'default',
  '1': 'lowLat',
  '2': 'highSpeed',
  '3': 'saving',
};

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

const __SITE = {"/404.html":"<!DOCTYPE html>\r\n<html lang=\"zh-CN\">\r\n<head>\r\n<meta charset=\"UTF-8\">\r\n<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">\r\n<meta name=\"description\" content=\"页面不存在 - 观澜数据\">\r\n<title>404 Not Found - 观澜数据<\/title>\r\n<link rel=\"icon\" href=\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230d7a6f'/%3E%3Cpath d='M7 19c2.6 0 3.2-3 5.7-3 2.4 0 3 3 5.6 3 2.5 0 3.2-3 5.7-3' stroke='white' stroke-width='2.4' fill='none' stroke-linecap='round'/%3E%3C/svg%3E\">\r\n<link rel=\"stylesheet\" href=\"css/style.css\">\r\n<\/head>\r\n<body>\r\n<div class=\"page\">\r\n\r\n<header class=\"site-header\">\r\n  <div class=\"container nav-wrap\">\r\n    <a class=\"brand\" href=\"index.html\">\r\n      <svg class=\"logo\" viewBox=\"0 0 32 32\" aria-hidden=\"true\">\r\n        <defs><linearGradient id=\"glg\" x1=\"0\" y1=\"0\" x2=\"1\" y2=\"1\"><stop offset=\"0\" stop-color=\"#0d9488\"/><stop offset=\"1\" stop-color=\"#0e7490\"/><\/linearGradient><\/defs>\r\n        <rect width=\"32\" height=\"32\" rx=\"8\" fill=\"url(#glg)\"/>\r\n        <path d=\"M7 19.5c2.6 0 3.2-3.5 5.7-3.5 2.4 0 3 3.5 5.6 3.5 2.5 0 3.2-3.5 5.7-3.5\" stroke=\"#fff\" stroke-width=\"2.2\" fill=\"none\" stroke-linecap=\"round\"/>\r\n        <path d=\"M7 13.5c2.6 0 3.2-3 5.7-3 2.4 0 3 3 5.6 3 2.5 0 3.2-3 5.7-3\" stroke=\"rgba(255,255,255,.55)\" stroke-width=\"2.2\" fill=\"none\" stroke-linecap=\"round\"/>\r\n      <\/svg>\r\n      观澜数据\r\n    <\/a>\r\n    <nav>\r\n      <ul class=\"menu\" id=\"menu\">\r\n        <li><a href=\"index.html\">首页<\/a><\/li>\r\n        <li><a href=\"products.html\">产品<\/a><\/li>\r\n        <li><a href=\"docs.html\">文档<\/a><\/li>\r\n        <li><a href=\"pricing.html\">定价<\/a><\/li>\r\n        <li><a href=\"about.html\">关于我们<\/a><\/li>\r\n      <\/ul>\r\n    <\/nav>\r\n    <div class=\"nav-actions\">\r\n      <a class=\"btn btn-ghost btn-sm\" href=\"help.html\">帮助中心<\/a>\r\n      <a class=\"btn btn-primary btn-sm\" href=\"pricing.html\">免费开始<\/a>\r\n      <button class=\"menu-toggle\" id=\"menuToggle\" aria-label=\"打开菜单\">\r\n        <svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\"><path d=\"M4 7h16M4 12h16M4 17h16\"/><\/svg>\r\n      <\/button>\r\n    <\/div>\r\n  <\/div>\r\n<\/header>\r\n\r\n<main class=\"nf-main\">\r\n  <div class=\"nf-wrap\">\r\n    <div class=\"nf-code\">404<\/div>\r\n    <h1>页面不存在<\/h1>\r\n    <p>你访问的页面可能已被移动、删除，或者从未存在。<\/p>\r\n    <p>请检查网址是否正确，或返回首页继续浏览。<\/p>\r\n    <a class=\"btn btn-primary btn-lg\" href=\"index.html\" style=\"margin-top:28px\">返回首页<\/a>\r\n    <div class=\"hint\" style=\"font-size:12px;color:var(--faint);margin-top:22px\">如果这个链接来自收藏夹，欢迎通过<a href=\"help.html\" style=\"color:var(--teal)\">帮助中心<\/a>告诉我们，以便我们修正引用。<\/div>\r\n  <\/div>\r\n<\/main>\r\n\r\n<footer class=\"site-footer\">\r\n  <div class=\"container\">\r\n    <div class=\"foot-grid\">\r\n      <div class=\"foot-brand\">\r\n        <a class=\"brand\" href=\"index.html\">\r\n          <svg class=\"logo\" viewBox=\"0 0 32 32\" aria-hidden=\"true\"><rect width=\"32\" height=\"32\" rx=\"8\" fill=\"url(#glg)\"/><path d=\"M7 19.5c2.6 0 3.2-3.5 5.7-3.5 2.4 0 3 3.5 5.6 3.5 2.5 0 3.2-3.5 5.7-3.5\" stroke=\"#fff\" stroke-width=\"2.2\" fill=\"none\" stroke-linecap=\"round\"/><\/svg>\r\n          观澜数据\r\n        <\/a>\r\n        <p>实时数据采集与可观测性平台，服务 4,000+ 工程团队。<\/p>\r\n        <span class=\"foot-status\"><span class=\"dot\"><\/span>所有系统正常运行<\/span>\r\n      <\/div>\r\n      <div class=\"foot-col\">\r\n        <h4>产品<\/h4>\r\n        <a href=\"products.html#ingest\">观澜采集<\/a>\r\n        <a href=\"products.html#insight\">观澜洞察<\/a>\r\n        <a href=\"products.html#radar\">观澜雷达<\/a>\r\n        <a href=\"pricing.html\">定价<\/a>\r\n      <\/div>\r\n      <div class=\"foot-col\">\r\n        <h4>资源<\/h4>\r\n        <a href=\"docs.html\">开发文档<\/a>\r\n        <a href=\"docs.html#api\">API 参考<\/a>\r\n        <a href=\"help.html\">帮助中心<\/a>\r\n        <a href=\"status.html\">服务状态<\/a>\r\n      <\/div>\r\n      <div class=\"foot-col\">\r\n        <h4>公司<\/h4>\r\n        <a href=\"about.html\">关于我们<\/a>\r\n        <a href=\"about.html#milestones\">发展历程<\/a>\r\n        <a href=\"about.html#contact\">联系我们<\/a>\r\n      <\/div>\r\n      <div class=\"foot-col\">\r\n        <h4>法律<\/h4>\r\n        <a href=\"privacy.html\">隐私政策<\/a>\r\n        <a href=\"terms.html\">服务条款<\/a>\r\n      <\/div>\r\n    <\/div>\r\n    <div class=\"foot-bottom\">\r\n      <span>&copy; 2026 观澜数据（上海）科技有限公司<\/span>\r\n      <span>沪ICP备2026104377号-1<\/span>\r\n    <\/div>\r\n  <\/div>\r\n<\/footer>\r\n\r\n<\/div>\r\n<script>\r\n(function(){\r\n  var t=document.getElementById('menuToggle'),m=document.getElementById('menu');\r\n  if(!t||!m)return;\r\n  t.addEventListener('click',function(){m.classList.toggle('open');t.classList.toggle('open');});\r\n})();\r\n<\/script>\r\n<\/body>\r\n<\/html>\r\n","/about.html":"<!DOCTYPE html>\r\n<html lang=\"zh-CN\">\r\n<head>\r\n<meta charset=\"UTF-8\">\r\n<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">\r\n<meta name=\"description\" content=\"关于观澜数据：公司简介、发展历程、团队与联系方式。我们相信可观测性不该是大团队的专利。\">\r\n<title>关于我们 - 观澜数据<\/title>\r\n<link rel=\"icon\" href=\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230d7a6f'/%3E%3Cpath d='M7 19c2.6 0 3.2-3 5.7-3 2.4 0 3 3 5.6 3 2.5 0 3.2-3 5.7-3' stroke='white' stroke-width='2.4' fill='none' stroke-linecap='round'/%3E%3C/svg%3E\">\r\n<link rel=\"stylesheet\" href=\"css/style.css\">\r\n<\/head>\r\n<body>\r\n<div class=\"page\">\r\n\r\n<header class=\"site-header\">\r\n  <div class=\"container nav-wrap\">\r\n    <a class=\"brand\" href=\"index.html\">\r\n      <svg class=\"logo\" viewBox=\"0 0 32 32\" aria-hidden=\"true\">\r\n        <defs><linearGradient id=\"glg\" x1=\"0\" y1=\"0\" x2=\"1\" y2=\"1\"><stop offset=\"0\" stop-color=\"#0d9488\"/><stop offset=\"1\" stop-color=\"#0e7490\"/><\/linearGradient><\/defs>\r\n        <rect width=\"32\" height=\"32\" rx=\"8\" fill=\"url(#glg)\"/>\r\n        <path d=\"M7 19.5c2.6 0 3.2-3.5 5.7-3.5 2.4 0 3 3.5 5.6 3.5 2.5 0 3.2-3.5 5.7-3.5\" stroke=\"#fff\" stroke-width=\"2.2\" fill=\"none\" stroke-linecap=\"round\"/>\r\n        <path d=\"M7 13.5c2.6 0 3.2-3 5.7-3 2.4 0 3 3 5.6 3 2.5 0 3.2-3 5.7-3\" stroke=\"rgba(255,255,255,.55)\" stroke-width=\"2.2\" fill=\"none\" stroke-linecap=\"round\"/>\r\n      <\/svg>\r\n      观澜数据\r\n    <\/a>\r\n    <nav>\r\n      <ul class=\"menu\" id=\"menu\">\r\n        <li><a href=\"index.html\">首页<\/a><\/li>\r\n        <li><a href=\"products.html\">产品<\/a><\/li>\r\n        <li><a href=\"docs.html\">文档<\/a><\/li>\r\n        <li><a href=\"pricing.html\">定价<\/a><\/li>\r\n        <li><a href=\"about.html\" class=\"active\">关于我们<\/a><\/li>\r\n      <\/ul>\r\n    <\/nav>\r\n    <div class=\"nav-actions\">\r\n      <a class=\"btn btn-ghost btn-sm\" href=\"help.html\">帮助中心<\/a>\r\n      <a class=\"btn btn-primary btn-sm\" href=\"pricing.html\">免费开始<\/a>\r\n      <button class=\"menu-toggle\" id=\"menuToggle\" aria-label=\"打开菜单\">\r\n        <svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\"><path d=\"M4 7h16M4 12h16M4 17h16\"/><\/svg>\r\n      <\/button>\r\n    <\/div>\r\n  <\/div>\r\n<\/header>\r\n\r\n<main>\r\n  <!-- ═══ 公司简介 ═══ -->\r\n  <section class=\"section\">\r\n    <div class=\"container\">\r\n      <div class=\"about-hero\">\r\n        <div>\r\n          <span class=\"eyebrow\">关于观澜<\/span>\r\n          <h1>我们相信，可观测性不该是大团队的专利<\/h1>\r\n          <p>观澜数据成立于 2019 年，总部位于上海，是一支由基础软件工程师与 SRE 组成的团队。我们经历过监控系统从“能用”到“好用”的全部阵痛，也见过太多团队因为一套观测系统的运维成本而放弃它。<\/p>\r\n          <p>我们想做一款相反的产品：把复杂性留在平台里，把确定性交给用户。今天，观澜数据每天为 4,000 多个团队处理 82 亿条事件，其中超过六成是 50 人以下的团队。<\/p>\r\n          <div class=\"hero-cta\" style=\"justify-content:flex-start;margin-top:8px\">\r\n            <a class=\"btn btn-primary btn-lg\" href=\"pricing.html\">免费开始<\/a>\r\n            <a class=\"btn btn-ghost btn-lg\" href=\"#contact\">联系我们<\/a>\r\n          <\/div>\r\n        <\/div>\r\n        <div class=\"stats-grid\" style=\"grid-template-columns:repeat(2,1fr);border:1px solid var(--line);border-radius:var(--r-lg);overflow:hidden\">\r\n          <div class=\"stat\"><b>120+<\/b><span>团队成员<\/span><\/div>\r\n          <div class=\"stat\"><b>4,000+<\/b><span>接入团队<\/span><\/div>\r\n          <div class=\"stat\"><b>8.2B<\/b><span>日均事件<\/span><\/div>\r\n          <div class=\"stat\"><b>7 年<\/b><span>专注可观测<\/span><\/div>\r\n        <\/div>\r\n      <\/div>\r\n    <\/div>\r\n  <\/section>\r\n\r\n  <!-- ═══ 发展历程 ═══ -->\r\n  <section class=\"section section-soft\" id=\"milestones\">\r\n    <div class=\"container\" style=\"max-width:760px\">\r\n      <div class=\"section-head\">\r\n        <span class=\"eyebrow\">发展历程<\/span>\r\n        <h2>七年，一件事<\/h2>\r\n      <\/div>\r\n      <div class=\"timeline\">\r\n        <div class=\"tl-item\">\r\n          <b>2019<\/b>\r\n          <h3>观澜数据成立<\/h3>\r\n          <p>三位工程师在上海的一间办公室里写下第一行代码，初衷是解决自己运维的监控系统凌晨报警失灵的问题。<\/p>\r\n        <\/div>\r\n        <div class=\"tl-item\">\r\n          <b>2021<\/b>\r\n          <h3>发布观澜数据 1.0<\/h3>\r\n          <p>指标与日志一体化查询上线，首批 50 个种子团队来自开源社区。同年完成天使轮融资。<\/p>\r\n        <\/div>\r\n        <div class=\"tl-item\">\r\n          <b>2023<\/b>\r\n          <h3>企业版与等保三级<\/h3>\r\n          <p>专有云部署方案发布，通过信息安全等级保护三级认证，开始服务金融与制造行业客户。<\/p>\r\n        <\/div>\r\n        <div class=\"tl-item\">\r\n          <b>2024<\/b>\r\n          <h3>观澜雷达发布<\/h3>\r\n          <p>智能告警与告警收敛上线，将客户的平均故障恢复时间（MTTR）缩短 63%。<\/p>\r\n        <\/div>\r\n        <div class=\"tl-item\">\r\n          <b>2026<\/b>\r\n          <h3>服务 4,000+ 团队<\/h3>\r\n          <p>日均处理事件突破 82 亿。平台 v2.4 发布异常检测能力，动态阈值成为默认选项。<\/p>\r\n        <\/div>\r\n      <\/div>\r\n    <\/div>\r\n  <\/section>\r\n\r\n  <!-- ═══ 团队理念 ═══ -->\r\n  <section class=\"section\">\r\n    <div class=\"container\">\r\n      <div class=\"section-head\">\r\n        <span class=\"eyebrow\">我们如何工作<\/span>\r\n        <h2>三条不会妥协的原则<\/h2>\r\n      <\/div>\r\n      <div class=\"grid grid-3\">\r\n        <div class=\"card\">\r\n          <div class=\"icon\"><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 22s8-3.6 8-10V5l-8-3-8 3v7c0 6.4 8 10 8 10z\"/><path d=\"M9 11.5l2 2 4-4.5\"/><\/svg><\/div>\r\n          <h3>数据归属用户<\/h3>\r\n          <p>客户数据永远属于客户。我们不出售数据，不用于模型训练，支持随时完整导出与彻底删除。<\/p>\r\n        <\/div>\r\n        <div class=\"card\">\r\n          <div class=\"icon\"><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M22 12h-4l-3 9L9 3l-3 9H2\"/><\/svg><\/div>\r\n          <h3>性能是功能<\/h3>\r\n          <p>查询慢 100ms，排障就多一分猜测。我们把延迟当作与正确性同等级的需求来对待。<\/p>\r\n        <\/div>\r\n        <div class=\"card\">\r\n          <div class=\"icon\"><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M3 12h18M12 3c2.8 2.6 4 5.6 4 9s-1.2 6.4-4 9c-2.8-2.6-4-5.6-4-9s1.2-6.4 4-9z\"/><\/svg><\/div>\r\n          <h3>开放可验证<\/h3>\r\n          <p>兼容开放标准，提供完整 API 与数据导出。我们欢迎客户随时把数据带走——靠产品力留住你。<\/p>\r\n        <\/div>\r\n      <\/div>\r\n    <\/div>\r\n  <\/section>\r\n\r\n  <!-- ═══ 联系我们 ═══ -->\r\n  <section class=\"section section-soft\" id=\"contact\">\r\n    <div class=\"container\">\r\n      <div class=\"section-head\">\r\n        <span class=\"eyebrow\">联系我们<\/span>\r\n        <h2>随时找到我们<\/h2>\r\n        <p>产品咨询、企业合作、媒体采访，都欢迎联系。<\/p>\r\n      <\/div>\r\n      <div class=\"contact-grid\">\r\n        <div class=\"contact-card\">\r\n          <div class=\"icon\"><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M22 2L11 13\"/><path d=\"M22 2l-7 20-4-9-9-4 20-7z\"/><\/svg><\/div>\r\n          <div>\r\n            <b>商务咨询<\/b>\r\n            <span><a href=\"https://t.me/tgds100\" target=\"_blank\" rel=\"noopener noreferrer\" style=\"color:var(--teal)\">t.me/tgds100<\/a><\/span><br>\r\n            <span>工作日 9:00 - 18:00 响应<\/span>\r\n          <\/div>\r\n        <\/div>\r\n        <div class=\"contact-card\">\r\n          <div class=\"icon\"><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M21 11.5a8.4 8.4 0 01-.9 3.8 8.5 8.5 0 01-7.6 4.7 8.4 8.4 0 01-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 01-.9-3.8 8.5 8.5 0 014.7-7.6 8.4 8.4 0 013.8-.9h.5a8.5 8.5 0 018 8v.5z\"/><\/svg><\/div>\r\n          <div>\r\n            <b>在线支持<\/b>\r\n            <span><a href=\"https://t.me/tgds100\" target=\"_blank\" rel=\"noopener noreferrer\" style=\"color:var(--teal)\">t.me/tgds100<\/a><\/span><br>\r\n            <span>通常 24 小时内响应<\/span>\r\n          <\/div>\r\n        <\/div>\r\n        <div class=\"contact-card\">\r\n          <div class=\"icon\"><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M21 10c0 7-9 12-9 12s-9-5-9-12a9 9 0 0118 0z\"/><circle cx=\"12\" cy=\"10\" r=\"3\"/><\/svg><\/div>\r\n          <div>\r\n            <b>总部地址<\/b>\r\n            <span>上海市浦东新区张江高科技园区<\/span><br>\r\n            <span>博云路 2 号 606 室<\/span>\r\n          <\/div>\r\n        <\/div>\r\n      <\/div>\r\n      <div class=\"text-center mt-40\">\r\n        <p style=\"color:var(--muted);margin-bottom:14px\">技术问题请优先访问 <a href=\"help.html\" style=\"color:var(--teal)\">帮助中心<\/a>，或通过 <a href=\"https://t.me/tgds100\" target=\"_blank\" rel=\"noopener noreferrer\" style=\"color:var(--teal)\">Telegram<\/a> 直接联系我们，响应更快。<\/p>\r\n        <a class=\"btn btn-ghost btn-lg\" href=\"status.html\">查看服务状态<\/a>\r\n      <\/div>\r\n    <\/div>\r\n  <\/section>\r\n<\/main>\r\n\r\n<footer class=\"site-footer\">\r\n  <div class=\"container\">\r\n    <div class=\"foot-grid\">\r\n      <div class=\"foot-brand\">\r\n        <a class=\"brand\" href=\"index.html\">\r\n          <svg class=\"logo\" viewBox=\"0 0 32 32\" aria-hidden=\"true\"><rect width=\"32\" height=\"32\" rx=\"8\" fill=\"url(#glg)\"/><path d=\"M7 19.5c2.6 0 3.2-3.5 5.7-3.5 2.4 0 3 3.5 5.6 3.5 2.5 0 3.2-3.5 5.7-3.5\" stroke=\"#fff\" stroke-width=\"2.2\" fill=\"none\" stroke-linecap=\"round\"/><\/svg>\r\n          观澜数据\r\n        <\/a>\r\n        <p>实时数据采集与可观测性平台，服务 4,000+ 工程团队。<\/p>\r\n        <span class=\"foot-status\"><span class=\"dot\"><\/span>所有系统正常运行<\/span>\r\n      <\/div>\r\n      <div class=\"foot-col\">\r\n        <h4>产品<\/h4>\r\n        <a href=\"products.html#ingest\">观澜采集<\/a>\r\n        <a href=\"products.html#insight\">观澜洞察<\/a>\r\n        <a href=\"products.html#radar\">观澜雷达<\/a>\r\n        <a href=\"pricing.html\">定价<\/a>\r\n      <\/div>\r\n      <div class=\"foot-col\">\r\n        <h4>资源<\/h4>\r\n        <a href=\"docs.html\">开发文档<\/a>\r\n        <a href=\"docs.html#api\">API 参考<\/a>\r\n        <a href=\"help.html\">帮助中心<\/a>\r\n        <a href=\"status.html\">服务状态<\/a>\r\n      <\/div>\r\n      <div class=\"foot-col\">\r\n        <h4>公司<\/h4>\r\n        <a href=\"about.html\">关于我们<\/a>\r\n        <a href=\"about.html#milestones\">发展历程<\/a>\r\n        <a href=\"about.html#contact\">联系我们<\/a>\r\n      <\/div>\r\n      <div class=\"foot-col\">\r\n        <h4>法律<\/h4>\r\n        <a href=\"privacy.html\">隐私政策<\/a>\r\n        <a href=\"terms.html\">服务条款<\/a>\r\n      <\/div>\r\n    <\/div>\r\n    <div class=\"foot-bottom\">\r\n      <span>&copy; 2026 观澜数据（上海）科技有限公司<\/span>\r\n      <span>沪ICP备2026104377号-1<\/span>\r\n    <\/div>\r\n  <\/div>\r\n<\/footer>\r\n\r\n<\/div>\r\n<script>\r\n(function(){\r\n  var t=document.getElementById('menuToggle'),m=document.getElementById('menu');\r\n  if(!t||!m)return;\r\n  t.addEventListener('click',function(){m.classList.toggle('open');t.classList.toggle('open');});\r\n})();\r\n<\/script>\r\n<\/body>\r\n<\/html>\r\n","/css/style.css":"/* ═══════════════════════════════════════════════════════════════\r\n   观澜数据 · 官网全局样式\r\n   设计语言：teal 品牌色 + 卡片式布局，全局设计变量集中于 :root\r\n   ═══════════════════════════════════════════════════════════════ */\r\n:root{\r\n  --teal:#0d7a6f; --teal-2:#0d9488; --teal-3:#0e7490;\r\n  --teal-soft:#e6f4f2; --teal-line:#b8ddd8;\r\n  --ink:#1f2733; --muted:#5b6572; --faint:#98a2b3;\r\n  --line:#e8ebf0; --bg:#ffffff; --bg-soft:#f8fafc; --bg-soft2:#f1f5f9;\r\n  --grad:linear-gradient(135deg,#0d9488,#0e7490);\r\n  --shadow:0 1px 3px rgba(16,24,40,.06),0 1px 2px rgba(16,24,40,.04);\r\n  --shadow-md:0 4px 16px rgba(16,24,40,.08);\r\n  --shadow-lg:0 16px 40px rgba(16,24,40,.12);\r\n  --r:8px; --r-lg:14px; --r-full:999px;\r\n  --mono:ui-monospace,SFMono-Regular,\"SF Mono\",Cascadia Code,Consolas,\"Courier New\",monospace;\r\n  --maxw:1080px;\r\n  --header-h:60px;\r\n}\r\n*{box-sizing:border-box;margin:0;padding:0}\r\nhtml{scroll-behavior:smooth}\r\nbody{font:14px/1.7 -apple-system,BlinkMacSystemFont,\"Segoe UI\",Roboto,\"PingFang SC\",\"Microsoft YaHei\",sans-serif;color:var(--ink);background:var(--bg);-webkit-font-smoothing:antialiased}\r\na{color:inherit}\r\nimg,svg{vertical-align:middle}\r\n.container{max-width:var(--maxw);margin:0 auto;padding:0 24px}\r\n\r\n/* ── 顶部导航 ─────────────────────────────────────────────── */\r\n.site-header{position:sticky;top:0;z-index:100;background:rgba(255,255,255,.92);backdrop-filter:blur(10px);border-bottom:1px solid var(--line)}\r\n.nav-wrap{display:flex;align-items:center;gap:24px;height:var(--header-h)}\r\n.brand{display:inline-flex;align-items:center;gap:9px;font-weight:600;font-size:16px;color:var(--ink);text-decoration:none;white-space:nowrap}\r\n.brand .logo{width:26px;height:26px;flex:none}\r\n.menu{display:flex;gap:4px;list-style:none;margin-left:8px}\r\n.menu a{display:block;padding:6px 13px;border-radius:var(--r);color:var(--muted);text-decoration:none;font-size:13.5px;transition:color .15s,background .15s}\r\n.menu a:hover{color:var(--ink);background:var(--bg-soft2)}\r\n.menu a.active{color:var(--teal);background:var(--teal-soft);font-weight:500}\r\n.nav-actions{margin-left:auto;display:flex;align-items:center;gap:10px}\r\n.menu-toggle{display:none;border:1px solid var(--line);background:#fff;border-radius:var(--r);width:36px;height:36px;cursor:pointer;color:var(--ink);align-items:center;justify-content:center}\r\n.menu-toggle svg{width:18px;height:18px}\r\n\r\n/* ── 按钮 ─────────────────────────────────────────────────── */\r\n.btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;border-radius:var(--r);font-size:13.5px;font-weight:500;text-decoration:none;cursor:pointer;transition:background .15s,border-color .15s,transform .15s;border:1px solid transparent;white-space:nowrap}\r\n.btn svg{width:15px;height:15px;flex:none}\r\n.btn-primary{background:var(--teal);color:#fff}\r\n.btn-primary:hover{background:#0a625a}\r\n.btn-ghost{border-color:var(--line);color:var(--ink);background:#fff}\r\n.btn-ghost:hover{border-color:#c3ccd8;background:var(--bg-soft)}\r\n.btn-white{background:#fff;color:var(--teal);font-weight:600}\r\n.btn-white:hover{background:#f0fdfa}\r\n.btn-outline-white{border-color:rgba(255,255,255,.5);color:#fff}\r\n.btn-outline-white:hover{background:rgba(255,255,255,.12)}\r\n.btn-lg{padding:11px 24px;font-size:14px}\r\n.btn-md{padding:8px 18px}\r\n.btn-sm{padding:6px 14px;font-size:13px}\r\n.btn-block{width:100%}\r\n\r\n/* ── 页面骨架 ─────────────────────────────────────────────── */\r\n.page{min-height:100vh;display:flex;flex-direction:column}\r\nmain{flex:1}\r\n.section{padding:72px 0}\r\n.section-soft{background:var(--bg-soft)}\r\n.section-head{max-width:640px;margin:0 auto 48px;text-align:center}\r\n.eyebrow{display:inline-block;font-size:12px;font-weight:600;letter-spacing:.12em;color:var(--teal);text-transform:uppercase;margin-bottom:10px}\r\n.section-head h2{font-size:28px;font-weight:700;letter-spacing:-.01em;margin-bottom:12px}\r\n.section-head p{color:var(--muted);font-size:15px}\r\n\r\n/* ── Hero ─────────────────────────────────────────────────── */\r\n.hero{background:linear-gradient(180deg,#f2f8f7 0%,#fff 100%);border-bottom:1px solid var(--line);padding:88px 0 80px;text-align:center}\r\n.hero .badge-row{display:flex;justify-content:center;gap:8px;margin-bottom:22px;flex-wrap:wrap}\r\n.pill{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;color:var(--teal);background:#fff;border:1px solid var(--teal-line);border-radius:var(--r-full);padding:4px 14px}\r\n.pill .dot{width:6px;height:6px;border-radius:50%;background:var(--teal-2)}\r\n.hero h1{font-size:44px;font-weight:700;letter-spacing:-.02em;line-height:1.25;margin-bottom:18px}\r\n.hero h1 em{font-style:normal;background:var(--grad);-webkit-background-clip:text;background-clip:text;color:transparent}\r\n.hero .lead{max-width:620px;margin:0 auto 32px;color:var(--muted);font-size:16px}\r\n.hero-cta{display:flex;justify-content:center;gap:12px;flex-wrap:wrap}\r\n\r\n/* ── 数据条 ───────────────────────────────────────────────── */\r\n.stats{border-bottom:1px solid var(--line);background:#fff}\r\n.stats-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:1px;background:var(--line)}\r\n.stat{background:#fff;padding:34px 20px;text-align:center}\r\n.stat b{display:block;font-size:30px;font-weight:700;letter-spacing:-.02em;color:var(--ink)}\r\n.stat span{font-size:13px;color:var(--muted)}\r\n\r\n/* ── 卡片网格 ─────────────────────────────────────────────── */\r\n.grid{display:grid;gap:20px}\r\n.grid-2{grid-template-columns:repeat(2,1fr)}\r\n.grid-3{grid-template-columns:repeat(3,1fr)}\r\n.card{border:1px solid var(--line);border-radius:var(--r-lg);background:#fff;padding:26px;transition:box-shadow .2s,transform .2s,border-color .2s}\r\n.card:hover{box-shadow:var(--shadow-md);transform:translateY(-2px)}\r\n.card .icon{width:42px;height:42px;border-radius:10px;background:var(--teal-soft);color:var(--teal);display:flex;align-items:center;justify-content:center;margin-bottom:16px}\r\n.card .icon svg{width:21px;height:21px}\r\n.card h3{font-size:16px;font-weight:600;margin-bottom:8px}\r\n.card p{color:var(--muted);font-size:13.5px}\r\n\r\n/* ── 步骤 ─────────────────────────────────────────────────── */\r\n.steps{display:grid;grid-template-columns:repeat(3,1fr);gap:20px;counter-reset:step}\r\n.step{border:1px solid var(--line);border-radius:var(--r-lg);padding:28px;background:#fff;position:relative}\r\n.step::before{counter-increment:step;content:\"0\" counter(step);font-family:var(--mono);font-size:13px;font-weight:700;color:var(--teal);background:var(--teal-soft);border-radius:var(--r);padding:3px 10px;display:inline-block;margin-bottom:14px}\r\n.step h3{font-size:16px;margin-bottom:8px}\r\n.step p{color:var(--muted);font-size:13.5px}\r\n\r\n/* ── CTA 横幅 ─────────────────────────────────────────────── */\r\n.cta-band{background:var(--grad);border-radius:var(--r-lg);padding:56px 40px;text-align:center;color:#fff}\r\n.cta-band h2{font-size:26px;font-weight:700;margin-bottom:10px}\r\n.cta-band p{opacity:.85;margin-bottom:26px;font-size:15px}\r\n\r\n/* ── 页脚 ─────────────────────────────────────────────────── */\r\n.site-footer{border-top:1px solid var(--line);background:var(--bg-soft);margin-top:80px}\r\n.foot-grid{display:grid;grid-template-columns:1.6fr 1fr 1fr 1fr 1fr;gap:36px;padding:52px 0 40px}\r\n.foot-brand p{color:var(--muted);font-size:13px;margin:14px 0 12px;max-width:240px}\r\n.foot-status{display:inline-flex;align-items:center;gap:7px;font-size:12.5px;color:var(--teal);font-weight:500}\r\n.foot-status .dot{width:7px;height:7px;border-radius:50%;background:var(--teal-2);box-shadow:0 0 0 3px var(--teal-soft)}\r\n.foot-col h4{font-size:13px;font-weight:600;margin-bottom:14px}\r\n.foot-col a{display:block;color:var(--muted);text-decoration:none;font-size:13px;padding:4px 0;transition:color .15s}\r\n.foot-col a:hover{color:var(--teal)}\r\n.foot-bottom{border-top:1px solid var(--line);padding:18px 0;display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;font-size:12px;color:var(--faint)}\r\n\r\n/* ── 产品页 ───────────────────────────────────────────────── */\r\n.product-block{display:grid;grid-template-columns:1fr 1.15fr;gap:48px;align-items:center;padding:56px 0;border-bottom:1px solid var(--line)}\r\n.product-block:last-child{border-bottom:none}\r\n.product-block:not(:first-child):nth-child(even) .product-visual{order:2}\r\n.product-copy .eyebrow{margin-bottom:6px}\r\n.product-copy h2{font-size:26px;font-weight:700;margin-bottom:14px;letter-spacing:-.01em}\r\n.product-copy>p{color:var(--muted);margin-bottom:20px}\r\n.checklist{list-style:none;display:grid;gap:10px}\r\n.checklist li{display:flex;gap:10px;align-items:flex-start;color:var(--ink);font-size:13.5px}\r\n.checklist li svg{width:17px;height:17px;color:var(--teal);flex:none;margin-top:3px}\r\n.checklist li span{color:var(--muted)}\r\n.checklist b{font-weight:600}\r\n.product-visual{border:1px solid var(--line);border-radius:var(--r-lg);background:linear-gradient(160deg,#f2f8f7,#fff);padding:34px;min-height:260px;display:flex;flex-direction:column;justify-content:center;gap:12px}\r\n.pv-row{display:flex;align-items:center;gap:12px;background:#fff;border:1px solid var(--line);border-radius:10px;padding:12px 16px;font-size:13px;box-shadow:var(--shadow)}\r\n.pv-row .tag{font-family:var(--mono);font-size:11px;font-weight:700;color:var(--teal);background:var(--teal-soft);border-radius:5px;padding:2px 8px;flex:none}\r\n.pv-row .txt{color:var(--muted);font-family:var(--mono);font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\r\n.pv-bar{height:6px;border-radius:3px;background:var(--bg-soft2);overflow:hidden}\r\n.pv-bar i{display:block;height:100%;border-radius:3px;background:var(--grad)}\r\n\r\n/* 规格表 */\r\n.spec-table{width:100%;border-collapse:collapse;background:#fff;border:1px solid var(--line);border-radius:var(--r-lg);overflow:hidden;font-size:13.5px}\r\n.spec-table th,.spec-table td{padding:14px 18px;text-align:left;border-bottom:1px solid var(--line)}\r\n.spec-table th{background:var(--bg-soft);font-weight:600;color:var(--muted);font-size:12.5px}\r\n.spec-table tr:last-child td{border-bottom:none}\r\n.spec-table td:first-child{font-weight:500}\r\n\r\n/* ── 文档页 ───────────────────────────────────────────────── */\r\n.doc-layout{display:grid;grid-template-columns:230px 1fr;gap:48px;align-items:start}\r\n.doc-side{position:sticky;top:calc(var(--header-h) + 24px)}\r\n.doc-side h4{font-size:12px;font-weight:600;color:var(--faint);letter-spacing:.08em;margin:22px 0 8px}\r\n.doc-side h4:first-child{margin-top:0}\r\n.doc-side a{display:block;padding:5px 12px;color:var(--muted);text-decoration:none;font-size:13px;border-radius:6px;border-left:2px solid transparent}\r\n.doc-side a:hover{color:var(--ink);background:var(--bg-soft2)}\r\n.doc-side a.on{color:var(--teal);border-left-color:var(--teal);background:var(--teal-soft);font-weight:500}\r\n.doc-body h1{font-size:28px;font-weight:700;letter-spacing:-.01em;margin-bottom:10px}\r\n.doc-body .lead{color:var(--muted);font-size:15px;margin-bottom:28px}\r\n.doc-body h2{font-size:19px;font-weight:600;margin:36px 0 14px;padding-top:20px;border-top:1px solid var(--line)}\r\n.doc-body h3{font-size:15px;font-weight:600;margin:22px 0 10px}\r\n.doc-body p{color:var(--muted);margin-bottom:12px}\r\n.doc-body ul,.doc-body ol{color:var(--muted);margin:0 0 14px 20px}\r\n.doc-body li{margin-bottom:6px}\r\n.doc-body code{font-family:var(--mono);font-size:12.5px;background:var(--bg-soft2);border-radius:5px;padding:2px 6px;color:#0b4f6c}\r\n.code-block{background:#0f2a26;border-radius:var(--r-lg);padding:20px 22px;overflow:auto;margin:0 0 18px;position:relative}\r\n.code-block pre{font-family:var(--mono);font-size:12.5px;line-height:1.75;color:#d7e3df;white-space:pre}\r\n.code-block .cmt{color:#6f9389}\r\n.code-block .cmd{color:#7dd3c8}\r\n.code-block .str{color:#a7d3b8}\r\n.doc-note{border-left:3px solid var(--teal);background:var(--teal-soft);border-radius:0 var(--r) var(--r) 0;padding:12px 16px;font-size:13px;color:#0b544c;margin:0 0 18px}\r\n\r\n/* ── 定价页 ───────────────────────────────────────────────── */\r\n.price-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:20px;align-items:stretch}\r\n.price-card{border:1px solid var(--line);border-radius:var(--r-lg);background:#fff;padding:30px;display:flex;flex-direction:column;position:relative}\r\n.price-card.hot{border-color:var(--teal);box-shadow:var(--shadow-lg);transform:scale(1.02)}\r\n.price-card .hot-tag{position:absolute;top:-12px;left:50%;transform:translateX(-50%);background:var(--grad);color:#fff;font-size:12px;font-weight:600;border-radius:var(--r-full);padding:3px 14px;white-space:nowrap}\r\n.price-card h3{font-size:16px;font-weight:600}\r\n.price-card .desc{color:var(--muted);font-size:13px;margin:4px 0 20px}\r\n.price-num{display:flex;align-items:baseline;gap:4px;margin-bottom:24px}\r\n.price-num b{font-size:38px;font-weight:700;letter-spacing:-.02em}\r\n.price-num span{color:var(--muted);font-size:13px}\r\n.price-card ul{list-style:none;display:grid;gap:10px;margin-bottom:28px;flex:1}\r\n.price-card li{display:flex;gap:9px;font-size:13.5px;color:var(--muted);align-items:flex-start}\r\n.price-card li svg{width:16px;height:16px;color:var(--teal);flex:none;margin-top:3px}\r\n.price-card li b{color:var(--ink);font-weight:600}\r\n\r\n/* ── 关于页 ───────────────────────────────────────────────── */\r\n.about-hero{display:grid;grid-template-columns:1.2fr 1fr;gap:48px;align-items:center}\r\n.about-hero h1{font-size:32px;font-weight:700;letter-spacing:-.01em;line-height:1.3;margin-bottom:16px}\r\n.about-hero p{color:var(--muted);margin-bottom:12px}\r\n.timeline{position:relative;padding-left:28px;margin-top:8px}\r\n.timeline::before{content:\"\";position:absolute;left:7px;top:6px;bottom:6px;width:2px;background:var(--line)}\r\n.tl-item{position:relative;padding:0 0 28px}\r\n.tl-item:last-child{padding-bottom:0}\r\n.tl-item::before{content:\"\";position:absolute;left:-27px;top:5px;width:12px;height:12px;border-radius:50%;background:#fff;border:3px solid var(--teal)}\r\n.tl-item b{display:block;font-family:var(--mono);font-size:13px;color:var(--teal);margin-bottom:4px}\r\n.tl-item h3{font-size:15.5px;margin-bottom:4px}\r\n.tl-item p{color:var(--muted);font-size:13.5px}\r\n.contact-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:20px}\r\n.contact-card{display:flex;gap:14px;align-items:flex-start;border:1px solid var(--line);border-radius:var(--r-lg);padding:22px;background:#fff}\r\n.contact-card .icon{width:38px;height:38px;border-radius:10px;background:var(--teal-soft);color:var(--teal);display:flex;align-items:center;justify-content:center;flex:none}\r\n.contact-card .icon svg{width:18px;height:18px}\r\n.contact-card b{display:block;font-size:13.5px;margin-bottom:2px}\r\n.contact-card span{color:var(--muted);font-size:13px}\r\n\r\n/* ── 法律文档页 ───────────────────────────────────────────── */\r\n.legal-layout{display:grid;grid-template-columns:220px 1fr;gap:48px;align-items:start}\r\n.legal-toc{position:sticky;top:calc(var(--header-h) + 24px);font-size:13px}\r\n.legal-toc h4{font-size:12px;font-weight:600;color:var(--faint);letter-spacing:.08em;margin-bottom:10px}\r\n.legal-toc a{display:block;padding:4px 0;color:var(--muted);text-decoration:none}\r\n.legal-toc a:hover{color:var(--teal)}\r\n.legal-body h1{font-size:28px;font-weight:700;margin-bottom:6px}\r\n.legal-body .meta{color:var(--faint);font-size:13px;margin-bottom:32px}\r\n.legal-body h2{font-size:17px;font-weight:600;margin:30px 0 12px}\r\n.legal-body p{color:var(--muted);margin-bottom:12px}\r\n.legal-body ul{color:var(--muted);margin:0 0 12px 20px}\r\n.legal-body li{margin-bottom:6px}\r\n\r\n/* ── 服务状态页 ───────────────────────────────────────────── */\r\n.status-hero{display:flex;align-items:center;gap:16px;border:1px solid var(--teal-line);background:var(--teal-soft);border-radius:var(--r-lg);padding:24px 28px;margin-bottom:20px}\r\n.status-hero .icon{width:44px;height:44px;border-radius:50%;background:var(--teal);color:#fff;display:flex;align-items:center;justify-content:center;flex:none}\r\n.status-hero .icon svg{width:22px;height:22px}\r\n.status-hero b{font-size:17px;display:block}\r\n.status-hero span{color:#0b544c;font-size:13px}\r\n.status-list{border:1px solid var(--line);border-radius:var(--r-lg);background:#fff;overflow:hidden}\r\n.status-row{display:flex;align-items:center;gap:14px;padding:15px 22px;border-bottom:1px solid var(--line)}\r\n.status-row:last-child{border-bottom:none}\r\n.status-row .name{font-weight:500;font-size:13.5px;width:150px;flex:none}\r\n.status-row .st{font-size:12.5px;color:var(--teal);font-weight:500;width:120px;flex:none;display:flex;align-items:center;gap:6px}\r\n.status-row .st::before{content:\"\";width:7px;height:7px;border-radius:50%;background:var(--teal-2)}\r\n.uptime{flex:1;display:flex;gap:2px;height:26px;align-items:flex-end}\r\n.uptime i{flex:1;border-radius:2px;background:var(--teal-2);opacity:.85;min-height:40%}\r\n.uptime i:hover{opacity:1}\r\n.uptime .pct{all:unset;font-size:12px;color:var(--muted);font-family:var(--mono);width:52px;text-align:right;flex:none}\r\n.incident{border:1px solid var(--line);border-radius:var(--r-lg);padding:20px 24px;margin-bottom:14px;background:#fff}\r\n.incident .head{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:8px}\r\n.incident .head b{font-size:14.5px}\r\n.incident time{color:var(--faint);font-size:12.5px;font-family:var(--mono)}\r\n.incident .lv{font-size:11.5px;font-weight:600;border-radius:var(--r-full);padding:2px 10px}\r\n.lv-ok{background:var(--teal-soft);color:var(--teal)}\r\n.lv-warn{background:#fff8c5;color:#9a6700}\r\n.lv-bad{background:#ffebe9;color:#cf222e}\r\n.incident p{color:var(--muted);font-size:13.5px}\r\n\r\n/* ── 帮助中心 ─────────────────────────────────────────────── */\r\n.help-search{max-width:560px;margin:0 auto 40px;position:relative}\r\n.help-search input{width:100%;border:1px solid var(--line);border-radius:var(--r-full);padding:13px 22px 13px 46px;font-size:14px;background:#fff;box-shadow:var(--shadow);outline:none;font-family:inherit}\r\n.help-search input:focus{border-color:var(--teal-2)}\r\n.help-search svg{position:absolute;left:17px;top:14px;width:18px;height:18px;color:var(--faint)}\r\n.faq{border:1px solid var(--line);border-radius:var(--r-lg);background:#fff;overflow:hidden}\r\n.faq details{border-bottom:1px solid var(--line)}\r\n.faq details:last-child{border-bottom:none}\r\n.faq summary{cursor:pointer;list-style:none;padding:17px 22px;font-weight:500;font-size:14px;display:flex;justify-content:space-between;align-items:center;gap:12px}\r\n.faq summary::-webkit-details-marker{display:none}\r\n.faq summary::after{content:\"+\";font-family:var(--mono);font-size:18px;color:var(--faint);flex:none}\r\n.faq details[open] summary::after{content:\"−\";color:var(--teal)}\r\n.faq details[open] summary{color:var(--teal)}\r\n.faq .a{padding:0 22px 18px;color:var(--muted);font-size:13.5px}\r\n\r\n/* ── 404 页 ───────────────────────────────────────────────── */\r\n.nf-main{flex:1;display:flex;align-items:center;justify-content:center;padding:72px 24px;text-align:center}\r\n.nf-wrap{max-width:540px}\r\n.nf-code{font-size:104px;font-weight:700;color:#e3e8ee;line-height:1;letter-spacing:-4px}\r\n.nf-wrap h1{font-size:22px;margin:22px 0 12px;font-weight:600}\r\n.nf-wrap p{color:var(--muted);margin-bottom:6px}\r\n\r\n/* ── 工具类 ───────────────────────────────────────────────── */\r\n.text-center{text-align:center}\r\n.mt-24{margin-top:24px}\r\n.mt-40{margin-top:40px}\r\n.mb-0{margin-bottom:0}\r\n\r\n/* ── 响应式 ───────────────────────────────────────────────── */\r\n@media(max-width:960px){\r\n  .grid-3,.price-grid,.steps,.contact-grid{grid-template-columns:repeat(2,1fr)}\r\n  .product-block,.about-hero,.doc-layout,.legal-layout{grid-template-columns:1fr}\r\n  .product-visual{order:0!important}\r\n  .doc-side,.legal-toc{display:none}\r\n  .foot-grid{grid-template-columns:repeat(2,1fr)}\r\n  .stats-grid{grid-template-columns:repeat(2,1fr)}\r\n}\r\n@media(max-width:720px){\r\n  .section{padding:52px 0}\r\n  .hero{padding:64px 0 60px}\r\n  .hero h1{font-size:32px}\r\n  .menu{position:absolute;top:var(--header-h);left:0;right:0;background:#fff;border-bottom:1px solid var(--line);flex-direction:column;padding:10px 24px 16px;display:none;box-shadow:var(--shadow-md)}\r\n  .menu.open{display:flex}\r\n  .menu a{padding:10px 12px}\r\n  .menu-toggle{display:inline-flex}\r\n  .nav-actions .btn-ghost{display:none}\r\n  .grid-3,.grid-2,.price-grid,.steps,.contact-grid{grid-template-columns:1fr}\r\n  .price-card.hot{transform:none}\r\n  .status-row .name{width:110px}\r\n  .status-row .st{width:auto}\r\n  .cta-band{padding:40px 24px}\r\n  .site-footer{margin-top:56px}\r\n}\r\n\r\n/* ── 场景痛点对照 ─────────────────────────────────────────── */\r\n.pain-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:18px}\r\n.pain-item{border:1px solid var(--line);border-radius:var(--r-lg);padding:22px 24px;background:var(--bg);box-shadow:var(--shadow)}\r\n.pain-item .pain-tag{display:inline-block;font-size:12px;font-weight:600;padding:3px 10px;border-radius:var(--r-full);margin-bottom:12px}\r\n.pain-item.pain-old .pain-tag{background:var(--bg-soft2);color:var(--muted)}\r\n.pain-item.pain-new .pain-tag{background:var(--teal-soft);color:var(--teal)}\r\n.pain-item h3{font-size:16px;font-weight:600;color:var(--ink);margin-bottom:8px}\r\n.pain-item p{font-size:14px;color:var(--muted);line-height:1.75}\r\n.pain-item p b{color:var(--ink);font-weight:600}\r\n\r\n/* ── 客户标识带 ───────────────────────────────────────────── */\r\n.logo-strip{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:14px 38px}\r\n.logo-strip .lg{display:inline-flex;align-items:center;gap:9px;font-size:15px;font-weight:600;color:var(--faint);letter-spacing:.02em}\r\n.logo-strip .lg i{width:20px;height:20px;border-radius:6px;background:var(--bg-soft2);display:block;flex:0 0 auto}\r\n\r\n/* ── 客户证言 ─────────────────────────────────────────────── */\r\n.quotes{display:grid;grid-template-columns:repeat(3,1fr);gap:20px}\r\n.quote{border:1px solid var(--line);border-radius:var(--r-lg);padding:26px 24px 22px;background:var(--bg);box-shadow:var(--shadow);display:flex;flex-direction:column;gap:14px}\r\n.quote .mark{position:absolute;opacity:0}\r\n.quote-metric{font-size:13px;color:var(--teal);background:var(--teal-soft);border-radius:var(--r);padding:8px 12px;font-weight:500}\r\n.quote-text{font-size:14px;line-height:1.85;color:var(--ink)}\r\n.quote-text b{font-weight:600}\r\n.quote-by{display:flex;align-items:center;gap:12px;margin-top:auto;padding-top:16px;border-top:1px solid var(--line)}\r\n.quote-avatar{flex:0 0 auto;width:38px;height:38px;border-radius:var(--r-full);background:var(--grad);color:#fff;display:grid;place-items:center;font-size:14px;font-weight:600}\r\n.quote-name{font-size:14px;font-weight:600;color:var(--ink);line-height:1.4}\r\n.quote-role{font-size:12px;color:var(--faint);line-height:1.4}\r\n\r\n/* ── 迁移步骤 ─────────────────────────────────────────────── */\r\n.migrate{display:grid;grid-template-columns:repeat(4,1fr);gap:16px}\r\n.migrate .m-step{border:1px solid var(--line);border-radius:var(--r-lg);padding:20px;background:var(--bg);box-shadow:var(--shadow)}\r\n.migrate .m-step b{display:inline-grid;place-items:center;width:26px;height:26px;border-radius:var(--r-full);background:var(--teal);color:#fff;font-size:13px;margin-bottom:12px}\r\n.migrate .m-step h4{font-size:15px;font-weight:600;color:var(--ink);margin-bottom:6px}\r\n.migrate .m-step p{font-size:13px;color:var(--muted);line-height:1.7}\r\n\r\n/* ── 说明条 ───────────────────────────────────────────────── */\r\n.note-bar{display:flex;gap:12px;align-items:flex-start;border:1px solid var(--teal-line);background:var(--teal-soft);border-radius:var(--r-lg);padding:16px 18px;font-size:13px;color:var(--ink);line-height:1.75}\r\n.note-bar .nb-ico{flex:0 0 auto;color:var(--teal);line-height:1.4}\r\n.note-bar b{font-weight:600}\r\n.note-bar a{color:var(--teal);text-decoration:underline}\r\n\r\n/* ── 宽版对照表 ───────────────────────────────────────────── */\r\n.spec-table.wide{font-size:13px}\r\n.spec-table td b{color:var(--ink);font-weight:600}\r\n.spec-table .yes{color:var(--teal);font-weight:600}\r\n.spec-table .dash{color:var(--faint)}\r\n.spec-table th.mid,.spec-table td.mid{text-align:center;width:130px}\r\n.spec-table th.lead,.spec-table td.lead{width:34%}\r\n\r\n@media(max-width:960px){\r\n  .quotes{grid-template-columns:1fr}\r\n  .migrate{grid-template-columns:repeat(2,1fr)}\r\n}\r\n@media(max-width:720px){\r\n  .pain-grid{grid-template-columns:1fr}\r\n  .migrate{grid-template-columns:1fr}\r\n  .logo-strip{gap:10px 22px}\r\n  .spec-table th.mid,.spec-table td.mid{width:auto}\r\n  .status-hero{flex-wrap:wrap}\r\n  .sub-form{margin-left:0!important;width:100%}\r\n  .sub-form input{flex:1;width:auto}\r\n}\r\n\r\n/* ── 状态更新订阅 ─────────────────────────────────────────── */\r\n.sub-form{display:flex;gap:8px;align-items:center;flex-wrap:wrap}\r\n.sub-form input{border:1px solid var(--teal-line);border-radius:var(--r-full);padding:8px 16px;font-size:13px;background:#fff;outline:none;font-family:inherit;width:210px}\r\n.sub-form input:focus{border-color:var(--teal-2)}\r\n.sub-ok{margin:-4px 0 20px;font-size:13px;color:#0b544c}\r\n\r\n/* ── 代码高亮 / 提示 ──────────────────────────────────────── */\r\n.code-block .kw{color:#7dd3c8}\r\n.hint{font-size:12px;color:var(--faint);margin-top:22px}\r\n","/docs.html":"<!DOCTYPE html>\r\n<html lang=\"zh-CN\">\r\n<head>\r\n<meta charset=\"UTF-8\">\r\n<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">\r\n<meta name=\"description\" content=\"观澜数据开发文档：快速开始、SDK 接入、查询语言、API 参考与最佳实践。\">\r\n<title>文档 - 观澜数据<\/title>\r\n<link rel=\"icon\" href=\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230d7a6f'/%3E%3Cpath d='M7 19c2.6 0 3.2-3 5.7-3 2.4 0 3 3 5.6 3 2.5 0 3.2-3 5.7-3' stroke='white' stroke-width='2.4' fill='none' stroke-linecap='round'/%3E%3C/svg%3E\">\r\n<link rel=\"stylesheet\" href=\"css/style.css\">\r\n<\/head>\r\n<body>\r\n<div class=\"page\">\r\n\r\n<header class=\"site-header\">\r\n  <div class=\"container nav-wrap\">\r\n    <a class=\"brand\" href=\"index.html\">\r\n      <svg class=\"logo\" viewBox=\"0 0 32 32\" aria-hidden=\"true\">\r\n        <defs><linearGradient id=\"glg\" x1=\"0\" y1=\"0\" x2=\"1\" y2=\"1\"><stop offset=\"0\" stop-color=\"#0d9488\"/><stop offset=\"1\" stop-color=\"#0e7490\"/><\/linearGradient><\/defs>\r\n        <rect width=\"32\" height=\"32\" rx=\"8\" fill=\"url(#glg)\"/>\r\n        <path d=\"M7 19.5c2.6 0 3.2-3.5 5.7-3.5 2.4 0 3 3.5 5.6 3.5 2.5 0 3.2-3.5 5.7-3.5\" stroke=\"#fff\" stroke-width=\"2.2\" fill=\"none\" stroke-linecap=\"round\"/>\r\n        <path d=\"M7 13.5c2.6 0 3.2-3 5.7-3 2.4 0 3 3 5.6 3 2.5 0 3.2-3 5.7-3\" stroke=\"rgba(255,255,255,.55)\" stroke-width=\"2.2\" fill=\"none\" stroke-linecap=\"round\"/>\r\n      <\/svg>\r\n      观澜数据\r\n    <\/a>\r\n    <nav>\r\n      <ul class=\"menu\" id=\"menu\">\r\n        <li><a href=\"index.html\">首页<\/a><\/li>\r\n        <li><a href=\"products.html\">产品<\/a><\/li>\r\n        <li><a href=\"docs.html\" class=\"active\">文档<\/a><\/li>\r\n        <li><a href=\"pricing.html\">定价<\/a><\/li>\r\n        <li><a href=\"about.html\">关于我们<\/a><\/li>\r\n      <\/ul>\r\n    <\/nav>\r\n    <div class=\"nav-actions\">\r\n      <a class=\"btn btn-ghost btn-sm\" href=\"help.html\">帮助中心<\/a>\r\n      <a class=\"btn btn-primary btn-sm\" href=\"pricing.html\">免费开始<\/a>\r\n      <button class=\"menu-toggle\" id=\"menuToggle\" aria-label=\"打开菜单\">\r\n        <svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\"><path d=\"M4 7h16M4 12h16M4 17h16\"/><\/svg>\r\n      <\/button>\r\n    <\/div>\r\n  <\/div>\r\n<\/header>\r\n\r\n<main class=\"section\" style=\"padding-top:48px\">\r\n  <div class=\"container\">\r\n    <div class=\"doc-layout\">\r\n\r\n      <!-- ═══ 侧边栏 ═══ -->\r\n      <aside class=\"doc-side\">\r\n        <h4>入门<\/h4>\r\n        <a href=\"#quickstart\" class=\"on\">快速开始<\/a>\r\n        <a href=\"#prep\">接入前准备<\/a>\r\n        <a href=\"#install\">安装 SDK<\/a>\r\n        <a href=\"#concepts\">核心概念<\/a>\r\n        <h4>数据接入<\/h4>\r\n        <a href=\"#metrics\">上报指标<\/a>\r\n        <a href=\"#logs\">上报日志<\/a>\r\n        <a href=\"#tracing\">链路追踪<\/a>\r\n        <h4>查询<\/h4>\r\n        <a href=\"#query\">查询语言<\/a>\r\n        <a href=\"#api\">API 参考<\/a>\r\n        <h4>限制与参考<\/h4>\r\n        <a href=\"#limits\">配额与限流<\/a>\r\n        <a href=\"#sdks\">SDK 语言支持<\/a>\r\n        <h4>其他<\/h4>\r\n        <a href=\"help.html\">常见问题<\/a>\r\n        <a href=\"status.html\">服务状态<\/a>\r\n      <\/aside>\r\n\r\n      <!-- ═══ 正文 ═══ -->\r\n      <article class=\"doc-body\">\r\n        <h1>快速开始<\/h1>\r\n        <p class=\"lead\">三行代码，把第一个指标送上观澜数据。本文使用 Node.js SDK，其他语言请参考对应 SDK 章节。<\/p>\r\n\r\n        <h2 id=\"prep\">1. 接入前准备<\/h2>\r\n        <p>开始之前，确认这三件事已经就绪：<\/p>\r\n        <ul>\r\n          <li><b>一个观澜项目<\/b>：提交邮箱后由人工开通（工作日平均 10 分钟），开通邮件内含控制台访问地址。<\/li>\r\n          <li><b>一个 API Key<\/b>：在控制台「设置 - 密钥管理」创建，可随时轮换。请通过环境变量注入，不要写入代码仓库。<\/li>\r\n          <li><b>出网连通<\/b>：需要能访问下表中的接入地址，防火墙无需开放入站端口。<\/li>\r\n        <\/ul>\r\n        <table class=\"spec-table mt-24\">\r\n          <tr><th>地址<\/th><th>用途<\/th><th>协议<\/th><\/tr>\r\n          <tr><td>ingest.guanlan-data.com:443<\/td><td>指标、日志与链路数据上报<\/td><td>HTTPS / gRPC / OTLP<\/td><\/tr>\r\n          <tr><td>api.guanlan-data.com:443<\/td><td>查询与管理 API<\/td><td>HTTPS<\/td><\/tr>\r\n          <tr><td>console.guanlan-data.com<\/td><td>控制台<\/td><td>HTTPS<\/td><\/tr>\r\n        <\/table>\r\n        <div class=\"doc-note\">建议先接入一个非核心服务的 5 - 10 个指标，确认链路通畅、标签口径正确后再全量接入。接入过程中遇到问题，可参考<a href=\"help.html\">帮助中心<\/a>的排查清单。<\/div>\r\n\r\n        <h2 id=\"install\">2. 安装 SDK<\/h2>\r\n        <p>推荐使用包管理器安装官方 SDK：<\/p>\r\n        <div class=\"code-block\"><pre><span class=\"cmt\"># npm<\/span>\r\n<span class=\"cmd\">npm<\/span> install @guanlan/sdk\r\n\r\n<span class=\"cmt\"># pnpm<\/span>\r\n<span class=\"cmd\">pnpm<\/span> add @guanlan/sdk<\/pre><\/div>\r\n\r\n        <h2 id=\"quickstart\">3. 初始化客户端<\/h2>\r\n        <p>在控制台创建项目并复制 API Key，然后在应用入口初始化：<\/p>\r\n        <div class=\"code-block\"><pre><span class=\"kw\" style=\"color:#7dd3c8\">import<\/span> { Guanlan } <span class=\"kw\" style=\"color:#7dd3c8\">from<\/span> <span class=\"str\">'@guanlan/sdk'<\/span>;\r\n\r\n<span class=\"kw\" style=\"color:#7dd3c8\">const<\/span> gl = <span class=\"kw\" style=\"color:#7dd3c8\">new<\/span> Guanlan({\r\n  apiKey: process.env.GUANLAN_API_KEY,\r\n  service: <span class=\"str\">'order-api'<\/span>,        <span class=\"cmt\">// 服务名，作为默认标签<\/span>\r\n  environment: <span class=\"str\">'production'<\/span>,\r\n});<\/pre><\/div>\r\n        <div class=\"doc-note\">API Key 请通过环境变量注入，不要硬编码在代码仓库中。控制台支持一键轮换 Key。<\/div>\r\n\r\n        <h2 id=\"metrics\">4. 上报第一个指标<\/h2>\r\n        <div class=\"code-block\"><pre>gl.metric(<span class=\"str\">'order.created'<\/span>, 1, {\r\n  channel: <span class=\"str\">'app'<\/span>,\r\n  region: <span class=\"str\">'cn-shanghai'<\/span>,\r\n});\r\n\r\n<span class=\"cmt\">// 计数器、直方图、仪表盘均支持<\/span>\r\ngl.metric(<span class=\"str\">'checkout.duration'<\/span>, 342, { unit: <span class=\"str\">'ms'<\/span> });<\/pre><\/div>\r\n        <p>上报是异步批量的，SDK 默认每 5 秒或累计 500 条刷新一次，不会阻塞业务线程。<\/p>\r\n\r\n        <h2 id=\"logs\">5. 上报日志<\/h2>\r\n        <p>日志与指标走同一条采集管道，已有 OpenTelemetry Collector 的环境可以直接转发：<\/p>\r\n        <div class=\"code-block\"><pre>gl.log(<span class=\"str\">'order.failed'<\/span>, {\r\n  level: <span class=\"str\">'error'<\/span>,\r\n  service: <span class=\"str\">'order-api'<\/span>,\r\n  traceId: ctx.traceId,   <span class=\"cmt\">// 关联后可从日志直达调用链<\/span>\r\n  detail: { orderId, reason: <span class=\"str\">'payment_timeout'<\/span> },\r\n});<\/pre><\/div>\r\n        <p>单条日志上限 256 KB，超出部分会被截断并计入上报失败计数。结构化字段自动建立索引，正文内容走全文检索。<\/p>\r\n\r\n        <h2 id=\"tracing\">6. 链路追踪<\/h2>\r\n        <div class=\"code-block\"><pre><span class=\"cmt\">// 入口创建 span，SDK 自动传播 W3C traceparent<\/span>\r\nawait gl.trace(<span class=\"str\">'checkout'<\/span>, async (span) =&gt; {\r\n  span.setAttribute(<span class=\"str\">'cart.items'<\/span>, cart.length);\r\n  const order = await span.child(<span class=\"str\">'order.create'<\/span>, createOrder);\r\n  await span.child(<span class=\"str\">'payment.charge'<\/span>, () =&gt; charge(order));\r\n});<\/pre><\/div>\r\n        <div class=\"doc-note\">自动埋点覆盖常见 HTTP、gRPC 与数据库客户端，无需改动业务调用结构；若已有 OpenTelemetry SDK，链路数据会在观澜侧与现有 trace 合并。<\/div>\r\n\r\n        <h2 id=\"query\">7. 查询语言<\/h2>\r\n        <p>查询语言兼容 PromQL，你可以直接用熟悉的语法：<\/p>\r\n        <div class=\"code-block\"><pre><span class=\"cmt\"># 最近 1 小时各渠道的下单量<\/span>\r\nsum by (channel) (\r\n  increase(order_created_total{service=<span class=\"str\">\"order-api\"<\/span>}[1h])\r\n)<\/pre><\/div>\r\n\r\n        <h2 id=\"api\">8. API 参考<\/h2>\r\n        <p>所有控制台能力均开放 REST API。基地址为 <code>https://api.guanlan-data.com/v2<\/code>，认证使用 <code>Authorization: Bearer &lt;API_KEY&gt;<\/code>。<\/p>\r\n        <div class=\"code-block\"><pre><span class=\"cmt\"># 查询指标<\/span>\r\n<span class=\"cmd\">curl<\/span> https://api.guanlan-data.com/v2/metrics/query \\\r\n  -H <span class=\"str\">\"Authorization: Bearer $GUANLAN_API_KEY\"<\/span> \\\r\n  -d <span class=\"str\">'query=sum(rate(order_created_total[5m]))'<\/span><\/pre><\/div>\r\n\r\n        <table class=\"spec-table mt-24\">\r\n          <tr><th>端点<\/th><th>方法<\/th><th>说明<\/th><\/tr>\r\n          <tr><td>/v2/metrics/query<\/td><td>POST<\/td><td>PromQL 即时查询<\/td><\/tr>\r\n          <tr><td>/v2/metrics/ingest<\/td><td>POST<\/td><td>批量上报指标<\/td><\/tr>\r\n          <tr><td>/v2/logs/search<\/td><td>POST<\/td><td>日志全文检索<\/td><\/tr>\r\n          <tr><td>/v2/alerts/rules<\/td><td>GET / POST<\/td><td>告警规则管理<\/td><\/tr>\r\n        <\/table>\r\n\r\n        <h2 id=\"limits\">9. 配额与限流<\/h2>\r\n        <p>以下为默认限制，企业版可按需调整：<\/p>\r\n        <table class=\"spec-table mt-24\">\r\n          <tr><th>项目<\/th><th>免费版<\/th><th>专业版<\/th><th>企业版<\/th><\/tr>\r\n          <tr><td>写入限流<\/td><td>20 QPS<\/td><td>500 QPS<\/td><td>按需调整<\/td><\/tr>\r\n          <tr><td>查询限流<\/td><td>50 QPS<\/td><td>1,000 QPS<\/td><td>按需调整<\/td><\/tr>\r\n          <tr><td>单次批量<\/td><td colspan=\"3\">指标与日志单次最多 1,000 条；单条日志上限 256 KB<\/td><\/tr>\r\n          <tr><td>标签基数<\/td><td colspan=\"3\">单个指标建议不超过 100 个标签值，超出后会计入基数告警<\/td><\/tr>\r\n          <tr><td>最小采样间隔<\/td><td colspan=\"3\">10 秒，低于该间隔的采集请求会被拒绝<\/td><\/tr>\r\n          <tr><td>超出配额<\/td><td colspan=\"3\">按 ¥0.35/GB 继续计费，不会停止服务<\/td><\/tr>\r\n        <\/table>\r\n        <p>用量在控制台「用量」页实时更新（每小时同步一次），达到 80% 额度时邮件提醒，并可设置月度预算上限。<\/p>\r\n\r\n        <h2 id=\"sdks\">10. SDK 语言支持<\/h2>\r\n        <table class=\"spec-table mt-24\">\r\n          <tr><th>语言<\/th><th>安装包<\/th><th>最低版本<\/th><th>支持能力<\/th><\/tr>\r\n          <tr><td>Java<\/td><td><code>com.guanlan:sdk<\/code><\/td><td>2.0<\/td><td>指标 / 日志 / 链路<\/td><\/tr>\r\n          <tr><td>Go<\/td><td><code>github.com/guanlan/sdk-go<\/code><\/td><td>v2.0.0<\/td><td>指标 / 日志 / 链路<\/td><\/tr>\r\n          <tr><td>Python<\/td><td><code>guanlan-sdk<\/code><\/td><td>2.0<\/td><td>指标 / 日志 / 链路<\/td><\/tr>\r\n          <tr><td>Node.js<\/td><td><code>@guanlan/sdk<\/code><\/td><td>2.0<\/td><td>指标 / 日志<\/td><\/tr>\r\n          <tr><td>Rust<\/td><td><code>guanlan-sdk<\/code><\/td><td>2.0<\/td><td>指标<\/td><\/tr>\r\n          <tr><td>任意语言<\/td><td>OpenTelemetry Collector / OTLP HTTP<\/td><td>—<\/td><td>指标 / 日志 / 链路<\/td><\/tr>\r\n        <\/table>\r\n        <div class=\"doc-note\">没有合适的语言时，直接用 OTLP HTTP 推送即可，无需等待官方 SDK。接入端点见<a href=\"#prep\">接入前准备<\/a>。<\/div>\r\n\r\n        <h2 id=\"concepts\">11. 核心概念<\/h2>\r\n        <ul>\r\n          <li><b>项目（Project）<\/b>：资源与权限的顶层边界，通常对应一个团队或一个业务线。<\/li>\r\n          <li><b>服务（Service）<\/b>：数据归属的最小单元，建议与部署单元一一对应。<\/li>\r\n          <li><b>仪表盘（Dashboard）<\/b>：图表的集合，支持变量模板与下钻联动。<\/li>\r\n          <li><b>事件（Event）<\/b>：一次告警的完整生命周期，包含聚合后的相关信号。<\/li>\r\n        <\/ul>\r\n\r\n        <h2 id=\"next\">12. 下一步<\/h2>\r\n        <ul>\r\n          <li>接入 <a href=\"products.html#radar\">观澜雷达<\/a>，为关键指标配置第一条告警；<\/li>\r\n          <li>已有 Prometheus / Grafana？从<a href=\"products.html#migrate\">迁移指南<\/a>开始，多数团队两周内完成；<\/li>\r\n          <li>遇到问题？<a href=\"help.html\">帮助中心<\/a>或提交工单，工作日 2 小时内响应。<\/li>\r\n        <\/ul>\r\n      <\/article>\r\n    <\/div>\r\n  <\/div>\r\n<\/main>\r\n\r\n<footer class=\"site-footer\">\r\n  <div class=\"container\">\r\n    <div class=\"foot-grid\">\r\n      <div class=\"foot-brand\">\r\n        <a class=\"brand\" href=\"index.html\">\r\n          <svg class=\"logo\" viewBox=\"0 0 32 32\" aria-hidden=\"true\"><rect width=\"32\" height=\"32\" rx=\"8\" fill=\"url(#glg)\"/><path d=\"M7 19.5c2.6 0 3.2-3.5 5.7-3.5 2.4 0 3 3.5 5.6 3.5 2.5 0 3.2-3.5 5.7-3.5\" stroke=\"#fff\" stroke-width=\"2.2\" fill=\"none\" stroke-linecap=\"round\"/><\/svg>\r\n          观澜数据\r\n        <\/a>\r\n        <p>实时数据采集与可观测性平台，服务 4,000+ 工程团队。<\/p>\r\n        <span class=\"foot-status\"><span class=\"dot\"><\/span>所有系统正常运行<\/span>\r\n      <\/div>\r\n      <div class=\"foot-col\">\r\n        <h4>产品<\/h4>\r\n        <a href=\"products.html#ingest\">观澜采集<\/a>\r\n        <a href=\"products.html#insight\">观澜洞察<\/a>\r\n        <a href=\"products.html#radar\">观澜雷达<\/a>\r\n        <a href=\"pricing.html\">定价<\/a>\r\n      <\/div>\r\n      <div class=\"foot-col\">\r\n        <h4>资源<\/h4>\r\n        <a href=\"docs.html\">开发文档<\/a>\r\n        <a href=\"docs.html#api\">API 参考<\/a>\r\n        <a href=\"help.html\">帮助中心<\/a>\r\n        <a href=\"status.html\">服务状态<\/a>\r\n      <\/div>\r\n      <div class=\"foot-col\">\r\n        <h4>公司<\/h4>\r\n        <a href=\"about.html\">关于我们<\/a>\r\n        <a href=\"about.html#milestones\">发展历程<\/a>\r\n        <a href=\"about.html#contact\">联系我们<\/a>\r\n      <\/div>\r\n      <div class=\"foot-col\">\r\n        <h4>法律<\/h4>\r\n        <a href=\"privacy.html\">隐私政策<\/a>\r\n        <a href=\"terms.html\">服务条款<\/a>\r\n      <\/div>\r\n    <\/div>\r\n    <div class=\"foot-bottom\">\r\n      <span>&copy; 2026 观澜数据（上海）科技有限公司<\/span>\r\n      <span>沪ICP备2026104377号-1<\/span>\r\n    <\/div>\r\n  <\/div>\r\n<\/footer>\r\n\r\n<\/div>\r\n<script>\r\n(function(){\r\n  var t=document.getElementById('menuToggle'),m=document.getElementById('menu');\r\n  if(!t||!m)return;\r\n  t.addEventListener('click',function(){m.classList.toggle('open');t.classList.toggle('open');});\r\n})();\r\n<\/script>\r\n<\/body>\r\n<\/html>\r\n","/help.html":"<!DOCTYPE html>\r\n<html lang=\"zh-CN\">\r\n<head>\r\n<meta charset=\"UTF-8\">\r\n<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">\r\n<meta name=\"description\" content=\"观澜数据帮助中心：快速开始、账户与计费、API 与集成、故障排查等常见问题解答。\">\r\n<title>帮助中心 - 观澜数据<\/title>\r\n<link rel=\"icon\" href=\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230d7a6f'/%3E%3Cpath d='M7 19c2.6 0 3.2-3 5.7-3 2.4 0 3 3 5.6 3 2.5 0 3.2-3 5.7-3' stroke='white' stroke-width='2.4' fill='none' stroke-linecap='round'/%3E%3C/svg%3E\">\r\n<link rel=\"stylesheet\" href=\"css/style.css\">\r\n<\/head>\r\n<body>\r\n<div class=\"page\">\r\n\r\n<header class=\"site-header\">\r\n  <div class=\"container nav-wrap\">\r\n    <a class=\"brand\" href=\"index.html\">\r\n      <svg class=\"logo\" viewBox=\"0 0 32 32\" aria-hidden=\"true\">\r\n        <defs><linearGradient id=\"glg\" x1=\"0\" y1=\"0\" x2=\"1\" y2=\"1\"><stop offset=\"0\" stop-color=\"#0d9488\"/><stop offset=\"1\" stop-color=\"#0e7490\"/><\/linearGradient><\/defs>\r\n        <rect width=\"32\" height=\"32\" rx=\"8\" fill=\"url(#glg)\"/>\r\n        <path d=\"M7 19.5c2.6 0 3.2-3.5 5.7-3.5 2.4 0 3 3.5 5.6 3.5 2.5 0 3.2-3.5 5.7-3.5\" stroke=\"#fff\" stroke-width=\"2.2\" fill=\"none\" stroke-linecap=\"round\"/>\r\n        <path d=\"M7 13.5c2.6 0 3.2-3 5.7-3 2.4 0 3 3 5.6 3 2.5 0 3.2-3 5.7-3\" stroke=\"rgba(255,255,255,.55)\" stroke-width=\"2.2\" fill=\"none\" stroke-linecap=\"round\"/>\r\n      <\/svg>\r\n      观澜数据\r\n    <\/a>\r\n    <nav>\r\n      <ul class=\"menu\" id=\"menu\">\r\n        <li><a href=\"index.html\">首页<\/a><\/li>\r\n        <li><a href=\"products.html\">产品<\/a><\/li>\r\n        <li><a href=\"docs.html\">文档<\/a><\/li>\r\n        <li><a href=\"pricing.html\">定价<\/a><\/li>\r\n        <li><a href=\"about.html\">关于我们<\/a><\/li>\r\n      <\/ul>\r\n    <\/nav>\r\n    <div class=\"nav-actions\">\r\n      <a class=\"btn btn-ghost btn-sm\" href=\"help.html\">帮助中心<\/a>\r\n      <a class=\"btn btn-primary btn-sm\" href=\"pricing.html\">免费开始<\/a>\r\n      <button class=\"menu-toggle\" id=\"menuToggle\" aria-label=\"打开菜单\">\r\n        <svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\"><path d=\"M4 7h16M4 12h16M4 17h16\"/><\/svg>\r\n      <\/button>\r\n    <\/div>\r\n  <\/div>\r\n<\/header>\r\n\r\n<main class=\"section\" style=\"padding-top:48px\">\r\n  <div class=\"container\">\r\n    <div class=\"section-head\" style=\"margin-bottom:32px\">\r\n      <span class=\"eyebrow\">Help Center<\/span>\r\n      <h2>帮助中心<\/h2>\r\n      <p>搜索问题，或浏览下方分类。没有找到答案？提交工单，工作日 2 小时内响应。<\/p>\r\n    <\/div>\r\n\r\n    <div class=\"help-search\">\r\n      <svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><circle cx=\"11\" cy=\"11\" r=\"7\"/><path d=\"M21 21l-4.35-4.35\"/><\/svg>\r\n      <input type=\"search\" id=\"helpSearch\" placeholder=\"搜索问题，例如：如何接入 Kafka、API Key 轮换…\">\r\n    <\/div>\r\n\r\n    <!-- ═══ 分类 ═══ -->\r\n    <div class=\"grid grid-3\" id=\"helpCats\">\r\n      <a class=\"card\" href=\"docs.html#quickstart\" style=\"text-decoration:none;color:inherit\">\r\n        <div class=\"icon\"><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M13 2L3 14h9l-1 8 10-12h-9l1-8z\"/><\/svg><\/div>\r\n        <h3>快速开始<\/h3>\r\n        <p>安装 SDK、初始化客户端、上报第一个指标的完整指引。<\/p>\r\n      <\/a>\r\n<a class=\"card\" href=\"pricing.html#compare\" style=\"text-decoration:none;color:inherit\">\r\n          <div class=\"icon\"><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 2v20M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6\"/><\/svg><\/div>\r\n          <h3>账户与计费<\/h3>\r\n          <p>版本能力对照、额度查询、发票开具与升降级规则。<\/p>\r\n        <\/a>\r\n      <a class=\"card\" href=\"docs.html#api\" style=\"text-decoration:none;color:inherit\">\r\n        <div class=\"icon\"><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M16 18l6-6-6-6M8 6l-6 6 6 6\"/><\/svg><\/div>\r\n        <h3>API 与集成<\/h3>\r\n        <p>REST API 参考、Webhook 配置、与现有工具链集成。<\/p>\r\n      <\/a>\r\n      <a class=\"card\" href=\"products.html#ingest\" style=\"text-decoration:none;color:inherit\">\r\n        <div class=\"icon\"><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><ellipse cx=\"12\" cy=\"5\" rx=\"8\" ry=\"3\"/><path d=\"M4 5v14c0 1.66 3.58 3 8 3s8-1.34 8-3V5\"/><path d=\"M4 12c0 1.66 3.58 3 8 3s8-1.34 8-3\"/><\/svg><\/div>\r\n        <h3>数据接入<\/h3>\r\n        <p>Kafka、OTLP、Fluent Bit 等接入方式与管道配置。<\/p>\r\n      <\/a>\r\n      <a class=\"card\" href=\"status.html\" style=\"text-decoration:none;color:inherit\">\r\n        <div class=\"icon\"><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 7v5l3.5 2\"/><\/svg><\/div>\r\n        <h3>故障排查<\/h3>\r\n        <p>数据延迟、查询超时、告警未触发等问题的定位手册。<\/p>\r\n      <\/a>\r\n      <a class=\"card\" href=\"privacy.html\" style=\"text-decoration:none;color:inherit\">\r\n        <div class=\"icon\"><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 22s8-3.6 8-10V5l-8-3-8 3v7c0 6.4 8 10 8 10z\"/><path d=\"M9 11.5l2 2 4-4.5\"/><\/svg><\/div>\r\n        <h3>安全与合规<\/h3>\r\n        <p>加密机制、访问控制、审计报告与合规认证说明。<\/p>\r\n      <\/a>\r\n    <\/div>\r\n\r\n    <!-- ═══ 接入环境要求 ═══ -->\r\n    <div class=\"section-head\" style=\"margin-top:64px;margin-bottom:24px\">\r\n      <span class=\"eyebrow\">环境要求<\/span>\r\n      <h2>接入前请确认<\/h2>\r\n      <p>以下是采集 Agent 的最低运行环境。不满足时可改用 OTLP HTTP，由应用直接上报。<\/p>\r\n    <\/div>\r\n    <table class=\"spec-table\">\r\n      <tr><th>项目<\/th><th>最低要求<\/th><th>说明<\/th><\/tr>\r\n      <tr><td>操作系统<\/td><td>Linux（x86_64 / arm64）、Windows、macOS<\/td><td>提供 deb / rpm 与一键安装脚本<\/td><\/tr>\r\n      <tr><td>内存占用<\/td><td>512 MB<\/td><td>空闲环境下实际约 180 MB<\/td><\/tr>\r\n      <tr><td>磁盘占用<\/td><td>200 MB<\/td><td>含本地缓存，默认上限 1 GB<\/td><\/tr>\r\n      <tr><td>Kubernetes<\/td><td>1.19 及以上<\/td><td>以 DaemonSet 部署，自动感知节点标签<\/td><\/tr>\r\n      <tr><td>出网方向<\/td><td>ingest.guanlan-data.com:443<\/td><td>仅需出站，无需开放任何入站端口<\/td><\/tr>\r\n      <tr><td>最小采样间隔<\/td><td>10 秒<\/td><td>低于该间隔的采集请求会被拒绝<\/td><\/tr>\r\n    <\/table>\r\n\r\n    <!-- ═══ FAQ ═══ -->\r\n    <div class=\"section-head\" style=\"margin-top:64px;margin-bottom:24px\">\r\n      <span class=\"eyebrow\">FAQ<\/span>\r\n      <h2>常见问题<\/h2>\r\n    <\/div>\r\n    <div class=\"faq\" id=\"faqList\">\r\n      <details>\r\n        <summary>SDK 上报失败或数据延迟，如何排查？<\/summary>\r\n        <div class=\"a\">依次检查：1) API Key 是否有效且有配额；2) 网络能否访问 <code>api.guanlan-data.com<\/code>；3) SDK 版本是否 ≥ 2.0；4) 在控制台「管道监控」查看采集延迟与丢弃率。仍无法解决请提交工单并附上 SDK 调试日志。<\/div>\r\n      <\/details>\r\n      <details>\r\n        <summary>API Key 泄露了怎么办？<\/summary>\r\n        <div class=\"a\">立即在控制台「设置 - 密钥管理」中轮换该 Key。轮换后旧 Key 立即失效，建议同时开启双因素认证，并将 Key 纳入密钥管理系统，不要提交到代码仓库。<\/div>\r\n      <\/details>\r\n      <details>\r\n        <summary>免费版可以升级到专业版吗？数据会保留吗？<\/summary>\r\n        <div class=\"a\">可以，升级即时生效，按日折算差价。升级后数据保留期从 7 天延长至 90 天，升级前已过保留期的数据无法恢复，其余数据完整保留。<\/div>\r\n      <\/details>\r\n      <details>\r\n        <summary>支持哪些告警通知渠道？<\/summary>\r\n        <div class=\"a\">邮件、短信、电话、Webhook、企业微信、钉钉与飞书。专业版及以上可用全部渠道；免费版支持邮件与 Webhook。<\/div>\r\n      <\/details>\r\n      <details>\r\n        <summary>如何导出我的数据？<\/summary>\r\n        <div class=\"a\">控制台「设置 - 数据导出」支持按时间范围导出为 JSON/CSV；也可通过 <code>/v2/logs/search<\/code> 等 API 编程导出。企业版支持导出至你自己的对象存储。<\/div>\r\n      <\/details>\r\n      <details>\r\n        <summary>删除账户后数据会被彻底清除吗？<\/summary>\r\n        <div class=\"a\">会。删除账户后进入 30 天冷静期，期间可撤销删除；冷静期后所有数据（含备份）彻底清除，法律要求留存的交易记录除外。<\/div>\r\n      <\/details>\r\n      <details>\r\n        <summary>免费版具体有哪些限制？<\/summary>\r\n        <div class=\"a\">每月 5 GB 摄入额度、7 天数据保留、1 个项目与 3 个仪表盘；告警仅支持邮件与 Webhook 两个渠道，API 为只读查询，不支持数据导出。额度用尽后按 ¥0.35/GB 继续计费，服务不会中断。<\/div>\r\n      <\/details>\r\n      <details>\r\n        <summary>支持哪些语言？没有官方 SDK 怎么办？<\/summary>\r\n        <div class=\"a\">官方 SDK 覆盖 Java、Go、Python、Node.js 与 Rust，均要求 2.0 及以上版本。其他语言或无法引入依赖的环境，可直接用 OTLP HTTP 推送指标、日志与链路，接入端点见<a href=\"docs.html#prep\">文档的接入前准备<\/a>。<\/div>\r\n      <\/details>\r\n      <details>\r\n        <summary>从 Prometheus / Grafana 迁移要多久？会有停机窗口吗？<\/summary>\r\n        <div class=\"a\">没有停机窗口。Prometheus 直接 <code>remote_write<\/code> 即可接入，Grafana 面板与告警规则支持批量导入，PromQL 兼容、表达式无需改写。建议并行双写 1 - 2 周比对结果后再下线旧系统，详见<a href=\"products.html#migrate\">迁移指南<\/a>。<\/div>\r\n      <\/details>\r\n      <details>\r\n        <summary>支持私有化部署吗？数据会出域吗？<\/summary>\r\n        <div class=\"a\">企业版支持专有云与混合云部署，整套平台可运行在你自己的 VPC 或机房，数据完全不出域，同时保留云端版本的全套能力与升级通道。部署形态与交付周期详见<a href=\"products.html\">产品页<\/a>或联系商务。<\/div>\r\n      <\/details>\r\n      <details>\r\n        <summary>我的数据会被用于模型训练或对外提供吗？<\/summary>\r\n        <div class=\"a\">不会。客户数据仅用于向你提供服务：不出售、不用于模型训练、不向第三方提供。我们仅在运维必需范围内处理数据（如故障排查），处理记录可在审计日志中查看。详见<a href=\"privacy.html\">隐私政策<\/a>。<\/div>\r\n      <\/details>\r\n      <details>\r\n        <summary>团队协作怎么管理权限？<\/summary>\r\n        <div class=\"a\">专业版起支持多成员与项目级 RBAC，可按角色分配查看、编辑与配置告警的权限；企业版在此基础上提供 SSO 单点登录、SCIM 自动开通与离职回收，以及更细粒度的标签级权限。<\/div>\r\n      <\/details>\r\n    <\/div>\r\n\r\n    <!-- ═══ 联系支持 ═══ -->\r\n    <div class=\"cta-band mt-40\">\r\n      <h2>没有找到答案？<\/h2>\r\n      <p>提交工单或发送邮件，工作日 2 小时内响应；企业版客户 7×24 小时专属支持。<\/p>\r\n      <div class=\"hero-cta\">\r\n        <a class=\"btn btn-white btn-lg\" href=\"about.html#contact\">提交工单<\/a>\r\n        <a class=\"btn btn-outline-white btn-lg\" href=\"mailto:support@guanlan-data.com\">support@guanlan-data.com<\/a>\r\n      <\/div>\r\n    <\/div>\r\n  <\/div>\r\n<\/main>\r\n\r\n<footer class=\"site-footer\">\r\n  <div class=\"container\">\r\n    <div class=\"foot-grid\">\r\n      <div class=\"foot-brand\">\r\n        <a class=\"brand\" href=\"index.html\">\r\n          <svg class=\"logo\" viewBox=\"0 0 32 32\" aria-hidden=\"true\"><rect width=\"32\" height=\"32\" rx=\"8\" fill=\"url(#glg)\"/><path d=\"M7 19.5c2.6 0 3.2-3.5 5.7-3.5 2.4 0 3 3.5 5.6 3.5 2.5 0 3.2-3.5 5.7-3.5\" stroke=\"#fff\" stroke-width=\"2.2\" fill=\"none\" stroke-linecap=\"round\"/><\/svg>\r\n          观澜数据\r\n        <\/a>\r\n        <p>实时数据采集与可观测性平台，服务 4,000+ 工程团队。<\/p>\r\n        <span class=\"foot-status\"><span class=\"dot\"><\/span>所有系统正常运行<\/span>\r\n      <\/div>\r\n      <div class=\"foot-col\">\r\n        <h4>产品<\/h4>\r\n        <a href=\"products.html#ingest\">观澜采集<\/a>\r\n        <a href=\"products.html#insight\">观澜洞察<\/a>\r\n        <a href=\"products.html#radar\">观澜雷达<\/a>\r\n        <a href=\"pricing.html\">定价<\/a>\r\n      <\/div>\r\n      <div class=\"foot-col\">\r\n        <h4>资源<\/h4>\r\n        <a href=\"docs.html\">开发文档<\/a>\r\n        <a href=\"docs.html#api\">API 参考<\/a>\r\n        <a href=\"help.html\">帮助中心<\/a>\r\n        <a href=\"status.html\">服务状态<\/a>\r\n      <\/div>\r\n      <div class=\"foot-col\">\r\n        <h4>公司<\/h4>\r\n        <a href=\"about.html\">关于我们<\/a>\r\n        <a href=\"about.html#milestones\">发展历程<\/a>\r\n        <a href=\"about.html#contact\">联系我们<\/a>\r\n      <\/div>\r\n      <div class=\"foot-col\">\r\n        <h4>法律<\/h4>\r\n        <a href=\"privacy.html\">隐私政策<\/a>\r\n        <a href=\"terms.html\">服务条款<\/a>\r\n      <\/div>\r\n    <\/div>\r\n    <div class=\"foot-bottom\">\r\n      <span>&copy; 2026 观澜数据（上海）科技有限公司<\/span>\r\n      <span>沪ICP备2026104377号-1<\/span>\r\n    <\/div>\r\n  <\/div>\r\n<\/footer>\r\n\r\n<\/div>\r\n<script>\r\n(function(){\r\n  var t=document.getElementById('menuToggle'),m=document.getElementById('menu');\r\n  if(!t||!m)return;\r\n  t.addEventListener('click',function(){m.classList.toggle('open');t.classList.toggle('open');});\r\n})();\r\n\r\n/* FAQ 搜索过滤 */\r\n(function(){\r\n  var input=document.getElementById('helpSearch');\r\n  var items=document.querySelectorAll('#faqList details');\r\n  if(!input)return;\r\n  input.addEventListener('input',function(){\r\n    var q=input.value.trim().toLowerCase();\r\n    items.forEach(function(d){\r\n      var txt=d.textContent.toLowerCase();\r\n      d.style.display=(!q||txt.indexOf(q)>-1)?'':'none';\r\n    });\r\n  });\r\n})();\r\n<\/script>\r\n<\/body>\r\n<\/html>\r\n","/index.html":"<!DOCTYPE html>\r\n<html lang=\"zh-CN\">\r\n<head>\r\n<meta charset=\"UTF-8\">\r\n<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">\r\n<meta name=\"description\" content=\"观澜数据 - 实时数据采集与可观测性平台。指标、日志、链路追踪一体化，从数据接入到告警响应，全链路闭环只需一个平台。\">\r\n<title>观澜数据 - 实时数据采集与可观测性平台<\/title>\r\n<link rel=\"icon\" href=\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230d7a6f'/%3E%3Cpath d='M7 19c2.6 0 3.2-3 5.7-3 2.4 0 3 3 5.6 3 2.5 0 3.2-3 5.7-3' stroke='white' stroke-width='2.4' fill='none' stroke-linecap='round'/%3E%3C/svg%3E\">\r\n<link rel=\"stylesheet\" href=\"css/style.css\">\r\n<\/head>\r\n<body>\r\n<div class=\"page\">\r\n\r\n<!-- ═══ 顶部导航 ═══ -->\r\n<header class=\"site-header\">\r\n  <div class=\"container nav-wrap\">\r\n    <a class=\"brand\" href=\"index.html\">\r\n      <svg class=\"logo\" viewBox=\"0 0 32 32\" aria-hidden=\"true\">\r\n        <defs><linearGradient id=\"glg\" x1=\"0\" y1=\"0\" x2=\"1\" y2=\"1\"><stop offset=\"0\" stop-color=\"#0d9488\"/><stop offset=\"1\" stop-color=\"#0e7490\"/><\/linearGradient><\/defs>\r\n        <rect width=\"32\" height=\"32\" rx=\"8\" fill=\"url(#glg)\"/>\r\n        <path d=\"M7 19.5c2.6 0 3.2-3.5 5.7-3.5 2.4 0 3 3.5 5.6 3.5 2.5 0 3.2-3.5 5.7-3.5\" stroke=\"#fff\" stroke-width=\"2.2\" fill=\"none\" stroke-linecap=\"round\"/>\r\n        <path d=\"M7 13.5c2.6 0 3.2-3 5.7-3 2.4 0 3 3 5.6 3 2.5 0 3.2-3 5.7-3\" stroke=\"rgba(255,255,255,.55)\" stroke-width=\"2.2\" fill=\"none\" stroke-linecap=\"round\"/>\r\n      <\/svg>\r\n      观澜数据\r\n    <\/a>\r\n    <nav>\r\n      <ul class=\"menu\" id=\"menu\">\r\n        <li><a href=\"index.html\" class=\"active\">首页<\/a><\/li>\r\n        <li><a href=\"products.html\">产品<\/a><\/li>\r\n        <li><a href=\"docs.html\">文档<\/a><\/li>\r\n        <li><a href=\"pricing.html\">定价<\/a><\/li>\r\n        <li><a href=\"about.html\">关于我们<\/a><\/li>\r\n      <\/ul>\r\n    <\/nav>\r\n    <div class=\"nav-actions\">\r\n      <a class=\"btn btn-ghost btn-sm\" href=\"help.html\">帮助中心<\/a>\r\n      <a class=\"btn btn-primary btn-sm\" href=\"pricing.html\">免费开始<\/a>\r\n      <button class=\"menu-toggle\" id=\"menuToggle\" aria-label=\"打开菜单\">\r\n        <svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\"><path d=\"M4 7h16M4 12h16M4 17h16\"/><\/svg>\r\n      <\/button>\r\n    <\/div>\r\n  <\/div>\r\n<\/header>\r\n\r\n<main>\r\n  <!-- ═══ Hero ═══ -->\r\n  <section class=\"hero\">\r\n    <div class=\"container\">\r\n      <div class=\"badge-row\">\r\n        <span class=\"pill\"><span class=\"dot\"><\/span>平台 v2.4 已发布 · 新增异常检测告警<\/span>\r\n        <span class=\"pill\">通过信息安全等级保护三级认证<\/span>\r\n      <\/div>\r\n      <h1>让每一条数据，<em>都被人看见<\/em><\/h1>\r\n      <p class=\"lead\">观澜数据是面向现代工程团队的实时数据采集与可观测性平台。指标、日志、链路追踪一体化，从数据接入到告警响应，全链路闭环只需一个平台。<\/p>\r\n      <div class=\"hero-cta\">\r\n        <a class=\"btn btn-primary btn-lg\" href=\"pricing.html\">免费开始\r\n          <svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M5 12h14M13 6l6 6-6 6\"/><\/svg>\r\n        <\/a>\r\n        <a class=\"btn btn-ghost btn-lg\" href=\"docs.html\">查看文档<\/a>\r\n      <\/div>\r\n    <\/div>\r\n  <\/section>\r\n\r\n  <!-- ═══ 数据条 ═══ -->\r\n  <section class=\"stats\">\r\n    <div class=\"container\">\r\n      <div class=\"stats-grid\">\r\n        <div class=\"stat\"><b>99.99%<\/b><span>服务可用性 SLA<\/span><\/div>\r\n        <div class=\"stat\"><b>12ms<\/b><span>查询 P95 延迟<\/span><\/div>\r\n        <div class=\"stat\"><b>8.2B<\/b><span>日均处理事件<\/span><\/div>\r\n        <div class=\"stat\"><b>4,000+<\/b><span>接入团队<\/span><\/div>\r\n      <\/div>\r\n    <\/div>\r\n  <\/section>\r\n\r\n  <!-- ═══ 场景痛点对照 ═══ -->\r\n  <section class=\"section\">\r\n    <div class=\"container\">\r\n      <div class=\"section-head\">\r\n        <span class=\"eyebrow\">你可能正在经历<\/span>\r\n        <h2>监控出问题的那些时刻<\/h2>\r\n        <p>值得讨论的不是「要不要监控」，而是「出事那晚，能不能在几分钟内找到原因」。这是观测系统唯一需要回答的问题。<\/p>\r\n      <\/div>\r\n      <div class=\"pain-grid\">\r\n        <div class=\"pain-item pain-old\">\r\n          <span class=\"pain-tag\">以前的做法<\/span>\r\n          <h3>告警响了，但不知道响在哪<\/h3>\r\n          <p>监控、日志、链路分散在三套系统。告警只告诉你「CPU 偏高」，值班同学要在四个标签页之间手工拼接同一条时间线，才能开始排查。<\/p>\r\n        <\/div>\r\n        <div class=\"pain-item pain-new\">\r\n          <span class=\"pain-tag\">用观澜<\/span>\r\n          <h3>告警直接指向那条出错的请求<\/h3>\r\n          <p>相关信号被收敛成一条可行动的事件，点击即展开关联日志与调用链拓扑，<b>从通知到定位平均 90 秒<\/b>，全程不跳出平台。<\/p>\r\n        <\/div>\r\n        <div class=\"pain-item pain-old\">\r\n          <span class=\"pain-tag\">以前的做法<\/span>\r\n          <h3>数据量涨上来就要重做架构<\/h3>\r\n          <p>标签基数一高、日志量一涨，就要重新分片、调保留策略、改写入层。每次扩容都是一次工程。<\/p>\r\n        <\/div>\r\n        <div class=\"pain-item pain-new\">\r\n          <span class=\"pain-tag\">用观澜<\/span>\r\n          <h3>按摄入量付费，容量自动伸缩<\/h3>\r\n          <p>列式存储配合自动降采样，热数据 P95 查询 <b>12ms<\/b>；写入节点水平扩展，无需分片规划，也无需为闲置容量付费。<\/p>\r\n        <\/div>\r\n        <div class=\"pain-item pain-old\">\r\n          <span class=\"pain-tag\">以前的做法<\/span>\r\n          <h3>告警太多，最后干脆静音<\/h3>\r\n          <p>三个系统各配一套规则，同一次故障收到十几条重复告警。值班同学关掉通知，真正的故障也一起被关掉了。<\/p>\r\n        <\/div>\r\n        <div class=\"pain-item pain-new\">\r\n          <span class=\"pain-tag\">用观澜<\/span>\r\n          <h3>一次故障，一条通知<\/h3>\r\n          <p>异常检测自动生成动态阈值，跨指标告警自动聚合。<b>通知量下降约 70%<\/b>，而真正需要处理的事件一条不落。<\/p>\r\n        <\/div>\r\n        <div class=\"pain-item pain-old\">\r\n          <span class=\"pain-tag\">以前的做法<\/span>\r\n          <h3>新人上手要一周<\/h3>\r\n          <p>三套系统的账号、权限、查询语言各不相同，交接一次观测系统的用法，往往比交接业务代码还久。<\/p>\r\n        <\/div>\r\n        <div class=\"pain-item pain-new\">\r\n          <span class=\"pain-tag\">用观澜<\/span>\r\n          <h3>一套查询语言，一份权限<\/h3>\r\n          <p>PromQL 兼容的查询语义贯穿指标、日志与链路，项目级 RBAC 覆盖全部数据。<b>新人第一天就能独立排查<\/b>。<\/p>\r\n        <\/div>\r\n      <\/div>\r\n    <\/div>\r\n  <\/section>\r\n\r\n  <!-- ═══ 核心能力 ═══ -->\r\n  <section class=\"section\">\r\n    <div class=\"container\">\r\n      <div class=\"section-head\">\r\n        <span class=\"eyebrow\">核心能力<\/span>\r\n        <h2>一个平台，覆盖观测全场景<\/h2>\r\n        <p>从采集、存储、查询到告警，每个环节都为大规模实时场景设计。<\/p>\r\n      <\/div>\r\n      <div class=\"grid grid-3\">\r\n        <div class=\"card\">\r\n          <div class=\"icon\"><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M13 2L3 14h9l-1 8 10-12h-9l1-8z\"/><\/svg><\/div>\r\n          <h3>实时数据采集<\/h3>\r\n          <p>毫秒级数据摄入，支持 SDK、Agent、Kafka、HTTP 多种接入方式，自动水平扩展，无需预置容量。<\/p>\r\n        <\/div>\r\n        <div class=\"card\">\r\n          <div class=\"icon\"><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 20V11M10 20V4M16 20v-6M21 20H3\"/><\/svg><\/div>\r\n          <h3>指标监控<\/h3>\r\n          <p>高基数指标存储，PromQL 兼容查询语言，自定义仪表盘与多维度下钻分析。<\/p>\r\n        <\/div>\r\n        <div class=\"card\">\r\n          <div class=\"icon\"><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><circle cx=\"11\" cy=\"11\" r=\"7\"/><path d=\"M21 21l-4.35-4.35\"/><\/svg><\/div>\r\n          <h3>日志检索<\/h3>\r\n          <p>全文检索与结构化解析，百亿级日志秒级定位，采集管道状态实时可观测。<\/p>\r\n        <\/div>\r\n        <div class=\"card\">\r\n          <div class=\"icon\"><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M22 12h-4l-3 9L9 3l-3 9H2\"/><\/svg><\/div>\r\n          <h3>链路追踪<\/h3>\r\n          <p>分布式追踪与服务依赖拓扑自动绘制，跨服务性能瓶颈一眼定位。<\/p>\r\n        <\/div>\r\n        <div class=\"card\">\r\n          <div class=\"icon\"><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9\"/><path d=\"M13.7 21a2 2 0 01-3.4 0\"/><\/svg><\/div>\r\n          <h3>智能告警<\/h3>\r\n          <p>多通道通知与告警收敛，支持基于异常检测的动态阈值，告别阈值疲劳。<\/p>\r\n        <\/div>\r\n        <div class=\"card\">\r\n          <div class=\"icon\"><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M16 18l6-6-6-6M8 6l-6 6 6 6\"/><\/svg><\/div>\r\n          <h3>开放 API<\/h3>\r\n          <p>完整的 REST 与 GraphQL API，平台所有能力均可编程接入，融入你的现有工作流。<\/p>\r\n        <\/div>\r\n      <\/div>\r\n    <\/div>\r\n  <\/section>\r\n\r\n  <!-- ═══ 为什么是一个平台 ═══ -->\r\n  <section class=\"section section-soft\">\r\n    <div class=\"container\">\r\n      <div class=\"section-head\">\r\n        <span class=\"eyebrow\">为什么是一个平台<\/span>\r\n        <h2>不是又一套需要运维的系统<\/h2>\r\n        <p>很多团队的第一反应是「我们自己搭一套就行」。搭起来容易，让它在三年后依然可信，难。<\/p>\r\n      <\/div>\r\n      <div class=\"grid grid-3\">\r\n        <div class=\"card\">\r\n          <div class=\"icon\"><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M10 13a5 5 0 007.5.5l3-3a5 5 0 00-7-7l-1.7 1.7\"/><path d=\"M14 11a5 5 0 00-7.5-.5l-3 3a5 5 0 007 7l1.7-1.7\"/><\/svg><\/div>\r\n          <h3>一套语义<\/h3>\r\n          <p>指标、日志、链路共享同一套标签体系与查询语言。排障时不必在三个系统之间对齐时间戳、维度和采样口径。<\/p>\r\n        <\/div>\r\n        <div class=\"card\">\r\n          <div class=\"icon\"><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><rect x=\"3\" y=\"11\" width=\"18\" height=\"11\" rx=\"2\"/><path d=\"M7 11V7a5 5 0 0110 0v4\"/><\/svg><\/div>\r\n          <h3>一份权限与一份账单<\/h3>\r\n          <p>项目级 RBAC 覆盖全部数据，按摄入量统一计费。没有跨系统对账，也不用为峰值容量常年付费。<\/p>\r\n        <\/div>\r\n        <div class=\"card\">\r\n          <div class=\"icon\"><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9\"/><path d=\"M13.7 21a2 2 0 01-3.4 0\"/><\/svg><\/div>\r\n          <h3>一份值班上下文<\/h3>\r\n          <p>每条告警自带同一次故障的日志、调用链与近期变更，交接班时不必复述三套系统的状态。<\/p>\r\n        <\/div>\r\n      <\/div>\r\n      <div class=\"text-center mt-40\">\r\n        <a class=\"btn btn-ghost btn-lg\" href=\"products.html#compare\">查看与自建方案的完整对比<\/a>\r\n      <\/div>\r\n      <div class=\"logo-strip mt-40\">\r\n        <span class=\"lg\"><i><\/i>云梯科技<\/span>\r\n        <span class=\"lg\"><i><\/i>海序信息<\/span>\r\n        <span class=\"lg\"><i><\/i>星河智联<\/span>\r\n        <span class=\"lg\"><i><\/i>明谷医疗<\/span>\r\n        <span class=\"lg\"><i><\/i>恒晟制造<\/span>\r\n        <span class=\"lg\"><i><\/i>云脉出行<\/span>\r\n      <\/div>\r\n      <p class=\"text-center mt-24\" style=\"color:var(--faint);font-size:13px\">已有 4,000+ 团队接入；部分金融与政企客户因合规要求未公开名称<\/p>\r\n    <\/div>\r\n  <\/section>\r\n\r\n  <!-- ═══ 工作流 ═══ -->\r\n  <section class=\"section\">\r\n    <div class=\"container\">\r\n      <div class=\"section-head\">\r\n        <span class=\"eyebrow\">如何工作<\/span>\r\n        <h2>三步，让数据开始说话<\/h2>\r\n        <p>无需运维团队，无需预置基础设施。<\/p>\r\n      <\/div>\r\n      <div class=\"steps\">\r\n        <div class=\"step\">\r\n          <h3>接入数据<\/h3>\r\n          <p>安装 SDK 或配置 Agent，三行代码开始上报。支持 Kubernetes、主流消息队列与云厂商数据源。<\/p>\r\n        <\/div>\r\n        <div class=\"step\">\r\n          <h3>定义视图<\/h3>\r\n          <p>用仪表盘组织指标与日志，按团队、服务、环境维度切片，把关键信号放在同一块屏幕里。<\/p>\r\n        <\/div>\r\n        <div class=\"step\">\r\n          <h3>响应变化<\/h3>\r\n          <p>配置告警规则与通知渠道，异常发生时自动聚合相关信号，直达值班人，缩短平均恢复时间。<\/p>\r\n        <\/div>\r\n      <\/div>\r\n    <\/div>\r\n  <\/section>\r\n\r\n  <!-- ═══ 客户证言 ═══ -->\r\n  <section class=\"section\">\r\n    <div class=\"container\">\r\n      <div class=\"section-head\">\r\n        <span class=\"eyebrow\">客户怎么说<\/span>\r\n        <h2>观测做对之后的样子<\/h2>\r\n        <p>以下案例经客户授权披露，数据取自上线后前两个季度的统计。<\/p>\r\n      <\/div>\r\n      <div class=\"quotes\">\r\n        <div class=\"quote\">\r\n          <div class=\"quote-metric\">MTTR 46 分钟 → 17 分钟<\/div>\r\n          <div class=\"quote-text\">迁移前，一次支付超时要在 <b>Prometheus、Loki 和 Jaeger<\/b> 三个系统之间对齐时间戳，值班同学经常查到最后发现是同一次故障的三条告警。现在告警点开就带着上下文，交接班不再复述系统状态。<\/div>\r\n          <div class=\"quote-by\">\r\n            <div class=\"quote-avatar\">李<\/div>\r\n            <div>\r\n              <div class=\"quote-name\">李维<\/div>\r\n              <div class=\"quote-role\">云梯科技 · SRE 负责人<\/div>\r\n            <\/div>\r\n          <\/div>\r\n        <\/div>\r\n        <div class=\"quote\">\r\n          <div class=\"quote-metric\">替代 3 套采集器 · 运维人力减半<\/div>\r\n          <div class=\"quote-text\">等保与数据不出域是硬门槛，我们评估过五家方案。最终整套平台部署在自己的 VPC，<b>审计报告可以直接交给监管<\/b>，采集侧只保留一个 Agent，版本升级不再需要停机窗口。<\/div>\r\n          <div class=\"quote-by\">\r\n            <div class=\"quote-avatar\">陈<\/div>\r\n            <div>\r\n              <div class=\"quote-name\">陈昱<\/div>\r\n              <div class=\"quote-role\">海序信息 · 平台架构师<\/div>\r\n            <\/div>\r\n          <\/div>\r\n        <\/div>\r\n        <div class=\"quote\">\r\n          <div class=\"quote-metric\">60 台主机 · 监控月账单 ¥0<\/div>\r\n          <div class=\"quote-text\">公司 14 个人，运维由两名工程师兼职。免费版的额度足够覆盖全部业务指标，<b>过去一年两次线上故障都在 10 分钟内定位到原因<\/b>，值班不再是靠猜。<\/div>\r\n          <div class=\"quote-by\">\r\n            <div class=\"quote-avatar\">苏<\/div>\r\n            <div>\r\n              <div class=\"quote-name\">苏晓<\/div>\r\n              <div class=\"quote-role\">星河智联 · CTO<\/div>\r\n            <\/div>\r\n          <\/div>\r\n        <\/div>\r\n      <\/div>\r\n    <\/div>\r\n  <\/section>\r\n\r\n  <!-- ═══ CTA ═══ -->\r\n  <section class=\"section section-soft\">\r\n    <div class=\"container\">\r\n      <div class=\"cta-band\">\r\n        <h2>15 分钟完成第一次接入<\/h2>\r\n        <p>免费版包含 5GB 月度摄入额度与 7 天数据保留，无需信用卡。<\/p>\r\n        <div class=\"hero-cta\">\r\n          <a class=\"btn btn-white btn-lg\" href=\"pricing.html\">免费开始<\/a>\r\n          <a class=\"btn btn-outline-white btn-lg\" href=\"about.html#contact\">联系销售<\/a>\r\n        <\/div>\r\n      <\/div>\r\n    <\/div>\r\n  <\/section>\r\n<\/main>\r\n\r\n<!-- ═══ 页脚 ═══ -->\r\n<footer class=\"site-footer\">\r\n  <div class=\"container\">\r\n    <div class=\"foot-grid\">\r\n      <div class=\"foot-brand\">\r\n        <a class=\"brand\" href=\"index.html\">\r\n          <svg class=\"logo\" viewBox=\"0 0 32 32\" aria-hidden=\"true\"><rect width=\"32\" height=\"32\" rx=\"8\" fill=\"url(#glg)\"/><path d=\"M7 19.5c2.6 0 3.2-3.5 5.7-3.5 2.4 0 3 3.5 5.6 3.5 2.5 0 3.2-3.5 5.7-3.5\" stroke=\"#fff\" stroke-width=\"2.2\" fill=\"none\" stroke-linecap=\"round\"/><\/svg>\r\n          观澜数据\r\n        <\/a>\r\n        <p>实时数据采集与可观测性平台，服务 4,000+ 工程团队。<\/p>\r\n        <span class=\"foot-status\"><span class=\"dot\"><\/span>所有系统正常运行<\/span>\r\n      <\/div>\r\n      <div class=\"foot-col\">\r\n        <h4>产品<\/h4>\r\n        <a href=\"products.html#ingest\">观澜采集<\/a>\r\n        <a href=\"products.html#insight\">观澜洞察<\/a>\r\n        <a href=\"products.html#radar\">观澜雷达<\/a>\r\n        <a href=\"pricing.html\">定价<\/a>\r\n      <\/div>\r\n      <div class=\"foot-col\">\r\n        <h4>资源<\/h4>\r\n        <a href=\"docs.html\">开发文档<\/a>\r\n        <a href=\"docs.html#api\">API 参考<\/a>\r\n        <a href=\"help.html\">帮助中心<\/a>\r\n        <a href=\"status.html\">服务状态<\/a>\r\n      <\/div>\r\n      <div class=\"foot-col\">\r\n        <h4>公司<\/h4>\r\n        <a href=\"about.html\">关于我们<\/a>\r\n        <a href=\"about.html#milestones\">发展历程<\/a>\r\n        <a href=\"about.html#contact\">联系我们<\/a>\r\n      <\/div>\r\n      <div class=\"foot-col\">\r\n        <h4>法律<\/h4>\r\n        <a href=\"privacy.html\">隐私政策<\/a>\r\n        <a href=\"terms.html\">服务条款<\/a>\r\n      <\/div>\r\n    <\/div>\r\n    <div class=\"foot-bottom\">\r\n      <span>&copy; 2026 观澜数据（上海）科技有限公司<\/span>\r\n      <span>沪ICP备2026104377号-1<\/span>\r\n    <\/div>\r\n  <\/div>\r\n<\/footer>\r\n\r\n<\/div>\r\n<script>\r\n(function(){\r\n  var t=document.getElementById('menuToggle'),m=document.getElementById('menu');\r\n  if(!t||!m)return;\r\n  t.addEventListener('click',function(){m.classList.toggle('open');t.classList.toggle('open');});\r\n})();\r\n<\/script>\r\n<\/body>\r\n<\/html>\r\n","/pricing.html":"<!DOCTYPE html>\r\n<html lang=\"zh-CN\">\r\n<head>\r\n<meta charset=\"UTF-8\">\r\n<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">\r\n<meta name=\"description\" content=\"观澜数据定价：免费版、专业版、企业版。按摄入量计费，随时升级降级，无需信用卡即可开始。\">\r\n<title>定价 - 观澜数据<\/title>\r\n<link rel=\"icon\" href=\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230d7a6f'/%3E%3Cpath d='M7 19c2.6 0 3.2-3 5.7-3 2.4 0 3 3 5.6 3 2.5 0 3.2-3 5.7-3' stroke='white' stroke-width='2.4' fill='none' stroke-linecap='round'/%3E%3C/svg%3E\">\r\n<link rel=\"stylesheet\" href=\"css/style.css\">\r\n<\/head>\r\n<body>\r\n<div class=\"page\">\r\n\r\n<header class=\"site-header\">\r\n  <div class=\"container nav-wrap\">\r\n    <a class=\"brand\" href=\"index.html\">\r\n      <svg class=\"logo\" viewBox=\"0 0 32 32\" aria-hidden=\"true\">\r\n        <defs><linearGradient id=\"glg\" x1=\"0\" y1=\"0\" x2=\"1\" y2=\"1\"><stop offset=\"0\" stop-color=\"#0d9488\"/><stop offset=\"1\" stop-color=\"#0e7490\"/><\/linearGradient><\/defs>\r\n        <rect width=\"32\" height=\"32\" rx=\"8\" fill=\"url(#glg)\"/>\r\n        <path d=\"M7 19.5c2.6 0 3.2-3.5 5.7-3.5 2.4 0 3 3.5 5.6 3.5 2.5 0 3.2-3.5 5.7-3.5\" stroke=\"#fff\" stroke-width=\"2.2\" fill=\"none\" stroke-linecap=\"round\"/>\r\n        <path d=\"M7 13.5c2.6 0 3.2-3 5.7-3 2.4 0 3 3 5.6 3 2.5 0 3.2-3 5.7-3\" stroke=\"rgba(255,255,255,.55)\" stroke-width=\"2.2\" fill=\"none\" stroke-linecap=\"round\"/>\r\n      <\/svg>\r\n      观澜数据\r\n    <\/a>\r\n    <nav>\r\n      <ul class=\"menu\" id=\"menu\">\r\n        <li><a href=\"index.html\">首页<\/a><\/li>\r\n        <li><a href=\"products.html\">产品<\/a><\/li>\r\n        <li><a href=\"docs.html\">文档<\/a><\/li>\r\n        <li><a href=\"pricing.html\" class=\"active\">定价<\/a><\/li>\r\n        <li><a href=\"about.html\">关于我们<\/a><\/li>\r\n      <\/ul>\r\n    <\/nav>\r\n    <div class=\"nav-actions\">\r\n      <a class=\"btn btn-ghost btn-sm\" href=\"help.html\">帮助中心<\/a>\r\n      <a class=\"btn btn-primary btn-sm\" href=\"#plans\">免费开始<\/a>\r\n      <button class=\"menu-toggle\" id=\"menuToggle\" aria-label=\"打开菜单\">\r\n        <svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\"><path d=\"M4 7h16M4 12h16M4 17h16\"/><\/svg>\r\n      <\/button>\r\n    <\/div>\r\n  <\/div>\r\n<\/header>\r\n\r\n<main>\r\n  <section class=\"section\" id=\"plans\">\r\n    <div class=\"container\">\r\n      <div class=\"section-head\">\r\n        <span class=\"eyebrow\">定价<\/span>\r\n        <h2>从免费开始，按增长付费<\/h2>\r\n        <p>所有版本均包含完整的数据接入与查询能力，差异仅在配额与高级功能。<\/p>\r\n      <\/div>\r\n\r\n      <div class=\"price-grid\">\r\n        <!-- 免费版 -->\r\n        <div class=\"price-card\">\r\n          <h3>免费版<\/h3>\r\n          <p class=\"desc\">适合个人项目与前期验证<\/p>\r\n          <div class=\"price-num\"><b>¥0<\/b><span>/ 永久免费<\/span><\/div>\r\n          <ul>\r\n            <li><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M20 6L9 17l-5-5\"/><\/svg><span><b>5GB<\/b> / 月 数据摄入<\/span><\/li>\r\n            <li><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M20 6L9 17l-5-5\"/><\/svg><span><b>7 天<\/b>数据保留<\/span><\/li>\r\n            <li><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M20 6L9 17l-5-5\"/><\/svg><span><b>1 个<\/b>项目 · 3 个仪表盘<\/span><\/li>\r\n            <li><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M20 6L9 17l-5-5\"/><\/svg><span>指标 / 日志 / 链路全功能<\/span><\/li>\r\n            <li><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M20 6L9 17l-5-5\"/><\/svg><span>社区支持<\/span><\/li>\r\n          <\/ul>\r\n          <a class=\"btn btn-ghost btn-block\" href=\"about.html#contact\">免费开始<\/a>\r\n        <\/div>\r\n\r\n        <!-- 专业版 -->\r\n        <div class=\"price-card hot\">\r\n          <span class=\"hot-tag\">最受欢迎<\/span>\r\n          <h3>专业版<\/h3>\r\n          <p class=\"desc\">适合成长中的产品团队<\/p>\r\n          <div class=\"price-num\"><b>¥299<\/b><span>/ 月起<\/span><\/div>\r\n          <ul>\r\n            <li><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M20 6L9 17l-5-5\"/><\/svg><span><b>500GB<\/b> / 月 数据摄入<\/span><\/li>\r\n            <li><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M20 6L9 17l-5-5\"/><\/svg><span><b>90 天<\/b>数据保留<\/span><\/li>\r\n            <li><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M20 6L9 17l-5-5\"/><\/svg><span><b>无限<\/b>项目与仪表盘<\/span><\/li>\r\n            <li><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M20 6L9 17l-5-5\"/><\/svg><span><a href=\"products.html#radar\">观澜雷达<\/a>告警全功能 · 值班排班<\/span><\/li>\r\n            <li><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M20 6L9 17l-5-5\"/><\/svg><span>API 访问 · 数据导出<\/span><\/li>\r\n            <li><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M20 6L9 17l-5-5\"/><\/svg><span>工单支持 · 工作日 4 小时响应<\/span><\/li>\r\n          <\/ul>\r\n          <a class=\"btn btn-primary btn-block\" href=\"about.html#contact\">开始 14 天试用<\/a>\r\n        <\/div>\r\n\r\n        <!-- 企业版 -->\r\n        <div class=\"price-card\">\r\n          <h3>企业版<\/h3>\r\n          <p class=\"desc\">适合强合规与大规模场景<\/p>\r\n          <div class=\"price-num\"><b>定制<\/b><span>/ 按年签约<\/span><\/div>\r\n          <ul>\r\n            <li><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M20 6L9 17l-5-5\"/><\/svg><span><b>无限<\/b>数据摄入<\/span><\/li>\r\n            <li><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M20 6L9 17l-5-5\"/><\/svg><span><b>自定义<\/b>保留策略与冷存储<\/span><\/li>\r\n            <li><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M20 6L9 17l-5-5\"/><\/svg><span>SSO / SCIM · 细粒度 RBAC<\/span><\/li>\r\n            <li><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M20 6L9 17l-5-5\"/><\/svg><span>专有云 / 混合云部署<\/span><\/li>\r\n            <li><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M20 6L9 17l-5-5\"/><\/svg><span>99.99% SLA · 专属客户成功经理<\/span><\/li>\r\n            <li><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M20 6L9 17l-5-5\"/><\/svg><span>等保 / ISO / SOC 2 审计支持<\/span><\/li>\r\n          <\/ul>\r\n          <a class=\"btn btn-ghost btn-block\" href=\"about.html#contact\">联系销售<\/a>\r\n        <\/div>\r\n      <\/div>\r\n      <div class=\"note-bar mt-40\">\r\n        <span class=\"nb-ico\">i<\/span>\r\n        <div>三个版本都<b>无需信用卡<\/b>。提交邮箱后由人工开通账号，工作日平均 10 分钟内完成，控制台访问地址与首个 API Key 会发送到你的邮箱；企业客户可指定开通时间与迁移窗口。<\/div>\r\n      <\/div>\r\n    <\/div>\r\n  <\/section>\r\n\r\n  <!-- ═══ 计费说明 ═══ -->\r\n  <section class=\"section\">\r\n    <div class=\"container\">\r\n      <div class=\"section-head\">\r\n        <span class=\"eyebrow\">计费说明<\/span>\r\n        <h2>透明计费，没有隐藏项<\/h2>\r\n      <\/div>\r\n      <div class=\"grid grid-3\">\r\n        <div class=\"card\">\r\n          <div class=\"icon\"><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 2v20M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6\"/><\/svg><\/div>\r\n          <h3>按摄入量计费<\/h3>\r\n          <p>只为你实际摄入的数据付费，压缩后按原始大小统计，查询与存储不额外收费。<\/p>\r\n        <\/div>\r\n        <div class=\"card\">\r\n          <div class=\"icon\"><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M21 12a9 9 0 11-2.6-6.4M21 3v6h-6\"/><\/svg><\/div>\r\n          <h3>随时升降级<\/h3>\r\n          <p>版本变更即时生效，按日折算差价。降级从下个计费周期开始，已付费用不浪费。<\/p>\r\n        <\/div>\r\n        <div class=\"card\">\r\n          <div class=\"icon\"><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6z\"/><path d=\"M14 2v6h6\"/><\/svg><\/div>\r\n          <h3>对公与发票<\/h3>\r\n          <p>支持对公转账与增值税专用发票，企业版可签年度框架协议，按季度结算。<\/p>\r\n        <\/div>\r\n      <\/div>\r\n    <\/div>\r\n  <\/section>\r\n\r\n  <!-- ═══ 版本能力对照 ═══ -->\r\n  <section class=\"section section-soft\" id=\"compare\">\r\n    <div class=\"container\">\r\n      <div class=\"section-head\">\r\n        <span class=\"eyebrow\">版本对照<\/span>\r\n        <h2>三个版本，具体差在哪<\/h2>\r\n        <p>接入与查询能力三个版本完全一致，差异集中在配额、告警能力、权限颗粒度与支持方式。<\/p>\r\n      <\/div>\r\n      <table class=\"spec-table wide\">\r\n        <tr><th class=\"lead\">能力<\/th><th class=\"mid\">免费版<\/th><th class=\"mid\">专业版<\/th><th class=\"mid\">企业版<\/th><\/tr>\r\n        <tr><td><b>月度摄入额度<\/b><\/td><td class=\"mid\">5 GB<\/td><td class=\"mid\">500 GB<\/td><td class=\"mid\">不限<\/td><\/tr>\r\n        <tr><td><b>数据保留<\/b><\/td><td class=\"mid\">7 天<\/td><td class=\"mid\">90 天<\/td><td class=\"mid\">自定义<\/td><\/tr>\r\n        <tr><td><b>项目 / 仪表盘<\/b><\/td><td class=\"mid\">1 个项目 · 3 个仪表盘<\/td><td class=\"mid\">无限<\/td><td class=\"mid\">无限<\/td><\/tr>\r\n        <tr><td><b>指标 · 日志 · 链路<\/b><\/td><td class=\"mid\"><span class=\"yes\">✓<\/span><\/td><td class=\"mid\"><span class=\"yes\">✓<\/span><\/td><td class=\"mid\"><span class=\"yes\">✓<\/span><\/td><\/tr>\r\n        <tr><td><b>PromQL 查询与仪表盘<\/b><\/td><td class=\"mid\"><span class=\"yes\">✓<\/span><\/td><td class=\"mid\"><span class=\"yes\">✓<\/span><\/td><td class=\"mid\"><span class=\"yes\">✓<\/span><\/td><\/tr>\r\n        <tr><td><b>告警通知渠道<\/b><\/td><td class=\"mid\">邮件 · Webhook<\/td><td class=\"mid\">全渠道（含短信 / 电话 / 企微 / 钉钉 / 飞书）<\/td><td class=\"mid\">全渠道 + 自定义网关<\/td><\/tr>\r\n        <tr><td><b>异常检测与告警收敛<\/b><\/td><td class=\"mid\"><span class=\"dash\">—<\/span><\/td><td class=\"mid\"><span class=\"yes\">✓<\/span><\/td><td class=\"mid\"><span class=\"yes\">✓<\/span><\/td><\/tr>\r\n        <tr><td><b>API 与数据导出<\/b><\/td><td class=\"mid\">只读查询 API<\/td><td class=\"mid\">完整 API + JSON / CSV 导出<\/td><td class=\"mid\">完整 API + 对象存储导出<\/td><\/tr>\r\n        <tr><td><b>协作与权限<\/b><\/td><td class=\"mid\">单人<\/td><td class=\"mid\">团队协作 · RBAC<\/td><td class=\"mid\">SSO / SCIM · 细粒度 RBAC<\/td><\/tr>\r\n        <tr><td><b>部署形态<\/b><\/td><td class=\"mid\">云托管<\/td><td class=\"mid\">云托管<\/td><td class=\"mid\">云托管 / 专有云 / 混合云<\/td><\/tr>\r\n        <tr><td><b>支持方式<\/b><\/td><td class=\"mid\">社区<\/td><td class=\"mid\">工单 · 工作日 4 小时响应<\/td><td class=\"mid\">客户成功经理 · 7×24 热线<\/td><\/tr>\r\n        <tr><td><b>合规与审计<\/b><\/td><td class=\"mid\"><span class=\"dash\">—<\/span><\/td><td class=\"mid\"><span class=\"dash\">—<\/span><\/td><td class=\"mid\">等保三级 · ISO 27001 · SOC 2<\/td><\/tr>\r\n      <\/table>\r\n      <div class=\"note-bar mt-40\">\r\n        <span class=\"nb-ico\">¥<\/span>\r\n        <div><b>算一笔：<\/b>专业版 ¥299/月 含 500 GB 额度。某月实际摄入 640 GB，超额 140 GB × ¥0.35/GB = ¥49，当月账单 <b>¥348<\/b>。达到 80% 额度（即 400 GB）时我们会邮件提醒，也可在控制台设置月度预算上限，达到后暂停摄入而非产生意外费用。<\/div>\r\n      <\/div>\r\n    <\/div>\r\n  <\/section>\r\n\r\n  <!-- ═══ 定价 FAQ ═══ -->\r\n  <section class=\"section\">\r\n    <div class=\"container\" style=\"max-width:760px\">\r\n      <div class=\"section-head\">\r\n        <span class=\"eyebrow\">常见问题<\/span>\r\n        <h2>关于定价<\/h2>\r\n      <\/div>\r\n      <div class=\"faq\">\r\n        <details>\r\n          <summary>超出套餐额度会发生什么？<\/summary>\r\n          <div class=\"a\">不会停止服务。超出部分按 ¥0.35/GB 继续计费，并在达到 80% 额度时发送提醒。你也可以设置月度预算上限，达到后暂停摄入。<\/div>\r\n        <\/details>\r\n        <details>\r\n          <summary>免费版有使用期限吗？<\/summary>\r\n          <div class=\"a\">没有。免费版永久有效，无需信用卡，适合个人项目与前期验证。当团队成长需要更高配额时，可随时升级。<\/div>\r\n        <\/details>\r\n        <details>\r\n          <summary>试用期结束后数据会保留吗？<\/summary>\r\n          <div class=\"a\">会。试用结束后如未订阅，账户自动转为免费版，已摄入数据在 7 天保留期内仍可查询，升级后立即恢复完整访问。<\/div>\r\n        <\/details>\r\n        <details>\r\n          <summary>支持哪些付款方式？<\/summary>\r\n          <div class=\"a\">在线支付支持微信支付与支付宝；企业版支持对公转账。所有订单均可开具增值税普通发票或专用发票。<\/div>\r\n        <\/details>\r\n        <details>\r\n          <summary>教育或开源项目有优惠吗？<\/summary>\r\n          <div class=\"a\">有。认证的开源项目可申请专业版免费额度，学生与教育机构享受 5 折优惠，请通过帮助中心提交申请。<\/div>\r\n        <\/details>\r\n      <\/div>\r\n      <div class=\"text-center mt-40\">\r\n        <p style=\"color:var(--muted);margin-bottom:14px\">还有其他问题？<\/p>\r\n        <a class=\"btn btn-ghost btn-lg\" href=\"help.html\">访问帮助中心<\/a>\r\n      <\/div>\r\n    <\/div>\r\n  <\/section>\r\n<\/main>\r\n\r\n<footer class=\"site-footer\">\r\n  <div class=\"container\">\r\n    <div class=\"foot-grid\">\r\n      <div class=\"foot-brand\">\r\n        <a class=\"brand\" href=\"index.html\">\r\n          <svg class=\"logo\" viewBox=\"0 0 32 32\" aria-hidden=\"true\"><rect width=\"32\" height=\"32\" rx=\"8\" fill=\"url(#glg)\"/><path d=\"M7 19.5c2.6 0 3.2-3.5 5.7-3.5 2.4 0 3 3.5 5.6 3.5 2.5 0 3.2-3.5 5.7-3.5\" stroke=\"#fff\" stroke-width=\"2.2\" fill=\"none\" stroke-linecap=\"round\"/><\/svg>\r\n          观澜数据\r\n        <\/a>\r\n        <p>实时数据采集与可观测性平台，服务 4,000+ 工程团队。<\/p>\r\n        <span class=\"foot-status\"><span class=\"dot\"><\/span>所有系统正常运行<\/span>\r\n      <\/div>\r\n      <div class=\"foot-col\">\r\n        <h4>产品<\/h4>\r\n        <a href=\"products.html#ingest\">观澜采集<\/a>\r\n        <a href=\"products.html#insight\">观澜洞察<\/a>\r\n        <a href=\"products.html#radar\">观澜雷达<\/a>\r\n        <a href=\"pricing.html\">定价<\/a>\r\n      <\/div>\r\n      <div class=\"foot-col\">\r\n        <h4>资源<\/h4>\r\n        <a href=\"docs.html\">开发文档<\/a>\r\n        <a href=\"docs.html#api\">API 参考<\/a>\r\n        <a href=\"help.html\">帮助中心<\/a>\r\n        <a href=\"status.html\">服务状态<\/a>\r\n      <\/div>\r\n      <div class=\"foot-col\">\r\n        <h4>公司<\/h4>\r\n        <a href=\"about.html\">关于我们<\/a>\r\n        <a href=\"about.html#milestones\">发展历程<\/a>\r\n        <a href=\"about.html#contact\">联系我们<\/a>\r\n      <\/div>\r\n      <div class=\"foot-col\">\r\n        <h4>法律<\/h4>\r\n        <a href=\"privacy.html\">隐私政策<\/a>\r\n        <a href=\"terms.html\">服务条款<\/a>\r\n      <\/div>\r\n    <\/div>\r\n    <div class=\"foot-bottom\">\r\n      <span>&copy; 2026 观澜数据（上海）科技有限公司<\/span>\r\n      <span>沪ICP备2026104377号-1<\/span>\r\n    <\/div>\r\n  <\/div>\r\n<\/footer>\r\n\r\n<\/div>\r\n<script>\r\n(function(){\r\n  var t=document.getElementById('menuToggle'),m=document.getElementById('menu');\r\n  if(!t||!m)return;\r\n  t.addEventListener('click',function(){m.classList.toggle('open');t.classList.toggle('open');});\r\n})();\r\n<\/script>\r\n<\/body>\r\n<\/html>\r\n","/privacy.html":"<!DOCTYPE html>\r\n<html lang=\"zh-CN\">\r\n<head>\r\n<meta charset=\"UTF-8\">\r\n<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">\r\n<meta name=\"description\" content=\"观澜数据隐私政策：我们如何收集、使用、保护你的信息，以及你对自己的数据享有哪些权利。\">\r\n<title>隐私政策 - 观澜数据<\/title>\r\n<link rel=\"icon\" href=\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230d7a6f'/%3E%3Cpath d='M7 19c2.6 0 3.2-3 5.7-3 2.4 0 3 3 5.6 3 2.5 0 3.2-3 5.7-3' stroke='white' stroke-width='2.4' fill='none' stroke-linecap='round'/%3E%3C/svg%3E\">\r\n<link rel=\"stylesheet\" href=\"css/style.css\">\r\n<\/head>\r\n<body>\r\n<div class=\"page\">\r\n\r\n<header class=\"site-header\">\r\n  <div class=\"container nav-wrap\">\r\n    <a class=\"brand\" href=\"index.html\">\r\n      <svg class=\"logo\" viewBox=\"0 0 32 32\" aria-hidden=\"true\">\r\n        <defs><linearGradient id=\"glg\" x1=\"0\" y1=\"0\" x2=\"1\" y2=\"1\"><stop offset=\"0\" stop-color=\"#0d9488\"/><stop offset=\"1\" stop-color=\"#0e7490\"/><\/linearGradient><\/defs>\r\n        <rect width=\"32\" height=\"32\" rx=\"8\" fill=\"url(#glg)\"/>\r\n        <path d=\"M7 19.5c2.6 0 3.2-3.5 5.7-3.5 2.4 0 3 3.5 5.6 3.5 2.5 0 3.2-3.5 5.7-3.5\" stroke=\"#fff\" stroke-width=\"2.2\" fill=\"none\" stroke-linecap=\"round\"/>\r\n        <path d=\"M7 13.5c2.6 0 3.2-3 5.7-3 2.4 0 3 3 5.6 3 2.5 0 3.2-3 5.7-3\" stroke=\"rgba(255,255,255,.55)\" stroke-width=\"2.2\" fill=\"none\" stroke-linecap=\"round\"/>\r\n      <\/svg>\r\n      观澜数据\r\n    <\/a>\r\n    <nav>\r\n      <ul class=\"menu\" id=\"menu\">\r\n        <li><a href=\"index.html\">首页<\/a><\/li>\r\n        <li><a href=\"products.html\">产品<\/a><\/li>\r\n        <li><a href=\"docs.html\">文档<\/a><\/li>\r\n        <li><a href=\"pricing.html\">定价<\/a><\/li>\r\n        <li><a href=\"about.html\">关于我们<\/a><\/li>\r\n      <\/ul>\r\n    <\/nav>\r\n    <div class=\"nav-actions\">\r\n      <a class=\"btn btn-ghost btn-sm\" href=\"help.html\">帮助中心<\/a>\r\n      <a class=\"btn btn-primary btn-sm\" href=\"pricing.html\">免费开始<\/a>\r\n      <button class=\"menu-toggle\" id=\"menuToggle\" aria-label=\"打开菜单\">\r\n        <svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\"><path d=\"M4 7h16M4 12h16M4 17h16\"/><\/svg>\r\n      <\/button>\r\n    <\/div>\r\n  <\/div>\r\n<\/header>\r\n\r\n<main class=\"section\" style=\"padding-top:48px\">\r\n  <div class=\"container\">\r\n    <div class=\"legal-layout\">\r\n\r\n      <aside class=\"legal-toc\">\r\n        <h4>本页目录<\/h4>\r\n        <a href=\"#s1\">1. 我们收集的信息<\/a>\r\n        <a href=\"#s2\">2. 信息的使用<\/a>\r\n        <a href=\"#s3\">3. Cookie 与同类技术<\/a>\r\n        <a href=\"#s4\">4. 共享与披露<\/a>\r\n        <a href=\"#s5\">5. 数据安全<\/a>\r\n        <a href=\"#s6\">6. 您的权利<\/a>\r\n        <a href=\"#s7\">7. 未成年人保护<\/a>\r\n        <a href=\"#s8\">8. 政策更新<\/a>\r\n        <a href=\"#s9\">9. 联系我们<\/a>\r\n      <\/aside>\r\n\r\n      <article class=\"legal-body\">\r\n        <h1>隐私政策<\/h1>\r\n        <p class=\"meta\">生效日期：2026 年 1 月 1 日 · 版本：v3.2<\/p>\r\n\r\n        <p>观澜数据（上海）科技有限公司（以下简称\"我们\"）尊重并保护用户的隐私。本政策说明我们在你使用观澜数据网站与服务（以下简称\"服务\"）时，如何收集、使用、存储和保护你的信息，以及你可以行使的权利。<\/p>\r\n\r\n        <h2 id=\"s1\">1. 我们收集的信息<\/h2>\r\n        <p>我们仅收集为提供和改进服务所必需的信息：<\/p>\r\n        <ul>\r\n          <li><b>账户信息<\/b>：注册时提供的邮箱、姓名、所属组织；<\/li>\r\n          <li><b>计费信息<\/b>：订阅与付款记录、发票信息（支付卡号由持牌支付机构处理，我们不存储完整卡号）；<\/li>\r\n          <li><b>使用数据<\/b>：你主动上报至平台的指标、日志与链路数据——这些数据的所有权归你，我们仅作为受托处理者；<\/li>\r\n          <li><b>技术与日志信息<\/b>：IP 地址、浏览器类型、访问时间，用于安全防护与故障诊断。<\/li>\r\n        <\/ul>\r\n\r\n        <h2 id=\"s2\">2. 信息的使用<\/h2>\r\n        <p>我们将上述信息用于：提供、维护与改进服务；处理订阅与付款；发送服务通知、安全提醒与账单信息；在获得同意的前提下发送产品更新。我们不会将你的业务数据用于广告或模型训练。<\/p>\r\n\r\n        <h2 id=\"s3\">3. Cookie 与同类技术<\/h2>\r\n        <p>我们使用必要 Cookie 维持登录状态与安全校验；使用分析工具了解页面使用情况以改进产品。你可以在浏览器设置中管理或删除 Cookie，但可能影响部分功能。<\/p>\r\n\r\n        <h2 id=\"s4\">4. 共享与披露<\/h2>\r\n        <p>除下列情形外，我们不会向任何第三方共享你的信息：<\/p>\r\n        <ul>\r\n          <li>为完成服务所必需的基础设施供应商（云计算、短信、支付），其处理活动受合同约束；<\/li>\r\n          <li>依据法律法规、司法程序或政府主管部门的强制要求；<\/li>\r\n          <li>在合并、收购或资产转让场景下，且承受方继续受本政策约束。<\/li>\r\n        <\/ul>\r\n\r\n        <h2 id=\"s5\">5. 数据安全<\/h2>\r\n        <p>我们采用 TLS 1.3 传输加密、AES-256 静态加密、最小权限访问控制与操作审计。平台通过信息安全等级保护三级、ISO 27001 与 SOC 2 Type II 认证。如发生个人信息泄露事件，我们将依法及时告知你。<\/p>\r\n\r\n        <h2 id=\"s6\">6. 您的权利<\/h2>\r\n        <p>你对自己的信息享有以下权利，可通过<a href=\"about.html#contact\" style=\"color:var(--teal)\">联系我们<\/a>行使：<\/p>\r\n        <ul>\r\n          <li>查询、复制我们持有的你的个人信息；<\/li>\r\n          <li>更正不准确的信息，或补充不完整的信息；<\/li>\r\n          <li>删除你的账户及相关个人信息（法律要求保留的记录除外）；<\/li>\r\n          <li>导出你上报至平台的全部业务数据，格式为开放标准；<\/li>\r\n          <li>撤回此前给予的同意，不影响撤回前的处理效力。<\/li>\r\n        <\/ul>\r\n\r\n        <h2 id=\"s7\">7. 未成年人保护<\/h2>\r\n        <p>本服务面向企业及专业人士。若你未满 18 周岁，请在监护人陪同下阅读本政策，并在其同意后使用服务。<\/p>\r\n\r\n        <h2 id=\"s8\">8. 政策更新<\/h2>\r\n        <p>本政策可能因业务调整或法律变化而修订。重大变更将通过站内通知与邮件提前 30 天告知。修订后的政策自标注的生效日期起适用。<\/p>\r\n\r\n        <h2 id=\"s9\">9. 联系我们<\/h2>\r\n        <p>如对本政策有任何疑问、意见或投诉，可通过以下方式联系：privacy@guanlan-data.com，或邮寄至上海市浦东新区张江高科技园区博云路 2 号 606 室（法务与合规部收）。我们将在 15 个工作日内答复。<\/p>\r\n      <\/article>\r\n    <\/div>\r\n  <\/div>\r\n<\/main>\r\n\r\n<footer class=\"site-footer\">\r\n  <div class=\"container\">\r\n    <div class=\"foot-grid\">\r\n      <div class=\"foot-brand\">\r\n        <a class=\"brand\" href=\"index.html\">\r\n          <svg class=\"logo\" viewBox=\"0 0 32 32\" aria-hidden=\"true\"><rect width=\"32\" height=\"32\" rx=\"8\" fill=\"url(#glg)\"/><path d=\"M7 19.5c2.6 0 3.2-3.5 5.7-3.5 2.4 0 3 3.5 5.6 3.5 2.5 0 3.2-3.5 5.7-3.5\" stroke=\"#fff\" stroke-width=\"2.2\" fill=\"none\" stroke-linecap=\"round\"/><\/svg>\r\n          观澜数据\r\n        <\/a>\r\n        <p>实时数据采集与可观测性平台，服务 4,000+ 工程团队。<\/p>\r\n        <span class=\"foot-status\"><span class=\"dot\"><\/span>所有系统正常运行<\/span>\r\n      <\/div>\r\n      <div class=\"foot-col\">\r\n        <h4>产品<\/h4>\r\n        <a href=\"products.html#ingest\">观澜采集<\/a>\r\n        <a href=\"products.html#insight\">观澜洞察<\/a>\r\n        <a href=\"products.html#radar\">观澜雷达<\/a>\r\n        <a href=\"pricing.html\">定价<\/a>\r\n      <\/div>\r\n      <div class=\"foot-col\">\r\n        <h4>资源<\/h4>\r\n        <a href=\"docs.html\">开发文档<\/a>\r\n        <a href=\"docs.html#api\">API 参考<\/a>\r\n        <a href=\"help.html\">帮助中心<\/a>\r\n        <a href=\"status.html\">服务状态<\/a>\r\n      <\/div>\r\n      <div class=\"foot-col\">\r\n        <h4>公司<\/h4>\r\n        <a href=\"about.html\">关于我们<\/a>\r\n        <a href=\"about.html#milestones\">发展历程<\/a>\r\n        <a href=\"about.html#contact\">联系我们<\/a>\r\n      <\/div>\r\n      <div class=\"foot-col\">\r\n        <h4>法律<\/h4>\r\n        <a href=\"privacy.html\">隐私政策<\/a>\r\n        <a href=\"terms.html\">服务条款<\/a>\r\n      <\/div>\r\n    <\/div>\r\n    <div class=\"foot-bottom\">\r\n      <span>&copy; 2026 观澜数据（上海）科技有限公司<\/span>\r\n      <span>沪ICP备2026104377号-1<\/span>\r\n    <\/div>\r\n  <\/div>\r\n<\/footer>\r\n\r\n<\/div>\r\n<script>\r\n(function(){\r\n  var t=document.getElementById('menuToggle'),m=document.getElementById('menu');\r\n  if(!t||!m)return;\r\n  t.addEventListener('click',function(){m.classList.toggle('open');t.classList.toggle('open');});\r\n})();\r\n<\/script>\r\n<\/body>\r\n<\/html>\r\n","/products.html":"<!DOCTYPE html>\r\n<html lang=\"zh-CN\">\r\n<head>\r\n<meta charset=\"UTF-8\">\r\n<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">\r\n<meta name=\"description\" content=\"观澜数据产品矩阵：观澜采集（实时数据接入）、观澜洞察（查询分析引擎）、观澜雷达（智能告警响应），覆盖可观测性全链路。\">\r\n<title>产品 - 观澜数据<\/title>\r\n<link rel=\"icon\" href=\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230d7a6f'/%3E%3Cpath d='M7 19c2.6 0 3.2-3 5.7-3 2.4 0 3 3 5.6 3 2.5 0 3.2-3 5.7-3' stroke='white' stroke-width='2.4' fill='none' stroke-linecap='round'/%3E%3C/svg%3E\">\r\n<link rel=\"stylesheet\" href=\"css/style.css\">\r\n<\/head>\r\n<body>\r\n<div class=\"page\">\r\n\r\n<header class=\"site-header\">\r\n  <div class=\"container nav-wrap\">\r\n    <a class=\"brand\" href=\"index.html\">\r\n      <svg class=\"logo\" viewBox=\"0 0 32 32\" aria-hidden=\"true\">\r\n        <defs><linearGradient id=\"glg\" x1=\"0\" y1=\"0\" x2=\"1\" y2=\"1\"><stop offset=\"0\" stop-color=\"#0d9488\"/><stop offset=\"1\" stop-color=\"#0e7490\"/><\/linearGradient><\/defs>\r\n        <rect width=\"32\" height=\"32\" rx=\"8\" fill=\"url(#glg)\"/>\r\n        <path d=\"M7 19.5c2.6 0 3.2-3.5 5.7-3.5 2.4 0 3 3.5 5.6 3.5 2.5 0 3.2-3.5 5.7-3.5\" stroke=\"#fff\" stroke-width=\"2.2\" fill=\"none\" stroke-linecap=\"round\"/>\r\n        <path d=\"M7 13.5c2.6 0 3.2-3 5.7-3 2.4 0 3 3 5.6 3 2.5 0 3.2-3 5.7-3\" stroke=\"rgba(255,255,255,.55)\" stroke-width=\"2.2\" fill=\"none\" stroke-linecap=\"round\"/>\r\n      <\/svg>\r\n      观澜数据\r\n    <\/a>\r\n    <nav>\r\n      <ul class=\"menu\" id=\"menu\">\r\n        <li><a href=\"index.html\">首页<\/a><\/li>\r\n        <li><a href=\"products.html\" class=\"active\">产品<\/a><\/li>\r\n        <li><a href=\"docs.html\">文档<\/a><\/li>\r\n        <li><a href=\"pricing.html\">定价<\/a><\/li>\r\n        <li><a href=\"about.html\">关于我们<\/a><\/li>\r\n      <\/ul>\r\n    <\/nav>\r\n    <div class=\"nav-actions\">\r\n      <a class=\"btn btn-ghost btn-sm\" href=\"help.html\">帮助中心<\/a>\r\n      <a class=\"btn btn-primary btn-sm\" href=\"pricing.html\">免费开始<\/a>\r\n      <button class=\"menu-toggle\" id=\"menuToggle\" aria-label=\"打开菜单\">\r\n        <svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\"><path d=\"M4 7h16M4 12h16M4 17h16\"/><\/svg>\r\n      <\/button>\r\n    <\/div>\r\n  <\/div>\r\n<\/header>\r\n\r\n<main>\r\n  <section class=\"section\" style=\"padding-bottom:0\">\r\n    <div class=\"container\">\r\n      <div class=\"section-head\">\r\n        <span class=\"eyebrow\">产品矩阵<\/span>\r\n        <h2>一个平台，三件利器<\/h2>\r\n        <p>采集、洞察、雷达——分别解决数据接入、查询分析与告警响应，又共享同一套存储与权限体系。<\/p>\r\n      <\/div>\r\n    <\/div>\r\n  <\/section>\r\n\r\n  <!-- ═══ 观澜采集 ═══ -->\r\n  <section class=\"container\">\r\n    <div class=\"product-block\" id=\"ingest\">\r\n      <div class=\"product-copy\">\r\n        <span class=\"eyebrow\">Ingest · 实时数据接入层<\/span>\r\n        <h2>观澜采集<\/h2>\r\n        <p>毫秒级数据摄入管道。无论来自应用 SDK、服务器 Agent 还是消息队列，统一进入同一条流水线，落地前完成校验、转换与路由。<\/p>\r\n        <p><b>适合：<\/b>语言与部署形态混杂的团队——尤其是 exporter 无人维护、采集静默丢数却没人发现的系统。<\/p>\r\n        <ul class=\"checklist\">\r\n          <li><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M20 6L9 17l-5-5\"/><\/svg><div><b>三行代码接入<\/b><br><span>提供 Java / Go / Python / Node.js / Rust SDK<\/span><\/div><\/li>\r\n          <li><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M20 6L9 17l-5-5\"/><\/svg><div><b>多协议摄取<\/b><br><span>HTTP / gRPC / Kafka / Fluent Bit / OTLP 全兼容<\/span><\/div><\/li>\r\n          <li><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M20 6L9 17l-5-5\"/><\/svg><div><b>自动水平扩展<\/b><br><span>按流量弹性伸缩，无需容量规划与分片管理<\/span><\/div><\/li>\r\n          <li><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M20 6L9 17l-5-5\"/><\/svg><div><b>管道可观测<\/b><br><span>采集延迟、丢弃率、解析失败实时可见<\/span><\/div><\/li>\r\n        <\/ul>\r\n      <\/div>\r\n      <div class=\"product-visual\">\r\n        <div class=\"pv-row\"><span class=\"tag\">SDK<\/span><span class=\"txt\">app-server · metrics/batch · 12.4K eps<\/span><\/div>\r\n        <div class=\"pv-row\"><span class=\"tag\">Kafka<\/span><span class=\"txt\">topic: events.orders · lag 0.3s<\/span><\/div>\r\n        <div class=\"pv-row\"><span class=\"tag\">Agent<\/span><span class=\"txt\">k8s-node-07 · cpu/mem/net · 5s interval<\/span><\/div>\r\n        <div class=\"pv-row\"><span class=\"tag\">PIPE<\/span><span class=\"txt\">validate → transform → route → store<\/span><\/div>\r\n        <div class=\"pv-bar\"><i style=\"width:96%\"><\/i><\/div>\r\n      <\/div>\r\n    <\/div>\r\n  <\/section>\r\n\r\n  <!-- ═══ 观澜洞察 ═══ -->\r\n  <section class=\"container\">\r\n    <div class=\"product-block\" id=\"insight\">\r\n      <div class=\"product-copy\">\r\n        <span class=\"eyebrow\">Insight · 查询与分析引擎<\/span>\r\n        <h2>观澜洞察<\/h2>\r\n        <p>指标、日志、链路共享一套查询语义。从一张仪表盘出发，任意维度下钻，直到定位那一条出问题的日志。<\/p>\r\n        <p><b>适合：<\/b>已经在用 Prometheus / Grafana，希望保留 PromQL 与既有面板，同时把日志与调用链纳入同一套检索的团队。<\/p>\r\n        <ul class=\"checklist\">\r\n          <li><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M20 6L9 17l-5-5\"/><\/svg><div><b>PromQL 兼容<\/b><br><span>既有监控规则与面板零成本迁移<\/span><\/div><\/li>\r\n          <li><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M20 6L9 17l-5-5\"/><\/svg><div><b>高基数存储<\/b><br><span>按标签自由切片，不预先定义维度上限<\/span><\/div><\/li>\r\n          <li><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M20 6L9 17l-5-5\"/><\/svg><div><b>日志秒级检索<\/b><br><span>百亿级日志全文检索，结构化字段过滤<\/span><\/div><\/li>\r\n          <li><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M20 6L9 17l-5-5\"/><\/svg><div><b>链路拓扑<\/b><br><span>服务依赖自动绘制，慢调用与错误率标红<\/span><\/div><\/li>\r\n        <\/ul>\r\n      <\/div>\r\n      <div class=\"product-visual\">\r\n        <div class=\"pv-row\"><span class=\"tag\">P95<\/span><span class=\"txt\">http_request_duration · 12ms · 服务 api-gateway<\/span><\/div>\r\n        <div class=\"pv-row\"><span class=\"tag\">LOG<\/span><span class=\"txt\">level=error service=order msg=\"timeout\"<\/span><\/div>\r\n        <div class=\"pv-row\"><span class=\"tag\">TRACE<\/span><span class=\"txt\">gateway → order → payment · 340ms · 1 error<\/span><\/div>\r\n        <div class=\"pv-bar\"><i style=\"width:72%\"><\/i><\/div>\r\n        <div class=\"pv-bar\"><i style=\"width:58%\"><\/i><\/div>\r\n        <div class=\"pv-bar\"><i style=\"width:88%\"><\/i><\/div>\r\n      <\/div>\r\n    <\/div>\r\n  <\/section>\r\n\r\n  <!-- ═══ 观澜雷达 ═══ -->\r\n  <section class=\"container\">\r\n    <div class=\"product-block\" id=\"radar\">\r\n      <div class=\"product-copy\">\r\n        <span class=\"eyebrow\">Radar · 智能告警与响应<\/span>\r\n        <h2>观澜雷达<\/h2>\r\n        <p>从“发现问题”到“通知到人”只隔一次心跳。动态阈值替代静态配置，告警收敛把 N 条相关信号合并成一条可行动的事件。<\/p>\r\n        <p><b>适合：<\/b>告警噪声高、值班已经形成疲劳，或希望把故障响应流程固化成事件、排班与升级策略的团队。<\/p>\r\n        <ul class=\"checklist\">\r\n          <li><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M20 6L9 17l-5-5\"/><\/svg><div><b>异常检测<\/b><br><span>基于历史基线自动生成动态阈值，无需手工调参<\/span><\/div><\/li>\r\n          <li><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M20 6L9 17l-5-5\"/><\/svg><div><b>告警收敛<\/b><br><span>时间窗口内相关信号自动聚合，抑制通知风暴<\/span><\/div><\/li>\r\n          <li><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M20 6L9 17l-5-5\"/><\/svg><div><b>多通道触达<\/b><br><span>邮件 / 短信 / 电话 / Webhook / 企业微信 / 钉钉<\/span><\/div><\/li>\r\n          <li><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M20 6L9 17l-5-5\"/><\/svg><div><b>值班排班<\/b><br><span>轮值表与升级策略内置，节假日自动跳过<\/span><\/div><\/li>\r\n        <\/ul>\r\n      <\/div>\r\n      <div class=\"product-visual\">\r\n        <div class=\"pv-row\"><span class=\"tag\">RULE<\/span><span class=\"txt\">baseline(7d) · ±3σ · service=checkout<\/span><\/div>\r\n        <div class=\"pv-row\"><span class=\"tag\">EVENT<\/span><span class=\"txt\">#4821 支付超时率突增 · 聚合 23 条信号<\/span><\/div>\r\n        <div class=\"pv-row\"><span class=\"tag\">NOTIFY<\/span><span class=\"txt\">值班人 王工 · 企业微信 + 电话升级<\/span><\/div>\r\n        <div class=\"pv-bar\"><i style=\"width:93%\"><\/i><\/div>\r\n      <\/div>\r\n    <\/div>\r\n  <\/section>\r\n\r\n  <!-- ═══ 技术规格 ═══ -->\r\n  <section class=\"section section-soft\">\r\n    <div class=\"container\">\r\n      <div class=\"section-head\">\r\n        <span class=\"eyebrow\">技术规格<\/span>\r\n        <h2>为大规模实时场景而建<\/h2>\r\n      <\/div>\r\n      <table class=\"spec-table\">\r\n        <tr><th>指标<\/th><th>规格<\/th><th>说明<\/th><\/tr>\r\n        <tr><td>摄入吞吐<\/td><td>单集群 1.2M events/s<\/td><td>水平扩展无上限<\/td><\/tr>\r\n        <tr><td>查询延迟<\/td><td>P95 &lt; 12ms<\/td><td>7 天内热数据，列式存储<\/td><\/tr>\r\n        <tr><td>数据保留<\/td><td>热 30 天 / 温 180 天 / 冷自定义<\/td><td>分层存储，按需恢复<\/td><\/tr>\r\n        <tr><td>服务可用性<\/td><td>99.99% SLA<\/td><td>多可用区部署，故障自动转移<\/td><\/tr>\r\n        <tr><td>数据加密<\/td><td>TLS 1.3 传输 / AES-256 静态<\/td><td>支持客户自持密钥（BYOK）<\/td><\/tr>\r\n        <tr><td>合规认证<\/td><td>等保三级 / ISO 27001 / SOC 2 Type II<\/td><td>审计报告可按需提供<\/td><\/tr>\r\n      <\/table>\r\n    <\/div>\r\n  <\/section>\r\n\r\n  <!-- ═══ 部署方式 ═══ -->\r\n  <section class=\"section\">\r\n    <div class=\"container\">\r\n      <div class=\"section-head\">\r\n        <span class=\"eyebrow\">部署方式<\/span>\r\n        <h2>数据放在哪里，你说了算<\/h2>\r\n      <\/div>\r\n      <div class=\"grid grid-3\">\r\n        <div class=\"card\">\r\n          <div class=\"icon\"><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 2L2 8l10 6 10-6-10-6z\"/><path d=\"M2 14l10 6 10-6\"/><\/svg><\/div>\r\n          <h3>云托管<\/h3>\r\n          <p>注册即用，自动升级。适合大多数团队，5 分钟完成接入，按量计费。<\/p>\r\n        <\/div>\r\n        <div class=\"card\">\r\n          <div class=\"icon\"><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><rect x=\"3\" y=\"4\" width=\"18\" height=\"7\" rx=\"2\"/><rect x=\"3\" y=\"13\" width=\"18\" height=\"7\" rx=\"2\"/><path d=\"M7 7.5h.01M7 16.5h.01\"/><\/svg><\/div>\r\n          <h3>专有云<\/h3>\r\n          <p>整套平台部署在你的 VPC 或机房，数据完全不出域，满足强合规要求。<\/p>\r\n        <\/div>\r\n        <div class=\"card\">\r\n          <div class=\"icon\"><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M3 12h18M12 3c2.8 2.6 4 5.6 4 9s-1.2 6.4-4 9c-2.8-2.6-4-5.6-4-9s1.2-6.4 4-9z\"/><\/svg><\/div>\r\n          <h3>混合云<\/h3>\r\n          <p>边缘采集、中心存储。多地部署统一查询，跨云数据一套仪表盘。<\/p>\r\n        <\/div>\r\n      <\/div>\r\n      <div class=\"text-center mt-40\">\r\n        <a class=\"btn btn-primary btn-lg\" href=\"pricing.html\">查看各版本能力<\/a>\r\n      <\/div>\r\n    <\/div>\r\n  <\/section>\r\n\r\n  <!-- ═══ 与自建方案对比 ═══ -->\r\n  <section class=\"section section-soft\" id=\"compare\">\r\n    <div class=\"container\">\r\n      <div class=\"section-head\">\r\n        <span class=\"eyebrow\">横向对比<\/span>\r\n        <h2>和「自己搭一套」的差别<\/h2>\r\n        <p>自建方案在数据可控性上无可指摘。下表比较的是同等数据量下、三年内的实际投入。<\/p>\r\n      <\/div>\r\n      <table class=\"spec-table wide\">\r\n        <tr><th class=\"lead\">维度<\/th><th>自建 Prometheus + ELK + Jaeger<\/th><th>观澜数据<\/th><\/tr>\r\n        <tr><td><b>组件与升级<\/b><\/td><td>三套以上组件，版本与补丁各自维护，升级窗口难协调<\/td><td>单一平台统一版本，每月一次统一升级<\/td><\/tr>\r\n        <tr><td><b>采集维护<\/b><\/td><td>每种数据源单独写 exporter，版本错配常表现为静默丢数<\/td><td>Agent 自动发现指标与日志，管道健康度实时可见<\/td><\/tr>\r\n        <tr><td><b>权限与审计<\/b><\/td><td>多套独立账号，跨系统权限难对齐，审计记录需人工拼表<\/td><td>项目 / 服务 / 标签三维 RBAC，操作留痕可导出<\/td><\/tr>\r\n        <tr><td><b>扩容方式<\/b><\/td><td>基数与日志量上涨后需重新分片、重做写入层<\/td><td>写入层自动水平扩展，无需容量规划<\/td><\/tr>\r\n        <tr><td><b>告警质量<\/b><\/td><td>各系统规则分散，同一次故障常收到多条重复告警<\/td><td>跨信号自动收敛为一条事件，支持异常检测动态阈值<\/td><\/tr>\r\n        <tr><td><b>成本结构<\/b><\/td><td>按峰值容量常年付费，冷数据仍占用在线存储<\/td><td>分层存储 + 自动降采样，按实际摄入量计费<\/td><\/tr>\r\n        <tr><td><b>排障路径<\/b><\/td><td>跨系统手工拼接时间线，维度口径容易不一致<\/td><td>指标 / 日志 / 链路一键跳转，告警自带上下文<\/td><\/tr>\r\n        <tr><td><b>数据可带走<\/b><\/td><td>需自行开发导出与备份脚本<\/td><td>一键导出 JSON / CSV，完整 REST API<\/td><\/tr>\r\n      <\/table>\r\n      <div class=\"note-bar mt-40\">\r\n        <span class=\"nb-ico\">i<\/span>\r\n        <div>多数团队的真实动机不是「省一台服务器」，而是<b>值班时能不能在十分钟内回答「刚才到底发生了什么」<\/b>。如果你的系统维护成本可接受、数据必须完全自持，专有云版本是更合适的选择。<\/div>\r\n      <\/div>\r\n    <\/div>\r\n  <\/section>\r\n\r\n  <!-- ═══ 迁移路径 ═══ -->\r\n  <section class=\"section\" id=\"migrate\">\r\n    <div class=\"container\">\r\n      <div class=\"section-head\">\r\n        <span class=\"eyebrow\">迁移指南<\/span>\r\n        <h2>从现有系统迁入，一般两周内完成<\/h2>\r\n        <p>不需要停机窗口，不需要一次性切换。过渡期内老系统继续运行，任何时候都可以回退。<\/p>\r\n      <\/div>\r\n      <div class=\"migrate\">\r\n        <div class=\"m-step\">\r\n          <b>1<\/b>\r\n          <h4>开通账号与项目<\/h4>\r\n          <p>提交邮箱后由人工开通，工作日平均 10 分钟内完成。拿到 API Key 与接入地址约需 10 分钟。<\/p>\r\n        <\/div>\r\n        <div class=\"m-step\">\r\n          <b>2<\/b>\r\n          <h4>接入现有数据源<\/h4>\r\n          <p>Prometheus 直接 <code>remote_write<\/code>；主机指标安装 Agent 即可；日志与调用链用 OpenTelemetry Collector 转发。<\/p>\r\n        <\/div>\r\n        <div class=\"m-step\">\r\n          <b>3<\/b>\r\n          <h4>导入规则与面板<\/h4>\r\n          <p>Grafana 面板 JSON 与 Prometheus 告警规则支持批量导入。PromQL 兼容，表达式无需改写。<\/p>\r\n        <\/div>\r\n        <div class=\"m-step\">\r\n          <b>4<\/b>\r\n          <h4>双写过渡后下线<\/h4>\r\n          <p>并行运行 1 - 2 周比对查询结果，确认一致后停用旧系统。历史数据可随时完整导出。<\/p>\r\n        <\/div>\r\n      <\/div>\r\n      <div class=\"note-bar mt-40\">\r\n        <span class=\"nb-ico\">i<\/span>\r\n        <div>迁移期间提供<b>免费的迁移评估<\/b>：提交现有系统的规模与配置，我们给出摄取量估算与成本测算，通常 1 个工作日内回复。详见<a href=\"about.html#contact\">联系我们<\/a>。<\/div>\r\n      <\/div>\r\n    <\/div>\r\n  <\/section>\r\n<\/main>\r\n\r\n<footer class=\"site-footer\">\r\n  <div class=\"container\">\r\n    <div class=\"foot-grid\">\r\n      <div class=\"foot-brand\">\r\n        <a class=\"brand\" href=\"index.html\">\r\n          <svg class=\"logo\" viewBox=\"0 0 32 32\" aria-hidden=\"true\"><rect width=\"32\" height=\"32\" rx=\"8\" fill=\"url(#glg)\"/><path d=\"M7 19.5c2.6 0 3.2-3.5 5.7-3.5 2.4 0 3 3.5 5.6 3.5 2.5 0 3.2-3.5 5.7-3.5\" stroke=\"#fff\" stroke-width=\"2.2\" fill=\"none\" stroke-linecap=\"round\"/><\/svg>\r\n          观澜数据\r\n        <\/a>\r\n        <p>实时数据采集与可观测性平台，服务 4,000+ 工程团队。<\/p>\r\n        <span class=\"foot-status\"><span class=\"dot\"><\/span>所有系统正常运行<\/span>\r\n      <\/div>\r\n      <div class=\"foot-col\">\r\n        <h4>产品<\/h4>\r\n        <a href=\"products.html#ingest\">观澜采集<\/a>\r\n        <a href=\"products.html#insight\">观澜洞察<\/a>\r\n        <a href=\"products.html#radar\">观澜雷达<\/a>\r\n        <a href=\"pricing.html\">定价<\/a>\r\n      <\/div>\r\n      <div class=\"foot-col\">\r\n        <h4>资源<\/h4>\r\n        <a href=\"docs.html\">开发文档<\/a>\r\n        <a href=\"docs.html#api\">API 参考<\/a>\r\n        <a href=\"help.html\">帮助中心<\/a>\r\n        <a href=\"status.html\">服务状态<\/a>\r\n      <\/div>\r\n      <div class=\"foot-col\">\r\n        <h4>公司<\/h4>\r\n        <a href=\"about.html\">关于我们<\/a>\r\n        <a href=\"about.html#milestones\">发展历程<\/a>\r\n        <a href=\"about.html#contact\">联系我们<\/a>\r\n      <\/div>\r\n      <div class=\"foot-col\">\r\n        <h4>法律<\/h4>\r\n        <a href=\"privacy.html\">隐私政策<\/a>\r\n        <a href=\"terms.html\">服务条款<\/a>\r\n      <\/div>\r\n    <\/div>\r\n    <div class=\"foot-bottom\">\r\n      <span>&copy; 2026 观澜数据（上海）科技有限公司<\/span>\r\n      <span>沪ICP备2026104377号-1<\/span>\r\n    <\/div>\r\n  <\/div>\r\n<\/footer>\r\n\r\n<\/div>\r\n<script>\r\n(function(){\r\n  var t=document.getElementById('menuToggle'),m=document.getElementById('menu');\r\n  if(!t||!m)return;\r\n  t.addEventListener('click',function(){m.classList.toggle('open');t.classList.toggle('open');});\r\n})();\r\n<\/script>\r\n<\/body>\r\n<\/html>\r\n","/status.html":"<!DOCTYPE html>\r\n<html lang=\"zh-CN\">\r\n<head>\r\n<meta charset=\"UTF-8\">\r\n<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">\r\n<meta name=\"description\" content=\"观澜数据服务状态：各组件实时可用性、90 天历史运行情况与近期事件记录。\">\r\n<title>服务状态 - 观澜数据<\/title>\r\n<link rel=\"icon\" href=\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230d7a6f'/%3E%3Cpath d='M7 19c2.6 0 3.2-3 5.7-3 2.4 0 3 3 5.6 3 2.5 0 3.2-3 5.7-3' stroke='white' stroke-width='2.4' fill='none' stroke-linecap='round'/%3E%3C/svg%3E\">\r\n<link rel=\"stylesheet\" href=\"css/style.css\">\r\n<\/head>\r\n<body>\r\n<div class=\"page\">\r\n\r\n<header class=\"site-header\">\r\n  <div class=\"container nav-wrap\">\r\n    <a class=\"brand\" href=\"index.html\">\r\n      <svg class=\"logo\" viewBox=\"0 0 32 32\" aria-hidden=\"true\">\r\n        <defs><linearGradient id=\"glg\" x1=\"0\" y1=\"0\" x2=\"1\" y2=\"1\"><stop offset=\"0\" stop-color=\"#0d9488\"/><stop offset=\"1\" stop-color=\"#0e7490\"/><\/linearGradient><\/defs>\r\n        <rect width=\"32\" height=\"32\" rx=\"8\" fill=\"url(#glg)\"/>\r\n        <path d=\"M7 19.5c2.6 0 3.2-3.5 5.7-3.5 2.4 0 3 3.5 5.6 3.5 2.5 0 3.2-3.5 5.7-3.5\" stroke=\"#fff\" stroke-width=\"2.2\" fill=\"none\" stroke-linecap=\"round\"/>\r\n        <path d=\"M7 13.5c2.6 0 3.2-3 5.7-3 2.4 0 3 3 5.6 3 2.5 0 3.2-3 5.7-3\" stroke=\"rgba(255,255,255,.55)\" stroke-width=\"2.2\" fill=\"none\" stroke-linecap=\"round\"/>\r\n      <\/svg>\r\n      观澜数据\r\n    <\/a>\r\n    <nav>\r\n      <ul class=\"menu\" id=\"menu\">\r\n        <li><a href=\"index.html\">首页<\/a><\/li>\r\n        <li><a href=\"products.html\">产品<\/a><\/li>\r\n        <li><a href=\"docs.html\">文档<\/a><\/li>\r\n        <li><a href=\"pricing.html\">定价<\/a><\/li>\r\n        <li><a href=\"about.html\">关于我们<\/a><\/li>\r\n      <\/ul>\r\n    <\/nav>\r\n    <div class=\"nav-actions\">\r\n      <a class=\"btn btn-ghost btn-sm\" href=\"help.html\">帮助中心<\/a>\r\n      <a class=\"btn btn-primary btn-sm\" href=\"pricing.html\">免费开始<\/a>\r\n      <button class=\"menu-toggle\" id=\"menuToggle\" aria-label=\"打开菜单\">\r\n        <svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\"><path d=\"M4 7h16M4 12h16M4 17h16\"/><\/svg>\r\n      <\/button>\r\n    <\/div>\r\n  <\/div>\r\n<\/header>\r\n\r\n<main class=\"section\" style=\"padding-top:48px\">\r\n  <div class=\"container\" style=\"max-width:860px\">\r\n    <div class=\"section-head\">\r\n      <span class=\"eyebrow\">Service Status<\/span>\r\n      <h2>服务状态<\/h2>\r\n      <p>各组件实时可用性与 90 天历史运行情况。页面每 60 秒自动刷新。<\/p>\r\n    <\/div>\r\n\r\n    <div class=\"status-hero\">\r\n      <div class=\"icon\">\r\n        <svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M20 6L9 17l-5-5\"/><\/svg>\r\n      <\/div>\r\n      <div>\r\n        <b>所有系统正常运行<\/b>\r\n        <span id=\"checkedAt\">最近检查：--<\/span>\r\n      <\/div>\r\n      <form class=\"sub-form\" id=\"subForm\" style=\"margin-left:auto\">\r\n        <input type=\"email\" id=\"subEmail\" placeholder=\"订阅状态更新\" aria-label=\"订阅状态更新邮箱\" required>\r\n        <button class=\"btn btn-ghost btn-sm\" type=\"submit\">订阅<\/button>\r\n      <\/form>\r\n    <\/div>\r\n    <p class=\"sub-ok\" id=\"subOk\" hidden>已订阅。服务状态变更或计划内维护时，我们会向该邮箱发送通知。<\/p>\r\n\r\n    <div class=\"status-list\">\r\n      <div class=\"status-row\">\r\n        <span class=\"name\">API 网关<\/span>\r\n        <span class=\"st\">正常<\/span>\r\n        <span class=\"uptime\" data-uptime=\"99.995\"><\/span>\r\n        <span class=\"pct\">99.99%<\/span>\r\n      <\/div>\r\n      <div class=\"status-row\">\r\n        <span class=\"name\">数据采集<\/span>\r\n        <span class=\"st\">正常<\/span>\r\n        <span class=\"uptime\" data-uptime=\"99.998\"><\/span>\r\n        <span class=\"pct\">99.99%<\/span>\r\n      <\/div>\r\n      <div class=\"status-row\">\r\n        <span class=\"name\">查询引擎<\/span>\r\n        <span class=\"st\">正常<\/span>\r\n        <span class=\"uptime\" data-uptime=\"99.982\"><\/span>\r\n        <span class=\"pct\">99.98%<\/span>\r\n      <\/div>\r\n      <div class=\"status-row\">\r\n        <span class=\"name\">告警通知<\/span>\r\n        <span class=\"st\">正常<\/span>\r\n        <span class=\"uptime\" data-uptime=\"99.999\"><\/span>\r\n        <span class=\"pct\">99.99%<\/span>\r\n      <\/div>\r\n      <div class=\"status-row\">\r\n        <span class=\"name\">控制台<\/span>\r\n        <span class=\"st\">正常<\/span>\r\n        <span class=\"uptime\" data-uptime=\"99.997\"><\/span>\r\n        <span class=\"pct\">99.99%<\/span>\r\n      <\/div>\r\n    <\/div>\r\n\r\n    <h2 style=\"font-size:19px;font-weight:600;margin:40px 0 16px\">近期事件<\/h2>\r\n\r\n    <div class=\"incident\">\r\n      <div class=\"head\">\r\n        <span class=\"lv lv-ok\">已解决<\/span>\r\n        <b>查询引擎短暂延迟升高<\/b>\r\n        <time>2026-10-09<\/time>\r\n      <\/div>\r\n      <p>14:22 - 15:05（UTC+8），部分区域查询 P95 延迟升至 45ms。经定位为一次热点分片重分布，已完成扩容，无数据丢失。事后复盘报告已发布至帮助中心。<\/p>\r\n    <\/div>\r\n\r\n    <div class=\"incident\">\r\n      <div class=\"head\">\r\n        <span class=\"lv lv-ok\">已解决<\/span>\r\n        <b>告警通知延迟<\/b>\r\n        <time>2026-09-21<\/time>\r\n      <\/div>\r\n      <p>09:40 - 10:12（UTC+8），短信通道供应商出现短时拥堵，告警通知延迟约 3 分钟。已切换备用通道并恢复，期间 Webhook 与企业微信渠道未受影响。<\/p>\r\n    <\/div>\r\n\r\n    <div class=\"incident\">\r\n      <div class=\"head\">\r\n        <span class=\"lv lv-ok\">已解决<\/span>\r\n        <b>控制台登录间歇性失败<\/b>\r\n        <time>2026-08-15<\/time>\r\n      <\/div>\r\n      <p>16:05 - 16:33（UTC+8），部分用户在登录时遇到 502 错误。根因为会话服务一次配置推送异常，回滚后恢复。数据面（SDK 上报与查询）全程未受影响。<\/p>\r\n    <\/div>\r\n\r\n    <div class=\"text-center mt-40\">\r\n      <p style=\"color:var(--muted);margin-bottom:14px\">想在故障发生时第一时间收到通知？<\/p>\r\n      <a class=\"btn btn-primary btn-lg\" href=\"help.html\">订阅状态通知<\/a>\r\n    <\/div>\r\n  <\/div>\r\n<\/main>\r\n\r\n<footer class=\"site-footer\">\r\n  <div class=\"container\">\r\n    <div class=\"foot-grid\">\r\n      <div class=\"foot-brand\">\r\n        <a class=\"brand\" href=\"index.html\">\r\n          <svg class=\"logo\" viewBox=\"0 0 32 32\" aria-hidden=\"true\"><rect width=\"32\" height=\"32\" rx=\"8\" fill=\"url(#glg)\"/><path d=\"M7 19.5c2.6 0 3.2-3.5 5.7-3.5 2.4 0 3 3.5 5.6 3.5 2.5 0 3.2-3.5 5.7-3.5\" stroke=\"#fff\" stroke-width=\"2.2\" fill=\"none\" stroke-linecap=\"round\"/><\/svg>\r\n          观澜数据\r\n        <\/a>\r\n        <p>实时数据采集与可观测性平台，服务 4,000+ 工程团队。<\/p>\r\n        <span class=\"foot-status\"><span class=\"dot\"><\/span>所有系统正常运行<\/span>\r\n      <\/div>\r\n      <div class=\"foot-col\">\r\n        <h4>产品<\/h4>\r\n        <a href=\"products.html#ingest\">观澜采集<\/a>\r\n        <a href=\"products.html#insight\">观澜洞察<\/a>\r\n        <a href=\"products.html#radar\">观澜雷达<\/a>\r\n        <a href=\"pricing.html\">定价<\/a>\r\n      <\/div>\r\n      <div class=\"foot-col\">\r\n        <h4>资源<\/h4>\r\n        <a href=\"docs.html\">开发文档<\/a>\r\n        <a href=\"docs.html#api\">API 参考<\/a>\r\n        <a href=\"help.html\">帮助中心<\/a>\r\n        <a href=\"status.html\">服务状态<\/a>\r\n      <\/div>\r\n      <div class=\"foot-col\">\r\n        <h4>公司<\/h4>\r\n        <a href=\"about.html\">关于我们<\/a>\r\n        <a href=\"about.html#milestones\">发展历程<\/a>\r\n        <a href=\"about.html#contact\">联系我们<\/a>\r\n      <\/div>\r\n      <div class=\"foot-col\">\r\n        <h4>法律<\/h4>\r\n        <a href=\"privacy.html\">隐私政策<\/a>\r\n        <a href=\"terms.html\">服务条款<\/a>\r\n      <\/div>\r\n    <\/div>\r\n    <div class=\"foot-bottom\">\r\n      <span>&copy; 2026 观澜数据（上海）科技有限公司<\/span>\r\n      <span>沪ICP备2026104377号-1<\/span>\r\n    <\/div>\r\n  <\/div>\r\n<\/footer>\r\n\r\n<\/div>\r\n<script>\r\n(function(){\r\n  var t=document.getElementById('menuToggle'),m=document.getElementById('menu');\r\n  if(!t||!m)return;\r\n  t.addEventListener('click',function(){m.classList.toggle('open');t.classList.toggle('open');});\r\n})();\r\n\r\n/* 最近检查时间 */\r\n(function(){\r\n  var el=document.getElementById('checkedAt');\r\n  function tick(){\r\n    var d=new Date();\r\n    var p=n=>String(n).padStart(2,'0');\r\n    el.textContent='最近检查：'+d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())+' '+p(d.getHours())+':'+p(d.getMinutes())+':'+p(d.getSeconds());\r\n  }\r\n  tick();setInterval(tick,1000);\r\n})();\r\n\r\n/* 生成 90 天可用性条 */\r\n(function(){\r\n  document.querySelectorAll('.uptime').forEach(function(box){\r\n    var html='';\r\n    for(var i=0;i<90;i++){\r\n      var h=Math.max(35,60+Math.random()*40);\r\n      html+='<i style=\"height:'+h+'%\"><\/i>';\r\n    }\r\n    box.innerHTML=html;\r\n  });\r\n})();\r\n/* 订阅状态更新 */\r\n(function(){\r\n  var f=document.getElementById('subForm'),ok=document.getElementById('subOk');\r\n  if(!f||!ok)return;\r\n  f.addEventListener('submit',function(e){\r\n    e.preventDefault();\r\n    var v=document.getElementById('subEmail').value.trim();\r\n    if(!v||v.indexOf('@')<1){document.getElementById('subEmail').focus();return;}\r\n    ok.hidden=false;\r\n    f.style.display='none';\r\n  });\r\n})();\r\n<\/script>\r\n<\/body>\r\n<\/html>\r\n","/terms.html":"<!DOCTYPE html>\r\n<html lang=\"zh-CN\">\r\n<head>\r\n<meta charset=\"UTF-8\">\r\n<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">\r\n<meta name=\"description\" content=\"观澜数据服务条款：使用观澜数据服务的权利与义务，包括账户、可接受使用、订阅付费与责任限制条款。\">\r\n<title>服务条款 - 观澜数据<\/title>\r\n<link rel=\"icon\" href=\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230d7a6f'/%3E%3Cpath d='M7 19c2.6 0 3.2-3 5.7-3 2.4 0 3 3 5.6 3 2.5 0 3.2-3 5.7-3' stroke='white' stroke-width='2.4' fill='none' stroke-linecap='round'/%3E%3C/svg%3E\">\r\n<link rel=\"stylesheet\" href=\"css/style.css\">\r\n<\/head>\r\n<body>\r\n<div class=\"page\">\r\n\r\n<header class=\"site-header\">\r\n  <div class=\"container nav-wrap\">\r\n    <a class=\"brand\" href=\"index.html\">\r\n      <svg class=\"logo\" viewBox=\"0 0 32 32\" aria-hidden=\"true\">\r\n        <defs><linearGradient id=\"glg\" x1=\"0\" y1=\"0\" x2=\"1\" y2=\"1\"><stop offset=\"0\" stop-color=\"#0d9488\"/><stop offset=\"1\" stop-color=\"#0e7490\"/><\/linearGradient><\/defs>\r\n        <rect width=\"32\" height=\"32\" rx=\"8\" fill=\"url(#glg)\"/>\r\n        <path d=\"M7 19.5c2.6 0 3.2-3.5 5.7-3.5 2.4 0 3 3.5 5.6 3.5 2.5 0 3.2-3.5 5.7-3.5\" stroke=\"#fff\" stroke-width=\"2.2\" fill=\"none\" stroke-linecap=\"round\"/>\r\n        <path d=\"M7 13.5c2.6 0 3.2-3 5.7-3 2.4 0 3 3 5.6 3 2.5 0 3.2-3 5.7-3\" stroke=\"rgba(255,255,255,.55)\" stroke-width=\"2.2\" fill=\"none\" stroke-linecap=\"round\"/>\r\n      <\/svg>\r\n      观澜数据\r\n    <\/a>\r\n    <nav>\r\n      <ul class=\"menu\" id=\"menu\">\r\n        <li><a href=\"index.html\">首页<\/a><\/li>\r\n        <li><a href=\"products.html\">产品<\/a><\/li>\r\n        <li><a href=\"docs.html\">文档<\/a><\/li>\r\n        <li><a href=\"pricing.html\">定价<\/a><\/li>\r\n        <li><a href=\"about.html\">关于我们<\/a><\/li>\r\n      <\/ul>\r\n    <\/nav>\r\n    <div class=\"nav-actions\">\r\n      <a class=\"btn btn-ghost btn-sm\" href=\"help.html\">帮助中心<\/a>\r\n      <a class=\"btn btn-primary btn-sm\" href=\"pricing.html\">免费开始<\/a>\r\n      <button class=\"menu-toggle\" id=\"menuToggle\" aria-label=\"打开菜单\">\r\n        <svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\"><path d=\"M4 7h16M4 12h16M4 17h16\"/><\/svg>\r\n      <\/button>\r\n    <\/div>\r\n  <\/div>\r\n<\/header>\r\n\r\n<main class=\"section\" style=\"padding-top:48px\">\r\n  <div class=\"container\">\r\n    <div class=\"legal-layout\">\r\n\r\n      <aside class=\"legal-toc\">\r\n        <h4>本页目录<\/h4>\r\n        <a href=\"#s1\">1. 服务说明<\/a>\r\n        <a href=\"#s2\">2. 账户与注册<\/a>\r\n        <a href=\"#s3\">3. 可接受使用<\/a>\r\n        <a href=\"#s4\">4. 订阅与付费<\/a>\r\n        <a href=\"#s5\">5. 知识产权<\/a>\r\n        <a href=\"#s6\">6. 责任限制<\/a>\r\n        <a href=\"#s7\">7. 服务终止<\/a>\r\n        <a href=\"#s8\">8. 适用法律<\/a>\r\n      <\/aside>\r\n\r\n      <article class=\"legal-body\">\r\n        <h1>服务条款<\/h1>\r\n        <p class=\"meta\">生效日期：2026 年 1 月 1 日 · 版本：v3.2<\/p>\r\n\r\n        <p>欢迎使用观澜数据。本条款是你与观澜数据（上海）科技有限公司之间就使用观澜数据服务所订立的协议。注册账户或使用服务即表示你已阅读并同意本条款。<\/p>\r\n\r\n        <h2 id=\"s1\">1. 服务说明<\/h2>\r\n        <p>观澜数据提供实时数据采集、存储、查询分析与告警服务，具体功能以你所订阅版本及控制台展示为准。我们持续改进服务，功能调整将通过版本说明或站内通知提前告知。<\/p>\r\n\r\n        <h2 id=\"s2\">2. 账户与注册<\/h2>\r\n        <ul>\r\n          <li>你应提供真实、准确的注册信息，并及时更新；<\/li>\r\n          <li>账户仅限你及你授权的组织成员使用，不得转借、出售或转让；<\/li>\r\n          <li>你对账户下发生的一切操作负责，请妥善保管凭证并开启双因素认证；<\/li>\r\n          <li>发现账户异常时，应立即通过<a href=\"about.html#contact\" style=\"color:var(--teal)\">联系我们<\/a>通知我们。<\/li>\r\n        <\/ul>\r\n\r\n        <h2 id=\"s3\">3. 可接受使用<\/h2>\r\n        <p>使用服务时，你不得实施以下行为：<\/p>\r\n        <ul>\r\n          <li>上传、处理违反法律法规或侵犯第三方权利的数据；<\/li>\r\n          <li>规避、破解或干扰服务的安全机制与配额限制；<\/li>\r\n          <li>对服务平台进行未经授权的压力测试、渗透测试或漏洞扫描；<\/li>\r\n          <li>利用服务发送垃圾信息、传播恶意代码或实施网络攻击；<\/li>\r\n          <li>以任何方式破坏服务的正常运行或影响其他用户使用。<\/li>\r\n        <\/ul>\r\n        <p>违反上述约定的，我们有权中止或终止相关账户的服务，并保留追究法律责任的权利。<\/p>\r\n\r\n        <h2 id=\"s4\">4. 订阅与付费<\/h2>\r\n        <ul>\r\n          <li>付费订阅按所选版本与周期计费，具体以<a href=\"pricing.html\" style=\"color:var(--teal)\">定价页<\/a>为准；<\/li>\r\n          <li>订阅期内可随时升级，降级于下个计费周期生效；<\/li>\r\n          <li>除法律另有规定外，已支付的费用不予退还；<\/li>\r\n          <li>免费版配额调整将提前 30 天公告。<\/li>\r\n        <\/ul>\r\n\r\n        <h2 id=\"s5\">5. 知识产权<\/h2>\r\n        <p>服务平台、软件、文档与商标的知识产权归我们或相应权利人所有。你上报至平台的业务数据的所有权归你。我们不会将你的业务数据用于模型训练或对外提供。<\/p>\r\n\r\n        <h2 id=\"s6\">6. 责任限制<\/h2>\r\n        <p>我们按\"现状\"提供服务，在法律允许的最大范围内，不对间接损失、数据丢失或利润损失承担责任。免费版服务不适用 SLA 承诺。任何情况下，我们的累计赔偿责任不超过你在事件发生前 12 个月内支付的费用总额。<\/p>\r\n\r\n        <h2 id=\"s7\">7. 服务终止<\/h2>\r\n        <p>你可以随时在控制台删除账户。账户删除后，你的数据将在 30 天冷静期后彻底清除（法律要求保留的除外）。我们保留在你严重违反本条款时终止服务的权利。<\/p>\r\n\r\n        <h2 id=\"s8\">8. 适用法律<\/h2>\r\n        <p>本条款适用中华人民共和国法律。因本条款产生的争议，双方应先友好协商；协商不成的，任何一方可向我们所在地有管辖权的人民法院提起诉讼。<\/p>\r\n      <\/article>\r\n    <\/div>\r\n  <\/div>\r\n<\/main>\r\n\r\n<footer class=\"site-footer\">\r\n  <div class=\"container\">\r\n    <div class=\"foot-grid\">\r\n      <div class=\"foot-brand\">\r\n        <a class=\"brand\" href=\"index.html\">\r\n          <svg class=\"logo\" viewBox=\"0 0 32 32\" aria-hidden=\"true\"><rect width=\"32\" height=\"32\" rx=\"8\" fill=\"url(#glg)\"/><path d=\"M7 19.5c2.6 0 3.2-3.5 5.7-3.5 2.4 0 3 3.5 5.6 3.5 2.5 0 3.2-3.5 5.7-3.5\" stroke=\"#fff\" stroke-width=\"2.2\" fill=\"none\" stroke-linecap=\"round\"/><\/svg>\r\n          观澜数据\r\n        <\/a>\r\n        <p>实时数据采集与可观测性平台，服务 4,000+ 工程团队。<\/p>\r\n        <span class=\"foot-status\"><span class=\"dot\"><\/span>所有系统正常运行<\/span>\r\n      <\/div>\r\n      <div class=\"foot-col\">\r\n        <h4>产品<\/h4>\r\n        <a href=\"products.html#ingest\">观澜采集<\/a>\r\n        <a href=\"products.html#insight\">观澜洞察<\/a>\r\n        <a href=\"products.html#radar\">观澜雷达<\/a>\r\n        <a href=\"pricing.html\">定价<\/a>\r\n      <\/div>\r\n      <div class=\"foot-col\">\r\n        <h4>资源<\/h4>\r\n        <a href=\"docs.html\">开发文档<\/a>\r\n        <a href=\"docs.html#api\">API 参考<\/a>\r\n        <a href=\"help.html\">帮助中心<\/a>\r\n        <a href=\"status.html\">服务状态<\/a>\r\n      <\/div>\r\n      <div class=\"foot-col\">\r\n        <h4>公司<\/h4>\r\n        <a href=\"about.html\">关于我们<\/a>\r\n        <a href=\"about.html#milestones\">发展历程<\/a>\r\n        <a href=\"about.html#contact\">联系我们<\/a>\r\n      <\/div>\r\n      <div class=\"foot-col\">\r\n        <h4>法律<\/h4>\r\n        <a href=\"privacy.html\">隐私政策<\/a>\r\n        <a href=\"terms.html\">服务条款<\/a>\r\n      <\/div>\r\n    <\/div>\r\n    <div class=\"foot-bottom\">\r\n      <span>&copy; 2026 观澜数据（上海）科技有限公司<\/span>\r\n      <span>沪ICP备2026104377号-1<\/span>\r\n    <\/div>\r\n  <\/div>\r\n<\/footer>\r\n\r\n<\/div>\r\n<script>\r\n(function(){\r\n  var t=document.getElementById('menuToggle'),m=document.getElementById('menu');\r\n  if(!t||!m)return;\r\n  t.addEventListener('click',function(){m.classList.toggle('open');t.classList.toggle('open');});\r\n})();\r\n<\/script>\r\n<\/body>\r\n<\/html>\r\n"};

const __PANEL = {"/index.html":"<!DOCTYPE html>\n<html lang=\"zh-CN\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">\n<meta name=\"robots\" content=\"noindex,nofollow\">\n<meta name=\"color-scheme\" content=\"light dark\">\n<title>SuperEdge Pro 节点配置系统<\/title>\n<script>\n(function () {\n  try {\n    var pref = localStorage.getItem('ui-theme');\n    var sys = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;\n    if (pref === 'dark' || (pref !== 'light' && sys)) document.documentElement.classList.add('theme-dark');\n  } catch (e) {}\n})();\n<\/script>\n<!--__STYLE__-->\n<\/head>\n<body>\n<div class=\"backdrop\" aria-hidden=\"true\"><\/div>\n\n<header class=\"topbar\">\n  <div class=\"brand\">\n    <span class=\"mark\" aria-hidden=\"true\"><\/span>\n    <span class=\"brand-name\">SuperEdge Pro 节点配置系统<\/span>\n    <span class=\"chip\">私有面板<\/span>\n  <\/div>\n  <div class=\"top-actions\">\n    <div class=\"tool-menu-wrap\" id=\"tool-menu-wrap\">\n      <button type=\"button\" id=\"tool-menu-btn\" class=\"ghost small\" aria-haspopup=\"true\" aria-expanded=\"false\" title=\"打开本地辅助工具\">工具<\/button>\n      <div id=\"tool-menu\" class=\"tool-menu\" hidden>\n        <button type=\"button\" id=\"tool-token-btn\" class=\"tool-menu-item\">Token 工具<\/button>\n      <\/div>\n    <\/div>\n    <button type=\"button\" id=\"theme-btn\" class=\"ghost small\" title=\"切换外观主题：自动跟随系统 / 明亮 / 暗色\">自动<\/button>\n    <span id=\"top-state\" class=\"pill ok\">已生成<\/span>\n    <button type=\"button\" id=\"lock-btn\" class=\"ghost small\" title=\"退出登录：注销服务端会话并返回口令登录页\">退出登录<\/button>\n  <\/div>\n<\/header>\n\n<main class=\"shell\">\n  <div class=\"workspace\">\n\n    <nav class=\"rail\" aria-label=\"配置分区导航\">\n      <p class=\"rail-title\">配置流程<\/p>\n      <a class=\"rail-item is-active\" href=\"#sec-id\"><span class=\"idx\">01<\/span><span class=\"txt\">身份概览<\/span><\/a>\n      <a class=\"rail-item\" href=\"#sec-access\"><span class=\"idx\">02<\/span><span class=\"txt\">出站方式<\/span><\/a>\n      <a class=\"rail-item\" href=\"#sec-node\"><span class=\"idx\">03<\/span><span class=\"txt\">节点标识<\/span><\/a>\n      <a class=\"rail-item\" href=\"#sec-transport\"><span class=\"idx\">04<\/span><span class=\"txt\">传输档位<\/span><\/a>\n      <div class=\"rail-note\">\n        <p>四步配置法<\/p>\n        <span>选协议与出站 → 填优选与路径 → 点生成链接 → 复制或扫码导入客户端。<\/span>\n      <\/div>\n      <div class=\"rail-foot\">\n        <span class=\"rail-ver\">v__APP_VER__<\/span>\n        <span>本地计算<\/span>\n      <\/div>\n    <\/nav>\n\n    <div class=\"stack\">\n\n      <section class=\"hero\" aria-label=\"系统简介与使用指南\">\n        <div class=\"hero-top\">\n          <div>\n            <span class=\"eyebrow\">SUPEREDGE PRO · PRIVATE CONSOLE<\/span>\n            <h1>节点接入与出站配置<\/h1>\n            <p class=\"hero-sub\">本页面用于组合协议、出站线路、优选地址与传输档位，实时生成 VLESS / Trojan 分享链接、手动配置 Path、sing-box / Xray 出站配置与二维码。所有参数拼装与 Token 编码均在你的浏览器本地完成，不会自动修改线上 Worker 配置。<\/p>\n          <\/div>\n        <\/div>\n        <div class=\"steps\" aria-label=\"四步操作指引\">\n          <div class=\"step\"><b>1<\/b><div><strong>选协议与出站<\/strong><span>确定客户端连入协议与目标流量的出口线路<\/span><\/div><\/div>\n          <div class=\"step\"><b>2<\/b><div><strong>定优选与档位<\/strong><span>按需填写优选 IP / 域名，选择传输调优档位<\/span><\/div><\/div>\n          <div class=\"step\"><b>3<\/b><div><strong>生成与校验<\/strong><span>修改后点击「生成链接」，确认状态为「已生成」<\/span><\/div><\/div>\n          <div class=\"step\"><b>4<\/b><div><strong>导入客户端<\/strong><span>复制链接、下载 JSON，或点击按钮生成二维码<\/span><\/div><\/div>\n        <\/div>\n        <details class=\"guide\">\n          <summary>展开完整使用说明、平台限制与安全须知<\/summary>\n          <div class=\"guide-grid\">\n            <div class=\"guide-item\">\n              <h3>面板改了配置，线上会跟着变吗？<\/h3>\n              <p>不会。本页只根据当前表单生成客户端连接参数。服务端默认凭据来自部署时的 <code>CFG<\/code> 配置块（UUID、密码、接入路径前缀、档位数值）；出站策略与传输档位则写在链接的 Path 里，由客户端连接时带给服务端动态执行。只有改代码顶部的 <code>CFG<\/code> 并重新部署，才会改变服务端默认凭据与可用路径。<\/p>\n            <\/div>\n            <div class=\"guide-item\">\n              <h3>为什么要中转？直连不是最快吗？<\/h3>\n              <p>直连确实延迟最低、出口为 Cloudflare 边缘节点；但 Workers 的 <code>cloudflare:sockets<\/code> TCP 出站无法直接连通 Cloudflare 自有网段的 IP，访问这类目标时直连必败。备用出站（s5 / h / ip）会在直连失败时接管连接；全局出站（g5 / gh）则让所有流量固定走你的代理出口。<\/p>\n            <\/div>\n            <div class=\"guide-item\">\n              <h3>登录状态与自动退出登录规则<\/h3>\n              <p>登录口令在服务端校验，通过后下发 HMAC 签名会话 Cookie（HttpOnly，12 小时有效）。页面连续 15 分钟无键盘鼠标操作会自动退出登录并回到登录页；点右上角「退出登录」可立即结束会话。同一来源 IP 10 分钟内口令错误达 10 次会被限流。<\/p>\n            <\/div>\n            <div class=\"guide-item\">\n              <h3>外部请求与数据边界<\/h3>\n              <p>面板不加载任何外部脚本、字体或图片。唯一的外发请求发生在你主动点击「生成二维码」时：当前完整节点链接会作为参数发送给你自建的接口 <code>qr.tgds.eu.org<\/code> 换取 SVG 图片。右上角「Token 工具」完全离线运行，不发任何网络请求。<\/p>\n            <\/div>\n          <\/div>\n        <\/details>\n      <\/section>\n\n      <section class=\"block\" id=\"sec-id\" aria-labelledby=\"h-id\">\n        <header class=\"block-head\">\n          <div>\n            <span class=\"idx-line\">01 / 身份概览<\/span>\n            <h2 id=\"h-id\">协议选择与节点凭据<\/h2>\n            <p class=\"block-sub\">选择导出链接所用的协议类型，并核对本节点的认证凭据与域名信息。<\/p>\n          <\/div>\n          <span id=\"proto-tag\" class=\"tag ok\">VLESS<\/span>\n        <\/header>\n\n        <div class=\"field\">\n          <label id=\"proto-label\">链接协议<\/label>\n          <div class=\"picker two\" role=\"radiogroup\" aria-labelledby=\"proto-label\">\n            <label class=\"opt\"><input type=\"radio\" name=\"proto\" value=\"vless\" data-label=\"VLESS\" checked><span class=\"opt-body\"><b>VLESS<\/b><em>UUID 鉴权 · 客户端兼容最广<\/em><\/span><\/label>\n            <label class=\"opt\"><input type=\"radio\" name=\"proto\" value=\"trojan\" data-label=\"Trojan\"><span class=\"opt-body\"><b>Trojan<\/b><em>密码鉴权 · 协议头模拟 HTTPS<\/em><\/span><\/label>\n          <\/div>\n          <p class=\"help\">两种协议共用同一组接入路径，服务端按首包内容自动识别（VLESS 看首段 UUID，Trojan 看密码的 SHA-224 十六进制摘要），因此切换协议无需重新部署 Worker。这里的选择只决定生成哪种分享链接、二维码与导出 JSON。<\/p>\n        <\/div>\n\n        <div class=\"facts\">\n          <div class=\"fact wide\">\n            <span class=\"k\" id=\"id-cred-key\">节点 UUID<\/span>\n            <code id=\"id-uuid\"><\/code>\n            <button type=\"button\" id=\"id-eye\" class=\"mini\" title=\"显示凭据，10 秒后自动恢复打码\">显示<\/button>\n            <button type=\"button\" id=\"cp-cred\" class=\"mini\">复制<\/button>\n          <\/div>\n          <div class=\"fact\">\n            <span class=\"k\">面板域名（SNI / Host）<\/span>\n            <code id=\"id-host\"><\/code>\n          <\/div>\n          <div class=\"fact\">\n            <span class=\"k\">客户端连接地址<\/span>\n            <code id=\"id-server\">未生成<\/code>\n          <\/div>\n        <\/div>\n        <div class=\"fact-notes\">\n          <p><b>凭据保护：<\/b>UUID / 密码默认打码显示，点击「显示」查看明文后会在 10 秒后自动隐藏，避免屏幕共享或旁人路过时泄露。<\/p>\n          <p><b>两个地址的区别：<\/b>「面板域名（SNI / Host）」是 TLS 证书校验的 SNI 与 WebSocket 的 Host 头（固定为你的 Worker 域名）；「客户端连接地址」是客户端 TCP 真正拨号的服务器地址，可在下方第 03 区改为优选 IP 或优选域名。<\/p>\n        <\/div>\n      <\/section>\n\n      <section class=\"block\" id=\"sec-access\" aria-labelledby=\"h-access\">\n        <header class=\"block-head\">\n          <div>\n            <span class=\"idx-line\">02 / 出站方式<\/span>\n            <h2 id=\"h-access\">目标流量的出口线路<\/h2>\n            <p class=\"block-sub\">决定服务端把流量发往哪里。面板按单选生成策略参数，天然避免参数互斥导致的握手 404。<\/p>\n          <\/div>\n          <span class=\"tag\">单选<\/span>\n        <\/header>\n\n        <div class=\"picker\" id=\"ptype-group\" role=\"radiogroup\" aria-labelledby=\"h-access\">\n          <label class=\"opt\"><input type=\"radio\" name=\"ptype\" value=\"direct\" data-label=\"纯直连\" checked><span class=\"opt-body\"><b>纯直连<\/b><em>出口为 Cloudflare 节点 · 延迟最低<\/em><\/span><\/label>\n          <label class=\"opt\"><input type=\"radio\" name=\"ptype\" value=\"ip\" data-label=\"proxyip 中转\"><span class=\"opt-body\"><b>proxyip 中转<\/b><em>直连失败时改走中转站<\/em><\/span><\/label>\n          <label class=\"opt\"><input type=\"radio\" name=\"ptype\" value=\"s5\" data-label=\"SOCKS5 备用\"><span class=\"opt-body\"><b>SOCKS5 备用<\/b><em>直连优先 · 代理自动接管<\/em><\/span><\/label>\n          <label class=\"opt\"><input type=\"radio\" name=\"ptype\" value=\"h\" data-label=\"HTTP 备用\"><span class=\"opt-body\"><b>HTTP 备用<\/b><em>直连优先 · HTTP 代理接管<\/em><\/span><\/label>\n          <label class=\"opt\"><input type=\"radio\" name=\"ptype\" value=\"g5\" data-label=\"SOCKS5 全局\"><span class=\"opt-body\"><b>SOCKS5 全局<\/b><em>全部流量走代理 · 固定出口 IP<\/em><\/span><\/label>\n          <label class=\"opt\"><input type=\"radio\" name=\"ptype\" value=\"gh\" data-label=\"HTTP 全局\"><span class=\"opt-body\"><b>HTTP 全局<\/b><em>全部流量走代理 · 固定出口 IP<\/em><\/span><\/label>\n        <\/div>\n\n        <div id=\"ptype-hint\" class=\"hint-box rich\"><\/div>\n\n        <div id=\"f-ip\" class=\"collapse\">\n          <div class=\"field\">\n            <label for=\"ip-host\">proxyip 中转地址<\/label>\n            <input id=\"ip-host\" type=\"text\" placeholder=\"例如 1.2.3.4:443 或 proxy.example.com:443\" autocomplete=\"off\" spellcheck=\"false\">\n            <p class=\"help\">proxyip 是一台纯 TCP 透传转发机，只搬运原始字节、不解代理协议。当目标托管在 Cloudflare 上导致直连失败时，由它代为连接目标。支持域名或 IPv4/IPv6（IPv6 写 [地址]:端口）；不写端口默认使用 443。<\/p>\n          <\/div>\n          <div class=\"fmt-row\"><span>格式示例：<\/span><code>1.2.3.4:443<\/code><code>proxy.example.com:443<\/code><code>[2001:db8::1]:443<\/code><\/div>\n        <\/div>\n\n        <div id=\"f-proxy\" class=\"collapse\">\n          <div class=\"sub-head\">\n            <span>代理服务器与认证信息<\/span>\n            <span id=\"pscheme-wrap\" class=\"pscheme\" hidden>\n              <label><input type=\"radio\" name=\"pscheme\" value=\"http\" checked> http:// 明文<\/label>\n              <label><input type=\"radio\" name=\"pscheme\" value=\"https\"> https:// TLS<\/label>\n            <\/span>\n            <span id=\"s5scheme-wrap\" class=\"pscheme\" hidden>\n              <label><input type=\"radio\" name=\"s5scheme\" value=\"socks5\" checked> socks5://<\/label>\n              <label><input type=\"radio\" name=\"s5scheme\" value=\"socks5h\"> socks5h://<\/label>\n            <\/span>\n          <\/div>\n          <div class=\"field\">\n            <label for=\"pr-link\">快捷粘贴代理链接（可选，自动填充下方三栏）<\/label>\n            <input id=\"pr-link\" type=\"text\" placeholder=\"socks5://user:pass@host:port\" autocomplete=\"off\" spellcheck=\"false\">\n            <p class=\"help\">支持 socks5://、socks5h://（两者等价，域名均交由代理端解析）、http://、https://，粘贴栏需要带协议头才识别；如果只有纯 host:port，请直接填到下方「代理地址」栏（未写端口时自动补默认端口）。粘贴后会自动切换到对应的 SOCKS5 / HTTP 卡片并选中相同的协议写法，同时保留当前「备用」或「全局」属性。<\/p>\n          <\/div>\n          <div class=\"row\">\n            <div class=\"field grow\">\n              <label for=\"pr-host\">代理地址（host:port）<\/label>\n              <input id=\"pr-host\" type=\"text\" placeholder=\"1.2.3.4:1080 或 [IPv6]:端口\" autocomplete=\"off\" spellcheck=\"false\">\n            <\/div>\n            <div class=\"field\">\n              <label for=\"pr-user\">用户名<\/label>\n              <input id=\"pr-user\" type=\"text\" placeholder=\"可留空（免密）\" autocomplete=\"off\" spellcheck=\"false\">\n            <\/div>\n            <div class=\"field\">\n              <label for=\"pr-pass\">密码<\/label>\n              <input id=\"pr-pass\" type=\"text\" placeholder=\"可留空\" autocomplete=\"off\" spellcheck=\"false\">\n            <\/div>\n          <\/div>\n          <ul class=\"help-list\">\n            <li><b>地址与端口：<\/b>填纯主机名 / IP 时，服务端自动补默认端口（SOCKS5 为 1080，HTTP 为 8080）。IPv6 必须带英文方括号，如 [2001:db8::1]:1080，端口范围限 1–65535。<\/li>\n            <li><b>免密可用：<\/b>用户名和密码全部留空即按无认证连接（SOCKS5 只声明免密方法，HTTP 不携带 Proxy-Authorization 头）；仅填用户名不填密码同样支持。<\/li>\n            <li><b>特殊字符：<\/b>密码中的 @、:、/、% 或中文等非 ASCII 字符请直接填原文，面板生成时会自动 URL 编码，切勿手工预先编码导致二次转义。<\/li>\n            <li><b>SOCKS5 协议写法：<\/b>卡片上方可选 socks5:// 或 socks5h://。在本项目中两者完全等价，目标域名一律交给代理解析，链接里只会按所选写法输出前缀，连接行为没有区别。<\/li>\n            <li><b>HTTPS 代理须知：<\/b>切到 https:// 后，Worker 与代理之间走 TLS 加密，但 Cloudflare 会严格校验代理服务器证书——自签证书或证书域名不匹配的代理会握手失败，必须改回 http://。<\/li>\n          <\/ul>\n        <\/div>\n\n        <details class=\"fold\">\n          <summary>六种出站方式横向对比（触发时机 / 出口 IP / 域名解析位置）<\/summary>\n          <div class=\"table-wrap\">\n            <table class=\"cmp-table\">\n              <thead>\n                <tr><th>方式<\/th><th>何时使用<\/th><th>对外出口 IP<\/th><th>目标域名在哪解析<\/th><th>适合场景<\/th><\/tr>\n              <\/thead>\n              <tbody>\n                <tr><td>纯直连<\/td><td>始终直连<\/td><td>Cloudflare 节点 IP<\/td><td>Cloudflare 侧<\/td><td>普通网站、非 CF 托管目标，追求最低延迟<\/td><\/tr>\n                <tr><td>proxyip 中转<\/td><td>直连失败或竞速胜出<\/td><td>proxyip 服务器 IP<\/td><td>Cloudflare 侧连 proxyip<\/td><td>访问托管在 Cloudflare 的网站（如部分 CF 反向代理站）<\/td><\/tr>\n                <tr><td>SOCKS5 备用<\/td><td>与直连错峰竞速，直连失败优先<\/td><td>直连为 Cloudflare，代理为代理 IP<\/td><td>SOCKS5 代理端<\/td><td>日常主力，兼顾直连速度与代理备用<\/td><\/tr>\n                <tr><td>HTTP 备用<\/td><td>与直连错峰竞速，直连失败优先<\/td><td>直连为 Cloudflare，代理为代理 IP<\/td><td>HTTP 代理端（CONNECT）<\/td><td>手头只有 HTTP CONNECT 代理时使用<\/td><\/tr>\n                <tr><td>SOCKS5 全局<\/td><td>所有连接强制走代理<\/td><td>固定为 SOCKS5 出口 IP<\/td><td>SOCKS5 代理端<\/td><td>要求出口 IP 纯净固定、隐藏 CF 节点特征<\/td><\/tr>\n                <tr><td>HTTP 全局<\/td><td>所有连接强制走代理<\/td><td>固定为 HTTP 出口 IP<\/td><td>HTTP 代理端（CONNECT）<\/td><td>只有 HTTP 代理但要求所有流量固定出口<\/td><\/tr>\n              <\/tbody>\n            <\/table>\n          <\/div>\n          <p class=\"fold-note\">手动拼 Path 查询串时注意互斥规则：g5 与 gh 不能同时写，g5/gh 不能与 s5、h、ip 混写，键与别名（如 s5 和 socks5）也不能同时非空，否则服务端直接返回 404，绝不静默退回直连。而 s5、h、ip 三种局部备用之间可以并存竞速。<\/p>\n        <\/details>\n      <\/section>\n\n      <section class=\"block\" id=\"sec-node\" aria-labelledby=\"h-node\">\n        <header class=\"block-head\">\n          <div>\n            <span class=\"idx-line\">03 / 节点标识<\/span>\n            <h2 id=\"h-node\">客户端显示名称与连接地址<\/h2>\n            <p class=\"block-sub\">只影响客户端「拨哪个地址、叫什么名字」，不改变 TLS 校验与伪装 Host。<\/p>\n          <\/div>\n        <\/header>\n        <div class=\"field\">\n          <label for=\"nm\">节点备注名称（写入链接 # 后缀）<\/label>\n          <input id=\"nm\" type=\"text\" placeholder=\"留空则默认使用当前 Worker 域名\" autocomplete=\"off\">\n          <p class=\"help\">决定客户端节点列表里显示的名字，例如「香港-电信优选-均衡」。留空时自动取当前域名；特殊字符与中文会自动 URL 编码，不影响连接参数。导出 JSON 时节点名会清理特殊字符后作为出站 tag 与文件名。<\/p>\n        <\/div>\n        <div class=\"row\">\n          <div class=\"field grow\">\n            <label for=\"sv-addr\">自定义服务器地址（优选 IP / 优选域名）<\/label>\n            <input id=\"sv-addr\" type=\"text\" placeholder=\"留空使用当前 Worker 域名，也可填优选 IP 或域名\" autocomplete=\"off\" spellcheck=\"false\">\n          <\/div>\n          <div class=\"field narrow\">\n            <label for=\"sv-port\">HTTPS 端口<\/label>\n            <input id=\"sv-port\" type=\"text\" inputmode=\"numeric\" placeholder=\"443\" autocomplete=\"off\">\n          <\/div>\n        <\/div>\n        <p class=\"help\">用于「优选接入」：填入离你最近的 Cloudflare 优选 IP 或优选域名，客户端就拨这个地址，而 TLS SNI 与 WS Host 仍指向你的真实 Worker 域名，证书校验照常通过。地址栏支持直接粘贴带协议的网址或「域名:端口」，端口会被自动拆到右侧；IPv6 裸地址会自动补方括号。端口限 1–65535，Cloudflare HTTPS 常用端口为 443、2053、2083、2087、2096、8443。<\/p>\n        <div id=\"sv-err\" class=\"err\"><\/div>\n\n        <div class=\"fixed-box\">\n          <div class=\"fixed-title\">链接中固定写入的安全与传输参数（不可在此页修改）<\/div>\n          <div class=\"fixed-grid\">\n            <div><span>传输协议<\/span><code>type=ws<\/code><\/div>\n            <div><span>TLS 加密<\/span><code>security=tls<\/code><\/div>\n            <div><span>SNI / WS Host<\/span><code>当前面板访问域名<\/code><\/div>\n            <div><span>Early Data<\/span><code>ed=2560<\/code><\/div>\n          <\/div>\n        <\/div>\n      <\/section>\n\n      <section class=\"block\" id=\"sec-transport\" aria-labelledby=\"h-transport\">\n        <header class=\"block-head\">\n          <div>\n            <span class=\"idx-line\">04 / 传输档位<\/span>\n            <h2 id=\"h-transport\">传输调优档位与接入路径<\/h2>\n            <p class=\"block-sub\">档位以 ll 参数传给服务端，控制缓冲区、合包、背压和出站竞速超时；路径决定 WebSocket 握手入口。<\/p>\n          <\/div>\n        <\/header>\n\n        <div class=\"field\">\n          <label id=\"ll-label\">传输档位（写入参数 ll=0..3）<\/label>\n          <div class=\"picker four\" role=\"radiogroup\" aria-labelledby=\"ll-label\">__LL_OPTIONS__<\/div>\n          <div id=\"ll-hint\" class=\"hint-box\"><\/div>\n          <div id=\"ll-table\" class=\"ll-table\" hidden><\/div>\n          <details class=\"fold metric-fold\">\n            <summary>六个参数的含义说明<\/summary>\n            <div class=\"metric-notes\">\n              <div><b>单次读取块<\/b><span>每次从上游 TCP 读出的最大数据块；大块更利吞吐，小碎块才进合包<\/span><\/div>\n              <div><b>下行合包<\/b><span>把上游返回的数据攒满此大小再发成 WebSocket 帧，减少小包开销<\/span><\/div>\n              <div><b>上行合包<\/b><span>把客户端发来的小帧合并后一次写入上游，单次写入不超过此值<\/span><\/div>\n              <div><b>背压高水位<\/b><span>待发数据涨到此值暂停拉上游，降到四分之一（低水位）恢复，超两倍断链<\/span><\/div>\n              <div><b>备用错峰<\/b><span>第一路直连超过此时间未连通，再追加备用出站一起竞速，先通先用<\/span><\/div>\n              <div><b>出站总超时<\/b><span>所有候选出站建立连接的总时间上限，超时本次建连失败（不是 TLS 握手）<\/span><\/div>\n            <\/div>\n            <p class=\"metric-extra\"><b>补充：动态收紧（不在上表）<\/b>多会话并发时，单会话下行高水位按 48MB 总预算分摊（最低 512KB），上行队列配额按 48MB 分摊（最低 2MB），避免并发连接耗尽 Worker 内存。<\/p>\n          <\/details>\n        <\/div>\n\n        <div class=\"field\">\n          <label>接入路径（WebSocket 握手 Path 的前缀）<\/label>\n          <div class=\"picker two path-group\" id=\"path-group\" role=\"radiogroup\" aria-label=\"接入路径\">__PATH_OPTIONS__<\/div>\n          <p class=\"help\">选项来自服务端配置 <code>CFG.pathPrefix<\/code>。路径命中采用「完全相等」或「路径 + /尾段」规则（区分大小写，不是宽松前缀匹配），未开启 Path Token 时出站参数跟在问号后；开启 Path Token 后参数编码成路径下的一级尾段。普通 HTTP 访问这些路径只会看到 401 或伪装页，不会暴露代理特征。当某条路径被链路干扰时，可切换其余路径重新生成。<\/p>\n          <div id=\"path-custom-note\" class=\"token-box\" hidden>\n            <p class=\"help\" style=\"margin:0 0 6px\"><span id=\"path-custom-text\"><\/span><\/p>\n            <button type=\"button\" id=\"path-custom-clear\" class=\"mini\">恢复使用上方预设路径<\/button>\n          <\/div>\n        <\/div>\n      <\/section>\n\n      <div class=\"actionbar\">\n        <div class=\"actionbar-info\">\n          <span id=\"action-state\" class=\"tag ok\">已生成<\/span>\n        <\/div>\n        <div class=\"actionbar-btns\">\n          <button type=\"button\" id=\"reset-btn\" class=\"ghost\" title=\"清空本页所有填写项，恢复纯直连与均衡默认配置\">重置<\/button>\n          <button type=\"button\" id=\"gen-btn\" class=\"primary\" title=\"按当前表单生成或刷新右侧链接（Ctrl / Cmd + Enter）\">生成链接<\/button>\n        <\/div>\n      <\/div>\n\n    <\/div>\n\n    <aside class=\"output\" aria-labelledby=\"h-out\">\n      <header class=\"output-head\">\n        <div>\n          <span class=\"idx-line\">输出结果<\/span>\n          <h2 id=\"h-out\">链接与客户端配置<\/h2>\n          <p class=\"output-sub\">当前表单对应的最终产物。修改任意参数后点「生成链接」或按 Ctrl / Cmd + Enter 刷新；显示「未更新」时表示结果尚未跟上表单。<\/p>\n        <\/div>\n        <span id=\"state\" class=\"tag ok\">已生成<\/span>\n      <\/header>\n\n      <div class=\"summary\">\n        <span><i>协议<\/i><b id=\"sum-proto\">VLESS<\/b><\/span>\n        <span><i>出站<\/i><b id=\"sum-ptype\">纯直连<\/b><\/span>\n        <span><i>传输<\/i><b id=\"sum-ll\">均衡<\/b><\/span>\n        <span><i>路径<\/i><b id=\"sum-path\">—<\/b><\/span>\n        <span><i>参数形态<\/i><b id=\"sum-token\">明文查询<\/b><\/span>\n      <\/div>\n\n      <div class=\"token-box\">\n        <label class=\"token-line\" for=\"path-token\">\n          <input type=\"checkbox\" id=\"path-token\">\n          <span>隐藏出站参数（Path Token）<\/span>\n        <\/label>\n        <div class=\"token-tip\">开启后 Path 变为「接入路径 / Token ?ed=2560」，代理地址、密码和档位不再以明文出现在查询串里。Token 解码失败会被服务端直接返回 404。<\/div>\n        <div class=\"token-tip muted-strong\">局限：Token 用节点 UUID 做 XOR 混淆，并非强加密。防的是截图、转发和日志扫一眼看到明文；拿到完整 VLESS 链接的人仍可还原（Trojan 链接不含 UUID，无法直接还原）。右上角「工具 → Token 工具」支持双向编码解码、链接反向解析和一键应用到主面板。<\/div>\n      <\/div>\n\n      <div class=\"field\">\n        <label for=\"out-link\" id=\"out-link-label\">VLESS 链接<\/label>\n        <div class=\"out-row\">\n          <input id=\"out-link\" type=\"text\" readonly spellcheck=\"false\">\n          <button type=\"button\" id=\"cp-link\" class=\"mini\">复制<\/button>\n        <\/div>\n        <p class=\"help\">一键导入客户端的标准分享链接（适配 v2rayN、Nekoray、Hiddify 等），已打包认证凭据、SNI、WS Host 与完整 Path。<\/p>\n      <\/div>\n\n      <div class=\"field\">\n        <label for=\"out-path\">完整 Path（客户端手动新建 WS 节点时填写）<\/label>\n        <div class=\"out-row\">\n          <input id=\"out-path\" type=\"text\" readonly spellcheck=\"false\">\n          <button type=\"button\" id=\"cp-path\" class=\"mini\">复制<\/button>\n        <\/div>\n        <p class=\"help\">与链接内 path 完全一致。手动配置时整串复制到客户端的 WS Path 栏（含末尾 ed=2560），不要拆开或自行二次 URL 编码。<\/p>\n      <\/div>\n\n      <div id=\"out-err\" class=\"err\"><\/div>\n\n      <div class=\"exp-row\">\n        <button type=\"button\" id=\"expsb\" class=\"ghost\" title=\"下载 sing-box 格式 outbounds JSON 文件\">导出 sing-box<\/button>\n        <button type=\"button\" id=\"expxr\" class=\"ghost\" title=\"下载 Xray 格式 outbounds JSON 文件\">导出 Xray<\/button>\n      <\/div>\n      <p class=\"exp-note\">导出为只含单个出站节点的 JSON 文件，点击导出时会先按当前表单刷新链接。sing-box 导出已额外写入 max_early_data 与 Early Data 子协议头字段（sing-box 本身不解析 Path 里的 ed）；Xray 由内核自行解析 Path 中的 ed=2560。<\/p>\n\n      <div class=\"qr-box\">\n        <img id=\"qr-img\" alt=\"节点二维码\" width=\"320\" height=\"320\" hidden>\n        <div id=\"qr-tip\" class=\"qr-tip\" aria-live=\"polite\">点击按钮后生成，未点击前不发起外部请求<\/div>\n        <button type=\"button\" id=\"qr-gen\" class=\"ghost small\">生成二维码<\/button>\n      <\/div>\n      <div class=\"usage\">使用说明：电脑端推荐直接复制上方链接导入；手机端点击「生成二维码」后用客户端扫码。二维码只在点击时向你自建的 qr.tgds.eu.org 接口请求 SVG（内容仅为当前链接，level=M，尺寸 320），生成后点击二维码图片可全屏放大方便扫码。链接参数一旦变更，旧二维码作废，需重新点击生成。<\/div>\n      <div class=\"warn\">安全提醒：本页面包含节点 UUID / 密码与代理账号密码明文。请勿截图外传或把面板地址与暗号发给他人；离开电脑前请点右上角「退出登录」结束会话。<\/div>\n    <\/aside>\n\n  <\/div>\n\n  <footer class=\"foot\">\n    <span>SuperEdge Pro 节点配置系统 · 私有面板<\/span>\n    <span>服务端会话校验 · 空闲 15 分钟自动退出登录 · v__APP_VER__<\/span>\n  <\/footer>\n<\/main>\n\n<div id=\"tool-modal\" class=\"tool-modal\" aria-hidden=\"true\">\n  <div class=\"tool-dialog\" role=\"dialog\" aria-modal=\"true\" aria-labelledby=\"tm-title\">\n    <div class=\"tm-head\">\n      <div>\n        <h3 id=\"tm-title\">Token 工具<\/h3>\n        <p class=\"tm-sub\">纯浏览器本地计算，不发任何网络请求。策略串与 Token 双向实时同步，支持粘贴链接反向拆参、逐字段复制，并可一键应用到主面板直接生成链接。<\/p>\n      <\/div>\n      <button type=\"button\" id=\"tm-close\" class=\"ghost small\" title=\"关闭工具弹窗（也可按 Esc，焦点在输入框时需按两次）\">关闭<\/button>\n    <\/div>\n\n    <div class=\"tm-tabs\" role=\"tablist\" aria-label=\"Token 工具模式\">\n      <button type=\"button\" id=\"tm-tab-sync\" class=\"tm-tab active\" role=\"tab\" aria-selected=\"true\" aria-controls=\"tm-pane-sync\">Token 双向同步<\/button>\n      <button type=\"button\" id=\"tm-tab-parse\" class=\"tm-tab\" role=\"tab\" aria-selected=\"false\" aria-controls=\"tm-pane-parse\">链接反向解析<\/button>\n    <\/div>\n\n    <div id=\"tm-pane-sync\" class=\"tm-pane\" role=\"tabpanel\" aria-labelledby=\"tm-tab-sync\">\n      <div class=\"field\">\n        <label for=\"tm-uuid\">密钥 UUID（编码与解码共用，默认本节点 UUID；改动时按最后编辑的一侧自动重算）<\/label>\n        <div class=\"out-row\">\n          <input id=\"tm-uuid\" type=\"text\" autocomplete=\"off\" spellcheck=\"false\" placeholder=\"xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx\">\n          <button type=\"button\" id=\"tm-reset-uuid\" class=\"mini\">本节点<\/button>\n        <\/div>\n      <\/div>\n\n      <div class=\"tm-builder\">\n        <div class=\"tm-b-title\">快捷组装（免手写参数键与百分号编码）<\/div>\n        <div class=\"tm-b-grid\">\n          <div class=\"field\">\n            <label for=\"tm-b-ll\">传输档位<\/label>\n            <select id=\"tm-b-ll\">\n              <option value=\"\">不修改档位<\/option>\n              <option value=\"0\">均衡 ll=0<\/option>\n              <option value=\"1\">低延迟 ll=1<\/option>\n              <option value=\"2\">高速下载 ll=2<\/option>\n              <option value=\"3\">省流 ll=3<\/option>\n            <\/select>\n          <\/div>\n          <div class=\"field\">\n            <label for=\"tm-b-type\">出站方式<\/label>\n            <select id=\"tm-b-type\">\n              <option value=\"\">不修改出站<\/option>\n              <option value=\"direct\">纯直连（清除出站参数）<\/option>\n              <option value=\"s5\">SOCKS5 备用（s5）<\/option>\n              <option value=\"h\">HTTP 备用（h）<\/option>\n              <option value=\"ip\">proxyip 中转（ip）<\/option>\n              <option value=\"g5\">SOCKS5 全局（g5）<\/option>\n              <option value=\"gh\">HTTP 全局（gh）<\/option>\n            <\/select>\n          <\/div>\n        <\/div>\n        <div class=\"out-row\">\n          <input id=\"tm-b-val\" type=\"text\" autocomplete=\"off\" spellcheck=\"false\" placeholder=\"粘贴代理链接（如 socks5://user:pass@1.2.3.4:1080）或纯 host:port\">\n          <button type=\"button\" id=\"tm-b-add\" class=\"ghost small\">写入策略串<\/button>\n        <\/div>\n        <p class=\"tm-hint\" id=\"tm-b-hint\">同名参数会被覆盖；选「纯直连」会清除所有出站参数。若新旧参数互斥（如全局与备用混写），下方校验结果会立即标红提醒。<\/p>\n      <\/div>\n\n      <div class=\"field\">\n        <div class=\"tm-label-row\">\n          <label for=\"tm-strategy\" class=\"tm-label\">策略串（可直接写原始代理地址，无需手动 URL 编码）<\/label>\n          <span>\n            <button type=\"button\" id=\"tm-from-form\" class=\"mini\">导入主面板当前配置<\/button>\n            <button type=\"button\" id=\"tm-clear\" class=\"mini\">清空<\/button>\n          <\/span>\n        <\/div>\n        <textarea id=\"tm-strategy\" rows=\"2\" spellcheck=\"false\" placeholder=\"例如：ll=2&s5=socks5://user:pass@1.2.3.4:1080 或 g5=socks5://1.2.3.4:1080\"><\/textarea>\n        <p class=\"tm-hint\">可用键：ll 表示传输档位（0–3）；s5 或 socks5 表示 SOCKS5 备用；h 或 http 表示 HTTP 备用；ip 或 proxyip 表示 proxyip 中转；g5 表示 SOCKS5 全局；gh 表示 HTTP 全局。密码中的 @、中文等特殊字符可直接写原文；编码时自动生成标准查询串写入下方 Token。也可以反过来直接修改下方 Token。<\/p>\n      <\/div>\n\n      <div class=\"field\">\n        <div class=\"tm-label-row\">\n          <label for=\"tm-token\" class=\"tm-label\">Token（粘贴或修改这里，会立即解码并覆盖上方策略串）<\/label>\n          <span>\n            <button type=\"button\" id=\"tm-copy-plain\" class=\"mini\">复制策略串<\/button>\n            <button type=\"button\" id=\"tm-copy-token\" class=\"mini\">复制 Token<\/button>\n          <\/span>\n        <\/div>\n        <textarea id=\"tm-token\" rows=\"3\" spellcheck=\"false\" placeholder=\"输入策略串后自动生成，或粘贴 Token 反向解码\"><\/textarea>\n      <\/div>\n\n      <div class=\"field\">\n        <label for=\"tm-path-prefix\">预览所用接入路径前缀（默认取主面板当前选中路径，也可手动输入其他前缀）<\/label>\n        <input id=\"tm-path-prefix\" type=\"text\" autocomplete=\"off\" spellcheck=\"false\">\n      <\/div>\n\n      <div class=\"field\">\n        <div class=\"tm-label-row\"><label for=\"tm-fullpath\" class=\"tm-label\">完整 Path（路径前缀 / Token ?ed=2560，可直接填进客户端 Path）<\/label><button type=\"button\" id=\"tm-copy-path\" class=\"mini\">复制 Path<\/button><\/div>\n        <input id=\"tm-fullpath\" type=\"text\" readonly spellcheck=\"false\">\n      <\/div>\n\n      <div class=\"field\">\n        <div class=\"tm-label-row\"><label for=\"tm-link\" class=\"tm-label\">节点链接预览（沿用主面板当前协议、节点凭据与服务器地址）<\/label><button type=\"button\" id=\"tm-copy-link\" class=\"mini\">复制链接<\/button><\/div>\n        <input id=\"tm-link\" type=\"text\" readonly spellcheck=\"false\">\n      <\/div>\n\n      <div class=\"field\">\n        <div id=\"tm-verdict\" class=\"tm-verdict info\">正在初始化…<\/div>\n        <div class=\"tm-meta\" id=\"tm-meta\"><\/div>\n        <div class=\"tm-label-row\"><span class=\"tm-label\">参数明细与规则校验（规则与服务端一致）<\/span><button type=\"button\" id=\"tm-eye\" class=\"mini\" hidden>显示凭据<\/button><\/div>\n        <div id=\"tm-detail\" class=\"tm-detail\"><\/div>\n      <\/div>\n\n      <div class=\"tm-applybar\">\n        <div>\n          <button type=\"button\" id=\"tm-apply\" class=\"primary\">应用到主面板并生成链接<\/button>\n          <p class=\"tm-hint\" id=\"tm-apply-status\">把策略串里的档位、出站方式、代理地址与账号密码、接入前缀写入主面板卡片（会覆盖当前填写内容），自动勾选 Path Token 并立即生成链接。<\/p>\n        <\/div>\n      <\/div>\n    <\/div>\n\n    <div id=\"tm-pane-parse\" class=\"tm-pane\" role=\"tabpanel\" aria-labelledby=\"tm-tab-parse\" hidden>\n      <div class=\"field\">\n        <div class=\"tm-label-row\">\n          <label for=\"rp-input\" class=\"tm-label\">粘贴节点链接（vless:// 或 trojan://），也兼容完整 Path 或纯 Token<\/label>\n          <button type=\"button\" id=\"rp-clear\" class=\"mini\">清空<\/button>\n        <\/div>\n        <textarea id=\"rp-input\" rows=\"3\" spellcheck=\"false\" placeholder=\"vless://uuid@example.com:443?security=tls&type=ws&path=...#备注\"><\/textarea>\n        <p class=\"tm-hint\" id=\"rp-hint\">VLESS 链接会自动使用其 UUID 作为解码密钥；Trojan 链接不含 UUID，沿用「Token 双向同步」页签里的密钥 UUID（默认本节点 UUID）。所有解析均在本地完成。<\/p>\n      <\/div>\n\n      <div class=\"field\">\n        <div id=\"rp-verdict\" class=\"tm-verdict info\">粘贴链接后自动拆分字段并解码 Token。<\/div>\n        <div class=\"tm-meta\" id=\"rp-meta\"><\/div>\n\n        <div class=\"rp-list\">\n          <div class=\"rp-item\"><span class=\"rp-k\">协议<\/span><input id=\"rp-v-proto\" class=\"rp-val\" type=\"text\" readonly><button type=\"button\" id=\"rp-c-proto\" class=\"mini\">复制<\/button><\/div>\n          <div class=\"rp-item\"><span class=\"rp-k\">UUID / 密码<\/span><input id=\"rp-v-cred\" class=\"rp-val\" type=\"text\" readonly><button type=\"button\" id=\"rp-c-cred\" class=\"mini\">复制<\/button><\/div>\n          <div class=\"rp-item\"><span class=\"rp-k\">服务器地址:端口<\/span><input id=\"rp-v-server\" class=\"rp-val\" type=\"text\" readonly><button type=\"button\" id=\"rp-c-server\" class=\"mini\">复制<\/button><\/div>\n          <div class=\"rp-item\"><span class=\"rp-k\">SNI / WS Host<\/span><input id=\"rp-v-sni\" class=\"rp-val\" type=\"text\" readonly><button type=\"button\" id=\"rp-c-sni\" class=\"mini\">复制<\/button><\/div>\n          <div class=\"rp-item\"><span class=\"rp-k\">备注名称<\/span><input id=\"rp-v-name\" class=\"rp-val\" type=\"text\" readonly><button type=\"button\" id=\"rp-c-name\" class=\"mini\">复制<\/button><\/div>\n          <div class=\"rp-item\"><span class=\"rp-k\">接入路径前缀<\/span><input id=\"rp-v-prefix\" class=\"rp-val\" type=\"text\" readonly><button type=\"button\" id=\"rp-c-prefix\" class=\"mini\">复制<\/button><\/div>\n          <div class=\"rp-item\"><span class=\"rp-k\">Token 尾段<\/span><input id=\"rp-v-token\" class=\"rp-val\" type=\"text\" readonly><button type=\"button\" id=\"rp-c-token\" class=\"mini\">复制<\/button><\/div>\n          <div class=\"rp-item\"><span class=\"rp-k\">策略串<\/span><input id=\"rp-v-strategy\" class=\"rp-val\" type=\"text\" readonly><button type=\"button\" id=\"rp-c-strategy\" class=\"mini\">复制<\/button><\/div>\n        <\/div>\n\n        <div class=\"tm-label-row\" style=\"margin-top:12px\"><span class=\"tm-label\">策略参数明细与校验<\/span><button type=\"button\" id=\"rp-eye\" class=\"mini\" hidden>显示凭据<\/button><\/div>\n        <div id=\"rp-detail\" class=\"tm-detail\"><\/div>\n      <\/div>\n\n      <div class=\"tm-applybar\">\n        <div class=\"tm-actions\">\n          <button type=\"button\" id=\"rp-to-sync\" class=\"ghost\">送到双向同步页继续改<\/button>\n          <button type=\"button\" id=\"rp-apply\" class=\"primary\">应用到主面板并生成链接<\/button>\n        <\/div>\n        <p class=\"tm-hint\" id=\"rp-backfill-note\">「送到双向同步页」会把解码出的策略串放入「Token 双向同步」页签实时重编码（普通查询串链接可借此一键转成 Path Token）。「应用到主面板并生成链接」会覆盖主面板当前表单，自动设置 Path Token 开关并重新生成链接。<\/p>\n      <\/div>\n    <\/div>\n\n    <div class=\"tm-foot-note\">安全提醒：Token 使用 UUID 做 XOR 混淆，不是强加密。拿到 VLESS 链接的人可以还原出其中的代理密码；校验通过只代表参数符合服务端路由与解析规则，不代表代理服务器当前在线。<\/div>\n  <\/div>\n<\/div>\n\n<div id=\"qr-zoom\" class=\"qr-zoom\" aria-hidden=\"true\"><img alt=\"二维码放大\"><\/div>\n<div id=\"panel-toast\" class=\"toast\" role=\"status\" hidden><\/div>\n\n<!--__DATA__-->\n<!--__SCRIPT__-->\n<\/body>\n<\/html>\n","/main.js":"(function () {\n  'use strict';\n\n  var D = window.PANEL_DATA || {};\n  var $ = function (id) { return document.getElementById(id); };\n  var EARLY_DATA = 2560;\n  var IDLE_MS = 15 * 60 * 1000;\n  var THEME_KEY = 'ui-theme';\n  var QR_API = 'https://qr.tgds.eu.org/api/qrcode';\n\n  var PTYPE_HINT = {\n    direct: {\n      title: '纯直连（direct）：零中转开销，出口为 Cloudflare 边缘节点',\n      desc: '不携带任何代理参数，服务端直接用 cloudflare:sockets 连接目标地址。延迟最低、速度最快，也不需要任何额外服务器。',\n      points: [\n        '出口 IP：目标网站看到的是 Cloudflare 节点的出口 IP，而不是你的本地宽带 IP。',\n        '主要短板：Workers 的 TCP 出站封锁了 Cloudflare 自有网段 IP，访问托管在 Cloudflare 上的站点时直连必然失败。',\n        '适用建议：日常访问非 CF 托管的网站、流媒体首选；如果经常遇到特定 CF 站点打不开，改用下方备用或 proxyip 模式。'\n      ]\n    },\n    ip: {\n      title: 'proxyip 中转（ip）：直连失败时交给 TCP 中转站代连',\n      desc: 'proxyip 不解析 SOCKS/HTTP 协议，只接收 Cloudflare 发来的原始 TCP 流并透传给真实目标，因此开销小、兼容所有 TCP 流量。',\n      points: [\n        '触发时机：与直连错峰竞速（首发直连，间隔「备用错峰」毫秒后追加 proxyip）；一旦某目标直连失败，30 秒失败缓存期内该目标优先走 proxyip。',\n        '出口 IP：对外显示 proxyip 服务器的 IP；目标域名由 Cloudflare 侧解析后连接 proxyip，再由 proxyip 按收到的地址连接目标。',\n        '质量风险：第三方公共 proxyip 无稳定性与隐私保证，别人理论上能看到你访问的目标 IP 与流量特征，重要场景建议自建。'\n      ]\n    },\n    s5: {\n      title: 'SOCKS5 备用（s5）：直连为主，直连失败时由 SOCKS5 代理接管',\n      desc: '平时仍优先走直连；只有直连慢、超时或被目标拒绝时，SOCKS5 代理才接管连接。兼顾日常速度和异常线路的可用性。',\n      points: [\n        '竞速与记忆：按当前档位「备用错峰」间隔启动代理竞速，谁先用谁；直连失败的目标进入 30 秒失败缓存，缓存期内代理排在第一顺位，直连一旦成功立即清除记录。',\n        '域名解析：目标域名通过 SOCKS5 远端解析指令交给代理服务器解析，可绕过本地/CF 侧对目标域名的 DNS 污染。',\n        '连接方式：Worker 到代理之间是明文 SOCKS5 TCP（本模式不提供 socks5 加密开关，敏感网络慎用不可信代理）。'\n      ]\n    },\n    h: {\n      title: 'HTTP 备用（h）：直连优先，通过 HTTP CONNECT 隧道接管',\n      desc: '行为与「SOCKS5 备用」一致（直连优先、失败缓存 30 秒、错峰竞速），只是把备用通道换成 HTTP 代理的 CONNECT 方法。',\n      points: [\n        '隧道原理：Worker 向代理发送 CONNECT 目标:端口 建立双向隧道，之后的 VLESS/Trojan 业务数据原样穿过隧道。',\n        'http:// 与 https://：http:// 为明文连接代理；https:// 会先与代理建立 TLS 加密连接再发 CONNECT，适合代理地址本身需要防窃听的场景。',\n        '证书校验：选 https:// 时 Cloudflare 严格校验代理证书有效性，自签或域名不符的证书会导致握手失败（下方提示框会变黄提醒）。'\n      ]\n    },\n    g5: {\n      title: 'SOCKS5 全局（g5）：独占模式，所有流量都走指定代理',\n      desc: '不参与直连竞速、不走失败缓存回退，每一个目标连接都由 Worker 先连你的 SOCKS5 代理再转发到目标。',\n      points: [\n        '固定出口：目标网站看到的永远是这台 SOCKS5 代理的出口 IP，不再暴露 Cloudflare 出口特征，适合对来源 IP 有白名单或地区要求的服务。',\n        '代价：所有流量都多一跳代理中转，延迟和带宽完全取决于这台代理的质量；代理宕机时节点整体不可用，不会自动回落直连。',\n        '与其他出站方式互斥：g5 不能与 s5 / h / ip / gh 同时写入策略。面板单选已自动保证只生成 g5 一个策略键。'\n      ]\n    },\n    gh: {\n      title: 'HTTP 全局（gh）：独占模式，所有流量都走 HTTP CONNECT 代理',\n      desc: '与 SOCKS5 全局同理，完全放弃直连，所有目标连接统一通过 HTTP 代理的 CONNECT 隧道建立。',\n      points: [\n        '固定出口：对外出口 IP 固定为该代理服务器的 IP；目标域名由代理端解析连接。',\n        'http:// 与 https://：http:// 明文连代理、https:// 加密连代理（校验代理证书）。注意 https:// 只加密「Worker 到代理」这一段，端到端业务本身由 TLS 或协议自身保护。',\n        '与其他出站方式互斥：gh 不能与 s5 / h / ip / g5 同时写入策略。若代理只监听内网或特定端口，确认 Workers 能公网访问该地址端口。'\n      ]\n    }\n  };\n\n  var LL_SCENE = {\n    '0': '均衡（默认档）：64KB 读取块 + 48KB 下行合包，背压高水位 6MB，备用错峰 1 秒，出站总超时 6 秒。适合日常网页、视频与混合流量，在吞吐、延迟和内存占用之间取中点。',\n    '1': '低延迟：完全关闭下行合包等待，收到立即发送；读取块 32KB，备用错峰缩短到 200 毫秒、单路超时 1.5 秒、总超时 3 秒。适合 SSH、远程桌面、游戏与实时语音；代价是交互响应更敏感，备用线路接管更快但也更容易在弱网下提前切换。',\n    '2': '高速下载：256KB 大块读取 + 256KB 大合包，背压高水位放宽到 10MB，单路超时 6 秒、总超时 12 秒（错峰 1.5 秒）。为大文件、应用商店与网盘吞吐设计；单会话缓冲占用最高，多人同时跑满下载时会触发内存预算动态收紧。',\n    '3': '省流：32KB 读取块 + 16KB 小合包，背压高水位 2MB，备用错峰拉长到 800 毫秒、总超时放宽到 10 秒。小包聚合更克制、排队容忍度更高，适合弱网抖动线路或流量与资源敏感场景；极限吞吐低于均衡档。'\n  };\n\n  var LL_ROWS = [\n    ['单次读取块', 'chunk', 'byte'],\n    ['下行合包', 'dnPack', 'byte'],\n    ['上行合包', 'upPack', 'byte'],\n    ['背压高水位', 'dnHigh', 'byte'],\n    ['备用错峰', 'stagger', 'ms'],\n    ['出站总超时', 'totalTimeout', 'ms']\n  ];\n\n  var locking = false;\n  var dirty = false;\n  var idShown = false;\n  var idTimer = 0;\n  var lastAct = Date.now();\n  var copyTimers = {};\n  var qrUrl = '';\n  var qrSeq = 0;\n  var qrLink = '';\n  var themeMode = 'system';\n  var mql = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;\n\n  function credential() {\n    return proto() === 'trojan' ? (D.trojanPass || '') : (D.nodeId || '');\n  }\n\n  function proto() {\n    var el = document.querySelector('input[name=\"proto\"]:checked');\n    return el ? el.value : 'vless';\n  }\n\n  function ptypeVal() {\n    var el = document.querySelector('input[name=\"ptype\"]:checked');\n    return el ? el.value : 'direct';\n  }\n\n  function setPtype(v) {\n    document.querySelectorAll('input[name=\"ptype\"]').forEach(function (el) {\n      el.checked = el.value === v;\n    });\n  }\n\n  function llv() {\n    var el = document.querySelector('input[name=\"ll\"]:checked');\n    return el ? el.value : '0';\n  }\n\n  function setLL(v) {\n    document.querySelectorAll('input[name=\"ll\"]').forEach(function (el) {\n      el.checked = el.value === v;\n    });\n  }\n\n  var customPathOverride = '';\n\n  function pathVal() {\n    if (customPathOverride) return customPathOverride;\n    var el = document.querySelector('input[name=\"path\"]:checked');\n    return el ? el.value : (D.paths && D.paths[0]) || '';\n  }\n\n  function setPath(v) {\n    customPathOverride = '';\n    document.querySelectorAll('input[name=\"path\"]').forEach(function (el) {\n      el.checked = el.value === v;\n    });\n    renderCustomPathNote();\n  }\n\n  function renderCustomPathNote() {\n    var box = $('path-custom-note');\n    if (!box) return;\n    box.hidden = !customPathOverride;\n    $('path-custom-text').textContent = customPathOverride\n      ? '当前使用 Token 工具写入的非预设路径前缀：' + customPathOverride + '。仅当该前缀也配置在服务端 CFG.pathPrefix 中时才能握手成功。'\n      : '';\n  }\n\n  function applyPrefixToForm(prefix) {\n    var p = String(prefix || '').trim();\n    if (!p) return;\n    if (p.charAt(0) !== '/') p = '/' + p;\n    if ((D.paths || []).indexOf(p) !== -1) {\n      setPath(p);\n    } else {\n      customPathOverride = p;\n      document.querySelectorAll('input[name=\"path\"]').forEach(function (el) { el.checked = false; });\n      renderCustomPathNote();\n    }\n  }\n\n  var toastTimer = 0;\n  function showToast(text, ms) {\n    var el = $('panel-toast');\n    if (!el) return;\n    el.textContent = text;\n    el.hidden = false;\n    clearTimeout(toastTimer);\n    toastTimer = setTimeout(function () { el.hidden = true; }, ms || 6000);\n  }\n\n  function pschemeVal() {\n    var el = document.querySelector('input[name=\"pscheme\"]:checked');\n    return el ? el.value : 'http';\n  }\n\n  function setPscheme(v) {\n    document.querySelectorAll('input[name=\"pscheme\"]').forEach(function (el) {\n      el.checked = el.value === v;\n    });\n  }\n\n  function s5schemeVal() {\n    var el = document.querySelector('input[name=\"s5scheme\"]:checked');\n    return el && el.value === 'socks5h' ? 'socks5h' : 'socks5';\n  }\n\n  function setS5scheme(v) {\n    var val = v === 'socks5h' ? 'socks5h' : 'socks5';\n    document.querySelectorAll('input[name=\"s5scheme\"]').forEach(function (el) {\n      el.checked = el.value === val;\n    });\n  }\n\n  function checkedLabel(name) {\n    var el = document.querySelector('input[name=\"' + name + '\"]:checked');\n    return el ? (el.getAttribute('data-label') || el.value) : '—';\n  }\n\n  function trimNum(n) {\n    return String(+n.toFixed(2));\n  }\n\n  function fmtBytes(n) {\n    if (typeof n !== 'number') return '—';\n    if (n >= 1048576) return trimNum(n / 1048576) + ' MB';\n    if (n >= 1024) return trimNum(n / 1024) + ' KB';\n    return n + ' B';\n  }\n\n  function fmtMs(n) {\n    if (typeof n !== 'number') return '—';\n    return n >= 1000 ? trimNum(n / 1000) + ' s' : n + ' ms';\n  }\n\n  function maskId(s) {\n    if (!s) return '';\n    return s.length > 12 ? s.slice(0, 4) + ' **** ' + s.slice(-4) : '••••••••••••';\n  }\n\n  function renderId() {\n    $('id-uuid').textContent = idShown ? credential() : maskId(credential());\n    var btn = $('id-eye');\n    btn.textContent = idShown ? '隐藏' : '显示';\n    btn.setAttribute('aria-label', btn.textContent + $('id-cred-key').textContent);\n    $('id-cred-key').textContent = proto() === 'trojan' ? 'Trojan 密码' : '节点 UUID';\n  }\n\n  function toggleId() {\n    idShown = !idShown;\n    clearTimeout(idTimer);\n    if (idShown) {\n      idTimer = setTimeout(function () { idShown = false; renderId(); }, 10000);\n    }\n    renderId();\n  }\n\n  function readTheme() {\n    try {\n      var v = localStorage.getItem(THEME_KEY);\n      themeMode = v === 'light' || v === 'dark' ? v : 'system';\n    } catch (e) { themeMode = 'system'; }\n  }\n\n  function applyTheme() {\n    var dark = themeMode === 'dark' || (themeMode === 'system' && mql && mql.matches);\n    document.documentElement.classList.toggle('theme-dark', !!dark);\n    var btn = $('theme-btn');\n    if (!btn) return;\n    btn.textContent = themeMode === 'dark' ? '暗色' : themeMode === 'light' ? '明亮' : '自动';\n    btn.setAttribute('aria-label', '当前主题：' + btn.textContent + '，点击切换');\n  }\n\n  function cycleTheme() {\n    themeMode = themeMode === 'system' ? 'light' : themeMode === 'light' ? 'dark' : 'system';\n    try {\n      if (themeMode === 'system') localStorage.removeItem(THEME_KEY);\n      else localStorage.setItem(THEME_KEY, themeMode);\n    } catch (e) {}\n    applyTheme();\n  }\n\n  function lock() {\n    if (locking) return;\n    locking = true;\n    fetch('/auth/logout', { method: 'POST', credentials: 'same-origin' }).then(\n      function () { try { location.replace(location.href); } catch (e) {} },\n      function () { try { location.replace(location.href); } catch (e) {} }\n    );\n  }\n\n  function initIdle() {\n    ['pointerdown', 'keydown', 'input'].forEach(function (ev) {\n      document.addEventListener(ev, function () { lastAct = Date.now(); }, { passive: true });\n    });\n    setInterval(function () {\n      if (Date.now() - lastAct >= IDLE_MS) lock();\n    }, 30000);\n  }\n\n  function uf() {\n    var t = ptypeVal();\n    var isProxy = t === 's5' || t === 'h' || t === 'g5' || t === 'gh';\n    var isHttp = t === 'h' || t === 'gh';\n    var isSocks = isProxy && !isHttp;\n    $('f-ip').classList.toggle('open', t === 'ip');\n    $('f-proxy').classList.toggle('open', isProxy);\n    $('pscheme-wrap').hidden = !isHttp;\n    if ($('s5scheme-wrap')) $('s5scheme-wrap').hidden = !isSocks;\n    $('pr-link').placeholder = isHttp\n      ? 'http://user:pass@host:port 或 https://...'\n      : s5schemeVal() + '://user:pass@host:port';\n  }\n\n  function ph() {\n    var t = ptypeVal();\n    var box = $('ptype-hint');\n    var info = PTYPE_HINT[t];\n    if (!info) { box.textContent = ''; return; }\n    var isHttps = (t === 'h' || t === 'gh') && pschemeVal() === 'https';\n    var html = '<div class=\"hint-title\">' + info.title + '<\/div>' +\n      '<p class=\"hint-desc\">' + info.desc + '<\/p>' +\n      '<ul class=\"hint-list\">' + info.points.map(function (p) { return '<li>' + p + '<\/li>'; }).join('') + '<\/ul>';\n    if (t === 'h' || t === 'gh') {\n      html += '<div class=\"hint-scheme\">当前选择的代理连接协议为 ' + pschemeVal() + '://' +\n        (isHttps ? '（TLS 加密连代理，代理证书必须通过公网 CA 校验）' : '（明文连代理，业务层本身有 TLS 加密但代理认证凭据在 CONNECT 头中传输）') + '<\/div>';\n    } else if (t === 's5' || t === 'g5') {\n      html += '<div class=\"hint-scheme\">当前选择的代理连接协议为 ' + s5schemeVal() + '://（socks5:// 与 socks5h:// 等价，目标域名均交由代理端解析）<\/div>';\n    }\n    box.innerHTML = html;\n    box.classList.toggle('warn', isHttps);\n  }\n\n  function renderLL() {\n    var v = llv();\n    var box = $('ll-hint');\n    box.textContent = LL_SCENE[v] || '';\n    box.classList.toggle('warn', v !== '0');\n\n    var table = $('ll-table');\n    var data = (D.profiles || {})[v];\n    if (!data) { table.hidden = true; table.innerHTML = ''; return; }\n    var html = '';\n    LL_ROWS.forEach(function (row) {\n      var raw = data[row[1]];\n      var val = row[2] === 'ms' ? fmtMs(raw) : fmtBytes(raw);\n      html += '<div class=\"ll-row\"><span>' + row[0] + '<\/span><b>' + val + '<\/b><\/div>';\n    });\n    table.innerHTML = html;\n    table.hidden = false;\n  }\n\n  function safeDecode(s) {\n    try { return decodeURIComponent(s); } catch (e) { return s; }\n  }\n\n  function parseLink(raw) {\n    var m = String(raw || '').trim().match(/^(socks5h?|http|https):\\/\\/(?:([^@]*)@)?(\\[[^\\]]+\\]|[^:\\/?#@]+)(?::(\\d{1,5}))?\\/?$/i);\n    if (!m) return null;\n    var scheme = m[1].toLowerCase();\n    var socks = scheme.indexOf('socks') === 0;\n    var user = '', pass = '';\n    if (m[2] !== undefined) {\n      var ci = m[2].indexOf(':');\n      if (ci !== -1) {\n        user = safeDecode(m[2].slice(0, ci));\n        pass = safeDecode(m[2].slice(ci + 1));\n      } else {\n        user = safeDecode(m[2]);\n      }\n    }\n    var port = m[4] ? +m[4] : (socks ? 1080 : 8080);\n    if (port < 1 || port > 65535) return null;\n    return { socks: socks, socksh: scheme === 'socks5h', tls: scheme === 'https', host: m[3], port: String(port), user: user, pass: pass };\n  }\n\n  function applyLink(raw) {\n    var p = parseLink(raw);\n    if (!p) return false;\n    var cur = ptypeVal();\n    var global = cur === 'g5' || cur === 'gh';\n    setPtype(p.socks ? (global ? 'g5' : 's5') : (global ? 'gh' : 'h'));\n    $('pr-host').value = p.host + ':' + p.port;\n    $('pr-user').value = p.user;\n    $('pr-pass').value = p.pass;\n    setPscheme(p.tls ? 'https' : 'http');\n    setS5scheme(p.socksh ? 'socks5h' : 'socks5');\n    $('pr-link').value = '';\n    uf();\n    ph();\n    generate();\n    return true;\n  }\n\n  function buildProxyUrl(kind) {\n    var hRaw = $('pr-host').value.trim();\n    if (hRaw.indexOf('://') !== -1) {\n      var parsed = parseLink(hRaw);\n      if (!parsed) return { error: '代理地址栏填写了无法识别的链接，请改填 host:port' };\n      $('pr-host').value = parsed.host + ':' + parsed.port;\n      $('pr-user').value = parsed.user;\n      $('pr-pass').value = parsed.pass;\n      if (parsed.socks) setS5scheme(parsed.socksh ? 'socks5h' : 'socks5');\n      else setPscheme(parsed.tls ? 'https' : 'http');\n      hRaw = $('pr-host').value;\n    }\n    if (!hRaw) return { error: '请填写代理地址' };\n    var okShape = /^\\[[^\\]]+\\](?::\\d{1,5})?$/.test(hRaw) || /^[^\\s\\/:?#@\\[\\]]+(?::\\d{1,5})?$/.test(hRaw);\n    if (!okShape) return { error: '代理地址格式不正确（应为 host:port，IPv6 须带方括号）' };\n    var pm = hRaw.match(/:(\\d{1,5})$/);\n    if (pm) {\n      var pn = +pm[1];\n      if (pn < 1 || pn > 65535) return { error: '代理端口需为 1-65535 的整数' };\n    }\n\n    var isHttp = kind === 'h' || kind === 'gh';\n    var scheme = isHttp ? pschemeVal() : s5schemeVal();\n    var user = $('pr-user').value;\n    var pass = $('pr-pass').value;\n    var auth = '';\n    if (user || pass) {\n      auth = encodeURIComponent(user) + (pass ? ':' + encodeURIComponent(pass) : '') + '@';\n    }\n    return { value: scheme + '://' + auth + hRaw };\n  }\n\n  var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;\n  var STRATEGY_KEYS = { s5: 1, socks5: 1, h: 1, http: 1, g5: 1, gh: 1, ip: 1, proxyip: 1, ll: 1 };\n  var LL_NAMES = { '0': '均衡', '1': '低延迟', '2': '高速下载', '3': '省流' };\n\n  function uuidKeyBytes(uuid) {\n    var clean = String(uuid || '').trim();\n    if (!UUID_RE.test(clean)) return null;\n    var hex = clean.replace(/-/g, '');\n    var key = new Uint8Array(16);\n    for (var i = 0; i < 16; i++) key[i] = parseInt(hex.substr(i * 2, 2), 16);\n    return key;\n  }\n\n  function encodeTokenWith(query, uuid) {\n    var key = uuidKeyBytes(uuid);\n    if (!key) throw new Error('UUID 格式不正确');\n    var raw = new TextEncoder().encode(query);\n    var bin = '';\n    for (var j = 0; j < raw.length; j++) bin += String.fromCharCode(raw[j] ^ key[j & 15]);\n    return btoa(bin).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, '');\n  }\n\n  function encodeToken(query) {\n    return encodeTokenWith(query, D.nodeId || '');\n  }\n\n  function buildPath() {\n    var t = ptypeVal();\n    var ps = ['ll=' + llv()];\n\n    if (t === 'ip') {\n      var ip = $('ip-host').value.trim();\n      if (!ip) return { error: '已选择 proxyip 中转，请填写 proxyip 地址' };\n      if (/\\s/.test(ip) || !/^\\[[^\\]]+\\](:\\d{1,5})?$|^[^\\s:\\/?#@\\[\\]]+(:\\d{1,5})?$/.test(ip)) {\n        return { error: 'proxyip 格式应为 host 或 host:port（IPv6 带方括号）' };\n      }\n      var ipm = ip.match(/:(\\d{1,5})$/);\n      if (ipm && (+ipm[1] < 1 || +ipm[1] > 65535)) return { error: 'proxyip 端口需为 1-65535 的整数' };\n      ps.push('ip=' + encodeURIComponent(ip));\n    } else if (t !== 'direct') {\n      var px = buildProxyUrl(t);\n      if (px.error) return px;\n      ps.push(t + '=' + encodeURIComponent(px.value));\n    }\n\n    var out;\n    if ($('path-token').checked) {\n      out = pathVal() + '/' + encodeToken(ps.join('&')) + '?ed=' + EARLY_DATA;\n    } else {\n      out = pathVal() + '?' + ps.concat(['ed=' + EARLY_DATA]).join('&');\n    }\n    if (out.length > 1024) return { error: '生成的 Path 超过 1024 字符，请缩短代理地址或密码' };\n    return { value: out };\n  }\n\n  function server() {\n    var err = $('sv-err');\n    var addr = $('sv-addr').value.trim();\n    var port = $('sv-port').value.trim();\n    err.textContent = '';\n\n    addr = addr.replace(/^[a-z][a-z0-9+.-]*:\\/\\//i, '').split(/[/?#]/)[0];\n    var m = addr.match(/^(\\[[^\\]]+\\])(?::(\\d{1,5}))?$/);\n    if (m) {\n      addr = m[1];\n      if (!port && m[2]) port = m[2];\n    } else {\n      m = addr.match(/^([^:\\[\\]]+):(\\d{1,5})$/);\n      if (m) {\n        addr = m[1];\n        if (!port) port = m[2];\n      }\n    }\n    if (!addr) addr = location.hostname || location.host;\n    if ((addr.match(/:/g) || []).length > 1 && addr.charAt(0) !== '[') addr = '[' + addr + ']';\n    if (!/^[A-Za-z0-9._\\[\\]:-]+$/.test(addr)) {\n      err.textContent = '服务器地址格式不正确，请填 IP 或域名（不含协议与路径）';\n      return null;\n    }\n    if (!port) port = location.port || '443';\n    if (!/^\\d{1,5}$/.test(port) || +port < 1 || +port > 65535) {\n      err.textContent = '端口需为 1-65535 的整数';\n      return null;\n    }\n    return { addr: addr, port: port };\n  }\n\n  function buildLink(path, target) {\n    if (!target) return '';\n    var host = location.host;\n    var name = $('nm').value.trim() || (location.hostname || host);\n    var q = 'security=tls&sni=' + encodeURIComponent(host) +\n      '&type=ws&host=' + encodeURIComponent(host) +\n      '&path=' + encodeURIComponent(path);\n    if (proto() === 'trojan') {\n      return 'trojan://' + encodeURIComponent(D.trojanPass) + '@' + target.addr + ':' + target.port + '?' + q + '#' + encodeURIComponent(name);\n    }\n    return 'vless://' + D.nodeId + '@' + target.addr + ':' + target.port + '?encryption=none&' + q + '#' + encodeURIComponent(name);\n  }\n\n  function syncSummary() {\n    $('sum-proto').textContent = checkedLabel('proto');\n    $('sum-ptype').textContent = checkedLabel('ptype');\n    $('sum-ll').textContent = checkedLabel('ll');\n    $('sum-path').textContent = pathVal() || '—';\n    $('sum-path').title = $('out-path').value || '';\n    if ($('sum-token')) {\n      $('sum-token').textContent = $('path-token').checked ? 'Path Token' : '明文查询';\n      $('sum-token').title = $('path-token').checked ? '策略参数编码为路径尾段，外层仅保留 ?ed=2560' : '策略参数以查询串形式跟在路径后';\n    }\n    $('out-link-label').textContent = proto() === 'trojan' ? 'Trojan 链接' : 'VLESS 链接';\n  }\n\n  function setState(mode) {\n    var state = $('state'), action = $('action-state'), pill = $('top-state');\n    if (mode === 'ok') {\n      state.className = 'tag ok'; state.textContent = '已生成';\n      action.className = 'tag ok'; action.textContent = '已生成';\n      pill.className = 'pill ok'; pill.textContent = '已生成';\n    } else if (mode === 'dirty') {\n      state.className = 'tag stale'; state.textContent = '未更新';\n      action.className = 'tag stale'; action.textContent = '未更新';\n      pill.className = 'pill stale'; pill.textContent = '未更新';\n    } else {\n      state.className = 'tag stale'; state.textContent = '参数有误';\n      action.className = 'tag stale'; action.textContent = '参数有误';\n      pill.className = 'pill stale'; pill.textContent = '参数有误';\n    }\n  }\n\n  function generate() {\n    var target = server();\n    var pathRes = buildPath();\n    if (!target || pathRes.error) {\n      var msg = pathRes.error || $('sv-err').textContent || '参数有误';\n      $('out-link').value = '';\n      $('out-path').value = '';\n      $('id-server').textContent = '未生成';\n      $('out-err').textContent = msg;\n      syncSummary();\n      clearQR('参数修正并重新生成链接后可生成二维码', false);\n      dirty = true;\n      setState('error');\n      return false;\n    }\n    var link = buildLink(pathRes.value, target);\n    $('out-err').textContent = '';\n    $('out-path').value = pathRes.value;\n    $('out-link').value = link;\n    $('id-server').textContent = target.addr + ':' + target.port;\n    syncSummary();\n    if (link !== qrLink) {\n      var hadQR = !!qrLink;\n      qrLink = '';\n      clearQR(hadQR ? '参数已变更，旧二维码作废，请点击下方按钮重新生成' : '点击按钮后生成，未点击前不发起外部请求', false);\n    }\n    dirty = false;\n    $('gen-btn').classList.remove('dirty');\n    $('gen-btn').textContent = '生成链接';\n    setState('ok');\n    return true;\n  }\n\n  function markDirty() {\n    if (dirty) return;\n    if (qrLink) {\n      qrLink = '';\n      clearQR('参数已变更，请重新生成二维码', false);\n    }\n    dirty = true;\n    $('gen-btn').classList.add('dirty');\n    $('gen-btn').textContent = '参数已修改 · 点击更新';\n    setState('dirty');\n  }\n\n  function clearQR(text, isErr) {\n    qrSeq++;\n    if (qrUrl && typeof URL !== 'undefined' && URL.revokeObjectURL) {\n      try { URL.revokeObjectURL(qrUrl); } catch (e) {}\n      qrUrl = '';\n    }\n    var img = $('qr-img');\n    img.hidden = true;\n    img.removeAttribute('src');\n    var tip = $('qr-tip');\n    tip.className = 'qr-tip' + (isErr ? ' err' : '');\n    tip.textContent = text;\n    var btn = $('qr-gen');\n    btn.disabled = false;\n    btn.textContent = '生成二维码';\n  }\n\n  function makeQR() {\n    var link = $('out-link').value;\n    if (!link) {\n      clearQR('链接未生成，请先修正参数并生成链接', true);\n      return;\n    }\n    var seq = ++qrSeq;\n    var btn = $('qr-gen');\n    var tip = $('qr-tip');\n    var img = $('qr-img');\n    btn.disabled = true;\n    btn.textContent = '生成中…';\n    tip.className = 'qr-tip';\n    tip.textContent = '正在请求二维码服务…';\n    img.hidden = true;\n\n    fetch(QR_API + '?text=' + encodeURIComponent(link) + '&level=M&size=320&format=svg')\n      .then(function (r) { if (!r.ok) throw new Error('qr'); return r.blob(); })\n      .then(function (blob) {\n        if (seq !== qrSeq) return;\n        if (qrUrl && URL.revokeObjectURL) { try { URL.revokeObjectURL(qrUrl); } catch (e) {} }\n        qrUrl = URL.createObjectURL(blob);\n        img.src = qrUrl;\n        img.hidden = false;\n        qrLink = link;\n        tip.textContent = '手机扫码导入 · 点击放大';\n        btn.disabled = false;\n        btn.textContent = '重新生成二维码';\n      })\n      .catch(function () {\n        if (seq !== qrSeq) return;\n        clearQR('二维码生成失败，请重试或直接复制上方链接', true);\n      });\n  }\n\n  function singbox(path, target) {\n    var host = location.host;\n    var tag = $('nm').value.trim() || location.hostname || host;\n    var p = proto();\n    var ob = {\n      type: p,\n      tag: tag,\n      server: target.addr.replace(/^\\[|\\]$/g, ''),\n      server_port: +target.port,\n      tls: { enabled: true, server_name: host },\n      transport: {\n        type: 'ws',\n        path: path,\n        headers: { Host: host },\n        max_early_data: EARLY_DATA,\n        early_data_header_name: 'Sec-WebSocket-Protocol'\n      }\n    };\n    if (p === 'trojan') ob.password = D.trojanPass;\n    else ob.uuid = D.nodeId;\n    return JSON.stringify({ outbounds: [ob] }, null, 2);\n  }\n\n  function xray(path, target) {\n    var host = location.host;\n    var addr = target.addr.replace(/^\\[|\\]$/g, '');\n    var port = +target.port;\n    var tag = $('nm').value.trim() || location.hostname || host;\n    var p = proto();\n    var ob = {\n      protocol: p,\n      tag: tag,\n      streamSettings: {\n        network: 'ws',\n        security: 'tls',\n        tlsSettings: { serverName: host },\n        wsSettings: { type: 'ws', path: path, headers: { Host: host } }\n      }\n    };\n    if (p === 'trojan') {\n      ob.settings = { servers: [{ address: addr, port: port, password: D.trojanPass }] };\n    } else {\n      ob.settings = {\n        vnext: [{ address: addr, port: port, users: [{ id: D.nodeId, encryption: 'none' }] }]\n      };\n    }\n    return JSON.stringify({ outbounds: [ob] }, null, 2);\n  }\n\n  function download(name, text) {\n    var blob = new Blob([text], { type: 'application/json;charset=utf-8' });\n    var url = URL.createObjectURL(blob);\n    var a = document.createElement('a');\n    a.href = url;\n    a.download = name;\n    document.body.appendChild(a);\n    a.click();\n    document.body.removeChild(a);\n    setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) {} }, 0);\n  }\n\n  function exportCfg(kind) {\n    if (!generate()) return;\n    var path = $('out-path').value;\n    var t = server();\n    if (!path || !t) return;\n    var tag = ($('nm').value.trim() || location.hostname || 'node').replace(/[^\\w.-]+/g, '_');\n    download(kind === 'sb' ? tag + '-sing-box.json' : tag + '-xray.json', kind === 'sb' ? singbox(path, t) : xray(path, t));\n  }\n\n  function copy(text, btn) {\n    if (!text) return;\n    function done() {\n      btn.textContent = '已复制';\n      clearTimeout(copyTimers[btn.id]);\n      copyTimers[btn.id] = setTimeout(function () { btn.textContent = btn.getAttribute('data-label-copy') || '复制'; }, 1600);\n    }\n    function fallback() {\n      var ta = document.createElement('textarea');\n      ta.value = text;\n      ta.setAttribute('readonly', '');\n      ta.style.position = 'fixed';\n      ta.style.top = '-9999px';\n      document.body.appendChild(ta);\n      ta.select();\n      try { document.execCommand('copy'); } catch (e) {}\n      document.body.removeChild(ta);\n      done();\n    }\n    if (navigator.clipboard && navigator.clipboard.writeText) {\n      navigator.clipboard.writeText(text).then(done, fallback);\n    } else {\n      fallback();\n    }\n  }\n\n  /* ── Token 工具（纯本地计算：双向实时同步 + 链接反向解析 + 主面板回填） ── */\n\n  var tmLastEdit = 'strategy'; // 'strategy' | 'token'：修改 UUID 时优先重算最后编辑的一侧\n  var tmTab = 'sync';\n  var tmScroll = { sync: 0, parse: 0 };\n  var tmPwShown = false;\n  var tmParams = null;\n  var rpPwShown = false;\n  var rpParams = null;\n  var rpState = null;\n  var RP_DEFAULT_NOTE = '「送到双向同步页」会把解码出的策略串放入「Token 双向同步」页签实时重编码（普通查询串链接可借此一键转成 Path Token）。「应用到主面板并生成链接」会覆盖主面板当前表单，自动设置 Path Token 开关并重新生成链接。';\n  var RP_KEYS = [\n    ['proto', 'rp-v-proto', 'rp-c-proto'],\n    ['cred', 'rp-v-cred', 'rp-c-cred'],\n    ['server', 'rp-v-server', 'rp-c-server'],\n    ['sni', 'rp-v-sni', 'rp-c-sni'],\n    ['name', 'rp-v-name', 'rp-c-name'],\n    ['prefix', 'rp-v-prefix', 'rp-c-prefix'],\n    ['token', 'rp-v-token', 'rp-c-token'],\n    ['strategy', 'rp-v-strategy', 'rp-c-strategy']\n  ];\n\n  function escHtml(s) {\n    return String(s == null ? '' : s)\n      .replace(/&/g, '&amp;').replace(/<\/g, '&lt;').replace(/>/g, '&gt;')\n      .replace(/\"/g, '&quot;').replace(/'/g, '&#39;');\n  }\n\n  function decPart(s) {\n    try { return decodeURIComponent(s); } catch (e) { return s; }\n  }\n\n  function parseAddrPort(seg, dflt) {\n    if (!seg || typeof seg !== 'string') return null;\n    var host, port, m, c, p;\n    if (seg.charAt(0) === '[') {\n      m = seg.match(/^\\[([^\\]]+)\\](?::(\\d+))?$/);\n      if (!m || m[1].indexOf(':') === -1) return null;\n      host = m[1];\n      port = m[2] ? +m[2] : dflt;\n    } else {\n      c = seg.indexOf(':');\n      if (c === -1) { host = seg; port = dflt; }\n      else {\n        if (seg.indexOf(':', c + 1) !== -1) return null;\n        host = seg.slice(0, c);\n        p = seg.slice(c + 1);\n        if (!/^\\d+$/.test(p)) return null;\n        port = +p;\n      }\n    }\n    if (!host || /[\\s\\\\/?#@]/.test(host)) return null;\n    if (!Number.isInteger(port) || port < 1 || port > 65535) return null;\n    return [host, port];\n  }\n\n  function parseAuthHostInfo(raw, dfltPort) {\n    var username = '', password = '', hostPart = raw;\n    var at = raw.lastIndexOf('@');\n    var hasAuth = at !== -1;\n    if (hasAuth) {\n      var authPart = raw.substring(0, at);\n      hostPart = raw.substring(at + 1);\n      var i = authPart.indexOf(':');\n      if (i !== -1) {\n        username = decPart(authPart.substring(0, i));\n        password = decPart(authPart.substring(i + 1));\n      } else username = decPart(authPart);\n    }\n    var hp = parseAddrPort(hostPart, dfltPort);\n    if (!hp) return null;\n    if (hasAuth) {\n      var enc = new TextEncoder();\n      if (enc.encode(username).length > 255 || enc.encode(password).length > 255) return null;\n    }\n    return { username: username, password: password, hasAuth: hasAuth, hostname: hp[0], port: hp[1] };\n  }\n\n  function parseProxyInfo(raw) {\n    if (!raw) return null;\n    var m = raw.match(/^(socks5h?|https?):\\/\\/(.+)$/i);\n    if (!m) return null;\n    var scheme = m[1].toLowerCase();\n    var type = scheme.indexOf('socks5') === 0 ? 'S5' : 'H';\n    var cfg = parseAuthHostInfo(m[2], type === 'S5' ? 1080 : 8080);\n    if (!cfg) return null;\n    cfg.scheme = scheme;\n    cfg.tls = scheme === 'https';\n    cfg.type = type;\n    return cfg;\n  }\n\n  function b64urlToBytes(str) {\n    if (!str || !/^[A-Za-z0-9_-]+$/.test(str)) {\n      throw new Error('Token 含非法字符（仅允许 A-Z a-z 0-9 - _）或为空');\n    }\n    var s = str.replace(/-/g, '+').replace(/_/g, '/');\n    while (s.length % 4) s += '=';\n    var bin;\n    try { bin = atob(s); } catch (e) { throw new Error('Token 的 base64 编码损坏（长度或填充不合法）'); }\n    var out = new Uint8Array(bin.length);\n    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);\n    return out;\n  }\n\n  function hasKnownStrategyKey(sp) {\n    for (var k in STRATEGY_KEYS) {\n      if (Object.prototype.hasOwnProperty.call(STRATEGY_KEYS, k) && sp.has(k)) return true;\n    }\n    return false;\n  }\n\n  function decodeTokenStrict(token, uuid) {\n    var key = uuidKeyBytes(uuid);\n    if (!key) throw new Error('UUID 格式不正确（应为 8-4-4-4-12 的十六进制 UUID）');\n    var ct = b64urlToBytes(token);\n    if (!ct.length) throw new Error('Token 解码后为空');\n    var pt = new Uint8Array(ct.length);\n    for (var i = 0; i < ct.length; i++) pt[i] = ct[i] ^ key[i % 16];\n    var raw;\n    try { raw = new TextDecoder('utf-8', { fatal: true }).decode(pt); }\n    catch (e) { throw new Error('密钥 UUID 不匹配，或 Token 被截断/篡改（还原结果不是合法文本）'); }\n    if (raw.indexOf('=') === -1) throw new Error('密钥 UUID 不匹配，或 Token 不是策略串（缺少 = 号）');\n    var sp = new URLSearchParams(raw);\n    if (!hasKnownStrategyKey(sp)) throw new Error('密钥 UUID 不匹配，或 Token 不含已知策略键（s5/h/ip/g5/gh/ll 等）');\n    return { raw: raw, params: sp };\n  }\n\n  /* 与 src/core.js 的 parseStrategy 同序同规则，返回错误信息数组 */\n  function validateStrategy(sp) {\n    var errors = [];\n    var llRaw = sp.get('ll') || '0';\n    var profiles = D.profiles || {};\n    if (!Object.prototype.hasOwnProperty.call(profiles, llRaw)) {\n      return ['参数 ll=' + llRaw + ' 不存在，可用值 ' + Object.keys(profiles).join(' / ')];\n    }\n    function nonEmpty(k) { var v = sp.get(k); return v !== null && v !== ''; }\n    var pairs = [['s5', 'socks5'], ['h', 'http'], ['ip', 'proxyip']];\n    for (var i = 0; i < pairs.length; i++) {\n      if (nonEmpty(pairs[i][0]) && nonEmpty(pairs[i][1])) {\n        errors.push('参数 ' + pairs[i][0] + ' 与别名 ' + pairs[i][1] + ' 不能重复指定');\n      }\n    }\n    if (nonEmpty('g5') && nonEmpty('gh')) errors.push('参数 g5 与 gh 不能同时指定（全局出站只能二选一）');\n    var hasGlobal = nonEmpty('g5') || nonEmpty('gh');\n    var hasLocal = nonEmpty('s5') || nonEmpty('socks5') || nonEmpty('h') || nonEmpty('http') || nonEmpty('ip') || nonEmpty('proxyip');\n    if (hasGlobal && hasLocal) errors.push('全局出站参数（g5/gh）不能与局部备用参数（s5/h/ip）混用');\n\n    function checkProxy(keys, want, scheme) {\n      for (var j = 0; j < keys.length; j++) {\n        var k = keys[j], raw = sp.get(k);\n        if (raw === null || raw === '') continue;\n        var full = /^[a-z][a-z0-9+.-]*:\\/\\//i.test(raw) ? raw : scheme + raw;\n        var p = parseProxyInfo(full);\n        if (!p) { errors.push('参数 ' + k + ' 不是合法的代理地址'); return; }\n        if (p.type !== want) { errors.push('参数 ' + k + ' 需要 ' + scheme + ' 协议'); return; }\n      }\n    }\n    checkProxy(['g5'], 'S5', 'socks5://');\n    checkProxy(['gh'], 'H', 'http://');\n    checkProxy(['s5', 'socks5'], 'S5', 'socks5://');\n    checkProxy(['h', 'http'], 'H', 'http://');\n\n    var ipRaw = sp.get('ip') || sp.get('proxyip');\n    if (ipRaw && !parseAddrPort(decPart(ipRaw), 443)) errors.push('参数 ip 不是合法的 host:port');\n    return errors;\n  }\n\n  function fmtHostPort(host, port) {\n    var h = String(host);\n    if (h.indexOf(':') !== -1 && h.charAt(0) !== '[') h = '[' + h + ']';\n    return h + ':' + port;\n  }\n\n  function proxyDetailHtml(raw, label, shown) {\n    var full = /^[a-z][a-z0-9+.-]*:\\/\\//i.test(raw) ? raw : (label.indexOf('SOCKS5') === 0 ? 'socks5://' : 'http://') + raw;\n    var p = parseProxyInfo(full);\n    if (!p) return label + '：<span class=\"tm-code\">' + escHtml(raw) + '<\/span>（地址无法解析）';\n    var authText = p.hasAuth\n      ? ('用户名 <span class=\"tm-code\">' + escHtml(p.username || '（空）') + '<\/span>，密码 <span class=\"tm-code\">' +\n        (shown ? escHtml(p.password) : '••••••') + '<\/span>')\n      : '无认证';\n    return label + '：地址 <span class=\"tm-code\">' + escHtml(fmtHostPort(p.hostname, p.port)) + '<\/span>（' + escHtml(p.scheme) + '）<br>' + authText;\n  }\n\n  function renderDetailInto(boxId, eyeId, sp, shown) {\n    var rows = [];\n    var hasCred = false;\n    var seen = {};\n    sp.forEach(function (val, key) {\n      if (seen[key]) return;\n      seen[key] = true;\n      var row = '';\n      if (key === 'll') {\n        row = '<b>ll=' + escHtml(val || '0') + '<\/b>传输档位：' + escHtml(LL_NAMES[val || '0'] || '自定义值');\n      } else if (key === 's5' || key === 'socks5') {\n        row = '<b>' + escHtml(key) + '<\/b>' + proxyDetailHtml(val, 'SOCKS5 备用', shown);\n        hasCred = true;\n      } else if (key === 'h' || key === 'http') {\n        row = '<b>' + escHtml(key) + '<\/b>' + proxyDetailHtml(val, 'HTTP 备用（CONNECT）', shown);\n        hasCred = true;\n      } else if (key === 'g5') {\n        row = '<b>g5<\/b>' + proxyDetailHtml(val, 'SOCKS5 全局', shown);\n        hasCred = true;\n      } else if (key === 'gh') {\n        row = '<b>gh<\/b>' + proxyDetailHtml(val, 'HTTP 全局（CONNECT）', shown);\n        hasCred = true;\n      } else if (key === 'ip' || key === 'proxyip') {\n        var a = parseAddrPort(decPart(val), 443);\n        row = '<b>' + escHtml(key) + '<\/b>proxyip 中转：地址 <span class=\"tm-code\">' + escHtml(a ? fmtHostPort(a[0], a[1]) : val) + '<\/span>';\n      } else {\n        row = '<b>' + escHtml(key) + '<\/b>未识别的参数 <span class=\"tm-code\">' + escHtml(val) + '<\/span>（服务端忽略此键）';\n      }\n      rows.push('<div class=\"tm-row\">' + row + '<\/div>');\n    });\n    $(boxId).innerHTML = rows.join('') || '<div class=\"tm-row\">无策略参数（默认纯直连 + 均衡档）<\/div>';\n    $(eyeId).hidden = !hasCred;\n    $(eyeId).textContent = shown ? '隐藏凭据' : '显示凭据';\n  }\n\n  function setVerdict(id, kind, text) {\n    var el = $(id);\n    el.className = 'tm-verdict ' + kind;\n    el.textContent = text;\n  }\n\n  /* 策略串松散解析与规范化：允许直接写原始代理地址，%XX 按标准 URL 规则解码一次 */\n  function splitLoosePairs(input) {\n    var s = String(input || '').trim().replace(/^\\?/, '');\n    if (!s) return [];\n    return s.split(/&(?=[A-Za-z_][A-Za-z0-9_-]*=)/).filter(function (seg) { return seg.trim() !== ''; });\n  }\n\n  function parseLooseMap(input) {\n    var pairs = splitLoosePairs(input);\n    var map = new Map();\n    for (var i = 0; i < pairs.length; i++) {\n      var seg = pairs[i];\n      var eq = seg.indexOf('=');\n      if (eq === -1) {\n        var kOnly = decPart(seg.trim());\n        if (kOnly) map.set(kOnly, '');\n      } else {\n        var k = decPart(seg.slice(0, eq).trim());\n        var v = decPart(seg.slice(eq + 1).trim());\n        if (k) map.set(k, v);\n      }\n    }\n    return map;\n  }\n\n  // 生成与服务端 buildProxyUrl 完全一致的内部代理 URL（用户凭据编码一次）\n  function buildInnerProxyUrl(raw) {\n    if (!/^[a-z][a-z0-9+.-]*:\\/\\//i.test(raw)) return raw;\n    var p = parseProxyInfo(raw);\n    if (!p) return raw;\n    var auth = '';\n    if (p.hasAuth || p.username || p.password) {\n      auth = encodeURIComponent(p.username) + (p.password ? ':' + encodeURIComponent(p.password) : '') + '@';\n    }\n    return p.scheme + '://' + auth + fmtHostPort(p.hostname, p.port);\n  }\n\n  var PROXY_STRATEGY_KEYS = { s5: 1, socks5: 1, h: 1, http: 1, g5: 1, gh: 1 };\n\n  function canonicalQueryFromInput(input) {\n    var map = parseLooseMap(input);\n    var parts = [];\n    map.forEach(function (v, k) {\n      var val = PROXY_STRATEGY_KEYS[k] ? buildInnerProxyUrl(v) : v;\n      parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(val));\n    });\n    return { query: parts.join('&'), map: map };\n  }\n\n  function currentTmPrefix() {\n    var p = $('tm-path-prefix').value.trim();\n    if (!p) p = pathVal();\n    if (p.charAt(0) !== '/') p = '/' + p;\n    return p.replace(/\\/+$/, '');\n  }\n\n  function tmPreviewTarget() {\n    return server() || { addr: (location.hostname || location.host || '127.0.0.1'), port: location.port || '443' };\n  }\n\n  function writeTmPreviewPath(tok) {\n    var fp = tok ? (currentTmPrefix() + '/' + tok + '?ed=' + EARLY_DATA) : '';\n    $('tm-fullpath').value = fp;\n    $('tm-link').value = fp ? buildLink(fp, tmPreviewTarget()) : '';\n    return fp;\n  }\n\n  function syncFromStrategy() {\n    var text = $('tm-strategy').value;\n    var uuid = $('tm-uuid').value.trim();\n    tmPwShown = false;\n    if (!text.trim()) {\n      $('tm-token').value = '';\n      writeTmPreviewPath('');\n      tmParams = new URLSearchParams('');\n      renderDetailInto('tm-detail', 'tm-eye', tmParams, false);\n      setVerdict('tm-verdict', 'info', '策略串为空。可直接输入如 ll=2&s5=socks5://user:pass@1.2.3.4:1080，或点击上方「导入主面板当前配置」。');\n      $('tm-meta').textContent = '';\n      return;\n    }\n    if (!uuidKeyBytes(uuid)) {\n      $('tm-token').value = '';\n      writeTmPreviewPath('');\n      tmParams = null;\n      renderDetailInto('tm-detail', 'tm-eye', new URLSearchParams(''), false);\n      setVerdict('tm-verdict', 'bad', '密钥 UUID 格式不正确（应为 8-4-4-4-12 十六进制 UUID），无法编码 Token。');\n      $('tm-meta').textContent = '';\n      return;\n    }\n    var canon = canonicalQueryFromInput(text);\n    var sp = new URLSearchParams(canon.query);\n    var tok = encodeTokenWith(canon.query, uuid);\n    $('tm-token').value = tok;\n    tmParams = sp;\n    var errors = validateStrategy(sp);\n    var knownOk = hasKnownStrategyKey(sp);\n    if (!canon.map.size) {\n      setVerdict('tm-verdict', 'bad', '未识别到有效的 key=value 参数，服务端无法解析该策略串，握手会返回 404。');\n    } else if (!knownOk) {\n      setVerdict('tm-verdict', 'bad', '策略串不含服务端认识的策略键（ll / s5 / h / ip / g5 / gh 等），服务端会拒绝并返回 404。');\n    } else if (errors.length) {\n      setVerdict('tm-verdict', 'bad', '参数校验未通过，服务端握手会返回 404：' + errors.join('；'));\n    } else {\n      var note = canon.query === text.trim() ? '' : '（已自动完成标准 URL 编码，上方保持你的原始输入不变）';\n      setVerdict('tm-verdict', 'ok', '参数校验通过，已实时生成 Token，服务端可正常握手。' + note);\n    }\n    renderDetailInto('tm-detail', 'tm-eye', sp, false);\n    var fp = writeTmPreviewPath(tok);\n    $('tm-meta').textContent = '实际编码查询串：' + (canon.query || '（空）') + ' · Token 长度：' + tok.length + ' 字符 · 完整 Path 长度：' + fp.length +\n      (fp.length > 1024 ? '（超过 1024 字符上限，可能被拒绝）' : ' 字符');\n  }\n\n  function syncFromToken() {\n    var tok = $('tm-token').value.trim();\n    var uuid = $('tm-uuid').value.trim();\n    tmPwShown = false;\n    if (!tok) {\n      $('tm-strategy').value = '';\n      writeTmPreviewPath('');\n      tmParams = new URLSearchParams('');\n      renderDetailInto('tm-detail', 'tm-eye', tmParams, false);\n      setVerdict('tm-verdict', 'info', 'Token 已清空。可粘贴新的 Token 自动解码，或直接在上方的策略串里输入参数。');\n      $('tm-meta').textContent = '';\n      return;\n    }\n    if (!uuidKeyBytes(uuid)) {\n      $('tm-token').setAttribute('aria-invalid', 'true');\n      writeTmPreviewPath('');\n      setVerdict('tm-verdict', 'bad', '密钥 UUID 格式不正确（应为 8-4-4-4-12 十六进制 UUID），无法解码 Token。');\n      return;\n    }\n    try {\n      var dec = decodeTokenStrict(tok, uuid);\n      $('tm-token').removeAttribute('aria-invalid');\n      $('tm-strategy').value = dec.raw;\n      tmParams = dec.params;\n      var errors = validateStrategy(dec.params);\n      if (errors.length) setVerdict('tm-verdict', 'bad', 'Token 解码成功，但服务端策略校验会拒绝（握手 404）：' + errors.join('；'));\n      else setVerdict('tm-verdict', 'ok', 'Token 解码成功，参数校验通过（已同步到上方策略串，可直接修改文字重新生成 Token）。');\n      renderDetailInto('tm-detail', 'tm-eye', dec.params, false);\n      var fp = writeTmPreviewPath(tok);\n      $('tm-meta').textContent = 'Token 长度：' + tok.length + ' 字符 · 解码策略串长度：' + dec.raw.length + ' 字符 · 完整 Path 长度：' + fp.length +\n        (fp.length > 1024 ? '（超过 1024 字符上限，可能被拒绝）' : ' 字符');\n    } catch (e) {\n      $('tm-token').setAttribute('aria-invalid', 'true');\n      tmParams = null;\n      // 保留上方已写策略串不被坏 Token 清掉，但清空派生链接避免误复制\n      writeTmPreviewPath('');\n      renderDetailInto('tm-detail', 'tm-eye', new URLSearchParams(''), false);\n      setVerdict('tm-verdict', 'bad', 'Token 解码失败（上方策略串保持原样未改动）：' + (e.message || '无效 Token'));\n      $('tm-meta').textContent = '';\n    }\n  }\n\n  function fillStrategyFromMainForm() {\n    var t = ptypeVal();\n    var parts = ['ll=' + llv()];\n    if (t === 'ip') {\n      var ip = $('ip-host').value.trim();\n      if (!ip) return { error: '主面板当前选择 proxyip 中转，但中转地址为空，请先填写地址。' };\n      parts.push('ip=' + ip);\n    } else if (t !== 'direct') {\n      var px = buildProxyUrl(t);\n      if (px.error) return { error: '主面板代理信息不完整：' + px.error };\n      parts.push(t + '=' + safeDecode(px.value));\n    }\n    return { query: parts.join('&') };\n  }\n\n  function setTmApplyStatus(text, isErr) {\n    var el = $('tm-apply-status');\n    el.className = 'tm-hint' + (isErr ? ' bad' : '');\n    el.textContent = text;\n  }\n\n  function applyBuilder() {\n    var llSel = $('tm-b-ll').value;\n    var typeSel = $('tm-b-type').value;\n    var valRaw = $('tm-b-val').value.trim();\n    var hint = $('tm-b-hint');\n    if (!llSel && !typeSel) {\n      hint.textContent = '请至少选择一个档位或出站方式后再写入。';\n      return;\n    }\n    var map = parseLooseMap($('tm-strategy').value);\n    if (llSel !== '') map.set('ll', llSel);\n\n    if (typeSel === 'direct') {\n      ['s5', 'socks5', 'h', 'http', 'ip', 'proxyip', 'g5', 'gh'].forEach(function (k) { map.delete(k); });\n    } else if (typeSel) {\n      if (!valRaw) {\n        hint.textContent = '请在下方输入框粘贴代理链接或填写 host:port 后再写入该出站方式。';\n        return;\n      }\n      if (typeSel === 'ip') {\n        var ipClean = valRaw.replace(/^[a-z][a-z0-9+.-]*:\\/\\//i, '').split(/[/?#]/)[0];\n        var hp = parseAddrPort(ipClean, 443);\n        if (!hp) { hint.textContent = 'proxyip 地址格式不正确：应为 host 或 host:port（IPv6 带方括号，端口 1-65535）。'; return; }\n        map.delete('proxyip');\n        map.set('ip', fmtHostPort(hp[0], hp[1]));\n      } else {\n        var wantSocks = typeSel === 's5' || typeSel === 'g5';\n        if (/^[a-z][a-z0-9+.-]*:\\/\\//i.test(valRaw)) {\n          var parsed = parseLink(valRaw);\n          if (!parsed) { hint.textContent = '代理链接格式无法识别，请检查是否为 socks5://user:pass@host:1080 或 http://host:8080。'; return; }\n          if (parsed.socks !== wantSocks) {\n            hint.textContent = '链接协议与所选出站不符：当前选的是 ' + (wantSocks ? 'SOCKS5' : 'HTTP') + '，但粘贴的是 ' + (parsed.socks ? 'SOCKS5' : 'HTTP') + ' 代理。';\n            return;\n          }\n          var scheme = wantSocks ? (parsed.socksh ? 'socks5h' : 'socks5') : (parsed.tls ? 'https' : 'http');\n          var auth = (parsed.user || parsed.pass) ? (parsed.user + (parsed.pass ? ':' + parsed.pass : '') + '@') : '';\n          var hostOnly = parsed.host.replace(/^\\[|\\]$/g, '');\n          map.set(typeSel, scheme + '://' + auth + fmtHostPort(hostOnly, +parsed.port));\n        } else {\n          var hp2 = parseAddrPort(valRaw, wantSocks ? 1080 : 8080);\n          if (!hp2) { hint.textContent = '代理地址格式不正确，支持纯 host:port 或带协议头的完整链接（IPv6 带方括号）。'; return; }\n          map.set(typeSel, (wantSocks ? 'socks5://' : 'http://') + fmtHostPort(hp2[0], hp2[1]));\n        }\n        if (typeSel === 's5') map.delete('socks5');\n        if (typeSel === 'h') map.delete('http');\n      }\n    }\n\n    var parts = [];\n    map.forEach(function (v, k) { parts.push(k + '=' + v); });\n    $('tm-strategy').value = parts.join('&');\n    $('tm-b-val').value = '';\n    tmLastEdit = 'strategy';\n    hint.textContent = '已合并写入策略串并重新生成 Token（下方校验结果已同步刷新）。';\n    syncFromStrategy();\n  }\n\n  /* ── 链接反向解析 ── */\n\n  function parseShareLink(raw) {\n    var m = String(raw || '').trim().match(/^(vless|trojan):\\/\\/([^@\\/\\s?#]+)@([^\\/\\s?#]+)(?:\\?([^#]*))?(?:#([\\s\\S]*))?$/i);\n    if (!m) return null;\n    var sp = new URLSearchParams(m[4] || '');\n    var hp = parseAddrPort(m[3], 443);\n    return {\n      proto: m[1].toLowerCase(),\n      cred: decPart(m[2]),\n      serverHost: hp ? hp[0] : m[3],\n      serverPort: hp ? String(hp[1]) : '',\n      hostOk: !!hp,\n      name: m[5] !== undefined ? safeDecode(m[5]) : '',\n      sni: sp.get('sni') || sp.get('host') || '',\n      wsPath: sp.get('path') || ''\n    };\n  }\n\n  // 与服务端 matchRoute 完全一致的路由与尾段判定\n  function analyzeWsPath(wsPath, uuid) {\n    var raw = String(wsPath || '').trim();\n    if (raw && raw.charAt(0) !== '/') raw = '/' + raw;\n    var outerQuery = '';\n    var qi = raw.indexOf('?');\n    if (qi >= 0) { outerQuery = raw.slice(qi + 1); raw = raw.slice(0, qi); }\n    var inlineQuery = '';\n    var low = raw.toLowerCase().indexOf('%3f');\n    if (low >= 0) { inlineQuery = raw.slice(low + 3); raw = raw.slice(0, low); }\n    var cleanPath = raw;\n\n    var prefix = '';\n    var paths = D.paths || [];\n    for (var i = 0; i < paths.length; i++) {\n      var p = paths[i];\n      if (cleanPath === p || (cleanPath.length > p.length && cleanPath.indexOf(p + '/') === 0)) { prefix = p; break; }\n    }\n    if (!prefix) {\n      return {\n        kind: 'invalid', prefix: '', token: '', fullPath: wsPath, params: null, strategyText: '',\n        outerQuery: outerQuery, inlineQuery: inlineQuery,\n        message: '路径未命中任何预设接入路径（' + paths.join(' / ') + '），服务端路由校验直接返回 404'\n      };\n    }\n\n    var tail = cleanPath.length > prefix.length ? cleanPath.slice(prefix.length + 1) : '';\n    if (tail.indexOf('/') !== -1) {\n      var qMulti = inlineQuery ? inlineQuery : outerQuery;\n      return {\n        kind: 'plain', prefix: prefix, token: '', fullPath: wsPath, params: new URLSearchParams(qMulti || ''),\n        strategyText: qMulti, multiLevel: true, outerQuery: outerQuery, inlineQuery: inlineQuery\n      };\n    }\n    if (cleanPath.length > prefix.length && tail === '') {\n      return {\n        kind: 'invalid', prefix: prefix, token: '', fullPath: wsPath, params: null, strategyText: '',\n        outerQuery: outerQuery, inlineQuery: inlineQuery,\n        message: '路径末尾多了一个空斜杠段（' + prefix + '/），服务端将其视为损坏的 Token 尾段而返回 404（去掉末尾斜杠即恢复正常）'\n      };\n    }\n    if (!tail) {\n      var useQ = inlineQuery ? inlineQuery : outerQuery;\n      return {\n        kind: 'plain', prefix: prefix, token: '', fullPath: wsPath, params: new URLSearchParams(useQ || ''),\n        strategyText: useQ, exactMatch: true, outerQuery: outerQuery, inlineQuery: inlineQuery\n      };\n    }\n    try {\n      var dec = decodeTokenStrict(tail, uuid);\n      var merged = dec.params;\n      if (inlineQuery) {\n        merged = new URLSearchParams(inlineQuery);\n        dec.params.forEach(function (v, k) { merged.set(k, v); });\n      }\n      return {\n        kind: 'token', prefix: prefix, token: tail, fullPath: wsPath, params: merged,\n        strategyText: dec.raw, outerQuery: outerQuery, inlineQuery: inlineQuery\n      };\n    } catch (e) {\n      return {\n        kind: 'invalid', prefix: prefix, token: tail, fullPath: wsPath, params: null, strategyText: '',\n        outerQuery: outerQuery, inlineQuery: inlineQuery,\n        message: 'Token 尾段解码失败：' + (e.message || '无效 Token') + '（服务端此时直接返回 404，不会改用外层查询串）'\n      };\n    }\n  }\n\n  function checkFormRepresentable(sp) {\n    var active = [];\n    function nonEmpty(k) { var v = sp.get(k); return v !== null && v !== ''; }\n    if (nonEmpty('g5')) active.push('g5');\n    if (nonEmpty('gh')) active.push('gh');\n    if (nonEmpty('s5') || nonEmpty('socks5')) active.push('s5');\n    if (nonEmpty('h') || nonEmpty('http')) active.push('h');\n    if (nonEmpty('ip') || nonEmpty('proxyip')) active.push('ip');\n    if (active.length > 1) {\n      return {\n        ok: false,\n        msg: '策略同时启用了多路局部备用（' + active.join(' + ') + '），服务端支持并存竞速，但主面板出站卡片为单选，无法完整表达。为避免丢失线路，工具不会改写主面板表单——请直接使用上方生成的完整 Path 或节点链接。'\n      };\n    }\n    return { ok: true, active: active, single: active[0] || 'direct' };\n  }\n\n  function setRpRow(key, val) {\n    RP_KEYS.forEach(function (pair) {\n      if (pair[0] === key) $(pair[1]).value = val == null ? '' : String(val);\n    });\n  }\n\n  function updateRpButtonsAndNote(notePrefix) {\n    var btnApply = $('rp-apply'), btnSync = $('rp-to-sync');\n    var notes = [];\n    var canApply = false;\n    var canSync = false;\n\n    if (rpState && rpState.params && rpState.kind !== 'invalid') {\n      var sErr = validateStrategy(rpState.params);\n      var rep = checkFormRepresentable(rpState.params);\n      canSync = true;\n      canApply = sErr.length === 0 && rep.ok;\n      rpState.useToken = rpState.kind === 'token';\n      if (!rep.ok) notes.push(rep.msg);\n      if (sErr.length) notes.push('参数校验未通过：' + sErr.join('；'));\n      if (rpState.kind === 'plain') notes.push('源路径使用明文查询串，应用后「隐藏出站参数（Path Token）」保持关闭；如需改成 Token，点「送到双向同步页」即可自动转换。');\n      else notes.push('应用后将开启「隐藏出站参数（Path Token）」。');\n      if (rpState.link) {\n        if (rpState.link.proto === 'vless' && rpState.link.cred && rpState.link.cred !== D.nodeId) {\n          notes.push('链接 UUID 与本节点不同：应用后生成的链接使用本节点 UUID 与本节点密钥加密。');\n        }\n        if (rpState.link.proto === 'trojan' && rpState.link.cred && rpState.link.cred !== D.trojanPass) {\n          notes.push('链接密码与本节点 Trojan 密码不同：应用后生成的链接使用本节点 Trojan 密码。');\n        }\n        if (rpState.link.sni && rpState.link.sni !== (location.host || '')) {\n          notes.push('原链接 SNI（' + rpState.link.sni + '）与当前面板域名不同：主面板生成链接的 SNI 固定使用当前面板域名。');\n        }\n      }\n      if (rpState.prefix && (D.paths || []).indexOf(rpState.prefix) === -1) {\n        notes.push('接入前缀 ' + rpState.prefix + ' 不在预设单选项中，应用后作为自定义前缀写入（需服务端 CFG.pathPrefix 同样包含它）。');\n      }\n    } else {\n      notes.push('解析出合法且服务端接受的策略参数后，才能应用到主面板或送去双向同步。');\n    }\n\n    btnApply.disabled = !canApply;\n    btnSync.disabled = !canSync;\n    $('rp-backfill-note').textContent = (notePrefix ? notePrefix + ' ' : '') + (notes.length ? notes.join(' ') : RP_DEFAULT_NOTE);\n  }\n\n  function runReverseParse() {\n    var raw = $('rp-input').value.trim();\n    rpPwShown = false;\n    rpParams = null;\n    rpState = null;\n    if (!raw) {\n      setVerdict('rp-verdict', 'info', '粘贴链接后自动拆分字段并解码 Token。');\n      $('rp-meta').textContent = '';\n      RP_KEYS.forEach(function (pair) { $(pair[1]).value = ''; });\n      renderDetailInto('rp-detail', 'rp-eye', new URLSearchParams(''), false);\n      updateRpButtonsAndNote('');\n      return;\n    }\n\n    var link = null;\n    var uuid = $('tm-uuid').value.trim();\n    var a = null;\n    var extraNotes = [];\n\n    if (/^[a-z][a-z0-9+.-]*:\\/\\//i.test(raw)) {\n      link = parseShareLink(raw);\n      if (!link || !link.hostOk) {\n        setVerdict('rp-verdict', 'bad', '链接格式无法识别：仅支持合法的 vless:// 或 trojan:// 链接（地址端口需正确，IPv6 须带方括号）。');\n        $('rp-meta').textContent = '';\n        RP_KEYS.forEach(function (pair) { $(pair[1]).value = ''; });\n        renderDetailInto('rp-detail', 'rp-eye', new URLSearchParams(''), false);\n        updateRpButtonsAndNote('链接解析失败。');\n        return;\n      }\n      if (link.proto === 'vless' && UUID_RE.test(link.cred) && link.cred.toLowerCase() !== uuid.toLowerCase()) {\n        uuid = link.cred;\n        $('tm-uuid').value = uuid;\n        extraNotes.push('已自动把解码密钥 UUID 切换为该链接的 UUID（「Token 双向同步」页签的密钥也一并更新）。');\n        // 同步页若已有内容，跟随新密钥重算保持一致\n        if ($('tm-strategy').value.trim()) { tmLastEdit = 'strategy'; syncFromStrategy(); }\n        else if ($('tm-token').value.trim()) { tmLastEdit = 'token'; syncFromToken(); }\n      } else if (link.proto === 'trojan') {\n        extraNotes.push('Trojan 链接凭据是密码而非 UUID，Token 解码仍使用「Token 双向同步」页签里的密钥 UUID（' + uuid + '）。');\n      }\n      var wsPath = link.wsPath || pathVal();\n      if (!link.wsPath) extraNotes.push('链接未包含 path 参数，暂按主面板当前接入路径分析。');\n      a = analyzeWsPath(wsPath, uuid);\n    } else if (raw.charAt(0) === '/') {\n      a = analyzeWsPath(raw, uuid);\n      extraNotes.push('输入为完整 Path（非完整链接），协议、凭据与服务器地址字段留空，应用时沿用主面板当前值。');\n    } else {\n      var prefixBare = pathVal();\n      try {\n        var bare = decodeTokenStrict(raw, uuid);\n        a = {\n          kind: 'token', prefix: prefixBare, token: raw,\n          fullPath: prefixBare + '/' + raw + '?ed=' + EARLY_DATA,\n          params: bare.params, strategyText: bare.raw, outerQuery: '', inlineQuery: ''\n        };\n      } catch (e) {\n        a = {\n          kind: 'invalid', prefix: prefixBare, token: raw, fullPath: '',\n          params: null, strategyText: '', outerQuery: '', inlineQuery: '',\n          message: 'Token 解码失败：' + (e.message || '无效 Token')\n        };\n      }\n      extraNotes.push('输入按纯 Token 处理，完整 Path 的接入前缀取当前面板路径 ' + prefixBare + '。');\n    }\n\n    var linkServer = '';\n    if (link && link.serverHost) {\n      var sh = link.serverHost.indexOf(':') !== -1 ? '[' + link.serverHost + ']' : link.serverHost;\n      linkServer = sh + ':' + link.serverPort;\n    }\n    setRpRow('proto', link ? link.proto.toUpperCase() : '');\n    setRpRow('cred', link ? link.cred : '');\n    setRpRow('server', linkServer);\n    setRpRow('sni', link ? link.sni : '');\n    setRpRow('name', link ? link.name : '');\n    setRpRow('prefix', a.prefix || '');\n    setRpRow('token', a.token || (a.kind === 'plain' ? '（未使用 Token，参数在查询串中）' : ''));\n    setRpRow('strategy', a.params ? a.strategyText : '');\n\n    var meta = extraNotes.slice();\n    meta.push('接入前缀：' + (a.prefix || '未命中'));\n    if (a.token) meta.push('Token 长度：' + a.token.length + ' 字符');\n    if (a.kind === 'token' && a.outerQuery) meta.push('外层 ? 查询串存在（服务端在 Token 模式下忽略外层策略参数）：' + a.outerQuery);\n    if (a.inlineQuery) meta.push('%3F 内联参数已按服务端规则合并（同名键 Token 内优先）');\n    $('rp-meta').textContent = meta.join(' · ');\n\n    if (a.kind === 'invalid') {\n      rpState = a;\n      a.params = null;\n      rpParams = null;\n      renderDetailInto('rp-detail', 'rp-eye', new URLSearchParams(''), false);\n      setVerdict('rp-verdict', 'bad', '服务端握手会返回 404：' + a.message);\n      updateRpButtonsAndNote('当前内容无法作为合法连接使用。');\n      return;\n    }\n\n    rpParams = a.params;\n    renderDetailInto('rp-detail', 'rp-eye', a.params, false);\n    rpState = {\n      kind: a.kind, prefix: a.prefix, token: a.token, fullPath: a.fullPath,\n      params: new URLSearchParams(a.params.toString()), strategyText: a.strategyText,\n      link: link, uuid: uuid\n    };\n    var errors = validateStrategy(a.params);\n    if (errors.length) {\n      setVerdict('rp-verdict', 'bad', '服务端会拒绝连接（握手返回 404）：' + errors.join('；'));\n    } else if (a.kind === 'plain') {\n      var desc = a.strategyText\n        ? (a.multiLevel ? '多级尾段按普通路径处理，策略参数取自查询串（未使用 Token）。' : '这是普通明文查询串路径（未使用 Path Token），参数直接跟在 ? 后。')\n        : '纯接入路径且未携带任何查询参数，服务端按「纯直连 + 均衡档 ll=0」处理。';\n      setVerdict('rp-verdict', 'info', desc + ' 参数校验通过。');\n    } else {\n      setVerdict('rp-verdict', 'ok', 'Token 解码成功，参数校验通过（服务端策略校验可通过，不会因此返回 404）。');\n    }\n    updateRpButtonsAndNote('');\n  }\n\n  function setProtoRadio(v) {\n    if (v !== 'vless' && v !== 'trojan') return;\n    document.querySelectorAll('input[name=\"proto\"]').forEach(function (el) {\n      el.checked = el.value === v;\n    });\n    onProtoChange(false);\n  }\n\n  function applyParamsToMainForm(opts) {\n    var sp = new URLSearchParams(opts.params.toString());\n    var errors = validateStrategy(sp);\n    if (errors.length) return { ok: false, msg: '服务端策略校验未通过，已拒绝应用：' + errors.join('；') };\n    var rep = checkFormRepresentable(sp);\n    if (!rep.ok) return { ok: false, msg: rep.msg };\n    var t = rep.single;\n\n    var proxyInfo = null;\n    if (t === 's5' || t === 'h' || t === 'g5' || t === 'gh') {\n      var raw = t === 's5' ? (sp.get('s5') || sp.get('socks5'))\n        : t === 'h' ? (sp.get('h') || sp.get('http')) : sp.get(t);\n      var full = /^[a-z][a-z0-9+.-]*:\\/\\//i.test(raw) ? raw\n        : ((t === 's5' || t === 'g5') ? 'socks5://' : 'http://') + raw;\n      proxyInfo = parseProxyInfo(full);\n      if (!proxyInfo) return { ok: false, msg: '代理地址解析失败，未改动主面板表单。' };\n    }\n\n    if (opts.proto === 'vless' || opts.proto === 'trojan') setProtoRadio(opts.proto);\n    setPtype(t);\n    if (proxyInfo) {\n      $('pr-host').value = fmtHostPort(proxyInfo.hostname, proxyInfo.port);\n      $('pr-user').value = proxyInfo.username;\n      $('pr-pass').value = proxyInfo.password;\n      $('pr-link').value = '';\n      if (t === 's5' || t === 'g5') setS5scheme(proxyInfo.scheme === 'socks5h' ? 'socks5h' : 'socks5');\n      else setPscheme(proxyInfo.tls ? 'https' : 'http');\n    }\n    if (t === 'ip') {\n      $('ip-host').value = decPart(sp.get('ip') || sp.get('proxyip'));\n    }\n    setLL(sp.get('ll') || '0');\n\n    if (opts.name !== null && opts.name !== undefined) $('nm').value = opts.name;\n    if (opts.serverHost) $('sv-addr').value = opts.serverHost;\n    if (opts.serverPort) $('sv-port').value = String(opts.serverPort);\n    $('sv-err').textContent = '';\n\n    if (opts.prefix) applyPrefixToForm(opts.prefix);\n    $('path-token').checked = !!opts.useToken;\n\n    uf();\n    ph();\n    renderLL();\n    if (!generate()) {\n      return { ok: false, msg: '已写入主面板表单，但生成链接未成功：' + ($('out-err').textContent || '请检查主面板参数') };\n    }\n    return { ok: true };\n  }\n\n  function switchToolTab(name) {\n    tmTab = name === 'parse' ? 'parse' : 'sync';\n    var syncOn = tmTab === 'sync';\n    $('tm-tab-sync').className = syncOn ? 'tm-tab active' : 'tm-tab';\n    $('tm-tab-sync').setAttribute('aria-selected', syncOn ? 'true' : 'false');\n    $('tm-tab-parse').className = syncOn ? 'tm-tab' : 'tm-tab active';\n    $('tm-tab-parse').setAttribute('aria-selected', syncOn ? 'false' : 'true');\n    $('tm-pane-sync').hidden = !syncOn;\n    $('tm-pane-parse').hidden = syncOn;\n  }\n\n  function saveToolScroll() {\n    var s = $('tm-pane-sync'), p = $('tm-pane-parse');\n    if (s) tmScroll.sync = s.scrollTop || 0;\n    if (p) tmScroll.parse = p.scrollTop || 0;\n  }\n\n  function restoreToolScroll() {\n    var s = $('tm-pane-sync'), p = $('tm-pane-parse');\n    if (s && tmTab === 'sync') s.scrollTop = tmScroll.sync || 0;\n    if (p && tmTab === 'parse') p.scrollTop = tmScroll.parse || 0;\n  }\n\n  function openToolModal() {\n    $('tool-menu').hidden = true;\n    $('tool-menu-btn').setAttribute('aria-expanded', 'false');\n    $('tm-uuid').value = D.nodeId || '';\n    $('tm-path-prefix').value = pathVal();\n    $('tm-b-ll').value = '';\n    $('tm-b-type').value = '';\n    $('tool-modal').classList.add('open');\n    $('tool-modal').setAttribute('aria-hidden', 'false');\n    if (!$('tm-strategy').value.trim() && !$('tm-token').value.trim()) {\n      var init = fillStrategyFromMainForm();\n      $('tm-strategy').value = init.query || 'll=0';\n    }\n    setTmApplyStatus('把策略串里的档位、出站方式、代理地址与账号密码、接入前缀写入主面板卡片（会覆盖当前填写内容），自动勾选 Path Token 并立即生成链接。', false);\n    tmLastEdit = 'strategy';\n    syncFromStrategy();\n    switchToolTab(tmTab);\n    restoreToolScroll();\n    setTimeout(restoreToolScroll, 30);\n    if (!$('tm-pane-parse').hidden && $('rp-input').value.trim()) runReverseParse();\n  }\n\n  function closeToolModal() {\n    saveToolScroll();\n    $('tool-modal').classList.remove('open');\n    $('tool-modal').setAttribute('aria-hidden', 'true');\n  }\n\n  function focusMainOutput() {\n    var el = $('out-link');\n    if (el && typeof el.scrollIntoView === 'function') {\n      try { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {}\n    }\n  }\n\n  function bindToolUI() {\n    $('tool-menu-btn').addEventListener('click', function () {\n      var menu = $('tool-menu');\n      menu.hidden = !menu.hidden;\n      this.setAttribute('aria-expanded', menu.hidden ? 'false' : 'true');\n    });\n    $('tool-token-btn').addEventListener('click', openToolModal);\n    $('tm-close').addEventListener('click', closeToolModal);\n    /* 遮罩关闭防误触：按下与松开都落在遮罩本身才关闭；\n       在弹窗里拖选文字、拖滚动条、滑动结束松手到遮罩上都不会误关 */\n    var modalEl = $('tool-modal');\n    var maskDown = false;\n    modalEl.addEventListener('pointerdown', function (e) { maskDown = !!(e && e.target === modalEl); });\n    modalEl.addEventListener('pointerup', function (e) {\n      if (!(e && e.target === modalEl)) maskDown = false;\n    });\n    modalEl.addEventListener('pointercancel', function () { maskDown = false; });\n    modalEl.addEventListener('click', function (e) {\n      var shouldClose = maskDown && !!e && e.target === modalEl;\n      maskDown = false;\n      if (shouldClose) closeToolModal();\n    });\n\n    $('tm-tab-sync').addEventListener('click', function () { switchToolTab('sync'); });\n    $('tm-tab-parse').addEventListener('click', function () { switchToolTab('parse'); });\n\n    $('tm-uuid').addEventListener('input', function () {\n      if (tmLastEdit === 'token' && $('tm-token').value.trim()) syncFromToken();\n      else syncFromStrategy();\n    });\n    $('tm-reset-uuid').addEventListener('click', function () {\n      $('tm-uuid').value = D.nodeId || '';\n      if (tmLastEdit === 'token' && $('tm-token').value.trim()) syncFromToken();\n      else syncFromStrategy();\n    });\n    $('tm-strategy').addEventListener('input', function () {\n      tmLastEdit = 'strategy';\n      syncFromStrategy();\n    });\n    $('tm-token').addEventListener('input', function () {\n      tmLastEdit = 'token';\n      syncFromToken();\n    });\n    $('tm-path-prefix').addEventListener('input', function () {\n      var t = $('tm-token').getAttribute('aria-invalid') === 'true' ? '' : $('tm-token').value.trim();\n      writeTmPreviewPath(t);\n    });\n\n    $('tm-clear').addEventListener('click', function () {\n      $('tm-strategy').value = '';\n      tmLastEdit = 'strategy';\n      syncFromStrategy();\n    });\n    $('tm-from-form').addEventListener('click', function () {\n      var res = fillStrategyFromMainForm();\n      if (res.error) { setTmApplyStatus(res.error, true); return; }\n      $('tm-strategy').value = res.query;\n      $('tm-path-prefix').value = pathVal();\n      tmLastEdit = 'strategy';\n      setTmApplyStatus('已导入主面板当前配置到策略串，修改后会实时重新生成 Token。', false);\n      syncFromStrategy();\n    });\n    $('tm-b-add').addEventListener('click', applyBuilder);\n\n    $('tm-eye').addEventListener('click', function () {\n      tmPwShown = !tmPwShown;\n      renderDetailInto('tm-detail', 'tm-eye', tmParams || new URLSearchParams(''), tmPwShown);\n    });\n\n    $('tm-copy-plain').addEventListener('click', function () { copy($('tm-strategy').value, this); });\n    $('tm-copy-token').addEventListener('click', function () { copy($('tm-token').value, this); });\n    $('tm-copy-path').addEventListener('click', function () { copy($('tm-fullpath').value, this); });\n    $('tm-copy-link').addEventListener('click', function () { copy($('tm-link').value, this); });\n\n    $('tm-apply').addEventListener('click', function () {\n      var keyUuid = $('tm-uuid').value.trim().toLowerCase();\n      if (keyUuid !== String(D.nodeId || '').toLowerCase()) {\n        setTmApplyStatus('当前密钥 UUID 与本节点 UUID 不同：主面板生成链接固定用本节点 UUID 加密，直接应用会悄悄换掉 Token 密钥。请点击上方「本节点」恢复密钥后再应用，或直接复制上方「完整 Path / 节点链接」使用。', true);\n        return;\n      }\n      var canon = canonicalQueryFromInput($('tm-strategy').value);\n      if (!canon.query || !hasKnownStrategyKey(new URLSearchParams(canon.query))) {\n        setTmApplyStatus('策略串为空或不含服务端认识的策略键，请先填写有效参数。', true);\n        return;\n      }\n      var sp = new URLSearchParams(canon.query);\n      var res = applyParamsToMainForm({\n        params: sp, proto: null, name: null, serverHost: null, serverPort: null,\n        prefix: $('tm-path-prefix').value.trim() || pathVal(), useToken: true\n      });\n      if (!res.ok) {\n        setTmApplyStatus(res.msg, true);\n        setVerdict('tm-verdict', 'bad', res.msg);\n        return;\n      }\n      closeToolModal();\n      showToast('已将 Token 工具策略串应用到主面板并生成新链接（已开启 Path Token）。');\n      focusMainOutput();\n    });\n\n    // 反向解析页\n    $('rp-input').addEventListener('input', runReverseParse);\n    $('rp-clear').addEventListener('click', function () {\n      $('rp-input').value = '';\n      runReverseParse();\n    });\n    $('rp-eye').addEventListener('click', function () {\n      rpPwShown = !rpPwShown;\n      renderDetailInto('rp-detail', 'rp-eye', rpParams || new URLSearchParams(''), rpPwShown);\n    });\n    RP_KEYS.forEach(function (pair) {\n      var valId = pair[1];\n      $(pair[2]).addEventListener('click', function () { copy($(valId).value, this); });\n    });\n\n    $('rp-to-sync').addEventListener('click', function () {\n      if (this.disabled || !rpState || !rpState.params || rpState.kind === 'invalid') return;\n      $('tm-strategy').value = rpState.params.toString();\n      if (rpState.prefix) $('tm-path-prefix').value = rpState.prefix;\n      tmLastEdit = 'strategy';\n      switchToolTab('sync');\n      syncFromStrategy();\n      setTmApplyStatus('已从反向解析结果载入策略串并生成 Token，可继续修改参数后应用到主面板。', false);\n    });\n\n    $('rp-apply').addEventListener('click', function () {\n      if (this.disabled || !rpState || !rpState.params || rpState.kind === 'invalid') return;\n      var link = rpState.link;\n      var useToken = rpState.useToken;\n      var res = applyParamsToMainForm({\n        params: rpState.params,\n        proto: link ? link.proto : null,\n        name: link ? link.name : null,\n        serverHost: link && link.hostOk ? link.serverHost : null,\n        serverPort: link && link.hostOk ? link.serverPort : null,\n        prefix: rpState.prefix || pathVal(),\n        useToken: useToken\n      });\n      if (!res.ok) {\n        setVerdict('rp-verdict', 'bad', res.msg);\n        updateRpButtonsAndNote('未应用：');\n        return;\n      }\n      var tip = '已从链接反向解析应用到主面板并生成新链接（' + (useToken ? 'Path Token' : '明文查询串') + '）。';\n      if (link && link.proto === 'vless' && link.cred && link.cred !== D.nodeId) {\n        tip += '注意：原链接 UUID 不同，新链接已换用本节点凭据。';\n      }\n      closeToolModal();\n      showToast(tip);\n      focusMainOutput();\n    });\n  }\n\n  function reset() {\n    document.querySelectorAll('input[name=\"proto\"]').forEach(function (el) {\n      el.checked = el.value === 'vless';\n    });\n    setPtype('direct');\n    $('ip-host').value = '';\n    $('pr-link').value = '';\n    $('pr-host').value = '';\n    $('pr-user').value = '';\n    $('pr-pass').value = '';\n    setPscheme('http');\n    setS5scheme('socks5');\n    $('nm').value = '';\n    $('sv-addr').value = '';\n    $('sv-port').value = '';\n    $('sv-err').textContent = '';\n    $('path-token').checked = false;\n    $('pr-link').value = '';\n    setLL('0');\n    var firstPath = (D.paths && D.paths[0]) || '';\n    setPath(firstPath);\n    onProtoChange(false);\n    uf();\n    ph();\n    renderLL();\n    generate();\n  }\n\n  function onProtoChange(mark) {\n    idShown = false;\n    clearTimeout(idTimer);\n    $('proto-tag').textContent = proto() === 'trojan' ? 'Trojan' : 'VLESS';\n    renderId();\n    if (mark !== false) markDirty();\n  }\n\n  function bind() {\n    document.querySelectorAll('input[name=\"proto\"]').forEach(function (el) {\n      el.addEventListener('change', function () { onProtoChange(true); });\n    });\n    document.querySelectorAll('input[name=\"ptype\"]').forEach(function (el) {\n      el.addEventListener('change', function () { uf(); ph(); markDirty(); });\n    });\n    document.querySelectorAll('input[name=\"ll\"]').forEach(function (el) {\n      el.addEventListener('change', function () { renderLL(); markDirty(); });\n    });\n    document.querySelectorAll('input[name=\"pscheme\"]').forEach(function (el) {\n      el.addEventListener('change', function () { ph(); markDirty(); });\n    });\n    document.querySelectorAll('input[name=\"s5scheme\"]').forEach(function (el) {\n      el.addEventListener('change', function () { uf(); ph(); markDirty(); });\n    });\n    document.querySelectorAll('input[name=\"path\"]').forEach(function (el) {\n      el.addEventListener('change', function () {\n        customPathOverride = '';\n        renderCustomPathNote();\n        markDirty();\n      });\n    });\n    $('path-custom-clear').addEventListener('click', function () {\n      setPath((D.paths && D.paths[0]) || '');\n      markDirty();\n    });\n\n    ['ip-host', 'pr-host', 'pr-user', 'pr-pass', 'nm', 'sv-addr', 'sv-port'].forEach(function (id) {\n      $(id).addEventListener('input', function () {\n        if (id === 'sv-addr' || id === 'sv-port') $('sv-err').textContent = '';\n        markDirty();\n      });\n    });\n\n    var timer = 0;\n    $('pr-link').addEventListener('input', function () {\n      var value = this.value;\n      clearTimeout(timer);\n      timer = setTimeout(function () { applyLink(value); }, 300);\n    });\n\n    $('path-token').addEventListener('change', markDirty);\n    $('gen-btn').addEventListener('click', function () { generate(); });\n    $('reset-btn').addEventListener('click', reset);\n    $('cp-cred').addEventListener('click', function () { copy(credential(), this); });\n    $('id-eye').addEventListener('click', toggleId);\n    $('qr-gen').addEventListener('click', makeQR);\n    $('cp-link').addEventListener('click', function () { copy($('out-link').value, this); });\n    $('cp-path').addEventListener('click', function () { copy($('out-path').value, this); });\n    $('expsb').addEventListener('click', function () { exportCfg('sb'); });\n    $('expxr').addEventListener('click', function () { exportCfg('xr'); });\n    bindToolUI();\n\n    $('qr-img').addEventListener('click', function () {\n      if (!this.src) return;\n      var zoom = $('qr-zoom');\n      zoom.querySelector('img').src = this.src;\n      zoom.classList.add('open');\n      zoom.setAttribute('aria-hidden', 'false');\n    });\n    $('qr-zoom').addEventListener('click', function () {\n      this.classList.remove('open');\n      this.setAttribute('aria-hidden', 'true');\n    });\n\n    var links = Array.prototype.slice.call(document.querySelectorAll('.rail-item'));\n    var blocks = links.map(function (a) {\n      return document.querySelector(a.getAttribute('href'));\n    });\n    function activate(i) {\n      links.forEach(function (a, k) { a.classList.toggle('is-active', k === i); });\n    }\n    links.forEach(function (a, i) {\n      a.addEventListener('click', function () { activate(i); });\n    });\n    if (typeof IntersectionObserver !== 'undefined') {\n      var io = new IntersectionObserver(function (entries) {\n        entries.forEach(function (en) {\n          if (!en.isIntersecting) return;\n          activate(blocks.indexOf(en.target));\n        });\n      }, { rootMargin: '-30% 0px -55% 0px', threshold: 0 });\n      blocks.forEach(function (b) { if (b) io.observe(b); });\n    }\n  }\n\n  $('sv-addr').placeholder = location.hostname || '当前域名';\n  $('sv-port').placeholder = location.port || '443';\n  $('id-host').textContent = location.host || '未知';\n  document.querySelectorAll('button.mini').forEach(function (b) {\n    b.setAttribute('data-label-copy', b.textContent);\n  });\n\n  document.addEventListener('keydown', function (e) {\n    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {\n      if ($('tool-modal') && $('tool-modal').classList.contains('open')) return;\n      if (e.preventDefault) e.preventDefault();\n      generate();\n      return;\n    }\n    if (e.key === 'Escape') {\n      if (e.isComposing || e.keyCode === 229) return;\n      var zoom = $('qr-zoom');\n      zoom.classList.remove('open');\n      zoom.setAttribute('aria-hidden', 'true');\n      var modal = $('tool-modal');\n      if (modal && modal.classList.contains('open')) {\n        var ae = document.activeElement;\n        if (ae && ae !== document.body && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName || '')) {\n          if (typeof ae.blur === 'function') ae.blur();\n          return;\n        }\n        closeToolModal();\n        $('tool-menu').hidden = true;\n        $('tool-menu-btn').setAttribute('aria-expanded', 'false');\n        return;\n      }\n      $('tool-menu').hidden = true;\n      $('tool-menu-btn').setAttribute('aria-expanded', 'false');\n    }\n  });\n\n  $('lock-btn').addEventListener('click', lock);\n  $('theme-btn').addEventListener('click', cycleTheme);\n\n  readTheme();\n  applyTheme();\n  if (mql) {\n    if (mql.addEventListener) mql.addEventListener('change', applyTheme);\n    else if (mql.addListener) mql.addListener(applyTheme);\n  }\n  bind();\n  uf();\n  ph();\n  renderLL();\n  onProtoChange(false);\n  initIdle();\n  generate();\n})();\n","/style.css":"*{box-sizing:border-box}\n[hidden]{display:none!important}\n:root{\n  color-scheme:light;\n  --bg:#eef1f8;\n  --card:#ffffff;\n  --card-2:#f6f8fd;\n  --ink:#0d1522;\n  --muted:#54637d;\n  --faint:#6b7b93;\n  --line:#e2e8f2;\n  --line-2:#ccd6e5;\n  --accent:#4f46e5;\n  --accent-h:#4338ca;\n  --accent-soft:#eef0ff;\n  --ok:#136c36;\n  --ok-soft:#e6f6ec;\n  --warn:#a2560a;\n  --warn-soft:#fdf2e2;\n  --danger:#b91c1c;\n  --radius:16px;\n  --radius-sm:9px;\n  --mono:ui-monospace,SFMono-Regular,Menlo,Consolas,\"Liberation Mono\",monospace;\n  --shadow:0 18px 40px -30px rgba(13,21,34,.42),0 1px 2px rgba(13,21,34,.05);\n  --ring:0 0 0 3px rgba(79,70,229,.16);\n  --topbar:rgba(255,255,255,.84);\n  --rail:240px;\n  --out:380px;\n}\nhtml.theme-dark{\n  color-scheme:dark;\n  --bg:#080d16;\n  --card:#101826;\n  --card-2:#0c1420;\n  --ink:#e8eef8;\n  --muted:#9aa8bd;\n  --faint:#7b8ca4;\n  --line:#1b2739;\n  --line-2:#29384f;\n  --accent:#7c7cf5;\n  --accent-h:#9595ff;\n  --accent-soft:#171a38;\n  --ok:#6ee7a0;\n  --ok-soft:#10241a;\n  --warn:#fbc46a;\n  --warn-soft:#291f10;\n  --danger:#f87171;\n  --shadow:0 22px 46px -30px rgba(0,0,0,.85),0 1px 3px rgba(0,0,0,.4);\n  --ring:0 0 0 3px rgba(124,124,245,.24);\n  --topbar:rgba(8,13,22,.8);\n}\nhtml,body{min-height:100%}\nhtml{scroll-behavior:smooth}\nbody{\n  margin:0;background:var(--bg);color:var(--ink);\n  font-family:-apple-system,BlinkMacSystemFont,\"Segoe UI\",Roboto,\"PingFang SC\",\"Microsoft YaHei\",sans-serif;\n  font-size:14px;line-height:1.6;-webkit-font-smoothing:antialiased;\n}\n.backdrop{\n  position:fixed;inset:0;z-index:-1;\n  background:\n    radial-gradient(900px 480px at 6% -10%,rgba(79,70,229,.15),transparent 60%),\n    radial-gradient(720px 420px at 98% 0%,rgba(14,165,233,.12),transparent 62%),\n    var(--bg);\n}\n.topbar{\n  position:sticky;top:0;z-index:30;\n  display:flex;align-items:center;justify-content:space-between;gap:16px;\n  height:60px;padding:0 26px;\n  background:var(--topbar);border-bottom:1px solid var(--line);\n  backdrop-filter:saturate(160%) blur(14px);\n}\n.brand{display:flex;align-items:center;gap:10px;min-width:0}\n.mark{\n  width:24px;height:24px;border-radius:8px;flex:0 0 auto;\n  background:linear-gradient(145deg,var(--accent),#22d3ee);\n  box-shadow:inset 0 0 0 1px rgba(255,255,255,.22);\n}\n.brand-name{font-size:14px;font-weight:650;letter-spacing:.1px;white-space:nowrap}\n.brand-name i{font-style:normal;font-weight:500;color:var(--muted)}\n.chip{\n  padding:2px 8px;border-radius:999px;font-size:11px;color:var(--accent);\n  background:var(--accent-soft);border:1px solid rgba(79,70,229,.18);white-space:nowrap;\n}\n.top-actions{display:flex;align-items:center;gap:10px}\n.shell{max-width:1320px;margin:0 auto;padding:24px 24px 56px}\n\n/* 三栏工作区 */\n.workspace{display:grid;grid-template-columns:var(--rail) minmax(0,1fr) var(--out);gap:22px;align-items:start}\n.rail{position:sticky;top:84px;display:flex;flex-direction:column;gap:2px;padding:14px 10px}\n.rail-title{margin:0 0 8px;padding:0 12px;font-size:11px;letter-spacing:1.2px;color:var(--faint);font-weight:600}\n.rail-item{\n  display:flex;align-items:center;gap:10px;padding:9px 12px;border-radius:10px;\n  color:var(--muted);text-decoration:none;transition:background .15s,color .15s;\n}\n.rail-item .idx{font-family:var(--mono);font-size:11px;color:var(--faint)}\n.rail-item .txt{font-size:13.5px;font-weight:550}\n.rail-item:hover{background:var(--card);color:var(--ink)}\n.rail-item.is-active{background:var(--card);color:var(--accent);box-shadow:var(--shadow)}\n.rail-item.is-active .idx{color:var(--accent)}\n.rail-foot{\n  margin-top:14px;padding:12px 12px 0;border-top:1px solid var(--line);\n  display:flex;justify-content:space-between;font-size:11px;color:var(--faint);\n}\n.rail-ver{font-family:var(--mono)}\n.stack{display:flex;flex-direction:column;gap:18px;min-width:0}\n.block{\n  padding:22px 22px 20px;background:var(--card);border:1px solid var(--line);\n  border-radius:var(--radius);box-shadow:var(--shadow);scroll-margin-top:76px;\n}\n.block-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:16px}\n.idx-line{display:block;font-family:var(--mono);font-size:11px;letter-spacing:.6px;color:var(--accent);margin-bottom:4px}\n.block-head h2,.output-head h2{margin:0;font-size:16px;letter-spacing:-.2px;line-height:1.35}\n.tag{\n  flex:0 0 auto;padding:3px 9px;border-radius:999px;font-size:11px;font-weight:600;\n  color:var(--muted);background:var(--card-2);border:1px solid var(--line);\n}\n.tag.ok{color:var(--ok);background:var(--ok-soft);border-color:transparent}\n.tag.stale{color:var(--warn);background:var(--warn-soft);border-color:transparent}\n.pill{\n  padding:3px 10px;border-radius:999px;font-size:11px;font-weight:600;\n  color:var(--muted);background:var(--card-2);border:1px solid var(--line);\n}\n.pill.ok{color:var(--ok);background:var(--ok-soft);border-color:transparent}\n.pill.stale{color:var(--warn);background:var(--warn-soft);border-color:transparent}\n/* 表单 */\n.field{display:flex;flex-direction:column;gap:6px;margin-bottom:14px;min-width:0}\n.field>label,#ll-label{font-size:12.5px;font-weight:600;color:var(--muted);letter-spacing:.2px}\ninput[type=text]{\n  width:100%;height:40px;padding:0 12px;\n  border:1px solid var(--line-2);border-radius:var(--radius-sm);\n  background:var(--card-2);color:var(--ink);\n  font-family:var(--mono);font-size:13px;outline:none;\n  transition:border-color .15s,background .15s,box-shadow .15s;\n}\ninput::placeholder{color:var(--faint);font-family:inherit}\ninput[type=text]:focus{\n  border-color:var(--accent);background:var(--card);box-shadow:var(--ring);\n}\ninput[readonly]{cursor:text}\n.help{margin:0;font-size:12px;line-height:1.6;color:var(--faint)}\n.row{display:flex;gap:12px;align-items:flex-start}\n.row>.field{flex:1;min-width:0}\n.row>.field.narrow{flex:0 0 104px}\n.row>.field.grow{flex:1.5}\n.sub-head{\n  margin:4px 0 12px;padding-top:14px;border-top:1px dashed var(--line);\n  font-size:11.5px;letter-spacing:.8px;font-weight:600;color:var(--faint);\n}\n\n/* 选项卡片 */\n.sub-label{margin:0 0 8px;font-size:12.5px;font-weight:600;color:var(--muted)}\n.picker{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}\n.picker.two{grid-template-columns:repeat(2,minmax(0,1fr))}\n.opt{\n  position:relative;display:block;padding:11px 12px;cursor:pointer;\n  background:var(--card-2);border:1px solid var(--line-2);border-radius:12px;\n  transition:border-color .15s,background .15s,box-shadow .15s,transform .1s;\n}\n.opt:hover{border-color:var(--muted)}\n.opt input{position:absolute;width:0;height:0;opacity:0}\n.opt-body{display:flex;flex-direction:column;gap:2px;min-width:0}\n.opt-body b{font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n.opt-body em{font-style:normal;font-size:11px;color:var(--faint)}\n.opt.mono .opt-body b{font-family:var(--mono);font-size:12px;font-weight:500}\n.opt:has(input:checked){border-color:var(--accent);background:var(--accent-soft)}\n.opt:has(input:checked) b{color:var(--accent)}\n.opt:has(input:checked) em{color:var(--accent)}\n.opt:has(input:focus-visible){box-shadow:var(--ring)}\n.path-group .opt-body b{font-size:12px}\n\n.hint-box{\n  margin:2px 0 14px;padding:10px 12px;border-radius:10px;font-size:12.5px;line-height:1.6;\n  color:var(--muted);background:var(--card-2);border:1px dashed var(--line-2);\n}\n.hint-box.warn{color:var(--warn);background:var(--warn-soft);border-color:rgba(162,86,10,.28)}\n.ll-table{\n  display:grid;grid-template-columns:1fr auto;gap:6px 16px;\n  margin:0 0 14px;padding:10px 12px;\n  background:var(--card-2);border:1px solid var(--line);border-radius:10px;\n}\n.ll-row{display:contents}\n.ll-table span{font-size:12px;color:var(--faint)}\n.ll-table b{font-family:var(--mono);font-size:12px;font-weight:600;text-align:right}\n.collapse{display:none!important}\n.collapse.open{display:block!important;margin-top:6px}\n.err{min-height:19px;line-height:1.55;font-size:12px;color:var(--danger)}\n\n/* 身份 */\n.facts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}\n.fact{\n  display:flex;align-items:center;gap:10px;min-width:0;padding:10px 12px;\n  background:var(--card-2);border:1px solid var(--line);border-radius:11px;\n}\n.fact.wide{grid-column:1/-1}\n.fact .k{flex:0 0 auto;font-size:11.5px;color:var(--faint)}\n.fact code{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:var(--mono);font-size:12.5px}\n.fact .mini{height:28px;padding:0 9px;font-size:11px}\n\n/* 按钮 */\n.primary{\n  height:40px;padding:0 20px;border:0;border-radius:var(--radius-sm);\n  background:var(--accent);color:#fff;font-size:13.5px;font-weight:600;\n  cursor:pointer;transition:background .15s,transform .1s;\n}\n.primary:hover{background:var(--accent-h)}\n.primary:active{transform:translateY(1px)}\n.primary:disabled{opacity:.62;cursor:default;transform:none}\n#gen-btn.dirty{background:var(--warn)}\n#gen-btn.dirty:hover{background:#8a4a08}\n.ghost{\n  height:40px;padding:0 16px;border-radius:var(--radius-sm);\n  border:1px solid var(--line-2);background:transparent;color:var(--muted);\n  font-size:13px;cursor:pointer;transition:border-color .15s,color .15s;\n}\n.ghost:hover{border-color:var(--accent);color:var(--accent)}\n.ghost.small{height:30px;padding:0 11px;font-size:12px}\n.mini{\n  flex:0 0 auto;height:40px;padding:0 12px;border-radius:var(--radius-sm);\n  border:1px solid var(--line-2);background:var(--card);color:var(--muted);\n  font-size:12px;cursor:pointer;white-space:nowrap;\n}\n.mini:hover{border-color:var(--accent);color:var(--accent)}\n\n/* 操作栏：紧凑单行贴底停靠，不遮挡中栏内容 */\n.actionbar{\n  position:sticky;bottom:0;z-index:20;\n  display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:nowrap;\n  padding:10px 16px;background:var(--card);border:1px solid var(--line);border-bottom:0;\n  border-radius:14px 14px 0 0;\n  box-shadow:0 -10px 24px -18px rgba(13,21,34,.35);\n}\n.actionbar-info{display:flex;align-items:center;gap:10px;min-width:0;flex:0 0 auto}\n.actionbar-btns{display:flex;gap:10px;margin-left:auto;flex:0 0 auto}\n/* 输出栏 */\n.output{\n  position:sticky;top:84px;\n  display:flex;flex-direction:column;\n  padding:20px;background:var(--card);border:1px solid var(--line);\n  border-radius:var(--radius);box-shadow:var(--shadow);\n}\n.output-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:16px}\n.summary{\n  display:flex;flex-direction:column;gap:6px;margin-bottom:14px;padding:10px 12px;\n  background:var(--card-2);border:1px solid var(--line);border-radius:11px;\n}\n.summary span{display:flex;align-items:baseline;justify-content:space-between;gap:10px;min-width:0}\n.summary i{flex:0 0 auto;font-style:normal;font-size:11.5px;color:var(--faint)}\n.summary b{min-width:0;font-weight:600;font-family:var(--mono);font-size:11.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\n.out-row{display:flex;gap:8px}\n.out-row input{flex:1;min-width:0}\n.qr-box{\n  margin:4px 0 12px;padding:16px;border-radius:12px;\n  background:var(--card-2);border:1px solid var(--line);\n  display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;min-height:200px;\n}\n.qr-box img{width:196px;height:196px;border-radius:10px;background:#fff;padding:6px;cursor:zoom-in}\n.qr-tip{font-size:12px;color:var(--faint);text-align:center}\n.qr-tip.err{color:var(--danger)}\n.qr-box .ghost.small{min-width:132px}\n.usage{font-size:12px;line-height:1.65;color:var(--muted)}\n.warn{margin-top:12px;padding-top:12px;border-top:1px dashed var(--line);font-size:11.5px;color:var(--warn)}\n.foot{\n  display:flex;align-items:center;justify-content:space-between;gap:12px;\n  margin-top:18px;padding:0 4px;font-size:11.5px;color:var(--faint);\n}\n.qr-zoom{\n  position:fixed;inset:0;z-index:60;display:none;align-items:center;justify-content:center;\n  background:rgba(6,10,18,.72);backdrop-filter:blur(4px);padding:24px;cursor:zoom-out;\n}\n.qr-zoom.open{display:flex}\n.qr-zoom img{width:min(78vw,78vh);height:min(78vw,78vh);background:#fff;border-radius:16px;padding:12px}\n\n/* 响应式 */\n@media (max-width:1180px){\n  .workspace{grid-template-columns:200px minmax(0,1fr)}\n  .output{position:static;grid-column:1/-1}\n  .output .qr-box{min-height:180px}\n}\n@media (max-width:900px){\n  .workspace{grid-template-columns:1fr;gap:16px}\n  .rail{\n    position:sticky;top:60px;z-index:25;flex-direction:row;gap:6px;overflow-x:auto;\n    padding:12px 2px;background:var(--topbar);border-bottom:1px solid var(--line);\n    backdrop-filter:saturate(160%) blur(12px);-webkit-overflow-scrolling:touch;\n  }\n  .rail-title,.rail-foot,.rail-note{display:none}\n  .rail-item{flex:0 0 auto;padding:7px 12px;border:1px solid var(--line-2);border-radius:999px}\n  .rail-item.is-active{box-shadow:none}\n  .rail-item .txt{font-size:12.5px}\n  .actionbar{bottom:0}\n}\n@media (max-width:600px){\n  .topbar{height:56px;padding:0 14px}\n  .topbar .chip{display:none}\n  #theme-btn{padding:0 9px}\n  .brand-name{font-size:13px}\n  .shell{padding:14px 12px 40px}\n  .block,.output{padding:18px 16px}\n  .picker,.picker.two{grid-template-columns:repeat(2,minmax(0,1fr))}\n  .picker.three{grid-template-columns:1fr}\n  .facts{grid-template-columns:1fr}\n  input[type=text]{font-size:16px;height:44px}\n  .row{flex-wrap:wrap}\n  .row>.field{flex:1 1 100%}\n  .row>.field.narrow{flex:0 0 104px}\n  .actionbar{padding:10px 12px;gap:10px}\n  .actionbar-info{flex:0 0 auto}\n  .actionbar-btns{flex:1;margin-left:0}\n  .actionbar-btns .primary{flex:1}\n  .out-row{flex-wrap:wrap}\n  .out-row .mini{width:100%;height:38px}\n  .foot{flex-direction:column;align-items:flex-start;gap:4px}\n}\n@media (prefers-reduced-motion:reduce){\n  *{transition:none!important;animation:none!important}\n}\n/* 本站适配补充 */\n.picker.four{grid-template-columns:repeat(4,minmax(0,1fr))}\n.sub-head{display:flex;align-items:center;justify-content:space-between;gap:8px 10px;flex-wrap:wrap}\n.pscheme{display:inline-flex;align-items:center;gap:12px;font-size:11.5px;letter-spacing:0;font-weight:500}\n.pscheme label{display:inline-flex;align-items:center;gap:5px;cursor:pointer;color:var(--muted);font-weight:500}\n.pscheme input{margin:0;accent-color:var(--accent)}\n.facts{margin-top:2px}\n.exp-row{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:2px 0 14px}\n.exp-row .ghost{width:100%;height:36px;padding:0 8px;font-size:12.5px}\n.err:empty{display:none}\n.err:not(:empty){margin-bottom:6px}\n@media (max-width:600px){.picker.four{grid-template-columns:repeat(2,minmax(0,1fr))}}\n.token-box{margin:12px 0 14px;padding:10px 12px;border:1px solid var(--line);border-radius:10px}\n.token-line{display:flex;align-items:center;gap:8px;font-size:12.5px;font-weight:600;color:var(--ink);cursor:pointer}\n.token-line input{margin:0;accent-color:var(--accent)}\n.token-tip{margin-top:6px;font-size:11.5px;line-height:1.55;color:var(--muted)}\n.tool-menu-wrap{position:relative}\n.tool-menu{position:absolute;right:0;top:calc(100% + 6px);min-width:150px;background:var(--card);border:1px solid var(--line);border-radius:12px;box-shadow:var(--shadow);padding:6px;z-index:50}\n.tool-menu-item{display:block;width:100%;text-align:left;padding:9px 12px;border:0;background:transparent;color:var(--ink);font-size:13px;border-radius:8px;cursor:pointer}\n.tool-menu-item:hover{background:var(--accent-soft);color:var(--accent)}\n.tool-modal{position:fixed;inset:0;z-index:55;display:none;align-items:center;justify-content:center;background:rgba(6,10,18,.58);backdrop-filter:blur(4px);padding:24px 18px;overflow:hidden}\n.tool-modal.open{display:flex}\n.tool-dialog{width:min(900px,100%);max-height:calc(100vh - 48px);display:flex;flex-direction:column;overflow:hidden;background:var(--card);border:1px solid var(--line);border-radius:18px;box-shadow:var(--shadow);padding:0}\n.tm-head{flex:0 0 auto;display:flex;align-items:flex-start;justify-content:space-between;gap:16px;margin:0 0 12px;padding:20px 24px 0}\n.tm-head>div{min-width:0}\n.tm-head .ghost{flex:0 0 auto;white-space:nowrap}\n.tm-head h3{margin:0 0 4px;font-size:18px;color:var(--ink)}\n.tm-sub{margin:0;font-size:12.5px;color:var(--muted);line-height:1.55}\n.tm-pane{flex:1 1 auto;min-height:0;overflow-y:auto;padding:16px 24px 18px;scrollbar-width:thin;scrollbar-color:var(--line-2) transparent}\n.tool-dialog textarea{width:100%;font-family:var(--mono);font-size:12.5px;resize:vertical;background:var(--card-2);color:var(--ink);border:1px solid var(--line);border-radius:10px;padding:9px 11px;line-height:1.55}\n.tool-dialog input[type=text]{font-family:var(--mono);font-size:12.5px}\n.tool-dialog select{width:100%;height:38px;padding:0 10px;border:1px solid var(--line);border-radius:9px;background:var(--card-2);color:var(--ink);font-size:13px;outline:none}\n.tool-dialog select:focus,.tool-dialog textarea:focus{outline:none;border-color:var(--accent);box-shadow:var(--ring)}\n.tm-tabs{flex:0 0 auto;display:flex;gap:4px;border-bottom:1px solid var(--line);margin-bottom:0;padding:0 24px}\n.tm-tab{padding:10px 16px;border:0;border-bottom:2px solid transparent;background:transparent;color:var(--muted);font-size:13.5px;font-weight:600;cursor:pointer;margin-bottom:-1px;border-radius:8px 8px 0 0}\n.tm-tab:hover{color:var(--ink);background:var(--card-2)}\n.tm-tab.active{color:var(--accent);border-bottom-color:var(--accent);background:var(--accent-soft)}\n.tm-builder{background:var(--card-2);border:1px solid var(--line);border-radius:12px;padding:12px 14px;margin-bottom:14px}\n.tm-b-title{font-size:13px;font-weight:650;color:var(--ink);margin-bottom:10px}\n.tm-b-grid{display:grid;grid-template-columns:1fr 1.3fr;gap:12px;margin-bottom:10px}\n.tm-b-grid .field{margin:0}\n.tm-b-grid label{font-size:12px}\n.tm-hint{margin:6px 0 0;font-size:11.5px;line-height:1.55;color:var(--muted)}\n.tm-hint.bad{color:var(--danger)}\n.tm-verdict{padding:9px 12px;border-radius:10px;font-size:12.5px;font-weight:600;line-height:1.55;margin-bottom:10px}\n.tm-verdict.ok{background:var(--ok-soft);color:var(--ok)}\n.tm-verdict.bad{background:#fef2f2;color:var(--danger)}\nhtml.theme-dark .tm-verdict.bad{background:rgba(185,28,28,.16)}\n.tm-verdict.info{background:var(--accent-soft);color:var(--accent)}\n.tm-label-row{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;flex-wrap:wrap}\n.tm-label{font-size:12.5px;font-weight:600;color:var(--ink)}\n.tm-meta{font-size:12px;color:var(--muted);line-height:1.65;margin:0 0 12px;word-break:break-all}\n.tm-meta:empty{display:none}\n.tm-detail{font-size:12.5px;line-height:1.65;color:var(--ink);border:1px solid var(--line);border-radius:10px;padding:10px 12px;background:var(--card-2);margin-bottom:4px;word-break:break-all}\n.tm-row{padding:5px 0;border-bottom:1px dashed var(--line)}\n.tm-row:last-child{border-bottom:0}\n.tm-row b{color:var(--muted);font-weight:600;margin-right:6px}\n.tm-code{font-family:var(--mono);font-size:12px}\n.tm-applybar{margin-top:14px;padding-top:14px;border-top:1px solid var(--line)}\n.tm-actions{display:flex;gap:10px;flex-wrap:wrap}\n.tm-foot-note{flex:0 0 auto;margin:0;padding:11px 24px 13px;border-top:1px dashed var(--line);font-size:11.5px;color:var(--warn);line-height:1.55}\n.rp-list{border:1px solid var(--line);border-radius:10px;padding:4px 10px;background:var(--card-2)}\n.rp-item{display:grid;grid-template-columns:116px 1fr auto;align-items:center;gap:8px;padding:5px 0;border-bottom:1px dashed var(--line)}\n.rp-item:last-child{border-bottom:0}\n.rp-k{font-size:12px;color:var(--muted);font-weight:600}\n.rp-val{background:var(--card)!important}\ninput[aria-invalid=\"true\"]{border-color:var(--danger)!important}\n.toast{position:fixed;right:22px;bottom:22px;z-index:80;max-width:min(460px,calc(100vw - 44px));padding:12px 16px;border-radius:12px;background:var(--card);color:var(--ink);border:1px solid var(--accent);box-shadow:var(--shadow);font-size:12.5px;line-height:1.6}\n@media (max-width:680px){\n  .tm-b-grid{grid-template-columns:1fr}\n  .rp-item{grid-template-columns:1fr auto;row-gap:4px}\n  .rp-k{grid-column:1 / -1}\n  .tm-actions button{width:100%}\n  .tool-modal{padding:10px}\n  .tool-dialog{max-height:calc(100vh - 20px);border-radius:14px}\n  .tm-head{padding:14px 16px 0;gap:10px}\n  .tm-tabs{padding:0 16px}\n  .tm-pane{padding:12px 16px 14px}\n  .tm-foot-note{padding:10px 16px 12px}\n}\n@media (max-width:600px){.top-actions{gap:6px}.top-actions .ghost.small{padding:0 8px}}\n\n/* v2.1.4 文案与版式完善 */\n:root{--rail:224px;--out:400px}\n.brand-name{max-width:340px;overflow:hidden;text-overflow:ellipsis}\n.rail-note{margin:12px 8px 0;padding:11px 12px;border-radius:11px;background:var(--accent-soft);color:var(--accent);font-size:11.5px;line-height:1.6}\n.rail-note p{margin:0 0 3px;font-weight:700;font-size:12px}\n.rail-note span{color:var(--muted)}\n.block-sub{margin:6px 0 0;font-size:12.5px;line-height:1.65;color:var(--muted);font-weight:400;max-width:64ch}\n.output-sub{margin:6px 0 0;font-size:12px;line-height:1.6;color:var(--faint);font-weight:400}\n\n/* 顶部简介与指南 */\n.hero{\n  padding:22px 24px 18px;background:linear-gradient(135deg,var(--card) 0%,var(--accent-soft) 160%);\n  border:1px solid var(--line);border-radius:var(--radius);box-shadow:var(--shadow);\n}\n.eyebrow{display:block;font-family:var(--mono);font-size:10.5px;letter-spacing:1.4px;color:var(--accent);font-weight:600;margin-bottom:6px}\n.hero h1{margin:0 0 8px;font-size:20px;letter-spacing:-.3px;line-height:1.35;color:var(--ink)}\n.hero-sub{margin:0;font-size:13px;line-height:1.75;color:var(--muted)}\n.steps{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:18px}\n.step{display:flex;gap:9px;align-items:flex-start;padding:11px 11px;background:var(--card-2);border:1px solid var(--line);border-radius:11px}\n.step>b{\n  flex:0 0 auto;width:21px;height:21px;border-radius:7px;display:flex;align-items:center;justify-content:center;\n  background:var(--accent);color:#fff;font-size:11.5px;font-weight:700;font-family:var(--mono);\n}\n.step strong{display:block;font-size:12.5px;color:var(--ink);line-height:1.4;margin-bottom:2px}\n.step span{display:block;font-size:11.5px;color:var(--faint);line-height:1.5}\n.guide{margin-top:14px;border-top:1px dashed var(--line-2);padding-top:12px}\n.guide summary,.fold summary{\n  cursor:pointer;font-size:12.5px;font-weight:600;color:var(--accent);user-select:none;list-style:none;display:flex;align-items:center;gap:6px;\n}\n.guide summary::-webkit-details-marker,.fold summary::-webkit-details-marker{display:none}\n.guide summary::before,.fold summary::before{content:'+';font-family:var(--mono);font-weight:700;font-size:14px}\n.guide[open] summary::before,.fold[open] summary::before{content:'−'}\n.guide-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-top:12px}\n.guide-item{padding:13px 14px;background:var(--card-2);border:1px solid var(--line);border-radius:11px}\n.guide-item h3{margin:0 0 6px;font-size:12.5px;color:var(--ink)}\n.guide-item p{margin:0;font-size:12px;line-height:1.75;color:var(--muted)}\ncode{font-family:var(--mono);font-size:.92em;background:var(--card-2);border:1px solid var(--line);border-radius:5px;padding:1px 5px;color:var(--ink);word-break:break-word}\n\n/* 说明文本与结构化提示框 */\n.fact-notes{display:grid;grid-template-columns:1fr;gap:5px;margin-top:10px}\n.fact-notes p{margin:0;font-size:12px;line-height:1.7;color:var(--muted)}\n.fact-notes b{color:var(--ink);font-weight:600}\n.hint-box.rich{padding:13px 14px;border-style:solid;border-color:var(--line);background:var(--card-2)}\n.hint-title{font-size:13px;font-weight:650;color:var(--ink);line-height:1.5;margin-bottom:5px}\n.hint-desc{margin:0 0 8px;font-size:12.5px;line-height:1.7;color:var(--muted)}\n.hint-list{margin:0;padding-left:16px;font-size:12px;line-height:1.7;color:var(--muted)}\n.hint-list li{margin:3px 0}\n.hint-list li::marker{color:var(--accent)}\n.hint-scheme{margin-top:9px;padding-top:8px;border-top:1px dashed var(--line-2);font-size:12px;font-weight:600;color:var(--accent)}\n.hint-box.rich.warn{border-color:rgba(162,86,10,.35);background:var(--warn-soft)}\n.hint-box.rich.warn .hint-title,.hint-box.rich.warn .hint-desc,.hint-box.rich.warn .hint-list,.hint-box.rich.warn .hint-scheme{color:var(--warn)}\n.hint-box.rich.warn .hint-scheme{border-top-color:rgba(162,86,10,.25)}\n.hint-box.rich.warn .hint-list li::marker{color:var(--warn)}\n.help code{font-size:11.5px}\n.fmt-row{display:flex;flex-wrap:wrap;align-items:center;gap:7px;margin:-4px 0 12px;font-size:11.5px;color:var(--faint)}\n.fmt-row code{background:var(--card);cursor:text}\n.help-list{margin:2px 0 12px;padding:10px 12px 10px 28px;background:var(--card-2);border:1px solid var(--line);border-radius:10px;font-size:12px;line-height:1.7;color:var(--muted)}\n.help-list li{margin:4px 0}\n.help-list b{color:var(--ink);font-weight:600}\n.fold{margin-top:4px;padding:11px 13px;border:1px dashed var(--line-2);border-radius:11px;background:var(--card-2)}\n.fold .fold-note{margin:10px 0 2px;font-size:12px;line-height:1.7;color:var(--warn)}\n.table-wrap{overflow-x:auto;margin-top:10px;border:1px solid var(--line);border-radius:9px}\n.cmp-table{width:100%;border-collapse:collapse;font-size:11.5px;line-height:1.55;background:var(--card);min-width:580px}\n.cmp-table th,.cmp-table td{padding:8px 9px;text-align:left;border-bottom:1px solid var(--line);vertical-align:top}\n.cmp-table th{background:var(--card-2);color:var(--muted);font-weight:600;white-space:nowrap}\n.cmp-table td{color:var(--ink)}\n.cmp-table tr:last-child td{border-bottom:0}\n.fold-note{margin:10px 0 0;font-size:12px;line-height:1.7;color:var(--muted)}\n\n/* 固定参数与档位说明 */\n.fixed-box{margin-top:4px;padding:11px 13px;border-radius:11px;border:1px solid var(--line);background:var(--card-2)}\n.fixed-title{font-size:11.5px;font-weight:600;color:var(--muted);margin-bottom:8px}\n.fixed-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}\n.fixed-grid>div{padding:7px 9px;border-radius:8px;background:var(--card);border:1px solid var(--line);min-width:0}\n.fixed-grid span{display:block;font-size:11px;color:var(--faint);margin-bottom:2px}\n.fixed-grid code{border:0;background:none;padding:0;font-size:11.5px;font-weight:600;color:var(--accent)}\n.metric-notes{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:-4px 0 14px}\n.metric-fold{margin:0 0 14px}\n.metric-fold .metric-notes{margin:10px 0 2px}\n.metric-notes>div{padding:8px 10px;border-radius:9px;background:var(--card-2);border:1px solid var(--line)}\n.metric-notes b{display:block;font-size:11.5px;color:var(--ink);margin-bottom:2px}\n.metric-notes span{display:block;font-size:11px;line-height:1.5;color:var(--faint)}\n.metric-extra{margin:8px 0 14px;font-size:11px;line-height:1.6;color:var(--faint)}\n.metric-extra b{color:var(--ink);font-weight:600;margin-right:4px}\n\n/* 右栏：高度超出视口时内部滚动，避免吸顶遮挡底部 */\n.output{max-height:calc(100vh - 102px);overflow-y:auto;scrollbar-width:thin;scrollbar-color:var(--line-2) transparent}\n.token-tip{margin-top:7px}\n.token-tip.muted-strong{color:var(--faint);font-size:11px;line-height:1.6}\n.field .help{line-height:1.65}\n.exp-note{margin:0 0 12px;font-size:11px;line-height:1.65;color:var(--faint)}\n.usage{margin-bottom:2px}\n.warn{line-height:1.65}\n\n@media (max-width:1180px){\n  .output{max-height:none;overflow:visible}\n  .output .summary{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 18px}\n}\n@media (max-width:900px){\n  .steps{grid-template-columns:repeat(2,minmax(0,1fr))}\n  .guide-grid{grid-template-columns:1fr}\n  .metric-notes{grid-template-columns:repeat(2,minmax(0,1fr))}\n  .fixed-grid{grid-template-columns:repeat(2,minmax(0,1fr))}\n}\n@media (max-width:700px){\n  .brand-name{max-width:190px}\n  .topbar .chip{display:none}\n}\n@media (max-width:600px){\n  .brand-name{font-size:12px;max-width:136px}\n  .topbar .pill{display:none}\n  .hero{padding:18px 16px}\n  .hero h1{font-size:17px}\n  .steps{grid-template-columns:1fr;gap:8px}\n  .metric-notes{grid-template-columns:1fr}\n  .fixed-grid{grid-template-columns:1fr 1fr}\n}\n"};

const __MIME = {".html":"text/html; charset=utf-8",".css":"text/css; charset=utf-8",".js":"text/javascript; charset=utf-8",".json":"application/json; charset=utf-8",".svg":"image/svg+xml",".png":"image/png",".jpg":"image/jpeg",".jpeg":"image/jpeg",".gif":"image/gif",".webp":"image/webp",".ico":"image/x-icon",".txt":"text/plain; charset=utf-8",".xml":"application/xml; charset=utf-8",".woff":"font/woff",".woff2":"font/woff2"};

const INLINE_ASSETS = {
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
};

const __m2 = (() => {

const ENC = new TextEncoder();
const DEC = new TextDecoder();

const S5_GREET_NOAUTH = new Uint8Array([5, 1, 0]);
const S5_GREET_AUTH = new Uint8Array([5, 2, 0, 2]);
const HTTP_TAIL = ENC.encode('User-Agent: Mozilla/5.0\r\nConnection: keep-alive\r\n\r\n');

const PREFIX_MAP = new WeakMap();

const hexNibble = c => (c > 64 ? c + 9 : c) & 0xF;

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

const PASS_HASH_BYTES = ENC.encode(sha224(CFG.pass).toLowerCase());

const matchTrojan = c => {
  for (let i = 0; i < 56; i++) if (c[i] !== PASS_HASH_BYTES[i]) return false;
  return c[56] === 0x0d && c[57] === 0x0a;
};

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

const vlessParse = c => {
  const o = 19 + c[17];
  if (o + 3 > c.length) return null;
  if (c[o - 1] !== 1) return null;
  const port = (c[o] << 8) | c[o + 1];
  const a = readAddr(c, o + 3, c[o + 2], 2, 3);
  if (!a) return null;
  return { proto: 'vless', atyp: a.atyp, addrBytes: a.addrBytes, port, dataOffset: a.end };
};

const trojanParse = c => {
  if (c[58] !== 1) return null;
const a = readAddr(c, 60, c[59], 3, 4);
  if (!a) return null;
  const p = a.end;
  if (p + 4 > c.length) return null;
  const port = (c[p] << 8) | c[p + 1];
  if (c[p + 2] !== 0x0d || c[p + 3] !== 0x0a) return null;
  return { proto: 'trojan', atyp: a.atyp, addrBytes: a.addrBytes, port, dataOffset: p + 4 };
};

const isHead = c => {
  if (!c || c.length < 24) return false;
  if (c.length >= 65 && matchTrojan(c)) return true;
  return matchID(c);
};

const relay = c => {
  if (!c || c.length < 24) return null;
  let r = null;
  if (c.length >= 65 && matchTrojan(c)) r = trojanParse(c);
  else if (matchID(c)) r = vlessParse(c);
  if (!r) return null;
  r.host = formatAddr(r.atyp, r.addrBytes);
  return r;
};

const b64urlDecode = str => {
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

const sproutDirect = (h, p) => {
  const s = connect({ hostname: h, port: p });
  return s.opened ? s.opened.then(() => s) : Promise.resolve(s);
};

const sproutIP = async ({ address, port }) => {
  const s = connect({ hostname: address, port });
  if (s.opened) await s.opened;
  return s;
};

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

let concurState = CFG.concur;

const connectToTarget = (host, port, atyp, strategy) => {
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

const STRATEGY_KEYS = new Set(['s5', 'socks5', 'h', 'http', 'g5', 'gh', 'ip', 'proxyip', 'll']);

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

const matchRoute = pathname => {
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

const parseStrategy = sp => {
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
  return { PREFIX_MAP, isHead, relay, b64urlDecode, connectToTarget, matchRoute, parseStrategy };
})();

const __m3 = (() => {
  const { relay, isHead, b64urlDecode, connectToTarget, PREFIX_MAP } = __m2;

const VLESS_RESP_V0 = new Uint8Array([0, 0]);
const VLESS_RESP_V1 = new Uint8Array([1, 0]);

let activeSessions = 0;

const sessionAvailable = () => activeSessions < CFG.sessionMax;

const getUpLimit = () => Math.max(
  CFG.upMin,
  Math.floor(CFG.upBudget / Math.max(1, activeSessions))
);

const getDownLimit = profile => {
  const n = Math.max(1, activeSessions);
  const high = Math.min(profile.dnHigh, Math.max(CFG.dnMin, Math.floor(CFG.dnBudget / n)));
  const low = Math.min(profile.dnLow, high >> 2);
  return { high, low, hard: Math.floor(high * CFG.dnHardRatio) };
};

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
tx.reap(); w.send(v); buf = new ArrayBuffer(chunkSize);
      } else {
        tx.send(v.slice()); buf = v.buffer;
      }
    }
    tx.reap();
  } catch {
} finally {
    try { tx.reap(); } catch {}
    try { r.releaseLock(); } catch {}
  }
};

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

const runSession = (server, req, strategy) => {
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
  return { sessionAvailable, runSession };
})();

const __m4 = (() => {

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

const jsonForScript = v => JSON.stringify(v)
  .replace(/</g, '\\u003c')
  .replace(/\u2028/g, '\\u2028')
  .replace(/\u2029/g, '\\u2029');

let _panel = null;

const renderPanel = () => {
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

const renderSignin = err => {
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
  return { renderPanel, renderSignin };
})();

const __m0 = (() => {
  const { matchRoute, parseStrategy } = __m2;
  const { runSession, sessionAvailable } = __m3;
  const { renderPanel, renderSignin } = __m4;

const ENC = new TextEncoder();

const SESSION_COOKIE = 'sid';
const SESSION_TTL = 12 * 3600;
const AUTH_WINDOW = 600 * 1000;
const AUTH_LIMIT = 10;
const AUTH_FAIL_DELAY = 400;
const AUTH_MAP_MAX = 256;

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

const clientIp = req => req.headers.get('CF-Connecting-IP') || 'local';

const FORM_TYPES = new Set(['application/x-www-form-urlencoded', 'multipart/form-data']);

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

const handleSignout = url => new Response(null, {
  status: 204,
  headers: { ...AUTH_HEADERS, 'Set-Cookie': clearCookie(url) },
});

const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
};

const json = (status, body, extra) => new Response(
  JSON.stringify(body),
  { status, headers: extra ? { ...JSON_HEADERS, ...extra } : JSON_HEADERS }
);

const API_V1_UPSTREAM = 'https://api.frankfurter.dev/v1/latest';
const API_V1_TTL = 600000;
const API_V1_SNAPSHOT =
  '{"amount":1.0,"base":"EUR","date":"2026-10-16","rates":{"AUD":1.6171,"BRL":5.7197,"CAD":1.5935,"CHF":0.9272,"CNY":7.524,"CZK":24.323,"DKK":7.4748,"GBP":0.84385,"HKD":8.8316,"HUF":363.08,"IDR":20290.28,"ILS":3.4822,"INR":106.864,"ISK":136.2,"JPY":177.82,"KRW":1499.01,"MXN":20.6871,"MYR":4.5929,"NOK":10.624,"NZD":1.9868,"PHP":70.858,"PLN":4.37,"RON":5.331,"SEK":11.145,"SGD":1.4395,"THB":37.602,"TRY":55.7328,"USD":1.1253,"ZAR":18.493}}';

const API_V1_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'public, max-age=300',
  'X-Content-Type-Options': 'nosniff',
  'Access-Control-Allow-Origin': '*',
  'X-Robots-Tag': 'noindex, nofollow',
};

let apiV1Cache = { at: 0, body: '' };

const apiV1Payload = async () => {
  const now = Date.now();
  if (apiV1Cache.body && now - apiV1Cache.at < API_V1_TTL) return apiV1Cache.body;
  try {
    const up = await fetch(API_V1_UPSTREAM, { headers: { Accept: 'application/json' } });
    if (!up.ok) throw new Error('upstream ' + up.status);
    const body = await up.text();
    JSON.parse(body);
    apiV1Cache = { at: now, body };
    return body;
  } catch {
    return apiV1Cache.body || API_V1_SNAPSHOT;
  }
};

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
  }, { 'WWW-Authenticate': 'Bearer realm="guanlan"' });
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
    return new Response(method === 'HEAD' ? null : await apiV1Payload(), { status: 200, headers: API_V1_HEADERS });
  }

  if (path === '/health') {
    if (!isRead) return methodNotAllowed('GET, HEAD');
    return json(200, {
      status: 'ok',
      service: 'guanlan-edge',
      region: 'auto',
      timestamp: new Date().toISOString(),
    });
  }

for (const p of CFG.pathPrefix) {
    if (path === p || path.startsWith(p + '/')) return authFailure(req);
  }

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

const siteNotFound = env => (env && env.ASSETS && env.ASSETS.notFound)
  ? env.ASSETS.notFound()
  : new Response('Not Found', { status: 404 });

const serveSite = async (req, env) => {
  if (!env || !env.ASSETS) return siteNotFound(env);
  const res = await env.ASSETS.fetch(req);
  return res.status === 404 ? siteNotFound(env) : res;
};

const __default_export = {
  async fetch(req, env) {
    const url = new URL(req.url);

    if (req.method === 'POST' && url.pathname === '/auth') return handleSignin(req, url);
    if (req.method === 'POST' && url.pathname === '/auth/logout') return handleSignout(url);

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

    const route = matchRoute(url.pathname);
    if (!route || (route.token && !route.params)) return siteNotFound(env);

    const parsed = parseStrategy(route.token ? route.params : (route.params || url.searchParams));
    if (parsed.error) return siteNotFound(env);
    if (!sessionAvailable()) return siteNotFound(env);

    const [client, server] = Object.values(new WebSocketPair());
    server.accept({ allowHalfOpen: true });
    server.binaryType = 'arraybuffer';

    runSession(server, req, parsed.value);

    return new Response(null, {
      status: 101,
      webSocket: client,
      headers: { 'Sec-WebSocket-Extensions': '' },
    });
  },
};
  return { default: __default_export };
})();

const __entry = __m0.default;

export default {
  async fetch(request, env, ctx) {
    const bound = Object.assign({}, env, { ASSETS: INLINE_ASSETS });
    return __entry.fetch(request, bound, ctx);
  },
};

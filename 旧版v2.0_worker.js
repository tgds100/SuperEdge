import { connect } from 'cloudflare:sockets';

const __APP_VERSION = '2.0.0';

const APP_VERSION = '2.0.0';

const CFG = {
  id: '513689b0-5057-4a11-9709-9db47c184cb8',
  pass: 'keUMtwFVZrKcHmsj',

  panelKey: '5dzJDezYng7DbxSX',
  panelPin: 'dVSfuMyYUKwSfMcB',

  pathPrefix: [
    '/api/v1/chat',
    '/telemetry/ingest',
    '/push/gateway',
    '/v2beta',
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

const __PANEL = {"/panel.css":"*{box-sizing:border-box;margin:0;padding:0}\n\n:root{\n  --bg:#f5f6f8; --card:#fff; --line:#e3e6eb; --text:#1f2733;\n  --sub:#5b6572; --mute:#98a2b3; --accent:#0d7a6f; --accent-d:#0a625a;\n  --err:#c0392b;\n}\n\n@media (prefers-color-scheme:dark){\n  :root{\n    --bg:#14171c; --card:#1c2027; --line:#2c323b; --text:#e6e9ee;\n    --sub:#a2acb9; --mute:#6b7684; --accent:#2bb3a3; --accent-d:#229686;\n    --err:#e57373;\n  }\n}\n\nbody{\n  font:15px/1.6 -apple-system,BlinkMacSystemFont,\"Segoe UI\",\"PingFang SC\",\"Microsoft YaHei\",sans-serif;\n  background:var(--bg); color:var(--text); padding:24px 16px 48px;\n}\n\nmain{max-width:560px;margin:0 auto}\n\nheader{display:flex;align-items:center;justify-content:space-between;margin-bottom:20px}\nh1{font-size:19px;font-weight:600}\nh2{font-size:13px;font-weight:600;color:var(--sub);margin-bottom:10px;letter-spacing:.02em}\n\nsection{\n  background:var(--card); border:1px solid var(--line); border-radius:10px;\n  padding:16px 16px 18px; margin-bottom:12px;\n}\n\nselect,input,textarea{\n  width:100%; padding:9px 11px; border:1px solid var(--line); border-radius:6px;\n  background:var(--bg); color:var(--text); font:inherit; font-size:14px; outline:none;\n}\nselect:focus,input:focus,textarea:focus{border-color:var(--accent)}\ntextarea{resize:vertical;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;line-height:1.5}\ninput[hidden]{display:none}\n\n.row{display:flex;gap:8px;margin-top:8px}\n.row>input:first-child{flex:1}\n.row>input[type=number]{width:104px;flex:none}\n\n.seg{display:flex;gap:8px}\n.seg label{flex:1;position:relative;cursor:pointer}\n.seg input{position:absolute;opacity:0;pointer-events:none}\n.seg span{\n  display:block;text-align:center;padding:9px 0;border:1px solid var(--line);\n  border-radius:6px;font-size:14px;color:var(--sub);\n}\n.seg input:checked+span{border-color:var(--accent);color:var(--accent);font-weight:600}\n.seg input:focus-visible+span{outline:2px solid var(--accent);outline-offset:2px}\n\nbutton{\n  padding:9px 14px;border:0;border-radius:6px;background:var(--accent);color:#fff;\n  font:inherit;font-size:14px;cursor:pointer;white-space:nowrap;\n}\nbutton:hover{background:var(--accent-d)}\nbutton.ghost{background:transparent;color:var(--sub);border:1px solid var(--line)}\nbutton.ghost:hover{background:var(--bg);color:var(--text)}\n\n.hint{margin-top:8px;font-size:12.5px;color:var(--mute);line-height:1.6}\n.hint.err{color:var(--err)}\n\ntable{width:100%;margin-top:10px;border-collapse:collapse;font-size:12.5px}\ntd{padding:5px 0;border-bottom:1px solid var(--line);color:var(--sub)}\ntd:last-child{text-align:right;color:var(--text);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}\ntr:last-child td{border-bottom:0}\n\n@media (max-width:480px){\n  body{padding:16px 12px 40px}\n  .row{flex-wrap:wrap}\n  .row>input[type=number]{width:100%}\n}\n","/panel.html":"<!DOCTYPE html>\n<html lang=\"zh-CN\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">\n<meta name=\"robots\" content=\"noindex,nofollow\">\n<title>节点配置<\/title>\n<!--__STYLE__-->\n<\/head>\n<body>\n<main>\n  <header>\n    <h1>节点配置<\/h1>\n    <button id=\"logout\" type=\"button\" class=\"ghost\">退出<\/button>\n  <\/header>\n\n  <section>\n    <h2>协议<\/h2>\n    <div class=\"seg\" id=\"proto\">\n      <label><input type=\"radio\" name=\"proto\" value=\"vless\" checked><span>VLESS<\/span><\/label>\n      <label><input type=\"radio\" name=\"proto\" value=\"trojan\"><span>Trojan<\/span><\/label>\n    <\/div>\n    <p class=\"hint\">两种协议共用同一条接入路径，服务端按首包自动识别。这里选的是生成哪种链接。<\/p>\n  <\/section>\n\n  <section>\n    <h2>节点标识<\/h2>\n    <div class=\"row\">\n      <input id=\"cred\" type=\"password\" readonly>\n      <button id=\"credbtn\" type=\"button\" class=\"ghost\">显示<\/button>\n    <\/div>\n    <p class=\"hint\">VLESS 用 UUID，Trojan 用密码。链接里会带上它，不要截图外传。<\/p>\n  <\/section>\n\n  <section>\n    <h2>接入路径<\/h2>\n    <select id=\"path\">__PATH_OPTIONS__<\/select>\n  <\/section>\n\n  <section>\n    <h2>出站方式<\/h2>\n    <select id=\"out\">\n      <option value=\"direct\">直连<\/option>\n      <option value=\"ip\">proxyip 中转（直连失败时启用）<\/option>\n      <option value=\"s5\">SOCKS5 备用（直连失败时启用）<\/option>\n      <option value=\"h\">HTTP 备用（直连失败时启用）<\/option>\n      <option value=\"g5\">SOCKS5 全局（独占，不走直连）<\/option>\n      <option value=\"gh\">HTTP 全局（独占，不走直连）<\/option>\n    <\/select>\n    <input id=\"outaddr\" type=\"text\" placeholder=\"host:port\" hidden>\n    <p class=\"hint\" id=\"outhint\"><\/p>\n  <\/section>\n\n  <section>\n    <h2>传输档位<\/h2>\n    <select id=\"ll\">__LL_OPTIONS__<\/select>\n    <table id=\"lltable\"><tbody><\/tbody><\/table>\n  <\/section>\n\n  <section>\n    <h2>服务器<\/h2>\n    <div class=\"row\">\n      <input id=\"host\" type=\"text\" placeholder=\"你的 Worker 域名\" autocomplete=\"off\">\n      <input id=\"port\" type=\"number\" value=\"443\" min=\"1\" max=\"65535\">\n    <\/div>\n    <input id=\"remark\" type=\"text\" placeholder=\"节点备注\" autocomplete=\"off\">\n  <\/section>\n\n  <section>\n    <h2>节点链接<\/h2>\n    <textarea id=\"link\" readonly rows=\"3\" spellcheck=\"false\"><\/textarea>\n    <div class=\"row\">\n      <button id=\"copy\" type=\"button\">复制链接<\/button>\n      <button id=\"expsb\" type=\"button\" class=\"ghost\">导出 sing-box<\/button>\n      <button id=\"expxr\" type=\"button\" class=\"ghost\">导出 Xray<\/button>\n    <\/div>\n    <p class=\"hint\" id=\"msg\"><\/p>\n  <\/section>\n<\/main>\n<!--__DATA__-->\n<!--__SCRIPT__-->\n<\/body>\n<\/html>\n","/panel.js":"(function () {\n  'use strict';\n\n  var D = window.PANEL_DATA || {};\n  var $ = function (id) { return document.getElementById(id); };\n\n  var OUT_HINT = {\n    direct: '直接连到目标地址，最省资源，推荐默认使用。',\n    ip: '直连失败时改走这台中转机。填写 host 或 host:port，端口默认 443。',\n    s5: '直连失败时改走这台 SOCKS5 代理。可填完整链接，或只填 host:port。',\n    h: '直连失败时改走这台 HTTP 代理。可填完整链接，或只填 host:port。',\n    g5: '所有流量都走这台 SOCKS5 代理，直连与其它备用线路都不参与。',\n    gh: '所有流量都走这台 HTTP 代理，直连与其它备用线路都不参与。'\n  };\n\n  var OUT_SCHEME = { s5: 'socks5', g5: 'socks5', h: 'http', gh: 'http' };\n  var OUT_KEY = { ip: 'ip', s5: 's5', h: 'h', g5: 'g5', gh: 'gh' };\n\n  var EARLY_DATA = 2560;\n\n  function proto() {\n    var el = document.querySelector('#proto input:checked');\n    return el ? el.value : 'vless';\n  }\n\n  function credential() {\n    return proto() === 'trojan' ? D.trojanPass : D.nodeId;\n  }\n\n  function fmtBytes(n) {\n    if (n >= 1048576) return (n / 1048576).toFixed(n % 1048576 ? 1 : 0) + ' MB';\n    if (n >= 1024) return (n / 1024).toFixed(n % 1024 ? 1 : 0) + ' KB';\n    return n + ' B';\n  }\n\n  function fmtMs(n) {\n    return n >= 1000 ? (n / 1000).toFixed(n % 1000 ? 1 : 0) + ' 秒' : n + ' 毫秒';\n  }\n\n  function normalizeOut(kind, raw) {\n    if (kind === 'direct') return null;\n    var v = String(raw || '').trim();\n    if (!v) return { error: '请填写出站地址' };\n    if (kind === 'ip') {\n      if (/\\s/.test(v)) return { error: 'proxyip 地址不能含空格' };\n      if (!/^\\[[^\\]]+\\](:\\d+)?$/.test(v) && !/^[^:]+(:\\d+)?$/.test(v)) {\n        return { error: 'proxyip 格式应为 host 或 host:port' };\n      }\n      return { value: v };\n    }\n    var scheme = OUT_SCHEME[kind];\n    var full = /^[a-z][a-z0-9+.-]*:\\/\\//i.test(v) ? v : scheme + '://' + v;\n    if (scheme === 'socks5' && !/^socks5h?:\\/\\/.+/i.test(full)) {\n      return { error: '该方式需要 socks5:// 协议' };\n    }\n    if (scheme === 'http' && !/^https?:\\/\\/.+/i.test(full)) {\n      return { error: '该方式需要 http:// 协议' };\n    }\n    return { value: full };\n  }\n\n  function buildQuery() {\n    var kind = $('out').value;\n    var r = normalizeOut(kind, $('outaddr').value);\n    if (r && r.error) return r;\n    var parts = ['ed=' + EARLY_DATA, 'll=' + $('ll').value];\n    if (r && r.value) parts.push(OUT_KEY[kind] + '=' + encodeURIComponent(r.value));\n    return { value: '?' + parts.join('&') };\n  }\n\n  function buildLink() {\n    var host = String($('host').value || '').trim();\n    var port = parseInt($('port').value, 10) || 443;\n    if (!host) return { error: '请填写服务器地址' };\n\n    var q = buildQuery();\n    if (q.error) return q;\n\n    var path = encodeURIComponent($('path').value + q.value);\n    var remark = encodeURIComponent(String($('remark').value || '').trim() || host);\n    var base = 'security=tls&sni=' + encodeURIComponent(host) +\n      '&type=ws&host=' + encodeURIComponent(host) +\n      '&path=' + path;\n\n    var url = proto() === 'trojan'\n      ? 'trojan://' + encodeURIComponent(D.trojanPass) + '@' + host + ':' + port + '?' + base\n      : 'vless://' + D.nodeId + '@' + host + ':' + port + '?encryption=none&' + base;\n\n    return { value: url + '#' + remark };\n  }\n\n  function transport() {\n    return {\n      type: 'ws',\n      path: $('path').value,\n      headers: { Host: String($('host').value || '').trim() }\n    };\n  }\n\n  function singbox() {\n    var host = String($('host').value || '').trim();\n    var port = parseInt($('port').value, 10) || 443;\n    var tag = String($('remark').value || '').trim() || host;\n    var ob = {\n      type: proto(),\n      tag: tag,\n      server: host,\n      server_port: port,\n      tls: { enabled: true, server_name: host },\n      transport: transport()\n    };\n    if (proto() === 'trojan') ob.password = D.trojanPass;\n    else ob.uuid = D.nodeId;\n    return JSON.stringify({ outbounds: [ob] }, null, 2);\n  }\n\n  function xray() {\n    var host = String($('host').value || '').trim();\n    var port = parseInt($('port').value, 10) || 443;\n    var tag = String($('remark').value || '').trim() || host;\n    var ob = {\n      protocol: proto(),\n      tag: tag,\n      streamSettings: {\n        network: 'ws',\n        security: 'tls',\n        tlsSettings: { serverName: host },\n        wsSettings: transport()\n      }\n    };\n    if (proto() === 'trojan') {\n      ob.settings = { servers: [{ address: host, port: port, password: D.trojanPass }] };\n    } else {\n      ob.settings = {\n        vnext: [{ address: host, port: port, users: [{ id: D.nodeId, encryption: 'none' }] }]\n      };\n    }\n    return JSON.stringify({ outbounds: [ob] }, null, 2);\n  }\n\n  function say(text, isErr) {\n    var el = $('msg');\n    el.textContent = text || '';\n    el.className = isErr ? 'hint err' : 'hint';\n  }\n\n  function refresh() {\n    var kind = $('out').value;\n    $('outaddr').hidden = kind === 'direct';\n    $('outhint').textContent = OUT_HINT[kind] || '';\n\n    $('cred').value = credential();\n\n    var p = D.profiles && D.profiles[$('ll').value];\n    var rows = '';\n    if (p) {\n      rows += '<tr><td>下行读取块<\/td><td>' + fmtBytes(p.chunk) + '<\/td><\/tr>';\n      rows += '<tr><td>下行合包<\/td><td>' + fmtBytes(p.dnPack) + '<\/td><\/tr>';\n      rows += '<tr><td>上行合包<\/td><td>' + fmtBytes(p.upPack) + '<\/td><\/tr>';\n      rows += '<tr><td>背压高水位<\/td><td>' + fmtBytes(p.dnHigh) + '<\/td><\/tr>';\n      rows += '<tr><td>竞速错峰<\/td><td>' + fmtMs(p.stagger) + '<\/td><\/tr>';\n      rows += '<tr><td>出站总超时<\/td><td>' + fmtMs(p.totalTimeout) + '<\/td><\/tr>';\n    }\n    $('lltable').getElementsByTagName('tbody')[0].innerHTML = rows;\n\n    var r = buildLink();\n    if (r.error) {\n      $('link').value = '';\n      say(r.error, true);\n      return;\n    }\n    $('link').value = r.value;\n    say('');\n  }\n\n  function download(name, text) {\n    var blob = new Blob([text], { type: 'application/json;charset=utf-8' });\n    var url = URL.createObjectURL(blob);\n    var a = document.createElement('a');\n    a.href = url;\n    a.download = name;\n    document.body.appendChild(a);\n    a.click();\n    document.body.removeChild(a);\n    setTimeout(function () { URL.revokeObjectURL(url); }, 0);\n  }\n\n  function guard() {\n    var host = String($('host').value || '').trim();\n    if (!host) { say('请先填写服务器地址', true); return false; }\n    var q = buildQuery();\n    if (q.error) { say(q.error, true); return false; }\n    return true;\n  }\n\n  function copy() {\n    var text = $('link').value;\n    if (!text) { say('没有可复制的链接', true); return; }\n    var done = function () { say('链接已复制'); };\n    if (navigator.clipboard && navigator.clipboard.writeText) {\n      navigator.clipboard.writeText(text).then(done, function () { fallback(text, done); });\n    } else {\n      fallback(text, done);\n    }\n  }\n\n  function fallback(text, done) {\n    var ta = $('link');\n    ta.removeAttribute('readonly');\n    ta.select();\n    try { document.execCommand('copy'); done(); }\n    catch (e) { say('复制失败，请手动选中复制', true); }\n    ta.setAttribute('readonly', 'readonly');\n  }\n\n  function init() {\n    $('host').value = location.hostname || '';\n    $('remark').value = 'SuperEdge';\n\n    var inputs = ['proto', 'path', 'out', 'outaddr', 'll', 'host', 'port', 'remark'];\n    inputs.forEach(function (id) {\n      var el = $(id);\n      if (!el) return;\n      el.addEventListener('input', refresh);\n      el.addEventListener('change', refresh);\n    });\n\n    $('copy').addEventListener('click', copy);\n\n    $('expsb').addEventListener('click', function () {\n      if (guard()) download('sing-box.json', singbox());\n    });\n    $('expxr').addEventListener('click', function () {\n      if (guard()) download('xray.json', xray());\n    });\n\n    $('credbtn').addEventListener('click', function () {\n      var f = $('cred');\n      var hidden = f.type === 'password';\n      f.type = hidden ? 'text' : 'password';\n      $('credbtn').textContent = hidden ? '隐藏' : '显示';\n    });\n\n    $('logout').addEventListener('click', function () {\n      fetch('/auth/logout', { method: 'POST' }).then(function () { location.reload(); });\n    });\n\n    refresh();\n  }\n\n  if (document.readyState === 'loading') {\n    document.addEventListener('DOMContentLoaded', init);\n  } else {\n    init();\n  }\n})();\n"};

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

const parseAddressPort = (seg, dflt) => {
  if (!seg) return null;
  if (seg.startsWith('[')) {
    const m = seg.match(/^\[([^\]]+)\](?::(\d+))?$/);
    return m ? [m[1], m[2] ? +m[2] : dflt] : null;
  }
  const c = seg.indexOf(':');
  if (c === -1) return [seg, dflt];
  if (seg.indexOf(':', c + 1) !== -1) return null;
  const h = seg.slice(0, c), p = seg.slice(c + 1);
  return /^\d+$/.test(p) ? [h, +p] : null;
};

const parseAuthHost = (raw, dfltPort) => {
  let username, password, hostPart = raw;
  const at = raw.lastIndexOf('@');
  if (at !== -1) {
    const authPart = raw.substring(0, at);
    hostPart = raw.substring(at + 1);
    const i = authPart.indexOf(':');
    if (i !== -1) { username = authPart.substring(0, i); password = authPart.substring(i + 1); }
    else username = authPart;
  }

  const hp = parseAddressPort(hostPart, dfltPort);
  if (!hp) return null;
  const cfg = { username, password, hostname: hp[0], port: hp[1] };

  if (username) {
    const ub = ENC.encode(username), pb = ENC.encode(password ?? '');
    if (ub.length > 255 || pb.length > 255) return null;
    const buf = new Uint8Array(3 + ub.length + pb.length);
    buf[0] = 1; buf[1] = ub.length; buf.set(ub, 2);
    buf[2 + ub.length] = pb.length; buf.set(pb, 3 + ub.length);
    cfg._s5Auth = buf;
    cfg._httpAuth = btoa(`${username}:${password ?? ''}`);
  }
  return cfg;
};

const parseProxyURL = raw => {
  if (!raw) return null;
  const m = raw.match(/^(socks5h?|https?):\/\/(.+)$/i);
  if (!m) return null;
  const type = /5/.test(m[1]) ? 'S5' : 'H';
  const cfg = parseAuthHost(m[2], type === 'S5' ? 1080 : 8080);
  return cfg ? { type, cfg } : null;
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
  const { username, hostname, port: gp, _s5Auth } = cfg;
  const sock = connect({ hostname, port: gp });
  if (sock.opened) await sock.opened;

  const w = sock.writable.getWriter();
  const r = sock.readable.getReader();
  try {
    await w.write(username ? S5_GREET_AUTH : S5_GREET_NOAUTH);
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
    if (rl > resp.length) resp = await readFull(r, rl);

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
  const { hostname, port: gp, _httpAuth } = cfg;
  const sock = connect({ hostname, port: gp });
  if (sock.opened) await sock.opened;

  const target = `${host}:${port}`;
  const head = `CONNECT ${target} HTTP/1.1\r\nHost: ${target}\r\n` +
    (_httpAuth ? `Proxy-Authorization: Basic ${_httpAuth}\r\n` : '');
  const hb = ENC.encode(head);
  const req = new Uint8Array(hb.length + HTTP_TAIL.length);
  req.set(hb); req.set(HTTP_TAIL, hb.length);

  const w = sock.writable.getWriter();
  try { await w.write(req); } finally { try { w.releaseLock(); } catch {} }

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
    if (path === p) return { params: inline ? new URLSearchParams(inline) : null };
    if (path.length > p.length && path.charCodeAt(p.length) === 47 && path.startsWith(p)) {
      if (inline) return { params: new URLSearchParams(inline) };
      const tail = path.slice(p.length + 1);
      if (tail.indexOf('/') !== -1) return { params: null };
      return { params: decodeToken(tail) };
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
  .map((p, i) => `<option value="${esc(p)}"${i === 0 ? ' selected' : ''}>${esc(p)}</option>`)
  .join('');

const LL_LABEL = {
  default: '均衡（网页 / 视频 / 直播）',
  lowLat: '低延迟（SSH / 游戏 / 远程桌面）',
  highSpeed: '高速下载（大文件 / 应用商店）',
  saving: '省流（弱网 / 低配设备）',
};

const LL_OPTIONS = Object.entries(LL_MAP)
  .map(([ll, key]) => `<option value="${esc(ll)}">${esc(LL_LABEL[key] || key)}</option>`)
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

let _panel = null;

const renderPanel = () => {
  if (_panel) return _panel;
  _panel = __PANEL['/panel.html']
    .split('<!--__STYLE__-->').join(`<style>${__PANEL['/panel.css']}</style>`)
    .split('<!--__DATA__-->').join(`<script>var PANEL_DATA = ${JSON.stringify(PANEL_DATA)};</script>`)
    .split('<!--__SCRIPT__-->').join(`<script>${__PANEL['/panel.js']}</script>`)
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
<title>登录</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{font:15px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;
background:#f5f6f8;color:#1f2733;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:24px}
form{width:100%;max-width:320px;background:#fff;border:1px solid #e3e6eb;border-radius:10px;padding:28px 24px}
h1{font-size:17px;font-weight:600;margin-bottom:18px}
label{display:block;font-size:13px;color:#5b6572;margin-bottom:6px}
input{width:100%;padding:9px 11px;border:1px solid #d5d9e0;border-radius:6px;font-size:14px;outline:none}
input:focus{border-color:#0d7a6f}
button{width:100%;margin-top:16px;padding:10px;border:0;border-radius:6px;background:#0d7a6f;color:#fff;font-size:14px;cursor:pointer}
button:hover{background:#0a625a}
.err{margin-top:12px;font-size:13px;color:#c0392b;min-height:20px}
</style>
</head>
<body>
<form method="POST" action="/auth">
<input type="hidden" name="next" value="1">
<h1>节点配置</h1>
<label for="pin">访问口令</label>
<input id="pin" name="pin" type="password" autocomplete="current-password" autofocus>
<button type="submit">进入</button>
<p class="err">${esc(err || '')}</p>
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
    if (!route) return siteNotFound(env);

    const parsed = parseStrategy(route.params || url.searchParams);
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

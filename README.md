<p align="center">
  <img src="./docs/assets/banner.png" alt="SuperEdge Pro — 边缘原生节点网关与配置系统" width="100%">
</p>

<p align="center">
  <img src="./docs/assets/badges/version.svg" alt="version v2.2.0">
  <img src="./docs/assets/badges/license.svg" alt="license MIT">
  <img src="./docs/assets/badges/platform.svg" alt="platform Cloudflare Workers">
  <img src="./docs/assets/badges/protocol.svg" alt="protocol VLESS / Trojan">
  <img src="./docs/assets/badges/dependencies.svg" alt="runtime dependencies 0">
  <img src="./docs/assets/badges/node.svg" alt="node >= 20">
</p>

<p align="center">
  <a href="#what">这是什么</a> ·
  <a href="#features">核心特性</a> ·
  <a href="#preview">界面预览</a> ·
  <a href="#quick-start">快速开始</a> ·
  <a href="#credentials">凭据与打包</a> ·
  <a href="#panel">面板指南</a> ·
  <a href="#clients">客户端导入</a> ·
  <a href="#params">参数手册</a> ·
  <a href="#architecture">架构原理</a> ·
  <a href="#structure">仓库结构</a> ·
  <a href="#tests">测试与开发</a> ·
  <a href="#faq">常见问题</a> ·
  <a href="#disclaimer">免责声明</a>
</p>

SuperEdge 是一个跑在 Cloudflare Workers 上的单文件代理节点网关，支持 VLESS / Trojan 双协议与 WebSocket over TLS 传输，自带可视化管理面板和完整的伪装站点。运行时零第三方依赖，不需要绑定 KV、不需要配置环境变量、也不用 wrangler，把一个 `_worker.js` 粘贴到 Cloudflare Workers 在线编辑器里就能部署完成。

仓库名为 `SuperEdge`，当前版本为 **SuperEdge Pro v2系列** 增强更新版（本地源码文件夹叫 `SuperEdge-Pro` 也不影响使用，仓库名与目录名均以 `SuperEdge` 为准）。

> **重要提示：关于预置凭据与正式使用**
> 仓库根目录自带的 `_worker.js` 是预编译好的产物，它使用的凭据是构建时随机生成的一套**公开示例凭据**，记录在 [`build/credentials.json`](build/credentials.json) 里，任何人都可以看到，因此仅适合直接拿来体验。
> **正式使用时请自行重新打包**：执行 `node build/bundle.mjs`，打包器每次都会随机生成一套全新的凭据并写入新的 `_worker.js` 与 `build/credentials.json`；`src/config.js` 里的四项凭据只是示例，打包时不会生效，也不需要手动改源码。完整说明见 [`build/打包工具.md`](build/打包工具.md)。

<a name="what"></a>
## 这是什么

可以用三句话理解这个项目：

- 对你来说：它相当于一个只属于你的私人网络通道。用浏览器打开 `https://<你的 Worker 域名>/?panel=<panelKey>` 输入口令，就能进管理面板，一键生成 VLESS / Trojan 分享链接、二维码、sing-box 与 Xray 配置。
- 对路过的访客来说：打开你的域名只会看到一家虚构的多模态 AI 模型公司官网「SuperBuddy 超伴智能」，有首页、产品、文档、定价、状态、帮助、关于我们、隐私政策、服务条款与 404 页。输错面板暗号同样只回到这家官网，不会出现登录框。
- 对部署者来说：部署只要复制粘贴一个文件；运行过程中不输出任何日志、产物不含一行注释、源码里也不夹带任何部署者个人信息。

| 项目 | 说明 |
|---|---|
| 仓库 | `SuperEdge`（当前 SuperEdge Pro v2系列） |
| 协议 | VLESS / Trojan（共用同一接入路径，服务端按首包自动识别） |
| 传输 | WebSocket over TLS（`ws` / `wss`） |
| 运行平台 | Cloudflare Workers |
| 构建环境 | Node.js 20 及以上（只有本地打包时需要，运行时不需要 Node.js） |
| 运行时依赖 | 0（零第三方库，离线打包） |
| 当前版本 | v2.2.0 |
| 仓库自带测试 | 模拟回归 342 项 + 独立审计 158 项，全部通过 |
| 开源协议 | [MIT](LICENSE) |

<a name="features"></a>
## 核心特性

- **双协议自动识别**：同一条接入路径同时接受 VLESS 与 Trojan，服务端根据连接首包内容自动判断协议，在面板里切换协议不需要重新部署 Worker。
- **单文件部署**：最终产物只有一个 `_worker.js`，不需要 KV、R2、D1、环境变量或 wrangler。
- **六种出站方式**：纯直连、proxyip 中转、SOCKS5 备用、HTTP 备用、SOCKS5 全局、HTTP 全局。局部备用线路可与直连合并竞速，失败目标进入 30 秒失败缓存，自动优先走备用线路。
- **四种传输档位**：均衡、低延迟、高速下载、省流，分别面向网页视频、SSH 与游戏、大文件下载、弱网设备调参。
- **三栏可视化管理面板**：顶部操作栏、左侧配置导航、中间配置卡片、右侧吸顶结果栏；支持自动 / 明亮 / 暗色三种主题，连续 15 分钟无操作自动退出登录。
- **Path Token 参数隐藏**：可把 `ll` 档位与出站参数用节点 UUID 异或后做 base64url 编码，藏进路径尾段，避免分享链接暴露明文代理地址与密码。
- **离线 Token 工具**：内置「Token 双向同步」和「链接反向解析」两个页签，支持快捷组装、规则校验、把明文链接转成 Path Token、一键应用到主面板。
- **多格式导出与二维码**：一键复制 VLESS / Trojan 分享链接，下载 sing-box / Xray 完整 JSON 配置，按需生成 SVG 二维码。
- **完整伪装层**：普通 HTTP 访问看到的是虚构 AI 公司「SuperBuddy」官网，并提供 `/api/v1`（模型目录）、`/api/v1/status`（平台状态）、`/health`（健康检查）三个零外呼的 JSON 接口；代理路径被普通 HTTP 访问时一律返回 401 鉴权错误。
- **隐私友好**：运行时没有任何日志输出，不写 Cloudflare 控制台日志，产物零注释，代码中不包含项目名或个人部署信息。

<a name="preview"></a>
## 界面预览

管理面板「SuperEdge Pro 节点配置系统」——三栏配置工作区，所有配置与链接生成均在浏览器端完成，不自动改写线上 Worker：

![管理面板工作台](docs/assets/panel.png)

访客打开 Worker 域名看到的伪装站点「SuperBuddy 超伴智能」——这是门面层，与代理内核互不影响：

![伪装站点首页](docs/assets/site.png)

> 上面两张截图分别由 `panel-preview.html`（演示凭据）与 `index/` 本地预览站点渲染，不包含任何真实节点信息。门面品牌仅用于展示。

<a name="quick-start"></a>
## 快速开始

### 准备工作

- 一个 Cloudflare 账号（免费版即可起步）。
- 任意支持 VLESS / Trojan over WebSocket 的客户端，如 v2rayN、v2rayNG、NekoBox、Shadowrocket、sing-box、Xray 等。
- 仅当你想自己重新打包时，才需要安装 Node.js 20 或更新版本。

下面有两条路线，按需要任选其一。

### 路线 A：不装任何软件，直接体验预编译产物（最快）

1. 打开本仓库根目录的 [`_worker.js`](_worker.js)，全选复制。
2. 登录 Cloudflare，进入 Workers & Pages，新建一个 Worker。（✅推荐：通过 Pages 方式部署最安全）
3. 进入该 Worker 的「编辑代码」页面，全选删除编辑器里的默认代码，粘贴 `_worker.js` 全文，点击「部署」。
4. 打开 [`build/credentials.json`](build/credentials.json) 查看这套预编译产物配套的四项凭据（它是构建时随机生成的公开示例凭据）。
5. 浏览器访问面板入口：

```
https://<你的 Worker 域名>/?panel=<panelKey>
```

输入 `panelPin` 登录，进入「SuperEdge Pro 节点配置系统」，选好协议、出站方式、传输档位与接入路径后点击「生成链接」即可复制分享链接或导出配置。

> 注意：路线 A 用的是仓库自带的公开示例凭据，仅用于快速体验。正式使用时请用路线 B 重新打包，生成只属于你的凭据。

### 路线 B：自己打包，生成专属凭据（正式使用推荐）

在终端执行：

```
git clone https://github.com/tgds100/SuperEdge.git
cd SuperEdge
node build/bundle.mjs
```

Windows 用户也可以直接双击 `build\打包.bat`。打包成功后会看到类似输出：

```
版本      v2.2.0
模块      4 个（另含顶部变量块）
静态资源  门面站 11 个 / 面板 3 个
产物      _worker.js    399.7 KB
注释行    0 行
凭据      已随机生成并写入 build/credentials.json
          面板入口 /?panel=<panelKey>，口令与节点标识都在该文件里
          注意：每次打包都会换一组凭据，旧链接与旧面板入口立即失效
          源码 src/config.js 里的四项仅作示例，不参与构建，也不会同步回写
语法检查  通过
```

打包器每次都会随机生成一套全新的凭据，注入到新的 `_worker.js` 顶部并同步写入新的 `build/credentials.json`。随后：

1. 把新生成的 `_worker.js` 粘贴到 Cloudflare Workers & Pages，推荐 Pages 方式部署，实测使用规避触发滥用警告⚠️（步骤同路线 A）。
2. 打开新的 `build/credentials.json` 记下 `panelKey` 与 `panelPin`。
3. 访问 `https://<你的 Worker 域名>/?panel=<panelKey>` 登录面板，生成你自己的节点链接。

> 每次重新打包都会换一组新凭据，旧的节点链接和旧的面板入口会立即失效；请把 `_worker.js` 与同一批次的 `build/credentials.json` 成对保存。更多细节、常见问题与找回凭据的方法见 [`build/打包工具.md`](build/打包工具.md)。

### 域名：绑定自己的域名

必须绑定已经托管在 Cloudflare 上的域名。可以在 计算> Worker & Pages 的「设置 → 域与路由」里添加自定义域名，伪装站与客户端都直接使用该域名，无需改代码或重新打包。

<a name="credentials"></a>
## 凭据与打包

管理面板与节点连接一共使用四项凭据：

| 字段 | 含义 | 规则 | 使用位置 |
|---|---|---|---|
| `id` | VLESS 节点标识 | 标准 36 位 UUID（`xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx`） | VLESS 分享链接 / 客户端 UUID |
| `pass` | Trojan 节点密码 | 16 位随机串 | Trojan 分享链接 / 客户端密码 |
| `panelKey` | 面板入口暗号 | 16 位随机串 | 网址 `https://<域名>/?panel=<panelKey>` |
| `panelPin` | 面板登录口令 | 16 位随机串 | 面板登录页输入 |

✅ 这四项凭据可以手动填入，必须长度 ≥ 8 的字母数字大小写混合。可以通过 [`随机密码生成工具网站`](https://suijimimashengcheng.bmcx.com/) 生成

四条规则请记清：

1. **每次打包都会重新随机生成四项凭据**，与 `src/config.js` 里的示例值无关；源码中的四项字面量只作示例展示，打包时不会生效、不会进入产物、也不会被回写。
2. `pass`、`panelKey`、`panelPin` 从 `a-z`、`A-Z`、`0-9` 中均匀随机抽取，并剔除容易看混的 `i`、`I`、`l`、`1`、`o`、`0`、`O`，共 55 个字符；`id` 使用标准 `randomUUID()`，不套用该字符表。
3. [`build/credentials.json`](build/credentials.json) 是**输出记录表**：每次打包自动覆盖写入本次产物实际使用的四项凭据，请保留入库便于查询，但不要手改它（下次打包会覆盖，改它也不会影响产物）。
4. 因为每次打包都换凭据，重新打包前请确认是否需要保留当前部署；已经部署好的 `_worker.js` 不重新打包就不会变。

**忘记凭据了怎么找：**

- 打开 `build/credentials.json`（最近一次打包记录）；
- 或打开根目录 `_worker.js` 顶部第一屏的 `CFG` 配置块；
- 或登录 Cloudflare 打开该 Worker 的在线代码，顶部 `CFG` 块里就是线上正在使用的一组。

更完整的打包原理、输出说明与手工操作流程见 [`build/打包工具.md`](build/打包工具.md)。

<a name="panel"></a>
## 面板指南

面板名称为「SuperEdge Pro 节点配置系统」，采用三栏布局：顶部操作栏（工具菜单、主题切换、状态、退出登录）、左侧配置导航、中间配置卡片、右侧吸顶结果栏。

- **协议**：VLESS / Trojan 两张协议卡。服务端两种协议都接收，这里决定生成链接、二维码与导出配置的类型。
- **节点标识**：VLESS 显示节点 UUID，Trojan 显示连接密码；默认打码，点击「显示」后 10 秒自动恢复，可一键复制。
- **接入路径**：卡片单选，默认提供四个预设路径，来自 `src/config.js` 的 `pathPrefix`。
- **出站方式**：6 选 1 单选卡片。直连之外展开地址输入区；支持粘贴完整代理链接自动拆成地址、用户名、密码三栏；SOCKS5 代理可选 `socks5://` 或 `socks5h://`（两者等价，默认 `socks5://`）；HTTP 代理可选 `http://` 或 `https://`；粘贴完整链接会自动匹配相同协议写法。界面只生成单线路参数，不会产生互斥组合；需要 `s5 + h + ip` 多路备用并存时仍可手拼链接，内核照常支持。
- **传输档位**：均衡、低延迟、高速下载、省流四张卡片，下方参数表由服务端配置动态渲染，展示当前档位的六个参数；可展开说明，「动态收紧」作为表外补充单独说明。
- **优选地址与节点名**：可自定义连接地址（优选 IP 或端口），TLS SNI 与 WS Host 始终保持当前 Worker 域名；节点备注留空时自动回落为当前域名，链接与导出配置不写入项目名。
- **生成与导出**：点击「生成链接」（或按 `Ctrl/Cmd + Enter`）刷新结果；结果栏可复制链接、下载 sing-box / Xray 完整 JSON；开启 Path Token 开关时链接与导出配置同步使用 Token 路径。
- **Token 工具**：顶栏「工具 → Token 工具」打开离线弹窗，包含两个页签：
  - **Token 双向同步**：策略串与 Token 两个输入框实时互相转换；支持快捷组装、导入主面板当前配置、中文参数明细与规则校验；可一键应用到主面板并生成链接（会覆盖当前表单并自动开启 Path Token）。
  - **链接反向解析**：粘贴 `vless://` / `trojan://` 完整链接或 Path / 纯 Token，自动解析协议、凭据、服务器、SNI/Host、备注、路径、Token 与策略串，逐行复制；支持把明文查询串链接转成 Path Token，或应用到主面板。
- **二维码**：只有在点击「生成二维码」时浏览器才会请求 `https://qr.tgds.eu.org/api/qrcode?text=...&level=M&size=320&format=svg` 获取 SVG 并展示，支持点击放大；不点击不会发出任何请求。链接参数变化后旧二维码作废。
- **退出登录与主题**：顶栏「退出登录」立即注销服务端会话并回到登录页；连续 15 分钟无键鼠操作会自动退出。

面板登录使用服务端会话：表单提交后由服务端校验口令并签发 HMAC 签名 Cookie（12 小时有效，HttpOnly，HTTPS 下带 Secure），不启用 JavaScript 也能登录；同一来源地址 10 分钟内输错 10 次会被暂时限流（HTTP 429）。

<a name="clients"></a>
## 客户端导入

在面板生成链接或配置后，可用以下任意一种方式导入：

1. **分享链接**：复制 `vless://` 或 `trojan://` 链接，粘贴到客户端「从剪贴板导入」。
2. **配置文件**：下载 sing-box 或 Xray 完整 JSON，直接导入对应内核。
3. **二维码**：在面板点击「生成二维码」，用手机客户端扫码。
4. **手动填写**：协议、地址（你的 Worker 域名或优选 IP）、端口 443、TLS 开启、传输选 WebSocket、路径填写面板所选的接入路径、Host 与 SNI 填你的 Worker 域名、凭据填 `id`（VLESS UUID）或 `pass`（Trojan 密码）。

几个容易踩的点：

- 路径必须属于 `src/config.js` 的 `pathPrefix` 列表（默认四条），且完全匹配或「前缀 + `/`」；路径不对、Token 损坏或策略非法时握手统一返回 404，客户端看起来就像连不上。
- `ed=2560` 固定放在查询串最后一位；旧版 v2rayN 转 sing-box 时可能把首位 `?ed=` 连同问号一起删掉，所以不要把它挪到前面。
- sing-box 本身不解析路径里的 `ed`，面板导出的 sing-box JSON 已经显式写入 `max_early_data: 2560` 与 `early_data_header_name: "Sec-WebSocket-Protocol"`，用 sing-box 时请直接导入导出的 JSON。
- Trojan 链接不含节点 UUID，无法用它还原 Path Token；如果要隐藏参数，请使用 VLESS 链接。

<a name="params"></a>
## 链接格式与参数

默认生成的分享链接形如：

```
<接入路径>?ll=<档位>[&ip=地址][&s5=代理][&h=代理][&g5=代理][&gh=代理]&ed=2560
```

`ed=2560` 固定放在查询串最后一位：Xray 按查询键解析 `ed`、与位置无关，放最后可以避开旧版客户端把首位 `ed` 连问号一起删掉的已知问题。

### 默认接入路径

```
/api/v1/chat
/v2beta
/telemetry/ingest
/push/gateway
```

路径命中是精确匹配或「前缀 + `/`」，不是宽松前缀。想更换路径，修改 `src/config.js` 的 `CFG.pathPrefix` 后重新打包。

在门面站人设中，这四条路径与文档页的产品端点一一对应：`/api/v1/chat` 对应 V5 对话 API，`/v2beta` 对应 Realtime 实时多模态内测通道，`/telemetry/ingest` 对应用量遥测上报，`/push/gateway` 对应异步任务回调推送。代理隧道只走 WebSocket 升级；这些路径被普通 HTTP 访问时一律返回 401 鉴权错误，不会返回任何模型推理结果。

### 查询参数

| 参数 | 含义 | 兼容别名 |
|---|---|---|
| `ed` | Early Data 长度，走 `Sec-WebSocket-Protocol` 子协议头 | — |
| `ll` | 传输档位：`0` / `1` / `2` / `3`，不填等价于 `0` | — |
| `s5` | 局部 SOCKS5 代理，直连失败时启用 | `socks5` |
| `h` | 局部 HTTP 代理，直连失败时启用 | `http` |
| `ip` | proxyip 中转，直连失败时启用 | `proxyip` |
| `g5` | 全局 SOCKS5 代理，独占，不走直连 | — |
| `gh` | 全局 HTTP 代理，独占，不走直连 | — |

### 代理地址写法

代理地址支持完整链接，也支持只写 `host:port`（自动补默认协议与端口）：

```
socks5://user:pass@1.2.3.4:1080
socks5h://proxy.example.com:1080
1.2.3.4:1080                        # s5 / g5 参数下自动补 socks5://，默认端口 1080
socks5://user:pass@[2001:db8::1]:1080

http://user:pass@proxy.example.com:8080
https://proxy.example.com:8443
proxy.example.com:8080              # h / gh 参数下自动补 http://，默认端口 8080

1.2.3.4:443                         # ip 参数，可省略端口（默认 443）
[2001:db8::1]:443
```

出站格式细则：

1. `s5` / `g5` 只接受 `socks5://` 与 `socks5h://`（两者等价，域名交给代理解析）；`h` / `gh` 只接受 `http://` 与 `https://`；`ip` 只接受 `host` 或 `host:port`，不接受协议头。协议填错直接报错。
2. IPv6 代理地址与中转地址必须写成 `[地址]:端口`，不接受裸 IPv6；目标是 IPv6 时 HTTP CONNECT 会自动加方括号。
3. 认证可选：不写 `@` 即无认证；支持 `user:pass@` 与 `user@`（密码按空串），用户名、密码解码后各不超过 255 字节。凭据先按 `decodeURIComponent` 解码一层，密码里的 `@` 写成 `%40`、字面百分号写成 `%25`，中文等非 ASCII 字符按 UTF-8 编码。密码本身含 `@` 时按最后一个 `@` 分割。
4. 手工拼链接时，整个代理地址需要按查询串规则 `encodeURIComponent` 一次；面板生成的链接已自动处理。
5. `https://` 代理会真正通过 TLS 连接代理服务器再发送 CONNECT，Workers 会校验证书，自签证书或域名不匹配的代理无法使用；地址中的路径、空白及 `?`、`#` 均判非法。
6. 端口必须是 1–65535 的整数；`:0`、`:99999`、空主机名在解析阶段就会被拒绝。
7. 参数互斥规则（违反任一条直接拒绝，握手返回 404，不静默忽略）：
   - `g5` 与 `gh` 不能同时出现；
   - `g5` 或 `gh` 不能与任何局部参数（`s5` / `socks5` / `h` / `http` / `ip` / `proxyip`）同时出现；
   - 同一参数的键与别名不能同时非空（如 `s5` 与 `socks5`）；
   - `s5`、`h`、`ip` 三者之间可任意组合并存，作为直连的多路备用一起错峰竞速。

> 出站参数写错会被直接拒绝，不会静默退回直连。

### 策略 Token（Path Token）

勾选面板右侧「隐藏出站参数（Path Token）」后，会把「`ll` + 出站参数」查询串用节点 UUID 做异或并 base64url 编码，放入路径段：

```
/v2beta/<base64url(XOR("ll=2&s5=socks5%3A%2F%2F...", UUID))>?ed=2560
```

外层仅保留 `?ed=2560` 供客户端触发 Early Data。规则如下：

1. 接入路径后只挂一段尾段时，一律按 token 处理：解码成功则只使用 token 内的参数，忽略外层 URL 查询串；解码失败、尾段损坏或为空时一律返回 404，不回调查询串，也不回落直连。
2. 多级尾段（如 `/v2beta/a/b`）不视为 token，保持普通路径语义，可继续配合查询串参数使用。
3. Token 的作用是**混淆而非强加密**：密钥就是节点 UUID，拿到完整 VLESS 链接的人可以自行还原。它适合防止链接在转发、截图或日志中暴露明文代理账号密码，不适合防御有意破解者；Trojan 链接不含 UUID，无法还原 token。

### 传输档位

| `ll` | 档位 | 适用场景 | 读取块 | 下行合包 | 背压高水位 | 竞速错峰 | 出站总超时 |
|---|---|---|---|---|---|---|---|
| 0 | 均衡（默认） | 网页、视频、直播 | 64 KB | 48 KB | 6 MB | 1 秒 | 6 秒 |
| 1 | 低延迟 | SSH、游戏、远程桌面 | 32 KB | 8 KB | 2 MB | 200 毫秒 | 3 秒 |
| 2 | 高速下载 | 大文件、应用商店 | 256 KB | 256 KB | 10 MB | 1.5 秒 | 12 秒 |
| 3 | 省流 | 弱网、低配设备 | 32 KB | 16 KB | 2 MB | 800 毫秒 | 10 秒 |

低延迟档关闭下行合包等待，收到数据立即发送。全部档位参数在 `src/config.js` 的 `PROFILES` 中，可按自身网络情况调整。

<a name="architecture"></a>
## 架构原理

下面这张图展示了一次请求从进入 Worker 到返回或转发的完整走向：

```mermaid
flowchart TD
    A["访客 / 客户端请求 Worker 域名"] --> B{"请求路径与类型"}
    B -->|"普通网页 / 静态资源"| C["伪装层：SuperBuddy 官网页面"]
    B -->|"/api/v1、/api/v1/status、/health"| D["伪装 API：模型目录 / 平台状态 / 健康检查"]
    B -->|"代理路径 + 普通 HTTP"| E["401 鉴权错误 JSON"]
    B -->|"代理路径 + WebSocket 升级"| F["首包识别：VLESS 或 Trojan"]
    F --> G["解析传输档位 ll 与出站参数 / Path Token"]
    G --> H{"出站方式"}
    H -->|"直连"| I["直连并发建连（失败缓存 30 秒）"]
    H -->|"局部备用"| J["直连 + SOCKS5 / HTTP / proxyip 错峰竞速"]
    H -->|"全局独占"| K["仅全局代理出站"]
    I --> L["双向数据泵：合包、背压、半关闭"]
    J --> L
    K --> L
```

关键机制用大白话解释：

- **出站方式怎么选**：可以把直连理解成自己开车去目的地；`s5` / `h` / `ip` 这类局部备用是「自己开车为主，路走不通时同时叫几辆网约车，哪辆先到用哪辆」；`g5` / `gh` 全局代理则是「全程包车，不自己开车」。局部备用与直连会错峰竞速，谁先建连成功就用谁。
- **协议自动识别**：Trojan 判断前 56 字节是否等于密码的 SHA-224 十六进制摘要且第 56、57 字节为 CRLF；VLESS 判断第 1–16 字节是否等于节点 UUID。两者不会互相误判，因为 Trojan 摘要是 56 个 ASCII 十六进制字符，而 VLESS 首字节只能是 0 或 1。
- **出站竞速与失败缓存**：全局出站独占，不参与竞速；局部备用（SOCKS5、HTTP、proxyip 可多路并存）与直连错峰竞速，任一路先成功即定。直连常态并发 2 路，上一轮整体失败后临时升到 3 路，成功后立即回落。失败目标进入 30 秒缓存，缓存期内优先走备用线路。
- **SOCKS5 分片与尾数据**：SOCKS5 握手与 CONNECT 应答按长度循环读满，支持被 TCP 拆包分次到达；若代理把应答与首批业务数据放在同一个包内，多出来的字节会被保留并回放给客户端，不会丢失。
- **背压与硬断链**：待发数据超过高水位暂停读取，回落到低水位再继续；超过硬水位（有效高水位的 2 倍）直接断开连接，避免单会话耗尽内存。轮询间隔从 4 毫秒起步，每轮乘以 1.5，上限 20 毫秒。
- **半关闭**：支持 TCP 半关闭，SSH 等长连接在一端关闭后不会挂住另一端。
- **伪装层细节**：普通 HTTP 访问呈现完整门面站（10 个页面加 1 个样式文件）；`/api/v1` 返回模型目录 JSON（纯静态数据，无外呼，`updated` 按当前 UTC 日期减 2 天动态生成，缓存 60 秒）；`/api/v1/status` 返回平台运行状态 JSON（按 UTC 小时种子确定性生成指标，`no-store`）；`/health` 返回健康检查 JSON（`service` 为 `superbuddy-api`）。代理路径被普通 HTTP 访问时一律返回 401 错误对象：未带 `Authorization` 头报 `missing_api_key`，带了但不匹配报 `invalid_api_key`，`WWW-Authenticate` 为 `Bearer realm="superbuddy"`；未命中的 `/api/`、`/telemetry/`、`/push/` 端点回 JSON 404（`not_found`）。上述 JSON 接口均带 `X-Robots-Tag: noindex, nofollow` 与 CORS 头。WebSocket 握手指向错误路径、损坏 Token 或非法策略时只返回 404，探测者无法区分「路径错」与「没有服务」。
- **隐私**：全文件没有日志输出，不写 Cloudflare 控制台日志，产物零注释；面板与登录页按产品名展示，伪装站使用虚构企业品牌。

### 平台限制与内存预算

Cloudflare Workers 的硬约束：内存 128 MB/isolate，单个请求并发出站连接上限 6 个，免费版每次请求 10 毫秒 CPU 时间。本项目的内存预算划分（给运行时预留 32 MB）：

| 项目 | 预算 |
|---|---|
| 上行队列总预算 | 48 MB，按当前会话数分摊 |
| 单会话上行队列下限 | 2 MB |
| 下行待发数据总预算 | 48 MB，按当前会话数分摊 |
| 单会话下行高水位下限 | 512 KB |
| 会话数硬上限 | 32，超出直接拒绝新连接 |

单会话使用时按档位原值分配；多会话并发时上下行预算按人数自动收紧。会话上限是安全阀而非主要内存手段，浏览器单用户浏览就可能开出 10–20 条并发连接，设置过低会误杀正常流量。

<a name="structure"></a>
## 仓库结构

```
SuperEdge/
├─ _worker.js            预编译部署产物（每次重新打包都会被覆盖重写）
├─ README.md             项目说明
├─ LICENSE               MIT 许可证
├─ .gitignore            忽略测试临时目录与日志
├─ panel-preview.html    面板静态预览（演示凭据，可直接浏览器打开，不连真实后端）
├─ docs/
│  └─ assets/            README 用的宣传图、界面截图与本地 SVG 徽章
├─ index/                门面站本地预览沙盒（设计稿与模拟服务 serve.mjs，不参与打包）
├─ worker-test/          真实产物本地验收脚本（serve-worker.mjs，不参与打包）
├─ tests/                回归模拟、独立审计与预览生成脚本
│  ├─ sim.mjs            342 项模拟回归
│  ├─ audit.mjs          158 项独立审计与打包器校验
│  └─ gen-preview.mjs    重新生成 panel-preview.html（演示凭据）
├─ src/                  源码（唯一真源）
│  ├─ config.js          配置、四档传输参数、示例凭据、启动期校验
│  ├─ core.js            VLESS / Trojan 协议解析、出站建连与失败缓存
│  ├─ session.js         WebSocket 会话状态机、双向泵、背压与半关闭
│  ├─ panel-render.js    面板页与登录页 HTML 服务端拼装
│  ├─ index.js           唯一入口：路由、鉴权、伪装 API、门面站与面板下发
│  ├─ panel-ui/          面板前端资源（index.html / style.css / main.js）
│  └─ site/              伪装站点静态资源（SuperBuddy 门面站）
└─ build/                本地打包工具
   ├─ bundle.mjs         打包脚本：依赖图、去注释、内嵌资源、随机凭据、语法自检
   ├─ 打包.bat           Windows 双击打包入口
   ├─ credentials.json  最近一次构建的凭据记录（产物实际使用值，请保留）
   └─ 打包工具.md        build 目录完整使用说明
```

部署只需要 `_worker.js`；`src/` 是源码真源，`build/` 是打包工具与凭据记录。`panel-preview.html` 仅用于本地预览界面，使用演示凭据，不能登录真实后端。

<a name="tests"></a>
## 测试与开发

### 本地测试与预览

在项目根目录运行（修改源码后请先重新打包）：

```
node build/bundle.mjs          # 重新打包 _worker.js 并随机生成新凭据
node tests/sim.mjs             # 342 项模拟回归
node tests/audit.mjs           # 158 项独立审计（门面接口、安全、打包器随机性、端到端）
node tests/gen-preview.mjs     # 修改面板 UI 后重新生成 panel-preview.html（演示凭据）
```

本地预览站点与验收真实产物（均不参与打包）：

```
node index/serve.mjs              # 8787：门面站预览沙盒（含 demo 聊天回复 / SSE / 视频任务）
node worker-test/serve-worker.mjs # 8788：直接运行真实 _worker.js（桩接 cloudflare:sockets）
```

`index/serve.mjs` 是模拟沙盒，带 Key 的 POST 会返回演示回复；`worker-test/serve-worker.mjs` 运行的是真实打包产物，代理路径对任何普通 HTTP（包括带 Key 的 POST）一律返回 401，代理隧道只走 WebSocket。注意 `index/` 里的网页是预览用副本，正式门面源码在 `src/site/`。

### 配置文件 `src/config.js`

所有核心参数都集中在 `src/config.js`，打包时会被提升到产物最顶部，修改后重新执行 `node build/bundle.mjs` 即可生效。

| 配置项 | 说明 |
|---|---|
| `APP_VERSION` | 版本号，唯一来源 |
| `CFG.id` / `pass` / `panelKey` / `panelPin` | 源码中仅作示例值，打包时不生效；实际凭据由打包器每次随机生成并写入 `build/credentials.json` |
| `CFG.pathPrefix` | 接入路径列表，默认四条；命中规则为「完全相等」或「前缀 + `/`」，最多 6 条，不能互相嵌套；每段只能含字母数字与 `- . _ ~`，不能有空白、HTML 特殊字符、连续斜杠或结尾斜杠 |
| `CFG.maxED` | Early Data 上限，默认 8192 字节 |
| `CFG.concur` / `concurBurst` | 直连常态并发路数与失败后的临时并发路数 |
| `CFG.failTTL` / `failCacheMax` | 出站失败缓存有效期（默认 30 秒）与条目上限 |
| `PROFILES` / `LL_MAP` | 四档传输参数表与 `ll` 数值映射 |
| `CFG.upBudget` / `upMin` / `dnBudget` / `dnMin` | 上下行内存预算与单会话下限 |
| `CFG.sessionMax` | 会话数硬上限，默认 32 |

配置写错不会静默：`src/config.js` 末尾有启动期校验，UUID 格式、口令长度、路径嵌套、档位取值等不合法会在部署运行后直接抛错，不会留到线上表现为「连不上」。

### 打包规则与源码结构

源码由五个模块组成，依赖方向严格单向：

| 模块 | 职责 | 依赖 |
|---|---|---|
| `src/config.js` | 配置、档位表、启动校验 | 无 |
| `src/core.js` | 协议解析、出站建连与失败缓存 | `config` |
| `src/session.js` | WebSocket 会话状态机、双向泵、背压 | `core`、`config` |
| `src/panel-render.js` | 面板与登录页 HTML 服务端拼装 | `config` |
| `src/index.js` | 唯一入口：路由、鉴权、伪装 API、面板下发 | `session`、`panel-render`、`config` |

- 打包器 `build/bundle.mjs` 沿 `src/index.js` 做依赖图遍历、用内置词法扫描剥离全部注释、把模块包进独立作用域，并把 `src/site/`、`src/panel-ui/` 静态资源分别内嵌为 `__SITE` 与 `__PANEL` 字符串表。
- 每次打包强制随机生成四项凭据并注入产物顶部，同时写入 `build/credentials.json`；源码里的示例值不会进入产物。
- 产物零注释，打包末尾自动执行 `node --check` 语法自检。
- 除每次随机生成的凭据外，构建是确定性的：同一份源码、不同示例凭据得到除凭据外逐字节一致的产物。
- `panel-preview.html` 是用生产渲染函数 `renderPanel()` 搭配演示凭据生成的静态快照，修改 `src/panel-ui/` 下资源后请运行 `node tests/gen-preview.mjs` 重新生成。

<a name="faq"></a>
## 常见问题

**部署后访问首页是 404 或空白？**
先查看 Cloudflare 的部署与运行错误。常见原因是修改了 `src/config.js` 其他配置项后配置非法（例如 `pathPrefix` 含空格或嵌套、档位取值错误），启动期校验会直接抛错。

**面板打不开，只看到 AI 公司官网首页？**
确认网址是 `https://<域名>/?panel=<panelKey>`，暗号必须与当前 `build/credentials.json`（或当前 `_worker.js` 顶部）的 `panelKey` 完全一致。暗号错误时返回伪装站首页而不是登录页，这是有意设计。每次重新打包都会换 `panelKey`，请用最新那份 `build/credentials.json`。

**每次重新打包后旧链接和旧面板入口都不能用了？**
这是预期行为：打包器每次都会随机生成一套全新凭据，旧节点链接、旧面板暗号与旧登录口令立即失效。请用新的 `build/credentials.json` 登录面板并重新生成客户端链接。如果需要长期稳定使用同一套，请保存好已部署的 `_worker.js` 与对应的 `build/credentials.json`，不要反复重新打包。

**改了 `build/credentials.json` 或 `src/config.js` 里的凭据，为什么重新打包没变化？**
`build/credentials.json` 只是输出记录表，下次打包会被覆盖；`src/config.js` 里的四项只是示例值，不参与构建。要换凭据只需重新打包，打包器会自动随机生成。

**忘记凭据了去哪里找？**
看 `build/credentials.json`；如果该文件丢了，可以打开当前 `_worker.js`，文件顶部 `CFG` 配置块里就是已注入的四项凭据；如果本地文件都没了，登录 Cloudflare 看该 Worker 在线代码顶部。

**面板能打开，但节点连不上？**
对照面板生成的链接检查客户端配置：协议、地址、端口、UUID / 密码、TLS、WS 路径、Host 与 SNI 是否一致；确认 `ed` 没有超过服务端上限（默认 8192），路径在 `pathPrefix` 列表内。如果仍连不上，请确认客户端支持 WebSocket + TLS。

**修改协议后需要重新部署吗？**
不需要。服务端同时接受 VLESS 和 Trojan，只需在面板重新生成对应协议的链接即可。

**多人同时使用会被断开吗？**
并发会话超过 32 时会拒绝新连接（握手返回 404）。这是保护内存的硬上限，可以在 `src/config.js` 调整 `sessionMax` 后重新打包。

**支持 XHTTP、gRPC 或 HTTP/2 传输吗？**
当前版本只支持 WebSocket over TLS 传输，其他线路能力不在本仓库范围内。

**二维码服务是谁的？会不会泄露链接？**
面板仅在主动点击「生成二维码」时请求 `https://qr.tgds.eu.org/api/qrcode`，请求内容是当前完整节点链接；不点击不会发起任何外部请求。如果不想使用该服务，直接复制链接或导出配置即可，不影响其他功能。

**为什么没有日志？出了问题怎么排查？**
零日志是隐私设计，不是故障：Worker 不会向 Cloudflare 输出访问日志。排障主要依赖 Cloudflare 自身的部署报错、测试脚本与客户端连接结果。

**需要绑定 KV、D1 或环境变量吗？**
不需要。唯一可选的是 Cloudflare 自定义域名（如果默认 `workers.dev` 域名访问受限）。

**为什么连续打包两次的 `_worker.js` 不完全一样？**
因为每次打包都会随机生成一套新的四项凭据，产物顶部 `CFG` 里的 `id`、`pass`、`panelKey`、`panelPin` 不同。除了这四项凭据以外，两次产物逐字节一致（确定性构建），`tests/audit.mjs` 中有对应断言。

<a name="limits"></a>
## 已知限制

- 默认分享链接中的 SOCKS5 / HTTP 代理账号密码为明文；可在面板开启 Path Token 做混淆隐藏，但它不是强加密，拿到完整 VLESS 链接即可还原。
- 仅支持 WebSocket over TLS，不包含 XHTTP、gRPC 等其他传输方式，也不提供多节点负载均衡或 KV 线路表能力。
- 每次重新打包都会随机生成新凭据，旧凭据无法由源码还原，只能从 `build/credentials.json` 或已部署产物顶部找回。
- 四档传输参数沿用既有可运行配置，未进行系统性网络测速，可按实际线路自行调整。
- 二维码功能依赖 `qr.tgds.eu.org` 可用；接口不可用时仍可复制链接或导出配置文件。
- 线上真实 WS 升级与网络背压仍需部署后用客户端实测，仓库内测试覆盖的是本地模拟层与打包产物逻辑。
- 免费版 Cloudflare Workers 每次请求只有 10 毫秒 CPU 时间，长连接高负载场景建议使用付费方案。

<a name="contribute"></a>
## 参与贡献

欢迎提 Issue 与 Pull Request：

- 仓库地址：<https://github.com/tgds100/SuperEdge>
- 问题反馈：<https://github.com/tgds100/SuperEdge/issues>
- 提交 PR 前请在项目根目录运行 `node build/bundle.mjs`、`node tests/sim.mjs`、`node tests/audit.mjs`，并简要说明改动内容与验证结果。
- 请保持项目的核心约束：运行时零第三方依赖、单文件产物、零日志输出、不引入新的隐私外呼。
- 请勿在提交或 Issue 中粘贴自己的真实 `build/credentials.json` 或线上凭据。

<a name="disclaimer"></a>
## 免责声明与合规提示

- 本项目仅供网络技术学习、研究与个人实验使用，请勿用于任何违反所在地法律法规的用途。
- Cloudflare 的自助服务条款对使用其服务提供 VPN 或类似代理服务有限制，本项目在技术上属于此类应用。内核优化只能减少资源超限风险，无法消除条款层面的风险，请自行评估并承担部署与使用后果。
- 项目不提供任何可用性、安全性或合规性担保，不保证在任意网络环境、任意客户端或任意 Cloudflare 账号下正常工作。
- 请自行妥善保管 `build/credentials.json` 与部署后的 `panelKey` / `panelPin`，不要将个人正式部署所用的新凭据提交到公开仓库或分享给无关人员。
- 门面站中的企业、人物、产品与备案号均为虚构示例，仅用于伪装层展示，不代表任何真实机构。

<a name="license"></a>
## 开源协议

本项目基于 [MIT License](LICENSE) 开源。你可以自由使用、修改、分发与商用，唯一要求是在副本或衍生作品中保留原始版权声明与许可声明。

软件按「现状」提供，不附带任何明示或暗示的担保。

<p align="center">
  <sub>SuperEdge Pro · 懂网络，也懂克制。如果这个项目对你有帮助，欢迎点一个 Star 支持作者。</sub>
</p>

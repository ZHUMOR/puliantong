# 铺链通

**v1.4.0 比赛提交版**　[使用说明](./README-使用说明.md)　[进阶操作](./进阶操作.md)　[商家端](./商家端/README.md)　[更新记录](./CHANGELOG.md)

铺链通帮助小微商户和创客解决三个问题。开店前，按每周提货次数和租金比较铺位。临时缺料时，按规格、数量和自提时限筛选货源。准备拼单时，逐站检查能否按时送达。千舆工作台把授权导入的网格、潮汐和客群画像用于选址初筛。

## 先选一种打开方式

| 目标 | 入口 | 是否需要安装 |
| --- | --- | --- |
| 评委快速体验 | 解压后双击根目录的 **开始体验.html**，选择千舆分析、采购与选址或买卖双方演示 | 比赛包只需浏览器 |
| 直达千舆分析 | 构建后双击 `dist/netlify/index.html`，或打开[本机预载演示](http://127.0.0.1:4190/?demo=qianyu) | 静态页只需浏览器，本机地址需启动主站 |
| 查看源码和静态效果 | 双击 `index.html`，或直接打开 `pulian-public/public/index.html` | 只需浏览器，便携模式 |
| 本机运行完整采购端 | Windows 双击 `启动铺链通.cmd`，或执行 `node server.mjs` | Node.js 24.2 以上，建议 24.x |
| 买卖双方独立联调 | 双击 `商家端/启动商家端-演示.cmd`，或执行 `node 商家端/server.mjs --demo` | Node.js 内置 SQLite |
| 部署给多人体验 | 静态托管用于展示。共享拼单需部署 Worker 并绑定 D1 | 见下方部署步骤 |

**GitHub 下载的源码**可直接用浏览器打开 `index.html`。需要三个独立演示页面时，先运行 `npm run build`。主站源码和商家端服务可以直接启动。项目的本地运行和构建均无须 `npm install`。如 PowerShell 阻止 npm 脚本，改用 `npm.cmd`。

## 本机启动

使用 Git 时执行以下命令。用 ZIP 或比赛包的读者解压后，在包含 `package.json` 的目录打开终端，跳过前两行。

```sh
git clone --branch v1.4.0 https://github.com/ZHUMOR/puliantong.git
cd puliantong
node --version
npm run build
node server.mjs
```

访问 [主站首页](http://127.0.0.1:4190/)、[供应链选址](http://127.0.0.1:4190/#site)、[千舆分析](http://127.0.0.1:4190/#insight) 或 [顺路拼单](http://127.0.0.1:4190/#pool)。保留本机地址和 **4190** 端口，换用其他主机名或端口会进入便携模式。打开后保持终端运行，用 Ctrl+C 停止。

另开一个终端，仍在同一目录执行以下命令。

```sh
node 商家端/server.mjs --demo
```

1. 打开 [商家工作台](http://127.0.0.1:4191/merchant)，用虚构账号 `DEMO1` 和老板口令 `DEMO-OWNER` 登录，店员口令为 `DEMO-STAFF`。
2. 打开 [买方页面](http://127.0.0.1:4191/)，按示例发起询单，在商家窗口回复，在买方窗口确认留货，最后由商家输入四位码核销。
3. 演示库保存在 `商家端/data/demo.db`。省略 `--demo` 会使用单独的 `merchant.db`，不会预置演示账号。主站与独立商家端尚未共用询单或库存。

## 三分钟演示

1. **选址。** 使用通用示例，把恒达紧固件从每周 4 次改为 10 次，观察首选片区移动。加入两个铺位并录入租金，打开空间盈亏账本比较月开支。
2. **千舆。** 进入“千舆分析”，点“加载模拟示例”，试用九格地图、潮汐播放和两种竞争策略。示例全部为合成数据。使用自己的数据时先清空示例，核对提示词后复制到[高德千舆](https://lbsai.amap.com/)执行，再导入获授权的 JSON 或 Excel。地点数量不能证明库存或销量。
3. **找料与拼单。** 用 M3×10 螺丝示例，将需求从 12 颗改成 25 颗，比较优先联系对象。进入临时取送大厅，使用体验示例试填整批尺寸与时限。演示时请勿向共享大厅发布真实订单。

## 配置高德和可选的云端识别

没有密钥也可先体验虚构货源、离线示意图、估算、模拟网格与商家核销。本机联网功能读取系统环境变量或根目录的 `.env`。首次配置可用 PowerShell 执行 `Copy-Item .env.example .env`，macOS 或 Linux 执行 `cp .env.example .env`。如果已有 `.env`，直接编辑原文件。填好后重启服务。

| 变量 | 用途 |
| --- | --- |
| `AMAP_JS_KEY` 与 `AMAP_SECURITY_CODE` | 高德 JS 地图使用的浏览器 Key 和对应安全密钥。需成对配置，安全密钥由服务端代理使用 |
| `AMAP_WEB_KEY` | Web 服务 Key，用于地点查询、去程和路网复核。商家端地点查询也读取此项 |
| `DEEPSEEK_API_KEY` 与 `DEEPSEEK_MODEL` | 可选，仅本机主站的一句话云端解析使用。不填可用本地识别 |
| `PORT` 与 `MERCHANT_PORT` | 主站默认 4190，商家端默认 4191。商家端改端口时在启动进程的环境中设置 |

密钥、数据库和业务报表不要提交到 Git，也不要放进网页目录。采购端便携模式可请求项目原有的公开地图服务，联网搜索、定位或算路可能发送查询词和坐标。离线时使用模拟或估算功能。货源、铺位和导入的千舆数据主要保存在当前页面，刷新前请导出需要保留的结果。

## 千舆分析版与 Netlify

**只看演示**　使用 Node.js 24.2 以上版本运行 `npm run build`，双击 `dist/netlify/index.html`。页面默认选择奶茶店，预载 106 个 500 米模拟网格和三个虚构片区的分时客流。点「查看分时客流」可播放一天的变化，点「用千舆数据选址」可比较综合评分。清空模拟数据后可导入获授权的 JSON 或 Excel。刷新前请保存自己的数据。

| 发布方式 | 操作 | 可用功能 |
| --- | --- | --- |
| 手动上传 | 将构建后的 **`dist/netlify/` 文件夹** 拖入 Netlify 项目页的上传区，确认文件夹下直接包含 `index.html`。仅上传该目录。 | 无需密钥即可展示模拟网格、客流、综合选址和离线示意图。 |
| 连接 GitHub | 在 Netlify 导入仓库，保留项目根目录下的 [netlify.toml](./netlify.toml)。构建命令为 `npm run build`，发布目录为 `dist/netlify`。 | 除静态功能外，可使用随项目构建的地图函数。 |

分享前先检查项目可见性，用无痕窗口打开站点的生产网址。演示数据完全由程序生成，不含本地案例报表。静态页面里的所有内嵌内容都能被访问者读取，请勿将私有报表或密钥写入网页。

**可选在线底图**　连接 GitHub 部署时，在 Netlify 的 Functions 环境变量中配置 `AMAP_JS_KEY` 和 `AMAP_SECURITY_CODE`，重新部署并检查 `/maps/config`。仅浏览器地图 Key 会返回客户端。函数只处理地图配置及允许的 JS API 请求。路网复核、Web 服务和共享订单另见下方 Worker 部署。手动上传不包含函数。

参考 [Netlify 手动部署](https://docs.netlify.com/deploy/create-deploys/)和[函数配置](https://docs.netlify.com/build/functions/configuration/)。

## 部署方式一　普通采购端的静态展示

执行 `npm run build`，将 **`pulian-public/public/` 里面的六个文件**原样上传到静态站点根目录，以 `index.html` 为入口。也可以只分发 `发布单文件/铺链通-单文件演示版.html` 和 `商家端/铺链通-商家端体验版.html`。商家单文件使用浏览器内存库，刷新即重置。静态展示没有跨访客共享订单，未自建地图后端时在线功能依赖原公开服务。

## 部署方式二　Cloudflare Workers 与 D1 共享拼单

此方案发布采购端、地图代理和共享大厅。它不会发布独立商家端。请使用自己的 Cloudflare 账户、新建的数据库和有权限的高德配置。以下命令需要联网和 Wrangler，首次执行 npx 时可能提示安装。

```sh
npm run build
cd pulian-public
npx wrangler login
npx wrangler d1 create puliantong
```

将 `wrangler.example.toml` 复制为 `wrangler.toml`，把 `database_id` 占位符替换为刚创建的数据库 ID。绑定名必须为 `DB`。如 Worker 或数据库重名，修改配置和下方命令中的对应名称。若 CLI 已写入配置，则合并绑定，避免重复声明。

```sh
npx wrangler d1 execute puliantong --local --file=./drizzle/0000_trips.sql
npx wrangler dev
```

在本机预览网址检查首页和拼单大厅，使用 Ctrl+C 停止。首次初始化**新建的远端空库**后再发布。已有库先检查表结构，此初始化脚本不支持重复建表。以下命令会操作你的云端资源。

```sh
npx wrangler d1 execute puliantong --remote --file=./drizzle/0000_trips.sql
npx wrangler deploy
npx wrangler secret put AMAP_JS_KEY
npx wrangler secret put AMAP_SECURITY_CODE
npx wrangler secret put AMAP_WEB_KEY
```

按提示逐项输入配置，不要把密钥写进 TOML。发布后检查部署地址的 `/maps/config` 是否返回 `amapEnabled: true`，再用两个独立浏览器在隔离测试站核验 `/#pool`。后续更新从项目根目录重新执行 `npm run build`，进入 `pulian-public` 后执行 `npx wrangler deploy`，无需重建数据库。Git 推送和打标签本身不执行部署。

部署参考 [Cloudflare D1 入门](https://developers.cloudflare.com/d1/get-started/)、[Workers 密钥管理](https://developers.cloudflare.com/workers/configuration/secrets/)。

## 构建、验证与版本

```sh
npm run build
npm test
```

构建顺序为主站公开资源、Worker、商家端单文件。Worker 入口为 `pulian-public/dist/server/index.js`，由构建脚本嵌入前端并引用两个同目录模块。无需私人托管配置即可构建和测试。自动化接口测试使用隔离数据库和模拟请求，包含网络失败的预期分支。

如需界面回归，安装测试依赖 `npm install --no-save --package-lock=false playwright`。可用本机 Edge、指定 `BROWSER_PATH`，或执行 `npx playwright install chromium`。先启动 4190 主站，在另一终端执行 `npm run test:ui`。

**重新打包。** 在已提交、无改动的 Git 仓库根目录执行 `npm run package`，会重新构建并新建“比赛提交”目录。要指定另一个未占用的目录，运行 `npm run package -- ../比赛提交-v1.4.0`。脚本仅读取版本库跟踪的文件和七个指定构建产物，遇到同名目录即停止。已解压的比赛包不含 Git 历史，可直接使用，无须重复打包。

发布版本使用附注标签。执行 `git describe --tags --always` 核对源码版本，用 `git diff --stat v1.3.0..v1.4.0` 查看变更。要继续开发可切换至 `main` 分支。比赛包可通过 `交付清单.json` 核验提交和文件校验值。

参阅[进阶操作](./进阶操作.md)了解货源字段、补货目标、地图筛选和专项提示词。地图线索需人工确认，测算结果只作辅助，平台不负责承运、司机调度或支付。

# 铺链通｜Agent 接手摘要

**公开版本 v1.3.0  2026-12-27（北京时间）**　[版本记录](./CHANGELOG.md) · [使用说明](./README-使用说明.md)。路径与命令从 Git 仓库根目录 `铺链通/` 开始。若从上级工作区进入，先执行 `Set-Location -LiteralPath '.\铺链通'`。同级的 `铺链通-终端演示/`、压缩包和上级的 `index.html`、`server.mjs` 属于其他交付物。

铺链通帮助小微商户和创客按规格与时限找料、按补货频次比较铺位、按送达时限安排拼单。**主站能做采购决策，独立商家端能演示买卖双方询货和核销。两者尚未接通。** 共享拼单已有独立后端。真实库存、商户履约和商业收益仍待试点验证。

## 先选对运行版本

| 要验证的内容 | 入口 | 数据与限制 |
| --- | --- | --- |
| 主站最新功能、3D 选址、多词搜店 | Node.js 24 下运行 `node server.mjs`，打开 [4190 主站](http://127.0.0.1:4190/#site) | 使用 127.0.0.1 或 localhost 和 4190 端口。换端口或直接打开 HTML 会进入便携模式。主站找料由用户联系和记录回复，拼单为模拟。 |
| 买方询单、商家应答、留货核销 | 另开终端执行 `node .\商家端\server.mjs --demo`，分别打开 [4191 买方](http://127.0.0.1:4191/) 和 [商家工作台](http://127.0.0.1:4191/merchant) | 登录说明见[商家端 README](./商家端/README.md)。演示使用 `商家端/data/demo.db`，省略 `--demo` 会打开试点库 `商家端/data/merchant.db`。 |
| 千舆地图和方案卡 | [分析页](http://127.0.0.1:4190/#insight) | 点击「加载模拟示例」，清空后可导入有权使用的 JSON 或 Excel。 |
| 共享拼单与地图代理 | [公开版 Worker](./pulian-public/worker.mjs) 和 [构建脚本](./pulian-public/build.mjs) | 由 Worker 构建注入 `data-pool="shared"`，以 Cookie 区分访客，临时取送大厅的共享订单写入 D1。走廊集采有独立的演示状态。 |
| 离线演示 | 构建后打开「开始体验.html」 | 支持采购端与双角色商家演示，模拟数据刷新重置。 |

## 按任务找源码

| 任务 | 首读位置 | 关键行为 |
| --- | --- | --- |
| 首页、找料和货源 | [app.js](./app.js) 的 `find`、`checkPickup`、`parseRow`、`useData` 与 [server.mjs](./server.mjs) | 库存超过 30 分钟需复核。高德去程单列，保留原估算排名。导入替换列表，刷新前导出 CSV。 |
| 选址和地图 | `plan`、`requestReview`、`calcRent`，再看 [site-scene.js](./site-scene.js) 与 [site-check.mjs](./pulian-public/site-check.mjs) | 37×37 网格初筛 3 个片区，另加最多 3 个自选铺位。路网最多复核 25 个高频点。3D 弧线表示供货关系。 |
| 附近供应商 | `fetchMarket`、`rankShops`、`showGuestMap` | 本机多词去重，公开版内嵌地图每次查一个关键词。地点线索不证明库存或合作。 |
| 千舆工作台与地图 | `app.js` 中的 `syncQianyuWorkbench`、`normalizeQianyu`、`parseQianyuXlsx`、`mergeQianyu`、`qyGridView`、`qyGridShape`、`qySyncLayerDock`，行业规则在 [prompts.js](./prompts.js) | 数据按店型存于页面内存。分析和选址使用各自的地图实例，共用网格与指标。真实逐格数据不进公开包。 |
| 综合评分与空间盈亏 | `qianyuEvaluatePoint`、`pnlSnapshot`、`qyRentValues`、`renderPnlQianyuCheck` | 租金从 `shortlist` 与 `zoneCosts` 读取。综合评分仅用于初筛，路网接口只接受 `avg/max/cover`。 |
| 拼单 | `app.js` 的 `tripEngine`、`createHall` 与 Worker 的 `/hall/*` | 最多 6 人，先取后送，任一成员超时则拒绝写入。整批体积只算一次，在车峰值随取送顺序变化。 |
| 商家接入 | [api.mjs](./商家端/api.mjs)、[buyer.js](./商家端/buyer.js)、[merchant.js](./商家端/merchant.js)、[商家数据表](./商家端/drizzle/0001_merchants.sql) | 同一询单同时只等一家回复，2 分钟后可由买方转问。留货互斥限于同一询单，核销不会自动扣减商品数量。 |

主站页面和样式在 [index.html](./index.html)、[style.css](./style.css)。修改源文件后再生成 `pulian-public/public/`、`pulian-public/dist/` 和 `发布单文件/`。构建依赖注释与字符串边界，移动函数时同步检查 [build-public.mjs](./build-public.mjs)。商家体验版由 [build-demo.mjs](./商家端/build-demo.mjs) 单独生成。

## 验证和发布状态

使用 Node.js 24.2 以上，在根目录运行 npm run build、npm test。需要浏览器回归时见[README](./README.md)。发布时不得提交 .env、托管配置、商家数据库、私有报告、联系人和测试截图。Git 标签只表示代码版本，不代表已部署。

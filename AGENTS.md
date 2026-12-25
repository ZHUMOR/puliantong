# 铺链通｜Agent 接手摘要

**核对日期为 2026-12-24（北京时间）。** 路径与命令均从本文件所在的 `铺链通/` 开始。若从上级工作区进入，先执行 `Set-Location -LiteralPath '.\铺链通'`。同级的 `铺链通-终端演示/`、压缩包和上级的 `index.html`、`server.mjs` 属于其他交付物。

铺链通帮助小微商户和创客按规格与时限找料、按补货频次比较铺位、按送达时限安排拼单。**主站能做采购决策，独立商家端能演示买卖双方询货和核销。两者尚未接通。** 共享拼单已有独立后端。真实库存、商户履约和商业收益仍待试点验证。

## 先选对运行版本

| 要验证的内容 | 入口 | 数据与限制 |
| --- | --- | --- |
| 主站最新功能、3D 选址、多词搜店 | Node.js 24 下运行 `node server.mjs`，打开 [4190 主站](http://127.0.0.1:4190/#site) | 使用 127.0.0.1 或 localhost 和 4190 端口。换端口或直接打开 HTML 会进入便携模式。主站找料由用户联系和记录回复，拼单为模拟。 |
| 买方询单、商家应答、留货核销 | 另开终端执行 `node .\商家端\server.mjs --demo`，分别打开 [4191 买方](http://127.0.0.1:4191/) 和 [商家工作台](http://127.0.0.1:4191/merchant) | 登录说明见[商家端 README](./商家端/README.md)。演示使用 `商家端/data/demo.db`，省略 `--demo` 会打开试点库 `商家端/data/merchant.db`。 |
| 共享拼单与地图代理 | [公开版 Worker](./pulian-public/worker.mjs) 和 [构建脚本](./pulian-public/build.mjs) | 由 Worker 构建注入 `data-pool="shared"`，以 Cookie 区分访客，订单写入 D1。单开静态目录无法验证共享写入。 |
| 离线演示 | [采购端](./发布单文件/铺链通-单文件演示版.html) · [商家端双角色](./商家端/铺链通-商家端体验版.html) | 采购端在线地图和模拟算路仍依赖公开接口。双角色体验版用页内数据库，刷新重置。天河案例版仅供本地核验。 |

## 按任务找源码

| 任务 | 首读位置 | 关键行为 |
| --- | --- | --- |
| 首页、找料和货源 | [app.js](./app.js) 的 `find`、`checkPickup`、`parseRow`、`useData` 与 [server.mjs](./server.mjs) | 库存超过 30 分钟需复核。高德去程单列，保留原估算排名。导入替换列表，刷新前导出 CSV。 |
| 选址和地图 | `plan`、`requestReview`、`calcRent`，再看 [site-scene.js](./site-scene.js) 与 [site-check.mjs](./pulian-public/site-check.mjs) | 37×37 网格初筛 3 个片区，另加最多 3 个自选铺位。路网最多复核 25 个高频点。3D 弧线表示供货关系。 |
| 附近供应商与千舆 | `fetchMarket`、`rankShops`、`showGuestMap`、[prompts.js](./prompts.js) | 本机多词去重，公开版内嵌地图每次查一个关键词。千舆由用户执行任务后导入汇总。地点线索不证明库存或合作。 |
| 拼单 | `app.js` 的 `tripEngine`、`createHall` 与 Worker 的 `/hall/*` | 最多 6 人，先取后送，任一成员超时则拒绝写入。整批体积只算一次，在车峰值随取送顺序变化。 |
| 商家接入 | [api.mjs](./商家端/api.mjs)、[buyer.js](./商家端/buyer.js)、[merchant.js](./商家端/merchant.js)、[商家数据表](./商家端/drizzle/0001_merchants.sql) | 同一询单同时只等一家回复，2 分钟后可由买方转问。留货互斥限于同一询单，核销不会自动扣减商品数量。 |

主站页面和样式在 [index.html](./index.html)、[style.css](./style.css)。修改源文件后再生成 `pulian-public/public/`、`pulian-public/dist/` 和 `发布单文件/`。构建依赖注释与字符串边界，移动函数时同步检查 [build-public.mjs](./build-public.mjs)。商家体验版由 [build-demo.mjs](./商家端/build-demo.mjs) 单独生成。

## 验证和发布状态

以下命令可直接检查当前工作区，不会重建发布文件。公开版测试会加载已有的 `pulian-public/dist/server/index.js`。改动主站后，先确认生成目录没有要保留的手工修改，再依次运行 `node build-public.mjs` 和 `node .\pulian-public\build.mjs`，成功后复测。详见[开发交接第 6 节](./铺链通-项目与开发交接.md#6-构建测试和发布边界)。

```powershell
node --version
git --no-optional-locks -C .\pulian-public status --short
git -C .\pulian-public rev-parse --short=12 HEAD
node .\pulian-public\test.mjs
if ($LASTEXITCODE -ne 0) { throw "公开版回归失败" }
node .\商家端\test.mjs
if ($LASTEXITCODE -ne 0) { throw "商家端回归失败" }
```

- **本次复核**使用 Node.js v24.22.1。公开版回归通过，含 60 组路线穷举对照。商家端 12/12 通过。两套均用内存 SQLite 和模拟外部响应。断网用例会打印“服务不可达”。本次未重建、运行浏览器回归、访问线上站点或部署。
- **版本快照**仅 `pulian-public/` 是本项目的发布 Git 子仓库。HEAD 为 `c53aa6f6107c`，与 12 月 23 日记录的线上第 5 版一致。6 个文件已修改，`site-check.mjs` 和 `amap-response.mjs` 尚未跟踪。接手时重新查状态并保留已有改动。只克隆该提交会缺少本地增量、完整主站源文件和商家端。
- **发布差异**上次部署记录未包含桌面 3D 和新增的 `/maps/locate`、`/maps/site-check`、`/maps/route`。本地生成了新版单文件也不能据此判断线上接口已更新。构建不会部署。
- **数据范围**主站货源、询货记录、候选铺位和试算金额仅在当前页面。不要把 `.env`、商家数据库、真实联系方式或[天河本地案例](./天河案例核验与补查.md)打入公开包。演示优先使用虚构数据，测试共享写入使用隔离环境。

## 后续工作建议

1. **准备发布时**，核对两个未跟踪模块是否随版本交付，在干净副本完成构建和回归。共享拼单、地图接口、移动端分别验收，记录实际部署版本。
2. **接通商家时**，按[商家端接入清单](./商家端/README.md)处理多份迁移、Worker 路由与静态页面，再将买方交互接入主站 `#find`。用两端复测超时、并发留货与重复核销。
3. **准备试点时**，按[计划书](./文档与资料/铺链通_急需找料与供应链选址项目计划书_V2.0.docx)的拟定目标，邀请 5～10 家商家，测试 20 次需求，记录 5 分钟内有效答复和按时拿对货的次数，目标分别为至少 14 次和 12 次。固定班车、支付与司机调度仍属后续方向。

以上是后续选项，按当前用户任务选取。操作流程见[主站 README](./README.md)，详细规则、构建与历史验收见[开发交接](./铺链通-项目与开发交接.md)，后续设计见[商家端规划](./文档与资料/铺链通-商家端产品规划与实现方案.md)。计划书中的旧启动地址和功能阶段以当前源码及运行说明为准。

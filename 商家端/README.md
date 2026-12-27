# 铺链通商家端

这里实现了[商家端规划 V1.1](../文档与资料/铺链通-商家端产品规划与实现方案.md)中的本机急单流程。买方在 4191 发起询单，商家回复，买方选定一家留货，商家核销。主站 4190 的 `#find` 尚未接入，公开 Worker 也尚未包含这些接口。

[Agent 接手摘要](../AGENTS.md) · [主站说明](../README.md) · [开发交接](../铺链通-项目与开发交接.md)

本页命令均从 `铺链通/商家端/` 执行。从主站根目录进入可运行 `Set-Location -LiteralPath '.\商家端'`。

## 发给别人体验

在项目根目录执行 npm run build 后，用浏览器打开商家端目录下的「铺链通-商家端体验版.html」即可离线体验。买方和商家在同一页，一个人就能走完整单。店铺和库存是虚构的，数据只在当前页面里，刷新即重置，不同人打开的文件互不相通。

改了源码后运行 `node build-demo.mjs` 重新生成，`node test-demo.mjs` 回归（需要 Playwright）。外壳是 `demo.html` 和 `demo-host.js`，网页里的数据库用 `vendor/` 下的 sql.js 1.17.0（MIT）。

## 两个页面联调

使用 Node.js 24，双击 [启动商家端-演示.cmd](./启动商家端-演示.cmd) 或运行 `node server.mjs --demo`。服务只监听本机，默认端口 4191，可用 `MERCHANT_PORT` 调整。按 Ctrl+C 停止。

| 页面 | 地址 |
| --- | --- |
| 商家工作台 | http://127.0.0.1:4191/merchant |
| 买方联调页 | http://127.0.0.1:4191/ |

演示账号有 `DEMO1`、`DEMO2`、`DEMO3`，老板口令 `DEMO-OWNER`，店员口令 `DEMO-STAFF`。商家和货源都是虚构的，存在 `data/demo.db`。

### 复现一次询单

1. 在商家工作台用 `DEMO1` 登录，确认示例恒达紧固件正在接单，物料已上架且有货。演示库保留上次操作，重启服务不会重置已有店铺。
2. 在买方联调页用默认螺丝需求点击“找认证商家”，选择恒达发起询问。商家应在 2 分钟内回复。超时后买方可自行转问，商家连续 3 次未响应会切换为忙碌。
3. 商家选择“有货可留”，填写备货和留货时间，发给买方。若要验证替代规格，点击“部分/替代”，在“部分有货或替代”表单中把规格改为 M3×12。买方需要明确接受差异才能留货。
4. 买方点击“确认留货”，出示 4 位核销码。商家在有效期内输入该码并确认交货。预期商家看到“已交货”，买方看到“交易完成”。过期或重复核销应失败。

**留货范围**　同一询单最多保留一家回复，确认后其他待答和可选回复会取消。当前核销更新询单和回复状态，未按商品数量自动扣库，也未在不同买方之间锁定库存。试点前需确定库存更新方式。

### 试点库与账号管理

不带 `--demo` 启动时使用 `data/merchant.db`。下列命令按用途单独执行，演示无需运行。重置口令会让该商家的现有会话失效。数据库和真实口令不随演示文件分发。

```powershell
node manage.mjs add "店名"     # 生成编号、老板口令和店员口令
node manage.mjs list
node manage.mjs reset 编号     # 重置口令并让所有设备退出
node server.mjs
```

## 接口与状态

| 操作 | 请求 | 验证要点 |
| --- | --- | --- |
| 查找供货商 | `POST /market/verified` | 使用本库的商家与物料记录。在线且有货、确认时间在 30 分钟内才进入 `live` 层。 |
| 发起或转问 | `POST /inquiry/create` | 转问沿用 `inquiryId`，同一询单同时最多一个 `pending`。 |
| 查当前进度 | `GET /inquiry/current`、`GET /inquiry/{询单ID}`、`GET /merchant/inquiries` | 买方与商家分别轮询。相关请求触发 `sweep()`，推进超时、过期和忙碌状态。 |
| 商家回复与核销 | `POST /merchant/inquiries/{回复ID}/reply`、`POST /merchant/inquiries/{回复ID}/verify` | 路径使用 `inquiry_offers.id`。商家列表不返回买方核销码。 |
| 买方确认或取消 | `POST /inquiry/{询单ID}/hold`、`POST /inquiry/{询单ID}/cancel` | 路径使用 `inquiries.id`。留货还需 `offerId` 和当前 `version`，冲突时刷新状态。 |

## 本地验证

| 命令 | 用途与副作用 |
| --- | --- |
| `node test.mjs` | 内存 SQLite、可推进的时钟和模拟通知。2026-12-24 复跑 12/12 通过，覆盖角色、库存时效、转问、并发留货、核销和频控。 |
| `node test-ui.mjs` | 启动临时本机服务，用 Playwright 的独立浏览器上下文验证买卖双方。加 `--shots` 更新截图。 |
| `node build-demo.mjs` | 重写单文件体验版。主站构建不会更新它。 |
| `node test-demo.mjs` | Playwright 断网打开体验版并验证核销。脚本会写入 `截图/` 下的 10～12 号图片。 |

两个浏览器测试需要可解析的 Playwright。优先使用 Edge，也可通过 `BROWSER_PATH` 指定浏览器。此次只复跑接口测试。

## 文件

| 文件 | 作用 |
| --- | --- |
| `api.mjs` | 商家、供货搜索与询单接口。本机服务已调用，公开 Worker 待接入 |
| `core.mjs` | 规格规范化、距离、行业模板 |
| `drizzle/0001_merchants.sql` | 数据表 |
| `store.mjs`、`server.mjs`、`manage.mjs` | 本机数据库、服务和邀请命令 |
| `merchant.*` | 商家工作台 |
| `buyer.*` | 买方联调页，用于验证交互，之后移植到主站 `#find` |
| `test.mjs`、`test-ui.mjs` | 接口与界面回归，后者需要 Playwright |

## 与方案不同的地方

- 文件都放在本目录，没有按方案放到根目录。
- 买方功能先做成独立联调页，没有改 `app.js`。
- 底栏没有“班车”，等第三期有功能时再加。
- 店员口令提前做了，因为方案的测试要求验证角色隔离。子账号管理页仍属第二期。
- 商家看不到买方联系方式，所以没有“一键联系买方”。方案的数据表也没有这个字段。
- 应答链接要求先登录。登录保持 30 天，这样群里其他人拿到链接也不能替店里回复。
- 主按钮用了比方案更深的橙色，原色配白字达不到方案要求的 4.5:1 对比度。

## 还没做

- 公开子仓库的增量归档，以及 `pulian-public/build.mjs`、`pulian-public/test.mjs` 对多份迁移的支持。
- 接入 Worker、D1 迁移和部署。
- 用真实群机器人验证提醒。目前只测过模拟响应。
- 店里实测 20 单，以及中低端安卓机的流畅度。
- 数据注销目前要人工处理。
- 第二期选址协同和第三期固定班车。

## 接入主站与 Worker 的待办

1. **数据库**　[公开版构建](../pulian-public/build.mjs)和[测试](../pulian-public/test.mjs)只处理 `0000_trips.sql`。把 [0001_merchants.sql](./drizzle/0001_merchants.sql) 纳入迁移序列，按文件名顺序加载。隔离验证空库安装和已有拼单库升级，保留 `trip_usage` 与原有订单。
2. **页面和资源**　主站构建会检查六个静态文件的名单。明确商家资源的打包位置，更新相关检查与测试。为 `/merchant` 映射 `merchant.html`，提供 `merchant.js`、`merchant.css` 以及前端导入的 `core.mjs`，为模块设置正确的 JavaScript 类型。
3. **接口**　把 `api.mjs` 和 `core.mjs` 纳入服务端产物。在 [worker.mjs](../pulian-public/worker.mjs) 引入 `isMerchantPath`、`handle`，让 `fetch(req,env,ctx)` 在解析 URL 后分发商家 API，并向 `handle` 传入 `ctx` 供通知使用。`/merchant` 页面与 `/merchant/*` 接口分开处理。
4. **买方入口**　将 [buyer.js](./buyer.js) 的流程接到主站 `#find`。保留主站首页、原有手动询货与离线演示，区分商家维护的库存和高德地点线索。
5. **联调验收**　先用模拟通知验证登录、询单、取消、超时、并发留货和核销，并复测地图与拼单。正式提醒链接使用 `PUBLIC_ORIGIN`。真实群通知、正式库迁移与部署均未执行。

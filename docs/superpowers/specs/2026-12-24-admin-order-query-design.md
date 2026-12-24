# 管理端订单查询设计方案

> 日期：2026-12-24 · 状态：已确认（2026-12-24 逐项确认完毕，尚未实施代码） · 适用范围：后端交易模块、OpenAPI 契约、管理端订单管理页面、产品与接口文档

## 1. 背景与目标

现有后端已提供管理员端全部订单查询接口，支持分页与按下单时间降序，并已联查课程名称和下单用户信息；但前端管理端没有独立页面入口，`项目说明文档.md` §10.3 与 §11.1 均记录了该缺口。

本次目标：为管理员端增加「订单管理」页面，并扩展现有查询接口，使其支持：

1. 课程名称模糊搜索；
2. 用户名（昵称）搜索；
3. 时间下拉（近一周、近15天、近一个月、一个月以上，另提供「全部时间」并默认选中）；
4. 订单状态筛选、订单详情弹窗；
5. 分页；
6. 按下单时间降序返回。

## 2. 现状与约束

| 项 | 现状 |
| --- | --- |
| 后端接口 | `GET /api/v1/admin/orders` 已存在，仅管理员可访问；参数为 `page`、`pageSize`；返回 `{ items, total, page, pageSize }`，`items` 为 `Order` + `user: { id, email, nickname }`；已按 `createdAt desc` 排序，联查 `course.name` 与 `user` |
| 接口契约 | `backend/openapi.yaml` 中 `/admin/orders` 仅声明 `Page`、`items: Order`，未声明 `user` 字段（文档滞后于实现），本次一并补齐 |
| 数据模型 | `Order` 有 `createdAt`、`paidAt`、`status`、`activityType`、`originalCents`、`currentCents`、`discountCents`、`paidCents`；`User` 有 `nickname`、`email`，**没有 `username` 字段** |
| 详情接口 | `GET /api/v1/orders/:id` 有归属校验（仅本人可访问），管理员访问会被 403，不能复用 |
| 前端路由与侧栏 | 管理端侧栏与路由均为 8 项，无订单入口；路由守卫统一限制 `roles: ['admin']` |
| 前端可复用件 | `AppTable`（分页/加载/空态/错误重试）、`PageHeader`、`usePagination`、`StatusTag`（已含 `order` 域）、`formatShanghai`、`formatCents`；管理端筛选页已有「PageHeader + 筛选控件 + AppTable」的统一范式 |
| 时间口径先例 | 工作台趋势按 `Asia/Shanghai` 自然日切分（`toShanghaiISO` + `YYYY-MM-DDT00:00:00+08:00`），界面按上海时区展示 |
| 注释与契约约束 | 非测试代码每个函数与变量需中文注释；契约先改文档与 `openapi.yaml`，再后端实现，再 `npm run gen:api` 生成前端类型，CI 校验无漂移 |

## 3. 需求对照表（现状 → 方案）

| 需求项 | 现状 | 方案 | 主要改动位置 |
| --- | --- | --- | --- |
| 课程名称模糊搜索 | 无筛选 | 新增 `courseName` 查询参数，服务端对课程名称做包含匹配（忽略大小写、首尾去空格） | 后端 DTO/Service、OpenAPI、前端筛选区与 API |
| 用户名搜索 | 无筛选 | 新增 `username` 查询参数，仅对 `user.nickname` 做包含匹配（已确认） | 后端 DTO/Service、OpenAPI、前端筛选区与 API |
| 时间下拉 | 无筛选 | 新增 `timeRange` 查询参数，服务端按上海时区自然日窗口计算，统一按 `createdAt`（下单时间）比较 | 后端 DTO/Service、OpenAPI、前端下拉 |
| 订单状态筛选 | 无筛选 | 新增 `status` 单选下拉（全部状态 / 待支付 / 已支付 / 已退款 / 已取消），默认全部 | 后端 DTO/Service、OpenAPI、前端筛选区与 API |
| 订单详情弹窗 | 无 | 新增管理员详情接口 `GET /api/v1/admin/orders/:id`，点击订单号打开弹窗展示完整业务字段 | 后端 Controller/Service、OpenAPI、前端弹窗与 API |
| 分页 | 已支持 `page`/`pageSize` | 沿用；筛选条件变化重置到第 1 页，分页切换保留筛选条件 | 前端页面与 API |
| 按时间降序 | 已按 `createdAt desc` | 沿用并按 `id desc` 稳定同毫秒次序，与时间筛选字段 `createdAt` 一致 | 后端 `orderBy` |

### 角色权限表（按模块）

| 模块 | 游客 | 普通用户 | 管理员 |
| --- | --- | --- | --- |
| 订单管理页面（管理端侧栏入口） | 不可进入 | 不可进入 | 可进入 |
| 订单列表查询接口（含课程名、昵称、状态、时间筛选与分页） | 401 | 403 | 可查询全部订单 |
| 订单详情接口（管理员端） | 401 | 403 | 可查看全部订单详情 |
| 用户端购买记录与订单详情（不受本次改动影响） | 不可进入 | 仅本人 | 不可进入 |

## 4. 关键决策（已确认）

| 编号 | 决策点 | 确认结论 | 说明 |
| --- | --- | --- | --- |
| D1 | 「用户名」匹配字段 | 仅匹配昵称 `user.nickname` | 不查邮箱；与后台「用户名」口语对应 |
| D2 | 时间筛选字段 | 下单时间 `createdAt`（统一） | 所有时间档直接比较 `createdAt`，`paidAt` 不参与筛选，无回退逻辑 |
| D3 | 时间窗口口径 | 上海时区自然日滚动窗口，与工作台趋势一致 | 近一周 = 今天及前 6 天（7 个自然日）；近15天 = 15 个自然日；近一个月 = 30 个自然日；均从今天 00:00+08:00 起 |
| D4 | 「一个月以上」含义 | 仅查早于近 30 个自然日窗口起点的历史订单 | 与前三档互斥且连续，不重叠、不漏本月订单 |
| D5 | 时间选项与默认 | 5 项：全部时间 / 近一周 / 近15天 / 近一个月 / 一个月以上；默认「全部时间」 | 首屏对齐现有接口行为，显示所有订单 |
| D6 | 时间窗口计算位置 | 服务端计算，前端只传枚举值 | 避免客户端时钟与时区差异；口径唯一、契约简单 |
| D7 | 搜索条件组合 | 课程名、昵称、状态、时间四者为「且」（AND） | 逐步收窄结果 |
| D8 | 模糊匹配大小写 | 忽略大小写、首尾去空格；空白视为不过滤 | 昵称可能含英文 |
| D9 | 搜索触发方式 | 显式「查询」「重置」按钮，输入框支持回车查询 | 与现有管理端筛选交互一致 |
| D10 | 状态筛选 | 单选下拉，默认「全部状态」 | 选项对应 `pending` / `paid` / `refunded` / `cancelled` |
| D11 | 订单详情 | 点击订单号打开弹窗；新增 `GET /admin/orders/:id` 拉取最新数据 | 不复用有归属校验的 `/orders/:id` |
| D12 | 弹窗展示内容 | 业务字段全展示：订单号、课程名、用户昵称与邮箱、购买方式、原价/当前价/优惠/实付、状态、下单时间、支付时间 | 不展示内部 ID 字段 |
| D13 | 侧栏入口 | 「课程管理」之后，文案「订单管理」，路径 `/admin/orders` | 侧栏由 8 项增至 9 项 |
| D14 | 列表排序 | `createdAt desc`，`id desc` 兜底 | 不随筛选字段改变 |
| D15 | 每页条数 | 默认 20，可选 10/20/50/100，最大 100 | 与现有 `PageQuery` 和 `AppTable` 一致 |

## 5. 后端设计

### 5.1 查询参数与条件

在 `backend/src/trade/order/` 新增管理端订单查询 DTO（继承 `PageQuery`），使用 `class-validator` 白名单校验：

| 参数 | 类型 | 约束 | 说明 |
| --- | --- | --- | --- |
| `page` | number | 整数 ≥1，默认 1 | 继承 `PageQuery` |
| `pageSize` | number | 整数 1–100，默认 20 | 继承 `PageQuery` |
| `courseName` | string | 可选，去空格后长度 ≤40 | 课程名称模糊匹配 |
| `username` | string | 可选，去空格后长度 ≤50 | 仅匹配 `user.nickname` |
| `status` | enum | 可选，`pending` / `paid` / `refunded` / `cancelled` | 订单状态精确匹配 |
| `timeRange` | enum | `all` / `week` / `last15days` / `month` / `olderThanMonth`，默认 `all` | 时间窗口枚举 |

查询条件构造（各条件为 AND，时间窗口上界为「明天 00:00+08:00」开区间，避免漏掉当日订单）：

- `courseName` 非空：`course: { name: { contains: courseName, mode: 'insensitive' } }`；
- `username` 非空：`user: { nickname: { contains: username, mode: 'insensitive' } }`；
- `status` 非空：`status: { equals: status }`；
- `timeRange` 按上海自然日窗口换算为 UTC 瞬时 `start` / `end`，直接比较 `createdAt`：
  - 滚动窗口档（`week` / `last15days` / `month`）：`createdAt: { gte: start, lt: end }`；
  - `olderThanMonth`（早于近 30 天窗口起点，`end` 不设置）：`createdAt: { lt: start }`；
  - `all`：不加时间条件；
- `findMany` 与 `count` 共用同一 `where`，保证 `total` 与当前筛选一致；
- `orderBy: [{ createdAt: 'desc' }, { id: 'desc' }]`。

时间窗口计算集中在独立纯函数，输入 `now: Date` 与 `timeRange`，输出 `{ start?: Date, end?: Date }`。

### 5.2 管理员订单详情接口

`OrderAdminController` 新增 `GET /admin/orders/:id`（`@Roles('admin')`）：

- 调用 `OrderService.getAdminOrderById(id)`，联查 `course.name` 与 `user: { id, email, nickname }`，返回 `AdminOrderView`；
- 订单不存在返回 404；不改动 `/orders/:id` 的本人归属校验；
- 复用 `toOrderView` 保证字段与列表项一致。

### 5.3 OpenAPI 契约

`backend/openapi.yaml`：

- `GET /admin/orders` 增加 `courseName`、`username`、`status`、`timeRange` 四个可选 query 参数，`status` / `timeRange` 为枚举；
- 新增 `AdminOrder` schema：`allOf` 组合 `Order` 与 `user: { id, email, nickname }`；
- `/admin/orders` 响应说明由 `data: Page（items: Order）` 更正为 `data: Page（items: AdminOrder）`（补齐既有契约漂移）；
- 新增 `GET /admin/orders/{id}`：管理员权限，响应 `AdminOrder`，含 401 / 403 / 404。

前端随后执行 `npm run gen:api` 重新生成 `src/api/schema.d.ts`，在 `src/api/types.ts` 导出 `AdminOrder`，CI 校验生成物无差异。

### 5.4 文档同步

- `项目说明文档.md`：§5.4 侧栏 8→9 项；§6 新增「订单管理（管理端）」小节（含筛选规则、详情与口径）；§8.3 管理端说明补充；§10.3 与 §11.1 移除「无订单页面入口」的边界记录。
- `backend/接口设计文档.md`：§7.5 更新 `/api/v1/admin/orders` 及新增 `/api/v1/admin/orders/:id`。
- `frontend/前端设计框架.md`：管理端页面规格补充订单管理页面、筛选控件与详情弹窗。

## 6. 前端设计

### 6.1 路由与导航

- `frontend/src/app/router.tsx` 在 `/admin/courses/:id` 之后新增 `/admin/orders`：`layout: 'admin'`、`requiresAuth: true`、`roles: ['admin']`，懒加载 `@/features/admin/orders/AdminOrdersPage`。
- `frontend/src/app/navigation.ts` 的 `ADMIN_NAV_ITEMS` 在「课程管理」之后新增 `{ path: '/admin/orders', label: '订单管理' }`；`getAdminSelectedKey` 最长前缀匹配逻辑无需改动。
- 同步更新导航相关单测与 E2E 中的侧栏项数量断言（如有）。

### 6.2 页面与交互

新增 `frontend/src/features/admin/orders/AdminOrdersPage.tsx`：

- 标题：`订单管理`；
- 筛选区：课程名称输入框、用户名输入框、订单状态下拉（全部状态 / 待支付 / 已支付 / 已退款 / 已取消）、时间下拉（全部时间 / 近一周 / 近15天 / 近一个月 / 一个月以上）、「查询」按钮、「重置」按钮；
- 点击「查询」或输入框回车时，重置到第 1 页并触发请求；点击「重置」时清空四个条件并回到第 1 页；
- 表格使用 `AppTable`：服务端分页与 `createdAt` 降序，切换页码/页大小时保留当前筛选条件；
- 列定义复用 `StatusTag domain="order"`、`formatShanghai`、`formatCents`；用户名列主行显示昵称，副行显示邮箱；购买方式显示「普通购买 / 拼团 / 秒杀」；
- 订单号渲染为可点击链接，点击后按订单 id 调用管理员详情接口并打开详情弹窗（展示 D12 所列业务字段，含空值兜底「—」与加载/重试态）。

### 6.3 API 与缓存

- 新增 `frontend/src/api/admin/orders.ts`：
  - `listAdminOrders(query: AdminOrdersQuery, page: number, pageSize: number): Promise<PageResult<AdminOrder>>`，请求 `/admin/orders`；
  - `getAdminOrder(id: number): Promise<AdminOrder>`，请求 `/admin/orders/:id`；
- `frontend/src/api/query-keys.ts` 新增 `adminOrders: (params: string) => ['admin', 'orders', params]`（参数串包含筛选条件与分页）与 `adminOrder: (id: number) => ['admin', 'orders', 'detail', id]`；
- 页面仅通过 `src/api/admin/orders.ts` 发请求，不散落请求字段。

## 7. 测试与验收

| 层 | 覆盖内容 |
| --- | --- |
| 后端单元 | 时间窗口纯函数（各档边界、上海日界、月度切换）、筛选条件构造 |
| 后端集成 | 课程名模糊匹配、昵称匹配、状态筛选、时间四档、组合筛选、分页与 `createdAt` 降序、管理员详情接口 200/404、普通用户 403 / 游客 401 |
| 前端单元/组件 | 筛选参数传递、查询/重置、分页保留条件、表格列渲染、详情弹窗打开与数据展示 |
| E2E | 管理员登录 → 侧栏「订单管理」→ 按条件筛选 → 翻页 → 点击订单号打开详情弹窗 → 降序核对 |
| 人工验收 | 本地真实数据下核对筛选口径、空态、错误重试与默认展示 |

**实测记录（2026-12-24 20:36 更新，含首轮 CI 反馈修复）**：

- `npm run gen:api` 已执行，`src/api/schema.d.ts` 已更新（包含 `/admin/orders`、`/admin/orders/{id}`、`AdminOrder` 与工作台今日/趋势口径描述）。
- 后端：全量单测 `jest --config jest.config.js --runInBand` 80 suites / 701 tests 通过；集成测试 `test/integration/admin-orders.spec.ts` 6/6、`test/integration/dashboard.spec.ts` 3/3 通过（本机 PostgreSQL + Redis）；`tsc --noEmit -p tsconfig.json` 通过。`npm run build` 因 safe-delete 清空 `dist` 超时失败（环境限制，非代码错误），改用 `node ./node_modules/typescript/bin/tsc -p tsconfig.json` 更新 `dist`。本机 ESLint 全量受 Windows CRLF 误报影响，改用 `tr -d '\r'` 转 LF 后经 `eslint --stdin` 校验全部改动文件通过。
- 前端：`npm run lint`（0 errors，5 条既有 fast-refresh warning）、`npm run typecheck` 通过；`tests/admin/orders-admin.test.tsx` 3/3、工作台 3 个测试文件 6/6、`tests/app/navigation.test.ts` 4/4 通过。
- **首轮推送后 CI 失败及已修复项**：后端 `npm run lint` 报 `src/trade/order/order.service.spec.ts` 与 `test/integration/admin-orders.spec.ts` 两处 Prettier 换行问题，已按 Prettier 要求格式化并复跑 `order.service.spec.ts` 35/35；前端 `npm test` 报 `tests/admin/orders-admin.test.tsx` 3 处测试查询问题——antd Select 用 `getByLabelText` 匹配重复改为 `getByRole('combobox')` + `fireEvent.mouseDown`、两汉字按钮名带空格改为正则 `/查\s*询/` 与 `/重\s*置/`、详情字段用 `within(dialog)` 避开表头同名文本，修复后该文件 3/3 通过。
- **未跑出结论**：本机前端全量 `npm test` 因 jsdom 并发下多处 20s 超时中止（与本次改动无关）；前端 `npm run build` 与 E2E 未在本机跑，以修复后重新触发的 CI 实测为准。
- **复推后 CI 全部通过（commit `01d963c`，2026-12-24 20:43）**：后端 `lint / build / unit / integration`、前端 `ci`（gen:api 校验 + lint + typecheck + npm test + build）、`playwright (chromium)`、`migrate deploy` 4 项均 success。

## 8. 你漏了这项（已逐项确认）

| # | 遗漏/歧义项 | 原推荐默认 | 你的决定 |
| --- | --- | --- | --- |
| 1 | 「用户名」具体指昵称、邮箱，还是两者都匹配？ | 昵称与邮箱任一包含匹配 | **仅匹配昵称**（已确认，偏离推荐） |
| 2 | 时间筛选按「下单时间」还是「支付时间」？ | 下单时间 `createdAt` | **下单时间 `createdAt`**（已确认；2026-12-24 修订：原先选 `paidAt` + 未支付回退 `createdAt`，现全档统一直接比较 `createdAt`，不再涉及未支付回退） |
| 2b | 衍生：列表「按时间降序」按哪个字段排？ | 按 `paidAt` 降序 | **保持 `createdAt` 降序**（已确认，与时间筛选字段一致） |
| 3 | 「一个月以上」= 仅查一个月以前的历史订单，还是「全部时间」？ | 仅查近 30 天以前 | **仅查一个月以前的历史订单**（已确认） |
| 4 | 是否额外提供「全部时间」选项及默认选中？ | 提供且默认选中 | **提供「全部时间」且默认选中**（已确认） |
| 5 | 「近一个月」按 30 个自然日还是自然月历月？ | 近 30 个自然日 | 先选「最近一个完整自然月」，因与第 3 项产生重叠/空档，经衍生 C 确认**改回近 30 个自然日** |
| 6 | 时间窗口按上海自然日滚动，还是精确 24 小时滚动？ | 上海自然日滚动 | **上海自然日滚动**（已确认） |
| 7 | 搜索是输入即搜（防抖）还是点击「查询」按钮？ | 「查询」+「重置」按钮 | **「查询」+「重置」按钮**（已确认） |
| 8 | 课程名与用户名两个搜索框同时输入时是「且」还是「或」？ | 「且」 | **「且」AND**（已确认） |
| 9 | 列表是否只需查询，还是要订单详情弹窗、状态筛选、导出？ | 仅查询 + 三项筛选 + 分页 | **额外增加订单状态筛选与订单详情弹窗**（已确认，偏离推荐） |
| 9a | 衍生：状态筛选交互？ | 单选下拉默认全部 | **单选下拉，默认「全部状态」**（已确认） |
| 9b | 衍生：详情弹窗数据来源？ | 直接用列表行数据 | **新增管理员详情接口**（已确认，偏离推荐） |
| 9c | 衍生：详情弹窗展示内容？ | 业务字段全展示 | **业务字段全展示**（已确认） |
| 10 | 侧栏新增入口的位置与文案？ | 「优惠券」后、「屏蔽词」前，文案「订单查询」 | **「课程管理」后，文案「订单管理」**（已确认，偏离推荐） |

## 9. 实施步骤清单（已实施，校验待 CI）

- [x] 按最终确认口径修订本设计文档第 4、8 节，状态改为「已确认」
- [x] 更新 `backend/openapi.yaml`（查询参数、`AdminOrder` schema 与管理员详情接口）
- [x] 后端实现查询 DTO、时间窗口计算、`listAllOrders` 条件/排序与 `getAdminOrderById`，补单元与集成测试
- [x] 前端执行 `npm run gen:api` 并导出 `AdminOrder`
- [x] 前端实现 API 封装、查询键、路由、侧栏、订单管理页面与详情弹窗，补组件单测
- [x] 同步 `项目说明文档.md`、`backend/接口设计文档.md`、`frontend/前端设计框架.md`
- [x] 运行 lint、typecheck、单元/集成测试、构建与 E2E，记录实测结果（本机相关测试通过；首轮 CI 暴露的 2 处后端 Prettier 格式与 3 处前端测试查询问题修复后，commit `01d963c` 的 4 项 CI 全部 success）

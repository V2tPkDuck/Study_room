# AI 纠错案例

> 说明：以下记录 AI 辅助产出被人工发现并修正的过程。AI 提供候选方案，结论由人确认、代码由人修改、测试由人执行；记录保留“错在哪、怎么发现、怎么修、如何回归”，供答辩与过程审查使用。

## 案例 1：路由拆分的“顺手优化”违反“只搬不改”

**背景**：垂直切片重构要求路由层只搬位置、不改行为。AI 辅助生成的 `m1-s2-routes` 版本在拆分 `BookingApi`、`FeedbackApi`、`ResourceApi` 时，顺带做了几处“优化”。

**AI 版本做了什么**：

- 把返回类型从 `Object` 收紧为 `Map<String,Object>` / `List<Map<String,Object>>`；
- 把方法名 `mine`、`all` 改成 `myReservations`、`adminReservations`；
- 给每个方法加 Javadoc，调整方法顺序；
- 把 `java.time.*` 改成精确导入。

**问题**：这些改动不一定改变响应，但违反了“只搬不改”的红线；方法名和返回类型是对外契约的一部分，审查人无法用“行为不变”解释；一旦快照覆盖不到，就会留下不可见的契约变化。

**人工处理**：组长按红线重做路由拆分，保留原返回类型、方法名、注释、方法顺序和 `import`；每拆一步跑 `mvn -B -ntp test` 与 62 份快照，确认零漂移后再进入下一步。

**结果**：PR #2 合并；62 份快照逐字段一致；`RouteSnapshotTest` 无 `*.actual.json`。

**证据**：`tasks/TASK-01-S2-手动作业单.md` §7.1 的对照表；`RouteSnapshotTest`；`evidence/2026-12-02-main-cdfb5d5-plus10/TEST-studyroom.RouteSnapshotTest.xml`。

## 案例 2：前端单体文件与后端按域分包不对称

**背景**：S0 阶段冻结的 AI 生成原型把前端写成 1411 行 `app.js`，四个业务域共用一套事件分发；后端已经按 `booking`、`credit`、`feedback`、`resource` 分包，前端仍是单体。

**问题**：

- 四个人改同一个 `app.js`，冲突集中在一个文件；
- 页面动作靠一个大的事件 `switch`，新增动作容易改错分支；
- `SecurityConfig` 只放行 `/app.js`，拆成多个脚本后如果不改白名单，浏览器会拿到 401；
- 与后端“按域负责”的分工不对称，答辩时无法说明每个域的前端边界。

**人工处理**：拆成 `core.js`（登录、API 封装、路由、弹窗、导航、动作注册表）+ `booking.js`、`credit.js`、`feedback.js`、`resource.js` 四个域模块；每个域用 `registerActions()` 注册自己的动作，`index.html` 按 `core → booking → credit → feedback → resource` 顺序加载；`SecurityConfig` 放行 5 个脚本；`styles.css` 同步深色视觉。

**结果**：PR #23 合并；5 个脚本加载正常；接口与快照不变；CI 108 条通过。

**证据**：PR #23；`server/resources/static/core.js`、`booking.js`、`credit.js`、`feedback.js`、`resource.js`；`SecurityConfig` 静态资源白名单；`设计报告.md` 附录 A 的 C-01 关闭记录。

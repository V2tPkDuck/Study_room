# 智慧自习室预约与管理系统（课程 Demo）

小组 26：崔乐天、排祖拉、赵晗琪、鄢凌霄  
版本：2.0（2026-12-02）  
代码基线：`main` `cdfb5d5` + 2026-12-02 补测 10 条，全量 120 条用例  
需求基线：《需求分析报告 v1.2》《A 需求分析质量验证报告 v1.1》（V-01）

> **审阅入口：`docx/基线索引.md`。** 所有需要审阅的文档都在 `docx/`；源码在 `server/`；测试证据在 `docx/evidence/`。

---

## 一、五份交付物

| 交付物 | 位置 | 说明 |
| --- | --- | --- |
| 系统代码 | `server/` | Java 17 + Spring Boot 3.5.16 + H2；`mvn -B -ntp test` 120 条全绿 |
| 系统说明 | [docx/系统说明.md](docx/系统说明.md) | 运行、范围、架构、规则、测试与演示 |
| 测试脚本 | `server/test/studyroom/` + `.github/workflows/ci.yml` | 4 个测试类 + 62 份快照；CI 在 PR/main 上执行 |
| 测试文档 | [docx/智慧自习室预约与管理系统测试报告.md](docx/智慧自习室预约与管理系统测试报告.md)、[docx/测试用例表.md](docx/测试用例表.md) | 120 条执行记录；30 条关键 TC 与确认人 |
| 设计报告 | [docx/设计报告.md](docx/设计报告.md) | 架构、数据、状态机、模块、接口概览、需求追踪 |

---

## 二、快速开始（从源码复现）

### 1. 环境

| 项目    | 要求                               |
| ----- | -------------------------------- |
| JDK   | 17 或以上（CI 使用 Temurin 17；本地实测 21） |
| Maven | 3.9.x                            |
| 数据库   | H2 2.x 内嵌，无需安装                   |
| 端口    | 源码启动 8080；启动脚本 8081              |

不需要 Node.js、npm、MySQL 或 Docker。

### 2. 启动

```bat
cd /d <仓库路径>\server
mvn -B -ntp spring-boot:run
```

源码启动默认打开 `http://localhost:8080`。也可以双击项目根目录的 `启动系统.cmd`（需先把 jar 放进 `app/`，见第 4 节），脚本默认在 `http://localhost:8081` 打开。首次启动会创建 `data/studyroom-demo.mv.db`，初始化 3 个自习室、72 个座位和演示账号。

### 3. 演示账号

| 角色  | 账号         | 密码            |
| --- | ---------- | ------------- |
| 管理员 | `admin`    | `Admin123!`   |
| 学生  | `student`  | `Student123!` |
| 学生  | `student2` | `Student123!` |

学生账号由管理员在“用户与黑名单”中创建；学生自助注册不在本期范围。

### 4. 直接运行发布包（推荐）

发布包在 GitHub Release：<https://github.com/V2tPkDuck/Study_room/releases/tag/finale>

1. 下载 `study-room.jar`：<https://github.com/V2tPkDuck/Study_room/releases/download/finale/study-room.jar>
2. 把 jar 放进项目的 `app/` 目录（没有 `app/` 就新建一个），最终路径为 `study-room/app/study-room.jar`。
3. 双击项目根目录的 `启动系统.cmd`；或在项目根目录执行：

   ```bat
   java -jar app\study-room.jar
   ```

4. 浏览器打开 `http://localhost:8081`（`启动系统.cmd` 默认端口）；直接 `java -jar` 时默认是 `http://localhost:8080`。

只需要 JDK 17 或以上，不需要 Maven、MySQL、Node.js 或 Docker。首次启动会创建 `data/studyroom-demo.mv.db`（3 个自习室、72 个座位、演示账号），删除 `data/` 即可重置。

> 如果下载的是 Release 页的 `Source code (zip)`，解压后同样把 `study-room.jar` 放进 `app/` 即可，不需要重新编译。

### 5. 从源码打包（可选）

需要自己构建 jar 时：

```bat
cd /d <仓库路径>\server
mvn -B -ntp -DskipTests package
copy target\study-room.jar ..\app\
cd ..
启动系统.cmd
```

### 6. 复跑测试

```bat
cd /d <仓库路径>\server
mvn -B -ntp test
```

预期：

```text
Tests run: 120, Failures: 0, Errors: 0, Skipped: 0
BUILD SUCCESS
```

原始输出见 `docx/evidence/2026-12-02-main-cdfb5d5-plus10/`，用例明细见 `docx/测试用例表.md`。

---

## 三、目录结构

```text
study-room/
├─ 启动系统.cmd                 # 双击启动（需 app/ 下已有 jar）
├─ app/study-room.jar           # 构建产物，仓库不提交
├─ docx/                        # 全部审阅文档
│  ├─ 基线索引.md               # 审阅入口
│  ├─ 系统说明.md
│  ├─ 设计报告.md
│  ├─ 接口与关键设计说明书.md
│  ├─ 架构确认与决策记录.md
│  ├─ 分阶段实现与测试计划.md
│  ├─ 智慧自习室预约与管理系统测试报告.md
│  ├─ 测试用例表.md
│  ├─ 过程记录.md
│  ├─ 核对清单.md
│  ├─ 任务卡.md
│  ├─ 需求分析报告v1.2.pdf
│  ├─ media/                    # 设计报告插图
│  └─ evidence/                 # Surefire 输出、截图、AI 纠错案例
├─ server/
│  ├─ pom.xml
│  ├─ resources/                # application.yml、schema.sql、static/
│  ├─ src/studyroom/            # platform / booking / credit / feedback / resource / audit
│  └─ test/studyroom/           # 4 个测试类 + 62 份快照
├─ README.md
└─ CONTRIBUTING.md
```

- 源码包名是短名 `studyroom`，不是 `edu/campus/study`。
- 后端按 `booking`、`credit`、`feedback`、`resource`、`audit`、`platform` 六个包组织；前端是 `core.js` + 四个域脚本。
- 测试类：`WorkflowIntegrationTest`、`FeedbackRegressionIntegrationTest`、`RequestValidationTest`、`RouteSnapshotTest`。

---

## 四、文档地图

| 文档 | 用途 |
| --- | --- |
| `docx/基线索引.md` | 材料包入口：资产、版本、确认人、Q/ADR 结论 |
| `docx/系统说明.md` | 运行、范围、架构、规则、测试与演示 |
| `docx/设计报告.md` | 架构、数据、状态机、模块、接口概览、需求追踪 |
| `docx/接口与关键设计说明书.md` | 44 个接口的契约与关键写接口详述 |
| `docx/架构确认与决策记录.md` | Q-01～Q-13、ADR-01～07、签字与日期 |
| `docx/分阶段实现与测试计划.md` | S0～S4、S8、S9 阶段、风险与退出条件 |
| `docx/智慧自习室预约与管理系统测试报告.md` | 120 条用例的执行记录与证据 |
| `docx/测试用例表.md` | 30 条关键 TC 的场景、预期、确认人与证据 |
| `docx/过程记录.md` | 交叉审查（模板 H）与 M4 验收（模板 I） |
| `docx/核对清单.md` | 答辩前手工核对步骤 |
| `docx/任务卡.md` | 已执行任务的模板 G 记录 |
| `docx/需求分析报告v1.2.pdf` | 需求基线（FR/BR/QR） |

---

## 五、已实现范围

- 学生：登录、自习室/座位查询、预约/取消、签到/签退、我的预约/违约、投诉、评价。
- 管理员：自习室/座位维护、实时座位、预约管理、待核查、违约/黑名单、用户管理、投诉/评价处理、统计图表（10 秒刷新）、审计。
- 规则：可提前 7 个日期；单次 15 分钟～4 小时；07:00—23:00；签到窗口 15/15 分钟；签退截至 `end_at`；每人 3 条待使用预约；2 次有效违约自动黑名单 7 天；30 秒巡检。
- 未签到按 V-01 先转 `PENDING`（待核查），管理员确认后才记违约。

范围外：智能门禁/座位传感器、校园统一身份认证、独立移动端、短信/邮件通知、在线支付、跨校区多租户、管理员代操作、CSV 导出、学生自助注册、多管理员分区。详见 `docx/系统说明.md` §8。

---

## 六、常见问题

| 现象 | 处理 |
| --- | --- |
| 8080 被占用 | 用 `启动系统.cmd 8081`，或设置 `SERVER_PORT=8081` 后重启 |
| `mvn` 找不到 | 安装 Maven 3.9+，或在 IDEA 的 Maven 面板执行 |
| 双击启动提示缺少 jar | 先按“打包版”生成 `app/study-room.jar`，或使用课程交付压缩包中的 `app/` |
| 登录失败 | 确认首次启动已初始化账号；删除 `data/` 后重启可重置 |
| 页面 401/403 | 会话过期或角色不符；重新登录；学生不能访问 `/api/admin/**` |
| 修改代码后页面没变 | 重启服务；前端按 `Ctrl+F5` 强制刷新 |
| 测试数据污染 | 测试使用 H2 内存库，不影响 `data/`；手工演示数据可删 `data/` 重置 |

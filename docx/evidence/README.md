# 证据索引

> 本目录保存测试执行、界面截图与 AI 纠错记录，供《智慧自习室预约与管理系统测试报告.md》§6/§8、《测试用例表.md》与《过程记录.md》引用。每条证据都能对应到提交、命令和用例编号。

## 1 目录

| 目录 | 内容 | 对应基线 | 用例数 |
| --- | --- | --- | --- |
| `2026-12-01-main-52584d9/` | 4 个测试类的 Surefire XML 与文本输出 | `main` `52584d9`（PR #22 合并后） | 108 |
| `2026-12-02-main-cdfb5d5-plus10/` | 4 个测试类的 Surefire XML 与文本输出 | `main` `cdfb5d5` + 2026-12-02 补测 10 条 | 120 |
| `issue-9/` | 管理端停用前/后、学生端显示“停用”与图例说明 | `cdfb5d5` 之后 | TC-09-01/02/03 |
| `ai-corrections/` | 2 个 AI 辅助产出被人工修正的记录 | 重构期 | 过程证据 |

## 2 复跑方法

```bash
cd server
mvn -B -ntp clean test
```

Surefire 报告会重新生成到 `server/target/surefire-reports/`；本目录保留的是对应基线的原始输出，用于答辩时对照，不随每次运行覆盖。

## 3 证据与用例的对应

| 证据 | 覆盖范围 | 对应文档 |
| --- | --- | --- |
| `2026-12-02-main-cdfb5d5-plus10/TEST-studyroom.WorkflowIntegrationTest.xml` | 31 条业务流程用例（含 10 条补测） | 测试报告 §3.3、§6.4；`测试用例表.md` A/B/D 域 |
| `2026-12-02-main-cdfb5d5-plus10/TEST-studyroom.FeedbackRegressionIntegrationTest.xml` | 13 条反馈回归用例 | 测试报告 §3.2；`测试用例表.md` C 域 |
| `2026-12-02-main-cdfb5d5-plus10/TEST-studyroom.RequestValidationTest.xml` | 75 条参数化校验用例 | 测试报告 §3.1 |
| `2026-12-02-main-cdfb5d5-plus10/TEST-studyroom.RouteSnapshotTest.xml` | 62 个接口场景逐字段比对 | 测试报告 §3.4；`测试用例表.md` TC-D-07 |
| `issue-9/01-admin-seat-03-enabled.jpg` | 管理端停用前 | TC-09-03 |
| `issue-9/02-admin-seat-03-disabled.jpg` | 管理端停用后 | TC-09-03 |
| `issue-9/03-student-seat-03-disabled.jpg` | 学生端“停用”与图例说明 | TC-09-01/02/03 |

## 4 说明

- 2026-12-01 目录是 PR #24 合并前的回归基线（108 条）；2026-12-02 目录是最终材料包基线（120 条）。
- 两个目录的 XML 均来自 `mvn -B -ntp test` 的 Surefire 输出，未手工修改。
- 截图只用于界面文案与图例的人工验收，不替代接口断言；接口断言见 `disabledSeatIsReportedAsMaintenanceAndNotBookable`。
- AI 纠错记录见 `ai-corrections/README.md`。

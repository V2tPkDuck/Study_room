# 本地全量测试证据（2026-12-01）

| 项目 | 记录 |
| --- | --- |
| 提交 | `main` `52584d9`（`52584d9bba8becad6683466bcd680fe85cff3822`） |
| 执行时间 | 2026-12-01 23:55（Asia/Shanghai） |
| 环境 | Windows，JDK 21.0.8，Maven 3.9.11，H2 内存库 |
| 命令 | `cd server && mvn -B -ntp test` |
| 结果 | `Tests run: 108, Failures: 0, Errors: 0, Skipped: 0` / `BUILD SUCCESS`（46.226 s） |

## 逐类结果

| 测试类 | 执行数 | 失败 | 错误 | 跳过 | 耗时 |
| --- | ---: | ---: | ---: | ---: | ---: |
| `FeedbackRegressionIntegrationTest` | 13 | 0 | 0 | 0 | 12.06 s |
| `RequestValidationTest` | 75 | 0 | 0 | 0 | 0.491 s |
| `RouteSnapshotTest` | 1 | 0 | 0 | 0 | 2.740 s |
| `WorkflowIntegrationTest` | 19 | 0 | 0 | 0 | 4.483 s |
| **合计** | **108** | **0** | **0** | **0** | — |

`RouteSnapshotTest` 控制台输出“【快照】全部用例与基线一致”，62 个接口场景与 `server/test/snapshots/` 的基线逐字段相同。

## 文件

- `studyroom.*.txt`：Maven Surefire 的逐类汇总（原始产物）
- `TEST-studyroom.*.xml`：Surefire 的逐用例明细，含类路径、系统属性与每个 testcase

这些文件由 `server/target/surefire-reports/` 原样复制，该目录已被 `.gitignore` 忽略，故在此存档。

## 与 110 的关系

本证据覆盖 `main` `52584d9`（108 条）。PR #24（`5474a26`）新增的 2 条座位停用用例使基线达到 110 条，其运行记录见 CI #46654888099；最终 120 条见 `../2026-12-02-main-cdfb5d5-plus10/`。

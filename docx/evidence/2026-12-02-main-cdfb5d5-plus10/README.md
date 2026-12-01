# 本地全量测试证据（2026-12-02）

| 项目 | 记录 |
| --- | --- |
| 提交 | `main` `cdfb5d5`（PR #24 合并后）+ 本次补测 10 条（材料包） |
| 执行时间 | 2026-12-02 00:21（Asia/Shanghai） |
| 环境 | Windows，JDK 21.0.8，Maven 3.9.11，H2 内存库 |
| 命令 | `cd server && mvn -B -ntp test` |
| 结果 | `Tests run: 120, Failures: 0, Errors: 0, Skipped: 0` / `BUILD SUCCESS`（27.490 s） |

## 逐类结果

| 测试类 | 执行数 | 失败 | 错误 | 跳过 | 耗时 |
| --- | ---: | ---: | ---: | ---: | ---: |
| `FeedbackRegressionIntegrationTest` | 13 | 0 | 0 | 0 | 12.88 s |
| `RequestValidationTest` | 75 | 0 | 0 | 0 | 0.469 s |
| `RouteSnapshotTest` | 1 | 0 | 0 | 0 | 2.659 s |
| `WorkflowIntegrationTest` | 31 | 0 | 0 | 0 | 6.737 s |
| **合计** | **120** | **0** | **0** | **0** | — |

`RouteSnapshotTest` 输出“【快照】全部用例与基线一致”，62 个接口场景与 `server/test/snapshots/` 的基线逐字段相同。

## 本次补测新增的 10 条

- `startedReservationCannotBeCancelled`（FR-04）
- `checkOutWithoutCheckInIsRejected`（FR-06）
- `reservationListFiltersByDate`（FR-07）
- `roomWithSeatsCannotBeDeletedButEmptyRoomCan`（FR-12）
- `pendingReviewCanBeDismissedWithoutViolation`（FR-16）
- `revokingTheSameViolationTwiceIsRejected`（FR-17）
- `newStudentAccountCanLogInWithStudentRole`（FR-18）
- `manualBlacklistRecordsWindowAndOperator`（FR-19）
- `complaintReplyRefreshesUpdatedAt`（FR-22）
- `statsExposeSevenDayTrend`（FR-23）

## 文件

- `studyroom.*.txt`：Maven Surefire 的逐类汇总（原始产物）
- `TEST-studyroom.*.xml`：逐用例明细，含每个 testcase 与系统属性

由 `server/target/surefire-reports/` 原样复制，该目录已被 `.gitignore` 忽略，故在此存档。

## 与 110 的关系

`main` 基线（`cdfb5d5`）为 110 条；本次补测 10 条后全量 120 条。

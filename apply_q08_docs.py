# -*- coding: utf-8 -*-
"""Q-08 改口径 · 文档同步：架构决策记录与系统说明。"""
import io
import sys

PATCHES = []


def add(path, old, new):
    PATCHES.append((path, old, new))


# ---------- ADR：Q-08 决定 ----------
add(
    "架构决策记录_草案.md",
    '''**决定**：采用方案 B，签退宽限 15 分钟，宽限内签退记真实时间。

1. 结束时间前签退：行为不变，记真实时间。
2. 结束时间后 15 分钟内签退：允许，`check_out_at` 记真实时间，**不算违约**。
3. 超过 15 分钟：巡检按 `end_at` 自动完成，`check_out_at` 记 `end_at`，学生再点签退返回 409。''',
    '''**决定**：取消"晚签退"这个概念，不设签退宽限。签退只在预约时段内可点；结束时间一到，巡检按 `end_at` 自动完成。

1. 结束时间前签退：`COMPLETED`，`check_out_at` 记真实时间。
2. 到结束时间：巡检把仍是 `CHECKED_IN` 的预约按 `end_at` 自动完成，`check_out_at` 记 `end_at`，**不算违约**。
3. 结束之后再点签退：409，提示"预约已结束，由系统按结束时间自动完成签退"。

三条路径收成两条：`end_at` 既是用座释放点，也是签退截止点，系统里只剩"按时结束"一种语义。''',
)

add(
    "架构决策记录_草案.md",
    "**为什么不选方案 C（超宽限记违约）**",
    '''**为什么不选方案 B（结束 + 15 分钟宽限、记真实时间）**
宽限会让"结束时间"有两个含义：座位在 `end_at` 释放，签退却还能点到 `end_at + 15 分钟`。前端要解释"还能签退几分钟"，测试要多覆盖一个窗口，管理员看到的时长也要区分"准点走"和"宽限内走"。而这 15 分钟对使用记录的价值有限——座位本来就是按时间范围释放的，多记一个几分钟的尾巴帮不上什么判断。既然最终要靠巡检兜底，就把兜底时间对齐 `end_at`，别再多一个状态。

**为什么不选方案 C（超宽限记违约）**''',
)

add(
    "架构决策记录_草案.md",
    '''**为什么不新增 `check_out_grace` 字段**（复用 `grace_minutes`）
`reservation_policy` 会随接口返回给前端，加字段等于改 schema、改接口契约、改快照；课程规模下"一个宽限值同时管签到和签退"够用，语义也可以统一解释成"一段时间内的迟到都不算错"。将来若要分别调，另开 Q-09 并单独加字段，不动已发布的契约。''',
    '''**没有新增参数**
这个口径不需要 `check_out_grace` 之类的字段，`reservation_policy` 的结构与 `/api/policy` 的返回都不变，接口契约和快照也就不受影响。''',
)

add(
    "架构决策记录_草案.md",
    '''**证据**
`WorkflowIntegrationTest` 新增 4 条用例：结束+5 分钟签退（成功、记真实时间）、结束+20 分钟签退（409）、结束+5 分钟巡检（不收尾、仍可签退）、结束+16 分钟巡检（收尾、`check_out_at=end_at`、不产生违约）。''',
    '''**证据**
`WorkflowIntegrationTest` 4 条用例：结束前 5 分钟签退（成功、记真实时间）、结束后 5 分钟签退（409、状态仍是 `CHECKED_IN`）、结束前 5 分钟巡检（不收尾、仍可签退）、结束时刻巡检（收尾、`check_out_at = end_at`、不产生违约）。''',
)

add(
    "架构决策记录_草案.md",
    '''**影响面**
`BookingService.transition` 的 check-out 分支、`FulfillmentService.sweep` 的过期判定与 `ReservationRepository.expiredCheckIns` 的阈值参数；`系统说明.md` §4.1（新增"签退宽限"参数）与 §9.2（签到与签退）已同步。''',
    '''**影响面**
`BookingService.transition` 的 check-out 分支、`FulfillmentService.sweep` 的过期判定、`ReservationRepository.expiredCheckIns` 的入参（现在直接传 `now`）；`系统说明.md` §4.1、FR-06 与 §9.2 已同步。''',
)

add(
    "架构决策记录_草案.md",
    "`reservation_policy.grace_minutes`（签退复用签到宽限）",
    "不设宽限，巡检在 `end_at` 收尾",
)

add(
    "架构决策记录_草案.md",
    "| 预约与履约 / 信用规则 | B   | 已接受（2026-11-30） |",
    "| 预约与履约 / 信用规则 | B   | 已接受（2026-12-01 改口径） |",
)

# ---------- 系统说明：参数表 / FR-06 / §9.2 ----------
add(
    "系统说明.md",
    "| 签退宽限      | 结束时间后 15 分钟         | Q-08              | 与签到共用 `grace_minutes`，不新增字段 |",
    "| 签退窗口      | 到预约结束时间为止         | Q-08              | 不设宽限，到点由巡检自动完成 |",
)

add(
    "系统说明.md",
    "| FR-06 | 签退 | “我的预约-签退” | 已实现 | 仅 `CHECKED_IN`；结束时间后 15 分钟内仍可签退 |",
    "| FR-06 | 签退 | “我的预约-签退” | 已实现 | 仅 `CHECKED_IN`；结束时间一到由巡检自动完成 |",
)

add(
    "系统说明.md",
    '''- 签退写 `COMPLETED` 和**真实** `check_out_at`。结束时间后 15 分钟内仍然可以签退（宽限与签到共用 `grace_minutes`），这时 `check_out_at` 记的是学生真实点击的时间，不会被夹到 `end_at` 上假装准时；
- 超过签退宽限还没签退的，由 30 秒巡检按预约结束时间自动完成，`check_out_at` 记 `end_at`，学生再点签退返回 409。晚签退**不算违约**，理由见 Q-08；''',
    '''- 签退写 `COMPLETED` 和**真实** `check_out_at`，只在预约时段内（`now <= end_at`）可以点；
- 结束时间一到，30 秒巡检把还没签退的 `CHECKED_IN` 按 `end_at` 自动完成，`check_out_at` 记 `end_at`。系统里没有"晚签退"这个概念，学生再点签退返回 409，也不算违约，理由见 Q-08；''',
)

for path, old, new in PATCHES:
    text = io.open(path, encoding="utf-8", newline="").read()
    hits = text.count(old)
    if hits != 1:
        print("[FAIL] %s matched %d times: %.40s" % (path, hits, old.replace("\n", " ")))
        sys.exit(1)
    io.open(path, "w", encoding="utf-8", newline="").write(text.replace(old, new, 1))
    print("[OK] %s" % path)

print("doc patches applied: %d" % len(PATCHES))

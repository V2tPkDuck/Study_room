# -*- coding: utf-8 -*-
"""Q-08 改口径 · 代码侧补丁：签退不再有宽限窗口，到点由巡检自动完成。

每处替换要求精确匹配且只匹配一次，不满足即整体失败。
"""
import io
import sys

PATCHES = []


def add(path, old, new):
    PATCHES.append((path, old, new))


add(
    "server/src/studyroom/booking/BookingService.java",
    '''                // Late arrival is a late check-out, not a violation: the same grace as
                // check-in, and check_out_at keeps the real time instead of being clamped.
                require(!now.isAfter(end.plusMinutes(id(p, "grace_minutes"))),
                        409, "已超过签退宽限（结束时间后 " + id(p, "grace_minutes") + " 分钟），不能再签退");''',
    '''                // No late check-out at all (Q-08): once the end time is behind us the
                // sweep has already closed the reservation, so the click is out of window.
                require(!now.isAfter(end), 409, "预约已结束，由系统按结束时间自动完成签退");''',
)

add(
    "server/src/studyroom/booking/FulfillmentService.java",
    '''        // Same grace as check-in: a student who is a few minutes late may still check out.
        for (var b : reservations.expiredCheckIns(now.minusMinutes(id(p, "grace_minutes")))) {''',
    '''        // Check-out has no grace window (Q-08): a checked-in reservation is closed at
        // its own end time, so the threshold is simply now.
        for (var b : reservations.expiredCheckIns(now)) {''',
)

add(
    "server/src/studyroom/booking/FulfillmentService.java",
    '''     * direct violation (report V-01). A checked-in reservation whose end plus the
     * check-out grace has passed is completed at its own end time.''',
    '''     * direct violation (report V-01). A checked-in reservation is completed at its
     * own end time, with no check-out grace (Q-08).''',
)

add(
    "server/src/studyroom/booking/ReservationRepository.java",
    '''    /**
     * Checked-in reservations whose end plus the check-out grace is already behind
     * {@code threshold}; the caller passes "now - grace" so a late check-out inside
     * the window is still possible.
     */''',
    '''    /**
     * Checked-in reservations whose end time is already behind {@code threshold};
     * the sweep passes "now" because check-out has no grace window (Q-08).
     */''',
)

for path, old, new in PATCHES:
    text = io.open(path, encoding="utf-8", newline="").read()
    hits = text.count(old)
    if hits != 1:
        print("[FAIL] %s matched %d times" % (path, hits))
        sys.exit(1)
    io.open(path, "w", encoding="utf-8", newline="").write(text.replace(old, new, 1))
    print("[OK] %s" % path)

print("code patches applied: %d" % len(PATCHES))

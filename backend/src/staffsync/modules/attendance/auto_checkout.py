"""Auto check-out: close a forgotten check-out at the scheduled shift end, and give way to the employee's own one.

The server never invents time: the recorded check-out is the shift end. The company's `auto_checkout_time` only says
when to close (the first such local time at or after the shift end)."""

from datetime import UTC, datetime, timedelta
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlmodel import select
from sqlmodel.ext.asyncio.session import AsyncSession

from staffsync.core.outbox import emit
from staffsync.modules.alerts.models import Alert
from staffsync.modules.attendance import rules
from staffsync.modules.attendance.models import AttendanceRecord
from staffsync.modules.schedules.models import Shift
from staffsync.modules.settings.service import company_settings
from staffsync.modules.sites.models import Site

LOOKBACK = timedelta(days=2)  # turning the setting on must not rewrite old history
LATE_CHECK_OUT = timedelta(hours=24)  # how long after the shift end a real check-out still replaces the automatic one


def close_time(shift_end: datetime, hhmm: str, tz: ZoneInfo) -> datetime:
    end = shift_end.astimezone(tz)
    hour, minute = map(int, hhmm.split(":"))
    at = end.replace(hour=hour, minute=minute, second=0, microsecond=0)
    return at if at >= end.replace(second=0, microsecond=0) else at + timedelta(days=1)


async def close_due(session: AsyncSession, now: datetime) -> int:
    rows = (await session.exec(select(AttendanceRecord, Shift).join(Shift, Shift.id == AttendanceRecord.shift_id).where(
        AttendanceRecord.check_in_at < Shift.ends_at, AttendanceRecord.check_out_at.is_(None),  # type: ignore[operator, union-attr]
        AttendanceRecord.status.in_(["on_time", "late", "missing_checkout"]), Shift.ends_at < now, Shift.ends_at > now - LOOKBACK))).all()  # type: ignore[attr-defined]
    n = 0
    for rec, shift in rows:
        cfg = await company_settings(session, rec.company_id, "attendance")
        site = await session.get(Site, rec.site_id)
        if not cfg["auto_checkout_time"] or site is None or now < close_time(shift.ends_at, cfg["auto_checkout_time"], ZoneInfo(site.timezone)):
            continue
        before = {"check_out_at": None, "status": rec.status}
        if rec.status == "missing_checkout":
            rec.status = "late" if rec.late_min else "on_time"
        out = rules.check_out_result(shift.ends_at, shift.early_leave_tol_min, cfg["overtime_threshold_min"], rec.check_in_at, shift.ends_at, shift.break_min)  # type: ignore[arg-type]
        rec.check_out_at, rec.worked_min = shift.ends_at, out.worked_min
        rec.edit_history = [*rec.edit_history, {"at": now.isoformat(), "by": None, "by_name": "StaffSync", "auto_checkout": True, "before": before,
                                                "after": {"check_out_at": shift.ends_at.isoformat(), "status": rec.status}, "reason": "Automatic check-out at the scheduled end"}]
        rec.version += 1
        session.add(rec)
        # A manager should confirm the time. One alert per record, whether or not the missing check-out job got there first.
        if (await session.exec(select(Alert.id).where(Alert.record_id == rec.id, Alert.type == "missing_checkout"))).first() is None:
            session.add(Alert(company_id=rec.company_id, type="missing_checkout", record_id=rec.id, site_id=rec.site_id, employee_id=rec.employee_id, shift_id=shift.id, reasons=["MISSING_CHECKOUT"], severity="low"))
        emit(session, rec.company_id, "CheckOutRecorded", {"record_id": str(rec.id), "site_id": str(rec.site_id), "employee_id": str(rec.employee_id), "status": rec.status})
        n += 1
    return n


async def replaceable(session: AsyncSession, employee_id: UUID, shift_id: UUID | None, at: datetime) -> AttendanceRecord | None:
    """The automatically closed record a check-out made at `at` belongs to. Once a manager has edited or approved it,
    their entry is the latest in the history and the record is left alone."""
    stmt = select(AttendanceRecord).where(AttendanceRecord.employee_id == employee_id, AttendanceRecord.check_in_at < at,  # type: ignore[operator]
                                          AttendanceRecord.check_out_at >= at - LATE_CHECK_OUT)  # type: ignore[operator]
    if shift_id:
        stmt = stmt.where(AttendanceRecord.shift_id == shift_id)
    rec = (await session.exec(stmt.order_by(AttendanceRecord.occurred_at.desc()))).first()  # type: ignore[attr-defined]
    return rec if rec and rec.edit_history and rec.edit_history[-1].get("auto_checkout") else None


async def supersede(session: AsyncSession, rec: AttendanceRecord) -> None:
    """Drop the automatic check-out: note it in the history and close its alert."""
    rec.edit_history = [*rec.edit_history, {"at": datetime.now(UTC).isoformat(), "by": None, "by_name": "StaffSync", "before": {"check_out_at": rec.check_out_at.isoformat()},  # type: ignore[union-attr]
                                            "reason": "Automatic check-out replaced by the employee's own"}]
    alert = (await session.exec(select(Alert).where(Alert.record_id == rec.id, Alert.type == "missing_checkout", Alert.status.in_(["open", "escalated"])))).first()  # type: ignore[attr-defined]
    if alert:
        alert.status, alert.resolved_at, alert.resolution_note = "approved", datetime.now(UTC), "Checked out by the employee"
        session.add(alert)

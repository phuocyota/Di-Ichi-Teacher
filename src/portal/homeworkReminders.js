import { dayVN, moveDay } from "./teachingTimekeeping.js";

export function homeworkReminders(data, now) {
  if (data?.profile?.userType !== "TEACHER" || !data.schedules || !data.homework)
    return [];

  const classes = new Map(data.classes.map((c) => [c.id, c.name]));
  const today = dayVN(now);
  const tomorrow = moveDay(today, 1);
  const sessions = data.schedules
    .filter((s) => classes.has(s.classId) && s.status !== "cancelled" && !s.cancelledAt && Number.isFinite(Date.parse(s.startAt)))
    .sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt));

  const previous = new Map();
  const reminders = [];
  for (const session of sessions) {
    const { classId, id, startAt } = session;
    const start = Date.parse(startAt);
    const lower = previous.get(classId) ?? -Infinity;
    previous.set(classId, start);
    if (start <= now) continue;
    const day = dayVN(start);
    if (day > tomorrow) break;
    const end = Date.parse(`${day}T23:59:59.999+07:00`);
    const assigned = data.homework.some((h) => {
      if (h.classId !== classId || h.status === "cancelled") return false;
      if (h.scheduleId != null && h.scheduleId !== "") return h.scheduleId === id;
      const deadline = Date.parse(h.deadline);
      return deadline > lower && deadline <= end;
    });
    if (!assigned) reminders.push({ id, classId, startAt, className: classes.get(classId) });
  }
  return reminders;
}

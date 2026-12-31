import { expect, it } from "vitest";
import { homeworkReminders } from "./homeworkReminders.js";

const now = Date.parse("2026-12-30T17:00:00Z"); // 00:00 ngày 31/12 tại Việt Nam
const session = (id, startAt, extra) => ({ id, startAt, classId: "a", ...extra });
const next = session("next", "2027-01-01T16:59:59.999Z");
const previous = session("previous", "2026-12-29T01:00:00Z");
const data = {
  profile: { userType: "TEACHER" },
  classes: [{ id: "a", name: "A" }],
  schedules: [next, previous],
  homework: [],
};
const ids = (changes, time = now) => homeworkReminders({ ...data, ...changes }, time).map((r) => r.id);

it("mở nhắc lúc 00:00 hôm trước theo giờ Việt Nam, sắp theo giờ và bỏ buổi đã bắt đầu", () => {
  expect(ids({}, now - 1)).toEqual([]);
  const today = session("today", "2026-12-30T17:00:01Z");
  expect(ids({ schedules: [
    next, today, session("started", "2026-12-30T17:00:00Z"),
    session("later", "2027-01-01T17:00:00Z"),
    { ...next, classId: "other" }, { ...next, status: "cancelled" },
    { ...next, cancelledAt: previous.startAt },
  ] })).toEqual(["today", "next"]);
  expect(ids({}, Date.parse(next.startAt))).toEqual([]);
});

it("chỉ tính bài liên kết đúng lớp và buổi, không xét hạn nộp", () => {
  const linked = { classId: "a", scheduleId: "next", deadline: "2027-02-01T00:00:00Z" };
  expect(ids({ homework: [linked] })).toEqual([]);
  expect(ids({ homework: [
    { ...linked, status: "cancelled" }, { ...linked, classId: "b" },
    { ...linked, scheduleId: "other", deadline: next.startAt },
  ] })).toEqual(["next"]);
});

it("hạn bài không liên kết phải sau buổi trước và trong hoặc trước ngày học", () => {
  const check = (deadline, schedules = data.schedules) =>
    ids({ schedules, homework: [{ classId: "a", scheduleId: null, deadline }] });
  expect(check(previous.startAt)).toEqual(["next"]);
  expect(check("2026-12-28T00:00:00Z")).toEqual(["next"]);
  expect(check("2026-12-28T00:00:00Z", [next])).toEqual([]);
  expect(check("2026-12-29T01:00:00.001Z", [
    next, previous, session("skip", "2026-12-30T01:00:00Z", { status: "cancelled" }),
  ])).toEqual([]);
  expect(check(next.startAt)).toEqual([]);
  expect(check("2027-01-01T17:00:00Z")).toEqual(["next"]);
});

it("không nhắc khi chưa tải đủ dữ liệu hoặc không phải giáo viên", () => {
  expect(ids({ schedules: undefined })).toEqual([]);
  expect(ids({ homework: undefined })).toEqual([]);
  expect(ids({ profile: { userType: "STUDENT" } })).toEqual([]);
});

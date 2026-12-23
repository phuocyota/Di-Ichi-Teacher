import { clockVN, dayVN, displayDay } from "./teachingTimekeeping.js";

export function classDate(value) {
  if (!value || Number.isNaN(new Date(value).getTime())) return "—";
  return displayDay(dayVN(value));
}

export function date(value) {
  const day = classDate(value);
  return day === "—" ? day : `${clockVN(value)} ${day}`;
}

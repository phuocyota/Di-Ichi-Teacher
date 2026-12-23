export function classStudents(data, classId) {
  const ids = new Set(
    data.enrollments
      .filter((e) => e.classId === classId && e.isCurrent !== false)
      .map((e) => e.studentId),
  );
  return data.students.filter((s) => ids.has(s.id));
}

export function submissionState(homework, submission) {
  if (!submission) return "Chưa nộp";
  return submission.status === "late" ||
    (homework.deadline &&
      new Date(submission.submittedAt) > new Date(homework.deadline))
    ? "Nộp muộn"
    : "Đã nộp";
}

export function quizState(attempts) {
  if (attempts.some((a) => a.content.submittedAt)) return "Đã làm";
  return attempts.length ? "Đang làm" : "Chưa làm";
}

export function lessonState(work) {
  if (!work) return "Đang tải…";
  if (!work.answered) return "Chưa làm";
  return work.answered >= work.total ? "Đã làm" : "Đang làm";
}

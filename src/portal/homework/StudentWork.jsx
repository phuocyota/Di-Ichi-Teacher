import React, { useState } from "react";
import { Link } from "../../routes/localizedRouter.jsx";
import { usePortal } from "../portalStore.js";
import { Grade, SubmissionDetail } from "./Grade.jsx";
import { Attempts, Filters, LessonAnswers } from "./Review.jsx";
import {
  classStudents,
  lessonState,
  quizState,
  submissionState,
} from "./work.js";

export function WorkRoster({ assignment, quiz = false }) {
  const { data } = usePortal();
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState("Tất cả");
  const students = classStudents(data, assignment.classId);
  const byStudent = new Map();
  if (quiz) {
    for (const a of data.records) {
      if (a.kind !== "attempt" || a.parentId !== assignment.id) continue;
      if (!byStudent.has(a.ownerId)) byStudent.set(a.ownerId, []);
      byStudent.get(a.ownerId).push(a);
    }
  } else {
    for (const s of data.submissions)
      if (s.homeworkId === assignment.id) byStudent.set(s.studentId, s);
  }
  const rows = students.map((student) => {
    const work = byStudent.get(student.id);
    return {
      student,
      work,
      state: quiz ? quizState(work ?? []) : work ? "Đã nộp" : "Chưa nộp",
    };
  });
  const labels = quiz
    ? ["Đã làm", "Đang làm", "Chưa làm"]
    : ["Đã nộp", "Chưa nộp"];
  const states = rows.map((r) => r.state);
  return (
    <section className="work-stack">
      <div className="portal-actions">
        <strong>
          {labels[0]} {states.filter((s) => s === labels[0]).length}/
          {rows.length}
        </strong>
        <button aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "Ẩn bài làm" : "Xem bài làm"}
        </button>
      </div>
      {open && (
        <>
          <Filters
            labels={labels}
            states={states}
            value={filter}
            onChange={setFilter}
          />
          {rows
            .filter((r) => filter === "Tất cả" || filter === r.state)
            .map(({ student, work, state }) => (
              <div className="work-row" key={student.id}>
                <strong data-i18n-skip>
                  {student.name} · {student.code}
                </strong>
                <p>{quiz ? state : submissionState(assignment, work)}</p>
                {quiz ? (
                  <Attempts quiz={assignment} attempts={work ?? []} />
                ) : (
                  work && (
                    <>
                      <SubmissionDetail submission={work} />
                      <p>Điểm {work.score ?? "—"}/100</p>
                      <Link to="/cham-diem">Chấm điểm</Link>
                    </>
                  )
                )}
              </div>
            ))}
          {!rows.length && <p>Chưa có học viên</p>}
        </>
      )}
    </section>
  );
}

export function StudentWork({ classId, studentId, results, retry }) {
  const { data } = usePortal();
  const [filter, setFilter] = useState("Tất cả");
  const [open, setOpen] = useState(null);
  const submissions = new Map(
    data.submissions
      .filter((s) => s.studentId === studentId)
      .map((s) => [s.homeworkId, s]),
  );
  const rows = data.homework
    .filter((h) => h.classId === classId)
    .map((h) => {
      const submission = submissions.get(h.id);
      const state = h.lessonPlanId
        ? results[h.id]?.error ?? lessonState(results[h.id]?.work)
        : submissionState(h, submission);
      return {
        id: h.id,
        title: h.title,
        lesson: h.lessonPlanId,
        submission,
        needsGrade: !h.lessonPlanId && submission && submission.score == null,
        late: state === "Nộp muộn",
        state: h.lessonPlanId ? state : submission ? "Đã làm" : "Chưa làm",
      };
    });
  for (const q of data.records) {
    if (q.classId !== classId || !["quiz", "exam"].includes(q.kind)) continue;
    const attempts = data.records.filter(
      (a) =>
        a.kind === "attempt" && a.parentId === q.id && a.ownerId === studentId,
    );
    rows.push({
      id: q.id,
      title: q.content.title,
      quiz: q,
      attempts,
      state: quizState(attempts),
    });
  }
  rows.sort((a, b) => Number(!!b.needsGrade) - Number(!!a.needsGrade));
  const states = rows.map((r) => r.state);
  const visible = rows.filter(
    (r) => filter === "Tất cả" || r.state === filter,
  );
  return (
    <>
      <Filters
        labels={["Đã làm", "Đang làm", "Chưa làm"]}
        states={states}
        value={filter}
        onChange={(value) => {
          setFilter(value);
          setOpen(null);
        }}
      />
      <div className="portal-grid work-grid">
        {visible.map(
          ({ id, title, state, quiz, attempts, lesson, submission, late }) => {
            if (!quiz && !lesson && submission)
              return (
                <Grade
                  key={submission.id}
                  title={
                    <>
                      <span data-i18n-skip>{title}</span> · <span>{state}</span>{" "}
                      {late && <span className="work-warning">Nộp muộn</span>}
                    </>
                  }
                  submission={submission}
                />
              );
            return (
              <article className="portal-card" key={id}>
                <h2 data-i18n-skip>{title}</h2>
                <p>{state}</p>
                {quiz && <Attempts quiz={quiz} attempts={attempts} />}
                {lesson && state === "Không tải được" && (
                  <button onClick={() => retry(id)}>Thử lại</button>
                )}
                {lesson && results[id]?.work && (
                  <>
                    <p>Điểm {results[id].work.score ?? "—"}/100</p>
                    <button
                      aria-expanded={open === id}
                      onClick={() => setOpen(open === id ? null : id)}
                    >
                      {open === id ? "Ẩn bài làm" : "Xem bài làm"}
                    </button>
                    {open === id && <LessonAnswers work={results[id].work} />}
                  </>
                )}
              </article>
            );
          },
        )}
        {!visible.length && <p>Chưa có bài tập.</p>}
      </div>
    </>
  );
}

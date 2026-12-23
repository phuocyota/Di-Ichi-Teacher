import React, { useEffect, useState } from "react";
import { fetchLessonWork } from "./useLessonWork.js";
import { date } from "../formatDate.js";

export function Filters({ labels, states, value, onChange }) {
  return (
    <div className="portal-actions">
      {["Tất cả", ...labels].map((label) => (
        <button
          key={label}
          aria-pressed={value === label}
          onClick={() => onChange(label)}
        >
          <span>{label}</span> (
          {label === "Tất cả"
            ? states.length
            : states.filter((s) => s === label).length}
          )
        </button>
      ))}
    </div>
  );
}

function Options({ options = [], choice, answer }) {
  return (
    <>
      {options[choice] == null && <p>Chưa trả lời</p>}
      {options.map((option, i) => (
        <p key={i}>
          <span data-i18n-skip>
            {String.fromCharCode(65 + i)}. {option}
          </span>{" "}
          {choice === i && (
            <strong className="work-choice">Học sinh chọn</strong>
          )}{" "}
          {answer === i && (
            <strong className="work-correct">Đáp án đúng</strong>
          )}
        </p>
      ))}
    </>
  );
}

export function Attempts({ quiz, attempts }) {
  const questions = quiz.content.questions ?? [];
  return attempts.map(({ id, content: a }, i) =>
    a.submittedAt ? (
      <div key={id} className="work-stack">
        <p>
          Lần làm {i + 1} · {a.score ?? "—"}/100 · {date(a.submittedAt)}
        </p>
        <details>
          <summary>Xem bài làm</summary>
          {(new Date(quiz.updatedAt) > new Date(a.submittedAt) ||
            (a.total != null && a.total !== questions.length)) && (
            <p className="work-warning">
              Câu hỏi có thể khác so với lúc học sinh nộp bài.
            </p>
          )}
          {questions.map((q, j) => (
            <div key={j} className="work-row">
              <strong data-i18n-skip>
                {j + 1}. {q.prompt}
              </strong>
              <Options
                options={q.options}
                choice={a.answers?.[j]}
                answer={q.answer}
              />
            </div>
          ))}
        </details>
      </div>
    ) : (
      <p key={id}>
        Lần làm {i + 1} · <span>Đang làm</span>
      </p>
    ),
  );
}

function LessonAnswer({ block, values }) {
  if (values == null) return <p>Chưa làm</p>;
  if (block.type === "quiz")
    return (
      <Options
        options={block.options}
        choice={values[0]}
        answer={block.answer}
      />
    );
  const pairs = block.pairs ?? [];
  const groups = [...new Set(pairs.map((p) => p.right.trim()))];
  const ordering = block.type === "ordering";
  const options = ordering
    ? block.sequence
    : block.type === "group-sort"
    ? groups
    : pairs.map((p) => p.right);
  return (ordering ? block.sequence : pairs).map((item, i) => (
    <div key={i}>
      <strong data-i18n-skip>
        {i + 1}. {ordering ? "" : item.left}
      </strong>{" "}
      <span className="work-choice">Học sinh chọn</span>{" "}
      <span data-i18n-skip>{options[values[i]] ?? "—"}</span>{" "}
      <span className="work-correct">Đáp án đúng</span>{" "}
      <span data-i18n-skip>{ordering ? item : item.right.trim()}</span>
    </div>
  ));
}

export function LessonDetail({ homeworkId, studentId, asOf }) {
  const [revision, retry] = useState(0);
  const [result, setResult] = useState(null);
  const key = JSON.stringify([homeworkId, studentId, revision]);
  useEffect(() => {
    const controller = new AbortController();
    fetchLessonWork(homeworkId, studentId, controller.signal)
      .then((work) => {
        if (controller.signal.aborted) return;
        setResult({ key, work });
      })
      .catch((e) => {
        if (controller.signal.aborted) return;
        const error =
          e.status === 404
            ? asOf != null
              ? "Chưa có dữ liệu bài làm hoặc máy chủ chưa hỗ trợ chức năng này."
              : "Học sinh không có trong danh sách được giao bài"
            : e.message;
        setResult({ key, error });
      });
    return () => controller.abort();
  }, [key, studentId, homeworkId, asOf]);
  if (result?.key !== key) return <p role="status">Đang tải bài làm…</p>;
  if (result.error)
    return (
      <div role="alert">
        {result.error}{" "}
        <button onClick={() => retry((n) => n + 1)}>Thử lại</button>
      </div>
    );
  return <LessonAnswers work={result.work} asOf={asOf} />;
}

export function LessonAnswers({ work, asOf }) {
  return (
    <section className="work-stack">
      <strong data-i18n-skip>
        {work.name} · {work.code}
      </strong>
      {asOf && (
        <p className="work-warning">
          Bài làm hiển thị đến hiện tại. Bảng thống kê chỉ tính đến{" "}
          <time>{date(asOf)}</time>.
        </p>
      )}
      <p>
        Đã làm {work.answered}/{work.total} · <span>Đúng</span> {work.correct} ·{" "}
        <span>Sai</span> {work.incorrect} · <span>Điểm</span>{" "}
        {work.score ?? "—"}/100
      </p>
      {work.questions.map(
        ({ block, values, answeredAt, correct, total }, i) => (
          <div key={block.id} className="work-row">
            <strong data-i18n-skip>
              {i + 1}. {block.title}
            </strong>
            <p data-i18n-skip className="whitespace-pre-wrap">
              {block.body}
            </p>
            <LessonAnswer block={block} values={values} />
            {answeredAt && (
              <small>
                Đúng {correct}/{total} · {date(answeredAt)}
              </small>
            )}
          </div>
        ),
      )}
    </section>
  );
}

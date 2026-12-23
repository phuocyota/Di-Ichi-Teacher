import React, { useState } from "react";
import { usePortal } from "../portalStore.js";
import { date } from "../formatDate.js";

export function FileButton({ id }) {
  const { download, data } = usePortal();
  return id ? (
    <button type="button" onClick={() => download(id)}>
      Tải {data.files?.find((f) => f.id === id)?.fileName || "tệp"}
    </button>
  ) : null;
}

export function SubmissionDetail({ submission: s }) {
  const { data } = usePortal();
  const meta = data.records.find(
    (r) => r.kind === "submission-files" && r.parentId === s.id,
  );
  return (
    <>
      <p>Nộp lúc {date(s.submittedAt)}</p>
      <p data-i18n-skip>{meta?.content.text || (!s.markedBy ? s.note : "")}</p>
      {meta?.content.fileIds?.map((id) => (
        <FileButton key={id} id={id} />
      ))}
      <p>{meta?.content.returned ? "Đã trả bài" : "Chưa trả bài"}</p>
    </>
  );
}

export function Grade({ submission: s, title }) {
  const { act, busy } = usePortal();
  const [score, setScore] = useState(s.score ?? "");
  const [note, setNote] = useState(s.markedBy ? s.note || "" : "");
  return (
    <article className="portal-card grade-card">
      <h2>{title}</h2>
      <SubmissionDetail submission={s} />
      <label>
        Điểm /100
        <input
          type="number"
          min="0"
          max="100"
          step="1"
          value={score}
          onChange={(e) => setScore(e.target.value)}
        />
      </label>
      <label>
        Nhận xét
        <textarea value={note} onChange={(e) => setNote(e.target.value)} />
      </label>

      <div className="portal-actions">
        {[false, true].map((returned) => (
          <button
            key={String(returned)}
            className={returned ? "primary" : undefined}
            disabled={
              busy ||
              score === "" ||
              !Number.isInteger(Number(score)) ||
              Number(score) < 0 ||
              Number(score) > 100
            }
            onClick={() =>
              act(`/submissions/${s.id}/grade`, {
                method: "PATCH",
                body: { score: Number(score), note, returned },
              })
            }
          >
            {returned ? "Lưu và trả bài" : "Lưu nháp"}
          </button>
        ))}
      </div>
    </article>
  );
}

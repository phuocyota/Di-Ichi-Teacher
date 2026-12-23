import { useEffect, useRef, useState } from "react";
import { portalRequest } from "../../services/portalApi.js";

export async function fetchLessonWork(homeworkId, studentId, signal) {
  const path = `/homework/${encodeURIComponent(homeworkId)}/lesson/students/${encodeURIComponent(studentId)}`;
  const work = await portalRequest(path, { signal });
  if (!Array.isArray(work?.questions) || work.studentId !== studentId)
    throw new Error("Dữ liệu bài làm không hợp lệ");
  return work;
}

// A snapshot refresh can replace the homework array without changing its IDs.
export function useLessonWork(homework, classId, studentId) {
  const ids = JSON.stringify((homework ?? [])
    .filter((h) => h.classId === classId && h.lessonPlanId)
    .map((h) => h.id).sort());
  const [results, setResults] = useState({});
  const retry = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const queue = JSON.parse(ids);
    let active = 0;
    setResults({});

    async function run(id) {
      active++;
      let result;
      try {
        result = { work: await fetchLessonWork(id, studentId, signal) };
      } catch (error) {
        result = { error: error.status === 404 ? "Không được giao" : "Không tải được" };
      }
      active--;
      if (signal.aborted) return;
      setResults((prev) => ({ ...prev, [id]: result }));
      pump();
    }

    function pump() {
      while (active < 4 && queue.length) run(queue.shift());
    }

    retry.current = (id) => {
      setResults((prev) => ({ ...prev, [id]: undefined }));
      queue.unshift(id);
      pump();
    };
    pump();
    return () => controller.abort();
  }, [ids, classId, studentId]);

  return { results, retry: (id) => retry.current(id) };
}

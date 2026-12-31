import {
  useUpdatesConnection,
  useResourceUpdates,
  PORTAL_RESOURCES,
} from "../services/realtime.js";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { clearAuthSession } from "../services/authSession.js";
import { localizedLoginPath } from "../i18n/localeRouting.js";
import "./portal.css";

import { PortalContext as Context } from "./portalStore.js";
import { portalRequest, validateSnapshot } from "../services/portalApi.js";
import { homeworkReminders } from "./homeworkReminders.js";
import { useAvatarUrl } from "./useAvatarUrl.js";
import { useScheduleReminders } from "./useScheduleReminders.js";
import {
  LAYOUT_SECTIONS,
  mergeSnapshot,
  sectionsForChange,
} from "./portalSections.js";
import { SECTION_LOADERS, loadBase } from "./portalLoaders.js";
const sectionMessages = {
  students: "Không thể tải học sinh.",
  enrollments: "Không thể tải ghi danh.",
  records: "Không thể tải hồ sơ học tập.",
  documents: "Không thể tải tài liệu.",
  courses: "Không thể tải khóa học.",
  homework: "Không thể tải bài tập.",
  submissions: "Không thể tải bài nộp.",
  scores: "Không thể tải điểm số.",
  schedules: "Không thể tải lịch giảng dạy.",
  notifications: "Không thể tải thông báo.",
  certificates: "Không thể tải chứng chỉ.",
};

export function PortalProvider({ children }) {
  const realtimeStatus = useUpdatesConnection();
  const [data, setData] = useState(null);
  const [baseError, setBaseError] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [sectionErrors, setSectionErrors] = useState({});
  const clearSectionError = useCallback((section) => {
    setSectionErrors((errors) => {
      if (!errors[section]) return errors;
      const next = { ...errors };
      delete next[section];
      return next;
    });
  }, []);
  const basePending = useRef(null);
  const lock = useRef(false);
  // Mỗi màn đăng ký phần snapshot nó hiển thị; chỉ các phần đang được dùng mới được tải/tải lại.
  const consumers = useRef(
    new Map(LAYOUT_SECTIONS.map((section) => [section, 1])),
  );
  const revision = useRef(0);
  const sectionRevision = useRef(new Map());
  const baseRevision = useRef(0);
  const dataRef = useRef(null);
  dataRef.current = data;
  useScheduleReminders(data);
  const avatarUrl = useAvatarUrl(data?.profile.avatarFileId);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const reminders = useMemo(() => homeworkReminders(data, now), [data, now]);
  const activeSections = () => [...consumers.current.keys()];
  // Mỗi phần gọi route GET riêng (CRUD theo phạm vi giáo viên hoặc route portal tương ứng).
  const fetchSections = useCallback(
    async (sections, { signal, base: withBase = false } = {}) => {
      const list = [...new Set(sections)].sort();
      const request = ++revision.current;
      list.forEach((section) => sectionRevision.current.set(section, request));
      if (withBase || (!dataRef.current && !basePending.current)) {
        baseRevision.current = request;
        setBaseError("");
        setError("");
        basePending.current = loadBase(signal)
          .then((base) => {
            validateSnapshot(base, []);
            if (!signal?.aborted && baseRevision.current === request) {
              setData((current) => mergeSnapshot(current, base, []));
            }
            return base;
          })
          .catch((e) => {
            if (!signal?.aborted && baseRevision.current === request) {
              const message = e.response?.data?.message ?? e.message;
              setBaseError(
                Array.isArray(message) ? message.join("; ") : message,
              );
            }
            throw e;
          })
          .finally(() => {
            if (baseRevision.current === request) basePending.current = null;
          });
      }
      // Các lần đồng bộ đến trước profile dùng chung yêu cầu nền đang chạy.
      const base = withBase || !dataRef.current ? basePending.current : null;
      const initialBase =
        !dataRef.current && base ? base.catch(() => null) : null;
      const tasks = list.map(async (section) => {
        const fresh = () =>
          !signal?.aborted && sectionRevision.current.get(section) === request;
        try {
          const part = await SECTION_LOADERS[section](signal);
          const snapshot = dataRef.current ?? (await initialBase);
          if (!fresh() || !snapshot) return;
          validateSnapshot(
            { profile: snapshot.profile, classes: snapshot.classes, ...part },
            [section],
          );
          setData((current) =>
            mergeSnapshot(current, part, [section], { base: false }),
          );
          clearSectionError(section);
        } catch (e) {
          if (!fresh()) return;
          setSectionErrors((errors) => ({
            ...errors,
            [section]: sectionMessages[section],
          }));
          throw e;
        }
      });
      // Chỉ chờ chung để báo kết quả reload cho act. Mỗi phần tự cập nhật ngay khi sẵn sàng.
      await Promise.all([base, ...tasks]);
    },
    [clearSectionError],
  );
  const reload = useCallback(
    (signal) => fetchSections(activeSections(), { signal, base: true }),
    [fetchSections],
  );
  const register = useCallback(
    (sections) => {
      const added = [];
      for (const section of sections) {
        const count = consumers.current.get(section) ?? 0;
        if (!count) added.push(section);
        consumers.current.set(section, count + 1);
      }
      // Mở màn: tải (hoặc làm mới) phần màn đó cần, không tải lại phần layout.
      if (added.length) fetchSections(added).catch(() => {});
      return () => {
        for (const section of sections) {
          const count = (consumers.current.get(section) ?? 1) - 1;
          if (count > 0) consumers.current.set(section, count);
          else {
            consumers.current.delete(section);
            sectionRevision.current.delete(section);
            clearSectionError(section);
          }
        }
      };
    },
    [fetchSections, clearSectionError],
  );
  useEffect(() => {
    const controller = new AbortController();
    reload(controller.signal).catch(() => {});
    return () => controller.abort();
  }, [reload]);
  useResourceUpdates(
    (change) => {
      const { sections, base } = sectionsForChange(change, activeSections());
      return sections.length || base
        ? fetchSections(sections, { base }).catch(() => {})
        : undefined;
    },
    PORTAL_RESOURCES,
    !busy,
  );
  const act = async (path, options = {}) => {
    if (lock.current) return null;
    lock.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await portalRequest(path, options);
      try {
        await reload();
        setNotice("Đã lưu thành công");
      } catch (e) {
        setError(`Đã lưu, nhưng chưa tải lại được dữ liệu: ${e.message}`);
      }
      return result;
    } catch (e) {
      setError(e.message);
      return null;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  const download = async (id) => {
    try {
      const { blob, name } = await portalRequest(`/files/${id}`, {
        download: true,
      });
      const url = URL.createObjectURL(blob),
        link = document.createElement("a");
      link.href = url;
      link.download = name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setError(e.message);
    }
  };
  return (
    <Context.Provider
      value={{
        data,
        reminders,
        avatarUrl,
        act,
        busy,
        download,
        reload,
        register,
        sectionErrors,
        setError,
        realtimeStatus,
      }}
    >
      <div className="portal-status" aria-live="polite">
        <p className={`portal-realtime is-${realtimeStatus}`}>
          {realtimeStatus === "live"
            ? "Đang đồng bộ trực tiếp"
            : realtimeStatus === "connecting"
              ? "Đang kết nối đồng bộ…"
              : "Đang kết nối lại · Tạm cập nhật mỗi 30 giây"}
        </p>
        {(error || baseError) && (
          <div role="alert" className="portal-error">
            {error || baseError}{" "}
            <button onClick={() => reload().catch(() => {})}>Thử lại</button>
            <button
              onClick={() => {
                clearAuthSession();
                window.location.assign(localizedLoginPath());
              }}
            >
              Đăng xuất
            </button>
          </div>
        )}
        {data &&
          Object.keys(sectionErrors)
            .filter((key) => sectionErrors[key] && consumers.current.has(key))
            .map((key) => (
              <div key={key} role="alert" className="portal-error">
                {sectionErrors[key]}{" "}
                <button
                  id={`error-${key}`}
                  onClick={() => fetchSections([key]).catch(() => {})}
                >
                  Thử lại
                </button>
              </div>
            ))}
        {notice && <div className="portal-notice">{notice}</div>}
      </div>
      {data
        ? children
        : !error &&
          !baseError && (
            <p className="portal-loading" role="status">
              Đang tải dữ liệu…
            </p>
          )}
    </Context.Provider>
  );
}

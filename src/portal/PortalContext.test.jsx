import React from "react";
import "@testing-library/jest-dom/vitest";
import { clearAuthSession } from "../services/authSession.js";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { Header } from "../components/Layout/Header.jsx";
import { PortalScreen } from "./PortalScreen.jsx";
import { fireEvent, act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SECTION_LOADERS } from "./portalLoaders.js";
import { PortalProvider } from "./PortalContext.jsx";
import { usePortal, usePortalSections } from "./portalStore.js";
import { mergeSnapshot, sectionsForChange, sectionsForMode } from "./portalSections.js";

globalThis.React = React;
const mocks = vi.hoisted(() => ({ onChange: null }));
vi.mock("../services/realtime.js", () => ({
  PORTAL_RESOURCES: [],
  useUpdatesConnection: () => "live",
  useResourceUpdates: (callback) => {
    mocks.onChange = callback;
  },
}));
vi.mock("./useScheduleReminders.js", () => ({ useScheduleReminders: () => {} }));

vi.mock("../services/authSession.js", () => ({ clearAuthSession: vi.fn() }));
const profile = { id: "staff-1", name: "Cô A", userType: "TEACHER" };
const row = (id) => ({ id });
const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
const portal = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("../services/api.js", () => ({ api }));
vi.mock("../services/portalApi.js", async (importOriginal) => ({
  ...(await importOriginal()),
  portalRequest: (...args) => portal.request(...args),
}));
// Mỗi route GET trả một dòng; tên route ghi lại để kiểm tra màn gọi đúng API.
const routes = () => api.get.mock.calls.map(([path]) => path);
const portalRoutes = () => portal.request.mock.calls.map(([path]) => path);

function Screen({ sections }) {
  const ready = usePortalSections(sections);
  const { data } = usePortal();
  return <p>{ready ? `ready:${sections.map((s) => data[s].length).join(",")}` : "loading"}</p>;
}
beforeEach(() => {
  api.get.mockImplementation(async (path) => ({
    page: 1,
    size: 100,
    total: 1,
    data: [{ id: `${path.slice(1)}-1`, name: "Lớp 1", classId: "class-1" }],
  }));
  portal.request.mockImplementation(async (path) =>
    path === "/profile"
      ? profile
      : { records: [{ id: "r1", kind: "lesson", content: {} }], files: [] },
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

function Counts() {
  const { data } = usePortal();
  const ready = usePortalSections(["schedules", "notifications"]);
  if (!ready) return <p role="status">Đang tải dữ liệu…</p>;
  return <p>counts:{data.schedules.length},{data.notifications.length}</p>;
}

it.each(["initial", "realtime"])(
  "chờ đủ dữ liệu khi %s trả về trước",
  async (first) => {
    const initial = Promise.withResolvers();
    const realtime = Promise.withResolvers();
    const later = Promise.withResolvers();
    vi.spyOn(SECTION_LOADERS, "schedules")
      .mockReturnValueOnce(initial.promise)
      .mockReturnValueOnce(realtime.promise)
      .mockReturnValueOnce(later.promise);

    render(<PortalProvider><Counts /></PortalProvider>);
    const refresh = () => mocks.onChange({ resources: ["room"] });
    const update = refresh();
    const resolveInitial = () => initial.resolve({ schedules: [] });
    const resolveRealtime = () => {
      realtime.resolve({ schedules: [{ id: "new" }] });
      return update;
    };
    const [early, late] = first === "initial"
      ? [resolveInitial, resolveRealtime]
      : [resolveRealtime, resolveInitial];

    await act(async () => early());
    if (first === "initial") {
      expect(screen.getByRole("status")).toHaveTextContent("Đang tải dữ liệu");
      expect(screen.queryByText(/counts:/)).toBeNull();
    } else {
      expect(screen.getByText("counts:1,1")).toBeInTheDocument();
    }

    await act(async () => late());
    const counts = screen.getByText("counts:1,1");
    const pending = refresh();
    expect(counts).toBeInTheDocument();
    await act(async () => {
      later.resolve({ schedules: [] });
      await pending;
    });
    expect(screen.getByText("counts:0,1")).toBe(counts);
  },
);

describe("PortalProvider gọi route GET tương ứng từng màn", () => {
  it("layout gọi GET /notification, /schedule, /student, /homework; màn bài tập gọi /homework-submission", async () => {
    render(
      <PortalProvider>
        <Screen sections={["homework", "submissions"]} />
      </PortalProvider>,
    );
    await screen.findByText("ready:1,1");
    expect(portalRoutes()).toEqual(["/profile"]);
    expect(routes().sort()).toEqual(
      ["/class", "/notification", "/schedule", "/student", "/homework", "/homework-submission"].sort(),
    );
    expect(api.get).toHaveBeenCalledWith("/schedule", expect.objectContaining({ params: { page: 1, size: 100 } }));

    vi.clearAllMocks();
    await act(async () => mocks.onChange({ resources: ["score"], resync: false }));
    expect(api.get).not.toHaveBeenCalled();

    await act(async () => mocks.onChange({ resources: ["homework-submission"], resync: false }));
    expect(routes()).toEqual(["/homework-submission"]);

    vi.clearAllMocks();
    await act(async () => mocks.onChange({ resources: ["class"], resync: false }));
    expect(portalRoutes()).toEqual(["/profile"]);
    expect(routes()).toContain("/class");
  });

  it("records dùng route portal; đọc hết các trang của route CRUD", async () => {
    api.get.mockImplementation(async (path, { params }) => ({
      page: params.page,
      size: 100,
      total: path === "/student" ? 150 : 1,
      data: path === "/student"
        ? Array.from({ length: params.page === 1 ? 100 : 50 }, (_, i) => ({ id: `s-${params.page}-${i}` }))
        : [{ id: `${path.slice(1)}-1`, name: "Lớp 1" }],
    }));
    render(
      <PortalProvider>
        <Screen sections={["records", "students"]} />
      </PortalProvider>,
    );
    await screen.findByText("ready:1,150");
    expect(portalRoutes()).toEqual(expect.arrayContaining(["/profile", "/records"]));
    expect(api.get.mock.calls.filter(([path]) => path === "/student").map(([, o]) => o.params.page)).toEqual([1, 2]);
  });

  it("rời màn thì ngừng đồng bộ phần của màn đó", async () => {
    const view = render(
      <PortalProvider>
        <Screen sections={["scores"]} />
      </PortalProvider>,
    );
    await screen.findByText("ready:1");
    view.rerender(
      <PortalProvider>
        <p>Thư viện</p>
      </PortalProvider>,
    );
    vi.clearAllMocks();
    await act(async () => mocks.onChange({ resources: ["score"], resync: false }));
    expect(api.get).not.toHaveBeenCalled();
    await act(async () => mocks.onChange({ resources: ["notification"], resync: false }));
    await waitFor(() => expect(routes()).toEqual(["/notification"]));
    vi.clearAllMocks();
    await act(async () => mocks.onChange({ resources: ["homework"] }));
    expect(routes()).toEqual(["/homework"]);
  });
});

describe("portalSections", () => {
  it("map màn hình và tài nguyên sang phần snapshot", () => {
    expect(sectionsForMode("profile", true)).toEqual([]);
    expect(sectionsForMode("grading", true)).toEqual(
      expect.arrayContaining(["homework", "submissions", "records", "students", "enrollments"]),
    );
    expect(sectionsForMode("lesson", true)).toEqual(expect.arrayContaining(["records", "documents"]));
    const active = ["notifications", "schedules", "records"];
    expect(sectionsForChange({ resources: ["schedule"] }, active)).toEqual({ sections: ["schedules", "records"], base: false });
    expect(sectionsForChange({ resources: ["payment"] }, active)).toEqual({ sections: [], base: false });
    expect(sectionsForChange({ resources: ["class"] }, active)).toEqual({ sections: active, base: true });
  });

  it("gộp phản hồi một phần, giữ phần khác và hợp nhất files", () => {
    const current = { profile, classes: [], homework: [row("h1")], files: [{ id: "f1" }] };
    const next = { profile, classes: [row("c1")], submissions: [row("s1")], files: [{ id: "f2" }] };
    const merged = mergeSnapshot(current, next, ["submissions"]);
    expect(merged.homework).toEqual([row("h1")]);
    expect(merged.submissions).toEqual([row("s1")]);
    expect(merged.files.map((f) => f.id)).toEqual(["f1", "f2"]);
    expect(mergeSnapshot(current, next, [], { base: false }).classes).toEqual([]);
  });
});

describe("Danh sách học sinh theo lớp", () => {
  async function openClass(fail) {
    const get = api.get.getMockImplementation();
    api.get.mockImplementation(async (path, options) => {
      if (path === "/document" && fail === path) return new Promise(() => {});
      if (path === "/student") {
        if (fail === path) {
          fail = null;
          throw new Error("offline");
        }
        return { total: 1, data: [{ id: "s1", name: "Nguyễn An" }] };
      }
      if (path === "/enrollment")
        return { total: 1, data: [{ id: "e1", classId: "class-1", studentId: "s1", isCurrent: fail !== "empty" }] };
      return get(path, options);
    });
    if (fail === "/records")
      portal.request.mockImplementation(async (path) => {
        if (path === "/records") throw new Error("offline");
        return profile;
      });
    render(<MemoryRouter><PortalProvider><PortalScreen mode="classes" /></PortalProvider></MemoryRouter>);
    fireEvent.click(await screen.findByText("Xem lớp"));
  }

  it.each(["/records", "/document"])("vẫn hiện học sinh khi không tải được %s", async (path) => {
    await openClass(path);
    expect(await screen.findByText("Nguyễn An")).toBeVisible();
    fireEvent.click(screen.getByText("Tài liệu"));
    if (path === "/records") expect(await screen.findByRole("alert")).toHaveTextContent("hồ sơ học tập");
    else expect(await screen.findByRole("status")).toHaveTextContent("Đang tải dữ liệu");
  });

  it("báo lỗi học sinh và tải lại đúng phần bị lỗi", async () => {
    await openClass("/student");
    expect(await screen.findByRole("alert")).toHaveTextContent("Không thể tải học sinh.");
    expect(screen.queryByText(/Lớp chưa có học sinh/)).toBeNull();
    vi.clearAllMocks();
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(await screen.findByText("Nguyễn An")).toBeVisible();
    expect(routes()).toEqual(["/student"]);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("chỉ báo trống khi không có ghi danh hiện tại", async () => {
    await openClass("empty");
    expect(await screen.findByText("Lớp chưa có học sinh đang ghi danh.")).toBeVisible();
  });
});

it("giữ cảnh báo đã lưu khi phần tải lại bị lỗi trước khi profile trả về", async () => {
  function Save() {
    const { act } = usePortal();
    return <button onClick={() => act("/save", { method: "POST" })}>Lưu</button>;
  }
  render(<PortalProvider><Save /></PortalProvider>);
  const save = await screen.findByText("Lưu");
  const base = Promise.withResolvers();
  portal.request.mockImplementation((path) => path === "/profile" ? base.promise : Promise.resolve({}));
  vi.spyOn(SECTION_LOADERS, "students").mockRejectedValueOnce(new Error("offline"));
  fireEvent.click(save);
  const message = await screen.findByText(/Đã lưu, nhưng chưa tải lại được dữ liệu/);
  await act(async () => base.resolve(profile));
  expect(message).toBeVisible();
  expect(screen.queryByText("Đã lưu thành công")).toBeNull();
});

function mountTeacher(mode) {
  return render(
    <MemoryRouter initialEntries={["/en/dashboard"]}>
      <Routes>
        <Route path="/en/login" element={<p>Login</p>} />
        <Route path="*" element={
          <PortalProvider>
            <Header />
            <PortalScreen mode={mode} />
          </PortalProvider>
        } />
      </Routes>
    </MemoryRouter>,
  );
}

it("chuông cộng nhắc bài, cuộn lại và bỏ nhắc khi nhận homework", async () => {
  const scroll = vi.fn();
  const startAt = new Date(Date.now() + 3600000).toISOString();
  vi.spyOn(SECTION_LOADERS, "schedules").mockResolvedValue({
    schedules: [{ id: "s", classId: "class-1", startAt }],
  });
  mountTeacher("dashboard");
  const link = await screen.findByRole("link", { name: "Giao bài tập" });
  expect(link).toHaveAttribute("href", "/en/lop-hoc-cua-toi?class=class-1&tab=homework");
  const section = document.getElementById("thong-bao");
  expect(section.querySelector("[data-i18n-skip]")).toHaveTextContent("Lớp 1");
  section.scrollIntoView = scroll;
  const bell = screen.getByRole("link", { name: "Thông báo (2), 1 chưa đọc, 1 nhắc giao bài tập" });
  expect(bell.querySelector(".teacher-unread")).toBeTruthy();
  fireEvent.click(bell);
  await waitFor(() => expect(scroll).toHaveBeenCalledTimes(1));
  fireEvent.click(bell);
  await waitFor(() => expect(scroll).toHaveBeenCalledTimes(2));
  vi.spyOn(SECTION_LOADERS, "homework").mockResolvedValue({
    homework: [{ id: "h", classId: "class-1", scheduleId: "s" }],
  });
  await act(async () => mocks.onChange({ resources: ["homework"] }));
  expect(link).not.toBeInTheDocument();
  expect(bell).toHaveAccessibleName("Thông báo (1), 1 chưa đọc, 0 nhắc giao bài tập");
  vi.spyOn(SECTION_LOADERS, "notifications").mockResolvedValue({ notifications: [] });
  await act(async () => mocks.onChange({ resources: ["notification"] }));
  expect(bell.querySelector(".teacher-unread")).toBeNull();
  expect(screen.getByText("Chưa có thông báo.")).toBeInTheDocument();
});

it("kiểm tra tệp, tải avatar một lần cho cả hai nơi và thu hồi URL", async () => {
  let avatarFileId;
  const blob = new Blob(["image"], { type: "application/octet-stream" });
  const create = vi.fn().mockReturnValueOnce("blob:first").mockReturnValueOnce("blob:second");
  const revoke = vi.fn();
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL = create;
    static revokeObjectURL = revoke;
  });
  portal.request.mockImplementation(async (path, options) => {
    if (path === "/profile/avatar") avatarFileId = options.body.get("file").name;
    if (path.startsWith("/files/")) return { blob };
    return { ...profile, avatarFileId };
  });
  const view = mountTeacher("profile");
  const input = await screen.findByLabelText("Đổi ảnh đại diện");
  expect(screen.getAllByText("CA")).toHaveLength(2);
  expect(screen.getByRole("link", { name: "Hồ sơ Cô A" })).toHaveAttribute("href", "/en/ho-so-ca-nhan");
  const choose = (file) => fireEvent.change(input, { target: { files: [file] } });
  choose(new File(["x"], "bad.svg", { type: "image/svg+xml" }));
  expect(screen.getByRole("alert")).toHaveTextContent("JPG");
  choose(new File([new Uint8Array(5 * 1024 * 1024 + 1)], "big.png", { type: "image/png" }));
  expect(screen.getByRole("alert")).toHaveTextContent("5 MB");
  expect(portalRoutes()).toEqual(["/profile"]);
  choose(new File(["x"], "a.png", { type: "image/png" }));
  await waitFor(() => expect(document.querySelectorAll('img[src="blob:first"]')).toHaveLength(2));
  expect(portal.request).toHaveBeenCalledWith("/profile/avatar", { method: "POST", body: expect.any(FormData) });
  expect(portal.request).toHaveBeenCalledWith("/files/a.png", expect.objectContaining({ download: true }));
  expect(create).toHaveBeenCalledExactlyOnceWith(blob);
  choose(new File(["y"], "b.webp", { type: "image/webp" }));
  await waitFor(() => expect(document.querySelectorAll('img[src="blob:second"]')).toHaveLength(2));
  expect(revoke).toHaveBeenCalledWith("blob:first");
  fireEvent.error(document.querySelector("img"));
  expect(screen.getByText("CA")).toBeInTheDocument();
  view.unmount();
  expect(revoke).toHaveBeenCalledWith("blob:second");
});

it("bỏ phản hồi avatar cũ khi đổi id và dùng chữ viết tắt nếu tải lỗi", async () => {
  const stale = Promise.withResolvers();
  portal.request.mockResolvedValueOnce({ ...profile, avatarFileId: "old" })
    .mockReturnValueOnce(stale.promise)
    .mockResolvedValueOnce({ ...profile, avatarFileId: "new" })
    .mockRejectedValueOnce(new Error("missing"));
  mountTeacher("profile");
  await screen.findByLabelText("Đổi ảnh đại diện");
  const signal = portal.request.mock.calls[1][1].signal;
  await act(async () => mocks.onChange({ resources: ["class"] }));
  expect(signal.aborted).toBe(true);
  await act(async () => stale.resolve({ blob: new Blob() }));
  expect(screen.getAllByText("CA")).toHaveLength(2);
});

async function passwordForm() {
  vi.spyOn(window, "alert").mockImplementation(() => {});
  mountTeacher("profile");
  const button = await screen.findByRole("button", { name: "Đổi mật khẩu" });
  const current = screen.getByLabelText("Mật khẩu hiện tại");
  expect(current).toHaveAttribute("autocomplete", "current-password");
  fireEvent.change(current, { target: { value: "old-value" } });
  return (value, confirm = value) => {
    fireEvent.change(screen.getByLabelText("Mật khẩu mới"), { target: { value } });
    fireEvent.change(screen.getByLabelText("Xác nhận mật khẩu mới"), { target: { value: confirm } });
    fireEvent.click(button);
  };
}

it("chặn mật khẩu ngắn, dài quá 72 byte, trùng hoặc xác nhận sai", async () => {
  const submit = await passwordForm();
  submit("short");
  expect(screen.getByRole("alert")).toHaveTextContent("8 ký tự");
  submit("ạ".repeat(25));
  expect(screen.getByRole("alert")).toHaveTextContent("72 byte");
  submit("old-value");
  expect(screen.getByRole("alert")).toHaveTextContent("phải khác");
  submit("new-value", "mismatch");
  expect(screen.getByRole("alert")).toHaveTextContent("không khớp");
  expect(api.post).not.toHaveBeenCalled();
});

it.each([[400, "Mật khẩu hiện tại không đúng"], [403, "Không có quyền"]])(
  "lỗi %i giữ phiên và cho phép nhập lại", async (status, message) => {
    api.post.mockRejectedValueOnce({ response: { status, data: { error: { message } } } });
    const submit = await passwordForm();
    submit("new-value");
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(clearAuthSession).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Đổi mật khẩu" })).toBeEnabled();
  },
);

it("đổi mật khẩu một lần, báo thu hồi mọi phiên và chuyển về login theo locale", async () => {
  const pending = Promise.withResolvers();
  api.post.mockReturnValueOnce(pending.promise);
  const submit = await passwordForm();
  submit("new-value");
  fireEvent.submit(screen.getByLabelText("Mật khẩu hiện tại").form);
  expect(api.post).toHaveBeenCalledExactlyOnceWith("/auth/staff/change-password", {
    currentPassword: "old-value", newPassword: "new-value",
  });
  await act(async () => pending.resolve({}));
  expect(window.alert).toHaveBeenCalledWith(expect.stringContaining("Tất cả phiên"));
  expect(clearAuthSession).toHaveBeenCalledOnce();
  expect(await screen.findByText("Login")).toBeInTheDocument();
});

it("hiển thị thông báo 401 trước khi đăng nhập lại", async () => {
  api.post.mockRejectedValueOnce({ response: { status: 401, data: { message: "Hết phiên" } } });
  const submit = await passwordForm();
  submit("new-value");
  expect(await screen.findByText("Login")).toBeInTheDocument();
  expect(window.alert).toHaveBeenCalledWith("Hết phiên");
  expect(clearAuthSession).toHaveBeenCalledOnce();
});

it("chuông cập nhật qua nửa đêm, hết nhắc khi bắt đầu và dọn timer", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-30T23:59:00+07:00"));
  vi.spyOn(SECTION_LOADERS, "notifications").mockResolvedValue({ notifications: [] });
  vi.spyOn(SECTION_LOADERS, "schedules").mockResolvedValue({
    schedules: [{ id: "s", classId: "class-1", startAt: "2027-01-01T00:00:00+07:00" }],
  });
  const clear = vi.spyOn(globalThis, "clearInterval");
  let view;
  await act(async () => { view = mountTeacher("dashboard"); });
  expect(screen.getByText("Chưa có thông báo.")).toBeInTheDocument();
  act(() => vi.advanceTimersByTime(60000));
  expect(screen.getByText("Giao bài tập")).toBeVisible();
  expect(screen.queryByText("Chưa có thông báo.")).toBeNull();
  expect(screen.queryByText("Đánh dấu đã đọc")).toBeNull();
  vi.setSystemTime(new Date("2026-12-31T23:59:00+07:00"));
  act(() => vi.advanceTimersByTime(60000));
  expect(screen.queryByText("Giao bài tập")).toBeNull();
  view.unmount();
  expect(clear).toHaveBeenCalled();
});

import React from "react";
import "@testing-library/jest-dom/vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
  act,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { PortalScreen } from "../PortalScreen.jsx";
import { PortalContext } from "../portalStore.js";
import { portalRequest } from "../../services/portalApi.js";
import { LessonDetail } from "./Review.jsx";
import HomeworkLessonReport from "./HomeworkLessonReport.jsx";
vi.mock("../../services/portalApi.js", () => ({ portalRequest: vi.fn() }));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

const submittedAt = "2026-11-02T07:00:00Z";
const quiz = {
  id: "q",
  classId: "c",
  kind: "exam",
  updatedAt: "2026-11-04",
  content: {
    title: "Đề toán",
    questions: [
      { prompt: "2 + 2", options: ["Ba", "Bốn"], answer: 1 },
      { prompt: "5 + 1", options: ["Sáu", "Bảy"], answer: 0 },
    ],
  },
};
function mount() {
  const students = ["An", "Bình", "Chi", "Dũng", "Hà"].map((id) => ({
    id,
    name: id,
    code: "HS-" + id,
  }));
  const data = {
    profile: { userType: "TEACHER" },
    students,
    classes: [
      { id: "c", name: "Toán 6" },
      { id: "d", name: "Lớp khác" },
    ],
    enrollments: students.map(({ id }) => ({
      studentId: id,
      classId: id === "Hà" ? "d" : "c",
      isCurrent: id !== "Dũng",
    })),
    courses: [],
    schedules: [],
    documents: [],
    classDocuments: [],
    homework: [
      { id: "h", title: "Phân số", classId: "c", deadline: "2026-11-01" },
      { id: "m", title: "Số thập phân", classId: "c" },
      { id: "l", title: "Chuẩn bị", classId: "c", lessonPlanId: "p" },
    ],
    submissions: ["An", "Bình", "Dũng"].map((studentId, i) => ({
      id: "s" + i,
      studentId,
      homeworkId: "h",
      submittedAt: i === 0 ? submittedAt : "2026-10-30",
      note: "Bài của " + studentId,
    })),
    files: [{ id: "f", fileName: "dapan.pdf" }],
    scores: [
      {
        id: "1",
        studentId: "An",
        classId: "c",
        title: "Kiểm tra tuần",
        score: 9,
        maxScore: 10,
      },
      { id: "2", classId: "d", studentId: "An", title: "Sai lớp" },
      { id: "3", classId: "c", studentId: "Chi", title: "Sai người" },
    ],
    records: [
      quiz,
      {
        id: "meta",
        kind: "submission-files",
        parentId: "s0",
        content: { text: "Bài đính kèm", fileIds: ["f"] },
      },
      ...["An", "An", "Bình"].map((ownerId, i) => ({
        id: "a" + i,
        ownerId,
        parentId: "q",
        classId: "c",
        kind: "attempt",
        content:
          i === 2
            ? {}
            : { score: 50 + i, submittedAt, answers: [0, -1], total: 2 },
      })),
      {
        id: "fb",
        kind: "feedback",
        classId: "c",
        ownerId: "An",
        content: { title: "Góp ý", body: "Rất tốt" },
      },
    ],
  };
  const save = vi.fn();
  render(
    <MemoryRouter>
      <PortalContext.Provider value={{ data, act: save }}>
        <PortalScreen mode="classes" />
      </PortalContext.Provider>
    </MemoryRouter>,
  );
  fireEvent.click(screen.getAllByText("Xem lớp")[0]);
  return save;
}
const click = (name) => fireEvent.click(screen.getByRole("button", { name }));
it("counts enrolled students once and separates late, submitted and missing work", () => {
  mount();
  click("Bài tập");
  expect(screen.getByText("Đã nộp 2/3")).toBeInTheDocument();
  fireEvent.click(screen.getAllByText("Xem bài làm")[0]);
  expect(screen.queryByText(/HS-Dũng/)).toBeNull();
  expect(screen.getByText("Nộp muộn")).toBeVisible();
  expect(screen.getByText("Bài của Bình")).toBeVisible();
  expect(screen.getByText("Tải dapan.pdf")).toBeVisible();
  expect(screen.getAllByRole("link", { name: "Chấm điểm" })[0]).toHaveAttribute(
    "href",
    "/vn/cham-diem",
  );
  click(/Chưa nộp.*1/);
  expect(screen.getByText(/HS-Chi/)).toBeVisible();
  expect(screen.queryByText(/HS-An/)).toBeNull();
});
it("uses the exam roster and reviews all attempts with answer labels and drift warnings", () => {
  mount();
  click("Quiz & đề thi");
  click("Xem bài làm");
  for (const label of ["Đã làm", "Đang làm", "Chưa làm"])
    expect(
      screen.getByRole("button", { name: new RegExp(label + ".*1") }),
    ).toBeVisible();
  expect(screen.queryByText(/HS-Hà/)).toBeNull();
  const reviews = screen.getAllByText("Xem bài làm");
  expect(reviews).toHaveLength(2);
  for (const summary of reviews) {
    fireEvent.click(summary);
    const view = within(summary.parentElement);
    expect(view.getByText(/Câu hỏi có thể khác/)).toBeVisible();
    expect(view.getByText("Chưa trả lời")).toBeVisible();
    expect(view.getByText("Học sinh chọn").parentElement).toHaveTextContent(
      "Ba",
    );
    expect(view.getAllByText("Đáp án đúng")[0].parentElement).toHaveTextContent(
      "Bốn",
    );
  }
});
it("grades in class, scopes results and clears unsaved edits on student change", async () => {
  const save = mount();
  portalRequest.mockRejectedValueOnce(new Error("offline"));
  click(/HS-An/);
  expect(screen.getByText("Bài đính kèm")).toBeVisible();
  expect(screen.getByText("Nộp muộn")).toBeVisible();
  expect(await screen.findByText("Không tải được")).toBeVisible();
  // Bài chưa tải được không bị tính là chưa làm.
  expect(screen.getByRole("button", { name: /Đã làm.*2/ })).toBeVisible();
  expect(screen.getByRole("button", { name: /Chưa làm.*1/ })).toBeVisible();
  expect(screen.getByText(/Kiểm tra tuần/)).toBeVisible();
  expect(screen.getByText(/Rất tốt/)).toBeVisible();
  expect(screen.queryByText(/Sai lớp|Sai người/)).toBeNull();
  fireEvent.change(screen.getByLabelText("Điểm /100"), {
    target: { value: "87" },
  });
  click("Lưu và trả bài");
  expect(save).toHaveBeenCalledWith("/submissions/s0/grade", {
    method: "PATCH",
    body: { score: 87, note: "", returned: true },
  });
  click("Thêm điểm số");
  expect(screen.getByLabelText("Học sinh")).toHaveValue("An");
  click("Hủy");
  portalRequest.mockResolvedValueOnce({
    studentId: "An", answered: 2, total: 2, score: 75, questions: [],
  });
  click("Thử lại");
  expect(await screen.findByText("Chuẩn bị: 75/100")).toBeVisible();
  expect(screen.getByRole("button", { name: /Đã làm.*3/ })).toBeVisible();
  click(/Chưa làm.*1/);
  expect(screen.queryByText("Bài đính kèm")).toBeNull();
  expect(screen.getByText("Số thập phân")).toBeVisible();
  click(/Tất cả.*4/);
  fireEvent.change(screen.getByLabelText("Điểm /100"), {
    target: { value: "93" },
  });
  click(/Danh sách học sinh/);
  portalRequest.mockRejectedValueOnce(
    Object.assign(new Error("404"), { status: 404 }),
  );
  click(/HS-Bình/);
  expect(await screen.findByText("Không được giao")).toBeVisible();
  expect(screen.getByLabelText("Điểm /100")).toHaveValue(null);
  expect(screen.queryByText(/Kiểm tra tuần/)).toBeNull();
});
it("filters snapshot states and loads all current answers safely with retry", async () => {
  const pairs = [
    { left: "Mèo", right: " A " },
    { left: "Chó", right: "A" },
    { left: "Cá", right: "B" },
  ];
  portalRequest
    .mockResolvedValueOnce({
      asOf: submittedAt,
      items: ["completed", "in_progress", "viewed", "unseen"].map(
        (state, i) => ({ studentId: String(i), state, name: "HS" + i }),
      ),
      readiness: [],
      results: [],
    })
    .mockRejectedValueOnce(Object.assign(new Error("404"), { status: 404 }))
    .mockResolvedValueOnce({
      studentId: "2",
      name: "HS2",
      questions: [
        {
          block: {
            id: 1,
            type: "quiz",
            body: "<img src=x>",
            title: "Câu trống",
          },
          values: null,
        },
        {
          block: { id: 2, type: "ordering", sequence: ["Một", "Hai"] },
          values: [1, 0],
        },
        { block: { id: 3, type: "matching", pairs }, values: [2, 0, 1] },
        { block: { id: 4, type: "group-sort", pairs }, values: [1, 1, 0] },
      ],
    });
  render(
    <MemoryRouter initialEntries={["/h"]}>
      <Routes>
        <Route path="/:homeworkId" element={<HomeworkLessonReport />} />
      </Routes>
    </MemoryRouter>,
  );
  await screen.findByText("HS0");
  click(/Chưa làm.*2/);
  expect(screen.queryByText("HS0")).toBeNull();
  fireEvent.click(screen.getAllByText("Xem bài làm")[0]);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    /máy chủ chưa hỗ trợ/,
  );
  click("Thử lại");
  expect(
    await screen.findByText(/Bài làm hiển thị đến hiện tại/),
  ).toBeVisible();
  expect(portalRequest).toHaveBeenCalledWith(
    "/homework/h/lesson/students/2",
    expect.anything(),
  );
  expect(screen.getByText("<img src=x>").parentElement).toHaveTextContent(
    "Chưa làm",
  );
  expect(document.querySelector("img")).toBeNull();
  expect(
    screen.getAllByText("Học sinh chọn")[0].parentElement,
  ).toHaveTextContent("Học sinh chọn Hai Đáp án đúng Một");
  expect(
    screen.getAllByText("Học sinh chọn").at(-1).parentElement,
  ).toHaveTextContent("Học sinh chọn A Đáp án đúng B");
});
it("ignores stale lesson responses", async () => {
  let finish;
  portalRequest
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    )
    .mockResolvedValueOnce({ studentId: "b", name: "Current", questions: [] });
  const view = render(<LessonDetail homeworkId="h" studentId="a" />);
  view.rerender(<LessonDetail homeworkId="h" studentId="b" />);
  await screen.findByText(/Current/);
  await act(async () =>
    finish({ studentId: "a", name: "Stale", questions: [] }),
  );
  expect(screen.queryByText(/Stale/)).toBeNull();
});

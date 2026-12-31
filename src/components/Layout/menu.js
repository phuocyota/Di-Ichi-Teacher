import {
  BookOpen,
  CalendarDays,
  CircleHelp,
  CheckSquare,
  ClipboardList,
  Film,
  GraduationCap,
  LayoutDashboard,
  NotebookTabs,
  Video,
} from "lucide-react";

export const menuItems = [
  {
    label: "Tổng quan",
    path: "/dashboard",
    icon: LayoutDashboard,
    badge: null,
  },
  { label: 'Giáo án của tôi', path: '/giao-an', icon: ClipboardList, badge: null },
  { label: 'Soạn giáo án', path: '/soan-giao-an', icon: NotebookTabs, badge: null },
  { label: 'Thư viện bài giảng', path: '/thu-vien-bai-giang', icon: BookOpen, badge: null },
  {
    label: "Lịch giảng dạy",
    path: "/lich-giang-day",
    icon: CalendarDays,
    badge: null,
  },
  {
    label: "Lớp học Online",
    path: "/lop-hoc-online",
    icon: Video,
    badge: null,
  },
  {
    label: "Bản ghi lớp học",
    path: "/ban-ghi-lop-hoc",
    icon: Film,
    badge: null,
  },
  {
    label: "Lớp học của tôi",
    path: "/lop-hoc-cua-toi",
    icon: GraduationCap,
    badge: null,
  },
  { label: "Chấm điểm", path: "/cham-diem", icon: CheckSquare, badge: null },
  {
    label: "Kết quả học tập",
    path: "/ket-qua-hoc-tap",
    icon: NotebookTabs,
    badge: null,
  },
  { label: "Hướng dẫn", path: "/huong-dan", icon: CircleHelp, badge: null },
];

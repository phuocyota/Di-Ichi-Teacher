import React from "react";
import { TeacherAvatar } from "../../portal/TeacherAvatar.jsx";
import { Bell, Menu } from "lucide-react";
import { usePortal } from "../../portal/portalStore.js";
import { Link } from "../../routes/localizedRouter.jsx";
import { LanguageSwitcher } from "../Common/LanguageSwitcher.jsx";

export const Header = ({ onMenu }) => {
  const { data, reminders = [] } = usePortal();
  const teacherName = data.profile.name;
  const unread = data.notifications?.filter((n) => !n.readAt).length ?? 0;
  const count = unread + reminders.length;
  return (
    <header className="teacher-header">
      <div className="flex min-w-0 items-center gap-3">
        <button
          className="teacher-icon-button lg:hidden"
          type="button"
          aria-label="Mở menu"
          onClick={onMenu}
        >
          <Menu size={20} />
        </button>
        <div className="min-w-0">
          <p className="teacher-eyebrow">Di-Ichi Teacher</p>
          <p className="teacher-welcome truncate" title={teacherName}>
            Xin chào, {teacherName}
          </p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <span>
          <LanguageSwitcher compact />
        </span>
        <Link
          to="/dashboard#thong-bao"
          className="teacher-icon-button teacher-notification"
          aria-label={`Thông báo (${count}), ${unread} chưa đọc, ${reminders.length} nhắc giao bài tập`}
        >
          <Bell size={19} />
          {count > 0 && <span className="teacher-unread" />}
        </Link>
        <Link
          to="/ho-so-ca-nhan"
          className="teacher-profile-link"
          aria-label={`Hồ sơ ${teacherName}`}
        >
          <TeacherAvatar />
          <span className="hidden sm:block">
            <strong className="block max-w-40 truncate">{teacherName}</strong>
            <small>Giáo viên</small>
          </span>
        </Link>
      </div>
    </header>
  );
};

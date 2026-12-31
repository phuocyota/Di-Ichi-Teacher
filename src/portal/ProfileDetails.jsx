import React, { useRef, useState } from "react";
import { useNavigate } from "../routes/localizedRouter.jsx";
import { localizedLoginPath } from "../i18n/localeRouting.js";
import i18n from "../i18n/i18n.js";
import { translateText } from "../i18n/translateText.js";
import { changeStaffPassword } from "../services/authApi.js";
import { clearAuthSession } from "../services/authSession.js";
import { usePortal } from "./portalStore.js";
import { TeacherAvatar } from "./TeacherAvatar.jsx";

const imageTypes = ["image/jpeg", "image/png", "image/webp"];

export function ProfileDetails() {
  const { data: { profile }, act, busy } = usePortal();
  const [error, setError] = useState("");
  const teacher = profile.userType === "TEACHER";

  function upload(event) {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file || busy) return;
    if (!imageTypes.includes(file.type) || file.size > 5 * 1024 * 1024) {
      setError("Vui lòng chọn ảnh JPG, PNG hoặc WEBP tối đa 5 MB.");
      return;
    }
    setError("");
    const body = new FormData();
    body.append("file", file);
    act("/profile/avatar", { method: "POST", body });
  }

  return (
    <div className="portal-grid">
      <section className="portal-card">
        <TeacherAvatar />
        <h2 data-i18n-skip>{profile.name}</h2>
        <p data-i18n-skip>{profile.email}</p>
        <p>{profile.phone || "Chưa có số điện thoại"}</p>
        <p>{teacher ? "Giáo viên" : "Học sinh"}</p>
        {teacher && (
          <label className="min-w-0">
            Đổi ảnh đại diện
            <input type="file" accept={imageTypes.join(",")} disabled={busy} onChange={upload} />
          </label>
        )}
        {error && <p role="alert" className="portal-error">{error}</p>}
      </section>
      {teacher && <ChangePassword />}
    </div>
  );
}

function ChangePassword() {
  const navigate = useNavigate();
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function signOut(message) {
    window.alert(translateText(message, i18n));
    clearAuthSession();
    navigate(localizedLoginPath(), { replace: true });
  }

  async function submit(event) {
    event.preventDefault();
    if (pending.current) return;
    const form = event.currentTarget;
    const { currentPassword, newPassword, confirmPassword } = Object.fromEntries(new FormData(form));
    if (Array.from(newPassword).length < 8)
      return setError("Mật khẩu mới cần ít nhất 8 ký tự.");
    if (new TextEncoder().encode(newPassword).length > 72)
      return setError("Mật khẩu mới không được vượt quá 72 byte UTF-8.");
    if (currentPassword === newPassword)
      return setError("Mật khẩu mới phải khác mật khẩu hiện tại.");
    if (confirmPassword !== newPassword)
      return setError("Xác nhận mật khẩu không khớp.");

    pending.current = true;
    setBusy(true);
    setError("");
    try {
      await changeStaffPassword({ currentPassword, newPassword });
    } catch (cause) {
      pending.current = false;
      setBusy(false);
      const response = cause.response;
      const detail = response?.data?.error?.message || response?.data?.message;
      const message = Array.isArray(detail) ? detail.join(" ") : detail;
      if (response?.status === 401)
        return signOut(message || "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
      setError(message || "Không đổi được mật khẩu. Vui lòng thử lại.");
      return;
    }
    form.reset();
    signOut("Đã đổi mật khẩu. Tất cả phiên đăng nhập đã kết thúc. Vui lòng đăng nhập lại.");
  }

  return (
    <form className="portal-card" onSubmit={submit}>
      <h2>Đổi mật khẩu</h2>
      <label>
        Mật khẩu hiện tại
        <input required type="password" name="currentPassword" autoComplete="current-password" disabled={busy} />
      </label>
      <label>
        Mật khẩu mới
        <input required type="password" name="newPassword" autoComplete="new-password" disabled={busy} />
      </label>
      <p className="portal-muted">Ít nhất 8 ký tự, tối đa 72 byte UTF-8.</p>
      <label>
        Xác nhận mật khẩu mới
        <input required type="password" name="confirmPassword" autoComplete="new-password" disabled={busy} />
      </label>
      {error && <p className="portal-error" role="alert">{error}</p>}
      <button className="primary" type="submit" disabled={busy}>Đổi mật khẩu</button>
    </form>
  );
}

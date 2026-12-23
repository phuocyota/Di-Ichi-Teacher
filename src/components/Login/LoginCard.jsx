import React from "react";
import { useState } from "react";
import { Link, useLocation, useNavigate } from "../../routes/localizedRouter.jsx";
import { toast } from "sonner";
import { Eye, EyeOff, LockKeyhole, Mail } from "lucide-react";
import logo from "../../assets/logo/LOGO_Diichi.webp";
import { Button } from "../Common/Button.jsx";
import { LanguageSwitcher } from "../Common/LanguageSwitcher.jsx";
import { loginStaff } from "../../services/authApi.js";
import { saveAuthSession } from "../../services/authSession.js";

export const LoginCard = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberLogin, setRememberLogin] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !password) {
      toast.error("Vui lòng nhập đầy đủ thông tin đăng nhập.");
      return;
    }

    setIsSubmitting(true);
    try {
      const session = await loginStaff({ email: normalizedEmail, password });
      if (!session?.accessToken) throw new Error("INVALID_LOGIN_RESPONSE");
      if (session.userType !== "TEACHER") throw new Error("TEACHER_REQUIRED");

      saveAuthSession(session, rememberLogin);
      toast.success("Đăng nhập thành công", {
        description: "Chào mừng bạn quay lại Di-Ichi Teacher Portal.",
      });
      navigate(location.state?.from || "/dashboard", { replace: true });
    } catch (error) {
      const backendMessage =
        error.response?.data?.error?.message || error.response?.data?.message;
      const description =
        error.response?.status === 401
          ? "Email hoặc mật khẩu không đúng."
          : error.message === "TEACHER_REQUIRED"
            ? "Vui lòng dùng tài khoản giáo viên."
            : backendMessage ||
              (error.message === "INVALID_LOGIN_RESPONSE"
                ? "Phản hồi đăng nhập không có access token."
                : error.response
                  ? "Không thể đăng nhập. Vui lòng thử lại."
                  : "Không thể kết nối máy chủ.");
      toast.error("Đăng nhập thất bại", { description });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section className="mx-auto w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-[var(--teacher-shadow)] md:p-8">
      <div className="mb-5 flex justify-end">
        <LanguageSwitcher />
      </div>

      <div className="text-center">
        <img
          className="mx-auto h-24 w-24 object-contain md:h-28 md:w-28"
          src={logo}
          alt="Di-Ichi"
        />
        <h1 className="mt-5 text-2xl font-semibold text-brand-navy">
          Đăng nhập giáo viên
        </h1>
        <p className="mt-2 text-sm text-slate-500">
          Truy cập Di-Ichi Teacher để quản lý lớp học và lịch giảng dạy.
        </p>
      </div>

      <form className="mt-7 space-y-4" onSubmit={handleSubmit}>
        <label className="block">
          <span className="text-sm font-semibold text-slate-700">Email</span>
          <div className="mt-2 flex h-12 items-center gap-3 rounded-xl border border-slate-300 bg-white px-4 focus-within:border-brand-hover focus-within:ring-4 focus-within:ring-brand-focus">
            <Mail size={18} className="text-slate-500" />
            <input
              className="min-w-0 flex-1 bg-transparent text-sm placeholder:text-slate-500 outline-none"
              onChange={(event) => setEmail(event.target.value)}
              placeholder="teacher@di-ichi.edu.vn"
              type="email"
              value={email}
            />
          </div>
        </label>

        <label className="block">
          <span className="text-sm font-semibold text-slate-700">Mật khẩu</span>
          <div className="mt-2 flex h-12 items-center gap-3 rounded-xl border border-slate-300 bg-white px-4 focus-within:border-brand-hover focus-within:ring-4 focus-within:ring-brand-focus">
            <LockKeyhole size={18} className="text-slate-500" />
            <input
              className="min-w-0 flex-1 bg-transparent text-sm placeholder:text-slate-500 outline-none"
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Nhập mật khẩu"
              type={showPassword ? "text" : "password"}
              value={password}
            />
            <button
              type="button"
              className="grid h-11 w-11 place-items-center rounded-lg text-slate-500 transition-colors motion-reduce:transition-none hover:bg-brand-soft hover:text-brand-ink"
              onClick={() => setShowPassword((current) => !current)}
              aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
            >
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
        </label>

        <div className="flex items-center justify-between gap-3 text-sm">
          <label className="flex items-center gap-2 font-semibold text-slate-600">
            <input
              className="h-4 w-4 rounded border-slate-300 accent-brand"
              checked={rememberLogin}
              onChange={(event) => setRememberLogin(event.target.checked)}
              type="checkbox"
            />
            Ghi nhớ đăng nhập
          </label>
          <button
            className="min-h-11 font-semibold text-brand-ink"
            type="button"
            onClick={() =>
              toast.info("Khôi phục mật khẩu", {
                description:
                  "Vui lòng liên hệ quản trị viên trung tâm để được đặt lại mật khẩu.",
              })
            }
          >
            Quên mật khẩu?
          </button>
        </div>

        <Button className="w-full" disabled={isSubmitting} type="submit">
          {isSubmitting ? "Đang đăng nhập..." : "Đăng nhập"}
        </Button>
      </form>
      <Link
        to="/huong-dan"
        className="mt-4 block rounded-md py-2 text-center text-sm font-semibold text-brand-ink underline underline-offset-4 hover:text-brand-navy"
      >
        Hướng dẫn
      </Link>
    </section>
  );
};

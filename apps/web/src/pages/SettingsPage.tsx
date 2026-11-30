import { Eye, EyeOff, KeyRound, Save, ShieldCheck, UserRound } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import OtpInput from "@/components/OtpInput";
import { apiErrorMessage, completeChangePassword, getSession, requestChangePasswordOtp, updateProfile, verifyChangePasswordOtp } from "@/lib/auth";
import { LIMITS } from "@/config/limits";
import type { Session } from "@/lib/types";

type PasswordField = "current" | "next" | "confirm";

export default function SettingsPage() {
  const navigate = useNavigate();
  const [session, setSession] = useState<Session | null>(() => getSession());
  const [displayName, setDisplayName] = useState(() => getSession()?.display_name ?? "");
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileSuccess, setProfileSuccess] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [passwords, setPasswords] = useState({ current: "", next: "", confirm: "" });
  const [visible, setVisible] = useState<Record<PasswordField, boolean>>({ current: false, next: false, confirm: false });
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [otpRequested, setOtpRequested] = useState(false);
  const [otp, setOtp] = useState<string[]>(Array(6).fill(""));
  const [resendAt, setResendAt] = useState(0);
  const [cooldown, setCooldown] = useState(0);
  const [recoveryProof, setRecoveryProof] = useState<string | null>(null);

  useEffect(() => {
    if (!resendAt) return;
    const interval = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((resendAt - Date.now()) / 1000));
      setCooldown(remaining);
      if (remaining === 0) setResendAt(0);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [resendAt]);

  if (!session) return null;

  async function saveProfile(event: FormEvent) {
    event.preventDefault();
    setProfileError(null);
    setProfileSuccess(false);
    const value = displayName.trim();
    if (!value) {
      setProfileError("Tên hiển thị không được để trống.");
      return;
    }
    if (value.length > 100) {
      setProfileError("Tên hiển thị tối đa 100 ký tự.");
      return;
    }
    setProfileSaving(true);
    try {
      const nextSession = await updateProfile(value);
      setSession(nextSession);
      setDisplayName(nextSession.display_name ?? "");
      setProfileSuccess(true);
    } catch (error) {
      setProfileError(apiErrorMessage(error));
    } finally {
      setProfileSaving(false);
    }
  }

  async function savePassword(event: FormEvent) {
    event.preventDefault();
    setPasswordError(null);
    if (!recoveryProof) {
      if (!otpRequested) {
        if (passwords.next.length < LIMITS.minPasswordLength) {
          setPasswordError(`Mật khẩu mới phải có ít nhất ${LIMITS.minPasswordLength} ký tự.`);
          return;
        }
        if (passwords.next !== passwords.confirm) {
          setPasswordError("Mật khẩu mới và xác nhận không khớp.");
          return;
        }
        setPasswordSaving(true);
        try {
          await requestChangePasswordOtp(passwords.current, passwords.next, passwords.confirm);
          setOtpRequested(true);
          setResendAt(Date.now() + 60000);
          setCooldown(60);
        } catch (error) {
          setPasswordError(apiErrorMessage(error));
        } finally {
          setPasswordSaving(false);
        }
        return;
      }

      const code = otp.join("");
      if (!/^\d{6}$/.test(code)) {
        setPasswordError("Mã xác nhận gồm 6 chữ số.");
        return;
      }
      setPasswordSaving(true);
      try {
        const proof = await verifyChangePasswordOtp(code);
        setRecoveryProof(proof);
        await completeChangePassword(proof, passwords.next);
        navigate("/auth", { replace: true, state: { message: "Mật khẩu đã được cập nhật. Vui lòng đăng nhập lại." } });
      } catch (error) {
        setPasswordError(apiErrorMessage(error));
        setPasswordSaving(false);
      }
      return;
    }

    setPasswordSaving(true);
    try {
      await completeChangePassword(recoveryProof, passwords.next);
      navigate("/auth", { replace: true, state: { message: "Mật khẩu đã được cập nhật. Vui lòng đăng nhập lại." } });
    } catch (error) {
      setPasswordError(apiErrorMessage(error));
      setPasswordSaving(false);
    }
  }

  async function resendPasswordOtp() {
    if (cooldown > 0 || passwordSaving) return;
    setPasswordError(null);
    setPasswordSaving(true);
    try {
      await requestChangePasswordOtp(passwords.current, passwords.next, passwords.confirm);
      setOtp(Array(6).fill(""));
      setRecoveryProof(null);
      setResendAt(Date.now() + 60000);
      setCooldown(60);
    } catch (error) {
      setPasswordError(apiErrorMessage(error));
    } finally {
      setPasswordSaving(false);
    }
  }

  function passwordInput(field: PasswordField, label: string, autocomplete: string) {
    return (
      <label className="docite-settings__field">
        <span>{label}</span>
        <span className="docite-settings__password-input">
          <input
            className="docite-field w-full px-3"
            type={visible[field] ? "text" : "password"}
            value={passwords[field]}
            autoComplete={autocomplete}
            onChange={(event) => setPasswords((current) => ({ ...current, [field]: event.target.value }))}
          />
          <button
            type="button"
            className="docite-settings__password-toggle"
            aria-label={visible[field] ? `Ẩn ${label.toLowerCase()}` : `Hiện ${label.toLowerCase()}`}
            onClick={() => setVisible((current) => ({ ...current, [field]: !current[field] }))}
          >
            {visible[field] ? <EyeOff size={17} /> : <Eye size={17} />}
          </button>
        </span>
      </label>
    );
  }

  return (
    <div className="docite-page docite-settings">
      <header className="docite-page__header">
        <div className="docite-page__header-copy">
          <p className="docite-page__eyebrow">Tài khoản</p>
          <h1 className="docite-page__title">Cài đặt tài khoản</h1>
          <p className="docite-page__description">Quản lý thông tin cá nhân và bảo mật đăng nhập của bạn.</p>
        </div>
      </header>

      <section className="docite-panel docite-panel--padded docite-settings__card" aria-labelledby="profile-title">
        <div className="docite-settings__card-heading">
          <span className="docite-settings__icon"><UserRound size={18} /></span>
          <div><h2 id="profile-title">Hồ sơ cá nhân</h2><p>Cập nhật cách tên của bạn hiển thị trong Docite.</p></div>
        </div>
        <form onSubmit={saveProfile} className="docite-settings__form">
          <label className="docite-settings__field"><span>Tên hiển thị</span><input className="docite-field w-full px-3" maxLength={100} value={displayName} onChange={(event) => { setDisplayName(event.target.value); setProfileSuccess(false); }} /></label>
          <label className="docite-settings__field"><span>Email</span><input className="docite-field w-full px-3" value={session.email} readOnly aria-readonly="true" /></label>
          <label className="docite-settings__field"><span>Vai trò</span><input className="docite-field w-full px-3" value={session.role === "admin" ? "Quản trị viên (Admin)" : "Thành viên (Member)"} readOnly aria-readonly="true" /></label>
          {profileError && <p className="docite-settings__message docite-settings__message--error" role="alert">{profileError}</p>}
          {profileSuccess && <p className="docite-settings__message docite-settings__message--success" role="status">Đã lưu thay đổi hồ sơ.</p>}
          <button type="submit" disabled={profileSaving} className="docite-btn docite-btn--primary docite-btn--md"><Save size={16} />{profileSaving ? "Đang lưu…" : "Lưu thay đổi"}</button>
        </form>
      </section>

      <section className="docite-panel docite-panel--padded docite-settings__card" aria-labelledby="security-title">
        <div className="docite-settings__card-heading"><span className="docite-settings__icon"><ShieldCheck size={18} /></span><div><h2 id="security-title">Bảo mật</h2><p>Đổi mật khẩu để bảo vệ tài khoản của bạn.</p></div></div>
        <form onSubmit={savePassword} className="docite-settings__form">
          {passwordInput("current", "Mật khẩu hiện tại", "current-password")}
          {passwordInput("next", "Mật khẩu mới", "new-password")}
          {passwordInput("confirm", "Xác nhận mật khẩu mới", "new-password")}
          <p className="docite-settings__hint"><KeyRound size={15} /> Mật khẩu mới cần có ít nhất {LIMITS.minPasswordLength} ký tự.</p>
          {passwordError && <p className="docite-settings__message docite-settings__message--error" role="alert">{passwordError}</p>}
          {otpRequested && !recoveryProof && (
            <>
              <div className="docite-settings__field">
                <span>Mã xác nhận email</span>
                <p className="docite-settings__hint">Nhập mã 6 chữ số đã gửi đến email của bạn.</p>
                <OtpInput value={otp} onChange={setOtp} autoFocus disabled={passwordSaving} />
              </div>
              <button
                type="button"
                disabled={passwordSaving || cooldown > 0}
                onClick={resendPasswordOtp}
                className="docite-btn docite-btn--secondary docite-btn--md"
              >
                {cooldown > 0 ? `Gửi lại sau ${cooldown}s` : "Gửi lại mã"}
              </button>
            </>
          )}
          <button type="submit" disabled={passwordSaving} className="docite-btn docite-btn--primary docite-btn--md">{passwordSaving ? (otpRequested ? "Đang xác nhận…" : "Đang gửi mã…") : (otpRequested ? "Xác nhận mã và đổi mật khẩu" : "Đổi mật khẩu")}</button>
        </form>
      </section>
    </div>
  );
}

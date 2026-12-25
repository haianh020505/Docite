import { useEffect, useState } from "react";
import OtpInput from "@/components/OtpInput";
import { ArrowLeft, Building2, Eye, EyeOff, KeyRound, LockKeyhole, Mail, ShieldCheck, Sparkles } from "lucide-react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { DociteLogo } from "@/components/DociteLogo";
import {
  apiErrorMessage,
  getSession,
  login,
  registerTenant,
  registerWithInvite,
  requestPasswordReset,
  resetPassword,
  restoreSession,
  verifyPasswordResetOtp,
  type AuthState,
} from "@/lib/auth";
import { LIMITS } from "@/config/limits";

type Tab = "login" | "register" | "invite";
type RecoveryStep = "email" | "otp" | "password" | null;

const tabs: { id: Tab; label: string; shortLabel: string; description: string }[] = [
  { id: "login", label: "Đăng nhập", shortLabel: "Đăng nhập", description: "Trở lại không gian làm việc của bạn." },
  { id: "register", label: "Tạo tổ chức mới", shortLabel: "Tạo tổ chức", description: "Thiết lập kho tài liệu riêng cho tổ chức." },
  { id: "invite", label: "Gia nhập bằng mã mời", shortLabel: "Mã mời", description: "Tham gia tổ chức qua mã được gửi nội bộ." },
];

export default function AuthPage() {
  const navigate = useNavigate();
  const state = useLocation().state as AuthState;
  const [searchParams] = useSearchParams();
  const initialTab: Tab = searchParams.get("tab") === "register" ? "register" : searchParams.get("tab") === "invite" ? "invite" : "login";
  const [tab, setTab] = useState<Tab>(initialTab);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [tenantName, setTenantName] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [invalidFields, setInvalidFields] = useState<string[]>([]);
  const [recoveryStep, setRecoveryStep] = useState<RecoveryStep>(searchParams.get("recovery") === "1" ? "email" : null);
  const [otp, setOtp] = useState<string[]>(Array(6).fill(""));
  const [recoveryProof, setRecoveryProof] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [resendAt, setResendAt] = useState(0);
  const [cooldown, setCooldown] = useState(0);
  const [recoveryNotice, setRecoveryNotice] = useState<string | null>(state?.message ?? null);
  // After a sign-out that failed, the old session must not come back by itself.
  // Decided once, on arrival: signing in here must not count as already signed in.
  const [skippable] = useState(() => searchParams.get("tab") !== "invite" && !searchParams.get("recovery") && (!state?.signedOut || getSession() !== null));
  // Nothing can be sent until the old session is known to be gone, or it could replace the new one.
  const [restoring, setRestoring] = useState(skippable);

  useEffect(() => {
    if (!skippable) return;
    let active = true;
    void restoreSession().then((restored) => {
      if (!active) return;
      if (restored) navigate(state?.from ?? "/app/chat", { replace: true });
      else setRestoring(false);
    });
    return () => {
      active = false;
    };
  }, [navigate, skippable, state?.from]);

  const passwordTooShort = password.length > 0 && password.length < LIMITS.minPasswordLength;
  const passwordMessageId = "auth-password-message";
  const passwordTooShortMessage = `Mật khẩu cần tối thiểu ${LIMITS.minPasswordLength} ký tự.`;
  const passwordHint = passwordTooShort && (
    <small id={passwordMessageId} className="auth-field-hint auth-field-hint--error">
      {passwordTooShortMessage}
    </small>
  );
  const notice = recoveryNotice && (
    <div className="docite-auth__notice" role="status">
      {recoveryStep ? <Mail size={17} aria-hidden="true" /> : <LockKeyhole size={17} aria-hidden="true" />}
      <span>{recoveryNotice}</span>
    </div>
  );
  const activeTab = tabs.find((item) => item.id === tab) ?? tabs[0];
  const fieldClass = (field: string, base = "auth-field") => invalidFields.includes(field) ? `${base} auth-field--error` : base;

  useEffect(() => {
    if (!resendAt) return;
    const timer = window.setInterval(() => setCooldown((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [resendAt]);

  function goApp() {
    navigate(state?.from ?? "/app/chat");
  }

  function fail(message: string, fields: string[]) {
    setError(message);
    setInvalidFields(fields);
  }

  function resetAuthInputs() {
    setEmail("");
    setPassword("");
    setTenantName("");
    setInviteCode("");
    setShowPassword(false);
    setShowConfirmPassword(false);
    setError(null);
    setInvalidFields([]);
  }

  function clearRecovery() {
    resetAuthInputs();
    setRecoveryStep(null);
    setOtp(Array(6).fill(""));
    setRecoveryProof("");
    setConfirmation("");
    setRecoveryNotice(null);
    setResendAt(0);
    setCooldown(0);
  }

  function enterRecovery() {
    resetAuthInputs();
    setRecoveryStep("email");
    setRecoveryNotice(null);
  }

  async function onLogin(e: React.FormEvent) {
    e.preventDefault();
    const missing = [!email.trim() && "email", !password.trim() && "password"].filter(Boolean) as string[];
    if (missing.length) return fail("Vui lòng nhập đầy đủ email và mật khẩu.", missing);
    setSubmitting(true);
    setError(null);
    try {
      await login(email.trim(), password);
      goApp();
    } catch (submitError) {
      fail(apiErrorMessage(submitError), []);
    } finally {
      setSubmitting(false);
    }
  }

  async function onRegister(e: React.FormEvent) {
    e.preventDefault();
    const missing = [!tenantName.trim() && "tenant", !email.trim() && "email", !password.trim() && "password"].filter(Boolean) as string[];
    if (missing.length) return fail("Vui lòng điền đầy đủ tên tổ chức, email quản trị viên và mật khẩu.", missing);
    if (password.length < LIMITS.minPasswordLength) return fail(passwordTooShortMessage, ["password"]);
    setSubmitting(true);
    setError(null);
    try {
      await registerTenant(tenantName.trim(), email.trim(), password);
      goApp();
    } catch (submitError) {
      fail(apiErrorMessage(submitError), []);
    } finally {
      setSubmitting(false);
    }
  }

  async function onInvite(e: React.FormEvent) {
    e.preventDefault();
    const missing = [!inviteCode.trim() && "code", !email.trim() && "email", !password.trim() && "password"].filter(Boolean) as string[];
    if (missing.length) return fail("Vui lòng điền đầy đủ mã mời, email và mật khẩu.", missing);
    if (password.length < LIMITS.minPasswordLength) return fail(passwordTooShortMessage, ["password"]);
    setSubmitting(true);
    setError(null);
    try {
      await registerWithInvite(inviteCode.trim(), email.trim(), password);
      goApp();
    } catch (submitError) {
      fail(apiErrorMessage(submitError), []);
    } finally {
      setSubmitting(false);
    }
  }

  async function requestOtp(event: React.FormEvent) {
    event.preventDefault();
    if (!email.trim()) return fail("Vui lòng nhập email tài khoản.", ["recovery-email"]);
    setSubmitting(true);
    setError(null);
    try {
      await requestPasswordReset(email.trim());
      setRecoveryStep("otp");
      setResendAt(Date.now() + 60000);
      setCooldown(60);
      setRecoveryNotice("Nếu email tồn tại, mã xác nhận đã được gửi.");
    } catch (requestError) {
      setError(apiErrorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  }



  async function verifyOtp(event: React.FormEvent) {
    event.preventDefault();
    const code = otp.join("");
    if (code.length !== 6) return setError("Vui lòng nhập đủ 6 chữ số.");
    setSubmitting(true);
    setError(null);
    try {
      setRecoveryProof(await verifyPasswordResetOtp(email.trim(), code));
      setRecoveryStep("password");
      setRecoveryNotice(null);
    } catch (verifyError) {
      setError(apiErrorMessage(verifyError));
    } finally {
      setSubmitting(false);
    }
  }

  async function resendOtp() {
    if (cooldown > 0 || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await requestPasswordReset(email.trim());
      setOtp(Array(6).fill(""));
      setResendAt(Date.now() + 60000);
      setCooldown(60);
      setRecoveryNotice("Nếu email tồn tại, mã xác nhận mới đã được gửi.");
    } catch (requestError) {
      setError(apiErrorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  }

  async function submitNewPassword(event: React.FormEvent) {
    event.preventDefault();
    if (password.length < LIMITS.minPasswordLength) return setError(passwordTooShortMessage);
    if (password !== confirmation) return setError("Mật khẩu xác nhận không khớp.");
    setSubmitting(true);
    setError(null);
    try {
      await resetPassword(recoveryProof, password);
      clearRecovery();
      setTab("login");
      setRecoveryNotice("Mật khẩu đã được cập nhật. Vui lòng đăng nhập lại.");
      setPassword("");
    } catch (resetError) {
      setError(apiErrorMessage(resetError));
    } finally {
      setSubmitting(false);
    }
  }

  function selectTab(nextTab: Tab) {
    clearRecovery();
    resetAuthInputs();
    setTab(nextTab);
  }

  function recoveryContent() {
    if (recoveryStep === "email") {
      return (
        <form onSubmit={requestOtp} className="docite-auth__form">
          <div className="auth-field-group">
            <label htmlFor="recovery-email"><Mail size={15} aria-hidden="true" /> Email tài khoản</label>
            <input
              id="recovery-email"
              className="auth-field"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="ten.ban@tochuc.vn"
            />
          </div>
          <button type="submit" disabled={submitting} className="docite-btn docite-btn--primary docite-btn--full docite-btn--md">
            {submitting ? "Đang gửi…" : "Gửi mã xác nhận"}
          </button>
        </form>
      );
    }
    if (recoveryStep === "otp") {
      return (
        <form onSubmit={verifyOtp} className="docite-auth__form">
          <p className="docite-auth__hint">Nhập mã 6 chữ số đã gửi đến email của bạn.</p>
          <OtpInput value={otp} onChange={setOtp} autoFocus disabled={submitting} />
          <button type="submit" disabled={submitting} className="docite-btn docite-btn--primary docite-btn--full docite-btn--md">
            {submitting ? "Đang xác minh…" : "Xác minh mã"}
          </button>
          <button
            type="button"
            className="auth-forgot-link auth-link-button"
            disabled={cooldown > 0 || submitting}
            onClick={resendOtp}
          >
            {cooldown > 0 ? `Gửi lại sau ${cooldown}s` : "Gửi lại mã"}
          </button>
        </form>
      );
    }
    return (
      <form onSubmit={submitNewPassword} className="docite-auth__form">
        <div className="auth-field-group">
          <label htmlFor="recovery-password"><LockKeyhole size={15} aria-hidden="true" /> Mật khẩu mới</label>
          <div className="relative">
            <input
              id="recovery-password"
              className="auth-field pr-11"
              type={showPassword ? "text" : "password"}
              required
              minLength={LIMITS.minPasswordLength}
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder={`Tối thiểu ${LIMITS.minPasswordLength} ký tự`}
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 focus-visible:outline-2 focus-visible:outline-[var(--docite-accent)] rounded p-1 transition-colors cursor-pointer"
              aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </div>
        <div className="auth-field-group">
          <label htmlFor="recovery-confirm"><LockKeyhole size={15} aria-hidden="true" /> Nhập lại mật khẩu</label>
          <div className="relative">
            <input
              id="recovery-confirm"
              className="auth-field pr-11"
              type={showConfirmPassword ? "text" : "password"}
              required
              minLength={LIMITS.minPasswordLength}
              autoComplete="new-password"
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              placeholder="Nhập lại mật khẩu mới"
            />
            <button
              type="button"
              onClick={() => setShowConfirmPassword((prev) => !prev)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 focus-visible:outline-2 focus-visible:outline-[var(--docite-accent)] rounded p-1 transition-colors cursor-pointer"
              aria-label={showConfirmPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
            >
              {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </div>
        <button type="submit" disabled={submitting} className="docite-btn docite-btn--primary docite-btn--full docite-btn--md">
          {submitting ? "Đang cập nhật…" : "Đặt lại mật khẩu"}
        </button>
      </form>
    );
  }

  return (
    <main className="docite-auth docite-ambient-bg">
      <div className="docite-auth__orb docite-auth__orb--one" aria-hidden="true" />
      <div className="docite-auth__orb docite-auth__orb--two" aria-hidden="true" />
      <div className="docite-auth__layout">
        <section className="docite-auth__intro" aria-labelledby="auth-title">
          <Link to="/" className="docite-auth__back">
            <ArrowLeft size={16} aria-hidden="true" /> Quay lại trang chủ
          </Link>
          <div className="docite-auth__brand">
            <DociteLogo variant="full" size="lg" />
          </div>
          <div className="docite-auth__intro-copy">
            <p className="docite-auth__eyebrow"><Sparkles size={15} aria-hidden="true" /> Không gian tài liệu có căn cứ</p>
            <h1 id="auth-title">Mọi câu trả lời quan trọng, <strong>đều có nguồn.</strong></h1>
            <p>Đăng nhập để tiếp tục hỏi đáp trong kho tài liệu riêng của tổ chức — minh bạch, có trích dẫn và không trộn dữ liệu.</p>
          </div>
          <ul className="docite-auth__trust-list" aria-label="Điểm nổi bật của Docite">
            <li>
              <span className="docite-auth__trust-icon"><ShieldCheck size={17} aria-hidden="true" /></span>
              <span><strong>Cách ly theo tổ chức</strong><small>Danh tính đến từ phiên đăng nhập.</small></span>
            </li>
            <li>
              <span className="docite-auth__trust-icon"><Building2 size={17} aria-hidden="true" /></span>
              <span><strong>Kho PDF riêng</strong><small>Quản trị viên kiểm soát tài liệu nội bộ.</small></span>
            </li>
            <li>
              <span className="docite-auth__trust-icon"><KeyRound size={17} aria-hidden="true" /></span>
              <span><strong>Trích dẫn rõ ràng</strong><small>Tên tệp và số trang đi cùng câu trả lời.</small></span>
            </li>
          </ul>
        </section>

        <section className="docite-auth__card" aria-labelledby="auth-form-title">
          <div className="docite-auth__card-head">
            <div>
              <p className="docite-auth__kicker">{recoveryStep ? "Bảo vệ tài khoản" : "Bắt đầu trong vài phút"}</p>
              <h2 id="auth-form-title">
                {recoveryStep ? (
                  recoveryStep === "email" ? "Quên mật khẩu?" : recoveryStep === "otp" ? "Nhập mã xác nhận" : "Tạo mật khẩu mới"
                ) : activeTab.label}
              </h2>
              <p>{recoveryStep ? "Khôi phục quyền truy cập ngay trong cùng một cửa sổ." : activeTab.description}</p>
            </div>
            <span className="docite-auth__secure"><LockKeyhole size={14} aria-hidden="true" /> Riêng tư</span>
          </div>

          {recoveryStep ? (
            <>
              <button
                type="button"
                className="auth-recovery-back"
                onClick={recoveryStep === "email" ? clearRecovery : () => {
                  setRecoveryStep(recoveryStep === "password" ? "otp" : "email");
                  setError(null);
                }}
              >
                <ArrowLeft size={15} aria-hidden="true" /> {recoveryStep === "email" ? "Quay lại đăng nhập" : "Quay lại"}
              </button>
              {error && (
                <div className="docite-auth__error" role="alert">
                  <span className="docite-auth__error-mark">!</span>
                  <span>{error}</span>
                </div>
              )}
              {notice}
              {recoveryContent()}
            </>
          ) : (
            <>
              <div className="docite-auth__tabs" role="tablist" aria-label="Chọn cách truy cập">
                {tabs.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={tab === item.id}
                    onClick={() => selectTab(item.id)}
                    className={`docite-auth__tab ${tab === item.id ? "is-active" : ""}`}
                  >
                    <span className="docite-auth__tab-label">{item.label}</span>
                    <span className="docite-auth__tab-short">{item.shortLabel}</span>
                  </button>
                ))}
              </div>

              {error && (
                <div className="docite-auth__error" role="alert">
                  <span className="docite-auth__error-mark">!</span>
                  <span>{error}</span>
                </div>
              )}

              {notice}

              {tab === "login" && (
                <form onSubmit={onLogin} className="docite-auth__form">
                  <div className="auth-field-group">
                    <label htmlFor="login-email"><Mail size={15} aria-hidden="true" /> Email doanh nghiệp</label>
                    <input
                      id="login-email"
                      className={fieldClass("email")}
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      placeholder="ten.ban@tochuc.vn"
                    />
                  </div>

                  <div className="auth-field-group">
                    <label htmlFor="login-password"><LockKeyhole size={15} aria-hidden="true" /> Mật khẩu</label>
                    <div className="relative">
                      <input
                        id="login-password"
                        className={`${fieldClass("password")} pr-11`}
                        type={showPassword ? "text" : "password"}
                        required
                        autoComplete="current-password"
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        placeholder="Nhập mật khẩu của bạn"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 focus-visible:outline-2 focus-visible:outline-[var(--docite-accent)] rounded p-1 transition-colors cursor-pointer"
                        aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                      >
                        {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                    <button type="button" className="auth-forgot-link auth-link-button" onClick={enterRecovery}>
                      Quên mật khẩu?
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting || restoring}
                    className="docite-btn docite-btn--primary docite-btn--full docite-btn--md"
                  >
                    {submitting ? "Đang xử lý…" : "Đăng nhập vào không gian làm việc"} {!submitting && <span aria-hidden="true">→</span>}
                  </button>
                </form>
              )}

              {tab === "register" && (
                <form onSubmit={onRegister} className="docite-auth__form">
                  <div className="auth-field-group">
                    <label htmlFor="register-tenant"><Building2 size={15} aria-hidden="true" /> Tên tổ chức</label>
                    <input
                      id="register-tenant"
                      className={fieldClass("tenant")}
                      required
                      autoComplete="organization"
                      value={tenantName}
                      onChange={(event) => setTenantName(event.target.value)}
                      placeholder="Ví dụ: Tập đoàn Alpha"
                    />
                  </div>

                  <div className="auth-field-group">
                    <label htmlFor="register-email"><Mail size={15} aria-hidden="true" /> Email quản trị viên</label>
                    <input
                      id="register-email"
                      className={fieldClass("email")}
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      placeholder="admin@tochuc.vn"
                    />
                  </div>

                  <div className="auth-field-group">
                    <label htmlFor="register-password"><LockKeyhole size={15} aria-hidden="true" /> Mật khẩu</label>
                    <div className="relative">
                      <input
                        id="register-password"
                        className={`${fieldClass("password")} pr-11`}
                        type={showPassword ? "text" : "password"}
                        required
                        minLength={LIMITS.minPasswordLength}
                        autoComplete="new-password"
                        aria-invalid={passwordTooShort || undefined}
                        aria-describedby={passwordTooShort ? passwordMessageId : undefined}
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        placeholder={`Tối thiểu ${LIMITS.minPasswordLength} ký tự`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 focus-visible:outline-2 focus-visible:outline-[var(--docite-accent)] rounded p-1 transition-colors cursor-pointer"
                        aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                      >
                        {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                    {passwordHint}
                  </div>

                  <button
                    type="submit"
                    disabled={submitting || restoring}
                    className="docite-btn docite-btn--primary docite-btn--full docite-btn--md"
                  >
                    {submitting ? "Đang tạo tổ chức…" : "Tạo tổ chức và bắt đầu"}
                  </button>
                </form>
              )}

              {tab === "invite" && (
                <form onSubmit={onInvite} className="docite-auth__form">
                  <div className="auth-field-group">
                    <label htmlFor="invite-code"><KeyRound size={15} aria-hidden="true" /> Mã mời</label>
                    <input
                      id="invite-code"
                      className={fieldClass("code")}
                      required
                      autoComplete="off"
                      value={inviteCode}
                      onChange={(event) => setInviteCode(event.target.value)}
                      placeholder="Dán mã mời của bạn"
                    />
                  </div>

                  <div className="auth-field-group">
                    <label htmlFor="invite-email"><Mail size={15} aria-hidden="true" /> Email của bạn</label>
                    <input
                      id="invite-email"
                      className={fieldClass("email")}
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      placeholder="ten.ban@tochuc.vn"
                    />
                  </div>

                  <div className="auth-field-group">
                    <label htmlFor="invite-password"><LockKeyhole size={15} aria-hidden="true" /> Mật khẩu</label>
                    <div className="relative">
                      <input
                        id="invite-password"
                        className={`${fieldClass("password")} pr-11`}
                        type={showPassword ? "text" : "password"}
                        required
                        minLength={LIMITS.minPasswordLength}
                        autoComplete="new-password"
                        aria-invalid={passwordTooShort || undefined}
                        aria-describedby={passwordTooShort ? passwordMessageId : undefined}
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        placeholder={`Tối thiểu ${LIMITS.minPasswordLength} ký tự`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 focus-visible:outline-2 focus-visible:outline-[var(--docite-accent)] rounded p-1 transition-colors cursor-pointer"
                        aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                      >
                        {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                    {passwordHint}
                  </div>

                  <button
                    type="submit"
                    disabled={submitting || restoring}
                    className="docite-btn docite-btn--primary docite-btn--full docite-btn--md"
                  >
                    {submitting ? "Đang xử lý…" : "Gia nhập bằng mã mời"}
                  </button>
                </form>
              )}
            </>
          )}

          <p className="docite-auth__footer-note">
            Bằng cách tiếp tục, bạn sử dụng Docite trong phạm vi tài liệu được tổ chức cấp quyền.
          </p>
        </section>
      </div>
    </main>
  );
}

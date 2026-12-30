"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import axios from "axios";
import { useTranslation } from "react-i18next";
import LanguageSwitcher from "../LanguageSwitcher";
import Mascot, { BrandMark } from "../Mascot";
import FormScene from "../scene3d/FormScene";
import { safeNext } from "@/lib/redirect";
import { passwordScore } from "../../utils/password";
import "./Login.css";

export { passwordScore };

const MIN_PASSWORD_LENGTH = 8;

const STRENGTH = ["", "weak", "fair", "good", "strong"];

const EyeIcon = ({ crossed }) => (
  <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" focusable="false">
    <path d="M1.75 10S4.75 4.25 10 4.25 18.25 10 18.25 10 15.25 15.75 10 15.75 1.75 10 1.75 10z"
      fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    <circle cx="10" cy="10" r="2.75" fill="none" stroke="currentColor" strokeWidth="1.5" />
    {crossed && <path d="M3 17L17 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />}
  </svg>
);

const Field = ({ label, error, hint, children }) => {
  const id = useId();
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") || undefined;
  return (
    <div className={`auth-field${error ? " has-error" : ""}`}>
      <label className="auth-field__label" htmlFor={id}>{label}</label>
      {children({ id, "aria-describedby": describedBy, "aria-invalid": error ? true : undefined })}
      {hint && <div className="auth-field__hint" id={`${id}-hint`}>{hint}</div>}
      {error && <div className="auth-field__error" id={`${id}-error`}>{error}</div>}
    </div>
  );
};

const PasswordInput = React.forwardRef(({ onCapsLock, ...props }, ref) => {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(false);
  const checkCaps = (e) => onCapsLock?.(e.getModifierState?.("CapsLock") ?? false);
  return (
    <div className="auth-input-group">
      <input
        ref={ref}
        {...props}
        className="auth-input"
        type={visible ? "text" : "password"}
        onKeyDown={checkCaps}
        onKeyUp={checkCaps}
        onBlur={(e) => { onCapsLock?.(false); props.onBlur?.(e); }}
      />
      <button
        type="button"
        className="auth-input-group__toggle"
        aria-pressed={visible}
        aria-label={visible ? t("login.hidePassword") : t("login.showPassword")}
        title={visible ? t("login.hidePassword") : t("login.showPassword")}
        onClick={() => setVisible((v) => !v)}
      >
        <EyeIcon crossed={visible} />
      </button>
    </div>
  );
});

const SubmitButton = ({ pending, children, pendingLabel }) => (
  <button className="auth-submit" type="submit" disabled={pending} aria-busy={pending}>
    {pending && <span className="auth-submit__spinner" aria-hidden="true" />}
    <span>{pending ? pendingLabel : children}</span>
  </button>
);

const Notice = ({ kind, children }) =>
  children ? (
    <div className={`auth-notice auth-notice--${kind}`} role={kind === "error" ? "alert" : "status"}>
      {children}
    </div>
  ) : null;

const GOOGLE_ERRORS = ["googleFailed", "googleLink", "googleEmailTaken"];

// the "G" keeps its official colours
const GoogleIcon = () => (
  <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true" focusable="false">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>
);

const ACCOUNT_KEYS = ["username", "email", "password"];
// which field of the account each input fills
const FIELD_OF = { username: "username", email: "email", password: "password", "new-password": "password", "confirm-password": "password" };

/** google: whether signing in with Google is set up on the server */
function Login({ google = false }) {
  const { t } = useTranslation();
  const router = useRouter();
  const searchParams = useSearchParams();
  const tabsId = useId();

  // "/login?sign-up" opens the sign up form, anything else the sign in form
  const mode = searchParams.has("sign-up") ? "signUp" : "signIn";
  // ?next= is the page the user was sent away from; it is kept across tab switches
  const nextParam = searchParams.get("next");
  // set when Google sends the user back without a session
  const googleError = GOOGLE_ERRORS.find((code) => code === searchParams.get("error"));
  const setMode = (next) => {
    if (next === mode) return;
    const keep = nextParam ? `&next=${encodeURIComponent(nextParam)}` : "";
    router.replace(`/login?${next === "signUp" ? "sign-up" : "sign-in"}${keep}`, { scroll: false });
  };

  // sign in
  const emailRef = useRef(null);
  const passwordRef = useRef(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loginPending, setLoginPending] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [notice, setNotice] = useState("");

  // sign up
  const [username, setUsername] = useState("");
  const [userEmail, setUserEmail] = useState("");
  const [userPwd, setUserPwd] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [confirmTouched, setConfirmTouched] = useState(false);
  const confirmRef = useRef(null);
  const [registerError, setRegisterError] = useState("");
  const [registerPending, setRegisterPending] = useState(false);

  useEffect(() => {
    if (mode === "signIn") emailRef.current?.focus();
    // only on first render: switching tabs must not steal the focus from the tab list
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setLoginError("");
  }, [email, password]);

  useEffect(() => {
    setRegisterError("");
  }, [username, userEmail, userPwd, confirmPassword]);

  // the field in use, shown in the scene
  const [focus, setFocus] = useState(null);

  const mismatch = confirmPassword !== "" && userPwd !== confirmPassword;
  const score = passwordScore(userPwd);

  const login = (e) => {
    e.preventDefault();
    setNotice("");
    setLoginPending(true);
    // the session is stored by the server in an httpOnly cookie
    axios.post("/api/auth/login", { email, pwd: password }).then((response) => {
      if (!response.data.auth) {
        setLoginError(t("login.errors.loginFailed"));
        return;
      }
      router.replace(safeNext(nextParam));
      router.refresh();
    }).catch((err) => {
      console.log(err);
      if (!err?.response) setLoginError(t("login.errors.noServerResponse"));
      else if (err.response.status === 400) setLoginError(t("login.errors.missingCredentials"));
      else if (err.response.status === 401) setLoginError(t("login.errors.unauthorized"));
      else if (err.response.status === 429) setLoginError(t("login.errors.tooManyAttempts", { minutes: Math.max(1, Math.ceil((err.response.data?.retryAfter ?? 60) / 60)) }));
      else setLoginError(t("login.errors.loginFailed"));
    }).finally(() => setLoginPending(false));
  };

  const register = (e) => {
    e.preventDefault();
    if (userPwd !== confirmPassword) {
      setConfirmTouched(true);
      confirmRef.current?.focus();
      return;
    }
    setRegisterPending(true);
    axios.post("/api/auth/register", { username, pwd: userPwd, email: userEmail }).then(() => {
      // account created: carry the email over to the sign in form
      setEmail(userEmail);
      setPassword("");
      setUsername("");
      setUserEmail("");
      setUserPwd("");
      setConfirmPassword("");
      setConfirmTouched(false);
      setNotice(t("login.accountCreated"));
      setMode("signIn");
      setTimeout(() => passwordRef.current?.focus(), 0);
    }).catch((err) => {
      console.log(err);
      const code = err?.response?.data?.code;
      if (!err?.response) setRegisterError(t("login.errors.noServerResponse"));
      else if (code === "emailTaken") setRegisterError(t("login.errors.emailTaken"));
      else if (err.response.status === 429) setRegisterError(t("login.errors.tooManyAttempts", { minutes: Math.max(1, Math.ceil((err.response.data?.retryAfter ?? 60) / 60)) }));
      else if (code === "invalidData") setRegisterError(t("login.errors.invalidData", { min: MIN_PASSWORD_LENGTH }));
      else setRegisterError(t("login.errors.registrationFailed"));
    }).finally(() => setRegisterPending(false));
  };

  const onTabKeyDown = (e) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    const next = mode === "signIn" ? "signUp" : "signIn";
    setMode(next);
    document.getElementById(`${tabsId}-${next}`)?.focus();
  };

  const tab = (value, label) => (
    <button
      type="button"
      role="tab"
      id={`${tabsId}-${value}`}
      aria-selected={mode === value}
      aria-controls={`${tabsId}-panel`}
      tabIndex={mode === value ? 0 : -1}
      className="auth-tabs__tab"
      onClick={() => setMode(value)}
      onKeyDown={onTabKeyDown}
    >
      {label}
    </button>
  );

  // the scene only learns that a password is there, not what it is
  const mask = (pwd) => (pwd ? "••••••••" : "");
  const fields = mode === "signIn"
    ? { email, password: mask(password) }
    : { username, email: userEmail, password: mask(userPwd) };
  const failed = mode === "signIn" ? loginError || googleError : registerError;
  const status = failed ? "error" : mode === "signIn" && notice ? "success" : "idle";

  return (
    <div className="auth">
      <header className="auth-bar">
        <Link href="/" className="auth-brand">
          <BrandMark />
          {t("nav.logo")}
        </Link>
        <LanguageSwitcher />
      </header>

      <aside className="auth-showcase">
        <p className="auth-showcase__headline">{t("login.showcaseTitle")}</p>
        <FormScene names={ACCOUNT_KEYS} fields={fields} focus={focus} status={status} />
      </aside>

      <main className="auth-main">
        <Mascot pose="main" motion="none" className="auth-main__mascot" />
        <div
          className="auth-card"
          onFocus={(e) => setFocus(FIELD_OF[e.target.name] ?? null)}
          onBlur={() => setFocus(null)}
        >
          <div className={`auth-tabs is-${mode}`} role="tablist" aria-label={t("login.tabsLabel")}>
            <span className="auth-tabs__indicator" aria-hidden="true" />
            {tab("signIn", t("login.signIn"))}
            {tab("signUp", t("login.createAccount"))}
          </div>

          <div
            key={mode}
            className="auth-panel"
            role="tabpanel"
            id={`${tabsId}-panel`}
            aria-labelledby={`${tabsId}-${mode}`}
          >
            <h1 className="auth-title">{mode === "signIn" ? t("login.signInTitle") : t("login.signUpTitle")}</h1>
            <p className="auth-subtitle">{mode === "signIn" ? t("login.signInSubtitle") : t("login.signUpSubtitle")}</p>

            {googleError && !loginError && <Notice kind="error">{t(`login.errors.${googleError}`)}</Notice>}
            {google && (
              <>
                {/* a plain link: the route answers with a redirect to Google */}
                <a className="auth-google" href={`/api/auth/google?next=${encodeURIComponent(safeNext(nextParam))}`}>
                  <GoogleIcon />
                  {t("login.google")}
                </a>
                <p className="auth-or"><span>{t("login.or")}</span></p>
              </>
            )}

            {mode === "signIn" ? (
              <form className="auth-form" onSubmit={login}>
                <Notice kind="success">{notice}</Notice>
                <Field label={t("login.email")}>
                  {(a11y) => (
                    <input {...a11y} ref={emailRef} className="auth-input" type="email" name="email"
                      autoComplete="email" inputMode="email" required placeholder={t("login.emailPlaceholder")}
                      value={email} onChange={(e) => setEmail(e.target.value)} />
                  )}
                </Field>
                <Field label={t("login.password")} hint={capsLock ? t("login.capsLock") : undefined}>
                  {(a11y) => (
                    <PasswordInput {...a11y} ref={passwordRef} name="password" autoComplete="current-password"
                      required value={password} onCapsLock={setCapsLock}
                      onChange={(e) => setPassword(e.target.value)} />
                  )}
                </Field>
                <Notice kind="error">{loginError}</Notice>
                <SubmitButton pending={loginPending} pendingLabel={t("login.signingIn")}>{t("login.signIn")}</SubmitButton>
              </form>
            ) : (
              <form className="auth-form" onSubmit={register}>
                <Field label={t("login.userName")}>
                  {(a11y) => (
                    <input {...a11y} className="auth-input" type="text" name="username" autoComplete="username"
                      required autoCapitalize="none" spellCheck={false}
                      value={username} onChange={(e) => setUsername(e.target.value)} />
                  )}
                </Field>
                <Field label={t("login.email")}>
                  {(a11y) => (
                    <input {...a11y} className="auth-input" type="email" name="email" autoComplete="email"
                      inputMode="email" required placeholder={t("login.emailPlaceholder")}
                      value={userEmail} onChange={(e) => setUserEmail(e.target.value)} />
                  )}
                </Field>
                <Field
                  label={t("login.password")}
                  hint={capsLock ? t("login.capsLock") : t("login.passwordHint", { min: MIN_PASSWORD_LENGTH })}
                >
                  {(a11y) => (
                    <PasswordInput {...a11y} name="new-password" autoComplete="new-password" required
                      minLength={MIN_PASSWORD_LENGTH} value={userPwd} onCapsLock={setCapsLock}
                      onChange={(e) => setUserPwd(e.target.value)} />
                  )}
                </Field>
                {userPwd && (
                  <div className={`auth-strength is-${STRENGTH[score]}`}>
                    <div className="auth-strength__bars" aria-hidden="true">
                      {[1, 2, 3, 4].map((n) => <span key={n} className={n <= score ? "on" : ""} />)}
                    </div>
                    <span className="auth-strength__label" aria-live="polite">
                      {t(`login.strength.${STRENGTH[score]}`)}
                    </span>
                  </div>
                )}
                <Field
                  label={t("login.confirmPassword")}
                  error={confirmTouched && mismatch ? t("login.errors.passwordsMismatch") : undefined}
                >
                  {(a11y) => (
                    <PasswordInput {...a11y} ref={confirmRef} name="confirm-password" autoComplete="new-password" required
                      value={confirmPassword} onBlur={() => setConfirmTouched(true)}
                      onChange={(e) => setConfirmPassword(e.target.value)} />
                  )}
                </Field>
                <Notice kind="error">{registerError}</Notice>
                <SubmitButton pending={registerPending} pendingLabel={t("login.creatingAccount")}>{t("login.createAccount")}</SubmitButton>
              </form>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

export default Login;

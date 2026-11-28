import { useEffect, useId, useRef, useState } from "react";
import {
  BookOpen,
  ChevronDown,
  HeartPulse,
  Home,
  LoaderCircle,
  LogIn,
  LogOut,
  RefreshCw,
  UserRound,
  Wind,
} from "lucide-react";
import { pathnameIsHostedEcho, siteAccountClient } from "../sim/site-account";
import type { SiteAccount } from "../sim/site-account";
import "./account-menu.css";

const ACCOUNT_PAGE = "/pages/account.html?next=%2Fecho%2F";
const ROLES: Record<SiteAccount["role"], string> = {
  user: "کاربر",
  admin: "مدیر",
  secretary: "منشی",
};
type SessionStatus = "loading" | "authenticated" | "anonymous" | "unavailable";

/** Shared-site navigation, with no app-specific account or credential storage. */
export function SiteAccountMenu() {
  const [hosted] = useState(
    () =>
      typeof window !== "undefined" &&
      pathnameIsHostedEcho(window.location.pathname),
  );
  const [status, setStatus] = useState<SessionStatus>("loading");
  const [account, setAccount] = useState<SiteAccount | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [logoutFailed, setLogoutFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!hosted) return;
    let active = true;
    const load = async () => {
      try {
        const identity = await siteAccountClient.getSession();
        if (!active) return;
        setAccount(identity);
        setStatus(identity ? "authenticated" : "anonymous");
      } catch {
        if (active) setStatus("unavailable");
      }
    };
    void load();
    const update = () => {
      void load();
    };
    window.addEventListener("account:changed", update);
    window.addEventListener("focus", update);
    return () => {
      active = false;
      window.removeEventListener("account:changed", update);
      window.removeEventListener("focus", update);
    };
  }, [hosted, retry]);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target))
        setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  if (!hosted)
    return (
      <a className="site-account-standalone" href="https://drgerami-md.ir/">
        <Home size={13} aria-hidden="true" />
        سایت اصلی
      </a>
    );

  const reload = () => {
    setStatus("loading");
    setRetry((value) => value + 1);
  };
  const logout = async () => {
    if (busy) return;
    setBusy(true);
    setLogoutFailed(false);
    try {
      await siteAccountClient.logout(account?.id);
      setAccount(null);
      setStatus("anonymous");
      window.location.assign(ACCOUNT_PAGE);
    } catch {
      setLogoutFailed(true);
      setOpen(true);
    } finally {
      setBusy(false);
    }
  };
  const name = account?.name || account?.username || "حساب کاربری";

  return (
    <div
      className="site-account"
      ref={root}
      onBlur={(event) => {
        if (
          event.relatedTarget instanceof Node &&
          !event.currentTarget.contains(event.relatedTarget)
        )
          setOpen(false);
      }}
    >
      <button
        ref={trigger}
        className={`site-account-trigger${account ? " is-authenticated" : ""}`}
        type="button"
        aria-label="حساب کاربری"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((value) => !value)}
      >
        {status === "loading" ? (
          <LoaderCircle
            className="site-account-spinner"
            size={15}
            aria-hidden="true"
          />
        ) : (
          <UserRound size={15} aria-hidden="true" />
        )}
        <bdi>
          {account
            ? name
            : status === "anonymous"
              ? "ورود / ساخت حساب"
              : "حساب کاربری"}
        </bdi>
        <ChevronDown
          className={open ? "is-open" : ""}
          size={12}
          aria-hidden="true"
        />
      </button>
      {open && (
        <nav
          id={menuId}
          className="site-account-menu"
          aria-label="حساب مشترک سایت"
        >
          <div className="site-account-heading">
            <span className="site-account-avatar">
              <UserRound size={18} aria-hidden="true" />
            </span>
            <div>
              <strong>
                <bdi>{name}</bdi>
              </strong>
              <small>
                {account
                  ? "حساب مشترک دکتر گرامی"
                  : status === "anonymous"
                    ? "یک حساب برای همه بخش ها"
                    : "حساب کاربری سایت"}
              </small>
            </div>
            {account && (
              <span className={`site-account-role role-${account.role}`}>
                {ROLES[account.role]}
              </span>
            )}
          </div>
          {status === "loading" && (
            <p className="site-account-status" role="status">
              در حال بررسی حساب مشترک…
            </p>
          )}
          {status === "unavailable" && (
            <div className="site-account-notice" role="status">
              <p>ارتباط با حساب فعلاً برقرار نیست. دوباره تلاش کنید.</p>
              <button type="button" onClick={reload}>
                <RefreshCw size={12} aria-hidden="true" />
                تلاش دوباره
              </button>
            </div>
          )}
          <div className="site-account-links">
            <a href="/">
              <Home size={15} aria-hidden="true" />
              <span>صفحه اصلی</span>
            </a>
            <a href="/pages/account.html">
              <UserRound size={15} aria-hidden="true" />
              <span>پروفایل و حساب مشترک</span>
            </a>
            <a href="/intmed/">
              <BookOpen size={15} aria-hidden="true" />
              <span>آموزش طب داخلی</span>
              <small dir="ltr">IntMed</small>
            </a>
            <a href="/respiratory/ventilator/">
              <Wind size={15} aria-hidden="true" />
              <span>شبیه‌ساز ونتیلاتور</span>
              <small dir="ltr">Vent</small>
            </a>
            <a href="/echo/" aria-current="page">
              <HeartPulse size={15} aria-hidden="true" />
              <span>آموزش اکوکاردیوگرافی</span>
              <small dir="ltr">Echo</small>
            </a>
          </div>
          {status === "anonymous" && !account && (
            <div className="site-account-auth-links">
              <a href={ACCOUNT_PAGE}>
                <LogIn size={14} aria-hidden="true" />
                ورود به حساب
              </a>
              <a href={ACCOUNT_PAGE}>ساخت حساب</a>
            </div>
          )}
          {account && (
            <div className="site-account-signout">
              {logoutFailed && (
                <p className="site-account-logout-error" role="status">
                  خروج تأیید نشد؛ دوباره تلاش کنید.
                </p>
              )}
              <button
                type="button"
                onClick={() => {
                  void logout();
                }}
                disabled={busy}
              >
                <LogOut size={14} aria-hidden="true" />
                {busy
                  ? "در حال خروج…"
                  : logoutFailed
                    ? "تلاش دوباره برای خروج"
                    : "خروج از حساب"}
              </button>
            </div>
          )}
        </nav>
      )}
    </div>
  );
}

export default SiteAccountMenu;

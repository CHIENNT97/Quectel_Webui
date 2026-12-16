import React, { useState } from "react";
import {
  Grid2x2,
  Home,
  KeyRound,
  Lock,
  LogOut,
  MessageSquare,
  Sliders,
} from "lucide-react";
import { useI18n } from "../lib/i18n";
import { useRouter, type RoutePath } from "../lib/router";
import { useAuth } from "../hooks/useAuth";
import { useModemStatus } from "../hooks/useModemStatus";
import { BrandMark, Modal, ThemeControls } from "./ui";
import { PasswordChangeForm } from "./PasswordForm";

type NavKey = "dashboard" | "bands" | "cellular" | "sms" | "more";

function activeGroup(route: RoutePath): NavKey {
  if (route === "/bands") return "bands";
  if (route === "/cellular" || route === "/settings") return "cellular";
  if (route === "/sms") return "sms";
  if (route === "/more" || route === "/scanner" || route === "/network" || route === "/tools") {
    return "more";
  }
  return "dashboard";
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { lang } = useI18n();
  const { route, navigate } = useRouter();
  const { logout } = useAuth();
  const { status } = useModemStatus();
  const [pwdOpen, setPwdOpen] = useState(false);

  const current = activeGroup(route);
  const online = status?.modem_reachable ?? false;

  const navItems: Array<{
    id: NavKey;
    path: RoutePath;
    label: string;
    mobileLabel: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: "dashboard",
      path: "/dashboard",
      label: lang === "vi" ? "Tổng quan" : "Home",
      mobileLabel: lang === "vi" ? "Trang chủ" : "Home",
      icon: Home,
    },
    {
      id: "bands",
      path: "/bands",
      label: lang === "vi" ? "Khóa Band" : "Bands",
      mobileLabel: "Band",
      icon: Lock,
    },
    {
      id: "cellular",
      path: "/cellular",
      label: lang === "vi" ? "Di động & SIM" : "Cellular",
      mobileLabel: "SIM",
      icon: Sliders,
    },
    {
      id: "sms",
      path: "/sms",
      label: lang === "vi" ? "Tin nhắn" : "SMS",
      mobileLabel: "SMS",
      icon: MessageSquare,
    },
    {
      id: "more",
      path: "/more",
      label: lang === "vi" ? "Thêm" : "More",
      mobileLabel: lang === "vi" ? "Thêm" : "More",
      icon: Grid2x2,
    },
  ];

  const handleLogout = async () => {
    await logout();
    navigate("/login", true);
  };

  return (
    <div className="min-h-screen flex flex-col pb-20 md:pb-8">
      {/* Clean Sticky Top Bar */}
      <header className="qm-header-glass sticky top-0 z-30 h-16 px-4 sm:px-6">
        <div className="max-w-6xl mx-auto h-full flex items-center justify-between gap-3">
          {/* Brand + Live Dot */}
          <button
            type="button"
            onClick={() => navigate("/dashboard")}
            className="flex items-center gap-2.5 cursor-pointer shrink-0"
          >
            <BrandMark size={32} />
            <div className="text-left">
              <div className="text-sm font-bold tracking-tight text-[var(--text-primary)] flex items-center gap-1.5 leading-none">
                Quectel 5G
                <span
                  className={`w-2 h-2 rounded-full ${
                    online ? "bg-emerald-400" : "bg-rose-400"
                  }`}
                  title={online ? "Online" : "Offline"}
                />
              </div>
              <div className="text-[11px] text-[var(--text-muted)] mt-0.5 hidden lg:block">
                {status?.device.model || "5G Router"}
              </div>
            </div>
          </button>

          {/* Desktop 5-Tab Pill Navigation */}
          <nav className="hidden md:flex items-center gap-1 p-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)]">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = current === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(item.path)}
                  className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                    isActive
                      ? "bg-[var(--accent)] text-[var(--accent-fg)] shadow-sm"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Right Controls */}
          <div className="flex items-center gap-1.5 shrink-0">
            <ThemeControls compact />
            <button
              type="button"
              onClick={() => setPwdOpen(true)}
              title={lang === "vi" ? "Đổi mật khẩu Web" : "Change Web Password"}
              className="h-8 w-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] hover:border-[var(--accent)] hover:text-[var(--accent)] dark:hover:text-[var(--accent-bright)] text-[var(--text-muted)] flex items-center justify-center cursor-pointer transition-colors"
            >
              <KeyRound className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleLogout}
              title={lang === "vi" ? "Đăng xuất" : "Sign Out"}
              className="h-8 w-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] hover:border-rose-500/40 hover:text-rose-400 text-[var(--text-muted)] flex items-center justify-center cursor-pointer transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-5 sm:pt-7">
        {children}
      </main>

      {/* Mobile Bottom 5-Tab Bar */}
      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-30 h-16 border-t border-[var(--border-subtle)] px-1 flex items-center justify-around"
        style={{ background: "var(--header-bg)" }}
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = current === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigate(item.path)}
              className={`flex flex-col items-center justify-center gap-0.5 px-2.5 py-1.5 rounded-xl text-[10px] font-semibold cursor-pointer transition-colors ${
                isActive
                  ? "text-[var(--accent)] dark:text-[var(--accent-bright)]"
                  : "text-[var(--text-muted)]"
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.mobileLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Quick Change Web Password Modal */}
      <Modal
        open={pwdOpen}
        onClose={() => setPwdOpen(false)}
        title={lang === "vi" ? "Đổi mật khẩu đăng nhập Web" : "Change Web Admin Password"}
        description={
          lang === "vi"
            ? "Sau khi đổi thành công, bạn sẽ cần đăng nhập lại bằng mật khẩu mới."
            : "You will be signed out and asked to log in with your new password."
        }
      >
        <PasswordChangeForm target="web" onDone={() => setPwdOpen(false)} />
      </Modal>
    </div>
  );
}

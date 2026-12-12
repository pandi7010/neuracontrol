"use client";

import React, { Suspense } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  FileBarChart2,
  LayoutDashboard,
  Settings2,
  ShieldCheck,
} from "lucide-react";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/reports", label: "Production Reports", icon: FileBarChart2 },
  { href: "/settings", label: "Grades & Thresholds", icon: Settings2 },
];

function HeaderNav() {
  const pathname = usePathname();
  return (
    <nav className="flex items-center gap-1">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active =
          item.href === "/"
            ? pathname === "/" || pathname.startsWith("/machines")
            : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
              active
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            )}
          >
            <Icon className="h-3.5 w-3.5" />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50/60">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-6">
            <Link href="/" className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-md bg-slate-900 text-white">
                <Activity className="h-4 w-4 text-blue-400" />
              </div>
              <div className="leading-tight">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-semibold tracking-tight text-slate-900">
                    NeuraControl
                  </span>
                  <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.2 text-[10px] font-medium text-slate-600">
                    NeuraGlobal
                  </span>
                </div>
                <p className="hidden sm:block text-[11px] text-slate-500">
                  Intelligent Monitoring. Complete Machine Visibility.
                </p>
              </div>
            </Link>

            <Suspense fallback={<nav className="flex items-center gap-1 h-8 w-80" />}>
              <HeaderNav />
            </Suspense>
          </div>

          <div className="flex items-center gap-2">
            <span
              title="Protected at network / private gateway level without application login"
              className="hidden md:inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              Private Admin Gateway
            </span>
          </div>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6">
        {children}
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[1440px] flex-col gap-1 px-4 py-3 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span>
            <strong className="font-medium text-slate-700">NeuraControl</strong> — A NeuraGlobal Product
          </span>
          <span>Intelligent Monitoring. Complete Machine Visibility.</span>
        </div>
      </footer>
    </div>
  );
}

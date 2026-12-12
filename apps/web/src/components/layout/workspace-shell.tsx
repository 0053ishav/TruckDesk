"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { SignOutButton } from "@/components/sign-out-button";
import { WorkspaceIcon, type WorkspaceIconName } from "@/components/layout/workspace-icon";

const groups: { label: string; items: { label: string; href: string; icon: WorkspaceIconName }[] }[] = [
  { label: "WORKSPACE", items: [{ label: "Overview", href: "/dashboard", icon: "home" }] },
  { label: "FLEET", items: [
    { label: "Vehicles", href: "/vehicles", icon: "truck" },
    { label: "Drivers", href: "/drivers", icon: "users" },
  ] },
  { label: "OPERATIONS", items: [
    { label: "Trips", href: "/trips", icon: "route" },
    { label: "Collections", href: "/collections", icon: "wallet" },
    { label: "Expenses", href: "/expenses", icon: "receipt" },
    { label: "Driver Settlements", href: "/settlements", icon: "clipboard" },
  ] },
  { label: "FINANCE & INSIGHTS", items: [
    { label: "Financial Overview", href: "/finance", icon: "chart" },
    { label: "Reports", href: "/reports", icon: "file-chart" },
  ] },
  { label: "TOOLS & RECORDS", items: [
    { label: "Service Directory", href: "/services", icon: "shield" },
    { label: "Challan Guidance", href: "/services/challan", icon: "clipboard" },
    { label: "Road Tax", href: "/services/road-tax", icon: "road" },
    { label: "Reminders", href: "/reminders", icon: "calendar" },
    { label: "Payment Records", href: "/records", icon: "receipt" },
    { label: "Documents", href: "/documents", icon: "folder" },
  ] },
  { label: "ACCOUNT", items: [
    { label: "Workspace & Profile", href: "/settings", icon: "settings" },
    { label: "Language", href: "/settings/language", icon: "globe" },
    { label: "Account & Security", href: "/settings/security", icon: "lock" },
  ] },
];

export function WorkspaceShell({
  children, workspaceName, profileName = "Owner", reminderCount = 0,
}: {
  children: React.ReactNode; workspaceName: string; profileName?: string; reminderCount?: number;
}) {
  const path = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobile, setMobile] = useState(false);
  const items = useMemo(() => groups.flatMap(group => group.items), []);
  const current = items
    .filter(item => path === item.href || (item.href !== "/dashboard" && path.startsWith(item.href + "/")))
    .sort((a, b) => b.href.length - a.href.length)[0] ?? items[0];
  const currentGroup = groups.find(group => group.items.some(item => item.href === current.href)) ?? groups[0];
  const [expandedGroup, setExpandedGroup] = useState(currentGroup.label);
  useEffect(() => { setExpandedGroup(currentGroup.label); }, [currentGroup.label]);

  return (
    <div className="td-workspace min-h-screen bg-td-page text-td-text">
      {mobile && <button aria-label="Close navigation" onClick={() => setMobile(false)}
        className="fixed inset-0 z-40 bg-black/60 lg:hidden" />}
      <aside className={`td-sidebar fixed inset-y-0 left-0 z-50 flex flex-col text-white transition-all duration-200
        ${collapsed ? "w-[76px]" : "w-[258px]"}
        ${mobile ? "translate-x-0" : "-translate-x-full lg:translate-x-0"}`}>
        <div className="flex h-[76px] shrink-0 items-center justify-between border-b border-white/10 px-4">
          <Link href="/dashboard" className="flex min-w-0 items-center gap-3" onClick={() => setMobile(false)}>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-td-accent text-xl font-black text-td-sidebar">T</span>
            {!collapsed && <span className="min-w-0">
              <b className="block text-[15px] tracking-wide">TRUCK DESK</b>
              <small className="block text-[11px] font-bold tracking-[.13em] text-td-sidebar-muted">TRANSPORT MANAGEMENT</small>
            </span>}
          </Link>
          <button className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg text-td-sidebar-text hover:bg-white/10 lg:flex"
            onClick={() => setCollapsed(value => !value)} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
            <WorkspaceIcon name={collapsed ? "chevron-right" : "chevron-left"} size={17} />
          </button>
          <button className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-td-sidebar-text hover:bg-white/10 lg:hidden"
            onClick={() => setMobile(false)} aria-label="Close navigation">
            <WorkspaceIcon name="x" />
          </button>
        </div>

        {!collapsed && <div className="border-b border-white/10 px-4 py-4">
          <p className="text-[11px] font-extrabold tracking-[.13em] text-td-sidebar-muted">CURRENT WORKSPACE</p>
          <p className="mt-1 truncate text-sm font-bold">{workspaceName}</p>
          <p className="mt-1 text-xs text-td-sidebar-muted">Owner workspace</p>
        </div>}

        <nav aria-label="Workspace navigation" className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-4">
          {groups.map(group => {
            const expanded = collapsed || expandedGroup === group.label;
            const groupId = "td-nav-" + group.label.toLowerCase().replace(/[^a-z0-9]+/g, "-");
            return <section key={group.label}>
              {!collapsed && <button type="button" aria-expanded={expanded} aria-controls={groupId}
                onClick={() => setExpandedGroup(expanded ? "" : group.label)}
                className="flex min-h-10 w-full items-center justify-between rounded-lg px-3 text-left text-[11px] font-extrabold tracking-[.13em] text-td-sidebar-muted hover:bg-white/5 hover:text-white">
                <span>{group.label}</span>
                <WorkspaceIcon name="chevron-right" size={14} className={`transition-transform ${expanded ? "rotate-90" : ""}`} />
              </button>}
              <div id={groupId} className={`space-y-1 ${expanded ? "" : "hidden"}`}>
                {group.items.map(item => {
                  const active = current.href === item.href;
                  return <Link key={item.href} href={item.href} title={collapsed ? item.label : undefined}
                    onClick={() => setMobile(false)} aria-current={active ? "page" : undefined}
                    className={`flex min-h-10 items-center gap-3 rounded-lg px-3 text-[13px] font-semibold transition-colors
                      ${active ? "td-nav-active text-white" : "text-td-sidebar-text hover:bg-white/10 hover:text-white"}`}>
                    <span className="flex w-5 shrink-0 justify-center"><WorkspaceIcon name={item.icon} size={18} /></span>
                    {!collapsed && <span className="min-w-0 flex-1 truncate">{item.label}</span>}
                    {active && !collapsed && <i className="h-1.5 w-1.5 shrink-0 rounded-full bg-td-accent" />}
                  </Link>;
                })}
              </div>
            </section>;
          })}
        </nav>

        <div className="shrink-0 border-t border-white/10 p-3">
          {!collapsed && <p className="px-3 py-2 text-xs text-td-sidebar-muted">Truck Desk · Owner access</p>}
          {mobile && <div className="px-2 pb-2"><SignOutButton /></div>}
        </div>
      </aside>

      <div className={`min-h-screen transition-[padding] duration-200 ${collapsed ? "lg:pl-[76px]" : "lg:pl-[258px]"}`}>
        <header className="td-topbar sticky top-0 z-30 flex h-[76px] items-center gap-3 border-b px-4 backdrop-blur sm:px-6 lg:px-8">
          <button className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-td-line bg-td-surface text-td-text hover:bg-td-subtle lg:hidden"
            onClick={() => setMobile(true)} aria-label="Open navigation">
            <WorkspaceIcon name="menu" />
          </button>
          <div className="hidden min-w-0 sm:block">
            <p className="text-[11px] font-semibold text-td-muted">WORKSPACE / {current.label.toUpperCase()}</p>
            <p className="mt-0.5 truncate text-sm font-extrabold text-td-text-strong">{current.label}</p>
          </div>
          <form action="/search" method="get" className="td-search relative ml-auto w-full max-w-[390px]">
            <label htmlFor="td-global-search" className="sr-only">Search vehicles, drivers, trips and records</label>
            <WorkspaceIcon name="search" size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-td-muted" />
            <input id="td-global-search" name="q" placeholder="Search vehicles, drivers, trips…" aria-label="Search vehicles, drivers, trips and records"
              className="h-10 w-full rounded-xl border border-td-line bg-td-subtle px-4 pl-10 text-sm text-td-text outline-none transition focus:border-td-focus" />
          </form>
          <Link href="/reminders" aria-label={reminderCount + " upcoming reminders"}
            className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-td-line bg-td-surface text-td-muted hover:bg-td-subtle">
            <WorkspaceIcon name="bell" />
            {reminderCount > 0 && <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-td-accent px-1 text-[11px] font-black text-td-sidebar">{reminderCount > 9 ? "9+" : reminderCount}</span>}
          </Link>
          <div className="hidden items-center gap-2 border-l border-td-line pl-4 md:flex">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-td-primary-soft text-xs font-black text-td-primary">{profileName.slice(0, 2).toUpperCase()}</span>
            <span className="max-w-[110px] truncate text-sm font-bold text-td-text">{profileName}</span>
          </div>
          <div className="hidden sm:block"><SignOutButton /></div>
        </header>
        <main className="td-main min-w-0 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">{children}</main>
        <footer className="td-footer px-6 pb-5 text-center text-xs">Truck Desk · User-entered records · Not government verified</footer>
      </div>
    </div>
  );
}

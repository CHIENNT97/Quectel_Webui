import React, { useEffect, useState } from "react";
import { Network, Radar, Wrench } from "lucide-react";
import { useI18n } from "../lib/i18n";
import { ScannerPage } from "./ScannerPage";
import { NetworkPage } from "./NetworkPage";
import { ToolsPage } from "./ToolsPage";

export type MoreTab = "scanner" | "network" | "tools";

export function MorePage({ initialTab = "scanner" }: { initialTab?: MoreTab }) {
  const { lang } = useI18n();
  const [tab, setTab] = useState<MoreTab>(initialTab);
  const [visited, setVisited] = useState<Record<MoreTab, boolean>>({
    scanner: initialTab === "scanner",
    network: initialTab === "network",
    tools: initialTab === "tools",
  });

  useEffect(() => {
    setTab(initialTab);
    setVisited((prev) => (prev[initialTab] ? prev : { ...prev, [initialTab]: true }));
  }, [initialTab]);

  const selectTab = (next: MoreTab) => {
    setTab(next);
    setVisited((prev) => (prev[next] ? prev : { ...prev, [next]: true }));
  };

  const items: Array<{
    id: MoreTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: "network", label: lang === "vi" ? "IP Web, Mạng & DNS" : "IP, Network & DNS", icon: Network },
    { id: "scanner", label: lang === "vi" ? "Quét Trạm phát" : "Cell Scanner", icon: Radar },
    { id: "tools", label: lang === "vi" ? "Speedtest & Hệ thống" : "Speedtest & System", icon: Wrench },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
          {lang === "vi" ? "Tiện ích & Nâng cao" : "More & Tools"}
        </h1>
        <div className="inline-flex flex-wrap gap-1 p-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          {items.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectTab(item.id)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  active
                    ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className={tab === "scanner" ? "" : "hidden"}>
        {(visited.scanner || tab === "scanner") && <ScannerPage embedded />}
      </div>
      <div className={tab === "network" ? "" : "hidden"}>
        {(visited.network || tab === "network") && <NetworkPage embedded />}
      </div>
      <div className={tab === "tools" ? "" : "hidden"}>
        {(visited.tools || tab === "tools") && <ToolsPage embedded />}
      </div>
    </div>
  );
}

"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LoadingSpinner } from "./loading-spinner";

export type MainTab = "selection" | "results" | "archive" | "map" | "guide";

const items: Array<{ tab: MainTab; href: string; label: string }> = [
  { tab: "selection", href: "/", label: "Urval" },
  { tab: "results", href: "/results", label: "Resultat" },
  { tab: "archive", href: "/archive", label: "Arkiv" },
  { tab: "map", href: "/map", label: "Karta" },
  { tab: "guide", href: "/guide", label: "Så här funkar det" }
];

export function MainNavigation({ activeTab }: { activeTab?: MainTab }) {
  const pathname = usePathname();
  const router = useRouter();
  const [pendingNavigation, setPendingNavigation] = useState<{ href: string; fromPath: string } | null>(null);
  const pendingHref = pendingNavigation?.fromPath === pathname ? pendingNavigation.href : null;

  useEffect(() => {
    for (const item of items) {
      if (item.href !== pathname) router.prefetch(item.href);
    }
  }, [pathname, router]);

  return (
    <nav className={`main-nav ${pendingHref ? "is-navigating" : ""}`} aria-label="Huvudmeny" aria-busy={Boolean(pendingHref)}>
      {items.map((item) => {
        const active = activeTab === item.tab;
        const pending = pendingHref === item.href;
        return (
          <Link
            key={item.tab}
            className={`${active ? "active" : ""} ${pending ? "pending" : ""}`.trim()}
            href={item.href}
            prefetch
            aria-current={active ? "page" : undefined}
            onNavigate={() => {
              if (item.href !== pathname) setPendingNavigation({ href: item.href, fromPath: pathname });
            }}
          >
            <span>{item.label}</span>
            {pending && <LoadingSpinner label={`Laddar ${item.label}`} />}
          </Link>
        );
      })}
    </nav>
  );
}

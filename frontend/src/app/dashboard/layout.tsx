"use client";
import { useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import { useAuthStore } from "@/store/auth";
import { Button } from "@/components/ui/button";

const navItems = [
  { href: "/dashboard", label: "Overview" },
  { href: "/dashboard/jobs", label: "Jobs" },
  { href: "/dashboard/applications", label: "Applications" },
  { href: "/dashboard/profile", label: "Profile" },
];

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, accessToken, logout, fetchMe, _hydrated } = useAuthStore();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    // Wait for Zustand to rehydrate from localStorage before making auth decisions
    if (!_hydrated) return;

    if (!accessToken) {
      router.push("/login");
      return;
    }
    // Token present but user not loaded — re-fetch (token may have been valid in storage)
    if (!user) {
      fetchMe().catch(() => {
        logout();
        router.push("/login");
      });
    }
  }, [_hydrated, accessToken]);

  // Show nothing until hydration complete — prevents flash-redirect to login
  if (!_hydrated) return null;
  if (!accessToken) return null;

  return (
    <div className="flex h-screen bg-background">
      <aside className="w-56 border-r flex flex-col p-4 gap-2">
        <div className="mb-4">
          <h1 className="font-bold text-lg">JobPilot AI</h1>
          <p className="text-xs text-muted-foreground truncate">{user?.email}</p>
        </div>
        <nav className="flex-1 flex flex-col gap-1">
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`px-3 py-2 rounded-md text-sm transition-colors hover:bg-accent ${
                pathname === item.href ? "bg-accent font-medium" : "text-muted-foreground"
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <Button variant="outline" size="sm" onClick={() => { logout(); router.push("/login"); }}>
          Sign out
        </Button>
      </aside>
      <main className="flex-1 overflow-auto p-6">{children}</main>
    </div>
  );
}

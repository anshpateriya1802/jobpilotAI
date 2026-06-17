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
];

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, accessToken, logout, fetchMe } = useAuthStore();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!accessToken) {
      router.push("/login");
      return;
    }
    if (!user) fetchMe().catch(() => router.push("/login"));
  }, [accessToken]);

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

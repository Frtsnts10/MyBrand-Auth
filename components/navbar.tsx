// components/navbar.tsx
"use client";

import { Navbar as HeroUINavbar, NavbarContent } from "@heroui/navbar";
import NextLink from "next/link";
import { usePathname, useRouter } from "next/navigation";
import clsx from "clsx";
import React, { useEffect, useState } from "react";
import { Menu, X, ShieldCheck, LogOut } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { signOut } from "firebase/auth";
import { addToast } from "@heroui/toast";

import { siteConfig, type NavItem } from "@/config/site";
import { ThemeSwitch } from "@/components/theme-switch";
import { useSession } from "@/components/session-context";
import { getClientAuth, isFirebaseClientConfigured } from "@/lib/firebase";

const DEFAULT_AVATAR_DATA_URL =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(`
<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'>
  <rect width='64' height='64' rx='32' fill='#e2e8f0'/>
  <g fill='#64748b'>
    <circle cx='32' cy='26' r='12'/>
    <path d='M8 56c4-12 16-18 24-18s20 6 24 18' />
  </g>
</svg>`);

function ProfileAvatar({ src, alt }: { src?: string | null; alt?: string }) {
  const hasSrc = typeof src === "string" && src.length > 0;
  return (
    <div className="size-8 rounded-full border border-foreground/10 overflow-hidden bg-foreground/10 grid place-items-center shrink-0">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={hasSrc ? (src as string) : DEFAULT_AVATAR_DATA_URL}
        alt={alt ?? "Avatar"}
        className="w-full h-full object-cover"
      />
    </div>
  );
}

export const Navbar: React.FC = () => {
  const pathname = usePathname();
  const router = useRouter();
  const session = useSession();
  const [open, setOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const displayLabel = session.displayName || session.email;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const handleLogout = async () => {
    if (loggingOut) return;
    try {
      setLoggingOut(true);
      await fetch("/api/auth/session", { method: "DELETE" });
      if (isFirebaseClientConfigured()) {
        await signOut(getClientAuth()).catch(() => undefined);
      }
      addToast({ title: "Berhasil keluar dari sesi.", color: "success" });
      router.replace("/");
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <>
      <HeroUINavbar
        maxWidth="full"
        position="sticky"
        className="px-0 bg-white/40 dark:bg-background/60 backdrop-blur-xl border-b border-white/20 dark:border-foreground/10 shadow-sm"
      >
        <NavbarContent justify="start" className="pl-3">
          <button
            className="p-2 rounded-md hover:bg-foreground/5 md:hidden"
            aria-label="Buka menu navigasi"
            aria-expanded={open}
            onClick={() => setOpen(true)}
          >
            <Menu className="size-5" />
          </button>

          <div className="hidden sm:inline-flex items-center gap-2 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
            <ShieldCheck className="size-3.5" />
            <span>HttpOnly Session Active</span>
          </div>
        </NavbarContent>

        <NavbarContent justify="end" className="pr-4 gap-2.5">
          <NextLink
            href="/dashboard/security"
            title={session.email}
            className="hidden md:inline-flex items-center gap-2 pl-1 pr-3 py-1 rounded-full border border-foreground/10 hover:bg-foreground/5 max-w-[260px]"
          >
            <ProfileAvatar src={session.photoURL} alt={displayLabel} />
            <span className="truncate text-xs font-medium">{displayLabel}</span>
          </NextLink>

          <ThemeSwitch />

          <button
            onClick={() => void handleLogout()}
            disabled={loggingOut}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-foreground/15 hover:bg-foreground/5 text-xs md:text-sm font-medium cursor-pointer disabled:opacity-50"
          >
            <LogOut className="size-3.5" />
            <span>{loggingOut ? "Keluar..." : "Logout"}</span>
          </button>
        </NavbarContent>
      </HeroUINavbar>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-50 md:hidden"
            role="dialog"
            aria-modal="true"
          >
            <div
              className="absolute inset-0 bg-black/40"
              onClick={() => setOpen(false)}
            />

            <motion.div
              initial={{ x: -300 }}
              animate={{ x: 0 }}
              exit={{ x: -300 }}
              transition={{ type: "spring", stiffness: 300, damping: 30 }}
              className="absolute left-0 top-0 bottom-0 w-72 bg-background border-r border-foreground/10 shadow-xl"
            >
              <div className="h-20 px-4 flex items-center justify-between border-b border-foreground/10">
                <NextLink
                  href="/dashboard/security"
                  onClick={() => setOpen(false)}
                  className="flex items-center gap-3 min-w-0 -ml-2 px-2 py-2 rounded-md hover:bg-foreground/5"
                >
                  <ProfileAvatar src={session.photoURL} alt={displayLabel} />
                  <div className="min-w-0 leading-tight">
                    <div className="font-medium text-sm truncate">
                      {session.displayName ?? "Authenticated User"}
                    </div>
                    <div className="text-xs text-foreground/60 truncate">
                      {session.email}
                    </div>
                  </div>
                </NextLink>
                <button
                  className="p-2 rounded-md hover:bg-foreground/5"
                  aria-label="Tutup menu"
                  onClick={() => setOpen(false)}
                >
                  <X className="size-5" />
                </button>
              </div>

              <nav className="flex h-[calc(100%-5rem)] flex-col">
                <ul className="flex flex-col flex-1 overflow-y-auto p-2 gap-1">
                  {(siteConfig.navItems as NavItem[]).map((item) => {
                    const active = pathname === item.href;
                    return (
                      <li key={item.href}>
                        <NextLink
                          href={item.href}
                          onClick={() => setOpen(false)}
                          className={clsx(
                            "block px-4 py-3 rounded-lg text-sm font-medium",
                            active
                              ? "bg-primary/15 text-primary"
                              : "hover:bg-foreground/5"
                          )}
                        >
                          {item.label}
                        </NextLink>
                      </li>
                    );
                  })}
                </ul>

                <div className="border-t border-foreground/10 p-4 flex items-center justify-between">
                  <ThemeSwitch />
                  <button
                    onClick={() => {
                      setOpen(false);
                      void handleLogout();
                    }}
                    className="px-3 py-1.5 rounded-lg border border-foreground/15 hover:bg-foreground/5 text-sm font-medium"
                  >
                    Logout
                  </button>
                </div>
              </nav>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};

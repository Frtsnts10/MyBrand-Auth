// config/site.ts
// Focused navigation & metadata for the MyBrand Auth & Web Security Demo

export type NavItem = { label: string; href: string; icon?: string };

export type SiteConfig = typeof siteConfig;

export const siteConfig = {
  name: "MyBrand Auth",
  description:
    "Aplikasi demo autentikasi berlapis (Defense-in-Depth) dengan Firebase Admin SDK, HttpOnly Session Cookie, Rate Limiting, dan Server-Side Gatekeeping.",

  navItems: [
    {
      label: "Security Overview",
      href: "/dashboard",
      icon: "ShieldCheck",
    },
    {
      label: "Session & Token",
      href: "/dashboard/session",
      icon: "KeyRound",
    },
    {
      label: "Account Security",
      href: "/dashboard/security",
      icon: "Lock",
    },
  ] as NavItem[],

  links: {
    github: "https://github.com/frtsnts10/mybrand-auth",
  },
};

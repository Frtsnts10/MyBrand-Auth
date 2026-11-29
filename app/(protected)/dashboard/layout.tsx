import { Metadata } from "next";

export const metadata: Metadata = {
  title: "Security Inspector",
  description:
    "Server-validated session status, anti-XSS cookie verification, and account security controls.",
};

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}

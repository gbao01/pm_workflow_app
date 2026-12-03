import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "pm_tool",
  description: "Daily Backlog reminders via Google Chat",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="vi">
      <body>{children}</body>
    </html>
  );
}

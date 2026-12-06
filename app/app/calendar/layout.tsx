import type { Metadata } from "next";

export const metadata: Metadata = { title: "Earnings calendar · Whisper", description: "Upcoming earnings reports on Whisper with each stock's past overnight gaps." };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}

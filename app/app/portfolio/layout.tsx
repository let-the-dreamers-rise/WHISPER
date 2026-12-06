import type { Metadata } from "next";

export const metadata: Metadata = { title: "Portfolio · Whisper", description: "Your Whisper positions, payouts and refunds." };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}

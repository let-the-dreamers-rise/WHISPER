import type { Metadata } from "next";

export const metadata: Metadata = { title: "Watch it settle · Whisper", description: "Follow an earnings report from the SEC filing to the onchain result, live." };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}

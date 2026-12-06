import type { Metadata } from "next";

export const metadata: Metadata = { title: "Markets · Whisper", description: "Every open Whisper market: back how far a stock gaps after earnings." };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}

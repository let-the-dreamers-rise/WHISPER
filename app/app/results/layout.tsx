import type { Metadata } from "next";

export const metadata: Metadata = { title: "Results · Whisper", description: "Every Whisper result with its SEC filing, prices and verifiable evidence." };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}

import type { Metadata } from "next";

export const metadata: Metadata = { title: "Developers · Whisper", description: "Whisper feed API, one-tag embed, gasless staking and contracts." };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}

import type { Metadata } from "next";

export const metadata: Metadata = { title: "Hedge your stocks · Whisper", description: "Cover the Coinbase tokenized stocks you hold through their next earnings report." };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}

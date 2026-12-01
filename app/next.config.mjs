import { fileURLToPath } from "node:url";

/** @type {import('next').NextConfig} */
export default {
  reactStrictMode: true,
  outputFileTracingRoot: fileURLToPath(new URL(".", import.meta.url)),
  webpack: (c) => {
    c.externals.push("pino-pretty", "lokijs", "encoding");
    // Import only the Coinbase Smart Wallet connector, not the whole connector barrel
    // (which drags in server-only payment SDKs).
    c.resolve.alias["cb-connector"] = fileURLToPath(new URL("./node_modules/@wagmi/connectors/dist/esm/coinbaseWallet.js", import.meta.url));
    return c;
  },
};

// PAINTRIS_NATIVE=1 builds a fully static copy of the game into out/ for the
// iOS app (Capacitor bundles it into the app, so it plays offline). Without it
// this is the normal Vercel build and nothing changes.
const native = process.env.PAINTRIS_NATIVE === "1";

/** @type {import('next').NextConfig} */
const nextConfig = {
  // trailingSlash writes privacy/index.html rather than privacy.html, so plain
  // links resolve inside the app too.
  ...(native ? { output: "export", trailingSlash: true, images: { unoptimized: true } } : {}),
  env: { NEXT_PUBLIC_PAINTRIS_NATIVE: native ? "1" : "" },
};

export default nextConfig;

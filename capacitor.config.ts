import type { CapacitorConfig } from "@capacitor/cli";

// The iOS app wraps the static export in out/ (npm run ios:build).
// appId is the App Store bundle identifier. It is permanent once the app is
// submitted, so confirm it before creating the app record in App Store Connect.
const config: CapacitorConfig = {
  appId: "dev.zaney.paintpour",
  appName: "Paint Pour",
  webDir: "out",
  backgroundColor: "#17130f",
  ios: {
    // The page handles the notch and home indicator itself with
    // env(safe-area-inset-*), so the web view runs edge to edge.
    contentInset: "never",
    backgroundColor: "#17130f",
    allowsLinkPreview: false,
  },
};

export default config;

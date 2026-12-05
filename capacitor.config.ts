import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "ir.tusancn.tools",
  appName: "ابزارهای توسن",
  // Next.js static export. No remote server URL: the app ships with its web UI.
  webDir: "out",
  plugins: {
    SplashScreen: {
      launchShowDuration: 1200,
      backgroundColor: "#071b2b",
      showSpinner: false
    },
    StatusBar: {
      style: "DARK",
      backgroundColor: "#071b2b"
    }
  },
  android: {
    allowMixedContent: false
  }
};

export default config;

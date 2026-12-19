import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "ir.tusancn.tools",
  appName: "توسن | ابزارهای کاربردی و هوش مصنوعی",
  // Next.js static export. No remote server URL: the app ships with its web UI.
  webDir: "out",
  plugins: {
    SplashScreen: {
      launchShowDuration: 1200,
      backgroundColor: "#F4FAF8",
      showSpinner: false
    },
    StatusBar: {
      style: "DARK",
      backgroundColor: "#F4FAF8"
    }
  },
  android: {
    allowMixedContent: false
  }
};

export default config;

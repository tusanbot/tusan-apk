import type { CapacitorConfig } from "@capacitor/cli";

const serverUrl = process.env.CAPACITOR_SERVER_URL?.trim();

const config: CapacitorConfig = {
  appId: "ir.tusancn.tools",
  appName: "ابزارهای توسن",
  webDir: "public",
  server: serverUrl
    ? {
        url: serverUrl,
        cleartext: false,
        androidScheme: "https"
      }
    : undefined,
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

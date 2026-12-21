import { type ConfigContext, type ExpoConfig } from "expo/config";

type AppVariant = "development" | "preview" | "production";

const variants: Record<AppVariant, { name: string; androidPackage: string; scheme: string }> = {
  development: {
    name: "Truck Desk Dev",
    androidPackage: "com.strngelabs.truckdesk.dev",
    scheme: "truckdesk-dev",
  },
  preview: {
    name: "Truck Desk Preview",
    androidPackage: "com.strngelabs.truckdesk.preview",
    scheme: "truckdesk-preview",
  },
  production: {
    name: "Truck Desk",
    androidPackage: "com.strngelabs.truckdesk",
    scheme: "truckdesk",
  },
};

export default ({ config }: ConfigContext): ExpoConfig => {
  const requestedVariant = process.env.APP_VARIANT ?? "development";

  if (!Object.hasOwn(variants, requestedVariant)) {
    throw new Error('Invalid APP_VARIANT "' + requestedVariant + '".');
  }

  const variant = requestedVariant as AppVariant;
  const identity = variants[variant];

  return {
    ...config,
    plugins: [
      ...(config.plugins ?? []).filter(
        (plugin) =>
          plugin !== "@clerk/expo" &&
          !(Array.isArray(plugin) && plugin[0] === "@clerk/expo") &&
          plugin !== "@clerk/expo-native-components" &&
          !(Array.isArray(plugin) && plugin[0] === "@clerk/expo-native-components"),
      ),
      "expo-status-bar",
      "expo-secure-store",
      "expo-background-task",
      "./plugins/with-workmanager-proguard",
      ["@clerk/expo", { appleSignIn: false }],
      ["@clerk/expo-native-components", { theme: "./clerk-theme.json" }],
      "expo-sqlite",
    ],
    name: identity.name,
    slug: "truck-desk",
    scheme: identity.scheme,
    android: {
      ...config.android,
      package: identity.androidPackage,
    },
    extra: {
      ...config.extra,
      appVariant: variant,
      clerkPublishableKey: process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY ?? "",
      EXPO_PUBLIC_CLERK_GOOGLE_WEB_CLIENT_ID:
        process.env.EXPO_PUBLIC_CLERK_GOOGLE_WEB_CLIENT_ID ?? "",
      EXPO_PUBLIC_CLERK_GOOGLE_ANDROID_CLIENT_ID:
        process.env.EXPO_PUBLIC_CLERK_GOOGLE_ANDROID_CLIENT_ID ?? "",
      EXPO_PUBLIC_CLERK_GOOGLE_IOS_CLIENT_ID:
        process.env.EXPO_PUBLIC_CLERK_GOOGLE_IOS_CLIENT_ID ?? "",
      supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ?? "",
      supabasePublishableKey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "",
    },
  };
};

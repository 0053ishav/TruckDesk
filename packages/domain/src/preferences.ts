import type { CurrencyCode } from "./currency";
export type ThemePreference = "light" | "dark" | "system";
export interface UserPreferences {
  theme: ThemePreference;
  displayCurrency: CurrencyCode;
  preferredLanguage: "en" | "hi";
}
export interface WorkspacePreferences { businessCurrency: CurrencyCode; }
export const DEFAULT_USER_PREFERENCES: UserPreferences = { theme: "system", displayCurrency: "INR", preferredLanguage: "en" };
export const DEFAULT_WORKSPACE_PREFERENCES: WorkspacePreferences = { businessCurrency: "INR" };

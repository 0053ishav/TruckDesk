import { AuthView } from "@clerk/expo/native-components";

type AuthScreenProps = {
  mode: "signIn" | "signUp";
};

export function AuthScreen({ mode }: AuthScreenProps) {
  return <AuthView mode={mode} isDismissible={false} />;
}

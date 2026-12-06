
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const variants = ["development", "preview", "production"];
const [variant, ...expoArgs] = process.argv.slice(2);

if (!variants.includes(variant)) {
  console.error(
    `Invalid variant. Choose: ${variants.join(", ")}`,
  );
  process.exit(1);
}

if (expoArgs.length === 0) {
  console.error("Missing Expo command. Example: development start");
  process.exit(1);
}

const expoCli = fileURLToPath(
  new URL("../node_modules/expo/bin/cli", import.meta.url),
);

if (!existsSync(expoCli)) {
  console.error("Expo CLI not found. Run pnpm install from the workspace root.");
  process.exit(1);
}

const child = spawn(process.execPath, [expoCli, ...expoArgs], {
  stdio: "inherit",
  env: {
    ...process.env,
    APP_VARIANT: variant,
  },
});

child.on("error", (error) => {
  console.error("Failed to start Expo:", error);
  process.exitCode = 1;
});

child.on("close", (code, signal) => {
  if (signal) {
    console.error(`Expo stopped by signal: ${signal}`);
    process.exitCode = 1;
  } else {
    process.exitCode = code ?? 1;
  }
});

const { withDangerousMod } = require("expo/config-plugins");
const fs = require("node:fs/promises");
const path = require("node:path");

const MARKER = "# Truck Desk: WorkManager and Room reflection constructors";

const RULES = `${MARKER}
-keep class * extends androidx.room.RoomDatabase { <init>(); }
-keep class * extends androidx.work.InputMerger { <init>(); }`;

function withWorkManagerProguard(config) {
  return withDangerousMod(config, [
    "android",
    async (config) => {
      const rulesPath = path.join(
        config.modRequest.platformProjectRoot,
        "app",
        "proguard-rules.pro",
      );

      let existing = "";
      try {
        existing = await fs.readFile(rulesPath, "utf8");
      } catch (error) {
        if (error.code !== "ENOENT") {
          throw error;
        }
      }

      if (!existing.includes(MARKER)) {
        const separator = existing.trimEnd() ? "\\n\\n" : "";
        await fs.mkdir(path.dirname(rulesPath), { recursive: true });
        await fs.writeFile(
          rulesPath,
          `${existing.trimEnd()}${separator}${RULES}\\n`,
          "utf8",
        );
      }

      return config;
    },
  ]);
}

module.exports = withWorkManagerProguard;

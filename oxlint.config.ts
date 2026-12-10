import cloudflare from "@cloudflare/oxlint-config";
import { defineConfig } from "oxlint";

export default defineConfig({
  extends: [cloudflare],
  env: cloudflare.env,
  ignorePatterns: [...cloudflare.ignorePatterns, "dist/**"],
  overrides: [
    {
      files: ["src/core/media.ts"],
      rules: { "@nkzw/no-instanceof": "off" },
    },
    {
      files: ["src/react/GrainMap.tsx"],
      rules: { "react/preserve-manual-memoization": "off" },
    },
  ],
});

import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Vendored scroll-craft engine, kept byte-identical to the skill (docs/landing-page.md).
    "public/landing/scrollcraft.js",
    // MediaPipe's runtime, copied from node_modules before dev and build (D-177).
    "public/mediapipe/**",
  ]),
]);

export default eslintConfig;

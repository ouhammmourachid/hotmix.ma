import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Next.js 16 removed `next lint` and ships flat configs, so they're used directly
// (the old FlatCompat setup crashed with "Converting circular structure to JSON").
export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // Existing code has many `any` types; tracked in #71. Warn until they're cleaned up.
      "@typescript-eslint/no-explicit-any": "warn",
      // React Compiler advice added in eslint-plugin-react-hooks 7. The store doesn't use the
      // compiler, and the existing effects that trip these work; warn so they stay visible.
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/refs": "warn",
      "react-hooks/purity": "warn",
    },
  },
  // PocketBase hooks run in PocketBase's own JS engine, which only supports require() and
  // reads its type definitions through a triple-slash reference
  {
    files: ["pocketbase/**/*.js"],
    rules: {
      "@typescript-eslint/no-require-imports": "off",
      "@typescript-eslint/triple-slash-reference": "off",
    },
  },
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts", "public/sw.js"]),
]);

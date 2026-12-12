import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";
import tsPlugin from "@typescript-eslint/eslint-plugin";
import tsParser from "@typescript-eslint/parser";
import imports from "eslint-plugin-import";
import a11y from "eslint-plugin-jsx-a11y";
import react from "eslint-plugin-react";
import hooks from "eslint-plugin-react-hooks";

export default defineConfig([
  globalIgnores([
    ".claude/worktrees/**",
    "**/node_modules/**",
    "build/**",
    "app/build/**",
    "public/build/**",
    "public/_dev/**",
    "app/public/build/**",
    ".cache/**",
    ".react-router/**",
    ".shopify/**",
    "extensions/*/dist/**",
    "app/types/*.generated.d.ts",
    "app/types/*.types.d.ts",
  ]),
  {
    files: ["**/*.{js,jsx,cjs,mjs,ts,tsx}"],
    extends: [js.configs.recommended],
    languageOptions: { globals: { ...globals.browser, shopify: "readonly" } },
  },
  {
    files: ["**/*.{js,jsx,ts,tsx}"],
    plugins: { react, "react-hooks": hooks, "jsx-a11y": a11y },
    languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
    settings: {
      react: { version: "detect" },
      formComponents: ["Form"],
      linkComponents: [
        { name: "Link", linkAttribute: "to" },
        { name: "NavLink", linkAttribute: "to" },
      ],
    },
    rules: {
      ...react.configs.recommended.rules,
      ...react.configs["jsx-runtime"].rules,
      ...hooks.configs.recommended.rules,
      ...a11y.configs.recommended.rules,
      "react/no-unknown-property": ["error", { ignore: ["variant"] }],
    },
  },
  {
    files: ["**/*.{ts,tsx}"],
    extends: [
      tsPlugin.configs["flat/recommended"],
      imports.flatConfigs.recommended,
      imports.flatConfigs.typescript,
    ],
    languageOptions: { parser: tsParser },
    settings: {
      "import/internal-regex": "^~/",
      "import/resolver": {
        node: { extensions: [".ts", ".tsx"] },
        typescript: { alwaysTryTypes: true },
      },
    },
  },
  {
    files: [
      "**/*.cjs",
      "*.config.{js,ts}",
      ".graphqlrc.{js,ts}",
      "**/*.server.{js,ts}",
      "scripts/**/*.js",
      "tests/**/*.js",
    ],
    languageOptions: { globals: globals.node },
  },
]);

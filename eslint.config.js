// ESLint flat config (ESLint 10, #681). Replaces .eslintrc.json and
// packages/react-native/.eslintrc.json with the same rules.
//
// The demo (packages/demo) and the landing site have their own
// eslint.config.mjs: ESLint looks up the config from each linted file, so
// they keep the Next.js rules.
const js = require("@eslint/js")
const tseslint = require("@typescript-eslint/eslint-plugin")
const tsParser = require("@typescript-eslint/parser")
const reactHooks = require("eslint-plugin-react-hooks")
const globals = require("globals")

module.exports = [
  {
    ignores: ["**/dist/**", "**/.next/**", "**/node_modules/**", "**/coverage/**"],
  },
  {
    // ESLint 8 never reported unused `eslint-disable` comments, and several
    // in packages/react-native name rules that its override turns off. Kept
    // as before; turning it on is a separate cleanup.
    linterOptions: { reportUnusedDisableDirectives: "off" },
  },
  js.configs.recommended,
  // `flat/recommended` is plugin:@typescript-eslint/recommended: the parser,
  // the plugin, eslint-recommended's TS overrides and the recommended rules.
  ...tseslint.configs["flat/recommended"],
  {
    files: ["**/*.{ts,tsx,js,jsx,mjs,cjs}"],
    languageOptions: {
      parser: tsParser,
      ecmaVersion: 2020,
      sourceType: "module",
      globals: { ...globals.browser, ...globals.node, ...globals.es2020 },
    },
    plugins: { "react-hooks": reactHooks },
    rules: {
      // Prettier runs with "semi": false, so it emits leading semicolons to
      // protect against ASI hazards (`;(foo as jest.Mock).mockReturnValue(...)`).
      // eslint:recommended's no-extra-semi calls those an error, and the two
      // tools then undo each other on every `--fix` / `--write` pass. Formatting
      // is Prettier's job here, so the rule stands down.
      "no-extra-semi": "off",
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "@typescript-eslint/explicit-function-return-type": "off",
      "no-console": ["warn", { allow: ["warn", "error"] }],
      // New in ESLint 10's recommended set. Satisfying it needs
      // `new Error(message, { cause })`, whose type is not in core's ES2020
      // `lib`; off until the packages move their `lib` past ES2020.
      "preserve-caught-error": "off",
    },
  },
  {
    // Vue composables follow the `use*` naming convention but are not React
    // hooks: they run once in `setup()` and have no call-order rules.
    files: ["packages/vue/src/**/*.{ts,tsx}"],
    rules: {
      "react-hooks/rules-of-hooks": "off",
      "react-hooks/exhaustive-deps": "off",
    },
  },
  {
    // Was packages/react-native/.eslintrc.json: the native modules are loaded
    // with guarded `require()` calls, and the mocks type loose native shapes.
    files: ["packages/react-native/**/*.{ts,tsx,js}"],
    rules: {
      "@typescript-eslint/no-unused-vars": "off",
      "@typescript-eslint/no-require-imports": "off",
      "@typescript-eslint/no-explicit-any": "off",
    },
  },
]

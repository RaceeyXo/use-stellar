const esmDeps = require("../../scripts/jest-esm-deps.cjs")

module.exports = {
  preset: "ts-jest",
  testEnvironment: "node",
  testMatch: ["**/*.test.ts"],
  clearMocks: true,
  setupFiles: ["<rootDir>/jest.setup.ts"],
  transformIgnorePatterns: esmDeps.transformIgnorePatterns,
  transform: {
    ...esmDeps.transform,
    "^.+\\.tsx?$": ["ts-jest", { tsconfig: "<rootDir>/tsconfig.jest.json" }],
  },
  moduleNameMapper: {
    "^use-stellar/core$": "<rootDir>/../core/src/core.ts",
  },
}

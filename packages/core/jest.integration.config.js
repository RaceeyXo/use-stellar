const esmDeps = require("../../scripts/jest-esm-deps.cjs")

module.exports = {
  transformIgnorePatterns: esmDeps.transformIgnorePatterns,
  transform: esmDeps.transform,
  preset: "ts-jest",
  testEnvironment: "node",
  // Independent files run in parallel, capped to stay within Friendbot's limits.
  maxWorkers: 3,
  testMatch: ["**/__tests__/integration/**/*.test.ts"],
  clearMocks: true,
  resetMocks: true,
  restoreMocks: true,
}

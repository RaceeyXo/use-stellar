module.exports = {
  preset: "ts-jest",
  testEnvironment: "node",
  // Tests live in both test/ and next to the source in src/.
  roots: ["<rootDir>/src", "<rootDir>/test"],
  testMatch: ["**/*.test.ts"],
  clearMocks: true,
  transform: {
    "^.+\.ts$": [
      "ts-jest",
      {
        // The package is ESM; Jest runs CommonJS.
        tsconfig: {
          module: "commonjs",
          moduleResolution: "node10",
          // TypeScript 6 deprecates node10 resolution. CommonJS tests need it.
          ignoreDeprecations: "6.0",
          target: "ES2022",
          esModuleInterop: true,
          verbatimModuleSyntax: false,
          isolatedModules: true,
          skipLibCheck: true,
          types: ["jest", "node"],
        },
      },
    ],
  },
  moduleNameMapper: {
    "^use-stellar/core$": "<rootDir>/../core/src/core.ts",
  },
}

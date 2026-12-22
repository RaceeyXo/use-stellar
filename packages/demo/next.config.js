/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ["use-stellar"],
  // `sodium-native` is an optional native addon of the Stellar SDK. On the
  // server it stays an external `require`; in the browser it is replaced by
  // an empty module, so the SDK falls back to its pure-JS implementation.
  // (Next 16 builds with Turbopack: this replaces the old `webpack()` config,
  // and `serverExternalPackages` replaces `experimental.serverComponentsExternalPackages`.)
  serverExternalPackages: ["sodium-native"],
  turbopack: {
    resolveAlias: {
      "sodium-native": { browser: "./lib/empty-module.js" },
    },
  },
};

module.exports = nextConfig;

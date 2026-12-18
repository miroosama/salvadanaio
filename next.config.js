/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Coinbase Smart Wallet popup talks back via window.opener; keep it accessible.
  // This is the Coinbase-recommended COOP value and doesn't break our own popups
  // (wallet, onramp). It does NOT fix in-app browsers — those get the Safari nudge.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Cross-Origin-Opener-Policy",
            value: "same-origin-allow-popups",
          },
        ],
      },
    ];
  },
  webpack: (config) => {
    // Stub optional peer deps pulled in transitively by the Coinbase
    // connector (x402, async-storage) that this app doesn't use.
    config.resolve.fallback = {
      ...config.resolve.fallback,
      '@react-native-async-storage/async-storage': false,
      '@x402/evm': false,
      '@x402/svm': false,
      '@x402/core': false,
      '@x402/core/client': false,
    };
    return config;
  },
};

module.exports = nextConfig;

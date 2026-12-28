export default {
  agentRules: false,
  devIndicators: false,
  async rewrites() {
    return [
      // Files in public take precedence over this fallback for the demo shirt.
      { source: "/horizon.png", destination: "/horizon.svg" },
      {
        source: "/api/:path*",
        destination:
          (process.env.API_URL || "http://127.0.0.1:3401") + "/:path*",
      },
    ];
  },
};

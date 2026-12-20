import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  images: {
    // 90 is for the landing hero and film poster: soft dark gradients band
    // visibly at the default 75.
    qualities: [75, 90],
  },
  async redirects() {
    return [
      // The breathing mirror's first address (D-193): links already shared still arrive, settings and all.
      { source: "/meditate/espejo", destination: "/meditate/mirror", permanent: false },
    ];
  },
  async headers() {
    return [
      {
        // The breathing mirror (D-177) reads the camera. The page may fetch and
        // connect to this site only, so no script on it (the pose model's
        // library included) can send anything elsewhere; and only this site
        // may ask for the camera.
        source: "/meditate/mirror",
        headers: [
          { key: "Content-Security-Policy", value: "connect-src 'self'" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=()" },
        ],
      },
    ];
  },
};

export default withNextIntl(nextConfig);

import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  devIndicators: false,
  poweredByHeader: false,
  // The image routes (share cards, the site card, the icons) read the Jost files from disk at request time.
  // Keys are globs, where a literal [shareId] would be a character class, so this matches every route: the
  // fonts are 76 KB.
  outputFileTracingIncludes: {
    "/**": ["./assets/fonts/**"],
  },
}

export default nextConfig

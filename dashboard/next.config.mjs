/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "export",
  trailingSlash: true,
  // Which build a client error report came from.
  env: { NEXT_PUBLIC_BUILD: (process.env.GITHUB_SHA || "dev").slice(0, 7) },
};

export default nextConfig;

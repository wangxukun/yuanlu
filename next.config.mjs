/** @type {import('next').NextConfig} */
const nextConfig = {
  /* config options here */

  images: {
    unoptimized: true,
    // 允许在开发环境中访问解析到私有 IP 的外部域名（如阿里云 OSS 在 VPN/代理环境下解析到私有 IP）
    dangerouslyAllowLocalIP: true,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "wxkzd.oss-cn-beijing.aliyuncs.com",
      },
      {
        protocol: "https",
        hostname: "ui-avatars.com",
        pathname: "/api/**",
      },
    ],
  },
  productionBrowserSourceMaps: false,
  serverExternalPackages: ["ali-oss"],
  typescript: {
    // 生产 ECS 部署前已由 GitHub Actions (16GB RAM) 执行完整 `npx tsc --noEmit`，
    // 仅在 deploy-prod 显式传入 SKIP_NEXT_TYPECHECK=1 时跳过 ECS 端重复类型检查以防 OOM。
    ignoreBuildErrors: process.env.SKIP_NEXT_TYPECHECK === "1",
  },
  experimental: {
    webpackMemoryOptimizations: true,
    webpackBuildWorker: false,
    serverActions: {
      bodySizeLimit: "100mb",
    },
  },
};

export default nextConfig;

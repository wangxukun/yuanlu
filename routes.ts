// routes.ts
export const apiAuthPrefix = "/api";
export const DEFAULT_LOGIN_REDIRECT = "/home";

export const publicRoutes = [
  "/home",
  "/discover",
  "/discover/trending",
  "/discover/channels",
  "/podcast/:id",
  "/episode/:id",
  "/channel/:id",
  "/series/:id",
  "/contact",
  "/app", // 小程序上线公告落地页(全站广播 targetUrl 指向这里,须可匿名访问)
  "/download", // Android App 官网下载页(须可匿名访问)
  "/claim", // Bilibili Toy EarBench diagnostic report claim landing page
  "/auth/user-agreement",
  "/auth/privacy-policy",
  "/auth/subscription-agreement",
  "/auth/subscribe",
];

export const userRoutes = [
  "/library/favorites",
  "/library/history",
  "/library/vocabulary",
  "/library/sentences",
  "/library/learning-paths",
];

export const adminRoutes = [
  "/admin",
  "/admin/podcasts",
  "/admin/podcasts/create",
  "/admin/episodes",
  "/admin/episodes/create",
  "/admin/users",
  "/admin/tags",
  "/admin/proofread",
  "/admin/conversion",
];

export const premiumRoutes = ["/library/premiums"];

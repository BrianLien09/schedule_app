import type { NextConfig } from "next";
import packageJson from "./package.json";

const nextConfig: NextConfig = {
  // 網站放在 Cloudflare 自己的網域根目錄，所以不用 basePath，本機與正式站路徑一致
  output: "export",

  // 允許區域網路裝置 (如手機) 存取開發伺服器 HMR 資源
  allowedDevOrigins: ["192.168.0.186", "192.168.0.*", "192.168.1.*"],

  // 問題回報會附上版本號；只帶版本號進來，回報頁才不用載入整份日誌
  env: {
    NEXT_PUBLIC_APP_VERSION: packageJson.version,
  },

  images: {
    unoptimized: true,
  },
};

export default nextConfig;
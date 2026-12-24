import type { NextConfig } from "next";
import packageJson from "./package.json";

// 判斷是否為生產環境 (只有在 build 的時候才是 true)
const isProd = process.env.NODE_ENV === "production";

const nextConfig: NextConfig = {
  output: "export",
  
  // 只有在部署(Production)時才加上 basePath，本地開發(Local)時保持空白
  basePath: isProd ? "/schedule_app" : "", 
  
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
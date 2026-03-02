/**
 * ecosystem.config.js
 * PM2 部署設定：
 * - 自動重啟
 * - log 分檔
 * - production 環境變數
 */

module.exports = {
  apps: [
    {
      name: "printer-socket",
      script: "server.js",
      instances: 1,            // ✅ 單實例：避免多進程同時打同一台印表機
      exec_mode: "fork",
      autorestart: true,
      max_restarts: 20,
      min_uptime: "5s",
      time: true,              // ✅ log 加時間戳
      watch: false,

      // ✅ 若你用 .env + dotenv，就不一定要在這裡寫 env
      // 但生產環境建議在 PM2 env 寫死，避免漏載
      env: {
        NODE_ENV: "production",
        PORT: 8080,
        SOCKET_PATH: "/socket.io",
        SOCKET_CORS_ORIGIN: "*",
        PRINTER_HOST: "192.168.50.115",
        PRINTER_PORT: 9100
      },

      // ✅ log 路徑（依你的 IPC 路徑調整）
      error_file: "./logs/err.log",
      out_file: "./logs/out.log",
      merge_logs: true
    }
  ]
};
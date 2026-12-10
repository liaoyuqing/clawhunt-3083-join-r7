import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// @vitejs/plugin-react 的 Options 类型里没有 refresh 开关（运行时支持、TS 不认），这里显式声明参数类型。
const reactWithoutRefresh = react as unknown as (options: Record<string, unknown>) => { name: string };

// 共享池 junction 下 react-refresh 会给上万个 TDesign 模块套一层 HMR 包装，首屏从 3 秒掉到 40 秒以上；
// 演示与截图只需要 JSX 转换，故 dev 关掉 refresh。需要热更新时改回 react()。
export default defineConfig({
  plugins: [reactWithoutRefresh({ refresh: false })],
  server: {
    host: "127.0.0.1",
    port: 4317,
    strictPort: true,
    // 依赖走共享池 junction，真实路径在 \.cache\deps 下；放宽 fs 白名单与 watch 忽略，避免 dev 逐文件预打包
    fs: { strict: false, allow: [".", "..", "../..", "../../..", "../../../..", "../../../../.."] },
    watch: { ignored: ["**/node_modules/**", "**/node_modules_old_npm/**", "**/dist/**"] }
  },
  // 预打包 TDesign 这类大依赖，避免 dev 首屏逐文件抓取上百个模块
  optimizeDeps: { include: ["react", "react-dom/client", "tdesign-react", "tdesign-icons-react"] },
  preview: { host: "127.0.0.1", port: 4318, strictPort: true },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./tests/setup.ts"],
    include: ["tests/unit/**/*.test.{ts,tsx}"],
    css: false
  }
});
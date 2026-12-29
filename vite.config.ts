import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  return {
    plugins: [react()],
    define: {
      __ETHEREUM_READ_RPC_URL__: JSON.stringify(env.VITE_ETHEREUM_READ_RPC_URL ?? ""),
      __ETHEREUM_FLASH_ENGINE_ADDRESS__: JSON.stringify(env.VITE_ETHEREUM_FLASH_ENGINE_ADDRESS ?? ""),
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            "ethers-vendor": ["ethers"],
          },
        },
      },
    },
    server: { port: 5173, strictPort: true },
  };
});

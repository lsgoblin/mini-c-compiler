import { preview } from "vite";
import { once } from "node:events";
import { createApp } from "../modules/compiler-service/server/app.ts";
export async function serve(port: number) {
  const host = "127.0.0.1";
  const { server: api } = createApp();
  api.listen(0, host);
  await once(api, "listening");
  try {
    const addr = api.address();
    if (!addr || typeof addr === "string") throw Error("未分配 API 端口");
    const web = await preview({
      preview: {
        host,
        port,
        strictPort: true,
        proxy: { "/api": "http://" + host + ":" + addr.port },
      },
    });
    return async () => {
      api.close();
      await web.close();
    };
  } catch (error) {
    api.close();
    throw error;
  }
}
if (import.meta.filename === process.argv[1]) {
  const port = Number(process.env.PORT || 5180);
  const close = await serve(port);
  console.log("mini-C http://127.0.0.1:" + port + "/  Ctrl+C 停止");
  process.once("SIGINT", close);
  process.once("SIGTERM", close);
}

import { register } from "tsx/esm/api";
import { createServer } from "vite";

const host = "127.0.0.1";
const apiPort = 5175;
const webPort = 5174;

const unregister = register();
const { createApp } = await import("../server/app.ts");
const { server } = createApp({ tempRoot: process.env.MINIC_D_TEMP || undefined });

await new Promise((resolve, reject) => {
  server.once("error", reject);
  server.listen(apiPort, host, resolve);
});

const vite = await createServer({
  server: { host, port: webPort, strictPort: true },
});
await vite.listen();

console.log(`API      http://${host}:${apiPort}`);
console.log(`工作台   http://${host}:${webPort}`);

let closing = false;

async function close(code = 0) {
  if (closing) return;
  closing = true;
  try {
    await vite.close();
  } catch {
    // already closed
  }
  await new Promise((resolve) => server.close(resolve));
  unregister();
  process.exit(code);
}

const shutdown = () => void close(0);

// Vite's dev server installs its own SIGTERM handler that exits the process
// before the API server is closed. This script owns shutdown for both servers.
for (const listener of process.listeners("SIGTERM")) {
  process.off("SIGTERM", listener);
}
for (const listener of process.stdin.listeners("end")) {
  process.stdin.off("end", listener);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

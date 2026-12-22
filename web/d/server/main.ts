import { createApp } from "./app.ts";

const port = Number(process.env.MINIC_D_PORT ?? 5175);
const tempRoot = process.env.MINIC_D_TEMP || undefined;

const { server } = createApp({ tempRoot });
const host = "127.0.0.1";

server.listen(port, host, () => {
  console.log(`mini-C D API: http://${host}:${port}`);
});

function shutdown() {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

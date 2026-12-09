import { neonConfig } from "@neondatabase/serverless";

/**
 * The host of the local database (docker-compose.yml), as written in
 * env.example: *.localtest.me resolves to 127.0.0.1.
 */
export const LOCAL_DATABASE_HOST = "db.localtest.me";

/**
 * Points Neon's driver at the proxy of docker-compose.yml when DATABASE_URL
 * is the local database: it speaks Neon's protocol over plain HTTP and
 * WebSocket on port 4444, so queries reach it as they reach Neon in
 * production. Any other address is left alone.
 */
export function reachLocalDatabase(url: string) {
  if (new URL(url).hostname !== LOCAL_DATABASE_HOST) {
    return;
  }
  neonConfig.fetchEndpoint = (host) => `http://${host}:4444/sql`;
  neonConfig.wsProxy = (host) => `${host}:4444/v2`;
  neonConfig.useSecureWebSocket = false;
  neonConfig.pipelineTLS = false;
  neonConfig.pipelineConnect = false;
}

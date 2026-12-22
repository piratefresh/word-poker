#!/usr/bin/env node
// STO-1327: runs apps/server/test/knockout-e2e.ts against a throwaway Postgres container.
// Uses a local postgres:17-alpine (or postgres:17) image; never pulls. `--runs N` repeats the suite.
// With TEST_DATABASE_URL already set, no container is started.
import { spawnSync } from "node:child_process";

const runs = Number(process.argv[process.argv.indexOf("--runs") + 1]) || 1;
const port = process.env.KNOCKOUT_E2E_PG_PORT ?? "55434";
const name = `wp-knockout-e2e-${process.pid}`;
const sh = (command, args, options = {}) => spawnSync(command, args, { encoding: "utf8", shell: false, ...options });

let url = process.env.TEST_DATABASE_URL;
let started = false;
if (!url) {
  const images = sh("docker", ["images", "--format", "{{.Repository}}:{{.Tag}}"]).stdout?.split(/\r?\n/) ?? [];
  const image = ["postgres:17-alpine", "postgres:17"].find((tag) => images.includes(tag));
  if (!image) {
    console.error("knockout-e2e: no local postgres:17-alpine or postgres:17 image (this script never pulls)");
    process.exit(1);
  }
  const run = sh("docker", ["run", "-d", "--rm", "--name", name, "-e", "POSTGRES_PASSWORD=knockout", "-p", `${port}:5432`, image]);
  if (run.status !== 0) {
    console.error(run.stderr);
    process.exit(1);
  }
  started = true;
  url = `postgres://postgres:knockout@127.0.0.1:${port}/postgres`;
  // pg_isready answers before the init script's restart; wait for a real query instead.
  let ready = false;
  for (let tries = 0; tries < 60 && !ready; tries++) {
    ready = sh("docker", ["exec", name, "psql", "-U", "postgres", "-h", "127.0.0.1", "-c", "select 1"]).status === 0;
    if (!ready) await new Promise((resolve) => setTimeout(resolve, 500));
  }
  if (!ready) console.error("knockout-e2e: postgres did not come up");
}

let failed = 0;
try {
  for (let run = 1; run <= runs; run++) {
    if (runs > 1) console.log(`\n=== knockout-e2e run ${run}/${runs} ===`);
    const result = sh("pnpm", [
      "--filter", "@wordpoker/server", "exec", "mocha", "-r", "tsx", "test/knockout-e2e.ts", "--exit", "--timeout", "120000",
    ], { stdio: "inherit", shell: process.platform === "win32", env: { ...process.env, TEST_DATABASE_URL: url } });
    if (result.status !== 0) failed++;
  }
} finally {
  if (started) sh("docker", ["stop", name]);
}
if (runs > 1) console.log(`\nknockout-e2e: ${runs - failed}/${runs} runs passed`);
process.exit(failed ? 1 : 0);

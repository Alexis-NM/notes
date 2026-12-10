// Sends the packages of bun.lock to GitHub's dependency graph, which reads
// package.json but not bun.lock: Dependabot then watches every package, the
// indirect ones too. Run by .github/workflows/dependencies.yml on each push
// to main; `bun scripts/submit-dependencies.ts --dry-run` only counts them.
import { readFile } from "node:fs/promises";
import { parseLockfile, resolvedDependencies } from "../lib/dependencies";

const lock = parseLockfile(
  await readFile(new URL("../bun.lock", import.meta.url), "utf8"),
);
const resolved = resolvedDependencies(lock);
const entries = Object.values(resolved);
const summary = `${entries.length} packages, ${
  entries.filter((entry) => entry.relationship === "direct").length
} direct, ${entries.filter((entry) => entry.scope === "runtime").length} at runtime`;

if (process.argv.includes("--dry-run")) {
  console.log(summary);
  process.exit(0);
}

function env(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is not set: run in GitHub Actions, or --dry-run.`);
  }
  return value;
}

const server = env("GITHUB_SERVER_URL");
const repository = env("GITHUB_REPOSITORY");
const runId = env("GITHUB_RUN_ID");

const response = await fetch(
  `${env("GITHUB_API_URL")}/repos/${repository}/dependency-graph/snapshots`,
  {
    method: "POST",
    headers: {
      accept: "application/vnd.github+json",
      authorization: `Bearer ${env("GITHUB_TOKEN")}`,
      "content-type": "application/json",
      "x-github-api-version": "2022-11-28",
    },
    body: JSON.stringify({
      version: 0,
      sha: env("GITHUB_SHA"),
      ref: env("GITHUB_REF"),
      job: {
        correlator: `${env("GITHUB_WORKFLOW")} ${env("GITHUB_JOB")}`,
        id: runId,
        html_url: `${server}/${repository}/actions/runs/${runId}`,
      },
      detector: {
        name: "submit-dependencies",
        version: "1.0.0",
        url: `${server}/${repository}/blob/main/scripts/submit-dependencies.ts`,
      },
      scanned: new Date().toISOString(),
      manifests: {
        "bun.lock": {
          name: "bun.lock",
          file: { source_location: "bun.lock" },
          resolved,
        },
      },
    }),
  },
);

const result: { id?: number; result?: string; message?: string } =
  await response.json().catch(() => ({}));
if (!response.ok || result.result === "INVALID") {
  console.error(
    `GitHub refused the snapshot (${response.status}): ${result.message ?? ""}`,
  );
  process.exit(1);
}
console.log(`Sent ${summary}: ${result.result} (snapshot ${result.id}).`);

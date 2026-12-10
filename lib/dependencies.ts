// The packages of bun.lock, in the form GitHub's dependency graph takes them
// (REST API, dependency submission). GitHub reads package.json but not
// bun.lock: without this, Dependabot would only watch the direct
// dependencies. Sent by scripts/submit-dependencies.ts.

type Versions = Record<string, string>;

interface Workspace {
  dependencies?: Versions;
  devDependencies?: Versions;
  optionalDependencies?: Versions;
}

interface PackageInfo {
  dependencies?: Versions;
  optionalDependencies?: Versions;
}

/**
 * `[name@version, registry, info, integrity]` for a package of the npm
 * registry, keyed by its place in node_modules: `shared`, or `tool/shared`
 * for another version of `shared` nested in `tool`.
 */
type PackageEntry = [string, ...unknown[]];

export interface Lockfile {
  lockfileVersion: number;
  workspaces: Record<string, Workspace>;
  packages: Record<string, PackageEntry>;
}

export interface Dependency {
  package_url: string;
  relationship: "direct" | "indirect";
  scope: "runtime" | "development";
  dependencies: string[];
}

/** bun.lock is JSON with trailing commas: drops them, strings aside. */
export function parseLockfile(text: string): Lockfile {
  let json = "";
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (inString && char === "\\") {
      json += text.slice(i, i + 2);
      i++;
      continue;
    }
    if (char === '"') {
      inString = !inString;
    } else if (char === "," && !inString) {
      let next = i + 1;
      while (next < text.length && /\s/.test(text[next])) {
        next++;
      }
      if (text[next] === "}" || text[next] === "]") {
        continue;
      }
    }
    json += char;
  }
  return JSON.parse(json);
}

/** The package URL (purl) of an npm package: `pkg:npm/%40next/env@16.5.1`. */
export function packageUrl(name: string, version: string): string {
  const path = name.split("/").map(encodeURIComponent).join("/");
  return `pkg:npm/${path}@${encodeURIComponent(version)}`;
}

/** Registry versions only: workspaces, git and files have no purl here. */
const VERSION = /^\d+\.\d+\.\d+([-+][\w.+-]*)?$/;

/** The names along a key: `tool/@scope/lib` is `tool`, then `@scope/lib`. */
function namesOf(key: string): string[] {
  const parts = key.split("/");
  const names: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    if (parts[i].startsWith("@")) {
      names.push(`${parts[i]}/${parts[i + 1]}`);
      i++;
    } else {
      names.push(parts[i]);
    }
  }
  return names;
}

function infoOf(entry: PackageEntry): PackageInfo {
  const info = entry[2];
  return typeof info === "object" && info !== null ? info : {};
}

/**
 * The key of the package `name` that the package at `from` gets, as Node
 * finds it in node_modules: nested under `from` first, then a level up.
 */
function resolve(
  packages: Lockfile["packages"],
  from: string[],
  name: string,
): string | undefined {
  for (let depth = from.length; depth >= 0; depth--) {
    const key = [...from.slice(0, depth), name].join("/");
    if (Object.hasOwn(packages, key)) {
      return key;
    }
  }
  return undefined;
}

/**
 * Every registry package of the lockfile, keyed by its purl: direct when
 * package.json names it, runtime when the app's dependencies pull it in,
 * development otherwise.
 */
export function resolvedDependencies(
  lock: Lockfile,
): Record<string, Dependency> {
  const { packages } = lock;
  const root = lock.workspaces[""] ?? {};
  const runtimeNames = Object.keys({
    ...root.dependencies,
    ...root.optionalDependencies,
  });
  const directNames = new Set([
    ...runtimeNames,
    ...Object.keys(root.devDependencies ?? {}),
  ]);

  const urls = new Map<string, string>();
  for (const [key, [spec]] of Object.entries(packages)) {
    const at = spec.lastIndexOf("@");
    const version = spec.slice(at + 1);
    if (at > 0 && VERSION.test(version)) {
      urls.set(key, packageUrl(spec.slice(0, at), version));
    }
  }

  const children = (key: string): string[] => {
    const info = infoOf(packages[key]);
    const from = namesOf(key);
    return Object.keys({ ...info.dependencies, ...info.optionalDependencies })
      .map((name) => resolve(packages, from, name))
      .filter((child): child is string => child !== undefined);
  };

  const runtime = new Set<string>();
  const queue = runtimeNames.map((name) => resolve(packages, [], name));
  while (queue.length > 0) {
    const key = queue.pop();
    if (key !== undefined && !runtime.has(key)) {
      runtime.add(key);
      queue.push(...children(key));
    }
  }

  // A version can sit at two places in node_modules: one entry for both.
  const resolved: Record<string, Dependency> = {};
  for (const [key, url] of urls) {
    const seen = resolved[url];
    const dependencies = children(key).flatMap(
      (child) => urls.get(child) ?? [],
    );
    resolved[url] = {
      package_url: url,
      relationship:
        seen?.relationship === "direct" || directNames.has(key)
          ? "direct"
          : "indirect",
      scope:
        seen?.scope === "runtime" || runtime.has(key)
          ? "runtime"
          : "development",
      dependencies: [
        ...new Set([...(seen?.dependencies ?? []), ...dependencies]),
      ].sort(),
    };
  }
  return resolved;
}

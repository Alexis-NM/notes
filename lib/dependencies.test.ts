import { describe, expect, test } from "bun:test";
import {
  packageUrl,
  parseLockfile,
  resolvedDependencies,
} from "./dependencies";

describe("parseLockfile", () => {
  test("drops trailing commas, not commas in strings", () => {
    const parsed: unknown = parseLockfile(
      '{ "a": ["x,]", "y", ], "b": { "c": "d,}", },\n}',
    );
    expect(parsed).toEqual({ a: ["x,]", "y"], b: { c: "d,}" } });
  });

  test("keeps escaped quotes inside strings", () => {
    const parsed: unknown = parseLockfile('{ "a": "q\\",]", }');
    expect(parsed).toEqual({ a: 'q",]' });
  });
});

describe("packageUrl", () => {
  test("encodes the scope and the version", () => {
    expect(packageUrl("@next/env", "16.5.1")).toBe(
      "pkg:npm/%40next/env@16.5.1",
    );
    expect(packageUrl("tool", "1.0.0+build.1")).toBe(
      "pkg:npm/tool@1.0.0%2Bbuild.1",
    );
  });
});

describe("resolvedDependencies", () => {
  // The app needs @scope/lib, which pulls shared 1 and, on Linux, native;
  // the tool pulls shared 2, nested under it, and helper, which gets the
  // shared 1 of the top level.
  const lock = parseLockfile(`{
    "lockfileVersion": 1,
    "workspaces": {
      "": {
        "name": "app",
        "dependencies": { "@scope/lib": "1.0.0", },
        "devDependencies": { "tool": "2.0.0", },
      },
    },
    "packages": {
      "@scope/lib": ["@scope/lib@1.0.0", "", { "dependencies": { "shared": "^1.0.0" }, "optionalDependencies": { "native": "1.0.0" } }, "sha512-a"],
      "native": ["native@1.0.0", "", { "os": "linux" }, "sha512-b"],
      "shared": ["shared@1.2.0", "", {}, "sha512-c"],
      "tool": ["tool@2.0.0", "", { "dependencies": { "shared": "^2.0.0", "helper": "3.0.0" } }, "sha512-d"],
      "tool/shared": ["shared@2.1.0", "", {}, "sha512-e"],
      "helper": ["helper@3.0.0", "", { "dependencies": { "shared": "^1.0.0" } }, "sha512-f"],
      "linked": ["linked@workspace:packages/linked", {}],
    },
  }`);
  const resolved = resolvedDependencies(lock);

  test("sorts packages into direct or indirect, runtime or development", () => {
    const summary = Object.values(resolved).map(
      ({ package_url, relationship, scope }) =>
        `${package_url} ${relationship} ${scope}`,
    );
    expect(summary.sort()).toEqual([
      "pkg:npm/%40scope/lib@1.0.0 direct runtime",
      "pkg:npm/helper@3.0.0 indirect development",
      "pkg:npm/native@1.0.0 indirect runtime",
      "pkg:npm/shared@1.2.0 indirect runtime",
      "pkg:npm/shared@2.1.0 indirect development",
      "pkg:npm/tool@2.0.0 direct development",
    ]);
  });

  test("resolves a dependency nested first, then a level up", () => {
    expect(resolved["pkg:npm/tool@2.0.0"].dependencies).toEqual([
      "pkg:npm/helper@3.0.0",
      "pkg:npm/shared@2.1.0",
    ]);
    expect(resolved["pkg:npm/helper@3.0.0"].dependencies).toEqual([
      "pkg:npm/shared@1.2.0",
    ]);
  });

  test("leaves out what is not from the registry", () => {
    expect(Object.keys(resolved).some((url) => url.includes("linked"))).toBe(
      false,
    );
  });
});

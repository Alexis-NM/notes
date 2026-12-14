import { describe, expect, test } from "bun:test";
import { BLOCKS, searchBlocks, slashQueryAt } from "./blocks";

const kinds = (query: string) => searchBlocks(query).map((block) => block.kind);

describe("searchBlocks", () => {
  test("offers every block before anything is typed", () => {
    expect(kinds("")).toEqual(BLOCKS.map((block) => block.kind));
  });

  test("finds by the name, without accents, and by keywords", () => {
    expect(kinds("titre")).toEqual(["h1", "h2", "h3"]);
    expect(kinds("titre 2")).toEqual(["h2"]);
    expect(kinds("h3")).toEqual(["h3"]);
    expect(kinds("liste")).toEqual(["bullet", "ordered", "task"]);
    expect(kinds("taches")).toEqual(["task"]);
    expect(kinds("todo")).toEqual(["task"]);
    expect(kinds("sep")).toEqual(["rule"]);
    expect(kinds("divider")).toEqual(["rule"]);
    expect(kinds("citation")).toEqual(["quote"]);
  });

  test("puts first the blocks whose name starts with what is typed", () => {
    expect(kinds("t")[0]).toBe("paragraph");
    expect(kinds("ta")).toEqual(["table", "task"]);
  });

  test("finds nothing for nothing", () => {
    expect(kinds("zzz")).toEqual([]);
  });
});

describe("slashQueryAt", () => {
  test("reads a slash at a word's start, and what follows it", () => {
    expect(slashQueryAt("/")).toBe("");
    expect(slashQueryAt("/tit")).toBe("tit");
    expect(slashQueryAt("Une ligne /liste")).toBe("liste");
  });

  test("leaves dates, addresses and slashes inside words alone", () => {
    expect(slashQueryAt("le 14/12")).toBeNull();
    expect(slashQueryAt("https://exemple")).toBeNull();
    expect(slashQueryAt("et/ou")).toBeNull();
    expect(slashQueryAt("/titre 2")).toBeNull();
  });
});

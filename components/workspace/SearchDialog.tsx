"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { fold, type SearchHit, splitAtMatch } from "@/lib/notes";
import { folderPath } from "@/lib/workspace";
import { useTree } from "./context";
import { Palette, type PaletteItem } from "./Palette";

/** The words found, run over with the highlighter. */
function highlight(snippet: string, words: string) {
  const parts = snippet ? splitAtMatch(snippet, words) : null;
  if (!parts) {
    return snippet;
  }
  const [before, match, after] = parts;
  return (
    <>
      {before}
      <mark>{match}</mark>
      {after}
    </>
  );
}

/** The pause in the typing after which the notes' text is searched. */
const PAUSE = 200;

/**
 * Cmd-K: the notes whose title holds the words at once, from the sidebar,
 * then those whose text holds them, from the server. Empty, the most recent.
 */
export function SearchDialog({
  onClose,
  open,
}: {
  onClose: () => void;
  open: boolean;
}) {
  const router = useRouter();
  const tree = useTree();
  const [query, setQuery] = useState("");
  // The server's answer for `query`; `failed` when it could not answer
  // (offline, a lost session): the titles still show.
  const [found, setFound] = useState<{
    failed?: boolean;
    hits: SearchHit[];
    query: string;
  } | null>(null);
  const words = query.trim();

  // The text of the notes, from the server, once the typing pauses.
  useEffect(() => {
    if (!(open && words)) {
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        // In the body: an address with the words would end up in logs.
        const response = await fetch("/api/search", {
          body: JSON.stringify({ q: words }),
          headers: { "Content-Type": "application/json" },
          method: "POST",
          signal: controller.signal,
        });
        const hits: SearchHit[] = response.ok ? await response.json() : [];
        setFound({ failed: !response.ok, hits, query: words });
      } catch {
        if (!controller.signal.aborted) {
          setFound({ failed: true, hits: [], query: words });
        }
      }
    }, PAUSE);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, words]);

  const items = useMemo((): PaletteItem[] => {
    const label = (title: string) => title || "Sans titre";
    const path = (folderId: string | null) =>
      folderPath(tree.folders, folderId)
        .map((folder) => folder.name)
        .join(" / ");
    if (!words) {
      return tree.notes.slice(0, 8).map((note) => ({
        detail: path(note.folderId) || undefined,
        id: note.id,
        label: label(note.title),
      }));
    }
    const needle = fold(words).folded;
    const byTitle = tree.notes.filter((note) =>
      fold(note.title).folded.includes(needle),
    );
    const seen = new Set(byTitle.map((note) => note.id));
    const byText =
      found?.query === words
        ? found.hits.filter((hit) => !seen.has(hit.id))
        : [];
    return [
      ...byTitle.slice(0, 20).map((note) => ({
        detail: path(note.folderId) || undefined,
        id: note.id,
        label: label(note.title),
      })),
      ...byText.map((hit) => ({
        detail:
          highlight(hit.snippet, words) || path(hit.folderId) || undefined,
        id: hit.id,
        label: label(hit.title),
      })),
    ];
  }, [words, tree, found]);

  const close = () => {
    setQuery("");
    setFound(null);
    onClose();
  };

  return (
    <Palette
      empty={
        words
          ? found?.query === words
            ? found.failed
              ? "Aucun titre ne contient ces mots, et le texte des notes n'a pas pu être cherché."
              : "Aucune note ne contient ces mots."
            : "Recherche…"
          : "Aucune note pour l'instant."
      }
      items={items}
      label="Rechercher dans les notes"
      onClose={close}
      onPick={(item) => {
        close();
        router.push(`/notes/${item.id}`);
      }}
      onQuery={setQuery}
      open={open}
      placeholder="Rechercher dans les notes…"
      query={query}
      status={
        words
          ? found?.query === words && found.failed && items.length > 0
            ? "Titres seulement : le texte des notes n'a pas pu être cherché."
            : undefined
          : "Notes récentes"
      }
    />
  );
}

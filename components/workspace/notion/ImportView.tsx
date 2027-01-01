"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createFolder, saveNote } from "@/app/notes/actions";
import { isContent, notePath, ROOT } from "@/lib/notes";
import type { PlannedItem } from "@/lib/notion";
import { useWorkspace } from "../context";
import { PageBar } from "../PageBar";
import styles from "./ImportView.module.scss";
import { type NotionExport, readExport } from "./readExport";

/** What stayed behind: files of a note, or a whole page. */
interface Missing {
  /** The note's; null for a page that did not become one. */
  id: string | null;
  names: string[];
  title: string;
}

type Step =
  | { kind: "choose"; problem?: string }
  | { kind: "reading" }
  | { kind: "ready"; source: NotionExport }
  | { kind: "running"; at: number; source: NotionExport }
  /** The network, most often: what is done stays, the rest can go on. */
  | { kind: "stopped"; at: number; source: NotionExport }
  | { kind: "done"; created: number; known: number };

const count = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString("fr-FR")} ${n > 1 ? many : one}`;

const notesOf = (plan: PlannedItem[]) =>
  plan.filter((item) => item.kind === "note").length;

/**
 * A Notion export brought in: read and converted in the browser, then saved
 * like any note, sealed by the server. Each page keeps the same id from one
 * import to the next, so that an import made again, or taken up where it
 * stopped, brings nothing twice and never writes over a note changed since.
 */
export function ImportView() {
  const router = useRouter();
  const { noteSaved } = useWorkspace();
  const input = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<Step>({ kind: "choose" });
  const tally = useRef({ created: 0, known: 0 });
  /** In the trash, or not brought in: nothing goes inside them. */
  const absent = useRef(new Set<string>());
  const [missing, setMissing] = useState<Missing[]>([]);
  const running = step.kind === "running";

  // Leaving the site now would stop halfway: the browser asks first.
  useEffect(() => {
    if (!running) {
      return;
    }
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [running]);

  const choose = async (files: File[]) => {
    setStep({ kind: "reading" });
    try {
      const source = await readExport(files);
      setStep(
        notesOf(source.plan) > 0
          ? { kind: "ready", source }
          : {
              kind: "choose",
              problem: source.zipped
                ? "L'export est encore compressé : ouvrez le .zip, puis choisissez le dossier obtenu."
                : "Aucune page Notion dans ce dossier. Il faut un export au format HTML.",
            },
      );
    } catch {
      setStep({ kind: "choose", problem: "Ce dossier n'a pas pu être lu." });
    }
  };

  const save = async (source: NotionExport, item: PlannedItem) => {
    let { parent } = item;
    while (parent && absent.current.has(parent.id)) {
      parent = parent.parent;
    }
    if (item.kind === "folder") {
      await createFolder(item.id, item.name, parent?.id ?? null);
      return;
    }
    const place =
      parent?.kind === "note"
        ? { ...ROOT, parentId: parent.id }
        : { ...ROOT, folderId: parent?.id ?? null };
    const { left, markdown } = await source.convert(item);
    if (!isContent(markdown)) {
      absent.current.add(item.id);
      setMissing((all) => [
        ...all,
        {
          id: null,
          names: ["page trop longue pour une note"],
          title: item.name,
        },
      ]);
      return;
    }
    const result = await saveNote({
      ...place,
      content: markdown,
      id: item.id,
      version: 0,
    });
    if (result.status !== "saved") {
      // There already, from an earlier import: as it is now, or thrown away.
      tally.current.known++;
      if (result.status === "trashed") {
        absent.current.add(item.id);
      }
      return;
    }
    tally.current.created++;
    const { title, updatedAt } = result;
    noteSaved({ ...place, id: item.id, title, updatedAt });
    if (left.length > 0) {
      setMissing((all) => [...all, { id: item.id, names: left, title }]);
    }
  };

  const run = async (source: NotionExport, from: number) => {
    if (from === 0) {
      tally.current = { created: 0, known: 0 };
      setMissing([]);
    }
    for (let at = from; at < source.plan.length; at++) {
      setStep({ at, kind: "running", source });
      try {
        await save(source, source.plan[at]);
      } catch {
        setStep({ at, kind: "stopped", source });
        return;
      }
    }
    setStep({ kind: "done", ...tally.current });
    router.refresh();
  };

  return (
    <div className={styles.page}>
      <PageBar title={<h1>Importer</h1>} />
      <main className={styles.main}>
        <p className={styles.lead}>
          Un export de Notion au format HTML, décompressé. Vos pages deviennent
          des notes, dans un dossier « Notion », les unes dans les autres comme
          là-bas. Tout se lit et se convertit dans ce navigateur.
        </p>
        <input
          aria-label="Dossier de l'export"
          className={styles.input}
          multiple
          onChange={(event) => {
            const files = [...(event.target.files ?? [])];
            event.target.value = "";
            if (files.length > 0) {
              void choose(files);
            }
          }}
          ref={input}
          tabIndex={-1}
          type="file"
          // A folder rather than files; a phone cannot.
          {...{ webkitdirectory: "" }}
        />

        <div aria-live="polite" className={styles.step}>
          {(step.kind === "choose" || step.kind === "reading") && (
            <>
              {step.kind === "choose" && step.problem && (
                <p role="alert">{step.problem}</p>
              )}
              <button
                className={styles.button}
                disabled={step.kind === "reading"}
                onClick={() => input.current?.click()}
                type="button"
              >
                {step.kind === "reading"
                  ? "Lecture de l'export…"
                  : "Choisir le dossier de l'export"}
              </button>
              <p className={styles.phone}>
                À faire depuis un ordinateur : un téléphone ne sait pas ouvrir
                un dossier.
              </p>
            </>
          )}
          {step.kind === "ready" && (
            <>
              <p>
                {count(notesOf(step.source.plan), "note")} et{" "}
                {count(
                  step.source.plan.length - notesOf(step.source.plan),
                  "dossier",
                )}{" "}
                à créer.
              </p>
              <button
                className={styles.go}
                onClick={() => void run(step.source, 0)}
                type="button"
              >
                Importer
              </button>
            </>
          )}
          {running && (
            <>
              <p>
                {step.at + 1} sur {step.source.plan.length}. Gardez cette page
                ouverte.
              </p>
              <progress
                aria-label="Avancement"
                className={styles.progress}
                max={step.source.plan.length}
                value={step.at}
              />
            </>
          )}
          {step.kind === "stopped" && (
            <>
              <p role="alert">
                Arrêté à {step.at} sur {step.source.plan.length} : le réseau, ou
                le serveur, n'a pas répondu. Ce qui est fait est gardé.
              </p>
              <button
                className={styles.go}
                onClick={() => void run(step.source, step.at)}
                type="button"
              >
                Reprendre
              </button>
            </>
          )}
          {step.kind === "done" && (
            <p>
              {count(step.created, "note importée", "notes importées")} dans le
              dossier « Notion ».
              {step.known > 0 &&
                ` ${count(step.known, "était déjà là", "étaient déjà là")} : rien n'y a été changé.`}
            </p>
          )}
        </div>

        {step.kind === "done" && missing.length > 0 && (
          <section className={styles.missing}>
            <h2 className={styles.heading}>restés dans l'export</h2>
            <ul>
              {missing.map(({ id, names, title }) => (
                <li key={id ?? title}>
                  {id ? <Link href={notePath(id)}>{title}</Link> : title}
                  <span>{names.join(", ")}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </div>
  );
}

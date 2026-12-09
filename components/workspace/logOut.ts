import { browserDrafts } from "@/lib/saver";
import { useWorkspace } from "./context";
import { openNotes } from "./openNotes";

/** What the browser keeps of the private notes, besides the session cookie. */
const PRIVATE_KEYS = ["drafts", "open-folders"];

/**
 * The notes open are saved before logging out, for this long at most:
 * offline, a save waits for the network (experimental.useOffline).
 */
const SAVE_WAIT = 5000;
const LOGOUT_WAIT = 10_000;

/** Where the other tabs hear of a logout (Workspace.tsx). */
export const LOGOUT_CHANNEL = "notes-logout";

/**
 * Logs this device out, leaving nothing of the notes behind: the notes open
 * are saved first; then the session ends on the server (its cookie with it,
 * and the browser's cache, see app/api/logout), and every tab of the notes
 * leaves them (leaveNotes). Answers "unsaved" (nothing done) when texts are
 * still waiting for the server, unless `force`, and "offline" when the
 * server cannot be reached.
 */
export async function logOut(
  force = false,
): Promise<"offline" | "unsaved" | undefined> {
  if (!navigator.onLine) {
    return "offline";
  }
  const saved = await Promise.race([
    Promise.allSettled(
      [...openNotes.values()].map((saver) => saver.flush()),
    ).then(() => true),
    new Promise<false>((resolve) => setTimeout(resolve, SAVE_WAIT, false)),
  ]);
  if (!force && (!saved || Object.keys(browserDrafts().all()).length > 0)) {
    return "unsaved";
  }
  const response = await fetch("/api/logout", {
    method: "POST",
    signal: AbortSignal.timeout(LOGOUT_WAIT),
  }).catch(() => null);
  if (!response?.ok) {
    return "offline";
  }
  const channel = new BroadcastChannel(LOGOUT_CHANNEL);
  channel.postMessage("logged out");
  channel.close();
  leaveNotes();
  return undefined;
}

/**
 * Logging out from a button: what stands in the way is said in a toast,
 * with the way past unsaved changes.
 */
export function useLogOut() {
  const { toast } = useWorkspace();
  const leave = async (force: boolean) => {
    const outcome = await logOut(force);
    if (outcome === "unsaved") {
      toast("Des modifications ne sont pas encore enregistrées.", {
        label: "Se déconnecter quand même",
        run: () => void leave(true),
      });
    } else if (outcome === "offline") {
      toast("Hors ligne : la déconnexion a besoin du réseau.");
    }
  };
  return () => void leave(false);
}

/**
 * Leaves the notes, in this tab, once the session is over: nothing more is
 * saved, not even in the browser, whose storage of the notes is emptied;
 * then the page is loaded afresh, so that no note stays in memory nor in
 * the history. What is still unsaved is dropped.
 */
export function leaveNotes() {
  for (const saver of openNotes.values()) {
    saver.close();
  }
  const forget = () => {
    for (const key of PRIVATE_KEYS) {
      localStorage.removeItem(key);
    }
    sessionStorage.clear();
  };
  forget();
  // Once more as the page goes, after the listeners added before this one
  // (a note's last save writes its draft then).
  window.addEventListener("pagehide", forget);
  location.replace("/login");
}

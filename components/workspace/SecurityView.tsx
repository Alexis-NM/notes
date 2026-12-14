"use client";

import { type ReactNode, useOptimistic, useTransition } from "react";
import { endDevice, endOtherDevices } from "@/app/notes/actions";
import { ConfirmButton } from "@/components/ConfirmButton";
import type { Session } from "@/lib/queries";
import { useWorkspace } from "./context";
import { useLogOut } from "./logOut";
import { PageBar } from "./PageBar";
import styles from "./SecurityView.module.scss";

const day = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long" });
const moment = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  month: "short",
});

interface SecurityState {
  current: string;
  sessions: Session[];
}

/**
 * The devices that can open the notes: each one can be logged out from
 * here, a lost phone included. Under them, `children`: what protects the
 * notes, drawn on the server (Protections.tsx).
 */
export function SecurityView({
  children,
  state,
}: {
  children?: ReactNode;
  state: SecurityState | null;
}) {
  const { toast } = useWorkspace();
  const leave = useLogOut();
  const [, startTransition] = useTransition();
  // What goes: a session's id, or "others" (never an id: those are hex).
  const [sessions, hide] = useOptimistic<Session[], string>(
    state?.sessions ?? [],
    (current, gone) =>
      gone === "others"
        ? current.filter((session) => session.id === state?.current)
        : current.filter((session) => session.id !== gone),
  );
  const others = sessions.filter((session) => session.id !== state?.current);

  const end = (id: string) =>
    startTransition(async () => {
      hide(id);
      try {
        await endDevice(id);
      } catch {
        toast("Cet appareil n'a pas pu être déconnecté.");
      }
    });

  const endOthers = () =>
    startTransition(async () => {
      hide("others");
      try {
        await endOtherDevices();
      } catch {
        toast("Les autres appareils n'ont pas pu être déconnectés.");
      }
    });

  return (
    <div className={styles.page}>
      <PageBar title={<h1>Sécurité</h1>} />
      <main aria-busy={state === null} className={styles.main}>
        <section className={styles.section}>
          <h2 className={styles.heading}>appareils connectés</h2>
          <p className={styles.lead}>
            Une session dure 30 jours après sa dernière utilisation, 90 jours au
            plus. Un appareil perdu se déconnecte d'ici.
          </p>
          <ul className={styles.list}>
            {sessions.map((session) => {
              const here = session.id === state?.current;
              return (
                <li className={styles.item} key={session.id}>
                  <div className={styles.device}>
                    <span className={styles.name}>
                      {session.device || "Appareil inconnu"}
                      {here && (
                        <span className={styles.here}>cet appareil</span>
                      )}
                    </span>
                    <span className={styles.meta} suppressHydrationWarning>
                      connecté le {day.format(session.createdAt)}, vu le{" "}
                      {moment.format(session.lastSeenAt)}
                    </span>
                  </div>
                  {here ? (
                    <button
                      className={styles.action}
                      onClick={leave}
                      type="button"
                    >
                      Se déconnecter
                    </button>
                  ) : (
                    <ConfirmButton
                      className={styles.action}
                      confirm="Confirmer"
                      onConfirm={() => end(session.id)}
                    >
                      Déconnecter
                    </ConfirmButton>
                  )}
                </li>
              );
            })}
          </ul>
          {others.length > 0 && (
            <ConfirmButton
              className={styles.wide}
              confirm={`Déconnecter ${others.length} appareil${others.length > 1 ? "s" : ""} ?`}
              onConfirm={endOthers}
            >
              Déconnecter tous les autres appareils
            </ConfirmButton>
          )}
        </section>

        {children}
      </main>
    </div>
  );
}

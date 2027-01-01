"use client";

import { useActionState } from "react";
import { type LoginState, login } from "./actions";
import styles from "./page.module.scss";

const initialState: LoginState = { error: null };

export function LoginForm({ twoFactor }: { twoFactor: boolean }) {
  const messages = {
    blocked:
      "Trop d'essais. Réessayez dans un quart d'heure, ou demain si cela dure.",
    closed:
      "La connexion est fermée : le secret du code de vérification manque au site (SITE_TOTP_SECRET).",
    // Never which one: no answer tells that the password was right.
    wrong: twoFactor
      ? "Mot de passe ou code incorrect."
      : "Mot de passe incorrect.",
  };
  const [state, action, pending] = useActionState(login, initialState);

  return (
    <form
      action={action}
      className={styles.form}
      // The page asked for before logging in, to go back to it.
      onSubmit={(event) => {
        const next = event.currentTarget.elements.namedItem("next");
        if (next instanceof HTMLInputElement) {
          next.value =
            new URLSearchParams(window.location.search).get("next") ?? "";
        }
      }}
    >
      <input name="next" type="hidden" />
      {/* Lets password managers file the password under a name. */}
      <input
        autoComplete="username"
        hidden
        name="username"
        readOnly
        type="text"
        value="notes"
      />
      <label className={styles.label} htmlFor="password">
        Mot de passe
      </label>
      <input
        aria-describedby={state.error ? "login-error" : undefined}
        aria-invalid={state.error === "wrong"}
        autoComplete="current-password"
        className={styles.input}
        id="password"
        name="password"
        required
        type="password"
      />
      {twoFactor && (
        <>
          <label className={styles.label} htmlFor="code">
            Code de vérification
          </label>
          <input
            aria-describedby={state.error ? "login-error" : "code-hint"}
            aria-invalid={state.error === "wrong"}
            autoComplete="one-time-code"
            className={styles.input}
            enterKeyHint="go"
            id="code"
            inputMode="numeric"
            maxLength={7}
            name="code"
            pattern="\d{3} ?\d{3}"
            required
            type="text"
          />
          <p className={styles.hint} id="code-hint">
            Les 6 chiffres de votre application d'authentification.
          </p>
        </>
      )}
      {state.error && (
        <p className={styles.error} id="login-error" role="alert">
          {messages[state.error]}
        </p>
      )}
      <button className={styles.button} disabled={pending} type="submit">
        {pending ? "Connexion…" : "Se connecter"}
      </button>
    </form>
  );
}

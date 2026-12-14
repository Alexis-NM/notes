import type { LoginFailures } from "@/lib/queries";
import styles from "./SecurityView.module.scss";

/** What protects the notes, as facts: nothing here reacts, so nothing ships. */
export function Protections({
  failures,
  twoFactor,
}: {
  failures: LoginFailures;
  twoFactor: boolean;
}) {
  return (
    <section className={styles.section}>
      <h2 className={styles.heading}>protections</h2>
      <dl className={styles.facts}>
        <dt>Chiffrement</dt>
        <dd>
          Titres, contenus et noms de dossiers sont chiffrés (AES-256-GCM) avant
          d'entrer dans la base, avec une clé que seul le serveur détient.
        </dd>
        <dt>Double authentification</dt>
        <dd>
          {twoFactor
            ? "Activée : un code à 6 chiffres en plus du mot de passe."
            : "Désactivée. À activer avec SITE_TOTP_SECRET (voir le README)."}
        </dd>
        <dt>Connexions refusées</dt>
        <dd>
          {failures.all === 0
            ? "Aucune ces dernières 24 heures."
            : `${failures.all} ces dernières 24 heures.`}{" "}
          Au-delà de 10 essais en 15 minutes depuis une même adresse, ou de 50
          en tout, les connexions attendent.
        </dd>
        {twoFactor && failures.passwordRight > 0 && (
          <>
            <dt>Codes faux avec le bon mot de passe</dt>
            <dd className={styles.warning}>
              {failures.passwordRight} ces dernières 24 heures. Si ce n'était
              pas vous, le mot de passe est connu de quelqu'un d'autre :
              changez-le (voir le README). Après 10, plus aucune connexion n'est
              acceptée pendant une journée.
            </dd>
          </>
        )}
      </dl>
    </section>
  );
}

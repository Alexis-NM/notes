import styles from "./status.module.scss";

export default function NoteNotFound() {
  return (
    <main className={styles.page}>
      <h1 className={styles.title}>Cette note n'existe pas.</h1>
      <p className={styles.text}>
        Son adresse est peut-être incomplète.{" "}
        {/* A full load: proxy.ts sends /notes on to a new note. */}
        <a href="/notes">Écrire une nouvelle note</a>
      </p>
    </main>
  );
}

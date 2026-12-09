import Link from "next/link";
import styles from "./notes/status.module.scss";

export default function NotFound() {
  return (
    <main className={styles.page}>
      <h1 className={styles.title}>Cette page n'existe pas.</h1>
      <p className={styles.text}>
        <Link href="/">Revenir à la page blanche</Link>
      </p>
    </main>
  );
}

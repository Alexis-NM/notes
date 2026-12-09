import styles from "./WordCount.module.scss";

/** "12 mots", in the bar: nothing for an empty note. */
export function WordCount({ words }: { words: number | null }) {
  return (
    <span className={styles.count}>
      {words
        ? `${words.toLocaleString("fr-FR")} mot${words > 1 ? "s" : ""}`
        : ""}
    </span>
  );
}

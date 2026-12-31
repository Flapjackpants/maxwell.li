import styles from "./uno.module.css";

const LETTERS = [
  ["U", "red"],
  ["N", "yellow"],
  ["O", "green"],
  ["!", "blue"],
];

export function Logo() {
  return (
    <h1 className={styles.logo} aria-label="UNO">
      {LETTERS.map(([letter, color]) => (
        <span key={letter} className={styles.face} data-color={color} aria-hidden="true">
          <span className={styles.value}>{letter}</span>
        </span>
      ))}
    </h1>
  );
}

import Link from "next/link";
import { SoundButton } from "./SoundButton";
import styles from "./uno.module.css";

export default function UnoLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <Link href="/">← Home</Link>
        <SoundButton />
      </header>
      <main className={styles.main}>{children}</main>
    </div>
  );
}

"use client";

import { useState } from "react";
import type { Account } from "@/lib/uno/accounts";
import styles from "./uno.module.css";

export function AccountPanel({
  account,
  onChange,
}: {
  /** Undefined while loading. */
  account: Account | null | undefined;
  onChange: (account: Account | null) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function send(init: RequestInit) {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/uno/account", init);
      const data = await response.json();
      if (response.ok) onChange(data.account);
      else setError(data.error ?? "That did not work. Try again.");
    } catch {
      setError("No connection. Try again.");
    }
    setBusy(false);
  }

  if (account === undefined) return <p role="status">Loading your account…</p>;

  if (account) {
    const rate = account.games > 0 ? Math.round((account.wins / account.games) * 100) : 0;
    const stats = [
      ["ELO", account.elo],
      ["Best", account.peakElo],
      ["Games", account.games],
      ["Wins", account.wins],
      ["Win rate", `${rate}%`],
    ];
    return (
      <>
        <dl className={styles.stats}>
          {stats.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        {error && <p role="alert" className={styles.error}>{error}</p>}
        <button type="button" className={styles.btn} disabled={busy} onClick={() => send({ method: "DELETE" })}>
          Sign out
        </button>
      </>
    );
  }

  return (
    <form
      className={styles.stack}
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const { submitter } = event.nativeEvent as SubmitEvent;
        send({
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: (submitter as HTMLButtonElement | null)?.value === "signup" ? "signup" : "login",
            username: form.get("username"),
            password: form.get("password"),
          }),
        });
      }}
    >
      <p>Save your stats and ELO, host public games and use the queue.</p>
      <label className={styles.field}>
        Name
        <input
          name="username"
          required
          pattern="[A-Za-z0-9_]{3,16}"
          title="3 to 16 letters, numbers or _"
          maxLength={16}
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
        />
      </label>
      <label className={styles.field}>
        Password
        <input name="password" type="password" required minLength={8} maxLength={200} autoComplete="current-password" />
      </label>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      <div className={styles.choices}>
        <button type="submit" value="login" className={styles.btn} data-tone="orange" disabled={busy}>Log in</button>
        <button type="submit" value="signup" className={styles.btn} disabled={busy}>Sign up</button>
      </div>
      <a href="/api/auth/discord?app=uno" className={styles.btn} data-tone="blue">Continue with Discord</a>
      <p className={styles.note}>A forgotten password cannot be recovered. We do not ask for an email.</p>
    </form>
  );
}

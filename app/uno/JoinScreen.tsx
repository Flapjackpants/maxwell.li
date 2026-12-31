"use client";

import { useEffect, useState } from "react";
import type { OpenRoom } from "@/lib/uno/rooms";
import styles from "./uno.module.css";

const LIST_POLL_MS = 3000;

type Lists = { network: string; public: OpenRoom[]; nearby: OpenRoom[] };

export function JoinScreen({
  signedIn,
  onRoom,
  onBack,
}: {
  signedIn: boolean;
  onRoom: (code: string) => void;
  onBack: () => void;
}) {
  const [lists, setLists] = useState<Lists | null>(null);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const response = await fetch("/api/uno/rooms", { signal: AbortSignal.timeout(8000) });
        const data = response.ok ? await response.json() : null;
        if (data && !stopped) setLists(data);
      } catch {
        // The next poll tries again.
      }
      if (!stopped) timer = setTimeout(poll, LIST_POLL_MS);
    }
    poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
    // Room codes arrive only after signing in, so start over when that changes.
  }, [signedIn]);

  return (
    <div className={styles.menu}>
      <h1 className={styles.title}>Join a game</h1>

      <section>
        <div className={styles.panel}>
          <h2>Public matches</h2>
          {!signedIn && <p>Sign in on the UNO menu to join a public match. A code works without an account.</p>}
          <RoomList rooms={lists?.public} empty="No public matches right now. Host one, or use Queue now." onRoom={onRoom} />
        </div>
      </section>

      <section>
        <div className={styles.panel}>
          <h2>Have a code?</h2>
          <CodeForm onRoom={onRoom} />
        </div>
      </section>

      <section>
        <div className={styles.panel}>
          <h2>Games on your network</h2>
          <RoomList rooms={lists?.nearby} empty="No open games on your network." onRoom={onRoom} />
          {lists && <p className={styles.note}>Your network: {lists.network}</p>}
        </div>
      </section>

      <button type="button" className={styles.btn} onClick={onBack}>Back to menu</button>
    </div>
  );
}

function RoomList({
  rooms,
  empty,
  onRoom,
}: {
  rooms: OpenRoom[] | undefined;
  empty: string;
  onRoom: (code: string) => void;
}) {
  if (!rooms) return <p role="status">Looking for games…</p>;
  if (rooms.length === 0) return <p>{empty}</p>;
  return (
    <ul className={styles.list}>
      {rooms.map((room, i) => (
        <li key={room.code ?? i}>
          <span className={styles.grow}>
            {room.host} · {room.players}{room.maxPlayers && `/${room.maxPlayers}`} players
            {room.running && <small>In a round. Watch now, play in the next one.</small>}
          </span>
          <button
            type="button"
            className={styles.btn}
            aria-label={`${room.running ? "Watch" : "Join"} ${room.host}’s game`}
            disabled={room.code === null}
            onClick={() => room.code && onRoom(room.code)}
          >
            {room.running ? "Watch" : "Join"}
          </button>
        </li>
      ))}
    </ul>
  );
}

export function CodeForm({ onRoom }: { onRoom: (code: string) => void }) {
  return (
    <form
      className={styles.row}
      onSubmit={(event) => {
        event.preventDefault();
        onRoom(String(new FormData(event.currentTarget).get("code")).toUpperCase());
      }}
    >
      <label className={`${styles.field} ${styles.grow}`}>
        Game code
        <input
          name="code"
          required
          pattern="[A-Za-z]{4}"
          maxLength={4}
          title="Four letters"
          autoCapitalize="characters"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          className={styles.codeInput}
        />
      </label>
      <button type="submit" className={styles.btn}>Join by code</button>
    </form>
  );
}

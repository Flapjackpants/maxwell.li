"use client";

import { useEffect, useState } from "react";
import type { Color } from "@/lib/uno/engine";
import type { OpenRoom, RoomView } from "@/lib/uno/rooms";
import { NameField, saveName } from "./NameField";
import { Logo } from "./Logo";
import { Swirl } from "./Swirl";
import { UnoRoom } from "./UnoRoom";
import { UnoSolo } from "./UnoSolo";
import styles from "./uno.module.css";

const LIST_POLL_MS = 3000;

type Screen = { kind: "menu" } | { kind: "solo" } | { kind: "room"; code: string };

export function UnoClient({ initialCode }: { initialCode: string | null }) {
  const [screen, setScreen] = useState<Screen>(
    initialCode ? { kind: "room", code: initialCode } : { kind: "menu" },
  );

  const [tint, setTint] = useState<Color | null>(null);

  function openRoom(code: string) {
    window.history.replaceState(null, "", `/uno?room=${code}`);
    setScreen({ kind: "room", code });
  }

  function openMenu() {
    window.history.replaceState(null, "", "/uno");
    setScreen({ kind: "menu" });
  }

  return (
    <>
      <Swirl tint={tint} />
      {screen.kind === "room" && (
        <UnoRoom key={screen.code} code={screen.code} onTint={setTint} onExit={openMenu} />
      )}
      {screen.kind === "solo" && <UnoSolo onTint={setTint} onExit={openMenu} />}
      {screen.kind === "menu" && <Menu onRoom={openRoom} onSolo={() => setScreen({ kind: "solo" })} />}
    </>
  );
}

function Menu({ onRoom, onSolo }: { onRoom: (code: string) => void; onSolo: () => void }) {
  const [nearby, setNearby] = useState<{ network: string; rooms: OpenRoom[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const response = await fetch("/api/uno/rooms", { signal: AbortSignal.timeout(8000) });
        if (response.ok && !stopped) setNearby(await response.json());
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
  }, []);

  async function host(form: FormData) {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/uno/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: saveName(form), isPrivate: form.get("private") === "on" }),
      });
      const data: RoomView & { error?: string } = await response.json();
      if (response.ok) onRoom(data.code);
      else setError(data.error ?? "The game could not be created.");
    } catch {
      setError("No connection. Try again.");
    }
    setBusy(false);
  }

  return (
    <div className={styles.menu}>
      <Logo />
      {error && <p role="alert" className={styles.error}>{error}</p>}

      <section>
<div className={styles.panel}>
          <h2>Games on your network</h2>
          {nearby?.rooms.length ? (
            <ul className={styles.list}>
              {nearby.rooms.map((room) => (
                <li key={room.code}>
                  <span className={styles.grow}>
                    {room.host} · {room.players} {room.players === 1 ? "player" : "players"}
                  </span>
                  <button type="button" className={styles.btn} onClick={() => onRoom(room.code)}>
                    Join
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p>{nearby ? "No open games yet. Host one below." : "Looking for games…"}</p>
          )}
          <form
            className={styles.row}
            onSubmit={(event) => {
              event.preventDefault();
              onRoom(String(new FormData(event.currentTarget).get("code")).toUpperCase());
            }}
          >
            <label className={`${styles.field} ${styles.grow}`}>
              Have a code?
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
          {nearby && <p className={styles.note}>Your network: {nearby.network}</p>}
        </div>
      </section>

      <section>
<form
          className={styles.panel}
          onSubmit={(event) => {
            event.preventDefault();
            host(new FormData(event.currentTarget));
          }}
        >
          <h2>Host a game</h2>
          <NameField />
          <label className={styles.check}>
            <input type="checkbox" name="private" />
            <span>
              Private game
              <small>Hidden from your network. Players join with the code or QR code.</small>
            </span>
          </label>
          <button type="submit" className={styles.btn} data-tone="orange" disabled={busy}>Host</button>
        </form>
      </section>

      <section>
<div className={styles.panel}>
          <h2>Play alone</h2>
          <p>The bot sees only what you could see in its seat. It plays out thousands of possible hands before each move.</p>
          <button type="button" className={styles.btn} data-tone="orange" onClick={onSolo}>Play the bot</button>
        </div>
      </section>
    </div>
  );
}

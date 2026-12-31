"use client";

import { useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import type { Color } from "@/lib/uno/engine";
import type { RoomAction, RoomView } from "@/lib/uno/rooms";
import { NameField, saveName } from "./NameField";
import { RuleToggles } from "./RuleToggles";
import { UnoTable } from "./UnoTable";
import styles from "./uno.module.css";

// shortcut: one-second polling, switch to WebSockets if a rule ever needs split-second reactions.
const POLL_MS = 1000;

type JoinedRoom = Extract<RoomView, { joined: true }>;
type Send = (action: RoomAction) => Promise<void>;

/** Polls the room and sends actions. Everything the server returns is the full current state. */
function useRoom(code: string) {
  const [room, setRoom] = useState<RoomView | null>(null);
  const [ended, setEnded] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState(false);
  /** Counts finished actions, so a poll that began before one cannot overwrite its result. */
  const epoch = useRef(0);
  const url = `/api/uno/rooms/${code}`;

  useEffect(() => {
    let stopped = false;
    let polling = false;
    let timer: ReturnType<typeof setTimeout>;

    async function poll() {
      if (polling || stopped) return;
      polling = true;
      clearTimeout(timer);
      const startedAt = epoch.current;
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
        const data = await response.json();
        if (stopped) return;
        if (response.ok) {
          if (startedAt === epoch.current) setRoom(data);
          setOffline(false);
        } else if (response.status < 500) {
          stopped = true;
          setEnded(data.error);
          return;
        } else {
          setOffline(true);
        }
      } catch {
        if (!stopped) setOffline(true);
      } finally {
        polling = false;
      }
      if (!stopped) timer = setTimeout(poll, POLL_MS);
    }

    // Phones pause timers while the screen is off, so catch up as soon as it is back.
    const onVisible = () => {
      if (document.visibilityState === "visible") poll();
    };
    document.addEventListener("visibilitychange", onVisible);
    poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [url]);

  const send: Send = async (action) => {
    setBusy(true);
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action),
      });
      const data = await response.json();
      if (response.ok) {
        epoch.current += 1;
        setRoom(data);
        setError(null);
      } else {
        setError(data.error ?? "That did not work. Try again.");
      }
    } catch {
      setError("No connection. Try again.");
    }
    setBusy(false);
  };

  return { room, ended, error, offline, busy, send };
}

/** Keeps a phone screen on during a game. The browser drops the lock whenever the page is hidden. */
function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let stopped = false;
    let lock: WakeLockSentinel | undefined;
    async function acquire() {
      if (document.visibilityState !== "visible") return;
      try {
        const next = await navigator.wakeLock.request("screen");
        if (stopped) next.release();
        else lock = next;
      } catch {
        // Low battery mode can refuse. The game still works.
      }
    }
    acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      stopped = true;
      lock?.release();
      document.removeEventListener("visibilitychange", acquire);
    };
  }, [active]);
}

export function UnoRoom({
  code,
  onTint,
  onExit,
}: {
  code: string;
  onTint: (color: Color | null) => void;
  onExit: () => void;
}) {
  const { room, ended, error, offline, busy, send } = useRoom(code);
  useWakeLock(room?.joined === true && room.stage === "playing");

  if (ended || !room) {
    return (
      <div className={styles.menu}>
        <h1 className={styles.title}>Game {code}</h1>
        <p role="status">{ended ?? (offline ? "No connection. Trying again…" : "Loading…")}</p>
        <button type="button" className={styles.btn} onClick={onExit}>Back to menu</button>
      </div>
    );
  }

  const reconnecting = offline && <p role="status" className={styles.error}>No connection. Trying again…</p>;

  if (!room.joined) {
    return (
      <div className={styles.menu}>
        <h1 className={styles.title}>{room.host}’s game</h1>
        {reconnecting}
        {room.canJoin ? (
          <section>
<form
              className={styles.panel}
              onSubmit={(event) => {
                event.preventDefault();
                send({ type: "join", name: saveName(new FormData(event.currentTarget)) });
              }}
            >
              <p>{room.players} {room.players === 1 ? "player" : "players"} waiting</p>
              <NameField />
              {error && <p role="alert" className={styles.error}>{error}</p>}
              <button type="submit" className={styles.btn} data-tone="orange" disabled={busy}>Join</button>
            </form>
          </section>
        ) : (
          <p>This game is full, or it is running without you.</p>
        )}
        <button type="button" className={styles.btn} onClick={onExit}>Back to menu</button>
      </div>
    );
  }

  async function leave() {
    const running = room?.joined && room.stage === "playing";
    if (running && !window.confirm("Leave this game? You cannot come back to it.")) return;
    await send({ type: "leave" });
    onExit();
  }

  if (room.stage === "lobby" || !room.game) {
    return (
      <Lobby room={room} busy={busy} error={error} send={send} onLeave={leave}>
        {reconnecting}
      </Lobby>
    );
  }

  return (
    <>
      {reconnecting}
      <UnoTable view={room.game} players={room.players} busy={busy} error={error} onAction={send} onTint={onTint}>
        <Rematch room={room} busy={busy} send={send} />
      </UnoTable>
      {room.stage === "playing" && room.seat === room.hostSeat && (
        <details className={styles.manage}>
          <summary>Remove a player</summary>
          <PlayerList room={room} busy={busy} send={send} />
        </details>
      )}
      <button type="button" className={`${styles.btn} ${styles.leave}`} onClick={leave}>
        {room.stage === "closed" ? "Back to menu" : "Leave game"}
      </button>
    </>
  );
}

function Lobby({
  room,
  busy,
  error,
  send,
  onLeave,
  children,
}: {
  room: JoinedRoom;
  busy: boolean;
  error: string | null;
  send: Send;
  onLeave: () => void;
  children: React.ReactNode;
}) {
  const [copied, setCopied] = useState(false);
  const isHost = room.seat === room.hostSeat;
  const link = `${window.location.origin}/uno?room=${room.code}`;

  async function share() {
    try {
      if (navigator.share) {
        await navigator.share({ title: "UNO", url: link });
      } else {
        await navigator.clipboard.writeText(link);
        setCopied(true);
      }
    } catch {
      // Cancelled or blocked. The link is on screen to copy by hand.
    }
  }

  return (
    <div className={styles.menu}>
      <h1 className={styles.title}>{room.players[room.hostSeat].name}’s game</h1>
      {children}
      {error && <p role="alert" className={styles.error}>{error}</p>}

      <section>
<div className={styles.panel}>
          <h2>Invite players</h2>
          <p>{room.isPrivate ? "Private. Only people with this code can join." : "Listed for everyone on your network."}</p>
          <p className={styles.code}>{room.code}</p>
          <p className={styles.link}>{link}</p>
          <button type="button" className={styles.btn} onClick={share}>
            {copied ? "Link copied" : "Share link"}
          </button>
          <details open={room.isPrivate}>
            <summary>QR code</summary>
            <QRCodeSVG value={link} size={256} marginSize={4} title={`Join game ${room.code}`} className={styles.qr} />
          </details>
        </div>
      </section>

      <section>
<div className={styles.panel}>
          <h2>Players</h2>
          <PlayerList room={room} busy={busy} send={send} />
          <RuleToggles rules={room.rules} disabled={!isHost || busy} onChange={(rules) => send({ type: "rules", rules })} />
          {isHost ? (
            <button
              type="button"
              className={styles.btn} data-tone="orange"
              disabled={busy || room.players.length < 2}
              onClick={() => send({ type: "start" })}
            >
              {room.players.length < 2 ? "Waiting for players" : "Start game"}
            </button>
          ) : (
            <p role="status">Waiting for {room.players[room.hostSeat].name} to start.</p>
          )}
        </div>
      </section>
      <button type="button" className={styles.btn} onClick={onLeave}>Leave</button>
    </div>
  );
}

function PlayerList({ room, busy, send }: { room: JoinedRoom; busy: boolean; send: Send }) {
  return (
    <ul className={styles.list}>
      {room.players.map((player, seat) =>
        player.left ? null : (
          <li key={seat}>
            <span className={styles.grow}>
              {player.name}
              {seat === room.seat && " (you)"}
              {seat === room.hostSeat && " · host"}
              {player.away && " · away"}
            </span>
            {room.seat === room.hostSeat && seat !== room.seat && (
              <button
                type="button"
                className={styles.btn}
                aria-label={`Remove ${player.name}`}
                disabled={busy}
                onClick={() => send({ type: "kick", seat })}
              >
                Remove
              </button>
            )}
          </li>
        ),
      )}
    </ul>
  );
}

function Rematch({ room, busy, send }: { room: JoinedRoom; busy: boolean; send: Send }) {
  const vote = room.players[room.seat].vote;
  const tally = room.players
    .map((player, seat) => ({ ...player, seat }))
    .sort((a, b) => b.wins - a.wins);

  return (
    <>
      <h2>{room.stage === "voting" ? "Rematch?" : "Game over"}</h2>
      {room.stage === "voting" ? (
        <>
          <p className={styles.score}>{room.voteSecondsLeft}</p>
          <p>Seconds left to choose. It starts with everyone who says yes, if at least two do.</p>
          <div className={styles.choices}>
            <button
              type="button"
              className={styles.btn} data-tone="orange"
              aria-pressed={vote === true}
              disabled={busy}
              onClick={() => send({ type: "vote", yes: true })}
            >
              {vote === true ? "✓ Yes" : "Yes"}
            </button>
            <button
              type="button"
              className={styles.btn}
              aria-pressed={vote === false}
              disabled={busy}
              onClick={() => send({ type: "vote", yes: false })}
            >
              {vote === false ? "✓ No" : "No"}
            </button>
          </div>
        </>
      ) : (
        <p role="status">Not enough players wanted a rematch.</p>
      )}
      <table className={styles.tally}>
        <thead>
          <tr><th scope="col">Player</th><th scope="col">Wins</th><th scope="col">Rematch</th></tr>
        </thead>
        <tbody>
          {tally.map((player) => (
            <tr key={player.seat}>
              <th scope="row">{player.name}{player.seat === room.seat && " (you)"}</th>
              <td>{player.wins}</td>
              <td>{player.left ? "Left" : player.vote === null ? "No answer" : player.vote ? "Yes" : "No"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

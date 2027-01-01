"use client";

import { useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import type { Color } from "@/lib/uno/engine";
import type { RoomAction, RoomView } from "@/lib/uno/rooms";
import { useMediaQuery } from "@/app/components/ScrollScene";
import { Chat, ChatButton } from "./Chat";
import { Choice, LOBBY_SIZES } from "./Choice";
import { Modal } from "./Modal";
import { NameField, saveName } from "./NameField";
import { PlayerName } from "./PlayerName";
import { RuleToggles } from "./RuleToggles";
import { playCues } from "./sound";
import type { Queue } from "./UnoClient";
import { UnoTable } from "./UnoTable";
import styles from "./uno.module.css";

const RETRY_MS = 1000;

type JoinedRoom = Extract<RoomView, { joined: true }>;
type Send = (action: RoomAction) => Promise<void>;

/**
 * Follows the room and sends actions. Everything the server returns is the full current state.
 * The server holds each request until something changes, so the next one can start at once.
 */
function useRoom(code: string) {
  const [room, setRoom] = useState<RoomView | null>(null);
  const [ended, setEnded] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState(false);
  const lastSent = useRef<Promise<unknown>>(Promise.resolve());
  const latest = useRef<{ version: number; text: string } | null>(null);
  const url = `/api/uno/rooms/${code}`;

  /** Takes in an answer, unless a newer one came first or nothing changed. */
  function accept(text: string) {
    const next: RoomView = JSON.parse(text);
    if (latest.current && (next.version < latest.current.version || text === latest.current.text)) return;
    latest.current = { version: next.version, text };
    setRoom(next);
  }

  useEffect(() => {
    let stopped = false;
    let polling = false;
    let timer: ReturnType<typeof setTimeout>;

    async function poll() {
      if (polling || stopped) return;
      polling = true;
      clearTimeout(timer);
      let wait = RETRY_MS;
      const since = latest.current ? `?since=${latest.current.version}` : "";
      try {
        const response = await fetch(url + since, { signal: AbortSignal.timeout(8000) });
        const text = await response.text();
        if (stopped) return;
        if (response.ok) {
          accept(text);
          setOffline(false);
          wait = 0;
        } else if (response.status < 500) {
          stopped = true;
          setEnded(JSON.parse(text).error);
          return;
        } else {
          setOffline(true);
        }
      } catch {
        if (!stopped) setOffline(true);
      } finally {
        polling = false;
      }
      if (!stopped) timer = setTimeout(poll, wait);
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

  /** Resolves to the reason when the action did not go through, or null. */
  async function post(action: RoomAction): Promise<string | null> {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action),
      });
      const text = await response.text();
      if (!response.ok) return JSON.parse(text).error ?? "That did not work. Try again.";
      accept(text);
      return null;
    } catch {
      return "No connection. Try again.";
    }
  }

  /**
   * Actions reach the server in the order they were made, so UNO can be called while a card is still on its way.
   * Calling UNO and catching never lock the cards.
   */
  const send: Send = async (action) => {
    const locks = action.type !== "uno" && action.type !== "catch";
    if (locks) setBusy(true);
    const result = lastSent.current.then(() => post(action));
    lastSent.current = result;
    setError(await result);
    if (locks) setBusy(false);
  };
  /** Apart from `send`, so a message never locks the cards. */
  const say = (text: string) => post({ type: "chat", text });

  return { room, ended, error, offline, busy, send, say };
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

/** Plays a sound for a message from someone else, and for a player who joins the lobby. */
function useRoomSounds(room: RoomView | null) {
  const heard = useRef<{ message: number; players: number } | null>(null);
  useEffect(() => {
    if (!room?.joined) return;
    const last = room.chat.at(-1);
    const now = { message: last?.id ?? 0, players: room.players.length };
    if (heard.current) {
      if (now.message > heard.current.message && !last?.mine) playCues(["chat"]);
      if (room.stage === "lobby" && now.players > heard.current.players) playCues(["join"]);
    }
    heard.current = now;
  }, [room]);
}

export function UnoRoom({
  code,
  signedIn,
  onTint,
  onCatMode,
  onExit,
  onQueue,
}: {
  code: string;
  signedIn: boolean;
  onTint: (color: Color | null) => void;
  onCatMode: (on: boolean) => void;
  onExit: () => void;
  onQueue: Queue;
}) {
  const { room, ended, error, offline, busy, send, say } = useRoom(code);
  useWakeLock(room?.joined === true && room.stage === "playing");
  useRoomSounds(room);
  const docked = useMediaQuery("(min-width: 1200px)");

  const catMode = room?.joined === true && room.catMode;
  useEffect(() => {
    onCatMode(catMode);
    return () => onCatMode(false);
  }, [catMode, onCatMode]);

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
    const locked = room.needsAccount && !signedIn;
    return (
      <div className={styles.menu}>
        <h1 className={styles.title}>{room.host ? `${room.host}’s game` : `Game ${code}`}</h1>
        {reconnecting}
        {room.entry === "none" ? (
          <p>This game is full, or it is not open to join.</p>
        ) : locked ? (
          <p>ELO counts in this game. Sign in on the UNO menu, then open this link again.</p>
        ) : (
          <section>
            <form
              className={styles.panel}
              onSubmit={(event) => {
                event.preventDefault();
                send({ type: "join", name: signedIn ? "" : saveName(new FormData(event.currentTarget)) });
              }}
            >
              <p>
                {room.players} {room.players === 1 ? "player" : "players"}{" "}
                {room.entry === "play" ? "waiting" : "in a round. Watch now, play in the next one."}
              </p>
              {!signedIn && <NameField />}
              {error && <p role="alert" className={styles.error}>{error}</p>}
              <button type="submit" className={styles.btn} data-tone="orange" disabled={busy}>
                {room.entry === "play" ? "Join" : "Watch"}
              </button>
            </form>
          </section>
        )}
        <button type="button" className={styles.btn} onClick={onExit}>Back to menu</button>
      </div>
    );
  }

  async function leave() {
    if (room?.joined && room.stage === "playing" && room.seat !== -1) {
      const cost = room.rated ? "It counts as a loss, and you" : "You";
      if (!window.confirm(`Leave this game? ${cost} cannot come back to this round.`)) return;
    }
    await send({ type: "leave" });
    onExit();
  }

  if (room.stage === "lobby" || !room.game) {
    return room.queue ? (
      <QueueScreen room={room} busy={busy} onLeave={leave}>{reconnecting}</QueueScreen>
    ) : (
      <Lobby room={room} busy={busy} error={error} send={send} onLeave={leave}>{reconnecting}</Lobby>
    );
  }

  const watching = room.seat === -1;
  // A dialog would cover the game, so on small screens the chat sits below it for people who only watch.
  const chatBelow = watching && !docked && room.stage === "playing";

  return (
    <>
      {reconnecting}
      <div className={styles.gameMenu}>
        {(docked || room.stage === "playing") && (
          <ChatButton key={String(docked)} docked={docked} startOpen={watching} messages={room.chat} onSay={say} />
        )}
        <Modal label="Menu" title="Game menu">
          {!room.queue && <Invite room={room} />}
          <PlayerList room={room} busy={busy} send={send} />
          {room.spectators > 0 && <p>{room.spectators} watching</p>}
          <button type="button" className={styles.btn} data-tone="red" onClick={leave}>
            {room.stage === "playing" && room.seat !== -1 ? "Leave game" : "Back to menu"}
          </button>
        </Modal>
      </div>
      <UnoTable
        view={room.game}
        players={room.players}
        turnSecondsLeft={room.turnSecondsLeft}
        clocks={room.clocks}
        busy={busy}
        error={error}
        onAction={send}
        onTint={onTint}
      >
        <Results room={room} busy={busy} error={error} send={send} onExit={leave} onQueue={onQueue}>
          {!docked && <Chat messages={room.chat} onSay={say} />}
        </Results>
      </UnoTable>
      {chatBelow && (
        <section className={styles.panel} aria-label="Chat">
          <Chat messages={room.chat} onSay={say} />
        </section>
      )}
    </>
  );
}

function QueueScreen({
  room,
  busy,
  onLeave,
  children,
}: {
  room: JoinedRoom;
  busy: boolean;
  onLeave: () => void;
  children: React.ReactNode;
}) {
  const { size, ruleset } = room.queue!;
  return (
    <div className={styles.menu}>
      <h1 className={styles.title}>Finding players</h1>
      {children}
      <section>
        <div className={styles.panel}>
          <p className={styles.score} role="timer">
            {Math.floor(room.secondsLeft / 60)}:{String(room.secondsLeft % 60).padStart(2, "0")}
          </p>
          <p role="status">
            {room.players.length} of {size} players · {ruleset === "party" ? "Party" : "Tournament"} rules
          </p>
          <p className={styles.note}>It starts when the server is full. When time runs out, bots take the empty seats.</p>
          <ul className={styles.list}>
            {room.players.map((player, seat) => (
              <li key={seat}>
                <span className={styles.grow}><PlayerName color={player.color}>{player.name}</PlayerName>{seat === room.seat && " (you)"}</span>
                {player.elo}
              </li>
            ))}
          </ul>
        </div>
      </section>
      <button type="button" className={styles.btn} disabled={busy} onClick={onLeave}>Leave queue</button>
    </div>
  );
}

function Invite({ room }: { room: JoinedRoom }) {
  const [copied, setCopied] = useState(false);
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
    <>
      <p className={styles.code}>{room.code}</p>
      <p className={styles.link}>{link}</p>
      <button type="button" className={styles.btn} onClick={share}>
        {copied ? "Link copied" : "Share link"}
      </button>
      <details open={room.visibility === "private" && room.stage === "lobby"}>
        <summary>QR code</summary>
        <QRCodeSVG value={link} size={256} marginSize={4} title={`Join game ${room.code}`} className={styles.qr} />
      </details>
    </>
  );
}

const VISIBILITY_TEXT = {
  public: "Public. Anyone on the site can find it, and ELO counts.",
  network: "Listed for everyone on your network.",
  private: "Private. Only people with this code can join.",
};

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
  const isHost = room.seat === room.hostSeat;
  const locked = !isHost || busy;
  const { maxPlayers, turnTimer, rated } = room;
  const change = (settings: Partial<Pick<JoinedRoom, "maxPlayers" | "turnTimer" | "rated">>) =>
    send({ type: "settings", maxPlayers, turnTimer, rated, ...settings });

  return (
    <div className={styles.menu}>
      <h1 className={styles.title}>{room.players[room.hostSeat].name}’s game</h1>
      {children}
      {error && <p role="alert" className={styles.error}>{error}</p>}

      <section>
        <div className={styles.panel}>
          <h2>Invite players</h2>
          <p>{VISIBILITY_TEXT[room.visibility]}</p>
          <Invite room={room} />
        </div>
      </section>

      <section>
        <div className={styles.panel}>
          <h2>Players {room.players.length}{maxPlayers && `/${maxPlayers}`}</h2>
          <PlayerList room={room} busy={busy} send={send} />
          <Choice
            legend="Most players"
            name="max-players"
            options={LOBBY_SIZES}
            value={maxPlayers}
            disabled={locked}
            onChange={(value) => change({ maxPlayers: value })}
          />
          <fieldset className={styles.toggles} disabled={locked} aria-label="Game settings">
            <label className={styles.check}>
              <input
                type="checkbox"
                checked={turnTimer}
                onChange={(event) => change({ turnTimer: event.target.checked })}
              />
              <span>Turn timer<small>After 30 seconds, the game draws and passes for you.</small></span>
            </label>
            {room.visibility !== "public" && (
              <label className={styles.check}>
                <input type="checkbox" checked={rated} onChange={(event) => change({ rated: event.target.checked })} />
                <span>Count for ELO<small>Everyone needs an account. Leaving a round is a loss.</small></span>
              </label>
            )}
          </fieldset>
          <RuleToggles rules={room.rules} disabled={locked} onChange={(rules) => send({ type: "rules", rules })} />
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
              <PlayerName color={player.color}>{player.name}</PlayerName>
              {seat === room.seat && " (you)"}
              {seat === room.hostSeat && " · host"}
              {player.bot && " · bot"}
              {player.away && " · away"}
              {player.elo !== null && <small>ELO {player.elo}</small>}
            </span>
            {room.seat !== -1 && room.seat === room.hostSeat && seat !== room.seat && (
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

function Results({
  room,
  busy,
  error,
  send,
  onExit,
  onQueue,
  children,
}: {
  room: JoinedRoom;
  busy: boolean;
  error: string | null;
  send: Send;
  onExit: () => void;
  onQueue: Queue;
  children: React.ReactNode;
}) {
  const [queueError, setQueueError] = useState<string | null>(null);
  const { queue, stage } = room;
  const playing = room.seat !== -1;
  const vote = playing ? room.players[room.seat].vote : null;
  const isHost = playing && room.seat === room.hostSeat;
  const tally = room.players
    .map((player, seat) => ({ ...player, seat }))
    .sort((a, b) => b.wins - a.wins);
  // Skipping counts as the host's own yes, unless they already said no.
  const ready = room.ready + (isHost && vote === null ? 1 : 0);

  return (
    <>
      <h2>{stage === "voting" ? "Next round" : "Game over"}</h2>
      {stage === "voting" && (
        <>
          <p className={styles.score} role="timer">{room.secondsLeft}</p>
          {playing ? (
            <>
              <p>Do you want a rematch? Everyone who says yes plays, and so does everyone watching.</p>
              <div className={styles.choices}>
                {[true, false].map((yes) => (
                  <button
                    key={String(yes)}
                    type="button"
                    className={styles.btn}
                    data-tone={yes ? "orange" : undefined}
                    aria-pressed={vote === yes}
                    disabled={busy}
                    onClick={() => send({ type: "vote", yes })}
                  >
                    {vote === yes && "✓ "}{yes ? "Yes" : "No"}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <p>You play in the next round if there is a free seat.</p>
          )}
          {isHost && (
            <button type="button" className={styles.btn} data-tone="blue" disabled={busy || ready === 0} onClick={() => send({ type: "skip" })}>
              {ready < 2 ? "Back to the lobby" : `Start now (${ready} ready)`}
            </button>
          )}
        </>
      )}
      {stage === "closed" && !queue && <p role="status">Nobody wanted a rematch.</p>}
      {queue && (
        <button
          type="button"
          className={styles.btn}
          data-tone="orange"
          disabled={busy}
          onClick={async () => setQueueError(await onQueue(queue.size, queue.ruleset))}
        >
          Queue again
        </button>
      )}
      {(error ?? queueError) && <p role="alert" className={styles.error}>{error ?? queueError}</p>}
      {children}
      <table className={styles.tally}>
        <thead>
          <tr>
            <th scope="col">Player</th>
            <th scope="col">{queue ? "ELO" : "Wins"}</th>
            {!queue && room.rated && <th scope="col">ELO</th>}
            {!queue && <th scope="col">Rematch</th>}
          </tr>
        </thead>
        <tbody>
          {tally.map((player) => {
            const elo = (
              <td>
                {player.elo ?? "–"}
                {player.eloChange !== null && ` (${player.eloChange >= 0 ? "+" : ""}${player.eloChange})`}
              </td>
            );
            return (
              <tr key={player.seat}>
                <th scope="row"><PlayerName color={player.color}>{player.name}</PlayerName>{player.seat === room.seat && " (you)"}{player.bot && " · bot"}</th>
                {queue ? elo : <td>{player.wins}</td>}
                {!queue && room.rated && elo}
                {!queue && <td>{player.left ? "Left" : player.vote === null ? "No answer" : player.vote ? "Yes" : "No"}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
      <button type="button" className={styles.btn} onClick={onExit}>Back to menu</button>
    </>
  );
}

"use client";

import { useEffect, useState } from "react";
import type { Account } from "@/lib/uno/accounts";
import type { Color } from "@/lib/uno/engine";
import type { LobbySize, RoomView, Ruleset, Visibility } from "@/lib/uno/rooms";
import { AccountPanel } from "./AccountPanel";
import { CatMode } from "./CatMode";
import { Choice, LOBBY_SIZES, QUEUE_SIZES } from "./Choice";
import { CodeForm, JoinScreen } from "./JoinScreen";
import { Logo } from "./Logo";
import { Modal } from "./Modal";
import { NameField, saveName } from "./NameField";
import { Swirl } from "./Swirl";
import { UnoRoom } from "./UnoRoom";
import { UnoSolo } from "./UnoSolo";
import styles from "./uno.module.css";

type Screen = { kind: "menu" } | { kind: "join" } | { kind: "solo" } | { kind: "room"; code: string };

/** Resolves to the reason when it fails, or null once the player is in the queue. */
export type Queue = (size: LobbySize, ruleset: Ruleset) => Promise<string | null>;

/** Sends a request that ends in a room. Resolves to its code or to the reason it failed. */
async function requestRoom(url: string, body: object): Promise<{ code: string } | { error: string }> {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data: RoomView & { error?: string } = await response.json();
    return response.ok ? { code: data.code } : { error: data.error ?? "That did not work. Try again." };
  } catch {
    return { error: "No connection. Try again." };
  }
}

export function UnoClient({ initial, notice }: { initial: Screen; notice?: string }) {
  const [screen, setScreen] = useState<Screen>(initial);
  const [tint, setTint] = useState<Color | null>(null);
  const [catMode, setCatMode] = useState(false);
  const [account, setAccount] = useState<Account | null | undefined>(undefined);
  const inRoom = screen.kind === "room";

  // Also after every room, because a round may have changed the stats.
  useEffect(() => {
    if (inRoom) return;
    let stopped = false;
    fetch("/api/uno/account")
      .then((response) => response.json())
      .then((data) => {
        if (!stopped) setAccount(data.account ?? null);
      })
      .catch(() => {
        if (!stopped) setAccount((old) => old ?? null);
      });
    return () => {
      stopped = true;
    };
  }, [inRoom]);

  function show(next: Screen) {
    const path = next.kind === "room" ? `/uno?room=${next.code}` : next.kind === "join" ? "/uno/join" : "/uno";
    window.history.replaceState(null, "", path);
    window.scrollTo(0, 0);
    setScreen(next);
  }
  const openRoom = (code: string) => show({ kind: "room", code });
  const openMenu = () => show({ kind: "menu" });

  const queue: Queue = async (size, ruleset) => {
    const result = await requestRoom("/api/uno/queue", { size, ruleset });
    if ("error" in result) return result.error;
    openRoom(result.code);
    return null;
  };

  return (
    <>
      <Swirl tint={tint} />
      {catMode && <CatMode />}
      {screen.kind === "room" && (
        <UnoRoom
          key={screen.code}
          code={screen.code}
          signedIn={Boolean(account)}
          onTint={setTint}
          onCatMode={setCatMode}
          onExit={openMenu}
          onQueue={queue}
        />
      )}
      {screen.kind === "solo" && <UnoSolo onTint={setTint} onCatMode={setCatMode} onExit={openMenu} />}
      {screen.kind === "join" && <JoinScreen signedIn={Boolean(account)} onRoom={openRoom} onBack={openMenu} />}
      {screen.kind === "menu" && (
        <Menu
          account={account}
          notice={notice}
          onAccount={setAccount}
          onQueue={queue}
          onRoom={openRoom}
          onJoin={() => show({ kind: "join" })}
          onSolo={() => show({ kind: "solo" })}
        />
      )}
    </>
  );
}

function Menu({
  account,
  notice,
  onAccount,
  onQueue,
  onRoom,
  onJoin,
  onSolo,
}: {
  account: Account | null | undefined;
  notice?: string;
  onAccount: (account: Account | null) => void;
  onQueue: Queue;
  onRoom: (code: string) => void;
  onJoin: () => void;
  onSolo: () => void;
}) {
  return (
    <div className={styles.menu}>
      <Logo />
      {notice && <p role="alert" className={styles.error}>{notice}</p>}

      <section>
        <div className={styles.panel}>
          <h2>Play online</h2>
          <Modal label="Queue now" title="Queue now" tone="orange">
            <QueueForm signedIn={Boolean(account)} onQueue={onQueue} />
          </Modal>
          <button type="button" className={styles.btn} data-tone="blue" onClick={onJoin}>Join public matches</button>
          <Modal label="Enter a code" title="Enter a code">
            <CodeForm onRoom={onRoom} />
          </Modal>
        </div>
      </section>

      <section>
        <HostForm account={account} onRoom={onRoom} />
      </section>

      <section>
        <div className={styles.panel}>
          <h2>{account ? account.username : "Your account"}</h2>
          <AccountPanel account={account} onChange={onAccount} />
        </div>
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

function QueueForm({ signedIn, onQueue }: { signedIn: boolean; onQueue: Queue }) {
  const [size, setSize] = useState<LobbySize>(4);
  const [ruleset, setRuleset] = useState<Ruleset>("tournament");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const seconds = (size / 2) * 30;

  return (
    <form
      className={styles.stack}
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        setError(await onQueue(size, ruleset));
        setBusy(false);
      }}
    >
      <Choice legend="Players" name="queue-size" options={QUEUE_SIZES} value={size} onChange={setSize} />
      <Choice
        legend="Rules"
        name="queue-rules"
        options={[
          { value: "tournament", label: "Tournament", detail: "Official rules. No house rules, no special cards." },
          { value: "party", label: "Party", detail: "Every house rule and every special card." },
        ]}
        value={ruleset}
        onChange={setRuleset}
      />
      <p className={styles.note}>
        You wait at most {seconds < 60 ? `${seconds} seconds` : `${seconds / 60} ${seconds === 60 ? "minute" : "minutes"}`}.
        Then bots take the empty seats. Leaving a running game counts as a loss.
      </p>
      {!signedIn && <p className={styles.error}>Sign in first, so your ELO can be saved.</p>}
      {error && <p role="alert" className={styles.error}>{error}</p>}
      <button type="submit" className={styles.btn} data-tone="orange" disabled={busy || !signedIn}>Find a game</button>
    </form>
  );
}

function HostForm({
  account,
  onRoom,
}: {
  account: Account | null | undefined;
  onRoom: (code: string) => void;
}) {
  const [visibility, setVisibility] = useState<Visibility>("network");
  const [maxPlayers, setMaxPlayers] = useState<LobbySize | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const needsAccount = visibility === "public" && !account;

  return (
    <form
      className={styles.panel}
      onSubmit={async (event) => {
        event.preventDefault();
        const name = account ? "" : saveName(new FormData(event.currentTarget));
        setBusy(true);
        const result = await requestRoom("/api/uno/rooms", { name, visibility, maxPlayers });
        setBusy(false);
        if ("error" in result) setError(result.error);
        else onRoom(result.code);
      }}
    >
      <h2>Host a game</h2>
      {!account && <NameField />}
      <Choice
        legend="Who can find it"
        name="visibility"
        options={[
          { value: "public", label: "Everyone", detail: "Listed for the whole site. ELO counts, and turns are timed." },
          { value: "network", label: "My network", detail: "Listed for people on your Wi-Fi. The code works too." },
          { value: "private", label: "Code only", detail: "Never listed. Players join with the code or QR code." },
        ]}
        value={visibility}
        onChange={setVisibility}
      />
      <Choice legend="Most players" name="max-players" options={LOBBY_SIZES} value={maxPlayers} onChange={setMaxPlayers} />
      {needsAccount && <p className={styles.error}>Sign in below to host a public game.</p>}
      {error && <p role="alert" className={styles.error}>{error}</p>}
      <button type="submit" className={styles.btn} data-tone="orange" disabled={busy || needsAccount}>Host</button>
    </form>
  );
}

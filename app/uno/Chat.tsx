"use client";

import { useEffect, useRef, useState } from "react";
import { MAX_CHAT_LENGTH } from "@/lib/uno/limits";
import type { RoomView } from "@/lib/uno/rooms";
import { Modal } from "./Modal";
import { PlayerName } from "./PlayerName";
import styles from "./uno.module.css";

type Messages = Extract<RoomView, { joined: true }>["chat"];
/** Resolves to the reason when a message was not sent, or null. */
type Say = (text: string) => Promise<string | null>;

export function Chat({ messages, onSay }: { messages: Messages; onSay: Say }) {
  const list = useRef<HTMLOListElement>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const lastId = messages.at(-1)?.id;

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [lastId]);

  return (
    <div className={styles.chat}>
      <ol ref={list} aria-label="Messages" aria-live="polite" tabIndex={0}>
        {messages.length === 0 && <li>No messages yet.</li>}
        {messages.map(({ id, name, color, mine, text }) => (
          <li key={id}><PlayerName color={color}>{mine ? "You" : name}</PlayerName> {text}</li>
        ))}
      </ol>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      <form
        className={styles.field}
        onSubmit={async (event) => {
          event.preventDefault();
          if (!text.trim() || busy) return;
          setBusy(true);
          const problem = await onSay(text);
          setBusy(false);
          setError(problem);
          if (!problem) setText("");
        }}
      >
        <input
          aria-label="Message"
          placeholder="Say something"
          autoComplete="off"
          enterKeyHint="send"
          maxLength={MAX_CHAT_LENGTH}
          readOnly={busy}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <button type="submit" className={styles.btn} data-tone="blue" disabled={busy || !text.trim()}>Send</button>
      </form>
    </div>
  );
}

/**
 * The chat behind a button, with a count of unread messages and a short preview of each new one.
 * It opens in a dialog, or docked in the corner of the screen beside the game.
 */
export function ChatButton({
  messages,
  docked,
  startOpen,
  onSay,
}: {
  messages: Messages;
  docked: boolean;
  /** Only for a docked chat. */
  startOpen: boolean;
  onSay: Say;
}) {
  const lastId = messages.at(-1)?.id ?? 0;
  const [open, setOpen] = useState(docked && startOpen);
  const [read, setRead] = useState(lastId);
  const unread = open ? [] : messages.filter(({ id, mine }) => id > read && !mine);
  const newest = unread.at(-1);

  const label = <>Chat{unread.length > 0 && <span className={styles.unread}>{unread.length}<span className="sr-only"> new</span></span>}</>;
  const toggle = (next: boolean) => {
    setOpen(next);
    setRead(lastId);
  };

  return (
    <>
      {docked ? (
        <button type="button" className={styles.btn} aria-expanded={open} onClick={() => toggle(!open)}>{label}</button>
      ) : (
        <Modal label={label} title="Chat" onToggle={toggle}>
          <Chat messages={messages} onSay={onSay} />
        </Modal>
      )}
      {docked && open && (
        <section className={`${styles.panel} ${styles.chatDock}`} aria-label="Chat">
          <Chat messages={messages} onSay={onSay} />
        </section>
      )}
      <div className={styles.toast} aria-live="polite">
        {newest && <p key={newest.id}><PlayerName color={newest.color}>{newest.name}</PlayerName> {newest.text}</p>}
      </div>
    </>
  );
}

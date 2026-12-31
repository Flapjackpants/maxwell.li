"use client";

import { useEffect, useRef, useState } from "react";
import { MAX_CHAT_LENGTH } from "@/lib/uno/limits";
import type { RoomView } from "@/lib/uno/rooms";
import { Modal } from "./Modal";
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
        {messages.map(({ id, name, mine, text }) => (
          <li key={id} data-mine={mine}><strong>{mine ? "You" : name}</strong> {text}</li>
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

/** The chat behind a button, with a count of unread messages and a short preview of each new one. */
export function ChatButton({ messages, onSay }: { messages: Messages; onSay: Say }) {
  const lastId = messages.at(-1)?.id ?? 0;
  const [open, setOpen] = useState(false);
  const [read, setRead] = useState(lastId);
  const unread = open ? [] : messages.filter(({ id, mine }) => id > read && !mine);
  const newest = unread.at(-1);

  return (
    <>
      <Modal
        label={<>Chat{unread.length > 0 && <span className={styles.unread}>{unread.length}<span className="sr-only"> new</span></span>}</>}
        title="Chat"
        onToggle={(next) => {
          setOpen(next);
          setRead(lastId);
        }}
      >
        <Chat messages={messages} onSay={onSay} />
      </Modal>
      <div className={styles.toast} aria-live="polite">
        {newest && <p key={newest.id}><strong>{newest.name}</strong> {newest.text}</p>}
      </div>
    </>
  );
}

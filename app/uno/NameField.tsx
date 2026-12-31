"use client";

import { useEffect, useRef } from "react";
import styles from "./uno.module.css";

const NAME_KEY = "uno-name";

/** Reads the name from a submitted form and remembers it for next time. */
export function saveName(form: FormData): string {
  const name = String(form.get("name") ?? "").trim();
  try {
    localStorage.setItem(NAME_KEY, name);
  } catch {
    // Private browsing can block storage. The name still works for this game.
  }
  return name;
}

export function NameField() {
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      if (input.current) input.current.value = localStorage.getItem(NAME_KEY) ?? "";
    } catch {
      // Same as above.
    }
  }, []);

  return (
    <label className={styles.field}>
      Your name
      <input
        ref={input}
        name="name"
        maxLength={16}
        autoComplete="nickname"
        placeholder="Leave empty for a random one"
      />
    </label>
  );
}

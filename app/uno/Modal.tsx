"use client";

import { useRef } from "react";
import styles from "./uno.module.css";

/** A button that opens its content in a dialog. */
export function Modal({
  label,
  title,
  tone,
  onToggle,
  children,
}: {
  label: React.ReactNode;
  title: string;
  tone?: string;
  onToggle?: (open: boolean) => void;
  children: React.ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        type="button"
        className={styles.btn}
        data-tone={tone}
        aria-haspopup="dialog"
        onClick={() => {
          dialog.current?.showModal();
          onToggle?.(true);
        }}
      >
        {label}
      </button>
      <dialog
        ref={dialog}
        className={styles.dialog}
        aria-label={title}
        onClose={() => onToggle?.(false)}
        onClick={(event) => {
          if (event.target === dialog.current) dialog.current.close();
        }}
      >
        <div className={styles.panel}>
          <h2>{title}</h2>
          {children}
          <button type="button" className={styles.btn} onClick={() => dialog.current?.close()}>Close</button>
        </div>
      </dialog>
    </>
  );
}

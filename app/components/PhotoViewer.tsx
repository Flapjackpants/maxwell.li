"use client";

import Image from "next/image";
import { useLayoutEffect, useRef } from "react";
import type { HomeAboutImage } from "@/lib/home-content";
import { WinBar } from "./VaporArt";

export type ViewerPhoto = HomeAboutImage & { source: HTMLDivElement };

function transition(dialog: HTMLDialogElement, source: HTMLElement, closing = false) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const from = source.getBoundingClientRect();
  const to = dialog.getBoundingClientRect();
  const x = from.left + from.width / 2 - (to.left + to.width / 2);
  const y = from.top + from.height / 2 - (to.top + to.height / 2);
  // Resize the frame so the title bar and photo keep their proportions throughout.
  return dialog.animate(
    [
      { width: `${from.width}px`, height: `${from.height}px`, translate: `${x}px ${y}px` },
      { width: `${to.width}px`, height: `${to.height}px`, translate: "0 0" },
    ],
    {
      duration: 220,
      direction: closing ? "reverse" : "normal",
      easing: "cubic-bezier(0.2, 0, 0, 1)",
      fill: closing ? "forwards" : "backwards",
    },
  );
}

export function PhotoViewer({
  photo: { src, caption, source },
  onDismiss,
}: {
  photo: ViewerPhoto;
  onDismiss: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const animation = useRef<Animation | undefined>(undefined);

  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.toggleAttribute("data-gutter", window.innerWidth > document.documentElement.clientWidth);
    const thumbnail = source.querySelector("img");
    if (thumbnail?.naturalHeight) {
      dialog.style.setProperty("--photo-ratio", String(thumbnail.naturalWidth / thumbnail.naturalHeight));
      // Reuse the decoded thumbnail until the larger image arrives.
      dialog.style.setProperty("--photo-preview", `url("${thumbnail.currentSrc}")`);
    }
    dialog.showModal();
    animation.current = transition(dialog, source);
    return () => {
      animation.current?.cancel();
      dialog.close();
    };
  }, [source]);

  function dismiss() {
    const dialog = ref.current;
    if (!dialog || dialog.dataset.closing) return;
    dialog.dataset.closing = "true";
    if (animation.current?.playState === "running") {
      animation.current.reverse();
    } else {
      animation.current = transition(dialog, source, true);
    }
    if (animation.current) animation.current.onfinish = onDismiss;
    else onDismiss();
  }

  return (
    <dialog
      ref={ref}
      className="photo-viewer hud-panel"
      aria-label="Enlarged photo"
      onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) dismiss();
      }}
    >
      <WinBar onDismiss={dismiss} />
      <div className="photo-viewer__frame">
        <Image
          src={src}
          alt={caption}
          fill
          sizes="90vw"
          loading="eager"
          onLoad={({ currentTarget }) => {
            const ratio = currentTarget.naturalWidth / currentTarget.naturalHeight;
            ref.current?.style.setProperty("--photo-ratio", String(ratio));
            ref.current?.style.removeProperty("--photo-preview");
          }}
        />
      </div>
      <p className="photo-viewer__caption" aria-hidden="true">{caption}</p>
    </dialog>
  );
}

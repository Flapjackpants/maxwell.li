"use client";

import { useEffect, useState } from "react";
import { setCatMusic } from "./sound";
import styles from "./uno.module.css";

/** The secret background: a video of Mimi, with its music in place of the usual tracks. */
export function CatMode() {
  const [announcing, setAnnouncing] = useState(true);

  useEffect(() => {
    setCatMusic(true);
    return () => setCatMusic(false);
  }, []);

  // As long as the toast animation, which does not run with reduced motion.
  useEffect(() => {
    const timer = setTimeout(() => setAnnouncing(false), 5000);
    return () => clearTimeout(timer);
  }, []);

  return (
    <>
      <video
        className={styles.cats}
        src="/cat-mode.mp4"
        autoPlay={!window.matchMedia("(prefers-reduced-motion: reduce)").matches}
        loop
        muted
        playsInline
        disablePictureInPicture
        aria-hidden="true"
      />
      {announcing && (
        <div className={`${styles.toast} ${styles.catToast}`} role="status">
          <p>Cat mode enabled</p>
        </div>
      )}
    </>
  );
}

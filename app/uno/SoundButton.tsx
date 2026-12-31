"use client";

import { useEffect, useSyncExternalStore } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { Modal } from "./Modal";
import { changeSettings, DEFAULT_SOUND, getSettings, startSound, subscribe } from "./sound";
import styles from "./uno.module.css";

/** Runs the sound while UNO is open, and turns music and effects on or off. */
export function SoundButton() {
  const { music, effects } = useSyncExternalStore(subscribe, getSettings, () => DEFAULT_SOUND);
  useEffect(startSound, []);
  const Icon = music || effects ? Volume2 : VolumeX;

  return (
    <Modal label={<><Icon aria-hidden="true" /><span className="sr-only">Sound</span></>} title="Sound">
      <div>
        <label className={styles.check}>
          <input type="checkbox" checked={music} onChange={(event) => changeSettings({ music: event.target.checked })} />
          <span>Music</span>
        </label>
        <label className={styles.check}>
          <input type="checkbox" checked={effects} onChange={(event) => changeSettings({ effects: event.target.checked })} />
          <span>Sound effects</span>
        </label>
      </div>
    </Modal>
  );
}

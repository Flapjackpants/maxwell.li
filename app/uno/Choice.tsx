import type { LobbySize } from "@/lib/uno/rooms";
import styles from "./uno.module.css";

type Option<T> = { value: T; label: string; detail?: string };

export const QUEUE_SIZES: Option<LobbySize>[] = ([2, 4, 8, 16, 32] as const).map((value) => ({
  value,
  label: String(value),
}));
export const LOBBY_SIZES: Option<LobbySize | null>[] = [...QUEUE_SIZES, { value: null, label: "No limit" }];

/** One choice out of a few, shown as a row of buttons. */
export function Choice<T extends string | number | null>({
  legend,
  name,
  options,
  value,
  disabled = false,
  onChange,
}: {
  legend: string;
  name: string;
  options: Option<T>[];
  value: T;
  disabled?: boolean;
  onChange: (value: T) => void;
}) {
  const detail = options.find((option) => option.value === value)?.detail;
  return (
    <fieldset className={styles.choice} disabled={disabled}>
      <legend>{legend}</legend>
      <div>
        {options.map((option) => (
          <label key={String(option.value)}>
            <input
              type="radio"
              name={name}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
      {detail && <p className={styles.note}>{detail}</p>}
    </fieldset>
  );
}

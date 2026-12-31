import type { Rules } from "@/lib/uno/engine";
import styles from "./uno.module.css";

const RULE_TEXT: { key: keyof Rules; label: string; detail: string }[] = [
  {
    key: "stackSame",
    label: "Stack same draw cards",
    detail: "+2 on +2, and +4 on +4. The total goes to whoever cannot answer.",
  },
  { key: "fourOnTwo", label: "+4 on +2", detail: "Answer a +2 with a +4. The next player faces the total." },
  {
    key: "counterDraws",
    label: "Reverse and Skip counter draws",
    detail: "In any color. Reverse sends the penalty back, Skip passes it on.",
  },
  {
    key: "sevenZero",
    label: "7-0",
    detail: "A 7 swaps hands with a player you pick. A 0 passes every hand along.",
  },
];

export function RuleToggles({
  rules,
  disabled = false,
  onChange,
}: {
  rules: Rules;
  disabled?: boolean;
  onChange: (rules: Rules) => void;
}) {
  return (
    <fieldset className={styles.rules} disabled={disabled}>
      <legend>House rules</legend>
      {RULE_TEXT.map(({ key, label, detail }) => (
        <label key={key} className={styles.check}>
          <input
            type="checkbox"
            checked={rules[key]}
            onChange={(event) => onChange({ ...rules, [key]: event.target.checked })}
          />
          <span>
            {label}
            <small>{detail}</small>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

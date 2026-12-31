import { ChevronDown } from "lucide-react";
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
  {
    key: "sets",
    label: "Number sets",
    detail:
      "Play cards of one number together, in any order. The first must match, the last sets the color. A set of 7s or 0s counts once.",
  },
  {
    key: "automatic",
    label: "Automatic draw and UNO",
    detail: "You draw by yourself when nothing fits, and UNO is always called for you.",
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
  const active = RULE_TEXT.filter(({ key }) => rules[key]).map(({ label }) => label);

  return (
    <details className={styles.dropdown}>
      <summary>
        <span className={styles.grow}>
          House rules
          <small>{active.length > 0 ? active.join(", ") : "None"}</small>
        </span>
        <ChevronDown aria-hidden="true" />
      </summary>
      <fieldset className={styles.rules} disabled={disabled} aria-label="House rules">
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
    </details>
  );
}

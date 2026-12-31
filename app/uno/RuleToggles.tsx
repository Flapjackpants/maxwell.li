import { ChevronDown } from "lucide-react";
import type { Rules } from "@/lib/uno/engine";
import styles from "./uno.module.css";

type RuleText = { key: keyof Rules; label: string; detail: string; needs?: keyof Rules };

const FOLDERS: { title: string; rules: RuleText[] }[] = [
  {
    title: "Draw cards",
    rules: [
      {
        key: "stackSame",
        label: "Stack same draw cards",
        detail: "+2 on +2, +4 on +4, and so on. The total goes to whoever cannot answer.",
      },
      {
        key: "fourOnTwo",
        label: "Bigger on smaller",
        detail: "Answer a +2 with a +4, or any draw card with a bigger one. The next player faces the total.",
      },
      {
        key: "counterDraws",
        label: "Reverse and Skip counter draws",
        detail: "In any color. Reverse sends the penalty back, Skip passes it on.",
      },
    ],
  },
  {
    title: "Number cards",
    rules: [
      {
        key: "sets",
        label: "Number sets",
        detail:
          "Play cards of one number together, in any order. The first must match, the last sets the color. A set of 7s or 0s counts once.",
      },
      {
        key: "drawTwoSets",
        label: "+2 sets",
        detail: "Play several +2s together too. The penalties add up. Needs number sets.",
        needs: "sets",
      },
      {
        key: "sevenZero",
        label: "7-0",
        detail: "A 7 swaps hands with a player you pick. A 0 passes every hand along.",
      },
    ],
  },
  {
    title: "Special cards",
    rules: [
      {
        key: "shuffleHands",
        label: "Shuffle Hands",
        detail: "A wild that collects every hand, shuffles them together and deals them back out.",
      },
      { key: "swapHands", label: "Swap Hands", detail: "A wild that trades hands with a player you pick." },
    ],
  },
  {
    title: "No Mercy",
    rules: [
      { key: "skipEveryone", label: "Skip Everyone", detail: "You take another turn." },
      { key: "discardAll", label: "Discard All", detail: "Drops every card you hold of that color." },
      { key: "wildSix", label: "Wild +6", detail: "The next player draws 6." },
      { key: "wildTen", label: "Wild +10", detail: "The next player draws 10." },
      {
        key: "colorRoulette",
        label: "Color Roulette",
        detail: "The next player picks a color, then draws until that color shows up.",
      },
    ],
  },
  {
    title: "Game flow",
    rules: [
      {
        key: "winnerStarts",
        label: "Winner starts",
        detail: "Whoever won the last round starts the rematch. Otherwise it is random.",
      },
      {
        key: "automatic",
        label: "Automatic draw and UNO",
        detail: "You draw by yourself when nothing fits, penalties included, and UNO is always called for you.",
      },
    ],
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
  const summarize = (list: RuleText[]) =>
    list.filter(({ key, needs }) => rules[key] && (!needs || rules[needs])).map(({ label }) => label).join(", ") || "None";

  return (
    <details className={styles.dropdown}>
      <summary>
        <span className={styles.grow}>
          Game rules
          <small>{summarize(FOLDERS.flatMap((folder) => folder.rules))}</small>
        </span>
        <ChevronDown aria-hidden="true" />
      </summary>
      <div className={styles.rules}>
        {FOLDERS.map((folder) => (
          <details key={folder.title} className={styles.dropdown}>
            <summary>
              <span className={styles.grow}>
                {folder.title}
                <small>{summarize(folder.rules)}</small>
              </span>
              <ChevronDown aria-hidden="true" />
            </summary>
            <fieldset disabled={disabled} aria-label={folder.title}>
              {folder.rules.map(({ key, label, detail, needs }) => (
                <label key={key} className={styles.check}>
                  <input
                    type="checkbox"
                    checked={rules[key] && (!needs || rules[needs])}
                    disabled={needs && !rules[needs]}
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
        ))}
      </div>
    </details>
  );
}

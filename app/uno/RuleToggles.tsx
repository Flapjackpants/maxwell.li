import { ChevronDown } from "lucide-react";
import { DEFAULT_RULES, MAX_HAND_SIZE, MIN_HAND_SIZE, type Rules, type Toggle } from "@/lib/uno/engine";
import { GAME_CARDS, isParty } from "@/lib/uno/minigames";
import { GAME_HELP, GAME_NAMES } from "./CardFace";
import styles from "./uno.module.css";

type RuleText = {
  key: Toggle;
  label: string;
  detail: string;
  needs?: Toggle;
  /** Checking the box turns the rule off. */
  removes?: boolean;
};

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
      {
        key: "skipCancels",
        label: "Skip cancels draws",
        detail: "A Skip ends the whole penalty instead of passing it on. Needs Reverse and Skip counter draws.",
        needs: "counterDraws",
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
        key: "actionSets",
        label: "Action card sets",
        detail:
          "Play several draw cards, Skips or Reverses of one kind together too. Penalties add up, and each Skip skips one more player. Needs number sets.",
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
        label: "Remove Shuffle Hands",
        detail: "Takes out the wild that collects every hand, shuffles them together and deals them back out.",
        removes: true,
      },
      {
        key: "swapHands",
        label: "Remove Swap Hands",
        detail: "Takes out the wild that trades hands with a player you pick.",
        removes: true,
      },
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
    title: "Game cards",
    rules: GAME_CARDS.map((key) => ({
      key,
      label: GAME_NAMES[key],
      detail: `${isParty(key) ? "A card that starts a minigame. The longer it runs and the worse your place, the more you draw." : "A card that challenges a player to a minigame. The loser draws."} ${GAME_HELP[key]}`,
    })),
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

/** What Cruelty turns on. Shuffle Hands and Swap Hands are among these, so their cards stay in the game. */
const CRUEL = Object.keys(DEFAULT_RULES).filter((key) => key !== "handSize" && key !== "automatic") as Toggle[];

const GAME_FLOW = FOLDERS[FOLDERS.length - 1];

export function RuleToggles({
  rules,
  disabled = false,
  onChange,
}: {
  rules: Rules;
  disabled?: boolean;
  onChange: (rules: Rules) => void;
}) {
  const isChecked = ({ key, needs, removes = false }: RuleText) =>
    rules[key] !== removes && (!needs || rules[needs]);
  const summarize = (list: RuleText[], dealt: boolean) =>
    [
      ...(dealt && rules.handSize !== DEFAULT_RULES.handSize ? [`${rules.handSize} starting cards`] : []),
      ...list.filter(isChecked).map(({ label }) => label),
    ].join(", ") || "None";

  const cruel = CRUEL.every((key) => rules[key]);

  return (
    <details className={styles.dropdown}>
      <summary>
        <span className={styles.grow}>
          Game rules
          <small>{cruel ? `Cruelty${rules.automatic ? ", Automatic draw and UNO" : ""}` : summarize(FOLDERS.flatMap((folder) => folder.rules), true)}</small>
        </span>
        <ChevronDown aria-hidden="true" />
      </summary>
      <div className={styles.rules}>
        <fieldset disabled={disabled} aria-label="All rules">
          <label className={styles.check}>
            <input
              type="checkbox"
              checked={cruel}
              onChange={({ target }) =>
                onChange({
                  ...rules,
                  ...Object.fromEntries(CRUEL.map((key) => [key, target.checked || DEFAULT_RULES[key]])),
                })
              }
            />
            <span>
              Cruelty
              <small>Turns on every rule except automatic draw and UNO. Shuffle Hands and Swap Hands stay in the game.</small>
            </span>
          </label>
        </fieldset>
        {FOLDERS.map((folder) => (
          <details key={folder.title} className={styles.dropdown}>
            <summary>
              <span className={styles.grow}>
                {folder.title}
                <small>{summarize(folder.rules, folder === GAME_FLOW)}</small>
              </span>
              <ChevronDown aria-hidden="true" />
            </summary>
            <fieldset disabled={disabled} aria-label={folder.title}>
              {folder === GAME_FLOW && (
                <label className={`${styles.field} ${styles.handSize}`}>
                  Starting cards
                  <select value={rules.handSize} onChange={(event) => onChange({ ...rules, handSize: Number(event.target.value) })}>
                    {Array.from({ length: MAX_HAND_SIZE - MIN_HAND_SIZE + 1 }, (_, i) => MIN_HAND_SIZE + i).map((count) => (
                      <option key={count}>{count}</option>
                    ))}
                  </select>
                </label>
              )}
              {folder.rules.map((rule) => (
                <label key={rule.key} className={styles.check}>
                  <input
                    type="checkbox"
                    checked={isChecked(rule)}
                    disabled={rule.needs && !rules[rule.needs]}
                    onChange={(event) => onChange({ ...rules, [rule.key]: event.target.checked !== Boolean(rule.removes) })}
                  />
                  <span>
                    {rule.label}
                    <small>{rule.detail}</small>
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

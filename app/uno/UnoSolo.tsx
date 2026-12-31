"use client";

import { useEffect, useState } from "react";
import { chooseAction } from "@/lib/uno/bot";
import { CAT_MODE_OFF, nextCatMode } from "@/lib/uno/cat-mode";
import { applyAction, DEFAULT_RULES, newGame, viewFor, type Action, type Color, type Game } from "@/lib/uno/engine";
import { Modal } from "./Modal";
import { RuleToggles } from "./RuleToggles";
import { UnoTable } from "./UnoTable";
import styles from "./uno.module.css";

const YOU = 0;
const BOT = 1;
const BOT_TURN_MS = 900;
/** Between the cards of one penalty. */
const BOT_DRAW_MS = 350;
/** Leaves time to call UNO late before the bot catches it. */
const BOT_CATCH_MS = 2500;

export function UnoSolo({
  onTint,
  onCatMode,
  onExit,
}: {
  onTint: (color: Color | null) => void;
  onCatMode: (on: boolean) => void;
  onExit: () => void;
}) {
  const [rules, setRules] = useState(DEFAULT_RULES);
  const [cat, setCat] = useState(CAT_MODE_OFF);
  const [game, setGame] = useState<Game | null>(null);
  const [wins, setWins] = useState([0, 0]);
  const [lastWinner, setLastWinner] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    onCatMode(cat.on);
    return () => onCatMode(false);
  }, [cat.on, onCatMode]);

  function commit(next: Game) {
    setGame(next);
    setError(null);
    if (next.winner !== null) {
      setLastWinner(next.winner);
      setWins((old) => old.map((count, seat) => count + (seat === next.winner ? 1 : 0)));
    }
  }

  function deal() {
    const starter = rules.winnerStarts && lastWinner !== null ? lastWinner : undefined;
    setGame(newGame(2, rules, Math.random, starter));
  }

  function act(action: Action) {
    if (!game) return;
    const next = structuredClone(game);
    const problem = applyAction(next, YOU, action);
    if (problem) setError(problem);
    else commit(next);
  }

  useEffect(() => {
    if (!game || game.winner !== null) return;
    const catching = game.exposed === YOU;
    if (!catching && game.turn !== BOT) return;
    const timer = setTimeout(() => {
      const next = structuredClone(game);
      if (catching) {
        applyAction(next, BOT, { type: "catch" });
      } else {
        applyAction(next, BOT, chooseAction(viewFor(next, BOT)));
        if (next.exposed === BOT) applyAction(next, BOT, { type: "uno" });
      }
      commit(next);
    }, catching ? BOT_CATCH_MS : game.paying ? BOT_DRAW_MS : BOT_TURN_MS);
    return () => clearTimeout(timer);
  }, [game]);

  if (!game) {
    return (
      <div className={styles.menu}>
        <h1 className={styles.title}>You vs. the bot</h1>
        <section>
<div className={styles.panel}>
            <RuleToggles
              rules={rules}
              onChange={(next) => {
                setCat(nextCatMode(cat, rules, next));
                setRules(next);
              }}
            />
            <button type="button" className={styles.btn} data-tone="orange" onClick={deal}>
              Start
            </button>
          </div>
        </section>
        <button type="button" className={styles.btn} onClick={onExit}>Back to menu</button>
      </div>
    );
  }

  return (
    <>
      <div className={styles.gameMenu}>
        <Modal label="Menu" title="Game menu">
          <button type="button" className={styles.btn} data-tone="red" onClick={onExit}>Leave game</button>
        </Modal>
      </div>
      <UnoTable
        view={viewFor(game, YOU)}
        players={[{ name: "You", wins: wins[YOU] }, { name: "Bot", wins: wins[BOT] }]}
        busy={false}
        error={error}
        onAction={act}
        onTint={onTint}
      >
        <p className={styles.score}>You {wins[YOU]} · Bot {wins[BOT]}</p>
        <button type="button" className={styles.btn} data-tone="orange" onClick={deal}>
          Rematch
        </button>
        <button type="button" className={styles.btn} onClick={() => setGame(null)}>Change rules</button>
        <button type="button" className={styles.btn} onClick={onExit}>Back to menu</button>
      </UnoTable>
    </>
  );
}

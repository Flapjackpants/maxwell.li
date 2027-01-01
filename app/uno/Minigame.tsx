"use client";

import { useState } from "react";
import { Crown, Gem, Hand, Scissors } from "lucide-react";
import { maxBet, owesAnswer, wrongBetCost, type Action, type Duel, type GameEvent, type View } from "@/lib/uno/engine";
import {
  boxLines,
  checkersEnds,
  checkersMove,
  CHECKERS_SIZE,
  CONNECT_COLUMNS,
  DOTS_SIZE,
  GOMOKU_SIZE,
  legalMoves,
  penaltyFor,
  type Board,
  type GameCard,
  type Side,
} from "@/lib/uno/minigames";
import { GAME_HELP, GAME_NAMES } from "./CardFace";
import { playCues } from "./sound";
import styles from "./uno.module.css";

const PICKS = [
  { name: "Rock", Icon: Gem },
  { name: "Paper", Icon: Hand },
  { name: "Scissors", Icon: Scissors },
];
const SIDES: Side[] = [0, 1];

/** The sides differ in shape as well as color: a solid disc and a ring. */
function Piece({ side, king = false }: { side: number; king?: boolean }) {
  return <span className={styles.piece} data-side={side} aria-hidden="true">{king && <Crown />}</span>;
}

type BoardProps = {
  board: Board;
  /** The side of the viewer, or -1. */
  side: number;
  /** Legal moves while it is the viewer's turn, else none. */
  moves: number[];
  onMove: (move: number) => void;
};

/**
 * One tappable spot. It is never really disabled, so the keyboard keeps its place on the board between turns.
 */
function Cell({
  label,
  on,
  onTap,
  className = styles.cell,
  children,
  ...data
}: {
  label: string;
  /** Whether tapping it does something now. */
  on: boolean;
  onTap: () => void;
  className?: string;
  children?: React.ReactNode;
  "data-last"?: boolean;
  "data-won"?: boolean;
  "data-dark"?: boolean;
  "data-upright"?: boolean;
  "data-side"?: number | null;
  "aria-pressed"?: boolean;
}) {
  return (
    <button type="button" className={className} aria-label={label} aria-disabled={!on} onClick={() => on && onTap()} {...data}>
      {children}
    </button>
  );
}

const ownerName = (owner: number | null | undefined) =>
  owner == null ? "empty" : `${owner % 2 === 0 ? "disc" : "ring"}${owner >= 2 ? " king" : ""}`;

function ConnectBoard({ board, moves, onMove }: BoardProps) {
  const rows = board.cells.length / CONNECT_COLUMNS;
  return (
    <div className={styles.board} data-kind="connect4">
      {Array.from({ length: CONNECT_COLUMNS }, (_, column) => {
        const cells = Array.from({ length: rows }, (_, row) => row * CONNECT_COLUMNS + column);
        const held = cells.map((cell) => board.cells[cell]).filter((owner) => owner !== null);
        return (
          <Cell
            key={column}
            className={styles.column}
            label={`Column ${column + 1}, from the top: ${held.map(ownerName).join(", ") || "empty"}`}
            on={moves.includes(column)}
            onTap={() => onMove(column)}
          >
            {cells.map((cell) => (
              <span key={cell} className={styles.hole} data-last={board.last === cell} data-won={board.line.includes(cell)}>
                {board.cells[cell] !== null && <Piece side={board.cells[cell]} />}
              </span>
            ))}
          </Cell>
        );
      })}
    </div>
  );
}

function GomokuBoard({ board, moves, onMove }: BoardProps) {
  return (
    <div className={styles.board} data-kind="gomoku">
      {board.cells.map((owner, cell) => (
        <Cell
          key={cell}
          label={`Row ${Math.floor(cell / GOMOKU_SIZE) + 1}, column ${(cell % GOMOKU_SIZE) + 1}, ${ownerName(owner)}`}
          on={moves.includes(cell)}
          onTap={() => onMove(cell)}
          data-last={board.last === cell}
          data-won={board.line.includes(cell)}
        >
          {owner !== null && <Piece side={owner} />}
        </Cell>
      ))}
    </div>
  );
}

function UltimateBoard({ board, moves, onMove }: BoardProps) {
  return (
    <div className={styles.board} data-kind="ultimate">
      {board.boxes.map((owner, box) => {
        const open = board.result === null && owner === null && (board.forced === null || board.forced === box);
        return (
          <div key={box} className={styles.small} data-open={open} data-owner={owner} data-won={board.line.includes(box)}>
            {board.cells.slice(box * 9, box * 9 + 9).map((mark, i) => (
              <Cell
                key={i}
                label={`Board ${box + 1}, cell ${i + 1}, ${ownerName(mark)}`}
                on={moves.includes(box * 9 + i)}
                onTap={() => onMove(box * 9 + i)}
                data-last={board.last === box * 9 + i}
              >
                {mark !== null && <Piece side={mark} />}
              </Cell>
            ))}
            {typeof owner === "number" && (
              <span className={styles.taken} role="img" aria-label={`Board ${box + 1} won by ${ownerName(owner)}`}>
                <Piece side={owner} />
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

function DotsBoard({ board, moves, onMove }: BoardProps) {
  const track = DOTS_SIZE * 2 + 1;
  return (
    <div className={styles.board} data-kind="dots">
      {Array.from({ length: track * track }, (_, i) => {
        const x = i % track;
        const y = Math.floor(i / track);
        if (x % 2 === 0 && y % 2 === 0) return <span key={i} className={styles.dot} />;
        // Lines on the far edge belong to the last box of their row or column.
        const column = Math.min(Math.floor(x / 2), DOTS_SIZE - 1);
        const row = Math.min(Math.floor(y / 2), DOTS_SIZE - 1);
        const box = row * DOTS_SIZE + column;
        if (x % 2 === 1 && y % 2 === 1) {
          const owner = board.boxes[box];
          return <span key={i} className={styles.box}>{typeof owner === "number" && <Piece side={owner} />}</span>;
        }
        const flat = y % 2 === 0;
        const [top, bottom, left, right] = boxLines(box);
        const line = flat ? (y / 2 > row ? bottom : top) : x / 2 > column ? right : left;
        const owner = board.cells[line];
        return (
          <Cell
            key={i}
            className={styles.edge}
            label={`${flat ? "Horizontal" : "Vertical"} line, row ${Math.floor(y / 2) + 1}, column ${Math.floor(x / 2) + 1}, ${owner === null ? "free" : "drawn"}`}
            on={moves.includes(line)}
            onTap={() => onMove(line)}
            data-upright={!flat}
            data-side={owner}
            data-last={board.last === line}
          />
        );
      })}
    </div>
  );
}

function CheckersBoard({ board, side, moves, onMove }: BoardProps) {
  const [picked, setPicked] = useState<number | null>(null);
  const ends = moves.map(checkersEnds);
  // A piece that has to keep capturing is picked already.
  const from = board.forced ?? picked;
  const active = ends.some(([start]) => start === from) ? from : null;
  const order = board.cells.map((_, cell) => cell);
  // Everyone sees their own pieces at the bottom.
  if (side === 1) order.reverse();
  return (
    <div className={styles.board} data-kind="checkers">
      {order.map((cell) => {
        const row = Math.floor(cell / CHECKERS_SIZE);
        const column = cell % CHECKERS_SIZE;
        const piece = board.cells[cell];
        if ((row + column) % 2 === 0) return <span key={cell} className={styles.cell} />;
        const isTarget = active !== null && ends.some(([start, end]) => start === active && end === cell);
        const canPick = ends.some(([start]) => start === cell);
        return (
          <Cell
            key={cell}
            label={`Row ${row + 1}, column ${column + 1}, ${ownerName(piece)}${isTarget ? ", move here" : ""}`}
            on={isTarget || canPick}
            onTap={() => {
              if (isTarget) {
                setPicked(null);
                onMove(checkersMove(active, cell));
              } else {
                playCues(["tap"]);
                setPicked(cell);
              }
            }}
            data-dark
            data-last={board.last === cell}
            aria-pressed={canPick ? active === cell : undefined}
          >
            {piece !== null && <Piece side={piece % 2} king={piece >= 2} />}
          </Cell>
        );
      })}
    </div>
  );
}

function RpsBoard({ board, side, moves, onMove }: BoardProps) {
  const score = (of: Side) => board.boxes.filter((round) => round === of).length;
  return (
    <div className={styles.rps}>
      <p className={styles.score}><Piece side={0} /> {score(0)} : {score(1)} <Piece side={1} /></p>
      <ol aria-label="Rounds">
        {board.boxes.map((winner, round) => (
          <li key={round}>
            {SIDES.map((of) => {
              const { name, Icon } = PICKS[board.cells[round * 2 + of]!];
              return <span key={of} data-won={winner === of}><Icon role="img" aria-label={name} /></span>;
            })}
          </li>
        ))}
      </ol>
      {side !== -1 && board.result === null && (
        <div className={styles.picks}>
          {PICKS.map(({ name, Icon }, pick) => (
            <button key={name} type="button" className={styles.btn} data-tone="blue" disabled={!moves.includes(pick)} onClick={() => onMove(pick)}>
              <Icon aria-hidden="true" /> {name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const BOARDS: Record<GameCard, React.ComponentType<BoardProps>> = {
  connect4: ConnectBoard,
  ultimate: UltimateBoard,
  gomoku: GomokuBoard,
  dots: DotsBoard,
  rps: RpsBoard,
  checkers: CheckersBoard,
};

/** What everyone can do before the first move: get ready, double, or bet. */
function Intro({
  view,
  duel,
  nameOf,
  busy,
  onAction,
}: {
  view: View;
  duel: Duel;
  nameOf: (seat: number) => string;
  busy: boolean;
  onAction: (action: Action) => void | Promise<void>;
}) {
  const [count, setCount] = useState(1);
  const { seat } = view;
  const side = duel.seats.indexOf(seat);
  const most = maxBet(view.hand.length);

  if (side !== -1) {
    const rival = duel.double[1 - side];
    if (duel.double[side] !== null) return <p role="status">Waiting for the others…</p>;
    return (
      <>
        {rival === true && <p role="status">{nameOf(duel.seats[1 - side])} wants to double the penalty.</p>}
        <div className={styles.choices}>
          <button type="button" className={styles.btn} data-tone="orange" disabled={busy} onClick={() => onAction({ type: "ready", double: false })}>
            Ready
          </button>
          <button
            type="button"
            className={styles.btn}
            data-tone="red"
            data-hot={rival === true}
            disabled={busy || rival === false}
            onClick={() => onAction({ type: "ready", double: true })}
          >
            Double
          </button>
        </div>
        <p className={styles.note}>The penalty doubles, up to 10 cards, only if you both choose Double.</p>
      </>
    );
  }
  if (seat === -1) return null;
  if (!owesAnswer(duel, seat, view.hand.length)) {
    return <p role="status">{most === 0 ? "You need two cards to bet." : "Your answer is in. Waiting for the others…"}</p>;
  }
  const bet = Math.min(count, most);
  return (
    <>
      <label className={styles.stake}>
        Bet {bet} {bet === 1 ? "card" : "cards"}
        <input type="range" min={1} max={most} value={bet} onChange={(event) => setCount(Number(event.target.value))} />
      </label>
      <p className={styles.note}>
        Right: {bet} {bet === 1 ? "card leaves" : "cards leave"} your hand. Wrong: you draw {wrongBetCost(bet)}.
      </p>
      <div className={styles.choices}>
        {duel.seats.map((on) => (
          <button key={on} type="button" className={styles.btn} data-tone="orange" disabled={busy} onClick={() => onAction({ type: "bet", on, count: bet })}>
            On {nameOf(on)}
          </button>
        ))}
      </div>
      <button type="button" className={styles.btn} disabled={busy} onClick={() => onAction({ type: "bet", on: null, count: 0 })}>
        No bet
      </button>
    </>
  );
}

/** The running minigame, in place of the deck and the pile. */
export function Minigame({
  view,
  duel,
  nameOf,
  secondsLeft,
  reserveSecondsLeft,
  busy,
  onAction,
  children,
}: {
  view: View;
  duel: Duel;
  nameOf: (seat: number) => string;
  secondsLeft: number | null;
  reserveSecondsLeft: number | null;
  busy: boolean;
  onAction: (action: Action) => void | Promise<void>;
  /** The button to call UNO or catch someone, which would otherwise be on the pile. */
  children?: React.ReactNode;
}) {
  const { kind, seats, board, intro, double } = duel;
  const BoardView = BOARDS[kind];
  const doubled = double[0] === true && double[1] === true;
  const penalty = penaltyFor(board.moves, doubled);
  const myMove = !intro && view.turn === view.seat;
  const bets = intro ? [] : duel.bets.flatMap((bet, seat) => (bet && bet.on !== null ? [`${nameOf(seat)}: ${bet.count} on ${nameOf(bet.on)}`] : []));
  const draws = (seat: number, count: number) => (seat === view.seat ? `you draw ${count}` : `${nameOf(seat)} draws ${count}`);

  return (
    <section className={`${styles.panel} ${styles.duel}`} aria-label={GAME_NAMES[kind]}>
      <div className={styles.duelHead}>
        <h2>{GAME_NAMES[kind]}</h2>
        {secondsLeft !== null && (
          <span role="timer" data-hot={!intro && secondsLeft <= 2}>
            {secondsLeft === 0 && reserveSecondsLeft !== null ? `Reserve ${reserveSecondsLeft}s` : `${secondsLeft}s`}
          </span>
        )}
      </div>
      <p className={styles.versus}>
        {SIDES.map((side) => (
          <span key={side} data-turn={!intro && board.mover === side}>
            <Piece side={side} /> {nameOf(seats[side])}
          </span>
        ))}
      </p>
      <p className={styles.note}>{GAME_HELP[kind]}</p>
      {intro ? (
        <>
          <p className={styles.note}>
            The loser draws 1 card for every 5 moves, from 2 to 6. {nameOf(seats[1])} played the card and would draw half.
          </p>
          <Intro view={view} duel={duel} nameOf={nameOf} busy={busy} onAction={onAction} />
        </>
      ) : (
        <>
          <BoardView
            board={board}
            side={seats.indexOf(view.seat)}
            moves={myMove && !busy ? legalMoves(kind, board) : []}
            onMove={(cell) => {
              playCues(["tap"]);
              onAction({ type: "move", cell });
            }}
          />
          <p className={styles.note}>
            {doubled && "Doubled! "}The loser pays: {draws(seats[0], penalty)}, or {draws(seats[1], Math.floor(penalty / 2))}.
          </p>
        </>
      )}
      {bets.length > 0 && <p className={styles.note}>Bets: {bets.join(" · ")}</p>}
      {children}
    </section>
  );
}

/** The final board and what it cost everyone. */
export function MinigameResult({
  events,
  seat,
  describe,
  onClose,
}: {
  /** From the end of the minigame on. */
  events: GameEvent[];
  seat: number;
  describe: (event: GameEvent) => string;
  onClose: () => void;
}) {
  const [end] = events;
  if (end.type !== "duelEnd") return null;
  const { kind, board, seats } = end.duel;
  const BoardView = BOARDS[kind];
  const settled = end.winner === null ? [] : [events.find((event) => event.type === "draw"), events.find((event) => event.type === "bets")];
  return (
    <section className={`${styles.panel} ${styles.duel}`} aria-label="Minigame result">
      <h2>{describe(end)}!</h2>
      <BoardView board={board} side={seats.indexOf(seat)} moves={[]} onMove={() => {}} />
      {settled.map((event) => event && <p key={event.type}>{describe(event)}.</p>)}
      <button type="button" className={styles.btn} data-tone="orange" onClick={onClose}>Continue</button>
    </section>
  );
}

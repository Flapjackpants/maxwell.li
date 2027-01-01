"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  ChessBishop, ChessKing, ChessKnight, ChessPawn, ChessQueen, ChessRook, Crown, Dice1, Dice2, Dice3, Dice4, Dice5, Dice6, Gem, Hand,
  Scissors, Square,
} from "lucide-react";
import { isDoubled, maxBet, owesAnswer, wrongBetCost, type Action, type Duel, type GameEvent, type View } from "@/lib/uno/engine";
import { minigameChanges } from "@/lib/uno/deal";
import {
  afterPremoves,
  bidOf,
  boxLines,
  CHAIN_SIZE,
  chainCell,
  CHECKERS_SIZE,
  chessCheck,
  CHESS_PIECES,
  CHESS_SIZE,
  CONNECT_COLUMNS,
  DOTS_SIZE,
  GOMOKU_SIZE,
  hopRows,
  isParty,
  isPieceGame,
  legalMoves,
  LIAR_CALL,
  liarBid,
  MAX_DOUBLED,
  MAX_PENALTY,
  MIN_PENALTY,
  moveEnds,
  MOVES_PER_CARD,
  packMove,
  penaltyFor,
  placePenalty,
  premoveChoices,
  type Board,
  type GameCard,
  type Side,
} from "@/lib/uno/minigames";
import { GAME_HELP, GAME_NAMES } from "./CardFace";
import { playerColor, PlayerName } from "./PlayerName";
import { playCues } from "./sound";
import styles from "./uno.module.css";

const PICKS = [
  { name: "Rock", Icon: Gem },
  { name: "Paper", Icon: Hand },
  { name: "Scissors", Icon: Scissors },
];
const SIDES: Side[] = [0, 1];
const DICE = [Dice1, Dice2, Dice3, Dice4, Dice5, Dice6];
const CHESS_ICONS = [ChessPawn, ChessKnight, ChessBishop, ChessRook, ChessQueen, ChessKing];
const COST = `1 card for every ${MOVES_PER_CARD} moves, from ${MIN_PENALTY} to ${MAX_PENALTY}`;
/** A clock turns red from here on. */
const LOW_SECONDS = 5;
/** How far the pointer moves before a tap becomes a drag, in pixels. */
const DRAG_START = 6;

/** The color of a side. The panel around each board sets it to the color of its player. */
const toneOf = (side: number) => ({ "--tone": `var(--side-${side})` }) as CSSProperties;

/** Two sides differ in shape as well as color: a solid disc and a ring. With more sides, each disc carries its number. */
function Piece({ side, king = false, numbered = false }: { side: number; king?: boolean; numbered?: boolean }) {
  return (
    <span className={styles.piece} data-piece data-ring={!numbered && side === 1} style={toneOf(side)} aria-hidden="true">
      {king && <Crown />}
      {numbered && side + 1}
    </span>
  );
}

type BoardProps = {
  board: Board;
  /** The side of the viewer, or -1. */
  side: number;
  /** Legal moves while it is the viewer's turn, else what they can premove. */
  moves: number[];
  /** Plays the move, or adds it to the premoves while someone else moves. */
  onMove: (move: number) => void;
  /** Moves that wait for the viewer's next turns, in order. */
  premoves: number[];
  /** Whether a move now is a premove. */
  waiting: boolean;
  /** Drops this premove and all after it. */
  onCancel: (index: number) => void;
  nameOf: (side: Side) => React.ReactNode;
};

type Plan = {
  moves: number[];
  /** How many moves the board had when the first of these was sent. Until the board moves on, it is still on its way. */
  sent: number | null;
  /** The dice in the game back then. Plans for Liar's Dice end with their round. */
  dice: number;
};
const NO_PLAN: Plan = { moves: [], sent: null, dice: 0 };

/** Tapping the same spot again adds another premove in these games. In the others it takes the premove back. */
const REPEATS: readonly GameCard[] = ["connect4", "chain", "rps", "liar"];

/**
 * Lets a player plan any number of moves while others move. Each turn plays the first one.
 * If that one is not legal by then, the whole plan is dropped, because the rest was built on it.
 */
function usePremoves(kind: GameCard, board: Board, side: number, legal: number[], send: (move: number) => void) {
  const [plan, setPlan] = useState(NO_PLAN);
  const dice = board.dice.flat().length;
  const current = plan.dice === dice;
  const landed = plan.sent !== null && board.moves > plan.sent;
  const premoves = !current ? [] : landed ? plan.moves.slice(1) : plan.moves;
  const sent = current && !landed ? plan.sent : null;
  const myMove = legal.length > 0;
  const waiting = !myMove && side !== -1 && board.result === null && board.places[side] === null;

  useEffect(() => {
    if (!myMove || premoves.length === 0) return;
    const timer = setTimeout(() => {
      // It is still our turn after a move was sent, so that move failed.
      if (sent !== null || !legal.includes(premoves[0])) return setPlan(NO_PLAN);
      setPlan({ moves: premoves, sent: board.moves, dice });
      send(premoves[0]);
    });
    return () => clearTimeout(timer);
  });

  /** The first premove stays when it is on its way already. */
  const onCancel = (index: number) => setPlan({ moves: premoves.slice(0, Math.max(index, sent === null ? 0 : 1)), sent, dice });

  return {
    premoves,
    waiting,
    onCancel,
    /** How many of them can still be taken back. */
    open: premoves.length - (sent === null ? 0 : 1),
    moves: waiting ? premoveChoices(kind, board, side, premoves) : legal,
    board: premoves.length > 0 ? { ...board, cells: afterPremoves(kind, board, side, premoves).cells } : board,
    onMove: (move: number) => {
      if (!waiting) {
        setPlan({ moves: [move], sent: board.moves, dice });
        send(move);
        return;
      }
      playCues(["tap"]);
      const index = REPEATS.includes(kind) || isPieceGame(kind) ? -1 : premoves.indexOf(move);
      if (index === -1) setPlan({ moves: [...premoves, move], sent, dice });
      else onCancel(index);
    },
  };
}

/** The places of a spot in the premoves, from 1. */
const turnsAt = (premoves: number[], move: number) => premoves.flatMap((other, i) => (other === move ? [i + 1] : []));

/** Marks a spot with its places in the premoves. */
function PremoveMark({ turns }: { turns: number[] }) {
  return turns.length > 0 && <span className={styles.premove} aria-hidden="true">{turns.join(" ")}</span>;
}

/**
 * One tappable spot. It is never really disabled, so the keyboard keeps its place on the board between turns.
 */
function Cell({
  label,
  on,
  onTap,
  className = styles.cell,
  premoves = [],
  children,
  ...data
}: {
  label: string;
  /** Whether tapping it does something now. */
  on: boolean;
  onTap: () => void;
  className?: string;
  /** Its places in the premoves. */
  premoves?: number[];
  children?: React.ReactNode;
  "data-last"?: boolean;
  "data-won"?: boolean;
  "data-dark"?: boolean;
  "data-upright"?: boolean;
  "data-check"?: boolean;
  "data-light"?: boolean;
  "data-cell"?: number;
  "data-own"?: boolean;
  "data-target"?: boolean;
  "data-queued"?: boolean;
  style?: CSSProperties;
  "aria-pressed"?: boolean;
}) {
  return (
    <button
      type="button"
      className={className}
      aria-label={premoves.length > 0 ? `${label}, premove ${premoves.join(" and ")}` : label}
      aria-disabled={!on}
      onClick={() => on && onTap()}
      data-queued={premoves.length > 0}
      {...data}
    >
      {children}
      <PremoveMark turns={premoves} />
    </button>
  );
}

/**
 * Moving pieces from cell to cell: tap a piece and its target, or drag it there.
 * While someone else moves, the same gestures add premoves. Tapping where one starts takes it back.
 */
function usePieces({ board, moves, onMove, premoves, waiting, onCancel }: BoardProps, owns: (cell: number) => boolean) {
  const [picked, setPicked] = useState<number | null>(null);
  const drag = useRef<{ id: number; from: number; x: number; y: number; piece: HTMLElement; moved: boolean } | null>(null);
  const dropped = useRef(false);

  const ends = moves.map(moveEnds);
  const planned = premoves.map(moveEnds);
  const canPick = (cell: number) => owns(cell) && (waiting || ends.some(([from]) => from === cell));
  // A piece that has to keep capturing is picked already.
  const from = !waiting && board.forced !== null ? board.forced : picked;
  const active = from !== null && canPick(from) ? from : null;
  const isTarget = (cell: number) => active !== null && ends.some(([start, end]) => start === active && end === cell);

  function move(start: number, end: number) {
    const next = packMove(start, end);
    setPicked(null);
    if (waiting || moves.includes(next)) onMove(next);
  }

  function tap(cell: number) {
    if (active !== null && active !== cell && (waiting ? !owns(cell) : isTarget(cell))) {
      move(active, cell);
    } else if (waiting && !owns(cell) && planned.some(([start]) => start === cell)) {
      onCancel(planned.findLastIndex(([start]) => start === cell));
    } else {
      playCues(["tap"]);
      setPicked(canPick(cell) && active !== cell ? cell : null);
    }
  }

  const cellAt = (element: Element | null) => element?.closest<HTMLElement>("[data-cell]") ?? null;

  function endDrag(): boolean {
    const held = drag.current;
    drag.current = null;
    if (!held?.moved) return false;
    held.piece.style.translate = "";
    delete held.piece.dataset.dragging;
    // The click that follows a drop is not a tap. It comes before any timer.
    dropped.current = true;
    setTimeout(() => {
      dropped.current = false;
    });
    return true;
  }

  return {
    cellProps: (cell: number) => ({
      on: canPick(cell) || isTarget(cell) || (waiting && (active !== null || planned.some(([start]) => start === cell))),
      onTap: () => tap(cell),
      "data-cell": cell,
      "data-own": canPick(cell),
      "data-target": isTarget(cell),
      premoves: planned.flatMap(([, end], i) => (end === cell ? [i + 1] : [])),
      "data-queued": planned.some((spots) => spots.includes(cell)),
      "aria-pressed": canPick(cell) ? active === cell : undefined,
    }),
    boardProps: {
      onPointerDown: (event: React.PointerEvent) => {
        const cell = cellAt(event.target as Element);
        const piece = cell?.querySelector<HTMLElement>("[data-piece]");
        if (drag.current || event.button !== 0 || !piece || !canPick(Number(cell!.dataset.cell))) return;
        drag.current = { id: event.pointerId, from: Number(cell!.dataset.cell), x: event.clientX, y: event.clientY, piece, moved: false };
      },
      onPointerMove: (event: React.PointerEvent) => {
        const held = drag.current;
        if (held?.id !== event.pointerId) return;
        const x = event.clientX - held.x;
        const y = event.clientY - held.y;
        if (!held.moved) {
          if (Math.hypot(x, y) < DRAG_START) return;
          held.moved = true;
          held.piece.dataset.dragging = "";
          event.currentTarget.setPointerCapture(event.pointerId);
          setPicked(held.from);
        }
        held.piece.style.translate = `${x}px ${y}px`;
      },
      onPointerUp: (event: React.PointerEvent) => {
        const held = drag.current;
        if (held?.id !== event.pointerId) return;
        // The dragged piece ignores the pointer, so this is the cell below it.
        const target = cellAt(document.elementFromPoint(event.clientX, event.clientY));
        if (!endDrag()) return;
        const end = target && event.currentTarget.contains(target) ? Number(target.dataset.cell) : held.from;
        if (end !== held.from && canPick(held.from)) move(held.from, end);
        else setPicked(null);
      },
      onPointerCancel: () => {
        if (endDrag()) setPicked(null);
      },
      onClickCapture: (event: React.MouseEvent) => {
        if (dropped.current) event.stopPropagation();
      },
    },
  };
}

const ownerName = (owner: number | null | undefined) =>
  owner == null ? "empty" : `${owner % 2 === 0 ? "disc" : "ring"}${owner >= 2 ? " king" : ""}`;

function ConnectBoard({ board, moves, onMove, premoves }: BoardProps) {
  const rows = board.cells.length / CONNECT_COLUMNS;
  return (
    <div className={styles.board} data-kind="connect4">
      {Array.from({ length: CONNECT_COLUMNS }, (_, column) => {
        const cells = Array.from({ length: rows }, (_, row) => row * CONNECT_COLUMNS + column);
        const held = cells.map((cell) => board.cells[cell]).filter((owner) => owner !== null);
        const turns = turnsAt(premoves, column);
        // The first one falls to the lowest free hole, and the next ones land on top.
        const lowest = cells.length - held.length - 1;
        return (
          <Cell
            key={column}
            className={styles.column}
            label={`Column ${column + 1}, from the top: ${held.map(ownerName).join(", ") || "empty"}${turns.length > 0 ? `, premove ${turns.join(" and ")}` : ""}`}
            on={moves.includes(column)}
            onTap={() => onMove(column)}
          >
            {cells.map((cell, row) => {
              const turn = turns.slice(Math.max(0, lowest - row), lowest - row + 1);
              return (
                <span key={cell} className={styles.hole} data-last={board.last === cell} data-won={board.line.includes(cell)} data-queued={turn.length > 0}>
                  {board.cells[cell] !== null && <Piece side={board.cells[cell]} />}
                  <PremoveMark turns={turn} />
                </span>
              );
            })}
          </Cell>
        );
      })}
    </div>
  );
}

function GomokuBoard({ board, moves, onMove, premoves }: BoardProps) {
  return (
    <div className={styles.board} data-kind="gomoku">
      {board.cells.map((owner, cell) => (
        <Cell
          key={cell}
          label={`Row ${Math.floor(cell / GOMOKU_SIZE) + 1}, column ${(cell % GOMOKU_SIZE) + 1}, ${ownerName(owner)}`}
          on={moves.includes(cell)}
          onTap={() => onMove(cell)}
          premoves={turnsAt(premoves, cell)}
          data-last={board.last === cell}
          data-won={board.line.includes(cell)}
        >
          {owner !== null && <Piece side={owner} />}
        </Cell>
      ))}
    </div>
  );
}

function UltimateBoard({ board, moves, onMove, premoves }: BoardProps) {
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
                premoves={turnsAt(premoves, box * 9 + i)}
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

function DotsBoard({ board, moves, onMove, premoves }: BoardProps) {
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
          return <span key={i} className={styles.box}>{typeof owner === "number" && <Piece side={owner} numbered />}</span>;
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
            premoves={turnsAt(premoves, line)}
            data-upright={!flat}
            style={owner === null ? undefined : ({ "--line": `var(--side-${owner})` } as CSSProperties)}
            data-last={board.last === line}
          />
        );
      })}
    </div>
  );
}

function CheckersBoard(props: BoardProps) {
  const { board, side } = props;
  const { cellProps, boardProps } = usePieces(props, (cell) => board.cells[cell] !== null && board.cells[cell]! % 2 === side);
  const order = board.cells.map((_, cell) => cell);
  // Everyone sees their own pieces at the bottom.
  if (side === 1) order.reverse();
  return (
    <div className={styles.board} data-kind="checkers" {...boardProps}>
      {order.map((cell) => {
        const row = Math.floor(cell / CHECKERS_SIZE);
        const column = cell % CHECKERS_SIZE;
        const piece = board.cells[cell];
        if ((row + column) % 2 === 0) return <span key={cell} className={styles.cell} />;
        const { "data-target": target } = cellProps(cell);
        return (
          <Cell
            key={cell}
            label={`Row ${row + 1}, column ${column + 1}, ${ownerName(piece)}${target ? ", move here" : ""}`}
            {...cellProps(cell)}
            data-dark
            data-last={board.last === cell}
          >
            {piece !== null && <Piece side={piece % 2} king={piece >= 2} />}
          </Cell>
        );
      })}
    </div>
  );
}

function ChessBoard(props: BoardProps) {
  const { board, side } = props;
  const { cellProps, boardProps } = usePieces(props, (cell) => board.cells[cell] !== null && board.cells[cell]! % 2 === side);
  const inCheck = chessCheck(board.cells, board.mover);
  const order = board.cells.map((_, cell) => cell);
  if (side === 1) order.reverse();
  return (
    <div className={styles.board} data-kind="chess" {...boardProps}>
      {order.map((cell) => {
        const row = Math.floor(cell / CHESS_SIZE);
        const column = cell % CHESS_SIZE;
        const held = board.cells[cell];
        const name = held === null ? "empty" : `${held % 2 === 0 ? "white" : "black"} ${CHESS_PIECES[Math.floor(held / 2)]}`;
        const Icon = held === null ? null : CHESS_ICONS[Math.floor(held / 2)];
        const { "data-target": target } = cellProps(cell);
        return (
          <Cell
            key={cell}
            label={`${"abcde"[column]}${CHESS_SIZE - row}, ${name}${cell === inCheck ? ", in check" : ""}${target ? ", move here" : ""}`}
            {...cellProps(cell)}
            data-light={(row + column) % 2 === 0}
            data-last={board.last === cell}
            data-check={cell === inCheck}
          >
            {Icon && (
              <span className={styles.chessPiece} data-piece data-ring={held! % 2 === 1} style={toneOf(held! % 2)} aria-hidden="true">
                <Icon />
              </span>
            )}
          </Cell>
        );
      })}
    </div>
  );
}

/** Both Chinese Checkers boards. Everyone sees their own corner at the bottom. */
function HopBoard({ kind, ...props }: BoardProps & { kind: "diamond" | "star" }) {
  const { board, side, nameOf } = props;
  const { cellProps, boardProps } = usePieces(props, (cell) => board.cells[cell] === side);
  return (
    <div className={styles.hops} data-kind={kind} {...boardProps}>
      {hopRows(kind, board.sides, Math.max(0, side)).map((row, y) => (
        <div key={y}>
          {row.map((cell, x) => {
            const owner = board.cells[cell];
            const { "data-target": target } = cellProps(cell);
            return (
              <Cell
                key={cell}
                className={styles.hole}
                label={`Row ${y + 1}, hole ${x + 1}, ${owner === null ? "empty" : owner === side ? "yours" : `player ${owner + 1}`}${target ? ", move here" : ""}`}
                {...cellProps(cell)}
                data-last={board.last === cell}
              >
                {owner !== null && <Piece side={owner} numbered={kind === "star"} />}
              </Cell>
            );
          })}
        </div>
      ))}
      {side !== -1 && <span className="sr-only">You play for the top corner. {nameOf(board.mover)} to move.</span>}
    </div>
  );
}
const DiamondBoard = (props: BoardProps) => <HopBoard kind="diamond" {...props} />;
const StarBoard = (props: BoardProps) => <HopBoard kind="star" {...props} />;

function ChainBoard({ board, moves, onMove, premoves }: BoardProps) {
  return (
    <div className={styles.board} data-kind="chain">
      {board.cells.map((held, cell) => {
        const { owner, orbs } = held === null ? { owner: 0, orbs: 0 } : chainCell(held);
        return (
          <Cell
            key={cell}
            label={`Row ${Math.floor(cell / CHAIN_SIZE) + 1}, column ${(cell % CHAIN_SIZE) + 1}, ${orbs === 0 ? "empty" : `${orbs} of player ${owner + 1}`}`}
            on={moves.includes(cell)}
            onTap={() => onMove(cell)}
            premoves={turnsAt(premoves, cell)}
            data-last={board.last === cell}
          >
            {orbs > 0 && (
              <span className={styles.orbs} data-orbs={Math.min(orbs, 4)}>
                {Array.from({ length: Math.min(orbs, 4) }, (_, i) => <Piece key={i} side={owner} numbered />)}
              </span>
            )}
          </Cell>
        );
      })}
    </div>
  );
}

function Die({ face, hit = false }: { face: number; hit?: boolean }) {
  const Icon = DICE[face] ?? Square;
  return <Icon className={styles.die} data-hit={hit} role="img" aria-label={face === -1 ? "hidden die" : String(face + 1)} />;
}

function LiarBoard({ board, side, moves, onMove, nameOf, premoves }: BoardProps) {
  const [picked, setPicked] = useState(0);
  const { dice, bid, call } = board;
  const canBid = (move: number) => moves.includes(move) && move !== LIAR_CALL;
  const lowest = moves.find((move) => move !== LIAR_CALL) ?? (bid ? bid.move + 1 : liarBid(1, 0));
  const choice = canBid(picked) ? picked : lowest;
  const { count, face } = bidOf(choice);
  const showBid = (move: number) => (
    <span className={styles.bid}>{bidOf(move).count} × <Die face={bidOf(move).face} /></span>
  );
  return (
    <div className={styles.liar}>
      {call && (
        <div className={styles.call}>
          <p>
            {nameOf(call.caller)} doubted {nameOf(call.bidder)}: {showBid(call.bid)}. There {call.found === 1 ? "was" : "were"} {call.found}.{" "}
            {nameOf(call.loser)} lost a die.
          </p>
          <p>{call.dice.flatMap((own, of) => own.map((die, i) => <Die key={`${of} ${i}`} face={die} hit={die === bidOf(call.bid).face} />))}</p>
        </div>
      )}
      {board.result === null && (
        <ul>
          {dice.map((own, of) => own.length > 0 && (
            <li key={of}>
              {nameOf(of)}
              <span>{own.map((die, i) => <Die key={i} face={die} />)}</span>
            </li>
          ))}
        </ul>
      )}
      {bid && <p role="status">{nameOf(bid.side)} bids {showBid(bid.move)}</p>}
      {premoves.length > 0 && (
        <p>You plan {premoves.map((move, i) => <span key={i}>{i > 0 && ", then "}{move === LIAR_CALL ? "Liar!" : showBid(move)}</span>)}</p>
      )}
      {side !== -1 && board.places[side] === null && board.result === null && (
        <>
          <div className={styles.faces} role="group" aria-label="Your bid">
            <button type="button" className={styles.btn} aria-label="Fewer dice" disabled={!canBid(choice - 6)} onClick={() => setPicked(choice - 6)}>−</button>
            <output>{count} ×</output>
            <button type="button" className={styles.btn} aria-label="More dice" disabled={!canBid(choice + 6)} onClick={() => setPicked(choice + 6)}>+</button>
          </div>
          <div className={styles.faces} role="group" aria-label="Face">
            {DICE.map((_, other) => (
              <button
                key={other}
                type="button"
                className={styles.btn}
                aria-pressed={face === other}
                disabled={!canBid(liarBid(count, other))}
                onClick={() => setPicked(liarBid(count, other))}
              >
                <Die face={other} />
              </button>
            ))}
          </div>
          <div className={styles.choices}>
            <button type="button" className={styles.btn} data-tone="orange" disabled={!canBid(choice)} onClick={() => onMove(choice)}>
              Bid {showBid(choice)}
            </button>
            <button type="button" className={styles.btn} data-tone="red" disabled={!moves.includes(LIAR_CALL)} onClick={() => onMove(LIAR_CALL)}>
              Liar!
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function RpsBoard({ board, side, moves, onMove, premoves }: BoardProps) {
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
              <PremoveMark turns={turnsAt(premoves, pick)} />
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
  diamond: DiamondBoard,
  chess: ChessBoard,
  chain: ChainBoard,
  liar: LiarBoard,
  star: StarBoard,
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

  if (side !== -1 && isParty(duel.kind)) {
    if (duel.double[side] !== null) return <p role="status">Waiting for the others…</p>;
    return (
      <button type="button" className={styles.btn} data-tone="orange" disabled={busy} onClick={() => onAction({ type: "ready", double: false })}>
        Ready
      </button>
    );
  }
  if (isParty(duel.kind)) return <p role="status">This one is full, so you are watching.</p>;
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
        <p className={styles.note}>The penalty doubles, up to {MAX_DOUBLED} cards, only if you both choose Double.</p>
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

/** Everyone who plays, one below the other, each with their own clock. The viewer is at the bottom, like on their board. */
function Versus({
  duel,
  seat: viewer,
  clocks,
  nameOf,
}: {
  duel: Duel;
  seat: number;
  clocks: number[] | null;
  nameOf: (seat: number) => React.ReactNode;
}) {
  const { kind, seats, board, intro } = duel;
  const first = Math.max(0, seats.indexOf(viewer)) + 1;
  const order = seats.map((_, i) => (first + i) % seats.length);
  return (
    <ul className={styles.versus} data-many={seats.length > 2} role="list">
      {order.map((side) => (
        <li key={side} data-turn={!intro && board.result === null && board.mover === side} data-out={board.result === null && board.places[side] !== null}>
          <Piece side={side} numbered={isParty(kind)} />
          <span className={styles.grow}>{nameOf(seats[side])}</span>
          {clocks && (
            <span className={styles.clock} role="timer" data-hot={clocks[side] <= LOW_SECONDS}>
              {Math.floor(clocks[side] / 60)}:{String(clocks[side] % 60).padStart(2, "0")}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Sets the color of every side for the pieces inside. */
function sideColors({ seats }: Duel, colorOf: (seat: number) => number): CSSProperties {
  return Object.fromEntries(seats.map((seat, side) => [`--side-${side}`, playerColor(colorOf(seat))])) as CSSProperties;
}

/** The running minigame, in place of the deck and the pile. */
export function Minigame({
  view,
  duel,
  nameOf,
  colorOf,
  secondsLeft,
  clocks,
  busy,
  onAction,
  children,
}: {
  view: View;
  duel: Duel;
  nameOf: (seat: number) => string;
  colorOf: (seat: number) => number;
  /** Until the intro ends. */
  secondsLeft: number | null;
  /** By side, in seconds. */
  clocks: number[] | null;
  busy: boolean;
  onAction: (action: Action) => void | Promise<void>;
  /** The button to call UNO or catch someone, which would otherwise be on the pile. */
  children?: React.ReactNode;
}) {
  const { kind, seats, board, intro } = duel;
  const BoardView = BOARDS[kind];
  const party = isParty(kind);
  const doubled = isDoubled(duel);
  const penalty = penaltyFor(board.moves, doubled);
  const myMove = !intro && view.turn === view.seat;
  const side = seats.indexOf(view.seat);
  const { open, ...boardProps } = usePremoves(kind, board, side, myMove && !busy ? legalMoves(kind, board) : [], (cell) => {
    playCues(["tap"]);
    onAction({ type: "move", cell });
  });
  const named = (seat: number) => <PlayerName color={colorOf(seat)}>{nameOf(seat)}</PlayerName>;
  const bets = intro ? [] : duel.bets.flatMap((bet, seat) => (bet && bet.on !== null ? [{ ...bet, on: bet.on, seat }] : []));
  const draws = (seat: number, count: number) => <>{named(seat)} {seat === view.seat ? "draw" : "draws"} {count}</>;

  return (
    <section className={`${styles.panel} ${styles.duel}`} data-kind={kind} aria-label={GAME_NAMES[kind]} style={sideColors(duel, colorOf)}>
      <div className={styles.duelHead}>
        <h2>{GAME_NAMES[kind]}</h2>
        {intro && secondsLeft !== null && <span role="timer">{secondsLeft}s</span>}
      </div>
      {intro && <Versus duel={duel} seat={view.seat} clocks={null} nameOf={named} />}
      {intro && <p className={styles.note}>{GAME_HELP[kind]}</p>}
      {intro ? (
        <>
          <p className={styles.note}>
            {party ? (
              `Nobody bets on this one. Last place draws ${COST}, and better places draw less. The winner draws nothing.`
            ) : (
              <>The loser draws {COST}. {named(seats[1])} played the card and would draw half.</>
            )}
          </p>
          <Intro view={view} duel={duel} nameOf={nameOf} busy={busy} onAction={onAction} />
        </>
      ) : (
        <>
          <div className={styles.arena}>
            <BoardView
              {...boardProps}
              side={side}
              nameOf={(of) => named(seats[of])}
            />
            <Versus duel={duel} seat={view.seat} clocks={clocks} nameOf={named} />
          </div>
          {side !== -1 && (
            <div className={styles.premoves} data-empty={open === 0}>
              <p role="status">{open > 0 && `${open} ${open === 1 ? "premove" : "premoves"}`}</p>
              <button type="button" className={styles.btn} disabled={open === 0} onClick={() => boardProps.onCancel(boardProps.premoves.length - 1)}>Undo</button>
              <button type="button" className={styles.btn} disabled={open === 0} onClick={() => boardProps.onCancel(0)}>Clear</button>
            </div>
          )}
          {party ? (
            <p className={styles.note}>Last place draws {placePenalty(board.moves, seats.length - 1, seats.length)} so far. Longer games cost more.</p>
          ) : (
            <p className={styles.note}>
              {doubled && "Doubled! "}The loser pays: {draws(seats[0], penalty)}, or {draws(seats[1], Math.floor(penalty / 2))}.
            </p>
          )}
        </>
      )}
      {!intro && <p className={styles.note}>{GAME_HELP[kind]}</p>}
      {bets.length > 0 && (
        <p className={styles.note}>
          Bets: {bets.map(({ seat, on, count }, i) => <span key={seat}>{i > 0 && " · "}{named(seat)}: {count} on {named(on)}</span>)}
        </p>
      )}
      {children}
    </section>
  );
}

/** The final board and what it cost everyone. */
export function MinigameResult({
  events,
  seat,
  nameOf,
  colorOf,
  title,
  onClose,
}: {
  /** From the end of the minigame on. */
  events: GameEvent[];
  seat: number;
  nameOf: (seat: number) => string;
  colorOf: (seat: number) => number;
  title: string;
  onClose: () => void;
}) {
  const [end] = events;
  if (end.type !== "duelEnd") return null;
  const { kind, board, seats } = end.duel;
  const BoardView = BOARDS[kind];
  const named = (of: number) => <PlayerName color={colorOf(of)}>{nameOf(of)}</PlayerName>;
  return (
    <section className={`${styles.panel} ${styles.duel}`} data-kind={kind} aria-label="Minigame result" style={sideColors(end.duel, colorOf)}>
      <h2>{title}!</h2>
      <div className={styles.arena}>
        <BoardView board={board} side={seats.indexOf(seat)} moves={[]} onMove={() => {}} premoves={[]} waiting={false} onCancel={() => {}} nameOf={(side) => named(seats[side])} />
        <Versus duel={end.duel} seat={seat} clocks={null} nameOf={named} />
      </div>
      <p>
        {minigameChanges(events).map(({ seat: of, change }, i) => (
          <span key={of}>{i > 0 && " · "}{named(of)} {change < 0 ? `got rid of ${-change}` : `drew ${change}`}</span>
        ))}
      </p>
      <button type="button" className={styles.btn} data-tone="orange" onClick={onClose}>Continue</button>
    </section>
  );
}

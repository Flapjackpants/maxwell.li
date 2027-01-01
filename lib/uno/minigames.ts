/** The minigames behind the game cards. Every card value is also the name of its rule. */
export const GAME_CARDS = ["connect4", "ultimate", "gomoku", "dots", "rps", "checkers"] as const;
export type GameCard = (typeof GAME_CARDS)[number];

/** The challenged player is side 0 and moves first. */
export type Side = 0 | 1;
export type Result = Side | "tie";

export type Board = {
  /** Who holds each cell. Checkers adds 2 for a king. Rock Paper Scissors lists the picks of finished rounds. */
  cells: (number | null)[];
  /** Small boards in Ultimate, boxes in Dots and Boxes, finished rounds in Rock Paper Scissors. */
  boxes: (Result | null)[];
  mover: Side;
  /** Moves by either side so far. */
  moves: number;
  /** The cell that changed last. */
  last: number | null;
  /** Ultimate: the small board to play in. Checkers: the piece that has to keep capturing. */
  forced: number | null;
  /** Rock Paper Scissors: the pick that the other side must not see yet. */
  secret: number | null;
  /** What won: cells, or small boards in Ultimate. */
  line: number[];
  result: Result | null;
};

export const CONNECT_COLUMNS = 7;
const CONNECT_ROWS = 6;
export const GOMOKU_SIZE = 9;
/** Boxes along one side. */
export const DOTS_SIZE = 3;
const DOTS_ROWS = DOTS_SIZE * (DOTS_SIZE + 1);
export const CHECKERS_SIZE = 6;
const CHECKERS_CELLS = CHECKERS_SIZE ** 2;
const CHECKERS_MAX_MOVES = 40;
const RPS_WINS = 3;
/** One more than the biggest move of any minigame. */
export const MOVE_LIMIT = CHECKERS_CELLS ** 2;

const CELLS: Record<GameCard, number> = {
  connect4: CONNECT_COLUMNS * CONNECT_ROWS,
  ultimate: 81,
  gomoku: GOMOKU_SIZE ** 2,
  dots: 2 * DOTS_ROWS,
  rps: 0,
  checkers: CHECKERS_CELLS,
};
const BOXES: Partial<Record<GameCard, number>> = { ultimate: 9, dots: DOTS_SIZE ** 2 };

const MOVES_PER_CARD = 5;
const MIN_PENALTY = 2;
const MAX_PENALTY = 6;
const MAX_DOUBLED = 10;

export function isGameCard(value: string): value is GameCard {
  return (GAME_CARDS as readonly string[]).includes(value);
}

/** Cards the loser draws. */
export function penaltyFor(moves: number, doubled: boolean): number {
  const penalty = Math.min(MAX_PENALTY, Math.max(MIN_PENALTY, Math.floor(moves / MOVES_PER_CARD)));
  return doubled ? Math.min(MAX_DOUBLED, penalty * 2) : penalty;
}

function otherSide(side: Side): Side {
  return side === 0 ? 1 : 0;
}

export function newBoard(kind: GameCard): Board {
  const cells: Board["cells"] = Array(CELLS[kind]).fill(null);
  if (kind === "checkers") {
    for (let cell = 0; cell < CHECKERS_CELLS; cell += 1) {
      const row = Math.floor(cell / CHECKERS_SIZE);
      if ((row + cell) % 2 === 0) continue;
      if (row < 2) cells[cell] = 1;
      if (row >= CHECKERS_SIZE - 2) cells[cell] = 0;
    }
  }
  return {
    cells,
    boxes: Array(BOXES[kind] ?? 0).fill(null),
    mover: 0,
    moves: 0,
    last: null,
    forced: null,
    secret: null,
    line: [],
    result: null,
  };
}

/** The four lines around a box: top, bottom, left, right. Rows of lines come first in `cells`, then columns. */
export function boxLines(box: number): number[] {
  const column = box % DOTS_SIZE;
  const row = Math.floor(box / DOTS_SIZE);
  const left = DOTS_ROWS + row * (DOTS_SIZE + 1) + column;
  return [box, box + DOTS_SIZE, left, left + 1];
}

/** The unbroken line of at least `length` through a cell, or nothing. */
function lineThrough(cells: unknown[], columns: number, length: number, at: number): number[] {
  const rows = cells.length / columns;
  for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
    const line = [at];
    for (const sign of [1, -1]) {
      let x = (at % columns) + dx * sign;
      let y = Math.floor(at / columns) + dy * sign;
      while (x >= 0 && x < columns && y >= 0 && y < rows && cells[y * columns + x] === cells[at]) {
        line.push(y * columns + x);
        x += dx * sign;
        y += dy * sign;
      }
    }
    if (line.length >= length) return line;
  }
  return [];
}

// ─── Checkers ────────────────────────────────────────────────────────────────

/** A move is its start and its end in one number. */
export function checkersMove(from: number, to: number): number {
  return from * CHECKERS_CELLS + to;
}

export function checkersEnds(move: number): [from: number, to: number] {
  return [Math.floor(move / CHECKERS_CELLS), move % CHECKERS_CELLS];
}

function checkersSteps(cells: Board["cells"], from: number): { slides: number[]; captures: number[] } {
  const piece = cells[from]!;
  const side = piece % 2;
  const x = from % CHECKERS_SIZE;
  const y = Math.floor(from / CHECKERS_SIZE);
  const inside = (a: number, b: number) => a >= 0 && b >= 0 && a < CHECKERS_SIZE && b < CHECKERS_SIZE;
  const slides: number[] = [];
  const captures: number[] = [];
  for (const dy of piece >= 2 ? [-1, 1] : [side === 0 ? -1 : 1]) {
    for (const dx of [-1, 1]) {
      if (!inside(x + dx, y + dy)) continue;
      const next = cells[(y + dy) * CHECKERS_SIZE + x + dx];
      if (next === null) {
        slides.push(checkersMove(from, (y + dy) * CHECKERS_SIZE + x + dx));
      } else if (next % 2 !== side && inside(x + 2 * dx, y + 2 * dy)) {
        const landing = (y + 2 * dy) * CHECKERS_SIZE + x + 2 * dx;
        if (cells[landing] === null) captures.push(checkersMove(from, landing));
      }
    }
  }
  return { slides, captures };
}

function checkersMoves({ cells, mover, forced }: Board): number[] {
  if (forced !== null) return checkersSteps(cells, forced).captures;
  const steps = cells.flatMap((piece, cell) =>
    piece !== null && piece % 2 === mover ? [checkersSteps(cells, cell)] : [],
  );
  const captures = steps.flatMap((step) => step.captures);
  return captures.length > 0 ? captures : steps.flatMap((step) => step.slides);
}

function playCheckers(board: Board, move: number) {
  const { cells, mover } = board;
  const [from, to] = checkersEnds(move);
  const row = Math.floor(to / CHECKERS_SIZE);
  const crowned = cells[from]! < 2 && row === (mover === 0 ? 0 : CHECKERS_SIZE - 1);
  cells[to] = crowned ? cells[from]! + 2 : cells[from];
  cells[from] = null;
  board.last = to;
  board.forced = null;
  const captured = Math.abs(Math.floor(from / CHECKERS_SIZE) - row) === 2;
  if (captured) {
    cells[(from + to) / 2] = null;
    if (!crowned && checkersSteps(cells, to).captures.length > 0) {
      board.forced = to;
      return;
    }
  }
  board.mover = otherSide(mover);
  if (checkersMoves(board).length === 0) {
    board.result = mover;
  } else if (board.moves >= CHECKERS_MAX_MOVES) {
    const pieces = (side: Side) => cells.filter((piece) => piece !== null && piece % 2 === side).length;
    const lead = pieces(0) - pieces(1);
    board.result = lead === 0 ? "tie" : lead > 0 ? 0 : 1;
  }
}

// ─── The others ──────────────────────────────────────────────────────────────

function playUltimate(board: Board, move: number) {
  const { cells, boxes, mover } = board;
  const box = Math.floor(move / 9);
  cells[move] = mover;
  board.last = move;
  const small = cells.slice(box * 9, box * 9 + 9);
  if (lineThrough(small, 3, 3, move % 9).length > 0) {
    boxes[box] = mover;
    board.line = lineThrough(boxes, 3, 3, box);
  } else if (!small.includes(null)) {
    boxes[box] = "tie";
  }
  if (board.line.length > 0) board.result = mover;
  else if (!boxes.includes(null)) board.result = "tie";
  board.forced = boxes[move % 9] === null ? move % 9 : null;
  board.mover = otherSide(mover);
}

function playDots(board: Board, move: number) {
  const { cells, boxes, mover } = board;
  cells[move] = mover;
  board.last = move;
  let closed = false;
  boxes.forEach((owner, box) => {
    if (owner !== null || boxLines(box).some((line) => cells[line] === null)) return;
    boxes[box] = mover;
    closed = true;
  });
  if (!closed) board.mover = otherSide(mover);
  // Nine boxes, so there is never a tie.
  if (!cells.includes(null)) board.result = boxes.filter((owner) => owner === 0).length > boxes.length / 2 ? 0 : 1;
}

/** Picks are 0 for rock, 1 for paper and 2 for scissors, so each one beats the one before it. */
function playRps(board: Board, pick: number) {
  board.mover = otherSide(board.mover);
  if (board.secret === null) {
    board.secret = pick;
    return;
  }
  const lead = (board.secret - pick + 3) % 3;
  const winner: Result = lead === 0 ? "tie" : lead === 1 ? 0 : 1;
  board.cells.push(board.secret, pick);
  board.boxes.push(winner);
  board.secret = null;
  if (winner !== "tie" && board.boxes.filter((round) => round === winner).length === RPS_WINS) board.result = winner;
}

/** Connect 4 and Five in a Row: fill a cell and look for a line. */
function playLine(board: Board, cell: number, columns: number, length: number) {
  board.cells[cell] = board.mover;
  board.last = cell;
  board.line = lineThrough(board.cells, columns, length, cell);
  if (board.line.length > 0) board.result = board.mover;
  else if (!board.cells.includes(null)) board.result = "tie";
  board.mover = otherSide(board.mover);
}

export function legalMoves(kind: GameCard, board: Board): number[] {
  if (board.result !== null) return [];
  const { cells, boxes, forced } = board;
  switch (kind) {
    case "connect4":
      return Array.from({ length: CONNECT_COLUMNS }, (_, column) => column).filter((column) => cells[column] === null);
    case "rps":
      return [0, 1, 2];
    case "checkers":
      return checkersMoves(board);
    case "ultimate":
      return cells.flatMap((owner, cell) => {
        const box = Math.floor(cell / 9);
        return owner === null && boxes[box] === null && (forced === null || forced === box) ? [cell] : [];
      });
    default:
      return cells.flatMap((owner, cell) => (owner === null ? [cell] : []));
  }
}

/** Plays a legal move in place. */
export function playMove(kind: GameCard, board: Board, move: number) {
  board.moves += 1;
  switch (kind) {
    case "connect4": {
      let cell = move;
      while (board.cells[cell + CONNECT_COLUMNS] === null) cell += CONNECT_COLUMNS;
      return playLine(board, cell, CONNECT_COLUMNS, 4);
    }
    case "gomoku":
      return playLine(board, move, GOMOKU_SIZE, 5);
    case "ultimate":
      return playUltimate(board, move);
    case "dots":
      return playDots(board, move);
    case "rps":
      return playRps(board, move);
    case "checkers":
      return playCheckers(board, move);
  }
}

export function copyBoard(board: Board): Board {
  return { ...board, cells: [...board.cells], boxes: [...board.boxes] };
}

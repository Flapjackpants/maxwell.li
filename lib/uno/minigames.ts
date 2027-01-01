/** The minigames behind the game cards. Every card value is also the name of its rule. */
export const GAME_CARDS = [
  "connect4", "ultimate", "gomoku", "rps", "checkers", "diamond", "chess", "dots", "chain", "liar", "star",
] as const;
export type GameCard = (typeof GAME_CARDS)[number];

/** Everyone at the table plays these, up to this many. They end with a place for each player. */
const PARTY_GAMES: readonly string[] = ["dots", "chain", "liar", "star"];
export const MAX_SIDES = 6;

/** Sides move in order from 0. In a game for two, that is the challenged player. */
export type Side = number;
export type Result = Side | "tie";

export type Board = {
  /**
   * Who holds each cell. Checkers adds 2 for a king, chess adds 2 for each step up in `CHESS_PIECES`, and
   * Chain Reaction adds MAX_SIDES for each orb after the first. Rock Paper Scissors lists the picks of finished rounds.
   */
  cells: (number | null)[];
  /** Small boards in Ultimate, boxes in Dots and Boxes, finished rounds in Rock Paper Scissors. */
  boxes: (Result | null)[];
  sides: number;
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
  /** Liar's Dice: what each side rolled, from 0 to 5, or -1 for what the viewer may not see. */
  dice: number[][];
  /** Liar's Dice: the standing bid, as in `liarBid`, and who made it. */
  bid: { move: number; side: Side } | null;
  /** Liar's Dice: how the last call went. */
  call: { dice: number[][]; bid: number; bidder: Side; caller: Side; loser: Side; found: number } | null;
  /** By side, 0 for the winner. Null while a side is still playing, and always in games for two without places. */
  places: (number | null)[];
  /** In a game with places, a tie is about the first place only. */
  result: Result | null;
};

export const CONNECT_COLUMNS = 7;
const CONNECT_ROWS = 6;
export const GOMOKU_SIZE = 9;
/** Boxes along one side. */
export const DOTS_SIZE = 4;
const DOTS_ROWS = DOTS_SIZE * (DOTS_SIZE + 1);
export const CHECKERS_SIZE = 6;
const CHECKERS_CELLS = CHECKERS_SIZE ** 2;
const CHECKERS_MAX_MOVES = 40;
const RPS_WINS = 3;
export const CHAIN_SIZE = 6;
export const CHESS_SIZE = 5;
const CHESS_MAX_MOVES = 40;
/** From weakest to strongest, with what each one is worth when nobody gets checkmated. */
export const CHESS_PIECES = ["pawn", "knight", "bishop", "rook", "queen", "king"] as const;
const CHESS_VALUES = [1, 3, 3, 5, 9, 0];
const LIAR_DICE = 3;
/** No board has more cells than the Chinese Checkers star. */
const MOVE_BASE = 121;
/** One more than the biggest move of any minigame. */
export const MOVE_LIMIT = MOVE_BASE ** 2;

const CELLS: Record<GameCard, number> = {
  connect4: CONNECT_COLUMNS * CONNECT_ROWS,
  ultimate: 81,
  gomoku: GOMOKU_SIZE ** 2,
  dots: 2 * DOTS_ROWS,
  rps: 0,
  checkers: CHECKERS_CELLS,
  diamond: 49,
  chess: CHESS_SIZE ** 2,
  chain: CHAIN_SIZE ** 2,
  liar: 0,
  star: 121,
};
const BOXES: Partial<Record<GameCard, number>> = { ultimate: 9, dots: DOTS_SIZE ** 2 };

export const MOVES_PER_CARD = 5;
export const MIN_PENALTY = 2;
export const MAX_PENALTY = 8;
export const MAX_DOUBLED = 12;

export function isGameCard(value: string): value is GameCard {
  return (GAME_CARDS as readonly string[]).includes(value);
}

export function isParty(kind: string): boolean {
  return PARTY_GAMES.includes(kind);
}

/** Cards the loser draws. A longer game costs more. */
export function penaltyFor(moves: number, doubled: boolean): number {
  const penalty = Math.min(MAX_PENALTY, Math.max(MIN_PENALTY, Math.floor(moves / MOVES_PER_CARD)));
  return doubled ? Math.min(MAX_DOUBLED, penalty * 2) : penalty;
}

/** Cards for a place in a game for the whole table: all of the penalty for the last, a share of it for the others. */
export function placePenalty(moves: number, place: number, sides: number): number {
  return Math.max(place, Math.round((penaltyFor(moves, false) * place) / (sides - 1)));
}

/** A move is its start and its end in one number. */
export function packMove(from: number, to: number): number {
  return from * MOVE_BASE + to;
}

export function moveEnds(move: number): [from: number, to: number] {
  return [Math.floor(move / MOVE_BASE), move % MOVE_BASE];
}

/** The next side that is still playing. */
function nextSide({ sides, places }: Board, side: Side): Side {
  let next = side;
  do next = (next + 1) % sides;
  while (places[next] !== null && next !== side);
  return next;
}

/** Ends the game with the highest score first. Equal scores share a place. */
function finish(board: Board, scores: number[]) {
  const places = scores.map((score) => scores.filter((other) => other > score).length);
  board.places = places;
  board.result = places.filter((place) => place === 0).length === 1 ? places.indexOf(0) : "tie";
}

/** Takes sides out of the game. They share the worst place that is left, and the last side standing wins. */
function knockOut(board: Board, losers: Side[]) {
  const left = board.places.filter((place) => place === null).length - losers.length;
  for (const side of losers) board.places[side] = left;
  if (left > 1) return;
  board.result = board.places.indexOf(null);
  board.places[board.result] = 0;
}

export function newBoard(kind: GameCard, sides = 2, rng: () => number = Math.random): Board {
  const cells: Board["cells"] = Array(CELLS[kind]).fill(null);
  if (kind === "checkers") {
    for (let cell = 0; cell < CHECKERS_CELLS; cell += 1) {
      const row = Math.floor(cell / CHECKERS_SIZE);
      if ((row + cell) % 2 === 0) continue;
      if (row < 2) cells[cell] = 1;
      if (row >= CHECKERS_SIZE - 2) cells[cell] = 0;
    }
  }
  if (kind === "chess") {
    [3, 1, 2, 4, 5].forEach((piece, column) => {
      cells[column] = piece * 2 + 1;
      cells[CHESS_SIZE + column] = 1;
      cells[CHESS_SIZE * (CHESS_SIZE - 2) + column] = 0;
      cells[CHESS_SIZE * (CHESS_SIZE - 1) + column] = piece * 2;
    });
  }
  if (isHopGame(kind)) {
    for (let side = 0; side < sides; side += 1) {
      for (const cell of corner(kind, tipOf(kind, sides, side))) cells[cell] = side;
    }
  }
  return {
    cells,
    boxes: Array(BOXES[kind] ?? 0).fill(null),
    sides,
    mover: 0,
    moves: 0,
    last: null,
    forced: null,
    secret: null,
    line: [],
    dice: kind === "liar" ? Array.from({ length: sides }, () => roll(LIAR_DICE, rng)) : [],
    bid: null,
    call: null,
    places: Array(sides).fill(null),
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
        slides.push(packMove(from, (y + dy) * CHECKERS_SIZE + x + dx));
      } else if (next % 2 !== side && inside(x + 2 * dx, y + 2 * dy)) {
        const landing = (y + 2 * dy) * CHECKERS_SIZE + x + 2 * dx;
        if (cells[landing] === null) captures.push(packMove(from, landing));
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
  const [from, to] = moveEnds(move);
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
  board.mover = nextSide(board, mover);
  if (checkersMoves(board).length === 0) {
    board.result = mover;
  } else if (board.moves >= CHECKERS_MAX_MOVES) {
    const pieces = (side: Side) => cells.filter((piece) => piece !== null && piece % 2 === side).length;
    const lead = pieces(0) - pieces(1);
    board.result = lead === 0 ? "tie" : lead > 0 ? 0 : 1;
  }
}

// ─── Chinese Checkers ────────────────────────────────────────────────────────

/** The two boards where pieces hop over each other: a diamond for two and a star for up to six. */
type HopGame = "diamond" | "star";
/** A hole by its distance along the three directions of the board. They always add up to 0. */
type Hole = [number, number, number];

export function isHopGame(kind: GameCard): kind is HopGame {
  return kind === "diamond" || kind === "star";
}

/** Holes from the middle to where the corners begin. A corner has as many rows. */
const RADIUS: Record<HopGame, number> = { diamond: 3, star: 4 };
const HOP_MOVES_PER_SIDE = 30;
/** The corners of the star that are in use for each number of sides, in the order of play. Facing corners are 3 apart. */
const CORNERS: Record<number, number[]> = {
  2: [0, 3], 3: [0, 2, 4], 4: [0, 1, 3, 4], 5: [0, 1, 2, 3, 4], 6: [0, 1, 2, 3, 4, 5],
};

/** A sixth of a full turn. */
function turned([x, y, z]: Hole, times: number): Hole {
  return times === 0 ? [x, y, z] : turned([0 - y, 0 - z, 0 - x], times - 1);
}

function distance(a: Hole, b: Hole): number {
  return Math.max(...a.map((value, i) => Math.abs(value - b[i])));
}

function hopBoard(kind: HopGame) {
  const radius = RADIUS[kind];
  const holes: Hole[] = [];
  const rows: number[][] = [];
  for (let z = 2 * radius; z >= -2 * radius; z -= 1) {
    const row: number[] = [];
    for (let x = -2 * radius; x <= 2 * radius; x += 1) {
      const hole: Hole = [x, 0 - x - z, z];
      const inDiamond = Math.abs(x) <= radius && Math.abs(hole[1]) <= radius;
      const inStar = Math.max(...hole) <= radius || Math.min(...hole) >= -radius;
      if (kind === "diamond" ? inDiamond : inStar) row.push(holes.push(hole) - 1);
    }
    rows.push(row);
  }
  const ids = new Map(holes.map((hole, id) => [hole.join(), id]));
  const directions = Array.from({ length: 6 }, (_, i) => turned([1, 0, -1], i));
  /** The neighbor in each direction, or undefined past the edge. */
  const near = holes.map((hole) => directions.map((step) => ids.get(hole.map((value, i) => value + step[i]).join())));
  const tips = Array.from({ length: 6 }, (_, i) => turned([radius, radius, -2 * radius], i));
  return { holes, rows, ids, near, tips };
}
const HOP_BOARDS = { diamond: hopBoard("diamond"), star: hopBoard("star") };

function tipOf(kind: HopGame, sides: number, side: Side): number {
  return CORNERS[kind === "diamond" ? 2 : sides][side];
}

function corner(kind: HopGame, tip: number): number[] {
  const { holes, tips } = HOP_BOARDS[kind];
  return holes.flatMap((hole, id) => (distance(hole, tips[tip]) < RADIUS[kind] ? [id] : []));
}

/** The holes row by row, turned so that this side starts at the bottom. */
export function hopRows(kind: HopGame, sides: number, side: Side): number[][] {
  const { holes, rows, ids } = HOP_BOARDS[kind];
  const tip = tipOf(kind, sides, side);
  return rows.map((row) => row.map((id) => ids.get(turned(holes[id], tip).join())!));
}

/** How far each piece of a side still is from the far end of its goal. */
export function hopDistances(kind: HopGame, { cells, sides }: Board, side: Side): number[] {
  const { holes, tips } = HOP_BOARDS[kind];
  const goal = tips[(tipOf(kind, sides, side) + 3) % 6];
  return cells.flatMap((owner, id) => (owner === side ? [distance(holes[id], goal)] : []));
}

function hopMoves(kind: HopGame, { cells, mover }: Board): number[] {
  const { near } = HOP_BOARDS[kind];
  return cells.flatMap((owner, from) => {
    if (owner !== mover) return [];
    const ends = new Set(near[from].filter((to) => to !== undefined && cells[to] === null) as number[]);
    const reached = new Set([from]);
    for (const at of reached) {
      near[at].forEach((over, direction) => {
        if (over === undefined || over === from || cells[over] === null) return;
        const landing = near[over][direction];
        if (landing !== undefined && cells[landing] === null) reached.add(landing);
      });
    }
    reached.delete(from);
    return [...new Set([...ends, ...reached])].map((to) => packMove(from, to));
  });
}

function playHop(kind: HopGame, board: Board, move: number) {
  const { cells, mover, sides } = board;
  const [from, to] = moveEnds(move);
  cells[to] = mover;
  cells[from] = null;
  board.last = to;
  const goal = corner(kind, (tipOf(kind, sides, mover) + 3) % 6);
  const mine = goal.filter((cell) => cells[cell] === mover).length;
  // Pieces that never leave their corner must not block a win, but one early guest is no win either.
  const home = mine > goal.length / 2 && goal.every((cell) => cells[cell] !== null);
  if (home || board.moves >= HOP_MOVES_PER_SIDE * sides) {
    const left = (side: Side) => hopDistances(kind, board, side).reduce((sum, steps) => sum + steps, 0);
    return finish(board, board.places.map((_, side) => (home && side === mover ? 0 : -left(side))));
  }
  // Every move can be taken back, so the mover at least can always go on.
  do board.mover = nextSide(board, board.mover);
  while (hopMoves(kind, board).length === 0);
}

// ─── Chess ───────────────────────────────────────────────────────────────────

const KING = 5;
const DIAGONALS = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const STRAIGHTS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const KNIGHT_JUMPS = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];

/** Where a piece can go, without asking whether that leaves its king in check. */
function chessReach(cells: Board["cells"], from: number): number[] {
  const piece = cells[from]!;
  const side = piece % 2;
  const kind = Math.floor(piece / 2);
  const ends: number[] = [];
  /** Returns whether the way goes on behind this square. */
  const visit = (dx: number, dy: number, capture?: boolean) => {
    const x = (from % CHESS_SIZE) + dx;
    const y = Math.floor(from / CHESS_SIZE) + dy;
    if (x < 0 || y < 0 || x >= CHESS_SIZE || y >= CHESS_SIZE) return false;
    const held = cells[y * CHESS_SIZE + x];
    if (held === null ? capture !== true : held % 2 !== side && capture !== false) ends.push(y * CHESS_SIZE + x);
    return held === null;
  };
  if (kind === 0) {
    const ahead = side === 0 ? -1 : 1;
    visit(0, ahead, false);
    visit(-1, ahead, true);
    visit(1, ahead, true);
  } else if (kind === 1) {
    for (const [dx, dy] of KNIGHT_JUMPS) visit(dx, dy);
  } else {
    for (const [dx, dy] of [...(kind === 3 ? [] : DIAGONALS), ...(kind === 2 ? [] : STRAIGHTS)]) {
      let steps = 1;
      while (visit(dx * steps, dy * steps) && kind !== KING) steps += 1;
    }
  }
  return ends;
}

/** The king of this side when it is in check, or null. */
export function chessCheck(cells: Board["cells"], side: Side): number | null {
  const king = cells.indexOf(KING * 2 + side);
  const attacked = cells.some((piece, from) => piece !== null && piece % 2 !== side && chessReach(cells, from).includes(king));
  return attacked ? king : null;
}

/** The squares after a move. A pawn that reaches the far side becomes a queen. */
export function chessAfter(cells: Board["cells"], move: number): Board["cells"] {
  const [from, to] = moveEnds(move);
  const next = [...cells];
  const piece = cells[from]!;
  const farRow = piece === 0 ? 0 : CHESS_SIZE - 1;
  next[to] = piece < 2 && Math.floor(to / CHESS_SIZE) === farRow ? piece + 8 : piece;
  next[from] = null;
  return next;
}

export function chessMoves(cells: Board["cells"], side: Side): number[] {
  return cells.flatMap((piece, from) =>
    piece === null || piece % 2 !== side
      ? []
      : chessReach(cells, from)
          .map((to) => packMove(from, to))
          .filter((move) => chessCheck(chessAfter(cells, move), side) === null),
  );
}

/** How much more the pieces of this side are worth. */
export function chessLead(cells: Board["cells"], side: Side): number {
  return cells.reduce<number>(
    (sum, piece) => sum + (piece === null ? 0 : CHESS_VALUES[Math.floor(piece / 2)] * (piece % 2 === side ? 1 : -1)),
    0,
  );
}

function playChess(board: Board, move: number) {
  const { mover } = board;
  board.cells = chessAfter(board.cells, move);
  board.last = moveEnds(move)[1];
  board.mover = nextSide(board, mover);
  if (chessMoves(board.cells, board.mover).length === 0) {
    board.result = chessCheck(board.cells, board.mover) === null ? "tie" : mover;
  } else if (board.moves >= CHESS_MAX_MOVES) {
    const lead = chessLead(board.cells, 0);
    board.result = lead === 0 ? "tie" : lead > 0 ? 0 : 1;
  }
}

// ─── Chain Reaction ──────────────────────────────────────────────────────────

/** The owner of a cell and how many orbs are in it. */
export function chainCell(held: number): { owner: Side; orbs: number } {
  return { owner: held % MAX_SIDES, orbs: Math.floor(held / MAX_SIDES) + 1 };
}

function chainNeighbors(cell: number): number[] {
  const x = cell % CHAIN_SIZE;
  return [
    ...(x > 0 ? [cell - 1] : []),
    ...(x < CHAIN_SIZE - 1 ? [cell + 1] : []),
    ...[cell - CHAIN_SIZE, cell + CHAIN_SIZE].filter((next) => next >= 0 && next < CHAIN_SIZE ** 2),
  ];
}

function playChain(board: Board, move: number) {
  const { cells, mover, sides, moves } = board;
  const fill = (cell: number, orbs: number) => {
    cells[cell] = orbs === 0 ? null : mover + MAX_SIDES * (orbs - 1);
  };
  const orbsIn = (cell: number) => (cells[cell] === null ? 0 : chainCell(cells[cell]!).orbs);
  const isOut = (side: Side) => !cells.some((held) => held !== null && chainCell(held).owner === side);
  const rivals = board.places.flatMap((place, side) => (place === null && side !== mover ? [side] : []));
  board.last = move;
  fill(move, orbsIn(move) + 1);
  const grown = [move];
  while (grown.length > 0) {
    const cell = grown.pop()!;
    const near = chainNeighbors(cell);
    if (orbsIn(cell) < near.length) continue;
    // A board that is full of one color would burst forever.
    if (moves > sides && rivals.every(isOut)) break;
    fill(cell, orbsIn(cell) - near.length);
    for (const next of near) fill(next, orbsIn(next) + 1);
    grown.push(...near);
  }
  // Nobody is out before their first orb.
  const losers = moves > sides ? rivals.filter(isOut) : [];
  if (losers.length > 0) knockOut(board, losers);
  board.mover = nextSide(board, mover);
}

// ─── Liar's Dice ─────────────────────────────────────────────────────────────

/** The move that doubts the standing bid. Every other move is a bid. */
export const LIAR_CALL = 0;

function roll(count: number, rng: () => number): number[] {
  return Array.from({ length: count }, () => Math.floor(rng() * 6));
}

/** A bid as a move. A higher number is a higher bid: first by how many dice, then by their face. */
export function liarBid(count: number, face: number): number {
  return count * 6 + face;
}

export function bidOf(move: number): { count: number; face: number } {
  return { count: Math.floor(move / 6), face: move % 6 };
}

function liarMoves({ dice, bid }: Board): number[] {
  const first = bid ? bid.move + 1 : liarBid(1, 0);
  const last = liarBid(dice.flat().length, 5);
  const bids = Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => first + i);
  return bid ? [LIAR_CALL, ...bids] : bids;
}

function playLiar(board: Board, move: number, rng: () => number) {
  const { mover, bid, dice } = board;
  if (move !== LIAR_CALL) {
    board.bid = { move, side: mover };
    board.mover = nextSide(board, mover);
    return;
  }
  const { count, face } = bidOf(bid!.move);
  const found = dice.flat().filter((die) => die === face).length;
  const loser = found >= count ? mover : bid!.side;
  board.call = { dice, bid: bid!.move, bidder: bid!.side, caller: mover, loser, found };
  board.bid = null;
  board.dice = dice.map((own, side) => roll(own.length - (side === loser ? 1 : 0), rng));
  if (board.dice[loser].length === 0) knockOut(board, [loser]);
  board.mover = board.places[loser] === null ? loser : nextSide(board, loser);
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
  board.mover = nextSide(board, mover);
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
  if (!closed) board.mover = nextSide(board, mover);
  if (cells.includes(null)) return;
  finish(board, board.places.map((_, side) => boxes.filter((owner) => owner === side).length));
}

/** Picks are 0 for rock, 1 for paper and 2 for scissors, so each one beats the one before it. */
function playRps(board: Board, pick: number) {
  board.mover = nextSide(board, board.mover);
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
  board.mover = nextSide(board, board.mover);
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
    case "chess":
      return chessMoves(cells, board.mover);
    case "diamond":
    case "star":
      return hopMoves(kind, board);
    case "liar":
      return liarMoves(board);
    case "chain":
      return cells.flatMap((held, cell) => (held === null || chainCell(held).owner === board.mover ? [cell] : []));
    case "ultimate":
      return cells.flatMap((owner, cell) => {
        const box = Math.floor(cell / 9);
        return owner === null && boxes[box] === null && (forced === null || forced === box) ? [cell] : [];
      });
    default:
      return cells.flatMap((owner, cell) => (owner === null ? [cell] : []));
  }
}

/** Plays a legal move in place. Only Liar's Dice needs chance. */
export function playMove(kind: GameCard, board: Board, move: number, rng: () => number = Math.random) {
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
    case "chess":
      return playChess(board, move);
    case "diamond":
    case "star":
      return playHop(kind, board, move);
    case "chain":
      return playChain(board, move);
    case "liar":
      return playLiar(board, move, rng);
  }
}

export function copyBoard(board: Board): Board {
  return { ...board, cells: [...board.cells], boxes: [...board.boxes], places: [...board.places] };
}

// ─── Premoves ────────────────────────────────────────────────────────────────

/** Games where a move takes a piece from one cell to another. In the others it fills a cell or makes a choice. */
export function isPieceGame(kind: GameCard): boolean {
  return kind === "checkers" || kind === "chess" || isHopGame(kind);
}

/** The board once a side has made its premoves, if everyone else stood still. Only pieces are moved ahead. */
export function afterPremoves(kind: GameCard, board: Board, side: Side, premoves: number[]): Board {
  const next = copyBoard(board);
  const toMove = () => Object.assign(next, { mover: side, forced: null, result: null, places: [...board.places] });
  toMove();
  if (!isPieceGame(kind)) return next;
  for (const move of premoves) {
    const [from, to] = moveEnds(move);
    const held = next.cells[from];
    // A piece that was captured takes the rest of the plan with it.
    if (held === null || (isHopGame(kind) ? held : held % 2) !== side) break;
    if (legalMoves(kind, next).includes(move)) {
      playMove(kind, next, move);
      toMove();
    } else {
      next.cells[to] = held;
      next.cells[from] = null;
    }
  }
  return next;
}

/** What a side can sensibly add to its premoves. Whether a move is legal only shows when its turn comes. */
export function premoveChoices(kind: GameCard, board: Board, side: Side, premoves: number[]): number[] {
  const next = afterPremoves(kind, board, side, premoves);
  if (kind === "liar") {
    const last = premoves.at(-1);
    // A call ends the round, and nobody can plan for dice they have not seen.
    if (last === LIAR_CALL) return [];
    if (last !== undefined) next.bid = { move: last, side };
  }
  const moves = legalMoves(kind, next);
  if (kind !== "connect4") return moves;
  return moves.filter((column) => {
    const free = board.cells.filter((owner, cell) => owner === null && cell % CONNECT_COLUMNS === column).length;
    return premoves.filter((move) => move === column).length < free;
  });
}

import test from "node:test";
import assert from "node:assert/strict";
import {
  boxLines,
  checkersEnds,
  checkersMove,
  GAME_CARDS,
  legalMoves,
  newBoard,
  penaltyFor,
  playMove,
} from "../lib/uno/minigames.ts";

/** Plays moves in order and checks that each one is legal. */
function playAll(kind, moves, board = newBoard(kind)) {
  for (const move of moves) {
    assert.ok(legalMoves(kind, board).includes(move), `${kind}: ${move} should be legal`);
    playMove(kind, board, move);
  }
  return board;
}

/** A checkers board from six rows of text. Small letters are pieces, capitals are kings, a is side 0. */
function checkers(rows, mover = 0) {
  const board = newBoard("checkers");
  const pieces = { ".": null, a: 0, b: 1, A: 2, B: 3 };
  board.cells = [...rows.join("")].map((letter) => pieces[letter]);
  board.mover = mover;
  return board;
}

test("the penalty is one card per five moves, from 2 to 6, or double up to 10", () => {
  assert.deepEqual([1, 7, 10, 15, 29, 30, 81].map((moves) => penaltyFor(moves, false)), [2, 2, 2, 3, 5, 6, 6]);
  assert.deepEqual([7, 15, 24, 25, 81].map((moves) => penaltyFor(moves, true)), [4, 6, 8, 10, 10]);
});

test("Connect 4 wins in every direction, and a full column is closed", () => {
  assert.equal(playAll("connect4", [0, 0, 1, 1, 2, 2, 3]).result, 0);
  assert.equal(playAll("connect4", [0, 1, 0, 1, 0, 1, 0]).result, 0);
  assert.equal(playAll("connect4", [0, 1, 1, 2, 2, 3, 2, 3, 3, 6, 3]).result, 0);
  const falling = playAll("connect4", [6, 5, 5, 4, 4, 3, 4, 3, 3, 0, 3]);
  assert.equal(falling.result, 0);
  assert.equal(falling.line.length, 4);
  assert.deepEqual(legalMoves("connect4", falling), []);
  assert.ok(!legalMoves("connect4", playAll("connect4", [0, 0, 0, 0, 0, 0])).includes(0));
  // The left edge of one row does not continue the right edge of another.
  assert.equal(playAll("connect4", [4, 0, 5, 0, 6, 1, 0]).result, null);
});

test("Connect 4 ties on a full board", () => {
  const columns = [0, 1, 0, 1, 0, 1, 1, 0, 1, 0, 1, 0, 2, 3, 2, 3, 2, 3, 3, 2, 3, 2, 3, 2, 4, 5, 4, 5, 4, 5, 5, 4, 5, 4, 5, 4, 6, 6, 6, 6, 6, 6];
  assert.equal(playAll("connect4", columns).result, "tie");
});

test("Five in a Row needs five, and the second player can win too", () => {
  const four = playAll("gomoku", [0, 9, 1, 10, 2, 11, 3, 12]);
  assert.equal(four.result, null);
  assert.equal(playAll("gomoku", [80, 13], four).result, 1);
  assert.deepEqual([...four.line].sort((a, b) => a - b), [9, 10, 11, 12, 13]);
});

test("Ultimate sends the opponent to the matching board, or anywhere once that one is decided", () => {
  const board = playAll("ultimate", [4]);
  assert.equal(board.forced, 4);
  assert.ok(legalMoves("ultimate", board).every((cell) => Math.floor(cell / 9) === 4));
  // Side 0 wins board 0 with cells 0, 1, 2. Then a move to cell 0 of any board leaves a free choice.
  const won = playAll("ultimate", [0, 9 * 0 + 3, 9 * 3 + 0, 9 * 0 + 4, 9 * 4 + 0, 9 * 0 + 8, 9 * 8 + 0]);
  assert.equal(won.forced, 0);
  const free = newBoard("ultimate");
  free.cells[0] = free.cells[1] = 0;
  playMove("ultimate", free, 2);
  assert.equal(free.boxes[0], 0);
  playMove("ultimate", free, 18);
  assert.equal(free.forced, null);
  assert.ok(legalMoves("ultimate", free).every((cell) => cell >= 9));
});

test("Ultimate is won with three small boards in a row, and ties when none are left", () => {
  const board = newBoard("ultimate");
  board.boxes = [0, 0, null, 1, 1, null, null, null, null];
  board.cells[18] = board.cells[19] = 0;
  playMove("ultimate", board, 20);
  assert.equal(board.result, 0);
  assert.deepEqual([...board.line].sort(), [0, 1, 2]);

  const tie = newBoard("ultimate");
  tie.boxes = [0, 1, 0, 0, 1, 1, 1, 0, null];
  tie.cells.splice(72, 9, 0, 1, 0, 0, 1, 1, 1, 0, null);
  playMove("ultimate", tie, 80);
  assert.equal(tie.boxes[8], "tie");
  assert.equal(tie.result, "tie");
});

test("closing a box in Dots and Boxes scores it and gives another move", () => {
  const [top, bottom, left, right] = boxLines(4);
  const board = playAll("dots", [top, bottom, left]);
  assert.equal(board.mover, 1);
  playMove("dots", board, right);
  assert.equal(board.boxes[4], 1);
  assert.equal(board.mover, 1);
  const edges = new Set(board.boxes.flatMap((_, box) => boxLines(box)));
  assert.equal(edges.size, 24);
  while (board.result === null) playMove("dots", board, legalMoves("dots", board)[0]);
  assert.equal(board.moves, 24);
});

test("Rock Paper Scissors replays ties and ends at three wins", () => {
  const open = playAll("rps", [0]);
  assert.equal(open.secret, 0);
  assert.equal(open.last, null);
  assert.deepEqual(open.cells, []);
  // Rock beats scissors, paper beats rock, scissors beats paper.
  const board = playAll("rps", [0, 2, 1, 1, 1, 0, 2, 1]);
  assert.deepEqual(board.boxes, [0, "tie", 0, 0]);
  assert.equal(board.result, 0);
  assert.equal(board.moves, 8);
  assert.equal(playAll("rps", [0, 1, 0, 1, 0, 1]).result, 1);
});

test("Mini Checkers starts with six pieces each, and captures are compulsory", () => {
  const start = newBoard("checkers");
  assert.equal(start.cells.filter((piece) => piece === 0).length, 6);
  assert.equal(start.cells.filter((piece) => piece === 1).length, 6);
  const board = checkers(["......", "....b.", ".b....", "a.....", ".....a", "......"]);
  assert.deepEqual(legalMoves("checkers", board).map(checkersEnds), [[18, 8]]);
  playMove("checkers", board, checkersMove(18, 8));
  assert.equal(board.cells[13], null);
});

test("Mini Checkers keeps capturing with the same piece, and a new king stops", () => {
  const board = checkers(["......", "..b...", "......", "..b...", ".a....", "a....."]);
  board.cells[4] = 1;
  playMove("checkers", board, checkersMove(25, 15));
  assert.equal(board.mover, 0);
  assert.equal(board.forced, 15);
  assert.deepEqual(legalMoves("checkers", board).map(checkersEnds), [[15, 1]]);
  playMove("checkers", board, checkersMove(15, 1));
  assert.equal(board.cells[1], 2);
  assert.equal(board.mover, 1);
  const king = checkers(["......", "..A...", "......", "......", "b.....", "......"]);
  assert.equal(legalMoves("checkers", king).length, 4);
});

test("Mini Checkers ends without moves, or after 40 on the number of pieces", () => {
  const last = checkers(["......", "..b...", ".a....", "......", "......", "......"]);
  playMove("checkers", last, checkersMove(13, 3));
  assert.equal(last.result, 0);
  const finish = (rows) => {
    const board = checkers(rows);
    board.moves = 39;
    playMove("checkers", board, checkersMove(25, 18));
    return board.result;
  };
  assert.equal(finish(["b.....", "......", "......", "......", ".a....", "......"]), "tie");
  assert.equal(finish(["b.b...", "......", "......", "......", ".a....", "......"]), 1);
});

test("random minigames always end, and a finished one has no moves", () => {
  for (const kind of GAME_CARDS) {
    for (let round = 0; round < 200; round += 1) {
      const board = newBoard(kind);
      while (board.result === null) {
        const moves = legalMoves(kind, board);
        assert.ok(moves.length > 0 && board.moves < 200, `${kind} is stuck`);
        playMove(kind, board, moves[Math.floor(Math.random() * moves.length)]);
      }
      assert.deepEqual(legalMoves(kind, board), []);
    }
  }
});

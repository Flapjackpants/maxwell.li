import test from "node:test";
import assert from "node:assert/strict";
import {
  bidOf,
  boxLines,
  chessCheck,
  CHESS_PIECES,
  GAME_CARDS,
  hopRows,
  isParty,
  legalMoves,
  LIAR_CALL,
  liarBid,
  moveEnds,
  MOVE_LIMIT,
  newBoard,
  packMove,
  penaltyFor,
  placePenalty,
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

test("the penalty is one card per five moves, from 2 to 8, or double up to 12", () => {
  assert.deepEqual([1, 7, 10, 15, 29, 30, 81].map((moves) => penaltyFor(moves, false)), [2, 2, 2, 3, 5, 6, 8]);
  assert.deepEqual([7, 15, 24, 25, 81].map((moves) => penaltyFor(moves, true)), [4, 6, 8, 10, 12]);
});

test("for the whole table, the last place pays in full, others a share, and never less than their place", () => {
  const costs = (moves, sides) => Array.from({ length: sides }, (_, place) => placePenalty(moves, place, sides));
  assert.deepEqual(costs(10, 2), [0, 2]);
  assert.deepEqual(costs(40, 2), [0, 8]);
  assert.deepEqual(costs(40, 5), [0, 2, 4, 6, 8]);
  assert.deepEqual(costs(10, 6), [0, 1, 2, 3, 4, 5]);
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
  const [top, bottom, left, right] = boxLines(5);
  const board = playAll("dots", [top, bottom, left]);
  assert.equal(board.mover, 1);
  playMove("dots", board, right);
  assert.equal(board.boxes[5], 1);
  assert.equal(board.mover, 1);
  const edges = new Set(board.boxes.flatMap((_, box) => boxLines(box)));
  assert.equal(edges.size, 40);
  while (board.result === null) playMove("dots", board, legalMoves("dots", board)[0]);
  assert.equal(board.moves, 40);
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
  assert.deepEqual(legalMoves("checkers", board).map(moveEnds), [[18, 8]]);
  playMove("checkers", board, packMove(18, 8));
  assert.equal(board.cells[13], null);
});

test("Mini Checkers keeps capturing with the same piece, and a new king stops", () => {
  const board = checkers(["......", "..b...", "......", "..b...", ".a....", "a....."]);
  board.cells[4] = 1;
  playMove("checkers", board, packMove(25, 15));
  assert.equal(board.mover, 0);
  assert.equal(board.forced, 15);
  assert.deepEqual(legalMoves("checkers", board).map(moveEnds), [[15, 1]]);
  playMove("checkers", board, packMove(15, 1));
  assert.equal(board.cells[1], 2);
  assert.equal(board.mover, 1);
  const king = checkers(["......", "..A...", "......", "......", "b.....", "......"]);
  assert.equal(legalMoves("checkers", king).length, 4);
});

test("Mini Checkers ends without moves, or after 40 on the number of pieces", () => {
  const last = checkers(["......", "..b...", ".a....", "......", "......", "......"]);
  playMove("checkers", last, packMove(13, 3));
  assert.equal(last.result, 0);
  const finish = (rows) => {
    const board = checkers(rows);
    board.moves = 39;
    playMove("checkers", board, packMove(25, 18));
    return board.result;
  };
  assert.equal(finish(["b.....", "......", "......", "......", ".a....", "......"]), "tie");
  assert.equal(finish(["b.b...", "......", "......", "......", ".a....", "......"]), 1);
});

test("Dots and Boxes ranks everyone by boxes, and equal scores share a place", () => {
  const board = newBoard("dots", 4);
  board.cells.fill(0, 1);
  board.boxes = [null, 1, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 1, 2];
  board.boxes[14] = 1;
  playMove("dots", board, 0);
  // One box, six, five and four.
  assert.deepEqual(board.places, [3, 0, 1, 2]);
  assert.equal(board.result, 1);
  const tie = newBoard("dots", 3);
  tie.cells.fill(0, 1);
  tie.boxes = [null, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 2, 2, 2, 2];
  playMove("dots", tie, 0);
  assert.deepEqual(tie.places, [0, 0, 2]);
  assert.equal(tie.result, "tie");
});

/** A chess board from five rows of text. Capitals are White, which is side 0. */
function chess(rows, mover = 0) {
  const board = newBoard("chess");
  board.cells = [...rows.join("")].map((letter) => {
    const piece = "pnbrqk".indexOf(letter.toLowerCase());
    return piece === -1 ? null : piece * 2 + (letter === letter.toLowerCase() ? 1 : 0);
  });
  board.mover = mover;
  return board;
}
const square = (name) => (5 - Number(name[1])) * 5 + "abcde".indexOf(name[0]);
const chessMove = (from, to) => packMove(square(from), square(to));
const ends = (board, from) =>
  legalMoves("chess", board).map(moveEnds).filter(([start]) => start === square(from)).map(([, end]) => end).sort((a, b) => a - b);
const squares = (...names) => names.map(square).sort((a, b) => a - b);

test("Mini Chess starts as Gardner's board: seven moves for White", () => {
  const board = newBoard("chess");
  assert.deepEqual(board.cells, chess(["rnbqk", "ppppp", ".....", "PPPPP", "RNBQK"]).cells);
  // Five pawn steps and two knight jumps.
  assert.equal(legalMoves("chess", board).length, 7);
  assert.deepEqual(CHESS_PIECES.length, 6);
});

test("chess pieces move, capture and block as they should", () => {
  const board = chess(["....k", ".p...", "..N..", "P....", "K...."]);
  assert.deepEqual(ends(board, "c3"), squares("b5", "d5", "a4", "e4", "e2", "b1", "d1"));
  assert.deepEqual(ends(chess(["....k", ".....", ".p.p.", "..P..", "K...."]), "c2"), squares("c3", "b3", "d3"));
  assert.deepEqual(ends(chess(["....k", ".....", "..p..", "..P..", "K...."]), "c2"), []);
  assert.deepEqual(ends(chess(["k....", ".....", "P.R.p", ".....", "....K"]), "c3"), squares("b3", "d3", "e3", "c1", "c2", "c4", "c5"));
});

test("a pinned piece cannot leave its king, and check must be answered", () => {
  const pinned = chess(["r...k", ".....", "N....", ".....", "K...."]);
  assert.deepEqual(ends(pinned, "a3"), []);
  const check = chess(["r...k", ".....", ".....", "...R.", "K...."]);
  assert.equal(chessCheck(check.cells, 0), square("a1"));
  assert.deepEqual(ends(check, "d2"), squares("a2"));
  assert.deepEqual(ends(check, "a1"), squares("b1", "b2"));
});

test("Mini Chess ends by checkmate, stalemate, or on piece value after 40 moves", () => {
  const mate = chess(["k....", "..R..", ".K...", ".....", "....."]);
  playMove("chess", mate, chessMove("c4", "c5"));
  assert.equal(mate.result, 0);
  const stale = chess(["k....", ".....", ".K...", "..Q..", "....."]);
  playMove("chess", stale, chessMove("c2", "c4"));
  assert.equal(stale.result, "tie");
  const late = (rows) => {
    const board = chess(rows);
    board.moves = 39;
    playMove("chess", board, chessMove("a1", "a2"));
    return board.result;
  };
  assert.equal(late(["....k", "p....", ".....", ".....", "K..R."]), 0);
  assert.equal(late(["q...k", ".....", "P....", ".....", "K...."]), 1);
  assert.equal(late(["....k", "b....", ".....", ".....", "K.N.."]), "tie");
});

test("a pawn on the far row becomes a queen", () => {
  const board = chess([".....", "P....", "....k", ".....", "K...."]);
  playMove("chess", board, chessMove("a4", "a5"));
  assert.equal(CHESS_PIECES[board.cells[square("a5")] / 2], "queen");
});

test("Chinese Checkers boards have 49 and 121 holes, and everyone starts at their own bottom", () => {
  for (const [kind, holes, pieces, counts] of [["diamond", 49, 6, [2]], ["star", 121, 10, [2, 3, 4, 5, 6]]]) {
    for (const sides of counts) {
      const board = newBoard(kind, sides);
      assert.equal(board.cells.length, holes);
      for (let side = 0; side < sides; side += 1) {
        const rows = hopRows(kind, sides, side);
        assert.equal(new Set(rows.flat()).size, holes);
        const bottom = rows.flat().slice(-pieces);
        assert.ok(bottom.every((cell) => board.cells[cell] === side), `${kind} ${sides} ${side}`);
        assert.equal(board.cells.filter((owner) => owner === side).length, pieces);
      }
    }
  }
});

test("Chinese Checkers steps to a neighbor or hops on and on, and captures nothing", () => {
  const board = newBoard("diamond");
  board.cells.fill(null);
  const rows = hopRows("diamond", 2, 0);
  const at = (row, hole) => rows[row][hole];
  board.cells[at(12, 0)] = 0;
  board.cells[at(11, 0)] = 1;
  board.cells[at(9, 1)] = 1;
  const targets = legalMoves("diamond", board).map(moveEnds).map(([, to]) => to);
  // The free step, one hop over row 11, and a second hop over row 9.
  assert.deepEqual(new Set(targets), new Set([at(11, 1), at(10, 0), at(8, 2)]));
  playMove("diamond", board, packMove(at(12, 0), at(8, 2)));
  assert.equal(board.cells.filter((owner) => owner === 1).length, 2);
  assert.equal(board.mover, 1);
});

test("Chinese Checkers is won by filling most of the far corner, blocked or not", () => {
  const rows = hopRows("diamond", 2, 0).flat();
  const setUp = (blockers) => {
    const board = newBoard("diamond");
    board.cells.fill(null);
    rows.slice(0, 6).forEach((cell, i) => (board.cells[cell] = i < blockers ? 1 : 0));
    // The last hole of the corner is still open, and a piece stands below it.
    const gap = rows[5];
    board.cells[gap] = null;
    const from = legalMovesInto(board, gap);
    board.cells[from] = 0;
    board.cells[rows[40]] = 1;
    playMove("diamond", board, packMove(from, gap));
    return board;
  };
  const legalMovesInto = (board, gap) => {
    for (const cell of rows.slice(6)) {
      const copy = { ...board, cells: [...board.cells] };
      copy.cells[cell] = 0;
      if (legalMoves("diamond", copy).includes(packMove(cell, gap))) return cell;
    }
  };
  assert.deepEqual([setUp(0).result, setUp(2).result, setUp(3).result], [0, 0, null]);
  assert.deepEqual(setUp(0).places, [0, 1]);
});

test("Chain Reaction bursts into its neighbors, captures them and knocks sides out", () => {
  const board = playAll("chain", [0, 35], newBoard("chain", 2));
  assert.equal(board.result, null);
  assert.ok(!legalMoves("chain", board).includes(35));
  playAll("chain", [0], board);
  assert.deepEqual([board.cells[0], board.cells[1], board.cells[6]], [null, 0, 0]);

  const three = playAll("chain", [0, 1, 35], newBoard("chain", 3));
  playAll("chain", [0], three);
  // The corner burst took the only orb of side 1.
  assert.deepEqual(three.places, [null, 2, null]);
  assert.equal(three.cells[1], 6);
  assert.equal(three.mover, 2);

  const four = newBoard("chain", 4);
  four.moves = 20;
  four.cells[0] = 0;
  four.cells[1] = 1;
  four.cells[6] = 2;
  four.cells[35] = 3;
  playMove("chain", four, 0);
  assert.deepEqual(four.places, [null, 2, 2, null], "knocked out together, they share a place");
  four.mover = 0;
  four.cells[35] = null;
  four.cells[34] = 3;
  four.cells[35] = 0;
  playMove("chain", four, 35);
  assert.deepEqual(four.places, [0, 2, 2, 1]);
  assert.equal(four.result, 0);
});

test("Liar's Dice: bids only go up, and a call costs the wrong side a die", () => {
  const board = newBoard("liar", 3);
  assert.deepEqual(board.dice.map((own) => own.length), [3, 3, 3]);
  assert.ok(!legalMoves("liar", board).includes(LIAR_CALL));
  board.dice = [[0, 0, 1], [0, 2, 3], [4, 4, 4]];
  playMove("liar", board, liarBid(3, 0));
  assert.deepEqual(bidOf(board.bid.move), { count: 3, face: 0 });
  const raises = legalMoves("liar", board);
  assert.ok(raises.includes(liarBid(3, 1)) && raises.includes(liarBid(9, 5)) && raises.includes(LIAR_CALL));
  assert.ok(!raises.includes(liarBid(3, 0)) && !raises.includes(liarBid(2, 5)));
  // Three ones are there, so the doubter pays.
  playMove("liar", board, LIAR_CALL);
  assert.deepEqual([board.call.found, board.call.loser, board.mover, board.bid], [3, 1, 1, null]);
  assert.deepEqual(board.dice.map((own) => own.length), [3, 2, 3]);

  board.dice = [[0], [1], [2]];
  board.mover = 0;
  playMove("liar", board, liarBid(2, 5));
  playMove("liar", board, LIAR_CALL);
  assert.deepEqual(board.places, [2, null, null]);
  assert.equal(board.mover, 1);
  board.dice = [[], [1], [2]];
  playMove("liar", board, liarBid(1, 1));
  playMove("liar", board, LIAR_CALL);
  assert.deepEqual(board.places, [2, 0, 1]);
  assert.equal(board.result, 1);
});

test("random minigames always end, and a finished one has no moves", () => {
  for (const kind of GAME_CARDS) {
    for (const sides of isParty(kind) ? [2, 3, 4, 5, 6] : [2]) {
      for (let round = 0; round < 30; round += 1) {
        const board = newBoard(kind, sides);
        while (board.result === null) {
          const moves = legalMoves(kind, board);
          assert.ok(moves.length > 0 && board.moves < 200, `${kind} is stuck`);
          assert.ok(Math.max(...moves) < MOVE_LIMIT);
          playMove(kind, board, moves[Math.floor(Math.random() * moves.length)]);
        }
        assert.deepEqual(legalMoves(kind, board), []);
        if (isParty(kind)) assert.ok(board.places.includes(0) && !board.places.includes(null), kind);
      }
    }
  }
});

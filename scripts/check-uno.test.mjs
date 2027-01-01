import test from "node:test";
import assert from "node:assert/strict";
import { decodeJwt, SignJWT } from "jose";
import {
  applyAction,
  canPlay,
  cardOf,
  CARDS,
  cardsInPlay,
  DEFAULT_RULES,
  endDuel,
  endIntro,
  maxBet,
  newGame,
  owesAnswer,
  removePlayer,
  turnActions,
  viewFor,
} from "../lib/uno/engine.ts";
import {
  afterPremoves, GAME_CARDS, isParty, legalMoves, liarBid, LIAR_CALL, newBoard, packMove, playMove, premoveChoices,
} from "../lib/uno/minigames.ts";
import { botAction, chooseAction, chooseMove, introAction, quickAction, sampleOdds } from "../lib/uno/bot.ts";
import { cardCues, cuesFor } from "../lib/uno/cues.ts";
import { dealFor } from "../lib/uno/deal.ts";
import { clampChange, pairPoints } from "../lib/uno/elo.ts";
import { checkPassword, hashPassword } from "../lib/uno/password.ts";
import {
  actInRoom,
  createRoom,
  getRoom,
  joinQueue,
  listRooms,
  networkOf,
  takeRatings,
  waitForNews,
} from "../lib/uno/rooms.ts";
import { createUnoToken, verifyUnoToken } from "../lib/uno/session.ts";

const ALL_RULES = { ...Object.fromEntries(Object.keys(DEFAULT_RULES).map((key) => [key, true])), handSize: 7 };

function seeded(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Builds a game from card names such as "red 7" or "wild4". The deck keeps every other card. */
function setup({ hands, top = "red 5", rules = {}, turn = 0 }) {
  const kept = { ...DEFAULT_RULES, ...rules };
  const free = new Set(cardsInPlay(kept, 1));
  const take = (name) => {
    const [color, value] = name.includes(" ") ? name.split(" ") : [null, name];
    for (const id of free) {
      if (CARDS[id].color === color && CARDS[id].value === value) {
        free.delete(id);
        return id;
      }
    }
    throw new Error(`no card left: ${name}`);
  };
  const game = newGame(hands.length, DEFAULT_RULES, seeded(1));
  game.rules = kept;
  const discard = [take(top)];
  game.hands = hands.map((hand) => hand.map(take));
  game.discard = discard;
  game.color = CARDS[discard[0]].color;
  game.deck = [...free];
  game.turn = turn;
  return game;
}

const sizes = (game) => game.hands.map((hand) => hand.length);
const play = (game, seat, index, extra = {}) =>
  applyAction(game, seat, { type: "play", card: game.hands[seat][index], ...extra }, seeded(2));

/** Draws until the turn's owner owes nothing, one tap at a time. */
function pay(game, seat) {
  let taps = 0;
  while (game.turn === seat && (game.pending > 0 || game.roulette)) {
    assert.equal(applyAction(game, seat, { type: "draw" }, seeded(9)), null);
    taps += 1;
  }
  return taps;
}

test("a deck has the classic 108 cards, plus those the rules turn on", () => {
  const count = (rules, decks = 1) => cardsInPlay(rules, decks).length;
  const classic = { ...DEFAULT_RULES, shuffleHands: false, swapHands: false };
  assert.equal(count(classic), 108);
  assert.equal(count(DEFAULT_RULES), 112);
  assert.equal(count(ALL_RULES), CARDS.length);
  assert.equal(count(classic, 3), 324);
  assert.deepEqual(cardOf(CARDS.length * 2 + 5), CARDS[5]);
});

test("cards match by color, by value, or by being wild", () => {
  const game = setup({ hands: [["red 1", "blue 5", "blue 1", "wild"], ["red 2", "red 3"]] });
  assert.deepEqual(game.hands[0].map((card) => canPlay(game, card)), [true, true, false, true]);
  assert.match(play(game, 1, 0), /not your turn/);
  assert.match(play(game, 0, 2), /cannot play/);
  assert.match(play(game, 0, 3), /Pick a color/);
  assert.equal(play(game, 0, 3, { color: "blue" }), null);
  assert.equal(game.color, "blue");
});

test("without house rules a +2 is drawn card by card and the turn is lost", () => {
  const game = setup({
    hands: [["red draw2", "red 1", "red 2"], ["blue draw2", "wild4", "red skip"], ["red 3", "red 4"]],
  });
  play(game, 0, 0);
  assert.deepEqual(sizes(game), [2, 3, 2]);
  assert.match(play(game, 1, 0), /cannot play/);
  assert.equal(pay(game, 1), 2);
  assert.deepEqual(sizes(game), [2, 5, 2]);
  assert.equal(game.turn, 2);
  assert.equal(game.pending, 0);
});

test("stacking the same draw card adds up, and only when enabled", () => {
  const hands = [["red draw2", "red 1", "red 2"], ["blue draw2", "blue 1", "blue 2"], ["red 3", "red 4"]];
  const game = setup({ hands, rules: { stackSame: true } });
  play(game, 0, 0);
  assert.equal(game.turn, 1);
  assert.equal(game.pending, 2);
  assert.equal(play(game, 1, 0), null);
  assert.equal(pay(game, 2), 4);
  assert.deepEqual(sizes(game), [2, 2, 6]);
  assert.equal(game.turn, 0);
});

test("+4 goes on +2 only when enabled, and +2 never goes on +4", () => {
  const hands = [["red draw2", "red 1", "red 2"], ["wild4", "blue 1", "blue 2"], ["red draw2", "red 4"]];
  const game = setup({ hands, rules: { fourOnTwo: true, stackSame: true } });
  play(game, 0, 0);
  assert.equal(play(game, 1, 0, { color: "red" }), null);
  assert.equal(pay(game, 2), 6);
  assert.deepEqual(sizes(game), [2, 2, 8]);

  const off = setup({ hands, rules: { stackSame: true } });
  play(off, 0, 0);
  assert.match(play(off, 1, 0, { color: "red" }), /cannot play/);
  assert.equal(pay(off, 1), 2);
});

test("any-color Reverse returns a penalty and any-color Skip passes it on", () => {
  const rules = { counterDraws: true };
  const reverse = setup({
    hands: [["red draw2", "red 1", "red 2"], ["blue reverse", "blue 1", "blue 2"], ["red 3", "red 4"]],
    rules,
  });
  play(reverse, 0, 0);
  assert.equal(play(reverse, 1, 0), null);
  assert.equal(pay(reverse, 0), 2);
  assert.deepEqual(sizes(reverse), [4, 2, 2]);
  assert.equal(reverse.color, "blue");
  assert.equal(reverse.turn, 2);

  const skip = setup({
    hands: [["red draw2", "red 1", "red 2"], ["blue skip", "blue 1", "blue 2"], ["red 3", "red 4"]],
    rules,
  });
  play(skip, 0, 0);
  assert.equal(play(skip, 1, 0), null);
  assert.equal(pay(skip, 2), 2);
  assert.deepEqual(sizes(skip), [2, 2, 4]);

  const calm = setup({ hands: [["blue skip", "red 1"], ["red 2", "red 3"]], rules });
  assert.match(play(calm, 0, 0), /cannot play/);
});

test("a +2 can still be stacked after a counter", () => {
  const game = setup({
    hands: [["red draw2", "green draw2", "red 1"], ["blue reverse", "blue 1", "blue 2"]],
    rules: { counterDraws: true, stackSame: true },
  });
  play(game, 0, 0);
  play(game, 1, 0);
  assert.equal(game.turn, 0);
  assert.equal(play(game, 0, 0), null);
  assert.equal(pay(game, 1), 4);
  assert.deepEqual(sizes(game), [1, 6]);
});

test("Reverse acts as Skip with two players", () => {
  const game = setup({ hands: [["red reverse", "red 1", "red 2"], ["red 3", "red 4"]] });
  play(game, 0, 0);
  assert.equal(game.turn, 0);
});

test("7 swaps, 0 rotates, and going out on a 7 wins before any swap", () => {
  const rules = { sevenZero: true };
  const seven = setup({
    hands: [["red 7", "red 1"], ["blue 1", "blue 2", "blue 3"], ["green 1", "green 2"]],
    rules,
  });
  assert.match(play(seven, 0, 0), /Pick a player/);
  assert.match(play(seven, 0, 0, { target: 0 }), /Pick a player/);
  assert.equal(play(seven, 0, 0, { target: 1 }), null);
  assert.deepEqual(sizes(seven), [3, 1, 2]);

  const zero = setup({
    hands: [["red 0", "red 1"], ["blue 1", "blue 2", "blue 3"], ["green 1", "green 2"]],
    rules,
  });
  play(zero, 0, 0);
  assert.deepEqual(sizes(zero), [2, 1, 3]);

  const out = setup({ hands: [["red 7"], ["blue 1", "blue 2"]], rules });
  assert.equal(play(out, 0, 0), null);
  assert.equal(out.winner, 0);
});

test("a set of one number moves the color from its first card to its last", () => {
  const hands = [["blue 2", "yellow 2", "red 2", "blue 9", "green 4"], ["red 3", "red 4"]];
  const game = setup({ hands, top: "blue 5", rules: { sets: true } });
  const [blue2, yellow2, red2, blue9] = game.hands[0];
  const set = (card, then) => applyAction(game, 0, { type: "play", card, then });
  assert.match(set(yellow2, [blue2]), /cannot play/);
  assert.match(set(blue2, [blue9]), /together/);
  assert.match(set(blue2, [blue2]), /together/);
  assert.match(set(blue2, [game.hands[1][0]]), /do not have/);
  assert.equal(game.hands[0].length, 5);
  assert.equal(set(blue2, [red2, yellow2]), null);
  assert.equal(game.color, "yellow");
  assert.deepEqual(game.discard.slice(-3), [blue2, red2, yellow2]);
  assert.deepEqual(sizes(game), [2, 2]);
  assert.equal(game.turn, 1);

  const off = setup({ hands, top: "blue 5" });
  const [card, mate] = off.hands[0];
  assert.match(applyAction(off, 0, { type: "play", card, then: [mate] }), /together/);
});

test("a set can win, and UNO can be called before a set that leaves one card", () => {
  const win = setup({ hands: [["blue 2", "red 2"], ["red 3"]], top: "blue 5", rules: { sets: true } });
  assert.equal(applyAction(win, 0, turnActions(viewFor(win, 0)).find((action) => action.then)), null);
  assert.equal(win.winner, 0);

  const call = setup({
    hands: [["blue 2", "red 2", "red 9"], ["red 3"]],
    top: "blue 5",
    rules: { sets: true },
  });
  assert.equal(applyAction(call, 0, { type: "uno" }), null);
  const [card, mate] = call.hands[0];
  applyAction(call, 0, { type: "play", card, then: [mate] });
  assert.equal(call.exposed, null);
});

test("automatic draws stop at a playable card, and UNO is always called", () => {
  const game = setup({
    hands: [["red 1", "red 2"], ["blue 3", "blue 4"], ["green 6", "red 6"]],
    rules: { automatic: true },
  });
  const next = (color) => game.deck.push(...game.deck.splice(game.deck.findIndex((id) => CARDS[id].color === color && CARDS[id].value === "8"), 1));
  next("green");
  play(game, 0, 0);
  assert.equal(game.exposed, null);
  assert.deepEqual(sizes(game), [1, 3, 2]);
  assert.equal(game.turn, 2);

  next("red");
  game.hands[0] = [...game.hands[1].splice(0, 1)];
  play(game, 2, 1);
  assert.equal(game.turn, 0);
  assert.equal(CARDS[game.drawn].value, "8");
  assert.equal(applyAction(game, 0, { type: "pass" }), null);
  assert.equal(game.log.filter((event) => event.type === "uno").length, 2);
});

test("automatic draws stop when no card is left to draw", () => {
  const game = setup({ hands: [["wild", "green 9"], ["yellow 3", "yellow 4"]], rules: { automatic: true } });
  game.deck = [];
  assert.equal(play(game, 0, 0, { color: "blue" }), null);
  assert.deepEqual(sizes(game), [1, 3]);
  assert.equal(game.drawn, null);
  assert.equal(game.winner, null);
});

test("forgetting UNO can be caught until the next move, calling it cannot", () => {
  const hands = [["red 1", "red 2"], ["red 3", "red 4", "red 6"]];
  const forgot = setup({ hands });
  play(forgot, 0, 0);
  assert.match(applyAction(forgot, 0, { type: "catch" }), /nobody/);
  assert.equal(applyAction(forgot, 1, { type: "catch" }), null);
  assert.equal(forgot.hands[0].length, 3);

  const late = setup({ hands });
  play(late, 0, 0);
  play(late, 1, 0);
  assert.match(applyAction(late, 1, { type: "catch" }), /nobody/);

  const called = setup({ hands });
  assert.equal(applyAction(called, 0, { type: "uno" }), null);
  play(called, 0, 0);
  assert.match(applyAction(called, 1, { type: "catch" }), /nobody/);
});

test("answering stops once the first penalty card is drawn, and an empty deck ends the penalty", () => {
  const hands = [["red draw2", "red 1", "red 2"], ["blue draw2", "blue 1"], ["red 3", "red 4"]];
  const game = setup({ hands, rules: { stackSame: true } });
  play(game, 0, 0);
  applyAction(game, 1, { type: "draw" });
  assert.equal(game.pending, 1);
  assert.match(play(game, 1, 0), /cannot play/);
  assert.deepEqual(turnActions(viewFor(game, 1)), [{ type: "draw" }]);
  assert.equal(pay(game, 1), 1);
  assert.equal(game.turn, 2);

  const dry = setup({ hands });
  dry.deck = [];
  dry.discard = [dry.discard[0]];
  play(dry, 0, 0);
  assert.equal(pay(dry, 1), 2);
  assert.equal(dry.turn, 2);
});

test("with automatic draws the whole penalty is taken at once", () => {
  const hands = [["red draw2", "red 1", "red 2"], ["blue 3", "blue 1"], ["red 3", "red 4"]];
  const game = setup({ hands, rules: { automatic: true } });
  play(game, 0, 0);
  assert.deepEqual(sizes(game), [2, 4, 2]);
  assert.equal(game.turn, 2);
});

test("a player who leaves takes their penalty with them", () => {
  const game = setup({ hands: [["wild4", "red 1"], ["blue 3", "blue 1"], ["red 3", "red 4"]] });
  play(game, 0, 0, { color: "red" });
  applyAction(game, 1, { type: "draw" });
  removePlayer(game, 1);
  assert.equal(game.turn, 2);
  assert.equal(game.pending, 0);
  assert.equal(game.paying, false);
});

test("+2 sets add up, and only when enabled together with number sets", () => {
  const hands = [["red draw2", "blue draw2", "green draw2", "red 1"], ["red 3", "red 4"]];
  const game = setup({ hands, rules: { sets: true, actionSets: true } });
  const [card, ...then] = game.hands[0].slice(0, 3);
  assert.equal(applyAction(game, 0, { type: "play", card, then }), null);
  assert.equal(game.pending, 6);
  assert.equal(game.color, "green");
  for (const rules of [{ sets: true }, { actionSets: true }]) {
    const off = setup({ hands, rules });
    assert.match(applyAction(off, 0, { type: "play", card: off.hands[0][0], then: [off.hands[0][1]] }), /together/);
  }
});

/** Plays the first `count` cards of a hand as one set. */
function playSet(game, seat, count, extra = {}) {
  const [card, ...then] = game.hands[seat].slice(0, count);
  return applyAction(game, seat, { type: "play", card, then, ...extra }, seeded(2));
}

test("a set of +4s adds up in one chosen color, and kinds never mix", () => {
  const rules = { sets: true, actionSets: true };
  const hands = [["wild4", "wild4", "red draw2", "red 1"], ["red 3", "red 4"]];
  const game = setup({ hands, rules });
  assert.match(playSet(game, 0, 3, { color: "blue" }), /together/);
  assert.match(playSet(game, 0, 2), /Pick a color/);
  assert.equal(playSet(game, 0, 2, { color: "blue" }), null);
  assert.equal(game.pending, 8);
  assert.equal(game.color, "blue");
});

test("each Skip in a set skips one more player, but never the one who played it", () => {
  const rules = { sets: true, actionSets: true };
  const skips = ["red skip", "blue skip", "green skip", "red 1", "red 2"];
  const turnAfter = (players, count) => {
    const others = Array.from({ length: players - 1 }, (_, i) => [`yellow ${i + 1}`, `green ${i + 1}`]);
    const game = setup({ hands: [skips, ...others], rules });
    assert.equal(playSet(game, 0, count), null);
    return game.turn;
  };
  assert.equal(turnAfter(4, 1), 2);
  assert.equal(turnAfter(4, 2), 3);
  assert.equal(turnAfter(4, 3), 0);
  assert.equal(turnAfter(3, 3), 0);
  assert.equal(turnAfter(2, 2), 0);
});

test("a set of Reverses turns the order around once for each card", () => {
  const rules = { sets: true, actionSets: true };
  const mine = ["red reverse", "blue reverse", "red 1", "red 2"];
  const others = [["yellow 1", "yellow 2"], ["green 1", "green 2"]];
  const twice = setup({ hands: [mine, ...others], rules });
  assert.equal(playSet(twice, 0, 2), null);
  assert.deepEqual([twice.direction, twice.turn], [1, 1]);
  const pair = setup({ hands: [mine, others[0]], rules });
  playSet(pair, 0, 2);
  assert.equal(pair.turn, 0);
});

test("a Skip cancels the whole penalty only when that rule joins the counter rule", () => {
  const hands = [["red draw2", "red 1", "red 2"], ["blue skip", "blue 1", "blue 2"], ["blue 3", "red 4"]];
  const game = setup({ hands, rules: { counterDraws: true, skipCancels: true } });
  play(game, 0, 0);
  assert.equal(play(game, 1, 0), null);
  assert.equal(game.pending, 0);
  assert.equal(game.turn, 2);
  assert.equal(game.log.at(-1).type, "cancel");
  assert.equal(play(game, 2, 0), null);
  assert.deepEqual(sizes(game), [2, 2, 1]);

  const alone = setup({ hands, rules: { skipCancels: true } });
  play(alone, 0, 0);
  assert.match(play(alone, 1, 0), /cannot play/);
});

test("a paid penalty is one event, logged after its last card", () => {
  const hands = [["wild4", "red 1"], ["blue 3", "blue 1"], ["red 3", "red 4"]];
  const game = setup({ hands });
  play(game, 0, 0, { color: "red" });
  const before = game.log.length;
  for (let i = 1; i < 4; i += 1) {
    applyAction(game, 1, { type: "draw" });
    assert.equal(game.log.length, before);
    assert.equal(viewFor(game, 0).paid, i);
  }
  applyAction(game, 1, { type: "draw" });
  assert.deepEqual(game.log.slice(before), [{ type: "draw", seat: 1, count: 4 }]);
  assert.equal(game.paid, 0);

  const left = setup({ hands });
  play(left, 0, 0, { color: "red" });
  applyAction(left, 1, { type: "draw" });
  removePlayer(left, 1);
  assert.equal(left.paid, 0);
});

test("the number of starting cards sets the hands and adds decks when needed", () => {
  for (const [players, handSize, decks] of [[2, 2, 1], [10, 7, 1], [10, 20, 3], [100, 20, 29]]) {
    const rules = { ...DEFAULT_RULES, handSize };
    const game = newGame(players, rules, seeded(5));
    assert.equal(game.decks, decks);
    assert.ok(game.hands.every((hand) => hand.length === handSize));
    const cards = [...game.hands.flat(), ...game.deck, ...game.discard];
    assert.equal(new Set(cards).size, cardsInPlay(rules, decks).length);
  }
});

test("bigger draw cards answer smaller ones, never the other way around", () => {
  const rules = { fourOnTwo: true, wildSix: true, wildTen: true };
  const game = setup({
    hands: [["wild6", "red 1"], ["wild4", "wild10", "red 2"], ["wild6", "red 3"]],
    rules,
  });
  play(game, 0, 0, { color: "red" });
  assert.match(play(game, 1, 0, { color: "red" }), /cannot play/);
  assert.equal(play(game, 1, 1, { color: "red" }), null);
  assert.equal(game.pending, 16);
  assert.match(play(game, 2, 0, { color: "red" }), /cannot play/);
});

test("Shuffle Hands deals every held card back out, starting with the next player", () => {
  const game = setup({ hands: [["shuffle", "red 1", "red 2"], ["blue 1", "blue 2", "blue 3"], ["green 1", "green 2"]] });
  const held = game.hands.flat().slice(1).sort();
  assert.match(play(game, 0, 0), /Pick a color/);
  assert.equal(play(game, 0, 0, { color: "blue" }), null);
  assert.deepEqual(sizes(game), [2, 3, 2]);
  assert.deepEqual(game.hands.flat().sort(), held);
  assert.equal(game.turn, 1);
  assert.equal(game.color, "blue");
});

test("Swap Hands needs a color and a player, and going out on it wins", () => {
  const game = setup({ hands: [["swap", "red 1"], ["blue 1", "blue 2", "blue 3"], ["green 1", "green 2"]] });
  assert.match(play(game, 0, 0, { color: "red" }), /Pick a player/);
  assert.equal(play(game, 0, 0, { color: "red", target: 1 }), null);
  assert.deepEqual(sizes(game), [3, 1, 2]);
  const out = setup({ hands: [["swap"], ["blue 1", "blue 2"]] });
  assert.equal(play(out, 0, 0, { color: "red" }), null);
  assert.equal(out.winner, 0);
});

test("Skip Everyone keeps the turn, and Discard All drops the whole color", () => {
  const rules = { skipEveryone: true, discardAll: true };
  const again = setup({ hands: [["red skipAll", "red 1"], ["blue 1", "blue 2"], ["green 1"]], rules });
  play(again, 0, 0);
  assert.equal(again.turn, 0);

  const dump = setup({ hands: [["red discardAll", "red 1", "red 9", "blue 4"], ["blue 1", "blue 2"]], rules });
  const [card] = dump.hands[0];
  assert.equal(applyAction(dump, 0, { type: "uno" }), null);
  play(dump, 0, 0);
  assert.deepEqual(sizes(dump), [1, 2]);
  assert.equal(dump.discard.at(-1), card);
  assert.equal(dump.exposed, null);

  const out = setup({ hands: [["red discardAll", "red 1"], ["blue 1", "blue 2"]], rules });
  play(out, 0, 0);
  assert.equal(out.winner, 0);
});

test("Color Roulette makes its victim pick a color and draw until it shows up", () => {
  const game = setup({ hands: [["roulette", "red 1"], ["red 3", "red 4"], ["red 6"]], rules: { colorRoulette: true } });
  assert.equal(play(game, 0, 0), null);
  assert.equal(game.color, "red");
  assert.match(applyAction(game, 1, { type: "draw" }), /Pick a color/);
  assert.match(play(game, 1, 0), /cannot play/);
  assert.equal(applyAction(game, 1, { type: "roulette", color: "blue" }), null);
  const blue = game.deck.splice(game.deck.findIndex((id) => cardOf(id).color === "blue"), 1);
  const others = game.deck.filter((id) => cardOf(id).color !== "blue").slice(0, 2);
  game.deck = [...game.deck.filter((id) => !others.includes(id)), ...blue, ...others];
  assert.equal(pay(game, 1), 3);
  assert.equal(game.turn, 2);
  assert.equal(game.color, "blue");
});

test("the given player starts, and large games use several decks", () => {
  assert.equal(newGame(4, DEFAULT_RULES, seeded(1), 3).turn, 3);
  const big = newGame(32, DEFAULT_RULES, seeded(1));
  assert.equal(big.decks, 4);
  assert.ok(big.hands.every((hand) => hand.length === 7));
});

test("the discard pile is reshuffled when the deck runs out", () => {
  const game = setup({ hands: [["blue 1", "blue 2"], ["red 3", "red 4"]] });
  const top = game.discard[0];
  game.discard = [...game.deck, top];
  game.deck = [];
  applyAction(game, 0, { type: "draw" }, seeded(3));
  assert.equal(game.hands[0].length, 3);
  assert.deepEqual(game.discard, [top]);
});

test("random games finish and never lose or copy a card", () => {
  let duels = 0;
  for (let seed = 1; seed <= 300; seed += 1) {
    const rng = seeded(seed);
    const players = seed % 20 === 0 ? 32 : 2 + (seed % 5);
    // Automatic draws hide the manual ones, so half of the full-rule games go without.
    const rules = seed % 2 ? { ...ALL_RULES, automatic: seed % 4 === 1 } : DEFAULT_RULES;
    const game = newGame(players, rules, rng);
    const total = cardsInPlay(rules, game.decks).length;
    for (let turn = 0; game.winner === null; turn += 1) {
      assert.ok(turn < 300_000, `seed ${seed} did not finish`);
      if (turn === 10 && players > 3) removePlayer(game, seed % players, rng);
      if (game.duel?.intro) {
        duels += 1;
        game.hands.forEach((hand, seat) => {
          if (!game.duel?.intro || !owesAnswer(game.duel, seat, hand.length)) return;
          const answer = introAction(viewFor(game, seat), rng);
          if (answer.type === "bet") answer.count = 1 + Math.floor(rng() * maxBet(hand.length));
          assert.equal(applyAction(game, seat, answer, rng), null);
        });
        assert.equal(game.duel.intro, false);
      }
      const actions = turnActions(viewFor(game, game.turn));
      // Purely random players hoard cards for ages, so every other move is a sensible one.
      const action = rng() < 0.5 ? quickAction(game, rng) : actions[Math.floor(rng() * actions.length)];
      const problem = applyAction(game, game.turn, action, rng);
      assert.equal(problem, null);
      // Minigame moves touch no cards, and there are many of them.
      if (game.duel) continue;
      const cards = [...game.hands.flat(), ...game.deck, ...game.discard];
      assert.equal(cards.length, total);
      assert.equal(new Set(cards).size, total);
    }
  }
  assert.ok(duels > 100);
});

test("a view never holds other hands, the deck, or another player's drawn card", () => {
  const game = setup({ hands: [["blue 1", "blue 2"], ["green 3", "green 4"]] });
  game.deck.push(...game.deck.splice(game.deck.findIndex((id) => CARDS[id].color === "red"), 1));
  applyAction(game, 0, { type: "draw" });
  assert.notEqual(game.drawn, null);
  const view = viewFor(game, 1);
  assert.equal(view.drawn, null);
  assert.equal("hands" in view, false);
  assert.equal("deck" in view, false);
  assert.deepEqual(view.revealed, [[], []]);
  assert.deepEqual(view.counts, [3, 2]);
});

test("a spectator sees counts but never a hand", () => {
  const game = setup({ hands: [["red 7", "red 1"], ["blue 1", "blue 2"]], rules: { sevenZero: true } });
  play(game, 0, 0);
  assert.ok(viewFor(game, 0).revealed.flat().length > 0);
  const view = viewFor(game, -1);
  assert.deepEqual(view.hand, []);
  assert.deepEqual(view.revealed, [[], []]);
  assert.deepEqual(view.counts, [2, 1]);
  assert.deepEqual(turnActions(view), []);
});

/** The average of many sampled endings, from what a spectator sees. */
function oddsOf(game, samples = 300) {
  const rng = seeded(7);
  const totals = [];
  for (let i = 0; i < samples; i += 1) {
    sampleOdds(viewFor(game, -1), rng).forEach((share, side) => (totals[side] = (totals[side] ?? 0) + share / samples));
  }
  assert.ok(Math.abs(totals.reduce((sum, share) => sum + share, 0) - 1) < 1e-9);
  return totals;
}

test("the odds for spectators favor whoever is ahead and skip players who left", () => {
  const filler = ["blue 1", "blue 2", "green 3", "green 4", "yellow 6", "yellow 8", "red 9", "green 9"];
  const game = setup({ hands: [["red 1"], filler, ["blue 7", "green 7"]] });
  removePlayer(game, 2, seeded(1));
  const [ahead, behind, gone] = oddsOf(game);
  assert.ok(ahead > behind + 0.2, `${ahead} against ${behind}`);
  assert.equal(gone, 0);

  for (const kind of GAME_CARDS) {
    const seats = isParty(kind) ? [0, 1, 2, 3] : [0, 1];
    const table = newGame(4, DEFAULT_RULES, seeded(2));
    const board = newBoard(kind, seats.length, seeded(3));
    table.duel = { kind, board, seats, double: seats.map(() => false), bets: [null, null, null, null], intro: false };
    if (kind === "chess") board.cells[board.cells.lastIndexOf(8)] = null;
    if (kind === "liar") board.dice[0] = [0];
    // The second side moves next, after a hidden pick in Rock Paper Scissors.
    if (kind === "rps") playMove(kind, board, 0);
    const before = structuredClone(board);
    const odds = oddsOf(table, 200);
    assert.deepEqual(board, before, "sampling leaves the real board alone");
    if (kind === "chess") assert.ok(odds[0] < 0.45, "a side without its queen is behind");
    if (kind === "liar") assert.ok(odds[0] < 0.2, "a side with one die is behind");
  }
});

test("bots of every rating make legal moves, and a high rating beats a low one", () => {
  const rng = seeded(11);
  let wins = 0;
  for (let i = 0; i < 40; i += 1) {
    const game = newGame(2, i % 2 ? ALL_RULES : DEFAULT_RULES, rng);
    while (game.winner === null) {
      endIntro(game);
      const elo = game.turn === 0 ? 1600 : 200;
      assert.equal(applyAction(game, game.turn, botAction(viewFor(game, game.turn), elo, rng), rng), null);
    }
    if (game.winner === 0) wins += 1;
  }
  assert.ok(wins >= 24, `the strong bot won ${wins} of 40`);
});

test("the bot clearly beats a random player", () => {
  const rng = seeded(7);
  const games = 80;
  let wins = 0;
  for (let i = 0; i < games; i += 1) {
    const game = newGame(2, i % 2 ? ALL_RULES : DEFAULT_RULES, rng);
    while (game.winner === null) {
      endIntro(game);
      const view = viewFor(game, game.turn);
      const actions = turnActions(view);
      const action =
        game.turn === 0
          ? chooseAction(view, { ms: Infinity, playouts: 60, rng })
          : actions[Math.floor(rng() * actions.length)];
      assert.equal(applyAction(game, game.turn, action, rng), null);
      game.exposed = null;
    }
    if (game.winner === 0) wins += 1;
  }
  assert.ok(wins / games >= 0.65, `bot won ${wins} of ${games}`);
});

// ─── Minigames ───────────────────────────────────────────────────────────────

const GAMES_ON = Object.fromEntries(GAME_CARDS.map((card) => [card, true]));
const filler = (count, color = "blue") =>
  Array.from({ length: count }, (_, i) => `${color} ${(i % 9) + 1}`);

/** Seat 0 challenges seat 1. With more hands, the other seats can bet. */
function duel(kind, hands, { rules = {}, ...extra } = {}) {
  const game = setup({
    hands: hands.map((count, i) => [...(i === 0 ? [kind] : []), ...filler(count, ["blue", "green", "yellow", "red"][i])]),
    rules: { ...GAMES_ON, ...rules },
  });
  assert.equal(play(game, 0, 0, { color: "red", target: hands.length > 2 ? 1 : undefined, ...extra }), null);
  return game;
}
const move = (game, cell) => applyAction(game, game.turn, { type: "move", cell }, seeded(4));
const ready = (game, seat, double = false) => applyAction(game, seat, { type: "ready", double });
const bet = (game, seat, on, count = 0) => applyAction(game, seat, { type: "bet", on, count });
/** Side 0, the challenged seat 1, wins with seven moves. */
const CONNECT_WIN = [0, 0, 1, 1, 2, 2, 3];
/** The challenged seat ties nothing and loses in six picks. */
const RPS_LOSS = [0, 1, 0, 1, 0, 1];

test("a game card starts a minigame, its loser draws, and play goes on after the challenger", () => {
  const game = duel("connect4", [3, 3, 3]);
  assert.equal(game.turn, 1);
  assert.match(move(game, 0), /not started/);
  assert.match(ready(game, 2), /not in this/);
  assert.equal(ready(game, 0), null);
  assert.match(ready(game, 0), /ready already/);
  assert.equal(ready(game, 1), null);
  assert.equal(game.duel.intro, true);
  assert.equal(bet(game, 2, null), null);
  assert.equal(game.duel.intro, false);
  assert.match(applyAction(game, 0, { type: "move", cell: 0 }), /not your turn/);
  assert.match(applyAction(game, 1, { type: "draw" }), /Finish the minigame/);
  assert.match(move(game, 9), /cannot move/);
  for (const cell of CONNECT_WIN) assert.equal(move(game, cell), null);
  assert.equal(game.duel, null);
  assert.deepEqual(sizes(game), [4, 3, 3], "the challenger draws half of 2");
  assert.equal(game.turn, 1);
  assert.match(move(game, 0), /over/);
  const end = game.log.find((event) => event.type === "duelEnd");
  assert.equal(end.winner, 1);
  assert.equal(end.duel.board.line.length, 4);
});

test("the penalty doubles only when both agree, a tie costs nothing, and the last card wins at once", () => {
  for (const [first, second, drawn] of [[true, true, 4], [true, false, 2], [false, true, 2]]) {
    const game = duel("rps", [3, 3]);
    ready(game, 0, first);
    ready(game, 1, second);
    for (const pick of RPS_LOSS) move(game, pick);
    assert.deepEqual(sizes(game), [3, 3 + drawn]);
  }
  for (const [double, drawn] of [[false, 1], [true, 2]]) {
    const game = duel("rps", [3, 3]);
    ready(game, 0, double);
    ready(game, 1, double);
    for (const pick of [1, 0, 1, 0, 1, 0]) move(game, pick);
    assert.deepEqual(sizes(game), [3 + drawn, 3], "the challenger pays half");
  }
  const tie = duel("connect4", [3, 3, 3]);
  bet(tie, 2, 0, 1);
  endDuel(tie, "tie", seeded(1));
  assert.deepEqual(sizes(tie), [3, 3, 3]);
  assert.equal(tie.turn, 1);

  const last = setup({ hands: [["rps"], ["blue 1"]], rules: GAMES_ON });
  play(last, 0, 0, { color: "red" });
  assert.equal(last.winner, 0);
  assert.equal(last.duel, null);
  const open = setup({ hands: [["rps", "blue 1"], ["blue 2"], ["blue 3"]], rules: GAMES_ON });
  assert.match(play(open, 0, 0, { color: "red" }), /player to challenge/);
});

test("bets go up to half a hand, pay that many cards, and cost half as much again", () => {
  for (const [held, count, cost] of [[2, 1, 1], [3, 1, 1], [5, 2, 3], [10, 5, 7], [18, 9, 13]]) {
    for (const right of [true, false]) {
      const game = duel("rps", [3, 3, held]);
      assert.match(bet(game, 2, 0, count + 1), /half/);
      assert.match(bet(game, 2, 0, 0), /half/);
      assert.match(bet(game, 2, 2, count), /one of the two/);
      assert.match(bet(game, 0, 0, 1), /your own/);
      assert.equal(bet(game, 2, right ? 0 : 1, count), null);
      assert.match(bet(game, 2, 0, count), /bet already/);
      ready(game, 0);
      ready(game, 1);
      assert.match(bet(game, 2, 0, count), /already started/);
      for (const pick of RPS_LOSS) move(game, pick);
      assert.deepEqual(sizes(game), [3, 5, right ? held - count : held + cost]);
    }
  }
  const poor = duel("rps", [3, 3, 1]);
  assert.match(bet(poor, 2, 0, 1), /half/);
  ready(poor, 0);
  ready(poor, 1);
  assert.equal(poor.duel.intro, false, "nobody waits for a player who cannot bet");
});

test("cards from right bets go to those who bet wrong, and the rest under the deck", () => {
  const settle = (rightCount, wrongCount) => {
    const game = duel("rps", [3, 3, 10, 10]);
    const before = [...game.hands[2]];
    bet(game, 2, 0, rightCount);
    bet(game, 3, 1, wrongCount);
    endDuel(game, 1, seeded(3));
    const lost = before.filter((card) => !game.hands[2].includes(card));
    assert.equal(lost.length, rightCount);
    return { game, lost };
  };
  const short = settle(2, 5);
  assert.equal(short.game.hands[3].length, 17);
  assert.ok(short.lost.every((card) => short.game.hands[3].includes(card)));
  const over = settle(5, 1);
  assert.equal(over.game.hands[3].length, 11);
  assert.equal(over.lost.filter((card) => over.game.deck.slice(0, 4).includes(card)).length, 4);
});

test("a view hides open picks and bets until they count", () => {
  const game = duel("rps", [3, 3, 4]);
  bet(game, 2, 0, 2);
  assert.deepEqual(viewFor(game, 0).duel.bets[2], { on: null, count: 0 });
  assert.deepEqual(viewFor(game, -1).duel.bets[2], { on: null, count: 0 });
  assert.deepEqual(viewFor(game, 2).duel.bets[2], { on: 0, count: 2 });
  endIntro(game);
  assert.deepEqual(viewFor(game, 0).duel.bets[2], { on: 0, count: 2 });
  move(game, 2);
  assert.equal(viewFor(game, 1).duel.board.secret, 2);
  for (const seat of [-1, 0, 2]) assert.equal(viewFor(game, seat).duel.board.secret, null);
  const { duel: seen, log } = viewFor(game, 0);
  assert.deepEqual(seen.board, { ...newBoard("rps"), mover: 1, moves: 1 });
  assert.ok(log.every((event) => event.type !== "move"));
});

test("a duelist who leaves ends the minigame for free, a bettor who leaves loses the bet", () => {
  for (const [gone, next] of [[0, 1], [1, 2]]) {
    const game = duel("connect4", [3, 3, 4, 4]);
    bet(game, 2, 0, 2);
    endIntro(game);
    move(game, 3);
    removePlayer(game, gone);
    assert.equal(game.duel, null);
    assert.equal(game.turn, next);
    assert.deepEqual(sizes(game).slice(2), [4, 4]);
  }
  const game = duel("connect4", [3, 3, 4]);
  ready(game, 0);
  ready(game, 1);
  removePlayer(game, 2);
  assert.equal(game.duel.intro, false);
  removePlayer(game, 0);
  assert.equal(game.winner, 1);
  assert.equal(game.duel, null);
});

test("automatic draws wait for the minigame, and UNO can still be caught before its first move", () => {
  const auto = duel("connect4", [3, 1], { rules: { automatic: true } });
  assert.equal(auto.turn, 1);
  assert.deepEqual(sizes(auto), [3, 1]);

  const game = duel("connect4", [1, 3]);
  assert.equal(game.exposed, 0);
  assert.equal(applyAction(game, 1, { type: "catch" }), null);
  assert.deepEqual(sizes(game), [3, 3]);
  const late = duel("connect4", [1, 3]);
  endIntro(late);
  move(late, 0);
  assert.equal(late.exposed, null);
});

test("a minigame for the whole table needs no opponent and no bets, and its penalty is the place", () => {
  const game = duel("liar", [3, 3, 3, 3]);
  assert.deepEqual(game.duel.seats, [1, 2, 3, 0]);
  assert.equal(game.log.at(-1).target, null);
  assert.equal(game.turn, 1);
  assert.match(bet(game, 2, 0, 1), /no bets/);
  for (const seat of [0, 1, 2, 3]) ready(game, seat, true);
  assert.equal(game.duel.intro, false);
  game.duel.board.places = [3, 0, 1, 1];
  endDuel(game, 1, seeded(5));
  // Seat 2 won, seat 1 came last, and the other two share the second place.
  assert.deepEqual(sizes(game), [4, 6, 3, 4]);
  assert.equal(game.turn, 1);
  assert.deepEqual(game.log.at(-1).changes, [{ seat: 1, change: 3 }, { seat: 3, change: 1 }, { seat: 0, change: 1 }]);

  const back = setup({ hands: Array.from({ length: 8 }, (_, i) => (i === 0 ? ["chain", "red 1"] : [`${["blue", "green"][i % 2]} ${i}`])), rules: GAMES_ON });
  back.direction = -1;
  back.gone[6] = true;
  play(back, 0, 0, { color: "red" });
  assert.deepEqual(back.duel.seats, [7, 5, 4, 3, 2, 0], "the next five in turn order, and the rest watch");
  assert.equal(ready(back, 1), "You are not in this minigame.");
  removePlayer(back, 1);
  assert.ok(back.duel);
  removePlayer(back, 4);
  assert.equal(back.duel, null);
  assert.equal(back.turn, 7);
});

test("nobody sees the dice of others until a call", () => {
  const game = duel("liar", [3, 3, 3]);
  endIntro(game);
  const { dice } = game.duel.board;
  assert.deepEqual(viewFor(game, 2).duel.board.dice, [[-1, -1, -1], dice[1], [-1, -1, -1]]);
  assert.deepEqual(viewFor(game, -1).duel.board.dice.flat(), Array(9).fill(-1));
  move(game, liarBid(1, 3));
  move(game, LIAR_CALL);
  assert.deepEqual(viewFor(game, 0).duel.board.call.dice, dice);
  assert.ok(!JSON.stringify(viewFor(game, 0).duel.board.dice.slice(0, 2)).match(/[2-5]/));
});

test("bots take a win, block a loss, and beat random play in every game of skill", () => {
  const limits = { ms: 1000, playouts: 400, rng: seeded(6) };
  const after = (kind, moves) => {
    const board = newBoard(kind);
    for (const cell of moves) playMove(kind, board, cell);
    return board;
  };
  assert.equal(chooseMove({ kind: "connect4", board: after("connect4", [0, 6, 1, 6, 2, 5]) }, limits), 3);
  assert.equal(chooseMove({ kind: "connect4", board: after("connect4", [0, 6, 1, 6, 2]) }, limits), 3);
  assert.equal(chooseMove({ kind: "gomoku", board: after("gomoku", [0, 70, 1, 72, 2, 74, 3]) }, limits), 4);
  for (const kind of GAME_CARDS) {
    if (kind === "rps") continue;
    let points = 0;
    for (let round = 0; round < 10; round += 1) {
      const game = duel(kind, [3, 3]);
      endIntro(game);
      const bot = round % 2;
      let end;
      while (!end) {
        const view = viewFor(game, game.turn);
        const action = game.turn === bot ? chooseAction(view, limits) : quickAction(game, limits.rng);
        assert.equal(applyAction(game, game.turn, action, limits.rng), null);
        end = game.log.find((event) => event.type === "duelEnd");
      }
      points += end.winner === null ? 0.5 : Number(end.winner === bot);
    }
    assert.ok(points >= 8, `${kind}: ${points} of 10`);
  }
});

test("the bot takes a winning card", () => {
  const game = setup({ hands: [["red 1"], ["green 3", "green 4"]] });
  const action = chooseAction(viewFor(game, 0), { ms: Infinity, playouts: 200, rng: seeded(4) });
  assert.equal(action.type, "play");
});

test("networks group by IPv4 address and by IPv6 /64", () => {
  assert.equal(networkOf(null), "local");
  assert.equal(networkOf("203.0.113.9"), "203.0.113.9");
  assert.equal(networkOf("::ffff:203.0.113.9"), "203.0.113.9");
  assert.equal(networkOf("2001:db8:1:2:aaaa::1"), networkOf("2001:0db8:1:2:bbbb:0:0:9"));
  assert.notEqual(networkOf("2001:db8:1:2::1"), networkOf("2001:db8:1:3::1"));
});

const accountIds = new Map();
/** A signed-in player whose name is also their token. */
function account(token, elo = 800) {
  if (!accountIds.has(token)) accountIds.set(token, accountIds.size + 1);
  return { id: accountIds.get(token), username: token, elo };
}

/** Opens a room with the given players and starts it when asked. */
function openRoom(network, tokens, now, { visibility = "network", start = false, guests = [] } = {}) {
  const member = (token) => (visibility === "public" && !guests.includes(token) ? account(token) : null);
  const { code } = createRoom({ name: tokens[0], visibility, network, token: tokens[0], member: member(tokens[0]) }, now);
  for (const token of tokens.slice(1)) {
    actInRoom(code, network, token, { type: "join", name: token }, now, member(token));
  }
  if (start) actInRoom(code, network, tokens[0], { type: "start" }, now);
  return code;
}

test("network rooms list on their network only, private rooms never list but open by code", () => {
  const open = openRoom("net-a", ["ann"], 1000);
  const secret = openRoom("net-a", ["bob"], 1000, { visibility: "private" });
  assert.deepEqual(listRooms("net-a", false, 1000).nearby.map((room) => room.code), [open]);
  assert.deepEqual(listRooms("net-b", false, 1000).nearby, []);
  assert.equal(getRoom(secret, "net-b", undefined, 1000).joined, false);
  const joined = actInRoom(secret.toLowerCase(), "net-b", "cat", { type: "join", name: "Cat" }, 1000);
  assert.equal(joined.joined, true);
  assert.ok(!JSON.stringify(joined).includes('"token"'));
});

test("blank names are generated and repeated names get a number", () => {
  const { code } = createRoom({ name: "", visibility: "network", network: "net-names", token: "a" }, 1000);
  actInRoom(code, "net-names", "b", { type: "join", name: "Max" }, 1000);
  const room = actInRoom(code, "net-names", "c", { type: "join", name: "max" }, 1000);
  assert.match(room.players[0].name, /^\w+ \w+$/);
  assert.deepEqual(room.players.slice(1).map((player) => player.name), ["Max", "max 2"]);
});

test("only the host changes rules, starts, and removes players", () => {
  const code = openRoom("net-host", ["ann", "bob", "cat"], 1000);
  for (const action of [{ type: "rules", rules: ALL_RULES }, { type: "start" }, { type: "kick", seat: 2 }]) {
    assert.throws(() => actInRoom(code, "net-host", "bob", action, 1000), /Only the host/);
  }
  assert.equal(actInRoom(code, "net-host", "ann", { type: "rules", rules: ALL_RULES }, 1000).rules.sets, true);
  assert.equal(actInRoom(code, "net-host", "ann", { type: "kick", seat: 2 }, 1000).players.length, 2);
  actInRoom(code, "net-host", "ann", { type: "leave" }, 1000);
  assert.equal(getRoom(code, "net-host", "bob", 1000).hostSeat, 0);
  assert.throws(() => actInRoom(code, "net-host", "bob", { type: "start" }, 1000), /at least two/);
});

test("flipping Wild +10 on and off three times switches cat mode, in private rooms only", () => {
  const flip = (code, times) => {
    let room;
    for (let i = 0; i < times; i += 1) {
      const wildTen = !getRoom(code, "net-cats", "ann", 1000).rules.wildTen;
      room = actInRoom(code, "net-cats", "ann", { type: "rules", rules: { ...DEFAULT_RULES, wildTen } }, 1000);
    }
    return room.catMode;
  };
  const code = openRoom("net-cats", ["ann", "bob"], 1000, { visibility: "private" });
  assert.equal(flip(code, 5), false);
  // Another rule in between starts the count over.
  actInRoom(code, "net-cats", "ann", { type: "rules", rules: { ...DEFAULT_RULES, wildTen: true, sets: true } }, 1000);
  assert.equal(flip(code, 5), false);
  assert.equal(flip(code, 1), true);
  assert.equal(getRoom(code, "net-cats", "bob", 1000).catMode, true);
  actInRoom(code, "net-cats", "ann", { type: "start" }, 1000);
  assert.equal(getRoom(code, "net-cats", "bob", 1000).catMode, true);

  const again = openRoom("net-cats", ["ann"], 1000, { visibility: "private" });
  assert.equal(flip(again, 12), false);
  assert.equal(flip(openRoom("net-cats", ["ann"], 1000), 6), false);
});

/** Plays turns until somebody wins, keeping every player present. */
function finish(code, network, tokens, now) {
  for (;;) {
    const views = tokens.map((token) => getRoom(code, network, token, now));
    if (views[0].stage !== "playing") return views[0];
    const mover = views.find((view) => view.game.turn === view.seat);
    const actions = turnActions(mover.game);
    actInRoom(code, network, mover.players[mover.seat].name, actions[Math.floor(Math.random() * actions.length)], now);
  }
}

test("the break lasts a minute, then yes voters replay and the tally carries over", () => {
  const tokens = ["ann", "bob", "cat"];
  const code = openRoom("net-vote", tokens, 1000, { start: true });
  const over = finish(code, "net-vote", tokens, 1000);
  assert.equal(over.stage, "voting");
  assert.equal(over.secondsLeft, 60);
  assert.equal(over.players.reduce((sum, player) => sum + player.wins, 0), 1);

  for (const token of ["ann", "bob"]) actInRoom(code, "net-vote", token, { type: "vote", yes: true }, 2000);
  assert.equal(actInRoom(code, "net-vote", "cat", { type: "vote", yes: false }, 2000).stage, "voting");
  assert.equal(getRoom(code, "net-vote", "ann", 60_999).stage, "voting");
  const again = getRoom(code, "net-vote", "ann", 61_000);
  assert.equal(again.stage, "playing");
  assert.deepEqual(again.players.map((player) => player.name), ["ann", "bob"]);
  assert.deepEqual(
    again.players.map((player) => player.wins),
    over.players.slice(0, 2).map((player) => player.wins),
  );
  assert.equal(getRoom(code, "net-vote", "cat", 61_000).joined, false);
});

test("only the host skips the break, and one player left over goes back to the lobby", () => {
  const code = openRoom("net-skip", ["ann", "bob"], 1000, { start: true });
  finish(code, "net-skip", ["ann", "bob"], 1000);
  actInRoom(code, "net-skip", "bob", { type: "vote", yes: true }, 1000);
  assert.throws(() => actInRoom(code, "net-skip", "bob", { type: "skip" }, 1000), /Only the host/);
  assert.equal(actInRoom(code, "net-skip", "ann", { type: "skip" }, 1000).stage, "playing");

  const alone = openRoom("net-alone", ["ann", "bob"], 1000, { start: true });
  finish(alone, "net-alone", ["ann", "bob"], 1000);
  actInRoom(alone, "net-alone", "bob", { type: "vote", yes: true }, 1000);
  const lobby = getRoom(alone, "net-alone", "bob", 61_000);
  assert.equal(lobby.stage, "lobby");
  assert.deepEqual(lobby.players.map((player) => player.name), ["bob"]);

  const nobody = openRoom("net-nobody", ["ann", "bob"], 1000, { start: true });
  finish(nobody, "net-nobody", ["ann", "bob"], 1000);
  actInRoom(nobody, "net-nobody", "ann", { type: "vote", yes: false }, 1000);
  assert.equal(actInRoom(nobody, "net-nobody", "bob", { type: "vote", yes: false }, 1000).stage, "closed");
});

test("the last winner starts the rematch when that rule is on", () => {
  for (let i = 0; i < 8; i += 1) {
    const tokens = ["ann", "bob", "cat", "dan"];
    const code = openRoom("net-starter", tokens, 1000);
    actInRoom(code, "net-starter", "ann", { type: "rules", rules: { ...DEFAULT_RULES, winnerStarts: true } }, 1000);
    actInRoom(code, "net-starter", "ann", { type: "start" }, 1000);
    const over = finish(code, "net-starter", tokens, 1000);
    for (const token of tokens) actInRoom(code, "net-starter", token, { type: "vote", yes: true }, 1000);
    const again = actInRoom(code, "net-starter", "ann", { type: "skip" }, 1000);
    assert.equal(again.game.turn, over.game.winner);
    for (const token of tokens) actInRoom(code, "net-starter", token, { type: "leave" }, 1000);
  }
});

test("latecomers watch without seeing hands, then play the next round", () => {
  const code = openRoom("net-watch", ["ann", "bob"], 1000, { start: true });
  const watching = actInRoom(code, "net-watch", "cat", { type: "join", name: "cat" }, 1000);
  assert.equal(watching.seat, -1);
  assert.equal(watching.spectators, 1);
  assert.deepEqual(watching.game.hand, []);
  assert.throws(() => actInRoom(code, "net-watch", "cat", { type: "draw" }, 1000), /watching/);
  finish(code, "net-watch", ["ann", "bob"], 1000);
  actInRoom(code, "net-watch", "ann", { type: "vote", yes: true }, 1000);
  const next = actInRoom(code, "net-watch", "ann", { type: "skip" }, 1000);
  assert.deepEqual(next.players.map((player) => player.name), ["ann", "cat"]);
  assert.equal(getRoom(code, "net-watch", "cat", 1000).seat, 1);
});

test("lobby size limits players and spectators wait for a free seat", () => {
  const code = openRoom("net-size", ["ann", "bob", "cat"], 1000);
  const settings = { type: "settings", turnTimer: false, rated: false };
  assert.throws(() => actInRoom(code, "net-size", "ann", { ...settings, maxPlayers: 2 }, 1000), /more players/);
  actInRoom(code, "net-size", "ann", { type: "kick", seat: 2 }, 1000);
  actInRoom(code, "net-size", "ann", { ...settings, maxPlayers: 2 }, 1000);
  assert.throws(() => actInRoom(code, "net-size", "dan", { type: "join", name: "dan" }, 1000), /full/);
  actInRoom(code, "net-size", "ann", { type: "start" }, 1000);
  actInRoom(code, "net-size", "dan", { type: "join", name: "dan" }, 1000);
  finish(code, "net-size", ["ann", "bob"], 1000);
  for (const token of ["ann", "bob"]) actInRoom(code, "net-size", token, { type: "vote", yes: true }, 1000);
  const next = actInRoom(code, "net-size", "ann", { type: "skip" }, 1000);
  assert.equal(next.players.length, 2);
  assert.equal(next.spectators, 1);
});

test("public games need an account to host and hide their code from guests", () => {
  assert.throws(() => createRoom({ name: "", visibility: "public", network: "net-p", token: "x" }, 1000), /Sign in/);
  const code = openRoom("net-p", ["pam"], 1000, { visibility: "public" });
  const find = (signedIn) => listRooms("elsewhere", signedIn, 1000).public.filter((room) => room.host === "pam");
  assert.deepEqual(find(true).map((room) => room.code), [code]);
  assert.deepEqual(find(false).map((room) => room.code), [null]);
  assert.throws(() => actInRoom(code, "net-p", "other-browser", { type: "join", name: "" }, 1000, account("pam")), /already in/);
});

test("ELO can be turned on for private lobbies only while everyone is signed in", () => {
  const code = createRoom({ name: "", visibility: "private", network: "net-r", token: "rae", member: account("rae") }, 1000).code;
  const on = { type: "settings", maxPlayers: null, turnTimer: false, rated: true };
  actInRoom(code, "net-r", "guest", { type: "join", name: "guest" }, 1000);
  assert.throws(() => actInRoom(code, "net-r", "rae", on, 1000), /signed in/);
  actInRoom(code, "net-r", "rae", { type: "kick", seat: 1 }, 1000);
  assert.equal(actInRoom(code, "net-r", "rae", on, 1000).rated, true);
  assert.throws(() => actInRoom(code, "net-r", "guest", { type: "join", name: "guest" }, 1000), /Sign in/);
});

test("points are zero-sum, favor upsets, count half against bots and stay in range", () => {
  const person = (elo) => ({ elo, bot: false });
  assert.equal(pairPoints(person(800), person(800), 2), 16);
  assert.equal(Math.round(pairPoints(person(800), person(800), 32) * 31), 80);
  assert.ok(pairPoints(person(800), person(1200), 2) > pairPoints(person(1200), person(800), 2));
  assert.equal(pairPoints(person(800), { elo: 800, bot: true }, 2), 8);
  assert.equal(clampChange(2495, 16), 5);
  assert.equal(clampChange(3, -16), -3);
});

test("a public round moves ELO, and guests do not count", () => {
  takeRatings();
  const tokens = ["eli", "fay", "guest"];
  const code = openRoom("net-elo", tokens, 1000, { visibility: "public", start: true, guests: ["guest"] });
  const over = finish(code, "net-elo", tokens, 1000);
  const changes = takeRatings();
  if (over.players[over.game.winner].name === "guest") {
    assert.deepEqual(changes, []);
  } else {
    assert.deepEqual(changes.map(({ change, won }) => [change, won]), [[16, true], [-16, false]]);
    assert.equal(over.players[2].eloChange, null);
  }
});

test("leaving a rated game loses at once, being kicked costs nothing", () => {
  takeRatings();
  const code = openRoom("net-quit", ["gus", "hal", "ivy"], 1000, { visibility: "public", start: true });
  actInRoom(code, "net-quit", "ivy", { type: "leave" }, 1000);
  const [quit, ...rest] = takeRatings();
  assert.equal(quit.accountId, account("ivy").id);
  assert.ok(quit.change < 0 && !quit.won);
  assert.deepEqual(rest, []);

  const kicked = openRoom("net-kick", ["gus", "hal"], 1000, { visibility: "public", start: true });
  assert.equal(actInRoom(kicked, "net-kick", "gus", { type: "kick", seat: 1 }, 1000).stage, "voting");
  assert.deepEqual(takeRatings(), []);
});

test("disconnecting from a rated game for two minutes is a loss", () => {
  takeRatings();
  const code = openRoom("net-gone", ["jan", "kim"], 1000, { visibility: "public", start: true });
  assert.equal(getRoom(code, "net-gone", "jan", 121_000).stage, "playing");
  assert.equal(getRoom(code, "net-gone", "jan", 121_001).stage, "voting");
  assert.deepEqual(takeRatings().map(({ accountId }) => accountId).sort(), [account("jan").id, account("kim").id].sort());
});

test("the turn timer plays for someone who does nothing, and the host can turn it off", () => {
  const poll = (code, network, now) => ["lea", "moe"].map((token) => getRoom(code, network, token, now))[0];
  const code = openRoom("net-timer", ["lea", "moe"], 1000, { visibility: "public", start: true });
  assert.equal(poll(code, "net-timer", 2000).turnSecondsLeft, 30, "the deal is not on the clock");
  assert.equal(poll(code, "net-timer", 20_000).turnSecondsLeft, 13);
  const before = poll(code, "net-timer", 32_999).game;
  assert.equal(before.eventCount, 0);
  const after = poll(code, "net-timer", 33_000).game;
  assert.ok(after.eventCount > 0);
  assert.notEqual(after.turn, before.turn);

  const calm = openRoom("net-calm", ["lea", "moe"], 1000, { visibility: "public" });
  actInRoom(calm, "net-calm", "lea", { type: "settings", maxPlayers: null, turnTimer: false, rated: true }, 1000);
  actInRoom(calm, "net-calm", "lea", { type: "start" }, 1000);
  for (let now = 1000; now < 90_000; now += 20_000) poll(calm, "net-calm", now);
  assert.equal(poll(calm, "net-calm", 90_000).game.eventCount, 0);
});

test("a queue starts when it is full, and never lists or admits outsiders", () => {
  const enter = (token, now = 1000) => joinQueue({ size: 2, ruleset: "tournament", token, member: account(token) }, now);
  const first = enter("nia");
  assert.equal(first.stage, "lobby");
  assert.equal(first.secondsLeft, 30);
  assert.equal(first.hostSeat, -1);
  assert.throws(() => actInRoom(first.code, "q", "eve", { type: "join", name: "" }, 1000, account("eve")), /not open/);
  assert.throws(() => actInRoom(first.code, "q", "nia", { type: "start" }, 1000), /Only the host/);
  const started = enter("oli");
  assert.equal(started.code, first.code);
  assert.equal(started.stage, "playing");
  assert.equal(started.rules.shuffleHands, false);
  const over = finish(first.code, "q", ["nia", "oli"], 1000);
  assert.equal(over.stage, "closed");
});

test("a queue that runs out of time fills with bots of average ELO, and they play", () => {
  const enter = (token, elo) =>
    joinQueue({ size: 4, ruleset: "party", token, member: account(token, elo) }, 1000);
  const { code } = enter("pia", 1000);
  assert.equal(enter("quin", 600).code, code);
  const both = (now) => ["pia", "quin"].map((token) => getRoom(code, "q", token, now))[0];
  assert.equal(both(60_999).stage, "lobby");
  const started = both(61_000);
  assert.equal(started.stage, "playing");
  assert.equal(started.rules.colorRoulette, true);
  assert.deepEqual(started.players.filter((player) => player.bot).map((player) => player.elo), [800, 800]);
  let now = 61_000;
  while (both(now).stage === "playing" && now < 5_000_000) {
    now += 1000;
    // People who only draw can end up with the whole deck, and then nobody can move again.
    for (const token of ["pia", "quin"]) {
      const view = getRoom(code, "q", token, now);
      if (view.stage === "playing" && view.game.turn === view.seat) {
        actInRoom(code, "q", token, turnActions(view.game)[0], now);
      }
    }
  }
  const over = both(now);
  assert.equal(over.stage, "closed");
  assert.ok(over.game.log.length > 0);
});

test("passwords verify only against their own hash", async () => {
  const hash = await hashPassword("correct horse");
  assert.equal(await checkPassword("correct horse", hash), true);
  assert.equal(await checkPassword("wrong horse", hash), false);
  assert.equal(await checkPassword("correct horse", null), false);
  assert.notEqual(hash, await hashPassword("correct horse"));
});

test("UNO and shop sessions never pass for each other", async () => {
  process.env.SESSION_SECRET = "test-secret-that-is-long-enough-for-hs256";
  const token = await createUnoToken(42);
  assert.equal(await verifyUnoToken(token), 42);
  assert.equal(await verifyUnoToken(`${token}x`), null);
  assert.equal(await verifyUnoToken(undefined), null);
  // The shop accepts only tokens that carry all four of these claims.
  const claims = decodeJwt(token);
  for (const claim of ["userId", "discordId", "username", "isAdmin"]) assert.equal(claim in claims, false);
  const shopToken = await new SignJWT({ userId: 1, discordId: "1", username: "x", isAdmin: true, accountId: 42 })
    .setProtectedHeader({ alg: "HS256" })
    .sign(new TextEncoder().encode(process.env.SESSION_SECRET));
  assert.equal(await verifyUnoToken(shopToken), null);
});

test("the server draws for an away player, but not for one who just came back", () => {
  const code = openRoom("net-away", ["ann", "bob"], 1000, { start: true });
  const { turn } = getRoom(code, "net-away", "ann", 1000).game;
  const [away, here] = turn === 0 ? ["ann", "bob"] : ["bob", "ann"];
  assert.equal(getRoom(code, "net-away", away, 40_000).game.log.length, 0);
  assert.equal(getRoom(code, "net-away", here, 80_000).game.log[0].type, "draw");
});

test("a request for news returns on the first change, or after a second without one", async () => {
  const code = openRoom("net-news", ["ann", "bob"], Date.now());
  const { version } = getRoom(code, "net-news", "ann");
  const timed = async (since) => {
    const start = Date.now();
    await waitForNews(code, "ann", since);
    return Date.now() - start;
  };
  assert.ok((await timed(version)) >= 950);
  assert.ok((await timed(version - 1)) < 50);
  const waiting = timed(version);
  setTimeout(() => actInRoom(code, "net-news", "bob", { type: "leave" }), 100);
  assert.ok((await waiting) < 500);
  assert.ok(getRoom(code, "net-news", "ann").version > version);
  await waitForNews("AAAA", "ann", 0);
});

test("players and watchers chat during a game and the break, but nobody can flood it", () => {
  const now = 1000;
  const code = openRoom("net-chat", ["ann", "bob"], now);
  const say = (token, text, at = now) => actInRoom(code, "net-chat", token, { type: "chat", text }, at);
  assert.throws(() => say("ann", "early"), /when the game starts/);
  actInRoom(code, "net-chat", "ann", { type: "start" }, now);
  actInRoom(code, "net-chat", "eve", { type: "join", name: "eve" }, now);
  say("ann", "hello");
  const seen = say("eve", "hi").chat;
  assert.deepEqual(seen, [
    { id: 1, name: "ann", color: 0, mine: false, text: "hello" },
    { id: 2, name: "eve", color: 2, mine: true, text: "hi" },
  ]);
  assert.throws(() => say("mal", "let me in"), /not in this game/);
  for (let i = 0; i < 4; i += 1) say("ann", "spam");
  assert.throws(() => say("ann", "spam"), /lot of messages/);
  assert.equal(say("bob", "calm down").chat.length, 7);
  say("ann", "sorry", now + 10_000);

  assert.equal(finish(code, "net-chat", ["ann", "bob"], now).stage, "voting");
  assert.equal(say("bob", "good game", now + 10_000).chat.at(-1).text, "good game");
  for (const token of ["ann", "bob"]) actInRoom(code, "net-chat", token, { type: "vote", yes: true }, now);
  const again = actInRoom(code, "net-chat", "ann", { type: "skip" }, now);
  assert.equal(again.stage, "playing");
  assert.equal(again.chat.length, 9);
  for (let i = 0; i < 60; i += 1) say("bob", "more", now + 20_000 + i * 3000);
  const kept = getRoom(code, "net-chat", "bob", now + 200_000).chat;
  assert.equal(kept.length, 50);
  assert.equal(kept.at(-1).id, 69);
});

test("a chat message does not restart the turn timer", () => {
  const code = openRoom("net-chat-timer", ["lea", "moe"], 1000, { visibility: "public", start: true });
  assert.equal(actInRoom(code, "net-chat-timer", "lea", { type: "chat", text: "hm" }, 11_000).turnSecondsLeft, 22);
});

test("guessing codes is limited per network, but players keep their game", () => {
  const code = openRoom("net-guess", ["ann"], 1000);
  for (let i = 0; i < 30; i += 1) {
    assert.throws(() => getRoom("AAAA", "net-guess", "eve", 1000), /No game/);
  }
  assert.throws(() => getRoom(code, "net-guess", "eve", 1000), /Too many/);
  assert.equal(getRoom(code, "net-guess", "ann", 1000).joined, true);
  assert.equal(getRoom(code, "net-guess", "eve", 62_000).joined, false);
});

test("sounds follow what changed between two views, and never repeat", () => {
  const game = setup({ hands: [["red draw2", "red 1", "red 2"], ["blue 1", "blue 2"], ["red 3", "red 4"]] });
  const seats = [0, 1, 2, -1];
  let views = seats.map((seat) => viewFor(game, seat));
  const hear = () => {
    const next = seats.map((seat) => viewFor(structuredClone(game), seat));
    const cues = next.map((view, i) => cuesFor(views[i], view));
    views = next;
    return cues;
  };
  assert.deepEqual(cuesFor(null, views[0]), ["deal", "turn"]);
  assert.deepEqual(hear(), [[], [], [], []]);

  play(game, 0, 0);
  // The player who tapped already heard the card.
  assert.deepEqual(hear(), [[], ["slap", "draw2", "turn"], ["slap", "draw2"], ["slap", "draw2"]]);
  assert.deepEqual(cuesFor(null, views[0]), [], "joining halfway is silent");

  applyAction(game, 1, { type: "draw" }, seeded(9));
  assert.deepEqual(hear(), [[], ["draw"], [], []]);
  applyAction(game, 1, { type: "draw" }, seeded(9));
  assert.deepEqual(hear(), [["draw", "draw"], ["draw"], ["draw", "draw", "turn"], ["draw", "draw"]]);

  play(game, 2, 0);
  hear();
  applyAction(game, 0, { type: "catch" }, seeded(9));
  assert.deepEqual(hear()[1], ["caught"]);
});

test("sounds for calling UNO early, winning, losing and a rematch", () => {
  const game = setup({ hands: [["red 1", "red 2"], ["blue 1", "blue 2"]] });
  const hear = (seat, act) => {
    const prev = viewFor(structuredClone(game), seat);
    act();
    return cuesFor(prev, viewFor(game, seat));
  };
  assert.deepEqual(hear(0, () => applyAction(game, 0, { type: "uno" })), [], "the caller heard it on tap");
  assert.deepEqual(hear(1, () => play(game, 0, 0)), ["slap", "uno", "turn"]);
  game.turn = 0;
  const before = [0, 1, -1].map((seat) => viewFor(structuredClone(game), seat));
  play(game, 0, 0);
  const heard = [0, 1, -1].map((seat, i) => cuesFor(before[i], viewFor(game, seat)));
  assert.deepEqual(heard, [["win"], ["slap", "lose"], ["slap", "win"]]);
  const rematch = newGame(2, DEFAULT_RULES, seeded(3), 1);
  assert.deepEqual(cuesFor(viewFor(game, 0), viewFor(rematch, 0)), ["deal"]);
});

test("sets sound card by card, and long runs and long gaps are cut short", () => {
  const ids = (name) => CARDS.flatMap((card, id) => (card.value === name ? [id] : []));
  assert.deepEqual(cardCues(ids("7").slice(0, 3)), ["slap", "slap", "slap"]);
  assert.deepEqual(cardCues(ids("wild4").slice(0, 2)), ["slap", "slap", "wild4"]);
  const game = setup({ hands: [["red 1"], ["blue 1"]], turn: 1 });
  const prev = viewFor(structuredClone(game), 0);
  game.log.push({ type: "draw", seat: 1, count: 30 });
  assert.equal(cuesFor(prev, viewFor(game, 0)).length, 12);
  for (let i = 0; i < 20; i += 1) game.log.push({ type: "pass", seat: 1 });
  assert.equal(cuesFor(prev, viewFor(game, 0)).length, 6);
});

// ─── Minigames in rooms ──────────────────────────────────────────────────────

/** A running lobby where a person is about to play a game card against the next one. */
function openDuel(network, tokens, now, { kind = "connect4", bots = 0 } = {}) {
  const code = openRoom(network, tokens, now, { start: false });
  actInRoom(code, network, tokens[0], { type: "rules", rules: { ...DEFAULT_RULES, ...GAMES_ON } }, now);
  actInRoom(code, network, tokens[0], { type: "start" }, now);
  const room = globalThis.unoStore.rooms.get(code);
  for (let i = 0; i < bots; i += 1) room.players[room.players.length - 1 - i].botElo = 1000;
  Object.assign(room.game, duel(kind, tokens.map(() => 6)));
  room.movedAt = now;
  room.timedEvents = room.game.log.length;
  room.clocks = room.game.duel.seats.map(() => 20_000);
  return { code, room, act: (token, action, at) => actInRoom(code, network, token, action, at), see: (token, at) => getRoom(code, network, token, at) };
}

test("the intro ends after ten seconds or with the last answer, and then every move adds five seconds to the clock", () => {
  const now = Date.now();
  const { room, act, see } = openDuel("duel-net", ["da", "db", "dc"], now);
  assert.equal(room.turnTimer, false);
  assert.equal(see("da", now).turnSecondsLeft, 10);
  act("da", { type: "ready", double: false }, now + 1000);
  assert.equal(see("db", now + 1000).turnSecondsLeft, 9, "an answer does not restart the clock");
  assert.throws(() => act("db", { type: "move", cell: 0 }, now + 2000), /not started/);
  let view = see("db", now + 10_000);
  assert.equal(view.game.duel.intro, false);
  assert.deepEqual([view.turnSecondsLeft, view.clocks], [20, [20, 20]]);

  let at = now + 10_000;
  view = see("db", at + 9000);
  assert.deepEqual([view.turnSecondsLeft, view.clocks], [11, [11, 20]]);
  at += 9000;
  act("db", { type: "move", cell: 0 }, at);
  assert.deepEqual(room.clocks, [16_000, 20_000], "9 seconds used, 5 earned");
  act("da", { type: "move", cell: 0 }, at + 4000);
  assert.deepEqual(room.clocks, [16_000, 21_000]);
  at += 4000;
  // Everyone stays present, but seat 1 does not move.
  const since = view.version;
  for (const token of ["da", "db", "dc"]) see(token, at + 15_500);
  assert.equal(room.game.duel.board.moves, 2);
  see("db", at + 16_000);
  assert.equal(room.game.duel.board.moves, 3);
  assert.deepEqual(room.clocks, [5000, 21_000], "out of time, so a random move and a fresh five seconds");
  assert.ok(see("da", at + 16_000).version > since);
});

test("a minigame starts as soon as everyone answered, and a duelist can leave it", () => {
  const now = Date.now();
  const { room, act } = openDuel("duel-net-2", ["ea", "eb", "ec"], now);
  act("ea", { type: "ready", double: true }, now + 1000);
  act("eb", { type: "ready", double: true }, now + 2000);
  const view = act("ec", { type: "bet", on: 0, count: 3 }, now + 3000);
  assert.equal(view.game.duel.intro, false);
  assert.equal(view.turnSecondsLeft, 20);
  act("eb", { type: "leave" }, now + 4000);
  assert.equal(room.game.duel, null);
  assert.equal(room.game.turn, 2);
});

test("bots answer, wait for the person they face, and every move of theirs is news", () => {
  const now = Date.now();
  const { room, act, see } = openDuel("duel-net-3", ["fa", "fb", "fc"], now, { bots: 2 });
  see("fa", now + 50);
  assert.ok(room.game.duel.bets[2]);
  assert.equal(room.game.duel.double[0], null);
  act("fa", { type: "ready", double: false }, now + 1000);
  assert.equal(room.game.duel.intro, false);
  const { version } = see("fa", now + 1000);
  const moved = see("fa", now + 1800);
  assert.equal(moved.game.duel.board.moves, 1);
  assert.ok(moved.version > version);
});

test("a room gives everyone their own color, for as long as they stay", () => {
  const code = openRoom("net-color", ["ca", "cb", "cc"], 1000);
  const colors = () => getRoom(code, "net-color", "ca", 1000).players.map(({ name, color }) => [name, color]);
  assert.deepEqual(colors(), [["ca", 0], ["cb", 1], ["cc", 2]]);
  actInRoom(code, "net-color", "cb", { type: "leave" }, 1000);
  actInRoom(code, "net-color", "cd", { type: "join", name: "cd" }, 1000);
  assert.deepEqual(colors(), [["ca", 0], ["cc", 2], ["cd", 1]]);
  actInRoom(code, "net-color", "ca", { type: "start" }, 1000);
  actInRoom(code, "net-color", "ce", { type: "join", name: "ce" }, 1000);
  actInRoom(code, "net-color", "ce", { type: "chat", text: "hi" }, 1000);
  assert.equal(getRoom(code, "net-color", "ca", 1000).chat[0].color, 3);
});

test("after Shuffle Hands the next turn waits for the deal", () => {
  const code = openRoom("net-shuffle", ["sa", "sb"], 1000, { visibility: "public", start: true });
  const room = globalThis.unoStore.rooms.get(code);
  Object.assign(room.game, setup({ hands: [["shuffle", "red 1"], ["blue 1"]] }));
  room.timedEvents = 0;
  const [card] = room.game.hands[0];
  actInRoom(code, "net-shuffle", "sa", { type: "play", card, color: "red" }, 5000);
  assert.equal(room.movedAt, 7000);
  actInRoom(code, "net-shuffle", "sb", { type: "draw" }, 8000);
  assert.equal(room.movedAt, 8000);
});

test("the server plays a whole minigame for the table with bots", () => {
  for (const kind of GAME_CARDS.filter(isParty)) {
    let now = Date.now();
    const { room, see, act } = openDuel(`party-${kind}`, ["pa", "pb", "pc", "pd"], now, { kind, bots: 3 });
    act("pa", { type: "ready", double: false }, now);
    assert.equal(room.game.duel.intro, false, "bots are ready as soon as everyone else is");
    assert.equal(see("pa", now).clocks.length, 4);
    for (let i = 0; room.game.duel && i < 2000; i += 1) see("pa", (now += 1000));
    assert.equal(room.game.duel, null, kind);
  }
});

test("queue games never hold game cards", () => {
  const view = joinQueue({ size: 2, ruleset: "party", token: "qg", member: account("qg") }, Date.now());
  assert.ok(GAME_CARDS.every((card) => view.rules[card] === false));
  assert.equal(view.rules.wildTen, true);
});

test("the star card uses the small board when only two players are left", () => {
  const pair = duel("star", [3, 3]);
  assert.equal(pair.duel.kind, "diamond");
  assert.deepEqual(pair.log.at(-1), { type: "duel", seat: 0, target: 1, kind: "diamond" });
  assert.equal(duel("star", [3, 3, 3]).duel.kind, "star");
  const left = setup({ hands: [["star", "red 1", "red 2"], filler(3, "blue"), filler(3, "green")], rules: GAMES_ON });
  removePlayer(left, 1, seeded(1));
  assert.equal(play(left, 0, 0, { color: "red" }), null);
  assert.equal(left.duel.kind, "diamond");
  assert.deepEqual(left.duel.seats, [2, 0]);
});

test("premoves move pieces ahead by the rules and leave the real board alone", () => {
  for (const kind of ["checkers", "chess", "diamond", "star"]) {
    const board = newBoard(kind, 2);
    const before = structuredClone(board);
    const plan = [];
    // Side 1 plans while side 0 is to move.
    for (let i = 0; i < 4; i += 1) plan.push(premoveChoices(kind, board, 1, plan)[0]);
    assert.ok(plan.every(Number.isInteger), kind);
    assert.notDeepEqual(afterPremoves(kind, board, 1, plan).cells, before.cells);
    assert.deepEqual(board, before, kind);
  }

  const board = newBoard("checkers");
  board.cells.fill(null);
  board.cells[20] = 0;
  board.cells[15] = 1;
  board.cells[35] = 1;
  const jump = packMove(20, 10);
  const after = afterPremoves("checkers", board, 0, [jump, packMove(10, 5)]).cells;
  assert.equal(after[15], null, "a jump captures");
  assert.equal(after[5], 2, "and the same piece goes on to become a king");
  const odd = afterPremoves("checkers", board, 0, [packMove(20, 8)]).cells;
  assert.deepEqual([odd[20], odd[8], odd[15]], [null, 0, 1], "a move that is not legal yet only moves the piece");
  assert.deepEqual(afterPremoves("checkers", board, 0, [packMove(35, 28)]).cells, board.cells, "only your own pieces move");
});

test("every minigame offers premoves that fit what is planned already", () => {
  for (const kind of GAME_CARDS) {
    const board = newBoard(kind, 2, seeded(5));
    assert.ok(premoveChoices(kind, board, 1, []).length > 0, kind);
    assert.ok(legalMoves(kind, board).length > 0, kind);
  }
  const connect = newBoard("connect4");
  assert.ok(premoveChoices("connect4", connect, 1, Array(5).fill(3)).includes(3));
  assert.ok(!premoveChoices("connect4", connect, 1, Array(6).fill(3)).includes(3), "a column holds six");
  const liar = newBoard("liar", 2, seeded(5));
  const bids = premoveChoices("liar", liar, 1, [liarBid(2, 3)]);
  assert.equal(Math.min(...bids.filter((bid) => bid !== LIAR_CALL)), liarBid(2, 3) + 1);
  assert.deepEqual(premoveChoices("liar", liar, 1, [LIAR_CALL]), []);
});

test("sounds of a minigame: its start, the rival's moves and its end", () => {
  const game = duel("rps", [3, 3]);
  const before = { ...viewFor(game, 1), duel: null, eventCount: 1 };
  assert.ok(cuesFor(before, viewFor(game, 1)).includes("duel"));
  endIntro(game);
  const views = [viewFor(game, 0)];
  for (const pick of RPS_LOSS) {
    move(game, pick);
    views.push(viewFor(game, 0));
  }
  assert.deepEqual(cuesFor(views[0], views[1]), ["tap"]);
  assert.deepEqual(cuesFor(views[1], views[2]), []);
  assert.deepEqual(cuesFor(views[5], views[6]), ["duelEnd", "draw", "draw"]);
});

// ─── Dealing ─────────────────────────────────────────────────────────────────

test("a new round deals lap by lap from the first player, and only once", () => {
  const game = newGame(3, { ...DEFAULT_RULES, handSize: 2 }, seeded(5), 1);
  const view = viewFor(game, 0);
  const { arrivals, fresh } = dealFor(null, view);
  assert.equal(fresh, true);
  assert.deepEqual(arrivals.map(({ seat }) => seat), [1, 2, 0, 1, 2, 0]);
  assert.deepEqual(arrivals.filter(({ seat }) => seat === 0).map(({ card }) => card), view.hand);
  assert.ok(arrivals.every(({ seat, card }) => seat === 0 || card === null));
  assert.equal(dealFor(view, view), null);
  assert.equal(dealFor({ eventCount: 9, winner: 2 }, view).fresh, true, "a rematch deals again");
});

test("Shuffle Hands deals every hand, starting after whoever played it", () => {
  const game = setup({ hands: [["shuffle", "red 1", "red 2"], ["blue 1"], ["green 1"]] });
  const before = viewFor(structuredClone(game), 0);
  play(game, 0, 0, { color: "red" });
  const { arrivals, fresh } = dealFor(before, viewFor(game, 0));
  assert.equal(fresh, false);
  assert.deepEqual(arrivals.map(({ seat }) => seat), [1, 2, 0, 1]);
});

test("a minigame deals its penalty and lost bets, but not the draws of later turns", () => {
  const game = duel("rps", [3, 3, 6, 6]);
  bet(game, 2, 0, 2);
  bet(game, 3, 1, 2);
  endIntro(game);
  const before = viewFor(structuredClone(game), 1);
  endDuel(game, 1, seeded(3), 2);
  applyAction(game, game.turn, { type: "draw" }, seeded(1));
  const view = viewFor(game, 1);
  const { arrivals } = dealFor(before, view);
  const count = (seat) => arrivals.filter((arrival) => arrival.seat === seat).length;
  assert.deepEqual([0, 1, 2, 3].map(count), [0, 2, 0, 3]);

  const party = duel("dots", [3, 3, 3]);
  endIntro(party);
  const start = viewFor(structuredClone(party), 0);
  party.duel.board.places = [0, 1, 2];
  endDuel(party, 0, seeded(3));
  assert.deepEqual(dealFor(start, viewFor(party, 0)).arrivals.map(({ seat }) => seat), [0, 2, 0].sort((a, b) => b - a));
});

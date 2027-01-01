import test from "node:test";
import assert from "node:assert/strict";
import { computeStats, parseTab } from "../lib/applications/stats.ts";

const THREE_STAGES = [
  ["Firm", "Position", "Found", "Stage 1", "Stage 2", "Stage 3", "Result", "Date Applied", "Date of Last Update"],
  ["Acme", "SWE", "Board", "", "", "", "Rejected", "2026-11-02", "2026-11-09"],
  ["Birch", "SWE", "Board", "OA 1", "Interview 1", "Final Interview", "Pending", "2026-11-10", "2026-12-21"],
  ["Cedar", "SWE", "Board", "Scam", "", "", "Withdrawal ", "", "2026-09-06"],
  ["Dune", "SWE", "Board", "", "", "", "", "2027-01-05"],
  ["", "", "", "", "", "", "Ghosted"],
];

const TWO_STAGES = [
  ["Firm", "Position", "Found", "Stage 1", "Stage 2", "Result", "Date Applied", "Date of Last Update"],
  ["Elm", "ML", "web", "Applied", "", "Rejected", "2026-11-16", "2026-12-01"],
  ["Fir", "ML", "web", "Applied", "OA", "Pending", "2026-11-04", "2026-12-26"],
  ["Gum", "ML", "web", "OA 1", "OA 2", "Ghosted", "2026-11-16", " "],
];

const apps = [...parseTab(THREE_STAGES), ...parseTab(TWO_STAGES)];

test("parseTab reads both tab layouts, trims cells and skips rows without a firm", () => {
  assert.equal(apps.length, 7);
  assert.equal(apps[1].stage3, "Final Interview");
  assert.equal(apps[2].result, "Withdrawal");
  assert.equal(apps[2].applied, "");
  assert.equal(apps[3].updated, "");
  assert.deepEqual(apps[5], {
    firm: "Fir",
    position: "ML",
    stage1: "Applied",
    stage2: "OA",
    stage3: "",
    result: "Pending",
    applied: "2026-11-04",
    updated: "2026-12-26",
  });
});

test("parseTab fails loudly when a column is missing or the tab is empty", () => {
  assert.throws(() => parseTab([["Firm", "Position"]]), /Stage 1/);
  assert.throws(() => parseTab([]), /Firm/);
});

test("computeStats follows the sheet's counting rules", () => {
  const s = computeStats(apps);
  assert.equal(s.total, 7);
  assert.equal(s.oa, 3); // OA 1 followed by OA 2 counts once
  assert.equal(s.interview, 1);
  assert.equal(s.final, 1);
  assert.equal(s.offer, 0);
  assert.equal(s.active, 3);
  assert.equal(s.ghosted, 1);
  assert.equal(s.rejected, 2);
  assert.equal(s.withdrawn, 1);
  assert.equal(s.responseRate, (4 / 7) * 100); // Elm's "Applied" rejection is left out
  assert.equal(s.interviewConversion, (1 / 3) * 100);
  assert.deepEqual(s.inProgress.map((a) => a.firm), ["Fir", "Birch"]);
});

test("monthly counts fill empty months, cross the year and set undated rows aside", () => {
  const s = computeStats(apps);
  assert.deepEqual(s.monthly, [
    { month: "2026-11", count: 5 },
    { month: "2026-12", count: 0 },
    { month: "2027-01", count: 1 },
  ]);
  assert.equal(s.undated, 1);
});

test("computeStats on no applications gives zeros, not NaN", () => {
  const s = computeStats([]);
  assert.equal(s.total, 0);
  assert.equal(s.responseRate, 0);
  assert.equal(s.interviewConversion, 0);
  assert.deepEqual(s.monthly, []);
});

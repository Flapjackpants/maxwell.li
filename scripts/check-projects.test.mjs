import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import {
  getAllProjectIds,
  getArchiveProjects,
  getPinnedProjects,
  getProjectById,
  PROJECTS,
} from "../lib/projects.ts";

test("the archive includes every project route once and starts with the homepage picks", () => {
  const archive = getArchiveProjects();
  const ids = archive.map((project) => project.id);
  const pinned = getPinnedProjects();

  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(ids.toSorted(), getAllProjectIds().toSorted());
  assert.deepEqual(archive.slice(0, pinned.length), pinned);
  for (const project of archive) {
    assert.equal(getProjectById(project.id), project);
    assert.ok(existsSync(new URL(`../public${project.imageUrl}`, import.meta.url)), project.id);
  }
});

test("Stitch follows marko on the homepage and stays out of the retro list", () => {
  const [first, stitch] = getPinnedProjects();
  assert.equal(first.id, "marko");
  assert.equal(stitch.id, "stitch");
  assert.equal(stitch.liveUrl, "https://get-stitch.vercel.app/");
  assert.equal(stitch.githubUrl, undefined);
  assert.ok(existsSync(new URL(`../public${stitch.imageUrl}`, import.meta.url)));
  assert.ok(!PROJECTS.some((project) => project.id === stitch.id));
});

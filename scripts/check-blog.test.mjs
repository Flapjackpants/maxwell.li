import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { SignJWT } from "jose";

const root = path.resolve(import.meta.dirname, "..");
const port = 3459;
const base = `http://127.0.0.1:${port}`;
const sessionSecret = "test-secret-blog";
const adminDiscordId = "111";

function databaseEnv(databasePath) {
  return {
    ...process.env,
    DATABASE_URL: `file:${databasePath}`,
    DATABASE_AUTH_TOKEN: "",
    TURSO_DATABASE_URL: "",
    TURSO_AUTH_TOKEN: "",
    SESSION_SECRET: sessionSecret,
    ADMIN_DISCORD_ID: adminDiscordId,
    NEXT_PUBLIC_APP_URL: base,
  };
}

async function withServer(databasePath, run) {
  const server = spawn(
    "node_modules/.bin/next",
    ["start", "-H", "127.0.0.1", "-p", String(port)],
    { cwd: root, env: databaseEnv(databasePath), stdio: "ignore" },
  );

  try {
    const deadline = Date.now() + 30_000;
    while (Date.now() < deadline) {
      if (server.exitCode !== null) {
        throw new Error(`next start exited with ${server.exitCode}`);
      }
      try {
        await fetch(`${base}/`);
        break;
      } catch {
        await delay(100);
      }
    }
    if (Date.now() >= deadline) {
      throw new Error(`next start did not answer on port ${port}`);
    }
    await run();
  } finally {
    if (server.exitCode === null) {
      server.kill();
      await new Promise((resolve) => server.once("exit", resolve));
    }
  }
}

async function sessionCookie(discordId, userId) {
  const token = await new SignJWT({
    userId,
    discordId,
    username: `tester-${discordId}`,
    isAdmin: false,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(new TextEncoder().encode(sessionSecret));
  return `shop_session=${token}`;
}

function request(pathname, { method = "GET", cookie, body, redirect } = {}) {
  const headers = {};
  if (cookie) headers.Cookie = cookie;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  return fetch(new URL(pathname, base), {
    method,
    headers,
    redirect,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function pageHtml(pathname, cookie) {
  const response = await request(pathname, { cookie });
  return { status: response.status, html: await response.text() };
}

test("blog write API, markdown rendering and visibility filtering", async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "blog-test-"));
  const databasePath = path.join(directory, "blog.db");

  try {
    const migration = spawnSync(process.execPath, ["scripts/migrate.mjs"], {
      cwd: root,
      env: databaseEnv(databasePath),
      encoding: "utf8",
    });
    assert.equal(migration.status, 0, migration.stderr || migration.stdout);

    const admin = await sessionCookie(adminDiscordId, 1);
    const member = await sessionCookie("222", 2);

    await withServer(databasePath, async () => {
      // 1. auth gates before body parsing
      assert.equal((await request("/api/blog", { method: "POST", body: {} })).status, 401);
      assert.equal(
        (await request("/api/blog", { method: "POST", cookie: member, body: {} })).status,
        403,
      );
      assert.equal(
        (await request("/api/blog", { method: "POST", cookie: admin, body: {} })).status,
        400,
      );

      // 2. admin creates a public post with every media kind
      const created = await request("/api/blog", {
        method: "POST",
        cookie: admin,
        body: {
          title: "Hello Squing",
          body:
            "### Section\n\nHi **bold**\n\n![pic](https://example.com/a.png)\n\n" +
            "![vid](https://example.com/v.mp4)\n\n" +
            "![yt](https://youtu.be/dQw4w9WgXcQ)\n\n<script>alert(1)</script>",
          locationLabel: "Ithaca, New York, US",
          timeZone: "America/New_York",
        },
      });
      assert.equal(created.status, 201);
      const post = (await created.json()).post;
      assert.ok(Number.isInteger(post.id));
      assert.equal(post.visibility, "public");

      // white-box: an invalid zone is stored as null and the page still renders
      const zone = await request("/api/blog", {
        method: "POST",
        cookie: admin,
        body: { title: "Zone Test", body: "tz", timeZone: "Not/AZone" },
      });
      assert.equal(zone.status, 201);
      const zonePost = (await zone.json()).post;
      assert.equal(zonePost.timeZone, null);
      const zonePage = await pageHtml(`/retro/blog/${zonePost.id}`);
      assert.equal(zonePage.status, 200);
      assert.match(zonePage.html, /[A-Z][a-z]{2} \d{1,2}, \d{4}, \d{1,2}:\d{2}\s[AP]M UTC/);

      // 3. anonymous read page renders markdown media but never raw HTML
      const anonymousPage = await pageHtml(`/retro/blog/${post.id}`);
      assert.equal(anonymousPage.status, 200);
      assert.ok(anonymousPage.html.includes("Hello Squing"));
      assert.ok(anonymousPage.html.includes("<strong>bold</strong>"));
      assert.ok(anonymousPage.html.includes("<h3>Section</h3>"));
      assert.ok(anonymousPage.html.includes("<img"));
      assert.ok(anonymousPage.html.includes("a.png"));
      assert.ok(anonymousPage.html.includes("<video"));
      assert.ok(anonymousPage.html.includes("v.mp4"));
      assert.ok(
        anonymousPage.html.includes("youtube-nocookie.com/embed/dQw4w9WgXcQ"),
      );
      assert.ok(anonymousPage.html.includes("Ithaca, New York, US"));
      assert.ok(!anonymousPage.html.includes("<script>alert(1)</script>"));
      assert.ok(!anonymousPage.html.includes("unknown time"));
      assert.match(anonymousPage.html, /\d{4}, \d{1,2}:\d{2}\s[AP]M E[SD]T/);
      assert.match(anonymousPage.html, /<p style="margin:0 0 1em;white-space:pre-line">/);

      // 4. per-post visibility
      const secret = await request("/api/blog", {
        method: "POST",
        cookie: admin,
        body: { title: "Secret Diary", body: "shh", visibility: "private" },
      });
      assert.equal(secret.status, 201);
      const gossip = await request("/api/blog", {
        method: "POST",
        cookie: admin,
        body: { title: "Guild Gossip", body: "psst", visibility: "members" },
      });
      assert.equal(gossip.status, 201);
      const secretId = (await secret.json()).post.id;
      const gossipId = (await gossip.json()).post.id;
      assert.equal(
        (
          await request("/api/blog", {
            method: "POST",
            cookie: admin,
            body: { title: "Bogus", body: "x", visibility: "bogus" },
          })
        ).status,
        400,
      );

      const anonymousList = await pageHtml("/retro");
      assert.equal(anonymousList.status, 200);
      assert.ok(anonymousList.html.includes("Hello Squing"));
      assert.ok(!anonymousList.html.includes("Guild Gossip"));
      assert.ok(!anonymousList.html.includes("Secret Diary"));
      assert.equal((await request(`/retro/blog/${gossipId}`)).status, 404);
      assert.equal((await request(`/retro/blog/${secretId}`)).status, 404);

      const memberList = await pageHtml("/retro", member);
      assert.equal(memberList.status, 200);
      assert.ok(memberList.html.includes("Guild Gossip"));
      assert.ok(!memberList.html.includes("Secret Diary"));
      assert.equal((await request(`/retro/blog/${gossipId}`, { cookie: member })).status, 200);
      assert.equal((await request(`/retro/blog/${secretId}`, { cookie: member })).status, 404);

      const adminList = await pageHtml("/retro", admin);
      assert.equal(adminList.status, 200);
      assert.ok(adminList.html.includes("Guild Gossip"));
      assert.ok(adminList.html.includes("Secret Diary"));
      assert.equal((await request(`/retro/blog/${secretId}`, { cookie: admin })).status, 200);

      // 5. no blog data leaks onto the home page
      for (const cookie of [undefined, admin]) {
        const home = await pageHtml("/", cookie);
        assert.equal(home.status, 200);
        for (const title of ["Hello Squing", "Guild Gossip", "Secret Diary"]) {
          assert.ok(!home.html.includes(title), `home page leaked ${title}`);
        }
      }

      // 6. edits keep creation time and location; auth and ids are checked first
      const patched = await request(`/api/blog/${post.id}`, {
        method: "PATCH",
        cookie: admin,
        body: { title: "Hello Squing 2", body: "edited", visibility: "public" },
      });
      assert.equal(patched.status, 200);
      const patchedPost = (await patched.json()).post;
      assert.equal(patchedPost.title, "Hello Squing 2");
      assert.equal(patchedPost.locationLabel, "Ithaca, New York, US");
      assert.equal(patchedPost.createdAt, post.createdAt);
      assert.equal(
        (
          await request(`/api/blog/${post.id}`, {
            method: "PATCH",
            cookie: member,
            body: { title: "x", body: "y", visibility: "public" },
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await request("/api/blog/999", {
            method: "PATCH",
            cookie: admin,
            body: { title: "x", body: "y", visibility: "public" },
          })
        ).status,
        404,
      );
      assert.equal(
        (
          await request("/api/blog/abc", {
            method: "PATCH",
            cookie: admin,
            body: { title: "x", body: "y", visibility: "public" },
          })
        ).status,
        404,
      );

      // 7. delete removes the post and the page
      const deleted = await request(`/api/blog/${post.id}`, {
        method: "DELETE",
        cookie: admin,
      });
      assert.equal(deleted.status, 200);
      assert.deepEqual(await deleted.json(), { ok: true });
      assert.equal((await request(`/retro/blog/${post.id}`)).status, 404);
      assert.equal(
        (await request(`/api/blog/${post.id}`, { method: "DELETE", cookie: admin })).status,
        404,
      );

      // 8. editor pages are gated and render the form for admins
      const anonymousNew = await request("/retro/blog/new", { redirect: "manual" });
      assert.ok(anonymousNew.status >= 300 && anonymousNew.status < 400);
      assert.ok(
        (anonymousNew.headers.get("location") ?? "").includes(
          "/api/auth/discord?returnTo=%2Fretro%2Fblog%2Fnew",
        ),
      );

      const memberNew = await request("/retro/blog/new", {
        cookie: member,
        redirect: "manual",
      });
      assert.ok(memberNew.status >= 300 && memberNew.status < 400);
      assert.ok(
        (memberNew.headers.get("location") ?? "").includes(
          "/shop?error=admin_required",
        ),
      );

      const adminNew = await pageHtml("/retro/blog/new", admin);
      assert.equal(adminNew.status, 200);
      assert.ok(adminNew.html.includes("<textarea"));
      assert.ok(adminNew.html.includes("members"));

      const adminEdit = await pageHtml(`/retro/blog/${zonePost.id}/edit`, admin);
      assert.equal(adminEdit.status, 200);
      assert.ok(adminEdit.html.includes("Zone Test"));
      assert.equal(
        (await request(`/retro/blog/999/edit`, { cookie: admin })).status,
        404,
      );

      const anonymousEdit = await request(`/retro/blog/${zonePost.id}/edit`, {
        redirect: "manual",
      });
      assert.ok(anonymousEdit.status >= 300 && anonymousEdit.status < 400);
      assert.ok(
        (anonymousEdit.headers.get("location") ?? "").includes(
          `/api/auth/discord?returnTo=${encodeURIComponent(`/retro/blog/${zonePost.id}/edit`)}`,
        ),
      );
    });
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

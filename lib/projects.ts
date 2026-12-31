export type Project = {
  id: string;
  title: string;
  description: string;
  /** Rich copy for `/projects/[id]` */
  detail: string;
  imageUrl: string;
  imageAlt?: string;
  /** Only show a repository link when the source is public. */
  githubUrl?: string;
  tags: readonly string[];
  /** YouTube watch / youtu.be / embed URL — rendered as an iframe on the detail page when set */
  demoYoutubeUrl?: string;
  /** Live deployment or download page */
  liveUrl?: string;
};

/** Extract a YouTube video id from common URL shapes, or null if unrecognized. */
export function getYoutubeVideoId(url: string): string | null {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, "");
    if (host === "youtu.be") {
      const id = parsed.pathname.split("/").filter(Boolean)[0];
      return id || null;
    }
    if (host === "youtube.com" || host === "m.youtube.com") {
      if (parsed.pathname === "/watch") {
        return parsed.searchParams.get("v");
      }
      const embed = parsed.pathname.match(/^\/(?:embed|shorts|live)\/([^/?#]+)/);
      return embed?.[1] ?? null;
    }
  } catch {
    return null;
  }
  return null;
}

const GH = "https://github.com/Flapjackpants";

/** Original collection rendered directly by the retro homepage. */
export const PROJECTS = [
  {
    id: "uno",
    title: "UNO",
    description:
      "Multiplayer UNO built into this site, with public lobbies, a ranked queue, house rules, and bots that fill the empty seats. Built in December 2026.",
    detail:
      "UNO runs in the browser at /uno. You can host a game for everyone, for people on your network, or behind a code, or join the ranked queue for 2 to 32 players. If the queue doesn't fill in time, bots take the empty seats. You can also play one-on-one against a bot.\n\nHosts can turn on house rules such as stacking penalties, swapping hands on a 7, and playing sets of matching cards. Special cards add +6s, +10s, hand shuffles, and color roulette. Accounts keep an ELO rating, and there's chat, spectating, a turn timer, and a rematch vote after each round.\n\nThe stronger bots see only what a player in their seat could see. They deal the hidden cards at random in ways that fit what has been played, play those games out, and pick the move that wins most often. Queue bots play at the average rating of the people in the match, so lower-rated ones search less and make more random moves.",
    imageUrl: "/uno.webp",
    imageAlt:
      "A three-player UNO game over a swirling green background: two opponents' card backs fanned out at the top, the deck and a green 8 in the middle, and a hand of three 7s, a wild, and two +4 cards at the bottom.",
    tags: ["TypeScript", "Next.js", "Framer Motion", "Monte Carlo"],
    liveUrl: "/uno",
  },
  {
    id: "ppn",
    title: "Prairie PvP Network",
    description:
      "Fabric server mods for PPN, the community Minecraft server I maintain with over 100 active users. Ported to Minecraft 26.4.1 in December 2026.",
    detail:
      "I'm the maintainer of the Prairie PvP Network (PPN), a community Minecraft server with over 100 active users. Four of its mods live in this project: Order Up, a cooking game where teams fill customer orders wave after wave; a Slenderman map with pages, generators, and exits; race checkpoints with zombie spawners; and WARDENSTORM, a giant warden boss. They run only on the server, so players join with a normal client.\n\nIn December 2026 I recovered readable source from the released 26.1.2 jars, moved all four mods to Minecraft 26.4.1, and fixed bugs that were already in the released versions. Several came from what Minecraft saves and reloads: order labels and customers left behind in an unloaded kitchen, boss helpers that outlived a restart, and spawners that made extra zombies before the saved ones had loaded.\n\nI also built a test kit that starts a real server on a copy of the PPN world. Simulated players join through the server's own player list and play through the games, then a second run checks what a restart left behind. A scripted Minecraft client can also join and take screenshots.",
    imageUrl: "/ppn.png",
    imageAlt:
      "First-person view of the Order Up kitchen in Minecraft, with grills, a blender, and a prep table under floating labels, and the text \"Wave 1 - 3 customers\" above the hotbar.",
    tags: ["Java", "Fabric API", "Mixin", "Gradle"],
  },
  {
    id: "wseed",
    title: "wSeed",
    description:
      "Browser-based 3D viewer for Minecraft Java worlds that fills in unexplored land, biomes, and structures from the world seed. Built in December 2026.",
    detail:
      "wSeed opens a Minecraft Java world folder or .zip in the browser and lets you fly around it in 3D, from a single block up to the whole world wrapped onto a globe. Saved chunks use your resource packs or the default Minecraft textures, and land nobody has explored yet is approximated from the seed. Overlays show biomes, structures, slime chunks, and which game version each chunk came from, and you can drop into a street view at ground level.\n\nI built it in December 2026. A Rust core compiled to WebAssembly parses the region files, decodes the different chunk formats, and builds the meshes in a pool of web workers. Three.js draws the result as a quadtree that adds detail as you get closer, from street level to the world border, and bends the flat, square world onto a sphere when you zoom all the way out.\n\nThe seed math comes from cubiomes, Cubitect's open-source C library, which I compiled to WebAssembly with a small wrapper. Biomes and structure positions come from it directly. Seed terrain is an estimate, with trees and ponds scattered to match the biome, so it's a preview and not a block-for-block copy of what the game would generate.",
    imageUrl: "/wSeed.png",
    imageAlt:
      "wSeed showing a 3D Minecraft landscape of forests, rivers, and beaches stretching to distant desert and snow under a night sky, with panels for the world seed, overlays, height, and zoom.",
    tags: ["TypeScript", "Rust", "WebAssembly", "Three.js"],
  },
  {
    id: "risk-governor",
    title: "Risk Governor",
    description:
      "Cornell FinTech Club, November 2026 — risk review tool for trading pods, built on the Millennium team with mentorship from Millennium Management.",
    detail:
      "Risk Governor was developed in November 2026 as part of Cornell FinTech Club, on the Millennium team, mentored by Millennium Management. It reviews a \"pod\", a small trading team with its own capital. You enter the holdings or pick a synthetic test pod, and it gathers prices, news, and the pod's value history, runs the risk models, and returns a verdict of skilled, unlucky, broken, or inconclusive. It also checks whether the pod looks like it's gaming its stop-loss rule.\n\nI worked on the risk core and on connecting the pieces. I built the models for expected drawdown and recovery time when daily returns are correlated, the chance of hitting monthly and yearly loss limits, whether a position is too large for its stop, and steady returns that hide rare large losses. I also extended the runner that combines the risk tools so one failed calculation doesn't stop the others, wrote the risk core's tests, built the end-to-end runner, and added test pods and the analyst's results to the web page.\n\nTeammates built the data retrieval and original web page, the value-at-risk and factor models, and the analyst. The analyst uses fixed rules by default and can call Gemini or Claude instead. Code checks each answer before it's shown: thin data always gives \"inconclusive\", and a verdict has to cite metrics that exist in the input.",
    imageUrl: "/riskGovernor.png",
    imageAlt:
      "Risk Governor's web page showing a synthetic test pod: a form with the pod's name, strategy, and data source on the left, and a line chart of its value on the right, with slow gains broken by sudden drops.",
    tags: ["Python", "pandas", "SciPy", "LLM", "Quant risk"],
  },
  {
    id: "rightnow-ai",
    title: "rightnow-ai",
    description:
      "Pipeline integrations I added in November 2026 to an open-source, self-hosted cold-email platform: Apollo lead sourcing, reply routing, Slack alerts, and HubSpot sync.",
    detail:
      "rightnow-ai is an open-source, self-hosted cold-email platform. You connect your own Gmail, Microsoft 365, or IMAP/SMTP mailboxes, warm them up, run multi-step campaigns, and handle replies and deals in one place. The original author built the core product: the sending engine, inbox, CRM, and most of the interface.\n\nIn November 2026 I added a set of pipeline integrations in my fork. The app can now find and enrich leads through saved Apollo searches, verify addresses with MillionVerifier, and skip customer domains and excluded regions. It picks up referrals in replies, assigns leads to reps by rotation or territory, forwards interested replies to the owner, and posts alerts to Slack, with another alert if nobody answers in time. Engaged contacts and mapped deals are pushed to HubSpot.\n\nMuch of the work was making retries safe. Apollo credits are reserved in a database transaction before the paid lookup, so a crash can lose a credit but can't go over the daily cap or pay for the same person twice. Automatic forwards are never retried, because a second attempt could send a duplicate. I tested the outside services against stubbed responses, not live accounts.",
    imageUrl: "/rightnowAi.webp",
    imageAlt:
      "rightnow-ai's Leads page, with search and filter controls above a table of sample leads showing email, company, verification status, last activity, and email provider.",
    githubUrl: `${GH}/rightnow-ai`,
    tags: ["TypeScript", "Next.js", "PostgreSQL", "Prisma", "HubSpot API"],
  },
  {
    id: "shippy",
    title: "shippy",
    description:
      "Claude Code plugin that replaces plan mode with a plan-then-build pipeline — the expensive model plans, cheaper models build and test.",
    detail:
      "shippy is a Claude Code skill built around one goal: the best code for the fewest tokens. The session model investigates read-only, settles design questions with you, and writes a staged roadmap. Small changes skip the roadmap and go straight to a short plan.\n\nEach stage's spec is written just before it's built, with code anchors from the current HEAD so it can't drift. A fresh sub-agent then writes black-box tests, the implementation, and white-box tests, verifies the stage, and makes one Conventional Commit. At the end you get a rundown and a ready-to-paste PR description; nothing is pushed.\n\nMost of an agent's cost is what it re-reads on every tool call, so I kept that small: a fresh builder per stage, quiet failures-only test output, short dispatch prompts, a Haiku verifier that keeps logs out of the main context, and the cheapest adequate model for each stage. It hasn't been benchmarked yet, so the savings are still a hypothesis.",
    imageUrl: "/shippy.png",
    githubUrl: `${GH}/shippy`,
    tags: ["Claude Code", "Sub-agents", "Markdown"],
  },
  {
    id: "discord-bridge",
    title: "Discord Bridge",
    description:
      "Fabric mod linking a Minecraft server's chat to a Discord channel — with GIFs and images inline in chat for clients running the mod.",
    detail:
      "Discord Bridge is a server-side Fabric mod that connects Minecraft chat to a Discord channel in both directions. Chat goes out through a webhook with the player's name and head avatar, along with joins, leaves, deaths, and server start/stop. Discord messages come back as colored system messages, with a hover showing the account and a clickable link to the original.\n\nIt works with vanilla clients. Clients that also run the mod complete a handshake and get rich messages instead: images and animated GIFs render inline in chat, with Tenor, Giphy, Imgur, and Klipy links supported. Media hosts are limited to an allowlist, the server never fetches media itself, and each client sets its own download and memory limits through Mod Menu.\n\nBuilt with JDA for Minecraft 26.3 on Java 25. Mass mentions are neutralized in both directions, because @everyone from inside a Minecraft server is nobody's idea of a good time.",
    imageUrl: "/discordBridge.png",
    githubUrl: `${GH}/bridge`,
    tags: ["Java", "Fabric API", "JDA", "ModMenu"],
  },
  {
    id: "marko",
    title: "marko",
    description:
      "BigRed//Hacks 2026 BigRedTrack winner — AR indoor maps built from floor plans and a single phone scan, with voice-guided wayfinding.",
    detail:
      "marko builds AR maps of indoor spaces like malls, campuses, and hospitals from floor plans and one iPhone LiDAR scan. Visitors say where they want to go, marko localizes them from the camera in about 0.4 s against a map of 7,753 posed photos, and guides them with an on-ground AR path, a Find My-style arrow, and spoken turn-by-turn directions across floors. It took the BigRedTrack prize at BigRed//Hacks 2026.\n\nI built the on-ground AR path in Swift and RealityKit — a GroundPath module that turns routes into floor-hugging geometry, with a destination ring, a green fade-in, and unit tests. On the venue side I built the React analytics dashboard (KPIs, traffic charts, floor map, and 3D scan view), set dark mode as the default with a toggle on a new Settings page, and made the ElevenLabs voice agent opt-in behind an explicit mic button.\n\nThe wider stack runs SuperPoint, LightGlue, and NetVLAD localization on rented RTX 4090s, Dijkstra routing over a 0.5 m grid, and a SwiftUI + ARKit app, built with William Sharpe, Neekon Tabatabai, and Mateo del Rio Lanse.",
    imageUrl: "/marko.png",
    githubUrl: "https://github.com/mdelriolanse/marko",
    tags: ["Swift", "RealityKit", "ARKit", "React", "ElevenLabs"],
    liveUrl: "https://trymarko.io",
    demoYoutubeUrl: "https://youtu.be/3NhzazVjEco?si=4BvsPL1h1WAg7sd1",
  },
  {
    id: "cinefile",
    title: "CineFile",
    description:
      "Fabric mod that picks cinematic camera shots from a Flashback replay and adds them to the timeline, with optional AI shot selection.",
    detail:
      "CineFile is a client-side Fabric mod for Minecraft 26.4 and 26.4.1 that turns a Flashback replay into a cinematic without hand-placing every shot. Click Auto Create in the replay editor, set a budget, and clips appear on the timeline as they pass its checks. You choose the clip length, total duration, and camera style, or let it pick a style automatically.\n\nEach camera path is checked in the replay world at that moment. CineFile drops shots that pass through blocks, lose sight of the player, or run across a teleport. It tries several candidates per clip, using heuristics alone or an OpenAI-compatible model (DeepSeek by default) with a spending limit for each run. Existing tracks are kept, and each clip can be undone on its own.\n\nIt also adds true cuts to Flashback, which skip part of a replay along with its sounds. Everything is configured through Mod Menu.",
    imageUrl: "/cinefile.png",
    imageAlt: "CineFile in Flashback's Minecraft replay editor: Auto Create, Cut, and Delete All in the menu bar, a player walking under cherry trees at sunset, and generated camera keyframes and cuts on the timeline.",
    githubUrl: `${GH}/CineFile`,
    tags: ["Java", "Fabric API", "Flashback", "ModMenu", "DeepSeek"],
  },
  {
    id: "mavuno",
    title: "Mavuno",
    description:
      "Hack4Impact Cornell — mobile and web platform for Mavuno, built on a shared Express backend and Supabase Postgres.",
    detail:
      "Mavuno is a Hack4Impact Cornell project: a monorepo with an Expo (React Native) mobile app, a React web app, a shared Node/Express backend, and a Supabase Postgres database, tied together by a shared package of Zod schemas, generated database types, and a typed API client.\n\nI built the education catalog backend end to end — SQL migrations, Zod schemas, CRUD routes, and admin-only publishing gated on profile roles and active-user checks. Media is published to the Internet Archive through an upload library, a smoke-test script, and docs I wrote. I also hardened the write paths with URL and environment validation and database-level SQL tests alongside backend unit tests.\n\nThe work is TypeScript throughout, shipped in an Agile team with PR review and CI formatting and type checks.",
    imageUrl: "/mavuno.png",
    githubUrl: "https://github.com/cornellh4i/mavuno",
    tags: ["TypeScript", "Express", "Supabase", "PostgreSQL", "Zod"],
  },
  {
    id: "anabels-grocery",
    title: "Anabel's Grocery",
    description:
      "Hack4Impact Cornell — volunteer management system for a student-run nonprofit grocery store.",
    detail:
      "Anabel's Grocery is a nonprofit grocery store that brings fresh, affordable produce to Cornell students and promotes education on food, justice, and sustainability.\n\nThis Hack4Impact Cornell project gives it a volunteer management system: volunteers sign up for, track, and swap shifts, and admins manage schedules and attendance.\n\nIt's built with Next.js, React, Express, Prisma on PostgreSQL, and Firebase authentication.",
    imageUrl: "/anabels.png",
    githubUrl: "https://github.com/cornellh4i/anabels-grocery",
    tags: ["TypeScript", "Next.js", "Prisma", "Firebase"],
  },
  {
    id: "carpetbomber",
    title: "CarpetBomber",
    description:
      "Terminal app that schedules git pushes and commits for later, with a macOS background daemon that catches up after sleep.",
    detail:
      "CarpetBomber queues git pushes and staged commits to run at a chosen time. A Textual TUI manages the queue, and a macOS LaunchAgent daemon runs due jobs in the background, catching up after sleep or reboot and uninstalling itself when the queue is empty.\n\nI added a vim-like editor for the add, edit, and settings screens, SSH passphrase support, stash-and-commit scheduling, and a `this` shortcut that fills in the current path. Commit jobs are dropped if HEAD has moved, and jobs that land on the same minute are spaced out by a configurable interval.\n\nIt installs with a one-line curl script that sets up a venv and links the CarpetBomber and carpetbomber-daemon commands, and it's covered by a pytest suite.",
    imageUrl: "/carpetbomber.png",
    githubUrl: `${GH}/CarpetBomber`,
    tags: ["Python", "Textual", "launchd", "Git"],
  },
  {
    id: "captain",
    title: "Captain",
    description:
      "Lightweight AI-driven DaVinci Resolve plugin — local Whisper transcription, text-edit cuts, and apply back to the timeline on Free or Studio.",
    detail:
      "Captain turns a Resolve clip into a word-level transcript so you can delete, reorder, and auto-trim like editing a document, then apply those cuts back into DaVinci Resolve — replace in place, ripple, or a new timeline.\n\nTranscription runs entirely offline with faster-whisper, so footage never leaves your machine. A Lua bridge owns the live Resolve API while a PySide6 UI handles the transcript editor, silence markers, retake detection, and optional script compare against imported .txt / .fountain / .srt / .vtt.\n\nI built the install path for macOS (venv + FFmpeg + Whisper model), the file-based JSON-RPC bridge between Lua and Python, and the keep-range assembly that maps edited words into timeline ops.",
    imageUrl: "/captain.png",
    githubUrl: `${GH}/Captain`,
    tags: ["Python", "Lua", "PySide6", "Whisper", "FFmpeg"],
  },
  {
    id: "majorscout",
    title: "MajorScout",
    description:
      "College major matching site — a categorized quiz maps you to ~2,000 programs across 25 top U.S. universities with real acceptance rates.",
    detail:
      "MajorScout helps prospective students find a tailor-fit college program. A short quiz covers extracurriculars and stats, interests, personality, and preferences, then ranks programs drawn from about two thousand offerings across twenty-five universities.\n\nMatching builds a student vector from quiz answers (including SAT/ACT) and scores programs by cosine similarity blended with selectivity and campus preference fit, capped at two programs per school. Free users see ranks #2–#8; premium unlocks AI follow-ups, rank #1 and #9+, and per-school essay guidance via OpenAI.\n\nThe stack is Flask + SQLAlchemy (SQLite) and pandas on the backend, React + Tailwind via Vite on the frontend, with Google OAuth and Stripe subscriptions for auth and billing.",
    imageUrl: "/majorScout.png",
    githubUrl: `${GH}/majorScout`,
    tags: ["Python", "Flask", "React", "Stripe", "OpenAI"],
  },
  {
    id: "susping",
    title: "SusPing",
    description:
      "[sp]1itKGeejJItN4GCGae1vb7D5Kol_pOvSpLiXWZXVzqHHirQ4bR4mhBBWGH90bFPkAM8STp90JSDEgg",
    detail:
      "We reject the light at the tunnel's apex. We reject the lust of capital. We reject the pride of the stars. \n\nWe fight to the last man.",
    imageUrl: "/susPing.png",
    githubUrl: `${GH}/susPing`,
    tags: ["Java", "Fabric API", "Memetic Warfare", "Shendigladon", "Eidpan Death"]
  },
  {
    id: "umazing",
    title: "umazing",
    description:
      "In-site Minecraft SMP shop for the Prairie community — Discord auth, cart/checkout, Litematica imports, good deals, and good times 😎",
    detail:
      "umazing is the shopping experience built into this site for the Prairie SMP: browse listings, add to cart with chest/stack/item quantities, check out, and track orders — or walk to Susland Plaza (-266, 92, -288) for the brick-and-mortar version.\n\nPlayers sign in with Discord (guild membership required). Admins manage listings, crafting suggestions from recipe data, and order status with Discord DM notifications. Litematica material lists can be imported to fill the cart from a schematic export.\n\nBuilt with Next.js, TypeScript, Discord OAuth, and Drizzle. Visit the live shop at /shop. Hothlica please lmk when you send in the test order. I've been here for years.",
    imageUrl: "/umazing.png",
    githubUrl: `${GH}/maxwell.li`,
    tags: ["TypeScript", "Next.js", "Discord OAuth", "Drizzle"],
    liveUrl: "/shop",
  },
  {
    id: "hvtp",
    title: "Hudson Valley Textile Project",
    description:
      "Hack4Impact Cornell — software for HVTP / NEFX, a nonprofit building a sustainable Northeast fiber supply chain.",
    detail:
      "The Hudson Valley Textile Project is a nonprofit strengthening the regional fiber economy; through Northeast Fiber Exchange (NEFX) it connects farmers and consumers around wool and related inventory. I work on the platform as a developer with Hack4Impact Cornell.\n\nMy contributions include multi-field inventory sorting (shear date, updated date, quantity, grade, wool type) for admin and public inventory tables, a dashboard chart PNG export utility, and sales-history surfaces for individual items.\n\nDay to day that means TypeScript and React in an Agile team shipping tools the nonprofit can actually run warehouse and marketplace operations with.",
    imageUrl: "/hvtp.png",
    githubUrl: "https://github.com/cornellh4i/HVTP",
    tags: ["TypeScript", "React", "Firebase", "Rest APIs"],
  },
  {
    id: "stacksquing",
    title: "stackSquing",
    description:
      "Fabric mod that opens your Litematica material list as an in-game book, with groups, supergroups, and partial fulfillment.",
    detail:
      "stackSquing is a material list tracker for Minecraft builders who live in Litematica exports. Open a material_list_*.txt (or a folder and pick the newest), view missing, available, or still-needed counts in raw or chest/stack/item format, organize items into filter-based groups and supergroups, and mark lines fulfilled — in full or by partial amounts like 2s+3 — saved back to the file.\n\nThe client-side Fabric mod for Minecraft 26.4 and 26.4.1 opens the list as a book and quill on a hotkey, and can sit beside chests, your inventory, crafting tables, and furnaces while you gather, with settings through Mod Menu.\n\nI wrote it because having an accounting calculator on the desk shouldn't be a requirement to play fucking Minecraft, and I wanted something fast that stays inside the game.",
    imageUrl: "/stackSquing.png",
    imageAlt:
      "stackSquing's material list book open beside a chest in Minecraft, with items grouped under Spruce, Stone, and Lighting and gathered ones struck through",
    githubUrl: `${GH}/stackSquing`,
    tags: ["Java", "Fabric API", "ModMenu"],
  },
  {
    id: "butterfly",
    title: "ButterFly",
    description:
      "Litematica animation mod that turns each subregion of a schematic into a frame and loops it as a moving build in your world.",
    detail:
      "ButterFly is a client-side Fabric mod for Minecraft 26.3 and 26.4.x that adds an Add Animation mode to Litematica. Save each frame as a subregion of one schematic, preview the loop as a ghost, and place it with the same hotkey as a normal paste.\n\nEach animation has its own speed from 1 to 120 FPS, frame stepping, position, rotation, and visibility. Only the rendered terrain changes: real blocks, collisions, and the server stay untouched. It can also hide the real blocks behind a frame and estimate the light that would reach the space they leave. It works with Sodium and Iris.",
    imageUrl: "/butterfly.gif",
    imageAlt: "A giant monarch butterfly built from Minecraft blocks flapping its wings above a layer of clouds.",
    tags: ["Java", "Fabric API", "Litematica", "MaLiLib"],
  },
  {
    id: "enchantping",
    title: "enchantPing",
    description:
      "Minecraft Fabric client mod — configurable XP-level ping plus enchanting-table hover previews.",
    detail:
      "enchantPing is a client-side Fabric mod for Minecraft 26.1+ that plays a configurable sound when you hit a target XP level.\n\nConfiguration goes through Cloth Config with a Mod Menu entry. The implementation uses client mixins against the modern loader stack (Fabric API, Java 25 toolchain).\n\nSmall quality-of-life, shipped so Susland could grind enchants to #FREESOLON.",
    imageUrl: "/enchantPing.png",
    githubUrl: `${GH}/enchantPing`,
    tags: ["Java", "Fabric API", "Cloth Config", "ModMenu"],
  },
  {
    id: "historical-textures",
    title: "Historical Textures",
    description:
      "Fabric mod that lets you pick historical textures and sounds per block, item, entity, and sound event.",
    detail:
      "Historical Textures indexes assets documented on minecraft.wiki and bundles them so you can restore older looks and sounds without hunting packs by hand. In Mod Menu you pick a target, choose a historical variant, and Apply & Reload writes a dynamic overlay resource pack.\n\nA build-time wiki-indexer crawls MediaWiki pages and downloads catalog assets into the mod JAR. At runtime HistoricalCatalog, ModConfig, and OverlayPackManager keep selections offline-safe after the first build.\n\nTargeted at Minecraft 26.4 and 26.4.1 with Fabric Loader and Fabric API.",
    imageUrl: "/historicalTextures.png",
    imageAlt: "One Minecraft manor at sunset, cut into four slices that show its textures in Alpha 1.1.2, Beta 1.7.3, 1.13.2 and 26.4.",
    githubUrl: `${GH}/Historical-Textures`,
    tags: ["Java", "Fabric API", "ModMenu"],
  },
  {
    id: "prairiemap",
    title: "PrairieMap",
    description:
      "Mapping video creation tool — import map frames, draw territories, document events, and compile timelapse video.",
    detail:
      "PrairieMap is a chronological map tool. Import a folder of map images, draw faction territories on a Konva canvas, add labels and per-frame intel, then play back or export a timelapse.\n\nThe frontend is React 19, Vite, TypeScript, and Tailwind; the backend is FastAPI with Shapely for polygon overlap transfer and ffmpeg for MP4 compile. Map image bytes stay in the browser via the folder picker; project JSON and geometry mutations go through the API.\n\nFeatures include a three-panel timeline/canvas/intel layout, duplicate and reorder frames, markdown notes, faction stats, and JSON import/export — so war history becomes a shareable video instead of a paragraph.",
    imageUrl: "/prairieMap.png",
    githubUrl: `${GH}/prairieMap`,
    tags: ["TypeScript", "React", "FastAPI", "Konva", "Shapely"],
    demoYoutubeUrl: "https://youtu.be/n1pv22zrlVo",
  },
  {
    id: "enclosecamel",
    title: "Enclose Camel",
    description:
      "CS 3110 final project — puzzle game inspired by enclose.horse: trap a camel in the largest area you can with a limited wall budget.",
    detail:
      "Enclose Camel is a grid puzzle I built with a five-person team for Cornell CS 3110 (Spring). Inspired by enclose.horse, you place walls around a roaming camel and try to enclose the largest reachable territory — every free tile inside the enclosure scores a point, under a tight wall budget.\n\nLevels are text-loaded boards with water hazards, score pickups (cherries, golden apples), bees that dock points, portals, lava buckets that grant bonus walls, and mouse/cheese puzzles. The core engine is pure OCaml (model, parser, terminal render); a Raylib frontend drives home, level select, in-game, and credits scenes.\n\nI contributed across the OCaml game logic and tooling alongside Ben Han, Daniel Lee, Caleb Helsel, and Jiayi Bai. Run with dune exec gui/frontend.exe after installing Raylib and ANSITerminal via opam.",
    imageUrl: "/encloseCamel.png",
    githubUrl: "https://github.coecis.cornell.edu/dl2276/EncloseCamel",
    tags: ["OCaml", "Raylib", "Dune", "ANSITerminal"],
    demoYoutubeUrl: "https://youtu.be/yv8rTLFoT6Y?si=P6qJxtUUJweCJ7X4",
  },
  {
    id: "image2banners",
    title: "Image2Banners",
    description:
      "Contributed to this project by adding Mac support and improving the UI. This app takes images and converts them into complex banners, And shows crafting steps for each banner, or saves as NBT to build using a structure block. You can also save them as JSON file, so you don't have to regenerate complex banners from the image each time.",
    detail:
      "Contributed to this project by adding Mac support and improving the UI. This app takes images and converts them into complex banners, And shows crafting steps for each banner, or saves as NBT to build using a structure block. You can also save them as JSON file, so you don't have to regenerate complex banners from the image each time. Uses scikit-learn for matching the best banner to each subsection of the image and Electron for the desktop app. I changed the UI to be more consistent with the rest of the app and removed windows-exclusive features to make the app compatible with Mac. I also added more robust concurrency and some quality of life improvements.",
    imageUrl: "/image2banners.png",
    githubUrl: "https://github.com/Flapjackpants/Image2Banners-Mac-Edition",
    tags: ["Python", "scikit-learn", "Electron", "Shell"],
  },
  {
    id: "asciiify",
    title: "ASCIIify",
    description:
      "ASCIIify is a tool that converts videos to ASCII art. It can be used as a CLI or integrated into DaVinci Resolve through OpenFX.",
    detail:
      "ASCIIify is a tool that converts videos to ASCII art. It uses FFMPEG to convert the video to a series of images, and then uses a custom algorithm to convert the images to ASCII art. It is written in C++ for efficient memory management and concurrency and uses FFMPEG for video processing. It can be used as a CLI or integrated into DaVinci Resolve through OpenFX.",
    imageUrl: "/asciiify.png",
    githubUrl: "https://github.com/Flapjackpants/ASCIIify",
    tags: ["C++", "FFMPEG", "CMake", "Shell", "OpenCV"],
    demoYoutubeUrl: "https://youtu.be/-28ysRzY3lc?si=eVkLyBYAxTIc7xui",
  },
  {
    id: "burger-ai",
    title: "Burger.AI",
    description:
      "Finalist at the 2026 Cornell AI NYC Hackathon — automated pipeline to stress-test agentic financial AI against OWASP-style expectations.",
    detail:
      "Burger.AI was a Cornell AI NYC Hackathon (February 2026) project that became a finalist. The system implements an automated pipeline for testing agentic financial AI: models that plan and call tools in a loop rather than returning a single reply.\n\nA central idea was bridging the intent–action gap with explicit guardrails. I used pre-tool and post-tool hooks to validate JSON payloads, redact PII before it left controlled paths, and keep tool use aligned with policy.\n\nAgainst that harness, baseline pass rates of 36% (Claude Sonnet 4.6) and 59% (GPT-4o-mini) improved to about 98% when measured against the OWASP-oriented criteria we targeted — a concrete signal that structure around tool calls matters as much as model choice.",
    imageUrl: "/anthropic_post.png",
    githubUrl: "https://github.com/Flapjackpants/Burger.AI",
    tags: ["Python", "React", "OpenAI API", "Anthropic API", "Shell"],
  },
  {
    id: "medexplain",
    title: "MedExplain",
    description:
      "Hack4Impact Cornell — led backend and UI overhaul for a nonprofit platform that delivers free, accessible medical information.",
    detail:
      "MedExplain is a nonprofit-facing product: a platform for delivering free, accessible medical information to people who need it in plain language. I work on it as a software developer with Hack4Impact Cornell (November 2025–present).\n\nOn the frontend, I rebuilt major surfaces in React and TypeScript with mobile layouts and accessibility in mind — high contrast, predictable focus, and flows that still work on small screens.\n\nDay to day that has meant an Agile rhythm: design sprints, code review, and turning stakeholder constraints from the nonprofit into shippable software.",
    imageUrl: "/medexplain.png",
    githubUrl: "https://github.com/MedExplain/MedExplainWeb",
    tags: ["TypeScript", "React", "REST APIs", "Accessibility"],
  },
  {
    id: "critterland",
    title: "Critterland",
    description:
      "A game simulating critter habitats and critter evolution. Made as a final project for CS 2112 at Cornell.",
    detail:
      "Critter World is a simulation game in which programmable critters move, eat, reproduce, and mutate in a shared world. You define their behavior; the world runs step by step while evolutionary pressure emerges from competition for energy, survival, and offspring. Over time, populations can diverge as mutations stack and successful strategies spread.",
    imageUrl: "/critterland.png",
    githubUrl: "https://github.com/Flapjackpants/CritterLand",
    tags: ["Java", "JavaFX", "Gradle", "Maven"],
  },
  {
    id: "debately",
    title: "Debately",
    description:
      "Claude Builder's Club Hackathon 2025 — structured, fact-based debate with Claude summaries, source checks, and Tavily-backed verification.",
    detail:
      "Debately was built for the Claude Builder's Club Hackathon in November 2025. The goal was to let people contribute to structured, fact-based debates instead of unstructured argument threads.\n\nClaude ingests claims and counter-claims, then produces summaries, flags where sources disagree, surfaces consensus when it exists, and highlights direct rebuttals.\n\nFactual claims are not taken on trust: a Tavily-powered web layer fetches and normalizes sources, and Claude synthesizes what those sources actually support. SQLite holds session and debate state so the experience stays fast and cheap to host.",
    imageUrl: "/debately.webp",
    githubUrl: "https://github.com/mdelriolanse/Debately",
    tags: ["TypeScript", "React", "Claude API", "SQLite", "Tavily API"],
  },
  {
    id: "ka-ching",
    title: "Ka-Ching!",
    description:
      "BigRed//Hacks 2025 — gamify Google Calendar into a tycoon experience with Flask, MongoDB, and Gemini.",
    detail:
      "Ka-Ching! was my September 2025 project for BigRed//Hacks: a playful take on productivity where your real Google Calendar becomes the economy of a lightweight tycoon game.\n\nEvents are scored by inferred difficulty — sentiment and heuristics over titles and descriptions — and those scores map to different XP rewards so a brutal week actually levels you up in-game.\n\nThe stack split cleanly: TypeScript and React on the client, Flask services behind the scenes for persistence, game rules, and the OAuth calendar bridge, with MongoDB as the document store and Google's Gemini API for the NLP-heavy scoring path.",
    imageUrl: "/kaching.png",
    githubUrl: "https://github.com/mdelriolanse/ka-ching",
    tags: ["TypeScript", "React", "Flask", "Google Gemini API", "MongoDB"],
  },
  {
    id: "hypathiabot",
    title: "HypathiaBot",
    description:
      "Modular Discord moderation bot using NLTK sentiment plus OpenAI, deployed on three servers (100+ users, 800+ messages/week).",
    detail:
      "HypathiaBot is a modular Python Discord bot I shipped between May and July 2025 to help communities moderate themselves without burning out human mods.\n\nThe architecture is deliberately pluggable: Redis caches hot paths, Docker packages predictable deploys, and discord.py handles the gateway and slash-command surface.\n\nModeration blends classical NLP with models: NLTK does fast sentiment and lexical signals, while the OpenAI API handles edge cases that need richer judgment. At peak it ran in three servers covering more than a hundred active users and north of eight hundred messages per week.",
    imageUrl: "/hypathiabot.png",
    githubUrl: "https://github.com/Flapjackpants/HypathiaBot",
    tags: ["Python", "NLTK", "OpenAI", "Redis", "Docker", "discord.py"],
  },
  {
    id: "daylite",
    title: "Daylite",
    description:
      "Minecraft Fabric mod that rewrites the lighting engine for dynamic brightness — 175+ downloads on Modrinth.",
    detail:
      "Daylite (May–July 2025) is a client-side Fabric mod that replaces slices of Minecraft's lighting engine so brightness can respond to in-game state instead of staying clamped to vanilla gamma rules.\n\nThe implementation stays careful about frame time: hot paths avoid allocations and unnecessary chunk redraws, and ModMenu exposes toggles for pack makers who want predictable defaults.\n\nThe build is published on Modrinth and has passed 175 downloads — small by AAA standards, but a nice signal that other players wanted the same quality-of-life tweak.",
    imageUrl: "/daylite.gif",
    githubUrl: "https://github.com/Flapjackpants/Daylite",
    tags: ["Java", "Fabric API", "ModMenu API"],
    liveUrl: "https://modrinth.com/mod/daylite",
  },
  {
    id: "independent-research",
    title: "Independent research — DDoS amplification",
    description:
      "May–July 2024 analysis of CIC-DDoS2019: supervised ML for amplification traffic at 99%+ accuracy, Vaex plots over 5M rows.",
    detail:
      "During the summer of 2024 I ran an independent research project on the CIC-DDoS2019 capture, focused specifically on DDoS amplification traffic — the kind of reflection-heavy floods that show up in misconfigured UDP services.\n\nI trained a supervised classifier in scikit-learn with careful train/validation splits so metrics reflected generalization, not leakage across time windows. The final model cleared 99% accuracy on the held-out slices I reserved.\n\nExploratory work at five-million-row scale used Vaex for lazy, out-of-core aggregates and Matplotlib for the figures that convinced me which features actually separated amplification from benign bursts. Java handled some of the heavier preprocessing glue where the Python scientific stack was awkward.",
    imageUrl: "/ddos.png",
    githubUrl: GH,
    tags: ["Python", "scikit-learn", "pandas", "NumPy", "Vaex", "Matplotlib"],
  },
] as const satisfies readonly Project[];

const portfolioProjects = [
  {
    id: "stitch",
    title: "Stitch",
    description:
      "Stitch lets IT record a task once, then guides employees through it on their own Macs by highlighting each button as they go.",
    detail:
      "We built Stitch at the Local AI Hackathon to walk people through tasks like enrolling a work Mac in device management. Before clicking Install, you can ask Stitch whether IT will be able to read your files. It answers using your company’s docs and links to the relevant policy.\n\nI built the lesson recorder. Someone on the IT team clicks through a task once, and the recorder uses the macOS Accessibility API to save each control’s label and role. That lets Stitch find the same button on another Mac, even if the window has moved.\n\nI also built the first version of Stitch HQ, where IT can publish a rollout and see who’s finished it. I used Git to sync lessons and progress reports between HQ and the Macs running Stitch.",
    imageUrl: "/stitch.png",
    imageAlt: "Stitch highlights Install in System Settings and explains what IT can see after enrollment.",
    liveUrl: "https://get-stitch.vercel.app/",
    tags: ["Swift", "SwiftUI", "macOS Accessibility", "Git"],
  },
  ...PROJECTS,
] as const satisfies readonly Project[];

export type ProjectId = (typeof portfolioProjects)[number]["id"];

export const PINNED_PROJECT_IDS = [
  "marko",
  "stitch",
  "mavuno",
  "hvtp",
  "medexplain",
  "majorscout",
  "captain",
  "burger-ai",
  "prairiemap",
  "independent-research",
] as const satisfies readonly ProjectId[];

export function getProjectById(id: string): Project | undefined {
  return portfolioProjects.find((p) => p.id === id);
}

export function getAllProjectIds(): string[] {
  return portfolioProjects.map((p) => p.id);
}

export function isProjectPinned(id: string): boolean {
  return (PINNED_PROJECT_IDS as readonly string[]).includes(id);
}

export function getPinnedProjects(): Project[] {
  return PINNED_PROJECT_IDS.map((id) => getProjectById(id)!);
}

/** Pinned first (pin order), then unpinned in chronological order. */
export function getArchiveProjects(): Project[] {
  const unpinned = portfolioProjects.filter((p) => !isProjectPinned(p.id));
  return [...getPinnedProjects(), ...unpinned];
}

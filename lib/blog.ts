import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { getAdminSession } from "@/lib/auth/require-user";
import { db } from "@/lib/db";
import { blogPosts } from "@/lib/db/schema";
import { getYoutubeVideoId } from "@/lib/projects";

export type BlogPost = typeof blogPosts.$inferSelect;

export const BLOG_VISIBILITIES = ["public", "members", "private"] as const;
export type BlogVisibility = (typeof BLOG_VISIBILITIES)[number];

export type BlogViewer = "anonymous" | "member" | "admin";

/** Admin first (env or DB), then any Discord session, then anonymous. */
export async function getBlogViewer(): Promise<BlogViewer> {
  if (await getAdminSession()) return "admin";
  if (await getSession()) return "member";
  return "anonymous";
}

/** Visibility levels a viewer is allowed to read. */
export function visibleTo(viewer: BlogViewer): BlogVisibility[] {
  if (viewer === "admin") return [...BLOG_VISIBILITIES];
  if (viewer === "member") return ["public", "members"];
  return ["public"];
}

export async function listBlogPosts(viewer: BlogViewer): Promise<BlogPost[]> {
  return db
    .select()
    .from(blogPosts)
    .where(inArray(blogPosts.visibility, visibleTo(viewer)))
    .orderBy(desc(blogPosts.createdAt), desc(blogPosts.id));
}

export async function getBlogPost(
  id: number,
  viewer: BlogViewer,
): Promise<BlogPost | null> {
  const rows = await db
    .select()
    .from(blogPosts)
    .where(
      and(
        eq(blogPosts.id, id),
        inArray(blogPosts.visibility, visibleTo(viewer)),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

function isValidTimeZone(timeZone: string | null | undefined): timeZone is string {
  if (!timeZone) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

function normalizeTimeZone(timeZone: string | null | undefined): string | null {
  return isValidTimeZone(timeZone) ? timeZone : null;
}

export async function createBlogPost(
  input: BlogCreateInput,
): Promise<BlogPost> {
  const inserted = await db
    .insert(blogPosts)
    .values({
      title: input.title,
      body: input.body,
      visibility: input.visibility,
      locationLabel: input.locationLabel?.trim() || null,
      timeZone: normalizeTimeZone(input.timeZone),
      updatedAt: new Date(),
    })
    .returning();
  return inserted[0]!;
}

/** Edits never touch createdAt, locationLabel or timeZone. */
export async function updateBlogPost(
  id: number,
  input: BlogUpdateInput,
): Promise<BlogPost | null> {
  const updated = await db
    .update(blogPosts)
    .set({
      title: input.title,
      body: input.body,
      visibility: input.visibility,
      updatedAt: new Date(),
    })
    .where(eq(blogPosts.id, id))
    .returning();
  return updated[0] ?? null;
}

export async function deleteBlogPost(id: number): Promise<boolean> {
  const deleted = await db
    .delete(blogPosts)
    .where(eq(blogPosts.id, id))
    .returning({ id: blogPosts.id });
  return deleted.length > 0;
}

export const blogCreateSchema = z.object({
  title: z.string().trim().min(1).max(200),
  body: z.string().min(1).max(100000),
  visibility: z.enum(BLOG_VISIBILITIES).default("public"),
  locationLabel: z.string().trim().max(200).nullable().optional(),
  timeZone: z.string().max(64).nullable().optional(),
});

export const blogUpdateSchema = z.object({
  title: z.string().trim().min(1).max(200),
  body: z.string().min(1).max(100000),
  visibility: z.enum(BLOG_VISIBILITIES),
});

export type BlogCreateInput = z.infer<typeof blogCreateSchema>;
export type BlogUpdateInput = z.infer<typeof blogUpdateSchema>;

/** en-US medium date + short time + zone abbreviation; invalid zone falls back to UTC. */
export function formatBlogTimestamp(date: Date, timeZone: string | null): string {
  // Explicit fields: Intl throws "Invalid option" if timeZoneName is mixed with dateStyle/timeStyle.
  const options: Intl.DateTimeFormatOptions = {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  };

  for (const zone of [timeZone, "UTC"]) {
    if (!isValidTimeZone(zone)) continue;
    try {
      return new Intl.DateTimeFormat("en-US", {
        ...options,
        timeZone: zone,
      }).format(date);
    } catch {
      // Try the next zone, then give up below.
    }
  }

  return "unknown time";
}

export type BlogMedia =
  | { kind: "youtube"; id: string }
  | { kind: "video" }
  | { kind: "image" };

const VIDEO_PATH = /\.(mp4|webm|mov|ogv)$/;

/** Classify a pasted media URL: YouTube, direct video file, or image. */
export function classifyMediaUrl(url: string): BlogMedia {
  const youtubeId = getYoutubeVideoId(url);
  if (youtubeId) return { kind: "youtube", id: youtubeId };

  let pathname = url;
  try {
    pathname = new URL(url).pathname;
  } catch {
    // Bare paths and relative URLs keep their raw value.
  }

  return VIDEO_PATH.test(pathname.toLowerCase())
    ? { kind: "video" }
    : { kind: "image" };
}

/** Positive integer id or null — rejects "abc", "0", "-1", "1.5" and empty. */
export function parseBlogId(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

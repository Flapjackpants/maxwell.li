import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-user";
import { blogCreateSchema, createBlogPost } from "@/lib/blog";

export async function POST(request: Request) {
  const { error } = await requireAdmin();
  if (error) return error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = blogCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid post" },
      { status: 400 },
    );
  }

  const post = await createBlogPost(parsed.data);
  return NextResponse.json({ post }, { status: 201 });
}

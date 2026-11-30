import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-user";
import {
  blogUpdateSchema,
  deleteBlogPost,
  parseBlogId,
  updateBlogPost,
} from "@/lib/blog";

const NOT_FOUND = { error: "Not found" };

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { error } = await requireAdmin();
  if (error) return error;

  const { id } = await params;
  const postId = parseBlogId(id);
  if (postId === null) {
    return NextResponse.json(NOT_FOUND, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = blogUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid post" },
      { status: 400 },
    );
  }

  const post = await updateBlogPost(postId, parsed.data);
  if (!post) {
    return NextResponse.json(NOT_FOUND, { status: 404 });
  }

  return NextResponse.json({ post });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { error } = await requireAdmin();
  if (error) return error;

  const { id } = await params;
  const postId = parseBlogId(id);
  if (postId === null) {
    return NextResponse.json(NOT_FOUND, { status: 404 });
  }

  const deleted = await deleteBlogPost(postId);
  if (!deleted) {
    return NextResponse.json(NOT_FOUND, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}

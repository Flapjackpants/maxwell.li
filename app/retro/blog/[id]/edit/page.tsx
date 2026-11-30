import { notFound, redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth/require-user";
import {
  BLOG_VISIBILITIES,
  getBlogPost,
  parseBlogId,
  type BlogVisibility,
} from "@/lib/blog";
import { retroHeadingStyle, retroPageStyle } from "@/lib/retro-theme";
import { BlogEditor } from "../../BlogEditor";

type Props = { params: Promise<{ id: string }> };

/** The column is plain text; only known values reach the editor. */
function asVisibility(value: string): BlogVisibility {
  return BLOG_VISIBILITIES.includes(value as BlogVisibility)
    ? (value as BlogVisibility)
    : "public";
}

export default async function EditBlogPostPage({ params }: Props) {
  const { id: rawId } = await params;

  const session = await getAdminSession();
  if (!session) {
    redirect(
      `/api/auth/discord?returnTo=${encodeURIComponent(
        `/retro/blog/${rawId}/edit`,
      )}`,
    );
  }

  const id = parseBlogId(rawId);
  if (id === null) notFound();

  const post = await getBlogPost(id, "admin");
  if (!post) notFound();

  return (
    <div style={retroPageStyle}>
      <h1 style={{ ...retroHeadingStyle, textAlign: "center" }}>
        :: EDIT BLOG POST ::
      </h1>
      <p style={{ textAlign: "center" }}>editing: {post.title}</p>
      <BlogEditor
        mode="edit"
        post={{
          id: post.id,
          title: post.title,
          body: post.body,
          visibility: asVisibility(post.visibility),
        }}
      />
    </div>
  );
}

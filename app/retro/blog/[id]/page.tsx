import Link from "next/link";
import { notFound } from "next/navigation";
import {
  formatBlogTimestamp,
  getBlogPost,
  getBlogViewer,
  parseBlogId,
} from "@/lib/blog";
import {
  retroLinkStyle,
  retroPageStyle,
  retroTableBorder,
  retroTagStyle,
} from "@/lib/retro-theme";
import { BlogMarkdown } from "../BlogMarkdown";

type Props = { params: Promise<{ id: string }> };

export default async function BlogPostPage({ params }: Props) {
  const { id: rawId } = await params;
  const id = parseBlogId(rawId);
  if (id === null) notFound();

  const viewer = await getBlogViewer();
  const post = await getBlogPost(id, viewer);
  if (!post) notFound();

  const badge =
    post.visibility === "members"
      ? "[MEMBERS ONLY]"
      : post.visibility === "private"
        ? "[PRIVATE]"
        : null;
  const edited = post.updatedAt.getTime() > post.createdAt.getTime();

  return (
    <div style={retroPageStyle}>
      <p>
        <Link href="/retro#blog" style={retroLinkStyle}>
          &lt;&lt; back 2 the blog
        </Link>
      </p>

      <table width="100%" cellPadding={8} style={retroTableBorder}>
        <tbody>
          <tr>
            <td style={{ backgroundColor: "#000044" }}>
              <h1
                style={{
                  color: "#ff00ff",
                  textShadow: "3px 3px #00ffff",
                  margin: "4px 0",
                }}
              >
                {post.title}
              </h1>
              <p style={{ fontSize: "12px", color: "#0ff" }}>
                {formatBlogTimestamp(post.createdAt, post.timeZone)}
                {" ~ "}
                {post.locationLabel ?? "somewhere on the internet"}
                {badge ? (
                  <>
                    {" "}
                    <span style={retroTagStyle}>{badge}</span>
                  </>
                ) : null}
                {edited ? (
                  <>
                    {" "}
                    (edited{" "}
                    {formatBlogTimestamp(post.updatedAt, post.timeZone)})
                  </>
                ) : null}
                {viewer === "admin" ? (
                  <>
                    {" "}
                    <Link
                      href={`/retro/blog/${post.id}/edit`}
                      style={retroLinkStyle}
                    >
                      [edit]
                    </Link>
                  </>
                ) : null}
              </p>
            </td>
          </tr>
        </tbody>
      </table>

      <table
        width="100%"
        cellPadding={10}
        style={{ ...retroTableBorder, marginTop: 12 }}
      >
        <tbody>
          <tr>
            <td style={{ backgroundColor: "#000033" }}>
              <BlogMarkdown markdown={post.body} />
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth/require-user";
import { retroHeadingStyle, retroPageStyle } from "@/lib/retro-theme";
import { BlogEditor } from "../BlogEditor";

export default async function NewBlogPostPage() {
  const session = await getAdminSession();
  if (!session) {
    redirect(
      `/api/auth/discord?returnTo=${encodeURIComponent("/retro/blog/new")}`,
    );
  }

  return (
    <div style={retroPageStyle}>
      <h1 style={{ ...retroHeadingStyle, textAlign: "center" }}>
        :: NEW BLOG POST ::
      </h1>
      <BlogEditor mode="create" />
    </div>
  );
}

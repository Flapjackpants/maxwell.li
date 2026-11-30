"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { BlogVisibility } from "@/lib/blog";
import {
  retroBtnStyle,
  retroInputStyle,
  retroLinkStyle,
  retroSelectStyle,
  retroTableBorder,
} from "@/lib/retro-theme";

type BlogEditorPost = {
  id: number;
  title: string;
  body: string;
  visibility: BlogVisibility;
};

type Props = { mode: "create" } | { mode: "edit"; post: BlogEditorPost };

type ReverseGeocode = {
  city?: string;
  locality?: string;
  principalSubdivision?: string;
  countryCode?: string;
};

type LocationState = "locating" | "found" | "unavailable";

/** City / subdivision / country, skipping empty parts. */
function formatLocationLabel(data: ReverseGeocode | null): string | null {
  if (!data) return null;

  const parts = [
    data.city || data.locality,
    data.principalSubdivision,
    data.countryCode,
  ]
    .map((part) => (typeof part === "string" ? part.trim() : ""))
    .filter((part) => part.length > 0);

  return parts.length > 0 ? parts.join(", ") : null;
}

export function BlogEditor(props: Props) {
  const router = useRouter();
  const mode = props.mode;
  const existing = props.mode === "edit" ? props.post : null;

  const [title, setTitle] = useState(existing?.title ?? "");
  const [body, setBody] = useState(existing?.body ?? "");
  const [visibility, setVisibility] = useState<BlogVisibility>(
    existing?.visibility ?? "public",
  );
  const [locationLabel, setLocationLabel] = useState<string | null>(null);
  const [locationState, setLocationState] = useState<LocationState>("locating");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Create mode tags the post with the writer's city; edit mode keeps the original.
  useEffect(() => {
    if (mode !== "create") return;

    let cancelled = false;
    const markUnavailable = () => {
      if (!cancelled) setLocationState("unavailable");
    };

    if (typeof navigator === "undefined" || !navigator.geolocation) {
      // Keep the state update out of the effect body (react-hooks rule).
      queueMicrotask(markUnavailable);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords;
        const url =
          "https://api.bigdatacloud.net/data/reverse-geocode-client" +
          `?latitude=${encodeURIComponent(latitude)}` +
          `&longitude=${encodeURIComponent(longitude)}` +
          "&localityLanguage=en";

        fetch(url)
          .then((response) => (response.ok ? response.json() : null))
          .then((data: ReverseGeocode | null) => {
            if (cancelled) return;
            const label = formatLocationLabel(data);
            if (!label) {
              setLocationState("unavailable");
              return;
            }
            setLocationLabel(label);
            setLocationState("found");
          })
          .catch(markUnavailable);
      },
      markUnavailable,
      { timeout: 10000, maximumAge: 600000 },
    );

    return () => {
      cancelled = true;
    };
  }, [mode]);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;

    setSaving(true);
    setError(null);

    try {
      const payload =
        mode === "create"
          ? {
              title,
              body,
              visibility,
              locationLabel,
              timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            }
          : { title, body, visibility };

      const response = await fetch(
        mode === "create" ? "/api/blog" : `/api/blog/${existing?.id}`,
        {
          method: mode === "create" ? "POST" : "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      const data = (await response.json().catch(() => null)) as {
        post?: { id?: number };
        error?: string;
      } | null;

      if (!response.ok) {
        setError(
          typeof data?.error === "string" ? data.error : "Save failed",
        );
        return;
      }

      const savedId = data?.post?.id ?? existing?.id;
      if (typeof savedId === "number") {
        router.push(`/retro/blog/${savedId}`);
      } else {
        router.push("/retro#blog");
      }
      router.refresh();
    } catch {
      setError("Save failed");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (mode !== "edit" || saving) return;
    if (!window.confirm("Delete this post? This cannot be undone.")) return;

    setSaving(true);
    setError(null);

    try {
      const response = await fetch(`/api/blog/${existing?.id}`, {
        method: "DELETE",
      });
      const data = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;

      if (!response.ok) {
        setError(
          typeof data?.error === "string" ? data.error : "Delete failed",
        );
        return;
      }

      router.push("/retro#blog");
      router.refresh();
    } catch {
      setError("Delete failed");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <p>
        <Link href="/retro#blog" style={retroLinkStyle}>
          &lt;&lt; back 2 the blog
        </Link>
      </p>

      <table width="100%" cellPadding={8} style={retroTableBorder}>
        <tbody>
          <tr>
            <td style={{ backgroundColor: "#000044" }}>
              <label htmlFor="blog-title">title</label>
              <br />
              <input
                id="blog-title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                maxLength={200}
                required
                style={{
                  ...retroInputStyle,
                  width: "100%",
                  boxSizing: "border-box",
                }}
              />
            </td>
          </tr>

          <tr>
            <td style={{ backgroundColor: "#000033" }}>
              <label htmlFor="blog-body">body (markdown)</label>
              <br />
              <textarea
                id="blog-body"
                value={body}
                onChange={(event) => setBody(event.target.value)}
                rows={20}
                maxLength={100000}
                required
                style={{
                  ...retroInputStyle,
                  width: "100%",
                  boxSizing: "border-box",
                  fontFamily: "monospace",
                  fontSize: "13px",
                }}
              />
              <p style={{ fontSize: "12px", color: "#0ff", margin: "4px 0" }}>
                embed media with {"![caption](image-or-video-or-youtube-url)"}
                {" ~ "}youtube links, .mp4/.webm/.mov/.ogv videos and images all
                work. raw HTML is not rendered.
              </p>
            </td>
          </tr>

          <tr>
            <td style={{ backgroundColor: "#000044" }}>
              <label htmlFor="blog-visibility">who can see this?</label>
              <br />
              <select
                id="blog-visibility"
                value={visibility}
                onChange={(event) =>
                  setVisibility(event.target.value as BlogVisibility)
                }
                style={retroSelectStyle}
              >
                <option value="public">public</option>
                <option value="members">members only (Discord guild)</option>
                <option value="private">private (only me)</option>
              </select>
            </td>
          </tr>

          {mode === "create" ? (
            <tr>
              <td style={{ backgroundColor: "#000033" }}>
                <p style={{ fontSize: "12px", color: "#0ff", margin: 0 }}>
                  {locationState === "found" && locationLabel
                    ? `📍 ${locationLabel}`
                    : locationState === "unavailable"
                      ? "📍 location unavailable — will post without it"
                      : "📍 locating..."}
                </p>
              </td>
            </tr>
          ) : null}

          <tr>
            <td style={{ backgroundColor: "#000044" }}>
              {error ? (
                <p style={{ color: "#ff8888", margin: "0 0 8px" }}>{error}</p>
              ) : null}
              <button
                type="submit"
                disabled={saving}
                style={{
                  ...retroBtnStyle,
                  opacity: saving ? 0.5 : 1,
                  cursor: saving ? "wait" : "pointer",
                }}
              >
                {saving
                  ? "saving..."
                  : mode === "create"
                    ? "post it!"
                    : "save changes"}
              </button>
              {mode === "edit" ? (
                <>
                  {" "}
                  <button
                    type="button"
                    onClick={handleDelete}
                    disabled={saving}
                    style={{
                      ...retroBtnStyle,
                      background: "#ff0033",
                      color: "#fff",
                      opacity: saving ? 0.5 : 1,
                    }}
                  >
                    delete post
                  </button>
                </>
              ) : null}
            </td>
          </tr>
        </tbody>
      </table>
    </form>
  );
}

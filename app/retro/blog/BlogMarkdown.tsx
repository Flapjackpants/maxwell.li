import ReactMarkdown, { type Components } from "react-markdown";
import { classifyMediaUrl } from "@/lib/blog";
import { retroLinkStyle } from "@/lib/retro-theme";
import styles from "./blog.module.css";

const mediaFrameStyle = {
  border: "3px ridge #ff00ff",
  margin: "8px 0",
} as const;

function MarkdownImage({ src, alt }: { src?: string; alt?: string }) {
  if (!src) return null;

  const media = classifyMediaUrl(src);

  if (media.kind === "youtube") {
    return (
      <iframe
        src={`https://www.youtube-nocookie.com/embed/${media.id}`}
        title={alt || "YouTube video"}
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        allowFullScreen
        loading="lazy"
        referrerPolicy="strict-origin-when-cross-origin"
        style={{
          ...mediaFrameStyle,
          width: "100%",
          aspectRatio: "16 / 9",
        }}
      />
    );
  }

  if (media.kind === "video") {
    return (
      <video
        controls
        src={src}
        preload="metadata"
        style={{ ...mediaFrameStyle, maxWidth: "100%" }}
      />
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element -- arbitrary pasted URLs
    <img
      src={src}
      alt={alt ?? ""}
      loading="lazy"
      style={{ ...mediaFrameStyle, maxWidth: "100%" }}
    />
  );
}

const components: Components = {
  // Tailwind preflight zeroes <p> margins; restore paragraph gaps and keep single line breaks.
  p({ children }) {
    return <p style={{ margin: "0 0 1em", whiteSpace: "pre-line" }}>{children}</p>;
  },
  img({ src, alt }) {
    return (
      <MarkdownImage src={typeof src === "string" ? src : undefined} alt={alt} />
    );
  },
  a({ href, children }) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        style={retroLinkStyle}
      >
        {children}
      </a>
    );
  },
};

/** Markdown body renderer. No rehype-raw: raw HTML in posts is never rendered. */
export function BlogMarkdown({ markdown }: { markdown: string }) {
  return (
    <div className={styles.markdown} style={{ lineHeight: 1.6, overflowWrap: "anywhere" }}>
      <ReactMarkdown components={components}>{markdown}</ReactMarkdown>
    </div>
  );
}

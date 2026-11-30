import type { Metadata } from "next";
import Link from "next/link";
import styles from "./retro.module.css";
import {
  homeAboutBlocks,
  homeAboutSection,
  homeCv,
  homeFooter,
  homeHero,
  homeProjectsIntro,
  navLinks,
  PROFILE_IMAGE_URL,
} from "@/lib/home-content";
import { PROJECTS } from "@/lib/projects";
import {
  formatBlogTimestamp,
  getBlogViewer,
  listBlogPosts,
  type BlogPost,
  type BlogViewer,
} from "@/lib/blog";
import {
  retroLinkStyle,
  retroPageStyle,
  retroTableBorder,
  retroTagStyle,
} from "@/lib/retro-theme";
import { Y2K_GIFS } from "@/lib/retro-gifs";
import { RetroBackgroundAudio } from "./RetroBackgroundAudio";
import { RetroImageFlash } from "./RetroImageFlash";
import { RetroVisitorCount } from "./RetroVisitorCount";

export const metadata: Metadata = {
  title: "Maxwell Li's Homepage",
  description: "Welcome to my cool web site",
};

/** Classic hotlink-friendly GIFs for that Geocities energy. */

export default async function RetroHomePage() {
  const year = new Date().getFullYear();

  let viewer: BlogViewer = "anonymous";
  let posts: BlogPost[] = [];
  let blogUnavailable = false;
  try {
    viewer = await getBlogViewer();
    posts = await listBlogPosts(viewer);
  } catch {
    blogUnavailable = true;
  }

  return (
    <div style={retroPageStyle}>
      <RetroImageFlash flashSrc={"/squinglord.png"}>
      <RetroBackgroundAudio />
      <center>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={Y2K_GIFS.stars} alt="" width={280} height={40} />
        <h1 style={{ color: "#ff00ff", textShadow: "3px 3px #00ffff" }}>
          <span className={styles.blink}>*~ Welcome 2 My Portfolio ~*</span>
        </h1>
        <div className={styles.marqueeWrap}>
          <div className={styles.marqueeTrack}>
            You are visitor number <RetroVisitorCount />! Thanks for stopping by!
          </div>
        </div>
        <div
          style={{
            display: "flex",
            width: "100%",
            overflow: "hidden",
            justifyContent: "center",
          }}
        >
          {Array(20)
            .fill(0)
            .map((_, i) => (
              // eslint-disable-next-line @next/next/no-img-element -- inline GIF strip
              <img
                key={i}
                src={Y2K_GIFS.fire}
                alt=""
                width={200}
                height={36}
                style={{ flexShrink: 0 }}
              />
            ))}
        </div>
      </center>

      <p style={{ textAlign: "center" }}>
        <Link href="/" style={{ ...retroLinkStyle, fontSize: "18px" }}>
          &lt;&lt; OVR LAND OF SQUING && SQUAGALOGMAZAG!
        </Link>
        {" | "}
        <Link href="/shop" style={{ ...retroLinkStyle, fontSize: "18px" }}>
          SHOP
        </Link>
      </p>

      <hr
        style={{
          border: "none",
          borderTop: "4px dashed #ff0",
          margin: "16px 0",
        }}
      />

      <table width="100%" cellPadding={8} style={retroTableBorder}>
        <tbody>
          <tr>
            <td colSpan={2} align="center" style={{ backgroundColor: "#330066" }}>
              <b>:: NAVIGATION ::</b>
              <br />
              {navLinks.map((l, i) => (
                <span key={l.href}>
                  {i > 0 ? " ~ " : null}
                  <a href={l.href} style={retroLinkStyle}>
                    {l.label}
                  </a>
                </span>
              ))}
            </td>
          </tr>
          <tr>
            <td
              id="bio"
              valign="top"
              width="35%"
              style={{ ...retroTableBorder, backgroundColor: "#001a4d" }}
            >
              <center>
                <b>*** BIO ***</b>
                <br />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={PROFILE_IMAGE_URL}
                  alt="Maxwell Li"
                  width={160}
                  height={160}
                  style={{ border: "4px ridge gold" }}
                />
              </center>
            </td>
            <td valign="top" style={{ ...retroTableBorder, backgroundColor: "#000044" }}>
              <p style={{ color: "#0ff", fontSize: "12px" }}>{homeHero.eyebrow}</p>
              <h2 style={{ color: "#ff6600", margin: "4px 0" }}>{homeHero.title}</h2>
              <p>{homeHero.lede}</p>
              <p>
                <a href="#cv" style={retroLinkStyle}>
                  <b>&gt;&gt; View my CV</b>
                </a>{" "}
                <a
                  href={homeFooter.githubUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={retroLinkStyle}
                >
                  <b>GitHub</b>
                </a>
              </p>
            </td>
          </tr>
        </tbody>
      </table>

      <br />

      <div id="about" className={styles.retroAbout}>
        <div className="home-about-section-intro">
          <p className="mono-data home-about-eyebrow">{homeAboutSection.eyebrow}</p>
          <h2 className="home-section-heading home-about-heading">
            {homeAboutSection.heading}
          </h2>
        </div>

        <div className="home-about-blocks">
          {homeAboutBlocks.map((block, index) => (
            <div
              key={block.title}
              className={
                index % 2 === 1
                  ? "home-about-block home-about-block--reverse"
                  : "home-about-block"
              }
            >
              <div className="home-about-split">
                <div className="home-about-collage-wrap" aria-hidden="true">
                  <div className="home-about-collage-grid">
                    {block.imageRows.map((row, rowIndex) => (
                      <div
                        key={rowIndex}
                        className="home-about-collage-row"
                        style={
                          {
                            "--about-row-n": row.length,
                          } as React.CSSProperties
                        }
                      >
                        {row.map(({ src }, cellIndex) => (
                          // eslint-disable-next-line @next/next/no-img-element -- same intrinsic mosaic as main home
                          <img
                            key={`${rowIndex}-${cellIndex}-${src}`}
                            src={src}
                            alt=""
                            className="home-about-collage-img"
                            loading="lazy"
                            decoding="async"
                          />
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
                <div className="home-about-copy">
                  <h3 className="home-about-subheading">{block.title}</h3>
                  <p className="home-about-body">{block.body}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <br />

      <center>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={Y2K_GIFS.construction} alt="Under construction" width={120} />
      </center>

      <hr
        style={{ border: "none", borderTop: "4px dashed #ff0", margin: "16px 0" }}
      />

      <h2 id="blog" style={{ color: "#ff00ff", textAlign: "center" }}>
        :: BLOG ::
      </h2>

      <table width="100%" cellPadding={6} style={retroTableBorder}>
        <tbody>
          {blogUnavailable ? (
            <tr>
              <td align="center" style={{ backgroundColor: "#0a0a44" }}>
                blog unavailable
              </td>
            </tr>
          ) : posts.length === 0 ? (
            <tr>
              <td align="center" style={{ backgroundColor: "#0a0a44" }}>
                No posts yet... check back l8r!
              </td>
            </tr>
          ) : (
            posts.map((post) => (
              <tr key={post.id}>
                <td style={{ backgroundColor: "#0a0a44" }}>
                  <Link href={`/retro/blog/${post.id}`} style={retroLinkStyle}>
                    <b style={{ fontSize: "17px" }}>{post.title}</b>
                  </Link>
                  {post.visibility !== "public" ? (
                    <>
                      {" "}
                      <span style={retroTagStyle}>
                        {post.visibility === "members"
                          ? "[MEMBERS ONLY]"
                          : "[PRIVATE]"}
                      </span>
                    </>
                  ) : null}
                  <p
                    style={{
                      fontSize: "12px",
                      color: "#0ff",
                      margin: "4px 0",
                    }}
                  >
                    {formatBlogTimestamp(post.createdAt, post.timeZone)}
                    {" ~ "}
                    {post.locationLabel ?? "somewhere on the internet"}
                  </p>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>

      <p style={{ textAlign: "center" }}>
        {viewer === "anonymous" ? (
          <>
            <a href="/api/auth/discord?returnTo=/retro" style={retroLinkStyle}>
              ~ members: log in w/ Discord ~
            </a>{" "}
          </>
        ) : null}
        <Link
          href="/retro/blog/new"
          style={{ ...retroLinkStyle, fontSize: "12px" }}
        >
          ~ admin: write a post ~
        </Link>
      </p>

      <h2 id="projects" style={{ color: "#ff00ff", textAlign: "center" }}>
        {homeProjectsIntro.heading}
      </h2>
      <p style={{ textAlign: "center" }}>{homeProjectsIntro.intro}</p>

      <table width="100%" cellPadding={6} style={retroTableBorder}>
        <tbody>
          {PROJECTS.map((project) => (
            <tr key={project.id}>
              <td width="140" valign="top" style={{ backgroundColor: "#111166" }}>
                <a href={`/projects/${project.id}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={project.imageUrl}
                    alt=""
                    width={120}
                    height={68}
                    style={{ border: "2px solid lime" }}
                  />
                </a>
              </td>
              <td valign="top" style={{ backgroundColor: "#0a0a44" }}>
                <a href={`/projects/${project.id}`} style={retroLinkStyle}>
                  <b style={{ fontSize: "17px" }}>{project.title}</b>
                </a>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={Y2K_GIFS.new} alt="" width={36} height={14} />
                <p>{project.description}</p>
                <p>
                  {project.tags.map((tag) => (
                    <span
                      key={tag}
                      style={{
                        display: "inline-block",
                        margin: "2px",
                        padding: "2px 6px",
                        background: "#222",
                        color: "#ff0",
                        border: "1px solid #f0f",
                        fontSize: "11px",
                        fontFamily: "monospace",
                      }}
                    >
                      [{tag}]
                    </span>
                  ))}
                </p>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <br />

      <table width="100%" cellPadding={10} style={retroTableBorder} id="cv">
        <tbody>
          <tr>
            <td style={{ backgroundColor: "#003300" }}>
              <h2 style={{ color: "#00ff99" }}>{homeCv.heading}</h2>
              <p>{homeCv.lede}</p>
              <center>
                <a
                  href={homeCv.pdfHref}
                  style={{
                    ...retroLinkStyle,
                    fontSize: "20px",
                    background: "#ff0",
                    color: "#000080",
                    padding: "6px 12px",
                    border: "3px outset #fff",
                    display: "inline-block",
                  }}
                >
                  [ DOWNLOAD CV .PDF ]
                </a>
              </center>
            </td>
          </tr>
        </tbody>
      </table>

      <br />

      <hr style={{ borderTop: "6px double #f0f" }} />

      <table width="100%" cellPadding={8} style={retroTableBorder} id="socials">
        <tbody>
          <tr>
            <td align="center" style={{ backgroundColor: "#440044" }}>
              <p style={{ color: "#ffccff" }}>{homeFooter.connectLabel}</p>
              <p>{homeFooter.copy}</p>
              <p>
                <a
                  href={homeFooter.linkedinUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={retroLinkStyle}
                >
                  LinkedIn
                </a>
                {" | "}
                <a
                  href={homeFooter.githubUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={retroLinkStyle}
                >
                  GitHub
                </a>
                {" | "}
                <a href={homeFooter.mailHref} style={retroLinkStyle}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={Y2K_GIFS.email}
                    alt="Email me"
                    width={48}
                    height={48}
                    style={{ verticalAlign: "middle" }}
                  />{" "}
                  E-MAIL
                </a>
              </p>
              <p style={{ fontSize: "11px", color: "#aaa" }}>
                © {year} — All rights reserved (no stealing my HTML)
              </p>
            </td>
          </tr>
        </tbody>
      </table>

      <center style={{ marginTop: 12 }}>
        <p style={{ fontSize: "10px", color: "#666" }}>
          Best viewed in Netscape Navigator 4.7 at 800×600
        </p>
      </center>
      </RetroImageFlash>
    </div>
  );
}

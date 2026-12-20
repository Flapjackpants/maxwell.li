"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  motion,
  useMotionValue,
  useScroll,
  useTransform,
  type MotionValue,
} from "framer-motion";
import Image from "next/image";
import { textSizeForProgress } from "@/lib/ascii";
import type { HomeAboutBlock } from "@/lib/home-content";
import { AsciiCanvas } from "./AsciiCanvas";
import { DESKTOP_QUERY, DesktopWindow } from "./DesktopWindow";
import { PhotoViewer, type ViewerPhoto } from "./PhotoViewer";
import { SunMountain, WinBar, WireCage } from "./VaporArt";
import { ScrollScene, useMediaQuery, useScrubEnabled } from "./ScrollScene";

/* ─── Hero: large portrait that drifts while the copy lifts away ────────── */
export function HeroScene({
  imageUrl,
  title,
  children,
}: {
  imageUrl: string;
  title: ReactNode;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const enabled = useScrubEnabled();
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start start", "end start"],
  });
  const settled = useMotionValue(0);
  const p = enabled ? scrollYProgress : settled;

  const imageScale = useTransform(p, [0, 1], [1, 1.12]);
  const imageY = useTransform(p, [0, 1], ["0%", "8%"]);
  const copyY = useTransform(p, [0, 0.8], ["0%", "-30%"]);
  const copyOpacity = useTransform(p, [0, 0.7], [1, 0]);

  return (
    <div ref={ref} className="hero__inner grid-12">
      <div className="hero__stage">
        <div className="hero__left">
          {title}
          <DesktopWindow className="hero__copy">
            <motion.div className="hud-panel" style={{ y: copyY, opacity: copyOpacity }}>
              <WinBar />
              <div className="hud-panel__body">{children}</div>
            </motion.div>
          </DesktopWindow>
        </div>
        <div className="hero__specimen">
          <SunMountain className="hero__sun" />
          <WireCage>
            <div className="hero__portrait">
              <motion.div className="hero__portrait-inner" style={{ scale: imageScale, y: imageY }}>
                <Image src={imageUrl} alt="Profile" fill className="img-cover" sizes="(max-width: 1024px) 66vw, 24vw" preload />
              </motion.div>
            </div>
          </WireCage>
        </div>
      </div>
    </div>
  );
}

/* ─── About: exploded plates settle while the stage is pinned ──────────── */
const CELL_START = 0.35;
const CELL_STAGGER = 0.04;
const CELL_SPAN = 0.4;
const COPY_RANGE = [0.45, 0.75];
const ASCII_START = 0.45;
const ASCII_END = 0.72;
const ASCII_FADE_END = 0.85;

function MosaicCell({
  src,
  caption,
  order,
  rowIndex,
  cellIndex,
  rowLength,
  progress,
  ascii,
  expanded,
  onMaximize,
}: {
  src: string;
  caption: string;
  order: number;
  rowIndex: number;
  cellIndex: number;
  rowLength: number;
  progress: MotionValue<number>;
  ascii: boolean;
  expanded: boolean;
  onMaximize?: (photo: ViewerPhoto) => void;
}) {
  const cellRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  function maximize() {
    if (!cellRef.current) return;
    setOpen(false);
    onMaximize?.({ src, caption, source: cellRef.current });
  }

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (!cellRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [open]);

  const start = CELL_START + order * CELL_STAGGER;
  const range = [start, start + CELL_SPAN];
  const textSize = useTransform(progress, (p) =>
    textSizeForProgress(p, ASCII_START, ASCII_END),
  );
  // Function form: the accelerated scroll animation behind the range form maps this fade wrongly.
  const asciiOpacity = useTransform(progress, (p) =>
    Math.min(Math.max((ASCII_FADE_END - p) / (ASCII_FADE_END - ASCII_END), 0), 1),
  );
  const rotateX = useTransform(progress, range, [58, 0]);
  const rotateZ = useTransform(progress, range, [-38, 0]);
  const x = useTransform(progress, range, [
    `${((rowLength - 1) / 2 - cellIndex) * 105}%`, "0%",
  ]);
  const y = useTransform(progress, range, [
    `${(rowIndex === 0 ? 45 : -65) + (order - 1.5) * 42}%`, "0%",
  ]);

  return (
    <DesktopWindow className={open ? "mosaic__cell mosaic__cell--open" : "mosaic__cell"}>
      <motion.div className="mosaic__plate" style={{ rotateX, rotateZ, x, y }}>
        <div ref={cellRef} className="hud-panel mosaic__window" style={{ opacity: expanded ? 0 : 1 }}>
          <WinBar caption={caption} onMaximize={onMaximize && maximize} />
          <div className="mosaic__frame">
            <div className="mosaic__img">
              <Image
                src={src}
                alt=""
                fill
                className="img-cover"
                sizes="(max-width: 768px) 50vw, 33vw"
              />
            </div>
            {ascii && (
              <motion.div className="mosaic__ascii" style={{ opacity: asciiOpacity }}>
                <AsciiCanvas src={src} textSize={textSize} />
              </motion.div>
            )}
            <button
              type="button"
              className="mosaic__hit"
              aria-label={caption}
              onClick={() => setOpen((value) => !value)}
            />
          </div>
          <span className="win-tip" aria-hidden="true">{caption}</span>
        </div>
      </motion.div>
    </DesktopWindow>
  );
}

function AboutStage({
  block,
  index,
  progress,
}: {
  block: HomeAboutBlock;
  index: number;
  progress: MotionValue<number>;
}) {
  const reverse = index % 2 === 1;
  const enabled = useScrubEnabled();
  const desktop = useMediaQuery(DESKTOP_QUERY);
  const [photo, setPhoto] = useState<ViewerPhoto | null>(null);
  const copyOpacity = useTransform(progress, COPY_RANGE, [0, 1]);
  const copyX = useTransform(
    progress,
    COPY_RANGE,
    [reverse ? "-12%" : "12%", "0%"],
  );
  const rowOffsets = block.imageRows.map((_, r) =>
    block.imageRows.slice(0, r).reduce((n, row) => n + row.length, 0),
  );

  if (!desktop && photo) setPhoto(null);

  return (
    <div
      data-window-area
      className={
        reverse ? "about-stage about-stage--reverse grid-12" : "about-stage grid-12"
      }
    >
      <div className="about-stage__media mosaic">
        {block.imageRows.map((row, rowIndex) => (
          <div key={rowIndex} className="mosaic__row">
            {row.map(({ src, caption }, cellIndex) => (
              <MosaicCell
                key={src}
                src={src}
                caption={caption}
                order={rowOffsets[rowIndex] + cellIndex}
                rowIndex={rowIndex}
                cellIndex={cellIndex}
                rowLength={row.length}
                progress={progress}
                ascii={enabled}
                expanded={photo?.src === src}
                onMaximize={desktop ? setPhoto : undefined}
              />
            ))}
          </div>
        ))}
      </div>
      <DesktopWindow className="about-stage__copy">
        <motion.div className="hud-panel" style={{ opacity: copyOpacity, x: copyX }}>
          <WinBar />
          <div className="hud-panel__body">
            <h3 className="about-stage__title">{block.title}</h3>
            <p className="about-stage__body">{block.body}</p>
          </div>
        </motion.div>
      </DesktopWindow>
      {photo && <PhotoViewer photo={photo} onDismiss={() => setPhoto(null)} />}
    </div>
  );
}

export function AboutScene({
  block,
  index,
}: {
  block: HomeAboutBlock;
  index: number;
}) {
  return (
    <ScrollScene steps={2} className="about-scene">
      {(progress) => (
        <AboutStage block={block} index={index} progress={progress} />
      )}
    </ScrollScene>
  );
}

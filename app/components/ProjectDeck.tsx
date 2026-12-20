"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import type { Project } from "@/lib/projects";
import { TerminalWindow } from "./AsciiWindows";

const IMAGE_SIZES = "(max-width: 1023px) 100vw, 52vw";

export function ProjectDeck({
  projects,
  seeAllLabel,
}: {
  projects: readonly Project[];
  seeAllLabel: string;
}) {
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLOListElement>(null);
  const count = projects.length;
  const project = projects[active];

  useEffect(() => {
    const list = listRef.current;
    const button = list?.children[active]?.querySelector("button");
    if (!list || !button) return;
    const listRect = list.getBoundingClientRect();
    const buttonRect = button.getBoundingClientRect();
    list.scrollTo({
      left: list.scrollLeft + buttonRect.left - listRect.left - (list.clientWidth - button.clientWidth) / 2,
      behavior: "smooth",
    });
  }, [active]);

  if (!count) return null;

  const go = (index: number) => setActive((index + count) % count);

  return (
    <section aria-label="Featured projects" className="deck">
      <ol className="deck__list" ref={listRef}>
        {projects.map((item, i) => (
          <li key={item.id}>
            <button
              type="button"
              aria-current={i === active ? "true" : undefined}
              aria-label={`Show ${item.title}`}
              onClick={() => go(i)}
            >
              {item.title}
            </button>
          </li>
        ))}
      </ol>

      <div className="deck__screen hud-frame">
        <Link href={`/projects/${project.id}`} aria-label={`View ${project.title}`} draggable={false}>
          {projects.map((item, i) => (
            <Image
              key={item.id}
              src={item.imageUrl}
              alt=""
              fill
              className={`img-cover deck__image${i === active ? " deck__image--active" : ""}`}
              sizes={IMAGE_SIZES}
              loading={i < 2 ? "eager" : "lazy"}
              draggable={false}
            />
          ))}
        </Link>
      </div>

      <div className="deck__details">
        <div className="deck__info" aria-live="polite" key={project.id}>
          <h3 className="deck__title">{project.title}</h3>
          <p className="deck__description">{project.description}</p>
          <ul className="tag-list">
            {project.tags.map((tag) => <li key={tag} className="tag">{tag}</li>)}
          </ul>
          <Link href={`/projects/${project.id}`} className="text-link">View project →</Link>
        </div>
        <TerminalWindow src={project.imageUrl} className="deck__readout" />
      </div>

      <div className="deck__controls">
        <button type="button" className="icon-btn" aria-label="Previous project" onClick={() => go(active - 1)}>
          <ChevronLeft aria-hidden />
        </button>
        <button type="button" className="icon-btn" aria-label="Next project" onClick={() => go(active + 1)}>
          <ChevronRight aria-hidden />
        </button>
        <span className="deck__counter" aria-hidden="true">{active + 1} / {count}</span>
        <Link href="/projects" className="btn btn--ghost deck__all">
          {seeAllLabel}<ArrowRight aria-hidden />
        </Link>
      </div>
    </section>
  );
}

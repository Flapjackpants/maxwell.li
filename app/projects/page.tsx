import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
import { ArrowRight } from "lucide-react";
import { getArchiveProjects, isProjectPinned } from "@/lib/projects";
import { TerminalWindow } from "../components/AsciiWindows";

export const metadata: Metadata = {
  title: "Projects — Maxwell Li",
  description: "Maxwell Li’s software projects, hackathon builds, and research.",
};

export default function ProjectsIndexPage() {
  const projects = getArchiveProjects();

  return (
    <div>
      <header className="page-head page-head--archive">
        <h1 className="page-head__title">Projects</h1>
        <TerminalWindow src="/asciiify.png" className="page-head__readout" />
      </header>

      <ul className="project-list">
        {projects.map((project) => {
          const pinned = isProjectPinned(project.id);
          return (
            <li key={project.id} className={pinned ? "project-row--featured" : undefined}>
              <Link
                href={`/projects/${project.id}`}
                className="project-row"
                aria-labelledby={`title-${project.id}`}
              >
                <div className="project-row__media">
                  <Image
                    src={project.imageUrl}
                    alt=""
                    fill
                    className="img-cover"
                    sizes={pinned
                      ? "(max-width: 767px) 100vw, (max-width: 1152px) 50vw, 532px"
                      : "(max-width: 767px) 100vw, (max-width: 1023px) 50vw, 346px"}
                  />
                </div>
                <div className="project-row__body">
                  <h2 className="project-row__title" id={`title-${project.id}`}>
                    {project.title}
                    <ArrowRight aria-hidden />
                  </h2>
                  <p className="project-row__desc">{project.description}</p>
                  <ul className="tag-list">
                    {project.tags.map((tag) => (
                      <li key={tag} className="tag">
                        {tag}
                      </li>
                    ))}
                  </ul>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

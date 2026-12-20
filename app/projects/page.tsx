import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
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
                className="project-row hud-frame"
              >
                <div className="project-row__media">
                  <Image
                    src={project.imageUrl}
                    alt=""
                    fill
                    className="img-cover"
                    sizes="(max-width: 767px) 100vw, (max-width: 1023px) 50vw, 25vw"
                  />
                </div>
                <div className="project-row__body">
                  {pinned && <span className="project-row__marker">Featured</span>}
                  <h2 className="project-row__title">{project.title}</h2>
                  <p className="project-row__desc">{project.description}</p>
                  <ul className="tag-list">
                    {project.tags.map((tag) => (
                      <li key={tag} className="tag">
                        {tag}
                      </li>
                    ))}
                  </ul>
                  <span className="text-link">View project →</span>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

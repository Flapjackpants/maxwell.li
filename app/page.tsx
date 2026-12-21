"use client";

import { MotionConfig, motion } from "framer-motion";
import Link from "next/link";
import { ArrowDown, ArrowRight, FileText, Github, Linkedin, Mail } from "lucide-react";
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
import { getPinnedProjects } from "@/lib/projects";
import { DesktopWindow } from "./components/DesktopWindow";
import { ProjectDeck } from "./components/ProjectDeck";
import { AboutScene, HeroScene } from "./components/HomeScenes";
import { PortfolioBackground } from "./components/PortfolioBackground";
import { SectionRail, useActiveSection } from "./components/SectionRail";
import { WinBar } from "./components/VaporArt";
import { TypedName } from "./components/TypedName";

const pinnedProjects = getPinnedProjects();
const sectionIds = navLinks.map((link) => link.href.slice(1));
const railLinks = navLinks.filter((link) => link.href !== "#socials");

const fadeUp = {
  initial: { opacity: 0, y: 8 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: "-12% 0px" },
  transition: { duration: 0.4, ease: [0.2, 0, 0, 1] as const },
};

export default function Home() {
  const activeSection = useActiveSection(sectionIds);

  return (
    <MotionConfig reducedMotion="user">
      <div className="page-root site-root portfolio-root">
        <PortfolioBackground plain />
        <div className="page-layer">
          <header className="site-header">
            <div className="site-header__inner">
              <a href="#bio" className="site-brand">
                Home
              </a>
              <nav aria-label="Primary" className="site-nav">
                <ul>
                  {navLinks.map((link) => (
                    <li key={link.href}>
                      <a
                        href={link.href}
                        aria-current={
                          link.href.slice(1) === activeSection
                            ? "true"
                            : undefined
                        }
                      >
                        {link.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>
            </div>
          </header>

          <SectionRail items={railLinks} active={activeSection} />

          <main>
            <section id="bio" className="hero" data-window-area>
              <div className="section__inner">
                <motion.div {...fadeUp}>
                  <HeroScene
                    imageUrl={PROFILE_IMAGE_URL}
                    title={<TypedName text={homeHero.title} />}
                  >
                    <p className="hero__lede">{homeHero.lede}</p>
                    <div className="hero__cta">
                      <a href="#cv" className="btn btn--primary">
                        <FileText aria-hidden />
                        View CV
                      </a>
                      <a
                        href="https://github.com/Flapjackpants"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn--ghost"
                      >
                        <Github aria-hidden />
                        GitHub
                        <ArrowRight aria-hidden />
                      </a>
                    </div>
                  </HeroScene>
                </motion.div>
              </div>
              <a href="#about" className="hero__cue eyebrow">
                Scroll
                <ArrowDown aria-hidden />
              </a>
            </section>

            <section id="about" className="section">
              <div className="section__inner">
                <motion.h2 {...fadeUp} className="section__title">
                  {homeAboutSection.eyebrow}
                </motion.h2>

                {homeAboutBlocks.map((block, index) => (
                  <AboutScene key={block.title} block={block} index={index} />
                ))}
              </div>
            </section>

            <section id="projects" className="section">
              <div className="section__inner section__inner--poster">
                <div className="featured-header">
                  <motion.h2 {...fadeUp} className="section__title">
                    {homeProjectsIntro.heading}
                  </motion.h2>
                  <Link href="/projects" className="archive-link">
                    {homeProjectsIntro.listAllLabel}
                    <ArrowRight aria-hidden />
                  </Link>
                </div>
                <ProjectDeck projects={pinnedProjects} />
              </div>
            </section>

            <section id="cv" className="section" data-window-area>
              <div className="section__inner">
                <DesktopWindow>
                  <motion.div {...fadeUp} className="hud-panel">
                    <WinBar />
                    <div className="hud-panel__body cv-row">
                      <h2 className="cv-row__heading">Resume</h2>
                      <a href={homeCv.pdfHref} className="btn btn--primary">
                        <FileText aria-hidden />
                        Download PDF
                      </a>
                    </div>
                  </motion.div>
                </DesktopWindow>
              </div>
            </section>
          </main>

          <footer id="socials" className="site-footer">
            <div className="section__inner">
              <motion.div {...fadeUp}>
                <div className="site-footer__row">
                  <h2 className="site-footer__heading">Get in touch</h2>
                  <ul className="site-footer__social">
                    <li>
                      <a
                        href={homeFooter.linkedinUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="site-footer__link"
                        aria-label="LinkedIn"
                      >
                        <Linkedin />
                      </a>
                    </li>
                    <li>
                      <a
                        href={homeFooter.githubUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="site-footer__link"
                        aria-label="GitHub"
                      >
                        <Github />
                      </a>
                    </li>
                    <li>
                      <a
                        href={homeFooter.mailHref}
                        className="site-footer__link"
                        aria-label="Email"
                      >
                        <Mail />
                      </a>
                    </li>
                  </ul>
                </div>
              </motion.div>
            </div>
            <div className="section__inner">
              <p className="site-footer__legal">© {new Date().getFullYear()} {homeHero.title}</p>
            </div>
          </footer>

          <Link
            href="/retro"
            prefetch={false}
            className="home-retro-easter-egg"
            aria-label="Open Y2K-style alternate homepage"
          />
        </div>
      </div>
    </MotionConfig>
  );
}

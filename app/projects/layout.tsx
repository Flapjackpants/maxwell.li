import Link from "next/link";
import { PortfolioBackground } from "../components/PortfolioBackground";

export default function ProjectsLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div className="page-root site-root portfolio-root">
      <PortfolioBackground plain />
      <div className="page-layer">
        <header className="site-header">
          <div className="site-header__inner">
            <Link href="/" className="site-brand">
              ← Home
            </Link>
          </div>
        </header>
        <main className="site-main projects-main">{children}</main>
      </div>
    </div>
  );
}

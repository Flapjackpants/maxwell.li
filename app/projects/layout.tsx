import Link from "next/link";
import { PortfolioBackground } from "../components/PortfolioBackground";

export default function ProjectsLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div className="page-root site-root">
      <PortfolioBackground />
      <div className="page-layer">
        <header className="site-header">
          <div className="site-header__inner">
            <Link href="/" className="site-brand">
              ← Home
            </Link>
          </div>
        </header>
        <div className="site-main site-main--poster">{children}</div>
      </div>
    </div>
  );
}

import { AsciiSplash } from "./AsciiSplash";

export function PortfolioBackground({ plain = false }: { plain?: boolean }) {
  return (
    <div className="portfolio-bg" aria-hidden>
      {!plain && (
        <>
          <div className="portfolio-bg__gradient" />
          <div className="portfolio-bg__grid" />
          <div className="portfolio-bg__stripes" />
          <div className="portfolio-bg__vignette" />
        </>
      )}
      <AsciiSplash />
    </div>
  );
}

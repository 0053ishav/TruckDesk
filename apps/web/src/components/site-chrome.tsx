import Link from "next/link";
import type { ReactNode } from "react";

export function SiteHeader() {
  return (
    <header className="site-header">
      <div className="site-container site-header-inner">
        <Link href="/" className="brand" aria-label="Truck Desk home">
          <span className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 32 32" fill="none">
              <path d="M4 8.5h15v12H4z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
              <path d="M19 13h5l4 4v3.5h-9V13Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
              <circle cx="10" cy="23" r="2.5" fill="#F2A64A" stroke="currentColor" strokeWidth="1.5" />
              <circle cx="24" cy="23" r="2.5" fill="#F2A64A" stroke="currentColor" strokeWidth="1.5" />
            </svg>
          </span>
          <span className="brand-wordmark">truck<span>desk</span></span>
        </Link>

        <nav className="main-nav" aria-label="Main navigation">
          <Link href="/#features">Features</Link>
          <Link href="/#how-it-works">How it works</Link>
        </nav>

        <Link className="button button-small button-primary header-signin" href="/login?redirect_url=%2Fdashboard">
          Sign in <span aria-hidden="true">↗</span>
        </Link>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="site-container">
        <div className="footer-main">
          <div>
            <Link href="/" className="brand footer-brand" aria-label="Truck Desk home">
              <span className="brand-mark" aria-hidden="true">
                <svg viewBox="0 0 32 32" fill="none">
                  <path d="M4 8.5h15v12H4z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
                  <path d="M19 13h5l4 4v3.5h-9V13Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
                  <circle cx="10" cy="23" r="2.5" fill="#F2A64A" stroke="currentColor" strokeWidth="1.5" />
                  <circle cx="24" cy="23" r="2.5" fill="#F2A64A" stroke="currentColor" strokeWidth="1.5" />
                </svg>
              </span>
              <span className="brand-wordmark">truck<span>desk</span></span>
            </Link>
            <p className="footer-tagline">A clearer view of your transport business.</p>
          </div>
          <div className="footer-links">
            <Link href="/#features">Features</Link>
            <Link href="/login?redirect_url=%2Fdashboard">Sign in</Link>
            <Link href="/privacy-policy">Privacy policy</Link>
            <Link href="/terms-of-service">Terms of service</Link>
          </div>
        </div>
        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} Truck Desk. All rights reserved.</span>
          <span>Built for the people who keep goods moving.</span>
        </div>
        <p className="footer-disclaimer">
          Truck Desk is an independent transport operations tool. It is not a government service and does not process freight or government payments.
        </p>
      </div>
    </footer>
  );
}

export function LegalPage({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <>
      <SiteHeader />
      <main className="legal-main">
        <div className="site-container legal-container">
          <Link href="/" className="back-link">← Back to home</Link>
          <div className="legal-heading">
            <p className="eyebrow">{eyebrow}</p>
            <h1>{title}</h1>
            <p className="legal-intro">{description}</p>
            <p className="legal-updated">Last updated: 12 December 2026</p>
          </div>
          <article className="legal-content">{children}</article>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";

export const metadata: Metadata = {
  title: "Truck Desk | Transport operations, in one place",
  description: "Organize trucks, drivers, trips, freight collections, expenses and driver settlements with Truck Desk.",
};

const features = [
  {
    number: "01",
    title: "Know your fleet",
    description: "Keep truck and driver details together, so the information you need is easier to find.",
    icon: "fleet",
  },
  {
    number: "02",
    title: "Keep every trip clear",
    description: "Record routes, dates and agreed freight, then keep each collection linked to its trip.",
    icon: "route",
  },
  {
    number: "03",
    title: "See where the money goes",
    description: "Record trip expenses separately and understand the operating picture trip by trip.",
    icon: "ledger",
  },
  {
    number: "04",
    title: "Track driver settlements",
    description: "Keep the amount due, payments made and remaining balance distinct.",
    icon: "settlement",
  },
];

function FeatureIcon({ name }: { name: string }) {
  const paths: Record<string, ReactNode> = {
    fleet: <><path d="M3 7h13v11H3z" /><path d="M16 11h4l3 3v4h-7z" /><circle cx="8" cy="20" r="2" /><circle cx="19" cy="20" r="2" /></>,
    route: <><circle cx="6" cy="18" r="2.5" /><circle cx="19" cy="6" r="2.5" /><path d="M8.5 18H12a4 4 0 0 0 4-4V10a4 4 0 0 1 4-4" /></>,
    ledger: <><path d="M6 3h12v18H6z" /><path d="M9 8h6M9 12h6M9 16h3" /><path d="M4 6v17h12" /></>,
    settlement: <><path d="M4 7h16v13H4z" /><path d="M4 11h16M8 16h4" /><path d="m15 4 2 2 4-4" /></>,
  };
  return (
    <span className="feature-icon" aria-hidden="true">
      <svg viewBox="0 0 26 26" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        {paths[name]}
      </svg>
    </span>
  );
}

export default function HomePage() {
  return (
    <>
      <SiteHeader />
      <main>
        <section className="hero-section">
          <div className="hero-grid" aria-hidden="true" />
          <div className="site-container hero-layout">
            <div className="hero-copy">
              <p className="eyebrow hero-eyebrow"><span /> TRANSPORT OPERATIONS, IN ONE PLACE</p>
              <h1>Run your transport business with a <em>clearer view.</em></h1>
              <p className="hero-description">
                Keep truck and driver details, trip records, freight collections, expenses and driver settlements organized in one workspace.
              </p>
              <div className="hero-actions">
                <Link className="button button-accent" href="/login?redirect_url=%2Fdashboard">
                  Sign in to Truck Desk <span aria-hidden="true">↗</span>
                </Link>
                <Link className="text-link hero-text-link" href="#features">Explore the features <span aria-hidden="true">↓</span></Link>
              </div>
              <div className="hero-note">
                <span className="note-dot" />
                Made for owner-led transport businesses
              </div>
            </div>

            <div className="hero-visual" aria-label="Illustrative preview of organized trip records">
              <div className="visual-orbit visual-orbit-one" />
              <div className="visual-orbit visual-orbit-two" />
              <div className="preview-card">
                <div className="preview-topline">
                  <div>
                    <p className="preview-label">TRIP RECORD</p>
                    <h2>Trip overview</h2>
                  </div>
                  <span className="preview-status"><span /> In progress</span>
                </div>
                <div className="preview-route">
                  <div className="route-point"><span className="route-pin route-pin-start" /><div><small>ORIGIN</small><strong>Trip starting point</strong></div></div>
                  <div className="route-line" />
                  <div className="route-point"><span className="route-pin route-pin-end" /><div><small>DESTINATION</small><strong>Trip destination</strong></div></div>
                </div>
                <div className="preview-divider" />
                <div className="preview-finances">
                  <div><span>Freight agreed</span><strong>Recorded</strong></div>
                  <div><span>Collections</span><strong>Tracked separately</strong></div>
                  <div><span>Trip expenses</span><strong>Itemized</strong></div>
                  <div><span>Driver settlement</span><strong>Kept distinct</strong></div>
                </div>
                <div className="preview-footer"><span className="preview-footer-icon">✓</span> One trip. A clearer financial picture.</div>
              </div>
              <div className="floating-chip chip-top"><span className="chip-symbol">↗</span><span><small>FREIGHT</small><strong>Agreed ≠ collected</strong></span></div>
              <div className="floating-chip chip-bottom"><span className="chip-symbol chip-symbol-gold">₹</span><span><small>SETTLEMENTS</small><strong>Due and paid, separately</strong></span></div>
              <p className="visual-caption">Illustrative product view</p>
            </div>
          </div>
          <div className="hero-bottom-rule" />
        </section>

        <section className="trust-strip">
          <div className="site-container trust-strip-inner">
            <span>BUILT AROUND THE WAY TRANSPORT WORKS</span>
            <div><i /> Fleet details</div><div><i /> Trip records</div><div><i /> Money tracking</div>
          </div>
        </section>

        <section className="features-section section-pad" id="features">
          <div className="site-container">
            <div className="section-heading">
              <p className="eyebrow">THE ESSENTIALS, CONNECTED</p>
              <h2>Less scattered information.<br /><em>More control over the details.</em></h2>
              <p>Transport work has many moving parts. Truck Desk helps keep the important records connected and easier to understand.</p>
            </div>
            <div className="feature-grid">
              {features.map((feature) => (
                <article className="feature-card" key={feature.number}>
                  <div className="feature-card-top"><FeatureIcon name={feature.icon} /><span>{feature.number}</span></div>
                  <h3>{feature.title}</h3>
                  <p>{feature.description}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="workflow-section section-pad" id="how-it-works">
          <div className="site-container workflow-layout">
            <div className="workflow-heading">
              <p className="eyebrow">A SIMPLE WORKING RHYTHM</p>
              <h2>Keep the record.<br /><em>Know the position.</em></h2>
              <p>Start with the information you already manage every day. Build a useful record one trip at a time.</p>
              <Link className="text-link" href="/login?redirect_url=%2Fdashboard">Go to your workspace <span aria-hidden="true">↗</span></Link>
            </div>
            <div className="workflow-steps">
              <div className="workflow-step"><span>01</span><div><h3>Add your fleet</h3><p>Save your truck and driver details in one place.</p></div><b>→</b></div>
              <div className="workflow-step"><span>02</span><div><h3>Record each trip</h3><p>Keep agreed freight, collections and operating expenses linked to the trip.</p></div><b>→</b></div>
              <div className="workflow-step"><span>03</span><div><h3>Review the numbers</h3><p>Understand outstanding freight and driver settlement balances from the records entered.</p></div><b>✓</b></div>
            </div>
          </div>
        </section>

        <section className="principles-section">
          <div className="site-container principles-layout">
            <div><p className="eyebrow">BUILT ON CLEAR RECORDS</p><h2>Good decisions start with <em>good information.</em></h2></div>
            <p>Truck Desk keeps agreed freight separate from collections, expenses separate from driver settlements, and operational estimates separate from net profit. Your records should tell you what was entered—not pretend to be something they are not.</p>
          </div>
        </section>

        <section className="closing-section">
          <div className="site-container closing-inner">
            <div><p className="eyebrow">YOUR WORKSPACE IS READY WHEN YOU ARE</p><h2>Bring your transport records <em>into focus.</em></h2></div>
            <Link className="button button-accent" href="/login?redirect_url=%2Fdashboard">Sign in to Truck Desk <span aria-hidden="true">↗</span></Link>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}

import Link from "next/link";
import type { ReactNode } from "react";

type AuthScreenProps = {
  mode: "signin" | "signup";
  children: ReactNode;
};

export function AuthScreen({ mode, children }: AuthScreenProps) {
  const isSignUp = mode === "signup";

  return (
    <main className="td-auth">
      <section className="td-auth-brand-panel" aria-label="About Truck Desk">
        <Link href="/" className="td-auth-brand" aria-label="Truck Desk home">
          <span className="td-auth-brand-mark" aria-hidden="true">
            <svg viewBox="0 0 32 32" fill="none">
              <path d="M3.5 7.5h15v12h-15z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
              <path d="M18.5 12h5l4.5 4.5v3h-9.5z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
              <circle cx="9.5" cy="22.5" r="2.5" fill="#E8A548" stroke="currentColor" strokeWidth="1.5" />
              <circle cx="24" cy="22.5" r="2.5" fill="#E8A548" stroke="currentColor" strokeWidth="1.5" />
            </svg>
          </span>
          <span className="td-auth-wordmark">truck<span>desk</span></span>
        </Link>

        <div className="td-auth-brand-copy">
          <p className="td-auth-eyebrow"><span /> TRANSPORT OPERATIONS, IN ONE PLACE</p>
          <h1>Keep your business moving. <em>Keep the details clear.</em></h1>
          <p className="td-auth-brand-description">
            One workspace for your trucks, drivers, trips, freight collections, expenses and settlements.
          </p>
        </div>

        <div className="td-auth-proof">
          <div className="td-auth-proof-icon" aria-hidden="true">✓</div>
          <div>
            <strong>Built around real transport work</strong>
            <span>Clear records. Better visibility. More control.</span>
          </div>
        </div>
        <div className="td-auth-panel-footer">
          <span>© Truck Desk</span>
          <span>Transport operations, made clearer.</span>
        </div>
      </section>

      <section className="td-auth-form-panel">
        <div className="td-auth-mobile-brand">
          <Link href="/" className="td-auth-brand" aria-label="Truck Desk home">
            <span className="td-auth-brand-mark" aria-hidden="true">
              <svg viewBox="0 0 32 32" fill="none">
                <path d="M3.5 7.5h15v12h-15z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
                <path d="M18.5 12h5l4.5 4.5v3h-9.5z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
                <circle cx="9.5" cy="22.5" r="2.5" fill="#E8A548" stroke="currentColor" strokeWidth="1.5" />
                <circle cx="24" cy="22.5" r="2.5" fill="#E8A548" stroke="currentColor" strokeWidth="1.5" />
              </svg>
            </span>
            <span className="td-auth-wordmark">truck<span>desk</span></span>
          </Link>
        </div>

        <div className="td-auth-form-wrap">
          <div className="td-auth-form-heading">
            <p className="td-auth-form-kicker">{isSignUp ? "GET STARTED" : "WELCOME BACK"}</p>
            <h2>{isSignUp ? "Create your workspace" : "Sign in to your workspace"}</h2>
            <p>{isSignUp ? "Set up your access and bring your transport records together." : "Pick up where you left off. Your transport operations are right where you need them."}</p>
          </div>
          <div className="td-auth-clerk">{children}</div>
          <p className="td-auth-legal">
            By continuing, you agree to our <Link href="/terms-of-service">Terms</Link> and <Link href="/privacy-policy">Privacy Policy</Link>.
          </p>
        </div>
        <div className="td-auth-form-footer">
          <Link href="/">← Back to Truck Desk</Link>
          <span>Secure sign-in powered by Clerk</span>
        </div>
      </section>
    </main>
  );
}

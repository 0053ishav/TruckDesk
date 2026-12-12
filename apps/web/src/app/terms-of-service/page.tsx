import type { Metadata } from "next";
import { LegalPage } from "@/components/site-chrome";

export const metadata: Metadata = {
  title: "Terms of Service | Truck Desk",
  description: "Read the terms that apply when using the Truck Desk website and mobile application.",
};

export default function TermsOfServicePage() {
  return (
    <LegalPage
      eyebrow="Terms of service"
      title="Clear records. Clear responsibilities."
      description="These terms explain the ground rules for using Truck Desk and the limits of what the service provides."
    >
      <section>
        <h2>1. Agreement and eligibility</h2>
        <p>These Terms of Service apply when you access or use the Truck Desk website or mobile application. By using Truck Desk, you agree to these terms. If you use Truck Desk for a business or another person, you confirm that you are authorized to do so.</p>
        <p>Truck Desk is designed for transport business owners and authorized operators. Access, features and account creation may be limited during the pilot and may change as the product develops.</p>
      </section>

      <section>
        <h2>2. What Truck Desk provides</h2>
        <p>Truck Desk provides tools to organize truck and driver details and maintain operational records, which may include trips, freight agreed, collections received, trip expenses and driver settlements. Feature availability may differ between the mobile application and website.</p>
        <p>Truck Desk is an independent software product. It is not a government service, transport authority, bank, insurer, tax adviser or payment processor.</p>
      </section>

      <section>
        <h2>3. Your records and account</h2>
        <ul>
          <li>Provide accurate information and update records when circumstances change.</li>
          <li>Keep your account credentials secure and promptly report suspected unauthorized access.</li>
          <li>Only enter information that you own or are authorized to use, including driver and employee information.</li>
          <li>Do not share account access with people who are not authorized to use your workspace.</li>
          <li>Maintain separate business records and backups appropriate to your needs.</li>
        </ul>
        <p>You retain responsibility for the information you enter and for checking that records are complete and correct.</p>
      </section>

      <section>
        <h2>4. Operational and financial information</h2>
        <p>Truck Desk organizes information entered by users. Calculations such as freight outstanding, recorded expenses, driver balances or estimated trip contribution are based on those records and are provided as operational aids.</p>
        <p>These calculations are not audited accounts, financial statements, tax calculations, legal advice or a guarantee of profit. An estimated trip contribution is not the same as net business profit. A saved payment entry is not proof that a bank transfer or official payment settled successfully.</p>
      </section>

      <section>
        <h2>5. No government status or payment processing</h2>
        <p>Truck Desk does not determine whether a vehicle is legally compliant, guarantee the accuracy or availability of an external government service, or process government fees, taxes or challan payments. Where the product links to an external service, you are responsible for reviewing the destination and completing any transaction directly with that provider.</p>
      </section>

      <section>
        <h2>6. Acceptable use</h2>
        <p>You must not:</p>
        <ul>
          <li>use Truck Desk for unlawful, fraudulent or deceptive activity;</li>
          <li>attempt to access another person&apos;s account, workspace or records without authorization;</li>
          <li>probe, disrupt, reverse engineer or interfere with the service or its security, except where applicable law permits;</li>
          <li>upload malicious code or content that infringes another person&apos;s rights;</li>
          <li>use Truck Desk as a substitute for statutory records, professional advice or official verification.</li>
        </ul>
      </section>

      <section>
        <h2>7. Availability and changes</h2>
        <p>Truck Desk may be updated, changed, suspended or temporarily unavailable for maintenance, security, operational or other reasons. During the pilot, features may be incomplete and support or availability may be limited. We will take reasonable steps to avoid unnecessary disruption, but uninterrupted or error-free service is not guaranteed.</p>
        <p>Mobile records may be stored locally and supported records may synchronize when the app is online. You should not assume that every local change has synchronized until the application confirms the relevant state.</p>
      </section>

      <section>
        <h2>8. Intellectual property</h2>
        <p>Truck Desk and its software, branding, design and original content are owned by or licensed to the Truck Desk project. These terms give you a limited, revocable, non-transferable right to use the service for your internal business operations. You retain your rights to the records and content you submit.</p>
      </section>

      <section>
        <h2>9. Suspension or termination</h2>
        <p>We may restrict or suspend access where reasonably necessary to protect users, investigate misuse, comply with law or address a security risk. You may stop using Truck Desk at any time. Requests concerning account closure or deletion can be made through the Truck Desk support channel.</p>
      </section>

      <section>
        <h2>10. Disclaimers and liability</h2>
        <p>To the extent permitted by applicable law, Truck Desk is provided on an “as available” basis without a promise that it will be uninterrupted, error-free or suitable for every business requirement. You remain responsible for operational decisions, statutory compliance, official transactions and independent verification of important records.</p>
        <p>Nothing in these terms excludes or limits a right or liability that cannot lawfully be excluded or limited. To the extent permitted by law, Truck Desk is not responsible for indirect or consequential losses arising from reliance on user-entered records, service interruptions or external services.</p>
      </section>

      <section>
        <h2>11. Changes to these terms</h2>
        <p>We may revise these terms as the product evolves. The current version will be published on this page with a revised “Last updated” date. Where required by law, we will provide additional notice of material changes.</p>
      </section>

      <section>
        <h2>12. Contact</h2>
        <p>For questions about these terms, contact the Truck Desk team through the support channel provided with your account or service access.</p>
      </section>
    </LegalPage>
  );
}

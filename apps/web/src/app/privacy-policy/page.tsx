import type { Metadata } from "next";
import { LegalPage } from "@/components/site-chrome";

export const metadata: Metadata = {
  title: "Privacy Policy | Truck Desk",
  description: "Learn how Truck Desk handles account, fleet, trip and business information.",
};

export default function PrivacyPolicyPage() {
  return (
    <LegalPage
      eyebrow="Privacy"
      title="Your business data deserves care."
      description="This policy explains what Truck Desk information may be collected, how it is used, and the choices available to you."
    >
      <section>
        <h2>1. About this policy</h2>
        <p>Truck Desk is a transport operations and management tool for truck owners and small transport businesses. It helps organize fleet details and operational records. This policy applies to the Truck Desk website and mobile application.</p>
        <p>Truck Desk is an independent product. It is not affiliated with a government department, transport authority, bank, or payment provider.</p>
      </section>

      <section>
        <h2>2. Information we handle</h2>
        <p>Depending on the features you use, Truck Desk may handle these categories of information:</p>
        <ul>
          <li><strong>Account information:</strong> your authentication identifier and account details provided through our sign-in provider, such as your email address.</li>
          <li><strong>Workspace information:</strong> your name, business or workspace name, and workspace membership details.</li>
          <li><strong>Fleet information:</strong> truck registration details, vehicle descriptions, driver names, phone numbers and notes that you choose to enter.</li>
          <li><strong>Operational records:</strong> trip routes and dates, agreed freight, freight collections, trip expenses, driver settlement amounts, payment entries and related notes.</li>
          <li><strong>Technical information:</strong> information needed to authenticate sessions, keep the service secure, diagnose errors and synchronize supported records.</li>
          <li><strong>Files:</strong> documents or receipts that you choose to upload when an upload feature is available.</li>
        </ul>
        <p>Please enter only information you are authorized to provide. Avoid adding unnecessary personal or sensitive information to notes.</p>
      </section>

      <section>
        <h2>3. How we use information</h2>
        <p>We use information to:</p>
        <ul>
          <li>create and secure your account and workspace;</li>
          <li>provide fleet, trip and financial record-keeping features;</li>
          <li>save and synchronize supported records between your devices;</li>
          <li>maintain, troubleshoot and improve the service;</li>
          <li>detect misuse, protect users and meet applicable legal obligations.</li>
        </ul>
        <p>Truck Desk does not use your records to claim that a trip, payment, vehicle or compliance status has been independently verified.</p>
      </section>

      <section>
        <h2>4. Local storage and cloud services</h2>
        <p>The mobile application may store operational records locally on your device to support its SQLite-first workflow. Supported records may also synchronize to the Truck Desk cloud workspace. Synchronization depends on connectivity and the feature being supported; do not assume that every device-only record has been backed up.</p>
        <p>Truck Desk uses Clerk for account authentication and Supabase for database and storage infrastructure. These providers process information as needed to provide their services. Their own privacy terms also apply to their processing.</p>
        <p>We apply workspace access controls so that private business records are available only to authorized workspace members. No security measure or internet transmission can be guaranteed to be completely secure.</p>
      </section>

      <section>
        <h2>5. Information we do not ask you to provide</h2>
        <p>Do not enter government portal passwords, one-time passwords (OTPs), bank login credentials, card details or other payment credentials into Truck Desk. Truck Desk does not process government payments or log in to government portals on your behalf.</p>
      </section>

      <section>
        <h2>6. Sharing and disclosure</h2>
        <p>We do not sell personal information. Information may be processed by infrastructure providers that help operate Truck Desk, disclosed when required by law, or shared when necessary to protect the service, its users or another person&apos;s rights. We do not make your private workspace records public.</p>
      </section>

      <section>
        <h2>7. Retention and deletion</h2>
        <p>Information is retained for as long as needed to provide the service, maintain your workspace and meet legitimate operational or legal requirements. You may request access, correction or deletion of information associated with your account through the Truck Desk support channel. We may need to verify your identity before acting on a request.</p>
        <p>Some information may remain temporarily in backups or records we are required to retain. Deletion from active systems may not immediately remove every backup copy.</p>
      </section>

      <section>
        <h2>8. Your responsibilities</h2>
        <p>Keep your sign-in credentials secure, use accurate records, and make sure you have permission to enter information about drivers, employees or other people. You are responsible for maintaining any separate records or backups required for your business.</p>
      </section>

      <section>
        <h2>9. Changes to this policy</h2>
        <p>We may update this policy as Truck Desk changes. The updated version will be published on this page with a revised “Last updated” date. Continued use after an update means the revised policy applies to future use, subject to applicable law.</p>
      </section>

      <section>
        <h2>10. Contact</h2>
        <p>For privacy questions or requests, contact the Truck Desk team through the support channel provided with your account or service access.</p>
      </section>
    </LegalPage>
  );
}

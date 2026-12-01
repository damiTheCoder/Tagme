import type { Metadata } from "next";
import { LegalShell } from "@/components/marketing/legal-shell";

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "https://www.usetagly.link";

export const metadata: Metadata = {
  title: "Privacy Policy | Tagly",
  description:
    "How Tagly collects, uses, shares, and deletes your data when you connect a WhatsApp Business Account and use the AI ordering service.",
  alternates: {
    canonical: `${APP_URL}/privacy`,
  },
  openGraph: {
    title: "Privacy Policy | Tagly",
    description:
      "How Tagly collects, uses, shares, and deletes your data when you connect a WhatsApp Business Account.",
    url: `${APP_URL}/privacy`,
    siteName: "Tagly",
    type: "website",
  },
};

export default function PrivacyPolicyPage() {
  return (
    <LegalShell title="Privacy Policy" updated="1 December 2026">
      <p>
        Tagly (&ldquo;Tagly&rdquo;, &ldquo;we&rdquo;, &ldquo;us&rdquo;) provides an AI
        sales agent that answers customer messages, shows your products, and takes
        orders on WhatsApp and other chat channels. This Privacy Policy explains what
        we collect, why we collect it, who we share it with, and how you can have it
        deleted.
      </p>
      <p>
        It applies to the Tagly website, the Tagly dashboard, and the messaging
        services that connect to your shop. By using Tagly, you agree to the
        practices described here.
      </p>

      <h2>1. Who we are</h2>
      <p>
        Tagly is the data controller for the account information you give us. When
        you connect a WhatsApp Business Account, you are the business that controls
        your customers&rsquo; messages, and Tagly acts as a service provider that
        processes those messages on your instructions.
      </p>

      <h2>2. Information we collect</h2>

      <h3>Account information</h3>
      <p>
        When you sign up or log in with Facebook, we receive basic profile
        information from Meta, such as your name, email address, and Facebook user
        ID. We also store the shop details you enter, such as your business name,
        slug, and contact preferences.
      </p>

      <h3>WhatsApp Business Account data</h3>
      <p>
        When you connect WhatsApp through Facebook Login, Meta gives us permission
        to read the business assets you approve. We collect and store:
      </p>
      <ul>
        <li>
          Your WhatsApp Business Account ID, phone number ID, verified business
          name, and display phone number.
        </li>
        <li>
          A WhatsApp access token that lets us send and receive messages on your
          behalf. We exchange the short-lived login token for a long-lived token and
          store it encrypted at rest with our database provider.
        </li>
        <li>
          Connection details such as when the account was connected and the reason a
          connection ended.
        </li>
      </ul>

      <h3>Customer messages and orders</h3>
      <p>
        To provide the service, we process the messages your customers send to your
        WhatsApp number. This includes the message text, any images or files they
        send, their WhatsApp phone number, timestamps, and delivery status. We also
        store the orders, carts, and product questions created from those
        conversations so you can fulfil them from your dashboard.
      </p>

      <h3>Payment information</h3>
      <p>
        Payments are processed by third-party payment providers. We receive the
        status of a payment and the order it relates to, but we do not collect or
        store full card numbers or bank credentials.
      </p>

      <h3>Technical and usage data</h3>
      <p>
        We collect limited technical information such as log data, IP address,
        browser and device type, and actions taken in the dashboard. We use this to
        keep the service secure, diagnose errors, and understand which features are
        used.
      </p>

      <h2>3. How we use your information</h2>
      <ul>
        <li>
          <strong>Provide the service.</strong> Generate replies, search your
          catalog, show product images, and take orders in your customers&rsquo;
          chats.
        </li>
        <li>
          <strong>Manage your WhatsApp connection.</strong> Subscribe your WhatsApp
          Business Account to our app, send and receive messages, and refresh or
          replace credentials when needed.
        </li>
        <li>
          <strong>Process orders and payments.</strong> Show orders in your
          dashboard, update stock and revenue, and reconcile payment results.
        </li>
        <li>
          <strong>Support and communicate.</strong> Respond to your requests, send
          service notices, and help you resolve connection problems.
        </li>
        <li>
          <strong>Safety and compliance.</strong> Detect abuse, spam, and fraud;
          enforce our Terms of Service; and comply with applicable law and Meta
          platform requirements.
        </li>
      </ul>
      <p>
        Where required, we rely on the performance of our contract with you, our
        legitimate interests in operating and securing the service, your consent, or
        compliance with a legal obligation.
      </p>

      <h2>4. AI processing and model training</h2>
      <p>
        To answer customer messages, we send the relevant conversation content to
        third-party AI model providers, such as DeepSeek, OpenAI, or Google. These
        providers process the content only to generate a response for that request.
        We configure our integrations and rely on contractual terms that prohibit
        using your data or your customers&rsquo; messages to train their models.
      </p>
      <p>
        We do not sell your data, and we do not use your data or your customers&rsquo;
        messages to train our own AI models. We may review a small number of
        conversations internally to debug a specific issue you report, and we remove
        or redact personal details where possible.
      </p>

      <h2>5. How we share information</h2>
      <p>
        We do not sell or rent personal information. We share it only with service
        providers who help us run Tagly, and only as much as they need:
      </p>
      <ul>
        <li>
          <strong>Meta and WhatsApp.</strong> To deliver messages through the
          WhatsApp Business Platform and keep your account subscribed.
        </li>
        <li>
          <strong>AI providers.</strong> To generate replies, as described above.
        </li>
        <li>
          <strong>Payment processors.</strong> To create payment links and confirm
          that an order was paid.
        </li>
        <li>
          <strong>Infrastructure providers.</strong> Hosting, database, logging, and
          email delivery providers that store data on our behalf under data
          processing terms.
        </li>
        <li>
          <strong>Legal and safety.</strong> Where we are required by law, or where
          disclosure is necessary to protect the rights, safety, or property of
          Tagly, our users, or the public.
        </li>
        <li>
          <strong>Business transfers.</strong> If Tagly is merged, acquired, or sells
          assets, information may transfer as part of that transaction, subject to
          this policy.
        </li>
      </ul>

      <h2>6. Data retention</h2>
      <p>
        We keep account information and conversation history for as long as your shop
        is active, so your dashboard and order history keep working. If you
        disconnect WhatsApp, we delete the stored access token immediately. If you
        close your account or ask us to delete your data, we delete or anonymise it
        within 30 days, except where we must keep records for legal, tax, fraud
        prevention, or dispute resolution purposes, or where our infrastructure
        provider retains short-lived backups before they rotate.
      </p>

      <h2 id="data-deletion">7. Deleting your data</h2>
      <p>
        You can remove Tagly&rsquo;s access at any time, in either of these ways:
      </p>
      <ol>
        <li>
          In the Tagly dashboard, open <strong>WhatsApp</strong> and choose{" "}
          <strong>Disconnect</strong>. This deletes your stored access token and stops
          all message processing immediately. You can also remove Tagly from your
          connected apps in Meta Business Settings.
        </li>
        <li>
          Email{" "}
          <a href="mailto:support@usetagly.link?subject=Data%20deletion%20request">
            support@usetagly.link
          </a>{" "}
          from the address associated with your account and ask for full deletion. We
          will confirm once your account, connections, catalog, and conversation data
          have been removed.
        </li>
      </ol>
      <p>
        Disconnecting WhatsApp does not delete orders you have already fulfilled. Ask
        us if you want those removed as well.
      </p>

      <h2>8. Security</h2>
      <p>
        We use industry-standard measures to protect your data, including encrypted
        transport, access controls, and keeping WhatsApp tokens on the server only,
        never in the browser. No method of transmission or storage is completely
        secure, so we cannot guarantee absolute security, but we investigate and
        notify affected users of any breach that is likely to put their data at risk.
      </p>

      <h2>9. International transfers</h2>
      <p>
        Tagly and its providers may process data in countries other than yours,
        including the United States. Where we transfer personal data across borders,
        we rely on appropriate safeguards such as standard contractual clauses.
      </p>

      <h2>10. Children</h2>
      <p>
        Tagly is a business tool and is not intended for anyone under 18. We do not
        knowingly collect personal information from children.
      </p>

      <h2>11. Your rights</h2>
      <p>
        Depending on where you live, you may have the right to access, correct,
        export, restrict, or delete the personal information we hold about you, and to
        object to certain processing. To exercise any of these rights, email{" "}
        <a href="mailto:support@usetagly.link">support@usetagly.link</a>. We may need
        to verify your identity before acting on a request, and we will respond within
        the timeframe required by applicable law.
      </p>

      <h2>12. Changes to this policy</h2>
      <p>
        We may update this Privacy Policy as the service evolves or as the law
        changes. When we make a material change, we will post the new version here
        with a new &ldquo;last updated&rdquo; date and, where appropriate, notify you
        by email or in the dashboard. Continuing to use Tagly after an update means
        you accept the revised policy.
      </p>

      <h2 id="contact">13. Contact us</h2>
      <p>
        Questions about this policy or your data? Email{" "}
        <a href="mailto:support@usetagly.link">support@usetagly.link</a> and we will
        get back to you.
      </p>
    </LegalShell>
  );
}

import type { Metadata } from "next";
import { LegalShell } from "@/components/marketing/legal-shell";

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "https://www.usetagly.link";

export const metadata: Metadata = {
  title: "Terms of Service | Tagly",
  description:
    "The terms that govern your use of Tagly, including acceptable use on WhatsApp, beta billing, liability, and account termination.",
  alternates: {
    canonical: `${APP_URL}/terms`,
  },
  openGraph: {
    title: "Terms of Service | Tagly",
    description:
      "The terms that govern your use of Tagly's AI ordering service on WhatsApp.",
    url: `${APP_URL}/terms`,
    siteName: "Tagly",
    type: "website",
  },
};

export default function TermsOfServicePage() {
  return (
    <LegalShell title="Terms of Service" updated="1 December 2026">
      <p>
        These Terms of Service (&ldquo;Terms&rdquo;) are an agreement between you and
        Tagly (&ldquo;Tagly&rdquo;, &ldquo;we&rdquo;, &ldquo;us&rdquo;) for the use of
        the Tagly website, dashboard, and AI ordering service. Please read them
        carefully. By creating an account or connecting a WhatsApp Business Account,
        you accept these Terms.
      </p>

      <h2>1. The service</h2>
      <p>
        Tagly is an AI sales agent that replies to your customers&rsquo; messages,
        shows your products, answers questions, and takes orders on chat channels such
        as WhatsApp. You remain responsible for your shop: the products, prices,
        stock, delivery promises, and customer service you offer.
      </p>
      <p>
        The service depends on third-party platforms, including Meta&rsquo;s WhatsApp
        Business Platform, AI model providers, and payment processors. Their rules and
        availability affect what Tagly can do.
      </p>

      <h2>2. Accounts</h2>
      <p>
        You must be at least 18 years old and able to enter a binding contract. You
        must provide accurate account information, keep your login secure, and tell us
        promptly if you believe your account has been accessed without permission. You
        are responsible for activity that happens under your account.
      </p>
      <p>
        If you connect a WhatsApp Business Account, you confirm that you are
        authorised to manage that account and its phone number.
      </p>

      <h2>3. Acceptable use</h2>
      <p>You agree not to use Tagly to:</p>
      <ul>
        <li>
          Send spam, unsolicited bulk messages, or messages to people who have not
          agreed to hear from your business.
        </li>
        <li>
          Break the WhatsApp Business Terms of Service, the WhatsApp Business
          Messaging Policy, the Meta Platform Terms, or any other policy that applies
          to your WhatsApp Business Account.
        </li>
        <li>
          Promote or sell illegal goods or services, or content that is fraudulent,
          deceptive, hateful, harassing, or otherwise unlawful.
        </li>
        <li>
          Impersonate another person or business, or misrepresent your products,
          prices, or delivery timelines.
        </li>
        <li>
          Attempt to reverse engineer, overload, scrape, or gain unauthorised access to
          Tagly or other users&rsquo; data.
        </li>
        <li>
          Upload malware, or use the service in a way that interferes with other
          customers or with Meta&rsquo;s systems.
        </li>
      </ul>
      <p>
        You are responsible for making sure your customers receive the messages you
        send through Tagly, including obtaining any consent required by WhatsApp or
        applicable law.
      </p>

      <h2>4. Your content and customer data</h2>
      <p>
        You keep ownership of your catalog, business information, and the content you
        upload. You grant Tagly a limited licence to store, process, and transmit that
        content so we can provide the service, including sending product details and
        images to your customers.
      </p>
      <p>
        You are responsible for the messages your customers send to your business
        number and for having a lawful basis to process them. Our{" "}
        <a href="/privacy">Privacy Policy</a> explains how we handle that data and how
        to have it deleted.
      </p>

      <h2>5. Orders, payments, and AI output</h2>
      <p>
        Tagly helps customers place orders, but it does not fulfil them. You are
        responsible for confirming stock, collecting payment, delivering goods, and
        handling refunds, returns, and customer complaints.
      </p>
      <p>
        Payments are handled by third-party payment providers under their own terms.
        We are not a party to the transaction between you and your customer.
      </p>
      <p>
        AI-generated replies can be inaccurate or incomplete. Review your catalog and
        product details, and handle any conversation that needs human judgement
        yourself. Tagly does not provide legal, financial, medical, or other
        professional advice.
      </p>

      <h2>6. Fees and beta terms</h2>
      <p>
        Tagly is currently in <strong>beta</strong> and is{" "}
        <strong>free for early adopters</strong>. We may introduce paid plans later.
        If we do, we will tell you in advance, and we will give at least 30 days&rsquo;
        notice before any charge applies to your account. You will never be charged
        without agreeing to a paid plan.
      </p>
      <p>
        Charges from third parties, such as Meta&rsquo;s WhatsApp conversation fees,
        payment processing fees, or your own hosting costs, are your responsibility.
      </p>

      <h2>7. Availability and changes to the service</h2>
      <p>
        We work to keep Tagly available, but we do not guarantee uninterrupted or
        error-free service. We may change, suspend, or discontinue features, including
        during beta, to improve the product or to comply with third-party
        requirements.
      </p>

      <h2>8. Third-party services and Meta</h2>
      <p>
        Tagly connects to services we do not control, including Meta&rsquo;s APIs,
        WhatsApp, AI providers, and payment processors. We are not responsible for
        outages, errors, rate limits, review decisions, policy changes, account
        restrictions, or pricing changes made by those providers. If Meta changes its
        rules and a feature of Tagly can no longer work as described, we may modify or
        remove that feature.
      </p>

      <h2>9. Disclaimers</h2>
      <p>
        To the maximum extent permitted by law, the service is provided &ldquo;as
        is&rdquo; and &ldquo;as available&rdquo;, without warranties of any kind,
        whether express or implied, including implied warranties of merchantability,
        fitness for a particular purpose, and non-infringement. We do not warrant that
        the service will meet every requirement of your business or of Meta&rsquo;s
        review processes.
      </p>

      <h2>10. Limitation of liability</h2>
      <p>
        To the maximum extent permitted by law, Tagly is not liable for indirect,
        incidental, special, consequential, or punitive damages, or for lost profits,
        revenue, sales, data, or goodwill, arising out of or related to your use of the
        service. We are not liable for downtime, errors, restrictions, or policy
        changes affecting Meta&rsquo;s APIs, WhatsApp, AI providers, payment
        processors, or other third-party services.
      </p>
      <p>
        Our total liability for any claim relating to the service is limited to the
        greater of the amount you paid Tagly in the twelve months before the claim, or
        ₦10,000 (which may exceed what you paid while the service is free). Nothing in
        these Terms limits liability that cannot be limited under applicable law.
      </p>

      <h2>11. Termination</h2>
      <p>
        You may stop using Tagly at any time, and you can disconnect WhatsApp from the
        dashboard. We may suspend or terminate your access if you violate these Terms,
        the WhatsApp Terms of Service, the WhatsApp Business Messaging Policy, or the
        Meta Platform Terms; if you use the service for illegal or harmful activity;
        if we are required to do so by law or by a platform provider; or if your
        account poses a risk to Tagly or other users.
      </p>
      <p>
        When an account is terminated, we remove the WhatsApp connection, delete the
        stored access token, and handle your data as described in our{" "}
        <a href="/privacy">Privacy Policy</a>. Sections that by their nature should
        survive termination, including ownership, disclaimers, limitation of
        liability, and governing law, will continue to apply.
      </p>

      <h2>12. Governing law</h2>
      <p>
        These Terms are governed by the laws of the Federal Republic of Nigeria,
        without regard to conflict of law rules. Any dispute will be handled by the
        competent courts of Nigeria, unless the law where you live gives you the right
        to bring a claim locally.
      </p>

      <h2>13. Changes to these Terms</h2>
      <p>
        We may update these Terms from time to time. When we make a material change, we
        will post the new version here with a new &ldquo;last updated&rdquo; date and,
        where appropriate, notify you by email or in the dashboard. If you continue to
        use Tagly after the update, you accept the revised Terms.
      </p>

      <h2>14. Contact</h2>
      <p>
        Questions about these Terms? Email{" "}
        <a href="mailto:support@usetagly.link">support@usetagly.link</a>.
      </p>
    </LegalShell>
  );
}

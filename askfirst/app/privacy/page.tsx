import type { Metadata } from "next";
import LegalPage from "../LegalPage";
import { SUPPORT_EMAIL } from "../SiteFooter";

export const metadata: Metadata = { title: "Privacy policy · AskFirst" };

export default function Privacy() {
  return (
    <LegalPage title="Privacy policy" updated="2 December 2026">
      <p>
        AskFirst (“we”, “us”) helps people check whether a message, call or website is a scam. This policy explains what we
        collect, why, and your choices. In short: <strong>we don’t keep what you ask us to check.</strong>
      </p>

      <h2>What you send us to check</h2>
      <p>
        When you check a screenshot, text or description, we send it to our AI provider (Anthropic) to get an answer, then
        discard it. We do not save the screenshot or text, and we don’t use it to train AI. Anthropic processes it under its
        commercial terms, which do not allow training on this data, and may keep it for a short time for safety and abuse
        checks. Please never send passwords, full card numbers or bank codes. You never need to.
      </p>

      <h2>What we do keep</h2>
      <ul>
        <li><strong>Account details:</strong> your email address, and your name if you sign in with Google.</li>
        <li><strong>Plan details:</strong> whether you are on a trial or paid plan. Stripe handles your card; we never see or store card numbers.</li>
        <li><strong>Usage counts:</strong> how many checks were made and the result (for example “scam” or “looks OK”), with the date. Not the content.</li>
        <li><strong>Family links:</strong> the first name you give a parent, their check results, the family safe word and (if you add it) their email address, so the family features work.</li>
        <li><strong>AskFirst Shield (browser add-on):</strong> to check a website, Shield sends us only its name (for example “example.com”). If it blocks a site and the computer is connected to a family plan, we record the website name and the time for that family’s activity list. Shield never reads page content, what you type, or your browsing history.</li>
        <li><strong>Emails forwarded to our check address:</strong> we read the email to answer it, then delete it from our side. Our email provider keeps received emails for up to 30 days.</li>
        <li><strong>Cookies:</strong> a few small cookies that keep you signed in, remember a family link and count free checks. No advertising cookies.</li>
      </ul>

      <h2>Why we use it</h2>
      <p>
        To run the service, count free checks, prevent abuse, take payments, email you sign-in links and scam alerts, and
        understand in total how many people use AskFirst. We don’t sell your data and don’t show ads.
      </p>

      <h2>Who helps us run AskFirst</h2>
      <ul>
        <li>Anthropic (AI answers)</li>
        <li>Vercel (website hosting)</li>
        <li>Upstash (database for accounts and counts)</li>
        <li>Stripe (payments)</li>
        <li>Google (optional “Continue with Google” sign-in)</li>
        <li>Resend (sending and receiving emails)</li>
        <li>RDAP public registry lookups (how old a website is; only the website name is sent)</li>
      </ul>
      <p>These companies may process data in the United States and other countries.</p>

      <h2>How long we keep it</h2>
      <p>
        Account and plan details are kept while you have an account. Check results are kept for up to 12 months. Payment
        records are kept as long as tax law requires.
      </p>

      <h2>Your choices</h2>
      <p>
        You can cancel your plan anytime from your account page. To see, correct or delete your data, email{" "}
        <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> and we’ll reply within 30 days. AskFirst is not meant for
        children under 13.
      </p>

      <h2>Changes</h2>
      <p>If we change this policy in a big way, we’ll email account holders before it takes effect.</p>
    </LegalPage>
  );
}

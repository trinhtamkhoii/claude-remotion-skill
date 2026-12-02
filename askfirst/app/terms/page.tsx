import type { Metadata } from "next";
import Link from "next/link";
import LegalPage from "../LegalPage";
import { SUPPORT_EMAIL } from "../SiteFooter";
import { config, PLANS, type Tier } from "@/lib/config";

export const metadata: Metadata = { title: "Terms of service · AskFirst" };

function price(tier: Tier): string {
  const p = PLANS[tier];
  const who = p.parents === 1 ? "1 parent" : `up to ${p.parents} parents`;
  return `${p.name} (${who}) costs US$${(p.monthlyCents / 100).toFixed(2)} per month or US$${p.yearlyCents / 100} per year`;
}

export default function Terms() {
  return (
    <LegalPage title="Terms of service" updated="2 December 2026">
      <p>By using AskFirst at askfirst.now you agree to these terms. Please read them; they’re short.</p>

      <h2>What AskFirst is</h2>
      <p>
        AskFirst uses AI to give a quick opinion on whether a message, call, website or shop looks like a scam.{" "}
        <strong>It is guidance, not a guarantee.</strong> It can be wrong. It is not financial, legal or security advice,
        and it is not a bank, the police or an emergency service. Before you pay, share details or click, check with the
        company directly using a phone number or website you already trust.
      </p>

      <h2>Free checks, trial and plans</h2>
      <ul>
        <li>Anyone can make {config.freeChecks} free checks. After that you need an account.</li>
        <li>
          {price("solo")}. {price("family")}. Both start with a {config.trialDays}-day free trial. We ask for a card to start
          the trial but charge nothing until it ends.
        </li>
        <li>
          If you don’t cancel before the trial ends, your plan starts and renews automatically each month or year until you
          cancel. We’ll email you before the trial ends.
        </li>
        <li>You can cancel anytime from your account page. See <Link href="/refund">Refunds &amp; cancelling</Link>.</li>
        <li>Each plan covers you plus the number of parents shown above, each invited with a family link. Fair use limits apply (currently {config.dailyLimit} checks per person per day) to keep the service affordable.</li>
        <li>Prices are in US dollars. Your bank may add fees for paying in a foreign currency.</li>
      </ul>

      <h2>Fair use</h2>
      <p>
        Don’t use AskFirst to break the law, to build or test scams, to overload the service, or to resell it. Don’t upload
        other people’s private information you have no right to share. We may suspend accounts that break these rules.
      </p>

      <h2>Liability</h2>
      <p>
        We work hard to give good answers, but we can’t promise AskFirst will catch every scam. To the extent the law allows,
        we are not responsible for losses that come from relying on an answer, and our total liability is limited to the
        amount you paid us in the 12 months before the claim. Nothing in these terms limits rights you have under consumer
        law that can’t be excluded, including the Australian Consumer Law.
      </p>

      <h2>Changes and ending</h2>
      <p>
        We may update these terms or the service. If we make a big change to price or terms, we’ll email you at least 30
        days before and you can cancel. You can stop using AskFirst anytime.
      </p>

      <h2>Contact</h2>
      <p>
        Questions? Email <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>. AskFirst is run from Australia, and these
        terms are governed by Australian law.
      </p>
    </LegalPage>
  );
}

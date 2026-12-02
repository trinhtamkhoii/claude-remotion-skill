import type { Metadata } from "next";
import Link from "next/link";
import LegalPage from "../LegalPage";
import { SUPPORT_EMAIL } from "../SiteFooter";
import { config } from "@/lib/config";

export const metadata: Metadata = { title: "Refunds and cancelling · AskFirst" };

export default function Refund() {
  return (
    <LegalPage title="Refunds and cancelling" updated="2 December 2026">
      <h2>Cancel anytime, in two taps</h2>
      <p>
        Go to <Link href="/account">My account</Link> → <strong>Manage or cancel plan</strong> → <strong>Cancel</strong>.
        No phone calls, no forms. You keep access until the end of the period you’ve paid for.
      </p>

      <h2>Free trial</h2>
      <p>
        Cancel any time during the {config.trialDays}-day free trial and you pay <strong>nothing</strong>. We email you a
        reminder before the trial ends.
      </p>

      <h2>Refunds</h2>
      <ul>
        <li>
          <strong>Forgot to cancel?</strong> If you email us within 14 days of your first payment (or a yearly renewal), we’ll
          refund it in full. No questions asked.
        </li>
        <li>After that, you can cancel anytime to stop future payments. We don’t refund part-used months or years.</li>
        <li>If something went wrong on our side (for example a double charge), we’ll always fix it and refund it.</li>
      </ul>
      <p>
        Email <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> from the address on your account. Refunds go back to
        the original card, usually within 5–10 business days.
      </p>
    </LegalPage>
  );
}

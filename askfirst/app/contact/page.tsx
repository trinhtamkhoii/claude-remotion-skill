import type { Metadata } from "next";
import Link from "next/link";
import LegalPage from "../LegalPage";
import { SUPPORT_EMAIL } from "../SiteFooter";

export const metadata: Metadata = { title: "Contact · AskFirst" };

export default function Contact() {
  return (
    <LegalPage title="Contact us" updated="2 December 2026">
      <p className="big-note">
        Email <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>. A real person reads every message, usually within one
        business day.
      </p>
      <h2>Need help right now?</h2>
      <ul>
        <li><strong>Sent money or card details to a scammer?</strong> Call your bank using the number on the back of your card, straight away.</li>
        <li><strong>In the US:</strong> report it at reportfraud.ftc.gov, and to the FBI at ic3.gov.</li>
        <li><strong>In Australia:</strong> report it at scamwatch.gov.au or call IDCARE on 1800 595 160.</li>
        <li><strong>In danger?</strong> Call your local emergency number.</li>
      </ul>
      <h2>Your plan</h2>
      <p>
        To change or cancel your plan, go to <Link href="/account">My account</Link>. See also{" "}
        <Link href="/refund">Refunds &amp; cancelling</Link>.
      </p>
    </LegalPage>
  );
}

import Link from "next/link";
import Checker from "./Checker";
import { config } from "@/lib/config";
import { getFamily } from "@/lib/family";
import { getSessionEmail } from "@/lib/session";
import { getUser, hasPlan } from "@/lib/users";
import { getFamilyId } from "@/lib/visitor";

export const dynamic = "force-dynamic";

function Header({ signedIn }: { signedIn: boolean }) {
  return (
    <header className="top">
      <Link className="logo" href="/">
        Ask<span>First</span>
      </Link>
      <Link href="/account">{signedIn ? "My account" : "Sign in"}</Link>
    </header>
  );
}

function ScreenshotHelp() {
  return (
    <details>
      <summary>How do I take a screenshot?</summary>
      <p>
        <strong>iPhone:</strong> press the side button and the volume-up button at the same time, then let go.
        <br />
        <strong>Android:</strong> press the power button and the volume-down button at the same time.
      </p>
      <p>Then come back here and tap the big button.</p>
    </details>
  );
}

export default async function Home() {
  const email = await getSessionEmail();
  const fam = await getFamily(await getFamilyId());
  const parentMode = Boolean(fam && hasPlan(await getUser(fam.ownerEmail)) && !email);
  const monthly = (config.priceMonthlyCents / 100).toFixed(2);
  const yearly = config.priceYearlyCents / 100;

  if (parentMode && fam) {
    return (
      <main className="wrap">
        <Header signedIn={false} />
        <section className="hero">
          <h1>Hi {fam.parentName} 👋</h1>
          <p className="lead">Got a strange message or call? Ask first, before you click, pay or reply.</p>
        </section>
        <Checker parentMode />
        <section className="block">
          <ScreenshotHelp />
          <details>
            <summary>Put AskFirst on my home screen</summary>
            <p>
              <strong>iPhone:</strong> tap the Share button (a square with an arrow), then “Add to Home Screen”.
              <br />
              <strong>Android:</strong> tap the three dots at the top, then “Add to Home screen”.
            </p>
          </details>
          <details>
            <summary>Do you keep what I send?</summary>
            <p>
              No. We check it and throw it away. Your family only sees that you checked something and whether it was a
              scam, never what it was.
            </p>
          </details>
        </section>
        <footer>
          AskFirst gives general guidance using AI and may make mistakes. It is not a bank, the police, or a lawyer. In
          an emergency, call your local emergency number.
        </footer>
      </main>
    );
  }

  return (
    <main className="wrap">
      <Header signedIn={Boolean(email)} />

      <section className="hero">
        <h1>Scammers call Mum when you're not around. AskFirst is.</h1>
        <p className="lead">
          Mum takes a screenshot, taps one big button, and hears in plain words whether it's a scam, in her own
          language. If it is, you get an email straight away.
        </p>
        <div className="row">
          <a className="btn primary" href="#pricing">
            Start {config.trialDays}-day free trial
          </a>
          <a className="btn" href="#check">
            Try it now, free
          </a>
        </div>
      </section>

      <Checker />

      <section className="block">
        <h2>How it works</h2>
        <ol className="steps">
          <li>
            <strong>1. You set it up</strong>
            Start your free trial and we give you a link. Send it to Mum or Dad and they tap it once. No app, no
            password.
          </li>
          <li>
            <strong>2. They tap one button</strong>
            Strange text, email, call or online deal? They take a screenshot and tap “Check a screenshot”.
          </li>
          <li>
            <strong>3. Everyone knows</strong>
            They get a clear answer, read out loud: scam, be careful, or looks OK. If it's a scam, you get an email.
          </li>
        </ol>
      </section>

      <section className="block" id="pricing">
        <div className="card family">
          <h2>AskFirst Family</h2>
          <p className="price">
            <b>${monthly}</b>/month, or ${yearly}/year
          </p>
          <ul className="ticks">
            <li>Unlimited checks for you and up to 2 parents</li>
            <li>An email to you when they find a scam</li>
            <li>Answers in their own language, read out loud</li>
            <li>We never keep what they check</li>
          </ul>
          <Link className="btn primary huge" href="/account">
            Start {config.trialDays}-day free trial
          </Link>
          <p className="hint center">$0 today. Cancel anytime in one tap before the trial ends and you pay nothing.</p>
        </div>
      </section>

      <section className="block">
        <h2>Questions</h2>
        <details>
          <summary>Why not just ask ChatGPT?</summary>
          <p>
            Your parents won't open a chatbot and type a question. AskFirst is one big button, answers out loud in
            their language, and tells you when something's wrong.
          </p>
        </details>
        <details>
          <summary>Do my parents need an app or a password?</summary>
          <p>No. They tap the link you send once, and AskFirst works from then on. They can add it to their home screen.</p>
        </details>
        <ScreenshotHelp />
        <details>
          <summary>Do you keep what they send?</summary>
          <p>
            No. We check it and throw it away. You only see that they checked something and whether it was a scam. Please
            don't send passwords, card numbers or bank codes. You never need to.
          </p>
        </details>
        <details>
          <summary>Is it always right?</summary>
          <p>
            No checker is perfect. If you're unsure, don't pay and don't share details. Call the company using the number
            on your card or their official website, never the number in the message.
          </p>
        </details>
        <details>
          <summary>Someone already sent money. What do I do?</summary>
          <p>
            Call the bank or card company right away using the number on the back of the card. In the US you can also
            report it at reportfraud.ftc.gov.
          </p>
        </details>
      </section>

      <footer>
        AskFirst gives general guidance using AI and may make mistakes. It is not a bank, the police, or a lawyer. In an
        emergency, call your local emergency number.
      </footer>
    </main>
  );
}

import Link from "next/link";
import Checker from "./Checker";
import SiteFooter from "./SiteFooter";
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
        <SiteFooter />
      </main>
    );
  }

  return (
    <main className="wrap">
      <Header signedIn={Boolean(email)} />

      <section className="hero hero-split">
        <div>
          <p className="eyebrow">For families protecting Mum &amp; Dad</p>
          <h1>
            Scammers call Mum when you’re not around. <span className="hl">AskFirst is.</span>
          </h1>
          <p className="lead">
            One big button. Mum screenshots the strange text, taps it, and <strong>hears the answer out loud, in her own
            language</strong>. If it’s a scam, <strong>your phone knows in seconds.</strong>
          </p>
          <div className="row">
            <a className="btn primary" href="#pricing">
              Protect my parents, free for {config.trialDays} days
            </a>
            <a className="btn" href="#check">
              Try it now, no sign-up
            </a>
          </div>
          <p className="hint">No app to install. No password for them to forget. $0 today, cancel in two taps.</p>
        </div>

        <div className="phone" aria-label="Example of AskFirst on a phone">
          <div className="phone-screen">
            <p className="phone-tag">Example</p>
            <div className="sms">
              <b>USPS</b>
              Your parcel is on hold. Pay the $1.99 redelivery fee within 24h: usps-redeliver-help.com
            </div>
            <div className="verdict-demo">
              <span className="badge-demo">🛑 SCAM</span>
              <p>“This is a fake delivery text. USPS never asks for fees by text. Don’t tap the link.”</p>
              <p className="speaker">🔊 Reading out loud…</p>
            </div>
            <div className="alert-demo">
              📩 <b>Email sent to Sarah:</b> Mum just avoided a scam text.
            </div>
          </div>
        </div>
      </section>

      <section className="langs" aria-label="Answers in many languages">
        <p>Answers in their language, automatically</p>
        <div className="lang-row">
          <span lang="en">Is this a scam?</span>
          <span lang="es">¿Es una estafa?</span>
          <span lang="vi">Đây có phải lừa đảo?</span>
          <span lang="zh">这是诈骗吗？</span>
          <span lang="ko">이거 사기인가요?</span>
          <span lang="hi">क्या यह धोखा है?</span>
          <span lang="tl">Scam ba ito?</span>
          <span lang="ar">هل هذا احتيال؟</span>
          <span lang="ru">Это мошенники?</span>
          <span lang="pt">Isso é golpe?</span>
        </div>
      </section>

      <Checker />

      <section className="block">
        <h2>Three things no chatbot does for your parents</h2>
        <div className="usp">
          <div>
            <span className="usp-icon">👆</span>
            <strong>One button, zero typing</strong>
            Screenshot, tap, done. Built for shaky hands and tired eyes: huge text, huge buttons.
          </div>
          <div>
            <span className="usp-icon">🗣️</span>
            <strong>Speaks their language, out loud</strong>
            Vietnamese, Spanish, Chinese, Korean, Hindi and dozens more, picked automatically. Answers read aloud.
          </div>
          <div>
            <span className="usp-icon">📩</span>
            <strong>You’re in the loop</strong>
            The moment they find a scam, you get an email. See every check on your account page, never the private content.
          </div>
        </div>
      </section>

      <section className="block">
        <h2>Catches the scams that target parents</h2>
        <ul className="scam-grid">
          <li>📦 Fake parcel &amp; toll texts</li>
          <li>🏦 “Your bank account is locked”</li>
          <li>📞 “Grandma, I’m in trouble” calls</li>
          <li>🛍️ Fake shops &amp; AI product photos</li>
          <li>💻 Tech-support pop-ups</li>
          <li>💘 Romance &amp; “investment” chats</li>
          <li>🏛️ IRS, Medicare &amp; Social Security</li>
          <li>🎁 “You’ve won a prize”</li>
        </ul>
        <p className="hint">
          Older Americans reported nearly $4.9 billion lost to fraud in 2024 (FBI IC3 Elder Fraud Report). Most of it
          started with one message.
        </p>
      </section>

      <section className="block">
        <h2>How it works</h2>
        <ol className="steps">
          <li>
            <strong>1. You set it up (2 minutes)</strong>
            Start your free trial and we give you a family link. Text it to Mum or Dad. They tap it once. That’s it.
          </li>
          <li>
            <strong>2. They tap one button</strong>
            Strange text, email, call or online deal? Screenshot it and tap “Check a screenshot”. Or just say it out loud.
          </li>
          <li>
            <strong>3. Everyone knows</strong>
            A clear answer, read aloud: scam, be careful, or looks OK, plus exactly what to do next. Scam? You get an email.
          </li>
        </ol>
      </section>

      <section className="block">
        <h2>AskFirst vs. the alternatives</h2>
        <div className="table-wrap">
          <table className="compare">
            <thead>
              <tr>
                <th></th>
                <th className="us">AskFirst</th>
                <th>Chatbots</th>
                <th>Calling you</th>
              </tr>
            </thead>
            <tbody>
              <tr><td>One tap, no typing</td><td className="us">✓</td><td>✗</td><td>✗</td></tr>
              <tr><td>Answers out loud, in their language</td><td className="us">✓</td><td>Sometimes</td><td>✓</td></tr>
              <tr><td>Alerts you when it’s a scam</td><td className="us">✓</td><td>✗</td><td>—</td></tr>
              <tr><td>Checks links &amp; shops live on the web</td><td className="us">✓</td><td>Sometimes</td><td>✗</td></tr>
              <tr><td>Awake at 2am, never busy</td><td className="us">✓</td><td>✓</td><td>✗</td></tr>
              <tr><td>No account or password for parents</td><td className="us">✓</td><td>✗</td><td>✓</td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="block" id="pricing">
        <div className="card family">
          <p className="eyebrow">Less than one coffee a week</p>
          <h2>AskFirst Family</h2>
          <p className="price">
            <b>${monthly}</b>/month, or <b className="small-b">${yearly}</b>/year <span className="save">save $40</span>
          </p>
          <ul className="ticks">
            <li>Covers you and up to 2 parents</li>
            <li>Instant email when they find a scam</li>
            <li>Answers in their own language, read out loud</li>
            <li>Checks links, shops and AI-faked photos</li>
            <li>We never keep what they check</li>
          </ul>
          <Link className="btn primary huge" href="/account">
            Start my {config.trialDays}-day free trial
          </Link>
          <p className="hint center">
            $0 today · Reminder before the trial ends · Cancel in two taps · Forgot to cancel? Full refund within 14 days.
          </p>
        </div>
      </section>

      <section className="block">
        <h2>Questions</h2>
        <details>
          <summary>Why not just ask ChatGPT?</summary>
          <p>
            Your parents won’t open a chatbot and type a question. AskFirst is one big button, answers out loud in their
            language, and tells you when something’s wrong.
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
            don’t send passwords, card numbers or bank codes. You never need to.
          </p>
        </details>
        <details>
          <summary>Is it always right?</summary>
          <p>
            No checker is perfect. If you’re unsure, don’t pay and don’t share details. Call the company using the number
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

      <div className="sticky-cta">
        <a className="btn primary" href="#pricing">
          Protect my parents: {config.trialDays} days free
        </a>
      </div>

      <SiteFooter />
    </main>
  );
}

import Link from "next/link";
import { headers } from "next/headers";
import Checker from "./Checker";
import SiteFooter from "./SiteFooter";
import { DailyRadar, EmailForward, PauseButton, SafeWord } from "./Daily";
import { config, PLANS } from "@/lib/config";
import { getFamily } from "@/lib/family";
import { getSessionEmail } from "@/lib/session";
import { shieldRedis } from "@/lib/shield";
import { langFromHeader, t } from "@/lib/ui";
import { getUser, hasPlan } from "@/lib/users";
import { getFamilyId } from "@/lib/visitor";

export const dynamic = "force-dynamic";

function Header({ signedIn }: { signedIn: boolean }) {
  return (
    <header className="top">
      <Link className="logo" href="/">
        Ask<span>First</span>
      </Link>
      <nav className="top-nav">
        <a href="#how">How it works</a>
        <a href="#pricing">Pricing</a>
        <Link href="/account">{signedIn ? "My account" : "Sign in"}</Link>
      </nav>
    </header>
  );
}

async function blockedCount(): Promise<string> {
  try {
    const n = (await shieldRedis()?.scard("shield:bad")) ?? 0;
    if (n > 1000) return `${Math.floor(n / 1000).toLocaleString("en-US")},000+`;
  } catch {
    /* fall through */
  }
  return "80,000+";
}

export default async function Home() {
  const email = await getSessionEmail();
  const fam = await getFamily(await getFamilyId());
  const parentMode = Boolean(fam && hasPlan(await getUser(fam.ownerEmail)) && !email);
  const lang = langFromHeader((await headers()).get("accept-language"));

  if (parentMode && fam) {
    return (
      <main className="wrap" lang={lang}>
        {/* Lets AskFirst Shield on this computer connect to the family's plan. */}
        <meta name="askfirst-family" content={fam.id} />
        <header className="top">
          <Link className="logo" href="/">
            Ask<span>First</span>
          </Link>
        </header>
        <section className="hero">
          <h1>{t(lang, "hi", { name: fam.parentName })}</h1>
          <p className="lead">{t(lang, "lead")}</p>
        </section>
        <Checker parentMode />
        <PauseButton initialLang={lang} />
        <DailyRadar initialLang={lang} />
        {fam.safeWord && <SafeWord word={fam.safeWord} initialLang={lang} />}
        {config.inboundEmail && fam.parentEmail && <EmailForward address={config.inboundEmail} initialLang={lang} />}
        <section className="block">
          <details>
            <summary>{t(lang, "screenshotHow")}</summary>
            <p>
              <strong>iPhone:</strong> side button + volume up, at the same time.
              <br />
              <strong>Android:</strong> power button + volume down, at the same time.
            </p>
          </details>
          <details>
            <summary>{t(lang, "homeScreen")}</summary>
            <p>
              <strong>iPhone:</strong> Share (□↑) → “Add to Home Screen”.
              <br />
              <strong>Android:</strong> ⋮ → “Add to Home screen”.
            </p>
          </details>
          <details>
            <summary>{t(lang, "keepQ")}</summary>
            <p>{t(lang, "keepA")}</p>
          </details>
        </section>
        <SiteFooter />
      </main>
    );
  }

  const blocked = await blockedCount();
  const solo = PLANS.solo;
  const family = PLANS.family;

  return (
    <main className="wrap wide">
      <Header signedIn={Boolean(email)} />

      <section className="hero hero-split">
        <div>
          <p className="eyebrow">Always-on scam protection for Mum &amp; Dad</p>
          <h1>
            Scammers work every day. <span className="hl">So does AskFirst.</span>
          </h1>
          <p className="lead">
            AskFirst <strong>blocks scam websites before they open</strong>, shuts down fake virus pop-ups, checks any
            text, call or email in seconds, and <strong>alerts you the moment something’s wrong</strong>. All in your
            parent’s own language.
          </p>
          <div className="row">
            <a className="btn primary" href="#pricing">
              Protect my parents, free for {config.trialDays} days
            </a>
            <a className="btn" href="#check">
              Try a check now
            </a>
          </div>
          <p className="hint">No app for them to learn. No password to forget. $0 today, cancel in two taps.</p>
        </div>

        <div className="phone" aria-label="Example of AskFirst blocking a scam">
          <div className="phone-screen">
            <p className="phone-tag">Example</p>
            <div className="sms">
              <b>+1 (555) 014-2290</b>
              USPS: Your parcel is on hold. Pay the $1.99 fee within 24h: usps-redeliver-help.example
            </div>
            <div className="verdict-demo">
              <span className="badge-demo">🛡️ BLOCKED</span>
              <p>“This website is pretending to be USPS. AskFirst stopped it. You haven’t lost anything.”</p>
              <p className="speaker">🔊 Reading out loud…</p>
            </div>
            <div className="alert-demo">
              📩 <b>To Sarah:</b> AskFirst blocked a fake USPS site for Mum. Nothing was paid.
            </div>
          </div>
        </div>
      </section>

      <section className="langs" aria-label="Works in many languages">
        <p>Everything in their language, automatically</p>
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

      <section className="proof">
        <div>
          <b>{blocked}</b>
          <span>scam websites on our block list, updated daily</span>
        </div>
        <div>
          <b>$7.7B</b>
          <span>lost by Americans over 60 in 2025 (FBI)</span>
        </div>
        <div>
          <b>24/7</b>
          <span>protection, even when you can’t pick up</span>
        </div>
      </section>

      <section className="block" id="how">
        <p className="eyebrow">Not a one-time checker</p>
        <h2>Eight layers of protection, working every day</h2>
        <div className="features">
          <div>
            <span className="usp-icon">🛡️</span>
            <strong>Blocks scam websites</strong>
            AskFirst Shield stops {blocked} known scam sites, fake bank and delivery look-alikes, and brand-new fake shops
            before Mum types a thing.
          </div>
          <div>
            <span className="usp-icon">🚫</span>
            <strong>Kills fake virus pop-ups</strong>
            “Your computer is infected, call Microsoft”? Covered with a calm warning in her language, and you get an email.
          </div>
          <div>
            <span className="usp-icon">📷</span>
            <strong>One-tap check for anything</strong>
            Texts, calls, emails, online shops. Screenshot, tap, and hear the answer out loud in seconds.
          </div>
          <div>
            <span className="usp-icon">✋</span>
            <strong>Pause before you pay</strong>
            One big button before gift cards, wires or crypto. Your phone lights up: “Call Mum now.” Stops the
            biggest losses.
          </div>
          <div>
            <span className="usp-icon">🔑</span>
            <strong>Family safe word</strong>
            AI can copy your voice. It can’t copy your family’s secret word. Beats “Grandma, I’m in trouble” calls.
          </div>
          <div>
            <span className="usp-icon">📡</span>
            <strong>Daily Scam Radar</strong>
            Today’s real scam in plain words, plus a 5-second “spot the scam” game. Keeps Mum sharp, every day.
          </div>
          <div>
            <span className="usp-icon">🗣️</span>
            <strong>Speaks her language</strong>
            Vietnamese, Spanish, Chinese, Korean, Tagalog, Hindi and more. The scammers already speak it. Now so does
            her protection.
          </div>
          <div>
            <span className="usp-icon">📬</span>
            <strong>Your weekly family report</strong>
            “This week: 2 scam sites blocked, 1 scam text caught.” Peace of mind, without reading her messages.
          </div>
        </div>
      </section>

      <Checker />

      <section className="block">
        <p className="eyebrow">Fresh every day</p>
        <h2>Today’s scam, live</h2>
        <p className="hint">This is what your parents see each morning, in their own language.</p>
        <DailyRadar compact />
      </section>

      <section className="block">
        <h2>Set up in 2 minutes. They never log in.</h2>
        <ol className="steps">
          <li>
            <strong>1. Start your free trial</strong>
            Pick a plan. $0 today. We remind you before the trial ends.
          </li>
          <li>
            <strong>2. Send Mum her link</strong>
            She taps it once on her phone. On her computer, add AskFirst Shield in one click.
          </li>
          <li>
            <strong>3. Relax</strong>
            Scams get blocked or explained in her language. Anything serious, you hear about it straight away.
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
                <th>Antivirus</th>
                <th>AI chatbots</th>
                <th>Calling you</th>
              </tr>
            </thead>
            <tbody>
              <tr><td>Blocks scam &amp; fake-shop websites</td><td className="us">✓</td><td>Some</td><td>✗</td><td>✗</td></tr>
              <tr><td>Everything in their own language</td><td className="us">✓</td><td>✗</td><td>Sometimes</td><td>✓</td></tr>
              <tr><td>Alerts you when it matters</td><td className="us">✓</td><td>✗</td><td>✗</td><td>—</td></tr>
              <tr><td>“Pause before you pay” button</td><td className="us">✓</td><td>✗</td><td>✗</td><td>✗</td></tr>
              <tr><td>Family safe word vs. voice clones</td><td className="us">✓</td><td>✗</td><td>✗</td><td>✗</td></tr>
              <tr><td>Checks texts, calls &amp; emails</td><td className="us">✓</td><td>Some</td><td>✓</td><td>✓</td></tr>
              <tr><td>Built for older eyes and hands</td><td className="us">✓</td><td>✗</td><td>✗</td><td>✓</td></tr>
              <tr><td>Awake at 2am</td><td className="us">✓</td><td>✓</td><td>✓</td><td>✗</td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="block" id="pricing">
        <p className="eyebrow">Less than a coffee a week</p>
        <h2>Simple plans. {config.trialDays} days free.</h2>
        <div className="price-cards">
          <div className="card">
            <h3>{solo.name}</h3>
            <p className="price">
              <b>${(solo.yearlyCents / 1200).toFixed(2)}</b>/month
            </p>
            <p className="hint">${solo.yearlyCents / 100} billed yearly, or ${(solo.monthlyCents / 100).toFixed(2)} monthly</p>
            <ul className="ticks">
              <li>Protects 1 parent</li>
              <li>Shield blocks scam websites &amp; pop-ups</li>
              <li>Unlimited checks, in their language</li>
              <li>Pause button, safe word, Scam Radar</li>
              <li>Instant alerts + weekly report to you</li>
            </ul>
            <Link className="btn huge" href="/account">
              Start free trial
            </Link>
          </div>
          <div className="card family best">
            <span className="best-tag">Most popular</span>
            <h3>{family.name}</h3>
            <p className="price">
              <b>${(family.yearlyCents / 1200).toFixed(2)}</b>/month
            </p>
            <p className="hint">${family.yearlyCents / 100} billed yearly, or ${(family.monthlyCents / 100).toFixed(2)} monthly</p>
            <ul className="ticks">
              <li>
                <strong>Up to {family.parents} parents &amp; grandparents</strong>
              </li>
              <li>Everything in {solo.name}</li>
              <li>One dashboard for the whole family</li>
              <li>Each parent in their own language</li>
              <li>Instant alerts + weekly report to you</li>
            </ul>
            <Link className="btn primary huge" href="/account">
              Start free trial
            </Link>
          </div>
        </div>
        <p className="hint center">
          $0 today · Reminder before the trial ends · Cancel in two taps · Forgot to cancel? Full refund within 14 days.
        </p>
      </section>

      <section className="block">
        <h2>Questions</h2>
        <details>
          <summary>What does it protect on phones vs computers?</summary>
          <p>
            <strong>Computers (Chrome or Edge on Windows, Mac or Chromebook):</strong> AskFirst Shield blocks scam websites,
            fake shops and fake virus pop-ups automatically. <strong>Phones (iPhone and Android):</strong> the one-tap
            checker, “Pause before I pay”, the family safe word and the daily Scam Radar, saved to the home screen like an
            app. Phones don’t allow website blocking add-ons, so on phones AskFirst checks; on computers it blocks.
          </p>
        </details>
        <details>
          <summary>Why not just ask ChatGPT?</summary>
          <p>
            Your parents won’t open a chatbot and type a question, and a chatbot can’t block a website, stop a pop-up or call
            you. AskFirst protects them before they ask, in their language, and tells you when something’s wrong.
          </p>
        </details>
        <details>
          <summary>Do you read my parents’ messages?</summary>
          <p>
            No. We only see what they choose to check, and we throw it away after answering. Shield only sends a website’s
            name (like “example.com”) to check it, never what’s on the page. You see when something was checked or blocked
            and the result, never the content.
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

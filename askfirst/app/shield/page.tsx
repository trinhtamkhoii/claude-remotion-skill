import Link from "next/link";
import SiteFooter from "../SiteFooter";
import ShieldStatus from "./ShieldStatus";
import { config } from "@/lib/config";

export const metadata = {
  title: "AskFirst Shield: block scam websites for your parents",
  description: "A free add-on for Chrome and Edge that blocks scam websites, fake shops and fake virus pop-ups, in your parent's language.",
};

export default function ShieldPage() {
  return (
    <main className="wrap narrow">
      <header className="top">
        <Link className="logo" href="/">
          Ask<span>First</span>
        </Link>
        <Link href="/account">My account</Link>
      </header>

      <p className="eyebrow">For computers: Chrome &amp; Edge</p>
      <h1>🛡️ AskFirst Shield</h1>
      <p className="lead">
        Blocks scam websites before they open, shuts down fake “your computer has a virus” pop-ups, and warns about
        brand-new online shops. In your parent’s language. If something serious happens, you get an email.
      </p>

      <ShieldStatus />

      {config.shieldStoreUrl ? (
        <div className="card family">
          <h2>Install in one click</h2>
          <a className="btn primary huge" href={config.shieldStoreUrl}>
            Add AskFirst Shield to Chrome
          </a>
          <p className="hint">Works in Chrome and Microsoft Edge on Windows, Mac and Chromebook.</p>
        </div>
      ) : (
        <div className="card family">
          <h2>Install it on their computer (3 minutes)</h2>
          <p className="hint">
            AskFirst Shield is waiting for approval in the Chrome Web Store. Until then, you (the family member) can install
            it directly:
          </p>
          <ol className="install-steps">
            <li>
              <a className="btn primary" href="/askfirst-shield.zip" download>
                Download AskFirst Shield
              </a>
              <br />
              Then double-click the downloaded file to unzip it.
            </li>
            <li>
              In Chrome, type <code>chrome://extensions</code> in the address bar (in Edge: <code>edge://extensions</code>) and
              press Enter.
            </li>
            <li>
              Turn on <strong>Developer mode</strong> (top right in Chrome, left side in Edge).
            </li>
            <li>
              Click <strong>Load unpacked</strong> and choose the unzipped <strong>askfirst-shield</strong> folder.
            </li>
            <li>Click the puzzle-piece icon and pin AskFirst Shield, so the green “?” shows next to the address bar.</li>
          </ol>
        </div>
      )}

      <div className="card">
        <h2>Connect it to your family plan</h2>
        <p>
          On their computer, open the family link from your <Link href="/account">account page</Link> once. Shield then
          tells you when it blocks something serious, and their blocks show up in your weekly report.
        </p>
      </div>

      <section className="block">
        <h2>What it does</h2>
        <ul className="ticks">
          <li>Blocks tens of thousands of known scam websites, updated every day</li>
          <li>Stops look-alikes of banks, PayPal, Amazon, USPS, the IRS, Medicare and more</li>
          <li>Covers fake virus warnings with a calm message: “Your computer is fine. Don’t call.”</li>
          <li>Warns when an online shop’s website is only weeks old</li>
          <li>Right-click anything and choose “Ask AskFirst: is this a scam?”</li>
          <li>English, Spanish, Vietnamese, Chinese, Korean, Tagalog and Hindi</li>
        </ul>
        <h2>Privacy</h2>
        <p>
          Shield checks a website’s name (like <code>example.com</code>) and nothing else. It never reads what’s on the page,
          what they type, or their browsing history.
        </p>
      </section>
      <SiteFooter />
    </main>
  );
}

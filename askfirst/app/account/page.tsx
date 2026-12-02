import Link from "next/link";
import { headers } from "next/headers";
import { config } from "@/lib/config";
import { familiesOf, familyEvents } from "@/lib/family";
import { getSessionEmail } from "@/lib/session";
import { getUser, hasPlan } from "@/lib/users";
import AccountActions from "./AccountActions";
import LoginBox from "../LoginBox";
import TrialBox from "../TrialBox";

export const dynamic = "force-dynamic";
export const metadata = { title: "My account · AskFirst", robots: { index: false } };

const VERDICT: Record<string, string> = {
  scam: "🛑 Scam",
  suspicious: "⚠️ Be careful",
  likely_safe: "✅ Looks OK",
  not_sure: "❔ Not sure",
};

function when(ms: number): string {
  return new Date(ms).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export default async function Account() {
  const email = await getSessionEmail();
  const header = (
    <header className="top">
      <Link className="logo" href="/">
        Ask<span>First</span>
      </Link>
      <Link href="/">Check something</Link>
    </header>
  );

  if (!email) {
    return (
      <main className="wrap narrow">
        {header}
        <h1>Sign in to AskFirst</h1>
        <p className="lead">Sign in or create your free account. Then start your {config.trialDays}-day free trial.</p>
        <div className="card">
          <LoginBox google={config.googleLogin} emailLinks={config.emailLinks} next="/account" />
        </div>
      </main>
    );
  }

  const h = await headers();
  const origin = process.env.APP_URL?.replace(/\/$/, "") || `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  const user = await getUser(email);
  const active = hasPlan(user);
  const families = active ? await familiesOf(email) : [];
  const events = await Promise.all(families.map((f) => familyEvents(f.id)));
  const trialEnds =
    user?.status === "trialing" && user.trialEnd
      ? new Date(user.trialEnd * 1000).toLocaleDateString("en-US", { month: "long", day: "numeric" })
      : null;

  return (
    <main className="wrap narrow">
      {header}
      <h1>Your AskFirst</h1>
      <p className="hint">Signed in as {email}</p>

      {!active ? (
        <div className="card family">
          <h2>Start your free trial</h2>
          <p>Protect Mum and Dad: unlimited checks, answers in their language, and an email to you when they find a scam.</p>
          <TrialBox
            monthly={config.priceMonthlyCents / 100}
            yearly={config.priceYearlyCents / 100}
            trialDays={config.trialDays}
            next="/account"
          />
        </div>
      ) : (
        <>
          <div className="card">
            <h2>Your plan</h2>
            <p>
              {!config.billing
                ? "Free access while we're testing."
                : trialEnds
                  ? `Free trial. Ends ${trialEnds}; cancel anytime before then and you pay nothing.`
                  : "AskFirst Family is active."}
            </p>
          </div>

          <div className="card">
            <h2>Set up a parent's phone</h2>
            <p>
              We'll make a link. Send it to them (or open it on their phone), and AskFirst works there from then on. No
              app, no password.
            </p>
            <AccountActions
              mode="family"
              canAdd={families.length < 2}
              existing={families.map((f) => ({ name: f.parentName, link: `${origin}/f/${f.id}` }))}
            />
          </div>

          {families.map((f, i) => (
            <div className="card" key={f.id}>
              <h2>{f.parentName}'s checks</h2>
              {events[i].length === 0 ? (
                <p>No checks yet. Once {f.parentName} opens the link and checks something, it shows here.</p>
              ) : (
                <table className="stats">
                  <tbody>
                    {events[i].map((e) => (
                      <tr key={e.at}>
                        <td>{when(e.at)}</td>
                        <td>{VERDICT[e.verdict] ?? e.verdict}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <p className="hint">We never keep what was checked, only when and the answer.</p>
            </div>
          ))}
        </>
      )}

      <AccountActions mode="footer" hasBilling={Boolean(user?.customerId && config.billing)} />
    </main>
  );
}

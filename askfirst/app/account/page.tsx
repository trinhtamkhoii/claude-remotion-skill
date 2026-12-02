import Link from "next/link";
import { headers } from "next/headers";
import { config, planLimits, PLANS } from "@/lib/config";
import { familiesOf, familyEvents } from "@/lib/family";
import { getSessionEmail } from "@/lib/session";
import { getUser, hasPlan } from "@/lib/users";
import AccountActions from "./AccountActions";
import FamilySettings from "./FamilySettings";
import LoginBox from "../LoginBox";
import TrialBox from "../TrialBox";

export const dynamic = "force-dynamic";
export const metadata = { title: "My account · AskFirst", robots: { index: false } };

const VERDICT: Record<string, string> = {
  scam: "🛑 Checked a scam",
  suspicious: "⚠️ Checked something suspicious",
  likely_safe: "✅ Checked something that looked OK",
  not_sure: "❔ Checked something unclear",
  shield_blocked: "🛡️ Shield blocked a scam website",
  shield_popup: "🚫 Shield stopped a fake virus warning",
  help: "🆘 Asked for your help",
  pause: "✋ Paused before paying",
};

const PLAN_LIST = (["solo", "family"] as const).map((tier) => ({
  tier,
  name: PLANS[tier].name,
  parents: PLANS[tier].parents,
  monthly: PLANS[tier].monthlyCents / 100,
  yearly: PLANS[tier].yearlyCents / 100,
}));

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
          <p>
            Shield blocks scam websites on their computer, they can check anything in one tap in their language, and you get
            an alert the moment something’s wrong.
          </p>
          <TrialBox plans={PLAN_LIST} trialDays={config.trialDays} next="/account" />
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
                  : `${user?.tier === "solo" ? PLANS.solo.name : PLANS.family.name} is active.`}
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
              canAdd={families.length < planLimits(user?.tier).parents}
              existing={families.map((f) => ({ name: f.parentName, link: `${origin}/f/${f.id}` }))}
            />
          </div>

          <div className="card shield-card">
            <h2>🛡️ Put AskFirst Shield on their computer</h2>
            <p>
              Blocks scam websites, fake shops and fake virus pop-ups automatically, on Chrome or Edge. Install it on their
              computer, then open their family link once on that computer to connect it to your plan.
            </p>
            <Link className="btn primary" href="/shield">
              Get AskFirst Shield
            </Link>
          </div>

          {families.map((f, i) => (
            <div className="card" key={f.id}>
              <h2>{f.parentName}</h2>
              <FamilySettings
                id={f.id}
                name={f.parentName}
                safeWord={f.safeWord ?? ""}
                parentEmail={f.parentEmail ?? ""}
                inboundEmail={config.inboundEmail}
              />
              <h3>Activity</h3>
              {events[i].length === 0 ? (
                <p>Nothing yet. Once {f.parentName} opens the link and checks something, or Shield blocks something, it shows here.</p>
              ) : (
                <table className="stats">
                  <tbody>
                    {events[i].map((e) => (
                      <tr key={e.at}>
                        <td>{when(e.at)}</td>
                        <td>
                          {VERDICT[e.verdict] ?? e.verdict}
                          {e.detail && e.detail !== "email" ? <span className="hint"> · {e.detail}</span> : null}
                          {e.detail === "email" ? <span className="hint"> · by email</span> : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <p className="hint">We never keep what was checked, only when and the answer. You also get a weekly summary by email.</p>
            </div>
          ))}
        </>
      )}

      <AccountActions mode="footer" hasBilling={Boolean(user?.customerId && config.billing)} />
    </main>
  );
}

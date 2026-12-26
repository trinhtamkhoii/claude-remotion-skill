/** Email to customers, through Resend. Off until RESEND_API_KEY and MAIL_FROM are set. The words are fixed: nothing a visitor typed goes into an email. */
const MAILS = {
  got: ["We got your video order", "We got your order. Your video takes about 3 days.\nSee where it is:"],
  ready: ["Your video is ready", "Your video is ready. You get one free redraw.\nWatch it here:"],
  readyFree: ["Your video is ready", "Your video is ready. You get one free redraw.\nWant one more? US$14 a video, on your page.\nWatch it here:"],
  readyYes: ["Your video is ready", "Your video is ready. Watch it, then press “Yes, post it” or “Change it”. We post nothing without your yes.\nOpen your page:"],
  link: ["Your AskFirst page", "Here is your private page:"],
  wait: ["You are on the AskFirst waiting list", "You are on the waiting list. We will write to you when a place opens.\nYour page:"],
} as const;

export const mailOn = () => Boolean(process.env.RESEND_API_KEY && process.env.MAIL_FROM);

/** True only when the email service took it. A failure never breaks the order that caused it. */
export async function mail(to: string, kind: keyof typeof MAILS, link: string): Promise<boolean> {
  if (!mailOn() || !to) return false;
  const [subject, words] = MAILS[kind];
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ from: process.env.MAIL_FROM, to, reply_to: "askfirsthelp@gmail.com", subject, text: `${words}\n${link}\n\nAskFirst` }),
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) console.error("mail", r.status);
    return r.ok;
  } catch {
    console.error("mail failed");
    return false;
  }
}

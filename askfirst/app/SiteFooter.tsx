import Link from "next/link";

export const SUPPORT_EMAIL = "support@askfirst.now";

export default function SiteFooter() {
  return (
    <footer>
      <nav className="footer-links">
        <Link href="/">Home</Link>
        <Link href="/#pricing">Pricing</Link>
        <Link href="/privacy">Privacy</Link>
        <Link href="/terms">Terms</Link>
        <Link href="/refund">Refunds &amp; cancelling</Link>
        <Link href="/contact">Contact</Link>
      </nav>
      <p>
        AskFirst gives general guidance using AI and may make mistakes. It is not a bank, the police, or a lawyer. In an
        emergency, call your local emergency number.
      </p>
      <p>© {new Date().getFullYear()} AskFirst · askfirst.now</p>
    </footer>
  );
}

import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "AskFirst: marketing videos for SaaS",
  description: "Ads and social videos made from your website link.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

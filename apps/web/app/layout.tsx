import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Kyltornet | kommunbevakning",
  description: "Bevakning av nya synliga kyltornsposter i Stockholms län."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="sv">
      <body>{children}</body>
    </html>
  );
}

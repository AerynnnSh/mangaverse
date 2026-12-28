import type { Metadata } from "next";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/space-grotesk";
import "./globals.css";
import { Preferences } from "@/components/preferences";
import { Header, Footer } from "@/components/shell";

export const metadata: Metadata = {
  title: { default: "Mangaverse — Read in English", template: "%s · Mangaverse" },
  description:
    "Discover manga, manhwa and manhua in English. Save titles and pick up where you left off.",
};
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `try{document.documentElement.dataset.theme=localStorage.getItem('mv.theme')==='dark'?'dark':'light'}catch{}`,
          }}
        />
      </head>
      <body>
        <Preferences>
          <Header />
          <main>{children}</main>
          <Footer />
        </Preferences>
      </body>
    </html>
  );
}

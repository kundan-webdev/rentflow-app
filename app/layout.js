import { DM_Mono, DM_Sans, DM_Serif_Display, Sora } from "next/font/google";
import Navbar from "@/components/Navbar";
import { FirebaseProvider } from "@/components/FirebaseProvider";
import "./globals.css";

const sora = Sora({
  subsets: ["latin"],
  variable: "--font-sora",
});

const dmMono = DM_Mono({
  subsets: ["latin"],
  variable: "--font-dm-mono",
  weight: ["400", "500"],
});

const dmSans = DM_Sans({
  subsets: ["latin"],
  variable: "--font-dm-sans",
  weight: ["400", "500", "700"],
});

const dmSerifDisplay = DM_Serif_Display({
  subsets: ["latin"],
  variable: "--font-dm-serif",
  weight: ["400"],
});

export const metadata = {
  title: "RentFlow Pro",
  description: "Unified rental operations dashboard with Firebase cloud sync.",
};

export default function RootLayout({ children }) {
  return (
    <html
      lang="en"
      className={`${sora.variable} ${dmMono.variable} ${dmSans.variable} ${dmSerifDisplay.variable}`}
    >
      <body>
        <FirebaseProvider>
          <div className="app-shell">
            <Navbar />
            <main className="app-main">{children}</main>
          </div>
        </FirebaseProvider>
      </body>
    </html>
  );
}

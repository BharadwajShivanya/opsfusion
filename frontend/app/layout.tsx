import type { Metadata } from "next"
// Self-hosted Geist (npm package `geist`): no Google Fonts request at build
// time, so the app builds offline / behind a proxy / on campus Wi-Fi.
import { GeistSans } from "geist/font/sans"
import { GeistMono } from "geist/font/mono"
import "./globals.css"

const geistSans = GeistSans
const geistMono = GeistMono

export const metadata: Metadata = {
  title: "OpsFusion",
  description: "OpsFusion cloud operations workspaces for Kubernetes troubleshooting and AWS cost visibility.",
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`dark ${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-background font-sans text-foreground">
        {children}
      </body>
    </html>
  )
}

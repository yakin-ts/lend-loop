import type { Metadata } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import { Suspense } from "react";
import "./globals.css";
import { BoardShell } from "./board-shell";

export const metadata: Metadata = { title: "LendLoop" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-stone-50 font-sans text-stone-900">
        <Suspense fallback={<p>Loading LendLoop…</p>}>
          <ClerkProvider><BoardShell>{children}</BoardShell></ClerkProvider>
        </Suspense>
      </body>
    </html>
  );
}


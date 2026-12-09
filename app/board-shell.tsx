"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { SignInButton, UserButton, useAuth } from "@clerk/nextjs";
import { ConvexReactClient, useAction, useConvexAuth, useQuery } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { api } from "../convex/_generated/api";

import { NotificationBell } from "./notification-bell";

const convex = new ConvexReactClient(process.env.NEXT_PUBLIC_CONVEX_URL!);
function DevelopmentEvent() {
  const subject = useQuery(api.identity.current);
  const trigger = useAction(api.events.trigger);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  async function send() {
    setPending(true);
    setMessage("");
    try {
      const id = await trigger({});
      setMessage(`Callback verified for event ${id}.`);
    } catch {
      setMessage("Event confirmation failed. Check the Convex action logs.");
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="space-y-2">
      <p>Convex identity: {subject}</p>
      <button type="button" className="rounded border px-4 py-2" disabled={pending} onClick={send}>
        {pending ? "Sending…" : "Send development event"}
      </button>
      <p role="status">{message}</p>
    </div>
  );
}

function Navigation() {
  const path = usePathname();
  const { isAuthenticated } = useConvexAuth();
  const admin = useQuery(api.admin.canModerate, isAuthenticated ? {} : "skip");
  const { isSignedIn, isLoaded, userId } = useAuth();
  return <header className="border-b border-stone-300 bg-white">
    <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-8 gap-y-3 px-5 py-4">
      <Link href="/" className="mr-auto font-serif text-3xl font-bold tracking-tight text-emerald-950">LendLoop</Link>
      {isSignedIn && <nav aria-label="Listings" className="order-last flex w-full flex-wrap gap-x-4 text-sm lg:order-none lg:w-auto font-medium">
        {([["/", "Tool board"], ["/my-listings", "My listings"], ["/my-requests", "My requests"], ["/incoming-requests", "Incoming requests"]] as const).map(([href, label]) =>
          <Link key={href} href={href} aria-current={path === href ? "page" : undefined}
            className="py-2 aria-[current=page]:underline aria-[current=page]:decoration-2 aria-[current=page]:underline-offset-8">{label}</Link>)}
        {admin && <Link href="/admin" aria-current={path === "/admin" ? "page" : undefined} className="py-2 aria-[current=page]:underline">Moderation</Link>}
      </nav>}
      {isAuthenticated && <NotificationBell key={userId + path} />}
      {isSignedIn ? <UserButton /> : isLoaded && <SignInButton mode="modal"><button className="rounded-md bg-emerald-900 px-5 py-2 text-sm font-semibold text-white">Sign in</button></SignInButton>}
    </div>
  </header>;
}

function Diagnostics() {
  const { isAuthenticated } = useConvexAuth();
  const [open, setOpen] = useState(false);
  if (!isAuthenticated) return null;
  return <details className="mt-12 border-t border-stone-300 pt-3 text-sm text-stone-600" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary>Development checks</summary>{open && <DevelopmentEvent />}
  </details>;
}

export function BoardShell({ children }: { children: ReactNode }) {
  return <ConvexProviderWithClerk client={convex} useAuth={useAuth}>
    <Navigation />
    <main className="mx-auto w-full max-w-5xl px-5 py-8 sm:py-12">{children}<Diagnostics /></main>
  </ConvexProviderWithClerk>;
}


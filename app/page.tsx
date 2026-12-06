"use client";

import { SignInButton, UserButton, useAuth } from "@clerk/nextjs";
import { ConvexReactClient, useAction, useConvexAuth, useQuery } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { api } from "../convex/_generated/api";
import { useState } from "react";

const convex = new ConvexReactClient(process.env.NEXT_PUBLIC_CONVEX_URL!);

function DevelopmentEvent() {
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
      <button type="button" className="rounded border px-4 py-2" disabled={pending} onClick={send}>
        {pending ? "Sending…" : "Send development event"}
      </button>
      <p role="status">{message}</p>
    </div>
  );
}

function Account() {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const { isSignedIn } = useAuth();
  const subject = useQuery(api.identity.current, isAuthenticated ? {} : "skip");

  if (isLoading) return <p>Checking your session…</p>;
  if (!isSignedIn) return <SignInButton mode="modal"><button className="rounded border px-4 py-2">Sign in</button></SignInButton>;

  return (
    <div className="space-y-3">
      <UserButton />
      {isAuthenticated && <DevelopmentEvent />}
      <p>{isAuthenticated ? (subject ? `Convex identity: ${subject}` : "Loading identity…") : "Convex could not verify your Clerk session."}</p>
    </div>
  );
}

export default function Home() {
  return (
    <ConvexProviderWithClerk client={convex} useAuth={useAuth}>
      <main className="mx-auto max-w-xl space-y-6 p-8">
        <h1 className="text-3xl font-semibold">LendLoop</h1>
        <Account />
      </main>
    </ConvexProviderWithClerk>
  );
}


"use client";

import { SignInButton, UserButton, useAuth } from "@clerk/nextjs";
import { ConvexReactClient, useConvexAuth, useQuery } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { makeFunctionReference } from "convex/server";

const convex = new ConvexReactClient(process.env.NEXT_PUBLIC_CONVEX_URL!);
const currentIdentity = makeFunctionReference<"query", Record<string, never>, string>("identity:current");

function Account() {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const { isSignedIn } = useAuth();
  const subject = useQuery(currentIdentity, isAuthenticated ? {} : "skip");

  if (isLoading) return <p>Checking your session…</p>;
  if (!isSignedIn) return <SignInButton mode="modal"><button className="rounded border px-4 py-2">Sign in</button></SignInButton>;

  return (
    <div className="space-y-3">
      <UserButton />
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

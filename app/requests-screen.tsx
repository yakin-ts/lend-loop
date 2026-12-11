"use client";

import Link from "next/link";
import { useState } from "react";
import { useConvexAuth, useMutation, useQuery, usePaginatedQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { api } from "../convex/_generated/api";
import type { Doc } from "../convex/_generated/dataModel";

type Role = "borrower" | "lender";
const button = "rounded-md border border-stone-400 px-4 py-2 text-sm font-medium disabled:opacity-50";

function RequestCard({ loan, role }: { loan: Doc<"loans">; role: Role }) {
  const [expanded, setExpanded] = useState(false);
  const activity = useQuery(api.notifications.loanActivity, expanded ? { loanId: loan._id } : "skip");
  const approve = useMutation(api.loans.approve);
  const decline = useMutation(api.loans.decline);
  const confirmReturn = useMutation(api.loans.confirmReturn);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function act(action: typeof approve | typeof decline) {
    setBusy(true);
    setError("");
    try {
      const conflict = await action({ loanId: loan._id });
      if (conflict) setError(conflict.message + " This request is still pending.");
    }
    catch (err) { setError(err instanceof ConvexError ? String(err.data) : "Could not update this request. Try again."); }
    finally { setBusy(false); }
  }
  return <li className="space-y-3 rounded-lg border border-stone-300 bg-white p-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-serif text-2xl">{loan.toolName}</h2>
      <span className="rounded bg-emerald-50 px-3 py-1 text-sm font-semibold capitalize text-emerald-950">{loan.status}</span>
    </div>
    <p><time>{loan.startDate}</time> through <time>{loan.endDate}</time></p>
    {role === "lender" && loan.status === "pending" && <div className="flex gap-2">
      <button disabled={busy} className={button} onClick={() => act(approve)}>Approve</button>
      <button disabled={busy} className={button} onClick={() => act(decline)}>Decline</button>
    </div>}
    {role === "lender" && loan.status === "approved" && <button disabled={busy} className={button} onClick={() => act(confirmReturn)}>Confirm return</button>}
    {role === "borrower" && loan.status === "pending" && <p>Waiting for the lender to review your request.</p>}
    {role === "borrower" && loan.status === "approved" && <p>Return the tool by {loan.endDate}. The lender confirms its return.</p>}
    {loan.status === "declined" && role === "borrower" && <Link className="underline" href="/">Browse tools</Link>}
    {loan.status === "returned" && <p>Return confirmed. This loan is complete.</p>}
    <details className="border-t border-stone-200 pt-2 text-sm" onToggle={e => setExpanded(e.currentTarget.open)}>
      <summary>Recent automation activity</summary>
      {!activity ? <p>Loading activity…</p> : !activity.length ? <p>No activity recorded.</p> :
        <ul className="space-y-1 pt-2">{activity.map(row => <li key={row.id}>
          {row.type === "loan.overdue" ? "Overdue reminder" : row.type === "loan.requested" ? "Request notification" : row.type === "loan.approved" ? "Approval notification" : "Decline notification"} · {row.delivery} · {new Date(row.at).toLocaleString()}
        </li>)}</ul>}
    </details>
    {error && <p role="alert" className="text-red-800">{error}</p>}
  </li>;
}

export function RequestsScreen({ role }: { role: Role }) {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const { results, status, loadMore } = usePaginatedQuery(api.loans.history, isAuthenticated ? { role } : "skip", { initialNumItems: 12 });
  return <section className="space-y-5">
    <h1 className="font-serif text-3xl text-emerald-950">{role === "lender" ? "Incoming requests" : "My requests"}</h1>
    {isLoading ? <p>Checking session…</p> : !isAuthenticated ? <p>Sign in to view your requests.</p> :
      status === "LoadingFirstPage" ? <p>Loading requests…</p> : !results.length ?
        <p>{role === "lender" ? "Requests for your tools will appear here." : "You haven’t requested any tools yet."} <Link className="underline" href="/">View tool board</Link></p> :
        <ul className="grid gap-4">{results.map(loan => <RequestCard key={loan._id} role={role} loan={loan} />)}</ul>}
    {isAuthenticated && status === "CanLoadMore" && <button className={button} onClick={() => loadMore(12)}>Load more requests</button>}
  </section>;
}

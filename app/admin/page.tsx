"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { useConvexAuth, useMutation, usePaginatedQuery, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { api } from "../../convex/_generated/api";

const button = "min-h-10 rounded-md border px-3 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 disabled:opacity-50";
const normal = button + " border-stone-300 bg-white text-emerald-950 hover:bg-stone-100";
const danger = button + " border-red-200 bg-white text-red-800 hover:bg-red-50";
const sections = ["Listings", "Trusted lenders", "Loans", "Failed notifications"] as const;
type Section = typeof sections[number];

function userLabel(owner: string) {
  return owner.split("|").at(-1) || owner;
}

function Action({ label, confirm, success, run }: {
  label: string; confirm?: string; success: string; run: () => Promise<unknown>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const announce = useAnnouncement();
  async function submit() {
    setPending(true);
    setError("");
    try { await run(); announce(success); setConfirming(false); }
    catch (err) { setError(err instanceof ConvexError ? String(err.data) : "Action failed. Please try again."); }
    finally { setPending(false); }
  }
  return <div className="space-y-2">
    {confirming && <p className="max-w-sm text-sm text-stone-700">{confirm}</p>}
    <div className="flex flex-wrap gap-2">
      <button disabled={pending} className={confirm ? danger : normal}
        onClick={() => confirm && !confirming ? setConfirming(true) : submit()}>
        {pending ? "Saving…" : confirming ? "Confirm" : label}
      </button>
      {confirming && <button className={normal} disabled={pending} onClick={() => { setConfirming(false); setError(""); }}>Cancel</button>}
    </div>
    {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
  </div>;
}


const Announcement = createContext<(text: string) => void>(() => {});
const useAnnouncement = () => useContext(Announcement);

function Results({ children, status, empty, loadMore }: {
  children: ReactNode[]; status: string; empty: string; loadMore: () => void;
}) {
  if (status === "LoadingFirstPage") return <p role="status" className="p-5">Loading…</p>;
  if (!children.length) return <p className="p-6 text-stone-600">{empty}</p>;
  return <><ul className="divide-y divide-stone-200">{children}</ul>
    {status !== "Exhausted" && <div className="border-t border-stone-200 p-4">
      <button className={normal} disabled={status === "LoadingMore"} onClick={loadMore}>{status === "LoadingMore" ? "Loading…" : "Load more"}</button>
    </div>}</>;
}

function Listings() {
  const list = usePaginatedQuery(api.admin.activeListings, {}, { initialNumItems: 20 });
  const remove = useMutation(api.admin.removeListing);
  const trust = useMutation(api.admin.trustLender);
  return <Results status={list.status} loadMore={() => list.loadMore(20)} empty="No active listings.">
    {list.results.map(tool => <li key={tool._id} className="flex flex-wrap items-start justify-between gap-4 p-5">
      <div className="min-w-0 space-y-1 wrap-anywhere">
        <p className="text-xs font-semibold text-stone-600">{tool.category}</p>
        <h3 className="font-serif text-xl">{tool.name}</h3>
        <p className="text-sm text-stone-600">Lender · {userLabel(tool.owner)}</p>
      </div>
      <div className="flex flex-wrap items-start gap-2">
        {tool.trusted ? <span className="rounded-md bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800">Trusted lender</span> :
          <Action label="Trust lender" success={`Trusted lender of ${tool.name}.`} run={() => trust({ listingId: tool._id })} />}
        <Action label="Remove listing" confirm={`Remove “${tool.name}” from the board? Its loans will stay in history.`}
          success={`Removed ${tool.name}.`} run={() => remove({ listingId: tool._id })} />
      </div>
    </li>)}
  </Results>;
}

function TrustedLenders() {
  const list = usePaginatedQuery(api.admin.trustedLenders, {}, { initialNumItems: 20 });
  const revoke = useMutation(api.admin.revokeTrust);
  return <Results status={list.status} loadMore={() => list.loadMore(20)} empty="No lenders currently have trusted status.">
    {list.results.map(row => <li key={row._id} className="flex flex-wrap items-center justify-between gap-4 p-5">
      <div className="min-w-0 wrap-anywhere"><h3 className="font-medium">{userLabel(row.owner)}</h3>
        <p className="text-sm text-stone-600">Trusted since {new Date(row._creationTime).toLocaleDateString()}</p></div>
      <Action label="Revoke trust" confirm="Remove the trusted badge from all of this lender’s listings?"
        success={`Revoked trust for ${userLabel(row.owner)}.`} run={() => revoke({ owner: row.owner })} />
    </li>)}
  </Results>;
}

const colors = { pending: "bg-amber-50 text-amber-900", approved: "bg-emerald-50 text-emerald-900", declined: "bg-red-50 text-red-900", returned: "bg-stone-100 text-stone-700" };
function Loans() {
  const loans = usePaginatedQuery(api.admin.allLoans, {}, { initialNumItems: 20 });
  return <Results status={loans.status} loadMore={() => loans.loadMore(20)} empty="No loans yet.">
    {loans.results.map(loan => <li key={loan._id} className="space-y-2 p-5 wrap-anywhere">
      <div className="flex flex-wrap items-center gap-3"><h3 className="font-serif text-xl">{loan.toolName}</h3>
        <span className={`rounded-md px-2 py-1 text-xs font-semibold capitalize ${colors[loan.status]}`}>{loan.status}</span></div>
      <p className="text-sm">{loan.startDate} through {loan.endDate}</p>
      <div className="grid gap-1 text-sm text-stone-600 sm:grid-cols-2"><p>Borrower · {userLabel(loan.borrower)}</p><p>Lender · {userLabel(loan.lender)}</p></div>
    </li>)}
  </Results>;
}

function FailedNotifications() {
  const rows = usePaginatedQuery(api.admin.exhaustedNotifications, {}, { initialNumItems: 20 });
  return <Results status={rows.status} loadMore={() => rows.loadMore(20)} empty="No exhausted deliveries.">
    {rows.results.map(row => <li className="space-y-1 p-5" key={row._id}>
      <strong>{row.type}</strong><p>Delivery exhausted after {row.attempts} attempts.</p>
      <p className="text-sm">Event {row._id}</p>
    </li>)}
  </Results>;
}

function ModerationPanel() {
  const [section, setSection] = useState<Section>("Listings");
  const [message, setMessage] = useState("");
  return <Announcement.Provider value={setMessage}>
    <div className="flex flex-wrap gap-1 border-b border-stone-300" role="group" aria-label="Moderation views">
      {sections.map(name => <button key={name} aria-pressed={section === name} onClick={() => { setSection(name); setMessage(""); }}
        className="border-b-2 border-transparent px-3 py-3 text-sm font-semibold text-stone-600 hover:bg-stone-100 focus-visible:outline-2 aria-pressed:border-emerald-800 aria-pressed:text-emerald-950">{name}</button>)}
    </div>
    <p role="status" className="rounded-md bg-emerald-50 px-4 py-3 text-sm text-emerald-900 empty:hidden">{message}</p>
    <section className="overflow-hidden rounded-xl border border-stone-300 bg-white">
      <h2 className="border-b border-stone-200 bg-stone-100 px-5 py-3 font-semibold text-emerald-950">
        {section === "Listings" ? "Active listings" : section === "Loans" ? "Loan history" : section}
      </h2>
      {section === "Listings" ? <Listings /> : section === "Loans" ? <Loans /> : section === "Failed notifications" ? <FailedNotifications /> : <TrustedLenders />}
    </section>
  </Announcement.Provider>;
}

export default function ModerationPage() {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const admin = useQuery(api.admin.canModerate, isAuthenticated ? {} : "skip");
  return <div className="space-y-5">
    <h1 className="font-serif text-4xl tracking-tight text-emerald-950">Moderation</h1>
    {isLoading || (isAuthenticated && admin === undefined) ? <p>Checking access…</p> :
      admin ? <ModerationPanel /> : <p>Administrator access is required.</p>}
  </div>;
}



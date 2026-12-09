"use client";

import { useState, type FormEvent } from "react";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { useAuth } from "@clerk/nextjs";
import { ConvexError } from "convex/values";
import type { FunctionReturnType } from "convex/server";
import { api } from "../convex/_generated/api";

import { BorrowTool } from "./borrow-tool";

type Listing = FunctionReturnType<typeof api.listings.board>[number];
const button = "rounded-md border border-stone-300 bg-white px-4 py-2 text-sm font-medium hover:border-emerald-800 disabled:opacity-50";
const input = "mt-1 block w-full rounded-md border border-stone-400 bg-white px-3 py-2 normal-case";

export function PublicBoard() {
  const tools = useQuery(api.listings.publicBoard);
  return (
    <section aria-labelledby="available-tools" className="space-y-4">
      <h2 id="available-tools" className="font-serif text-3xl tracking-tight text-emerald-950">
        Available tools
      </h2>
      <div className="overflow-hidden rounded-xl border border-stone-300 bg-white">
        {tools?.length ? (
          <table aria-labelledby="available-tools" className="w-full table-fixed text-left">
            <thead className="border-b border-stone-200 bg-stone-100 text-xs font-semibold text-stone-600">
              <tr>
                <th scope="col" className="w-3/5 px-4 py-3 sm:px-6">Tool name</th>
                <th scope="col" className="px-4 py-3 sm:px-6">Category</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-200">
              {tools.map((tool, index) => (
                <tr key={index}>
                  <td className="px-4 py-4 font-medium text-emerald-950 wrap-anywhere sm:px-6">{tool.name}</td>
                  <td className="px-4 py-4 sm:px-6">
                    <span className="inline-block max-w-full rounded-md bg-emerald-50 px-2 py-1 text-sm text-emerald-900 wrap-anywhere">
                      {tool.category}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p role="status" className="px-4 py-8 text-stone-600 sm:px-6">
            {tools ? "No tools are available to borrow right now." : "Loading tools…"}
          </p>
        )}
      </div>
    </section>
  );
}

function ListingForm({ listing, close }: { listing?: Listing; close: () => void }) {
  const create = useMutation(api.listings.create);
  const edit = useMutation(api.listings.edit);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const details = {
      name: String(data.get("name")), category: String(data.get("category")),
      condition: String(data.get("condition")), description: String(data.get("description")),
      available: data.has("available"),
    };
    setBusy(true);
    setError("");
    try {
      if (listing) await edit({ id: listing._id, ...details });
      else await create(details);
      close();
    } catch (err) {
      setError(err instanceof ConvexError ? String(err.data) : "Could not save the listing. Try again.");
    } finally { setBusy(false); }
  }
  return <form className="max-w-2xl space-y-4 rounded-lg border border-stone-300 bg-white p-5" onSubmit={submit}>
    <h3 className="font-semibold">{listing ? "Edit listing" : "New listing"}</h3>
    {(["name", "category", "condition"] as const).map(field => <label key={field} className="block capitalize">{field}
      <input className={input} name={field} required maxLength={field === "category" ? 60 : 100} defaultValue={listing?.[field]} />
    </label>)}
    <label className="block">Description<textarea className={input} name="description" required maxLength={2000} defaultValue={listing?.description} /></label>
    <label className="block"><input type="checkbox" name="available" defaultChecked={listing?.acceptingRequests ?? true} /> Accept borrowing requests</label>
    {error && <p role="alert">{error}</p>}
    <div className="flex gap-2"><button className={button} disabled={busy}>{busy ? "Saving…" : "Save listing"}</button>
      <button className={button} type="button" disabled={busy} onClick={close}>Cancel</button></div>
  </form>;
}

function MemberBoard({ mine }: { mine: boolean }) {
  const tools = useQuery(api.listings.board, { mine });
  const remove = useMutation(api.listings.remove);

  const [category, setCategory] = useState("");
  const [editor, setEditor] = useState<Listing | "new" | null>(null);
  const [error, setError] = useState("");
  async function removeListing(listing: Listing) {
    if (!window.confirm(`Remove “${listing.name}” from the board?`)) return;
    setError("");
    try { await remove({ id: listing._id }); }
    catch { setError("Could not remove the listing. Try again."); }
  }
  const scoped = tools ?? [];
  const categories = [...new Set(scoped.map(tool => tool.category))].sort();
  const selected = categories.includes(category) ? category : "";
  const visible = scoped.filter(tool => !selected || tool.category === selected);
  return <section className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="font-serif text-3xl text-emerald-950">{mine ? "My listings" : "Tool board"}</h2>
      <button className="rounded-md bg-emerald-900 px-4 py-2 font-medium text-white" onClick={() => setEditor("new")}>Add listing</button>
    </div> 
    {editor && <ListingForm key={editor === "new" ? "new" : editor._id} listing={editor === "new" ? undefined : editor} close={() => setEditor(null)} />}
    <label className="block">Category <select className="rounded border p-1" value={selected} onChange={e => setCategory(e.target.value)}>
      <option value="">All categories</option>{categories.map(c => <option key={c}>{c}</option>)}
    </select></label>
    {error && <p role="alert">{error}</p>}
    {!tools ? <p>Loading listings…</p> : !visible.length ? <p className="rounded-lg border border-dashed border-stone-300 p-6">{mine ? "Your tools will appear here. Add your first listing to get started." : "No listings to show."}</p> :
      <ul className="grid gap-4 sm:grid-cols-2">{visible.map(tool => <li key={tool._id} className="min-w-0 space-y-2 rounded-lg border border-stone-300 bg-white p-5 wrap-anywhere">
        <h3 className="font-serif text-2xl text-emerald-950">{tool.name}</h3>
        <p>{tool.category} · {tool.reservation ? `Reserved · ${tool.reservation.startDate} through ${tool.reservation.endDate}` : tool.available ? "Available" : "Unavailable"}</p>
        {tool.trustedLender && <p className="text-sm font-semibold text-emerald-800">Trusted lender</p>}
        <p>Condition: {tool.condition}</p><p className="whitespace-pre-wrap">{tool.description}</p>
        {!tool.mine && tool.acceptingRequests && <BorrowTool listingId={tool._id} reserved={Boolean(tool.reservation)} />}
        {tool.mine && <div className="flex gap-2">
          <button className={button} onClick={() => setEditor(tool)}>Edit</button>
          <button className={button} onClick={() => removeListing(tool)}>Remove</button>
        </div>}
      </li>)}</ul>}
  </section>;
}

export function ListingsScreen({ mine = false }: { mine?: boolean }) {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const { isSignedIn } = useAuth();
  if (isLoading) return <p role="status">Loading listings…</p>;
  if (isAuthenticated) return <MemberBoard mine={mine} />;
  if (isSignedIn) return <p role="alert">Your session could not be verified. Please sign in again.</p>;
  return mine ? <section><h1 className="font-serif text-3xl">My listings</h1><p className="mt-3">Sign in to manage your tools.</p></section> : <PublicBoard />;
}

"use client";

import { useState, type FormEvent } from "react";
import { useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import { useRouter } from "next/navigation";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";

export function BorrowTool({ listingId, reserved }: { listingId: Id<"listings">; reserved: boolean }) {
  const router = useRouter();
  const request = useMutation(api.loans.request);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [start, setStart] = useState("");
  const today = new Date().toISOString().slice(0, 10);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const endDate = String(new FormData(e.currentTarget).get("end"));
    setBusy(true);
    setError("");
    try {
      const result = await request({ listingId, startDate: start, endDate });
      if (typeof result === "object") {
        setError(result.message + " Choose different dates and try again.");
        setBusy(false);
        return;
      }
      router.push("/my-requests");
    } catch (err) {
      setError(err instanceof ConvexError ? String(err.data) : "Request failed. Please try again.");
      setBusy(false);
    }
  }

  if (!open) return <button className="rounded-md bg-emerald-900 px-4 py-2 text-white" onClick={() => setOpen(true)}>{reserved ? "Request other dates" : "Request tool"}</button>;
  return <form onChange={() => setError("")} onSubmit={submit} className="space-y-3 border-t border-stone-200 pt-3">
    <div className="flex flex-wrap gap-3">
      <label>Start date<input type="date" className="block rounded border p-2" required min={today} value={start} onChange={e => setStart(e.target.value)} /></label>
      <label>End date<input type="date" className="block rounded border p-2" name="end" required min={start || today} /></label>
    </div>
    {error && <p role="alert" className="text-red-800">{error}</p>}
    <button className="rounded-md bg-emerald-900 px-4 py-2 text-white disabled:opacity-50" disabled={busy}>{busy ? "Sending…" : "Send request"}</button>
    <button type="button" className="px-4 py-2" disabled={busy} onClick={() => { setOpen(false); setError(""); }}>Cancel</button>
  </form>;
}



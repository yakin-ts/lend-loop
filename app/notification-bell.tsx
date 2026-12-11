"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../convex/_generated/api";

export function NotificationBell() {
  const notes = useQuery(api.notifications.recent);
  const markRead = useMutation(api.notifications.markRead);
  const unread = notes?.filter(note => note.unread) ?? [];
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function outside(event: Event) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  async function readRecent() {
    setSaving(true);
    setError("");
    try { await markRead({ eventIds: unread.map(note => note.eventId) }); }
    catch { setError("Could not mark notifications as read. Try again."); }
    finally { setSaving(false); }
  }

  return <div ref={root} className="relative">
    <button ref={trigger} aria-expanded={open} aria-controls={open ? "recent-notifications" : undefined}
      aria-label={unread.length ? `Notifications, ${unread.length} unread in recent activity` : "Notifications"} title="Notifications"
      onClick={() => setOpen(!open)} className="relative grid size-11 place-items-center rounded-full border border-stone-300 text-emerald-950 hover:bg-emerald-50 focus-visible:outline-2">
      <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9ZM10 20a2.3 2.3 0 0 0 4 0"/>
      </svg>
      {!!unread.length && <span aria-hidden="true" className="absolute -right-1 -top-1 rounded-full bg-emerald-900 px-1.5 text-xs font-semibold text-white">{unread.length}</span>}
    </button>
    {open && <section id="recent-notifications" aria-label="Recent notifications"
      className="fixed inset-x-3 z-30 mt-2 overflow-hidden rounded-xl border border-stone-300 bg-white shadow-lg sm:absolute sm:inset-x-auto sm:right-0 sm:w-96">
      <div className="flex items-center justify-between gap-2 border-b border-stone-200 bg-stone-50 px-4 py-3">
        <h2 className="font-serif text-xl text-emerald-950">Recent notifications</h2>
        {!!unread.length && <button className="rounded px-2 py-2 text-sm font-medium text-emerald-900 hover:underline" disabled={saving} onClick={readRecent}>Mark as read</button>}
      </div>
      {error && <p role="alert" className="px-4 pt-3 text-sm text-red-800">{error}</p>}
      {!notes?.length ? <p className="p-5 text-sm text-stone-600">{notes ? "New requests and lender decisions will appear here." : "Loading notifications…"}</p> :
        <ul className="max-h-[55dvh] divide-y divide-stone-200 overflow-y-auto">{notes.map(note => {
          const incoming = note.type === "loan.requested";
          const date = new Date(note.createdAt);
          return <li key={note.eventId}>
            <Link href={incoming ? "/incoming-requests" : "/my-requests"} onClick={() => setOpen(false)}
              className="block px-4 py-3 hover:bg-stone-50 focus-visible:outline-offset-[-3px]">
              <div className="flex items-center gap-2">
                {note.unread && <span className="size-2 shrink-0 rounded-full bg-emerald-700"><span className="sr-only">Unread</span></span>}
                <strong className="text-sm text-emerald-950">{incoming ? "New borrowing request" : note.type === "loan.overdue" ? "Tool return overdue" : note.type === "loan.approved" ? "Request approved" : "Request declined"}</strong>
              </div>
              <p className="mt-1 wrap-anywhere">{note.toolName}</p>
              <time dateTime={date.toISOString()} className="text-xs text-stone-600">{date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</time>
            </Link>
          </li>;
        })}</ul>}
    </section>}
  </div>;
}

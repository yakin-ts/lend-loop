import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx } from "./_generated/server";
import { member } from "./lib/member";

import { enqueue } from "./notifications";

function today() {
  return new Date(Date.now()).toISOString().slice(0, 10);
}

function isCalendarDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

async function availableListing(ctx: MutationCtx, id: Id<"listings">) {
  const listing = await ctx.db.get("listings", id);
  if (!listing || listing.archived || !listing.available) throw new ConvexError("Tool is unavailable.");
  return listing;
}

async function lenderLoan(ctx: MutationCtx, id: Id<"loans">, expected: "pending" | "approved") {
  const lender = await member(ctx);
  const loan = await ctx.db.get("loans", id);
  if (!loan || loan.lender !== lender) throw new ConvexError("Loan unavailable for this action.");
  if (loan.status !== expected) throw new ConvexError(`Loan must be ${expected}.`);
  return loan;
}

async function bookingConflict(ctx: MutationCtx, listingId: Id<"listings">, startDate: string, endDate: string) {
  const overlap = await ctx.db.query("loans").withIndex("by_listing_status_end", q =>
    q.eq("listingId", listingId).eq("status", "approved").gte("endDate", startDate)
  ).filter(q => q.lte(q.field("startDate"), endDate)).first();
  if (!overlap) return null;
  const dates = overlap.startDate === overlap.endDate ? "on " + overlap.startDate : "from " + overlap.startDate + " through " + overlap.endDate;
  return { code: "BOOKING_CONFLICT" as const, message: `This tool is already booked ${dates}.` };
}

export const request = mutation({
  args: { listingId: v.id("listings"), startDate: v.string(), endDate: v.string() },
  handler: async (ctx, { listingId, startDate, endDate }) => {
    const borrower = await member(ctx);
    if (!isCalendarDate(startDate) || !isCalendarDate(endDate) || startDate < today() || endDate < startDate) {
      throw new ConvexError("Choose valid dates starting today or later, with the end on or after the start.");
    }
    const listing = await availableListing(ctx, listingId);
    if (borrower === listing.owner) throw new ConvexError("You cannot borrow your own tool.");
    const conflict = await bookingConflict(ctx, listingId, startDate, endDate);
    if (conflict) return conflict;
    const loanId = await ctx.db.insert("loans", {
      listingId, toolName: listing.name, lender: listing.owner, borrower, startDate, endDate, status: "pending",
    });
    await enqueue(ctx, loanId, "loan.requested", listing.owner);
    return loanId;
  },
});

const loanArgs = { loanId: v.id("loans") };

export const approve = mutation({
  args: loanArgs,
  handler: async (ctx, { loanId }) => {
    const loan = await lenderLoan(ctx, loanId, "pending");
    await availableListing(ctx, loan.listingId);
    if (loan.endDate < today()) throw new ConvexError("The requested dates have passed.");
    // Reading this index range inside the write transaction makes racing approvals conflict.
    const conflict = await bookingConflict(ctx, loan.listingId, loan.startDate, loan.endDate);
    if (conflict) return conflict;
    await ctx.db.patch("loans", loanId, { status: "approved", decidedAt: Date.now() });
    await enqueue(ctx, loanId, "loan.approved", loan.borrower);
  },
});

export const decline = mutation({
  args: loanArgs,
  handler: async (ctx, { loanId }) => {
    const loan = await lenderLoan(ctx, loanId, "pending");
    await ctx.db.patch("loans", loanId, { status: "declined", decidedAt: Date.now() });
    await enqueue(ctx, loanId, "loan.declined", loan.borrower);
  },
});

export const confirmReturn = mutation({
  args: loanArgs,
  handler: async (ctx, { loanId }) => {
    await lenderLoan(ctx, loanId, "approved");
    await ctx.db.patch("loans", loanId, { status: "returned", returnedAt: Date.now() });
  },
});

export const history = query({
  args: { role: v.union(v.literal("borrower"), v.literal("lender")), paginationOpts: paginationOptsValidator },
  handler: async (ctx, { role, paginationOpts }) => {
    const user = await member(ctx);
    const loans = ctx.db.query("loans");
    const scoped = role === "borrower"
      ? loans.withIndex("by_borrower", q => q.eq("borrower", user))
      : loans.withIndex("by_lender", q => q.eq("lender", user));
    return scoped.order("desc").paginate(paginationOpts);
  },
});





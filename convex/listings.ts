import { ConvexError, v } from "convex/values";
import { mutation, query, type QueryCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";

import { member } from "./lib/member";

const fields = {
  name: v.string(), category: v.string(), condition: v.string(),
  description: v.string(), available: v.boolean(),
};
type Details = { name: string; category: string; condition: string; description: string; available: boolean };

function clean(input: Details) {
  function field(value: string, label: string, limit: number) {
    const trimmed = value.trim();
    if (!trimmed || trimmed.length > limit) throw new ConvexError(`${label} must be 1–${limit} characters.`);
    return trimmed;
  }
  return {
    name: field(input.name, "Name", 100), category: field(input.category, "Category", 60),
    condition: field(input.condition, "Condition", 100), description: field(input.description, "Description", 2000),
    available: input.available,
  };
}

async function requireOwner(ctx: QueryCtx, id: Id<"listings">) {
  const owner = await member(ctx);
  const listing = await ctx.db.get("listings", id);
  if (!listing || listing.archived || listing.owner !== owner) throw new ConvexError("Listing unavailable for editing.");
}

async function firstReservation(ctx: QueryCtx, listingId: Id<"listings">) {
  const loan = await ctx.db.query("loans").withIndex("by_listing_status_end", q =>
    q.eq("listingId", listingId).eq("status", "approved")
  ).first();
  return loan && { startDate: loan.startDate, endDate: loan.endDate };
}

export const publicBoard = query({
  args: {},
  returns: v.array(v.object({ name: v.string(), category: v.string() })),
  handler: async (ctx) => {
    const rows = await ctx.db.query("listings").withIndex("by_archived_available", q => q.eq("archived", false).eq("available", true)).collect();
    const tools = await Promise.all(rows.map(async ({ _id, name, category }) =>
      await firstReservation(ctx, _id) ? null : { name, category }
    ));
    return tools.filter(tool => tool !== null);
  },
});

export const board = query({
  args: { mine: v.optional(v.boolean()) },
  handler: async (ctx, { mine }) => {
    const owner = await member(ctx);
    const listings = ctx.db.query("listings");
    const rows = await (mine
      ? listings.withIndex("by_owner_archived", q => q.eq("owner", owner).eq("archived", false))
      : listings.withIndex("by_archived_available", q => q.eq("archived", false))
    ).collect();
    return Promise.all(rows.map(async ({ _id, name, category, condition, description, available, owner: lender }) => {
      const [reservation, trusted] = await Promise.all([
        firstReservation(ctx, _id),
        ctx.db.query("trustedLenders").withIndex("by_owner", q => q.eq("owner", lender)).unique(),
      ]);
      return {
        _id, name, category, condition, description, mine: lender === owner, trustedLender: trusted !== null,
        acceptingRequests: available, available: available && !reservation, reservation,
      };
    }));
  },
});

export const create = mutation({
  args: fields,
  handler: async (ctx, args) => {
    const owner = await member(ctx);
    return ctx.db.insert("listings", { ...clean(args), owner, archived: false });
  },
});

export const edit = mutation({
  args: { id: v.id("listings"), ...fields },
  handler: async (ctx, { id, ...details }) => {
    await requireOwner(ctx, id);
    await ctx.db.patch("listings", id, clean(details));
  },
});

export const remove = mutation({
  args: { id: v.id("listings") },
  handler: async (ctx, { id }) => {
    await requireOwner(ctx, id);
    await ctx.db.patch("listings", id, { archived: true });
  },
});

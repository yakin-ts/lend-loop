import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  admins: defineTable({ clerkUserId: v.string() }).index("by_user", ["clerkUserId"]),
  trustedLenders: defineTable({ owner: v.string() }).index("by_owner", ["owner"]),
  listings: defineTable({
    name: v.string(),
    category: v.string(),
    condition: v.string(),
    description: v.string(),
    owner: v.string(),
    available: v.boolean(),
    archived: v.boolean(),
  }).index("by_archived_available", ["archived", "available"])
    .index("by_owner_archived", ["owner", "archived"]),
  loans: defineTable({
    listingId: v.id("listings"),
    toolName: v.string(),
    borrower: v.string(),
    lender: v.string(),
    startDate: v.string(),
    endDate: v.string(),
    status: v.union(v.literal("pending"), v.literal("approved"), v.literal("declined"), v.literal("returned")),
    decidedAt: v.optional(v.number()),
    returnedAt: v.optional(v.number()),
  }).index("by_listing_status_end", ["listingId", "status", "endDate"])
    .index("by_borrower", ["borrower"])
    .index("by_lender", ["lender"]),
  workflowEvents: defineTable({
    type: v.string(),
    confirmedAt: v.optional(v.number()),
  }),
});

import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  reviewerFixtures: defineTable({
    lender: v.string(), drill: v.id("listings"), ladder: v.id("listings"), overdue: v.id("loans"),
  }).index("by_lender", ["lender"]),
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
    .index("by_status_end", ["status", "endDate"])
    .index("by_borrower", ["borrower"])
    .index("by_lender", ["lender"]),
  workflowEvents: defineTable({
    type: v.string(),
    confirmedAt: v.optional(v.number()),
    reminderDay: v.optional(v.string()),
    readAt: v.optional(v.number()),
    recipient: v.optional(v.string()),
    loanId: v.optional(v.id("loans")),
    attempts: v.optional(v.number()),
    delivery: v.optional(v.union(v.literal("pending"), v.literal("delivered"), v.literal("exhausted"))),
  }).index("by_loan", ["loanId"]).index("by_loan_reminder_day", ["loanId", "reminderDay"]).index("by_recipient_delivery", ["recipient", "delivery"]).index("by_delivery", ["delivery"]),
});

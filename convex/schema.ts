import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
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
  workflowEvents: defineTable({
    type: v.string(),
    confirmedAt: v.optional(v.number()),
  }),
});



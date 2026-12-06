import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  workflowEvents: defineTable({
    type: v.string(),
    confirmedAt: v.optional(v.number()),
  }),
});

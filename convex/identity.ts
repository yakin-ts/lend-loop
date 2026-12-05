import { queryGeneric } from "convex/server";
import { ConvexError, v } from "convex/values";

export const current = queryGeneric({
  args: {},
  returns: v.string(),
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new ConvexError("UNAUTHENTICATED");
    return identity.subject;
  },
});

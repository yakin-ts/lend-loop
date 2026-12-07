import { ConvexError } from "convex/values";
import type { QueryCtx } from "../_generated/server";

export async function member(ctx: QueryCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new ConvexError("Sign in required.");
  return identity.tokenIdentifier;
}

import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// Node's TS loader needs extensions for the extensionless imports used by Convex.
registerHooks({ resolve(specifier, context, next) {
  try { return next(specifier, context); } catch (error) {
    if (!specifier.startsWith(".") || error.code !== "ERR_MODULE_NOT_FOUND") throw error;
    return next(specifier + (specifier.includes("_generated/") ? ".js" : ".ts"), context);
  }
} });
const { advance } = await import("../convex/notifications.ts");
const { confirm } = await import("../convex/events.ts");

async function simulate(confirmOnAttempt) {
  const row = { _id: "event", type: "loan.requested", delivery: "pending", attempts: 0, recipient: "lender" };
  const scheduled = [];
  const ctx = {
    db: {
      get: async () => row, normalizeId: (_table, id) => id,
      patch: async (_table, _id, fields) => Object.assign(row, fields),
    },
    scheduler: { runAfter: async (delay, fn, args) => scheduled.push({ delay, fn, args }) },
  };
  const attempts = [];
  for (let expected = 0; expected <= 3; expected++) {
    const before = scheduled.length;
    await advance._handler(ctx, { id: row._id, expected });
    const jobs = scheduled.slice(before);
    if (!jobs.length) break;
    const [retry, delivery] = jobs;
    assert.equal(retry.args.expected, expected + 1);
    assert.ok(retry.delay > 0);
    assert.equal(delivery.args.id, row._id);
    attempts.push(delivery.args);
    if (attempts.length === confirmOnAttempt) {
      await confirm._handler(ctx, { eventId: row._id });
      const timestamp = row.confirmedAt;
      await confirm._handler(ctx, { eventId: row._id });
      assert.equal(row.confirmedAt, timestamp);
    }
  }
  return { row, attempts };
}
const recovered = await simulate(2);
assert.equal(recovered.row.delivery, "delivered");
assert.equal(recovered.attempts.length, 2);
assert.deepEqual(recovered.attempts[0], recovered.attempts[1]);
const failed = await simulate(Infinity);
assert.equal(failed.row.delivery, "exhausted");
assert.equal(failed.attempts.length, 3);
console.log("Retry recovery, stable delivery ID, duplicate receipt and exhausted attempts passed.");

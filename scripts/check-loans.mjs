import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promisify } from "node:util";

const exec = promisify(execFile);
const runId = randomUUID();
const lender = "lender-" + runId;
const borrowers = ["first-" + runId, "second-" + runId];
async function run(fn, args, subject) {
  const command = ["node_modules/convex/bin/main.js", "run", fn, JSON.stringify(args)];
  if (subject) command.push("--identity", JSON.stringify({ subject }));
  const { stdout } = await exec(process.execPath, command);
  return stdout.trim() ? JSON.parse(stdout) : null;
}
function day(offset) {
  return new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
}
const listingId = await run("listings:create", {
  name: "Loan rules test", category: "Test", condition: "Good", description: "Temporary verification listing", available: true,
}, lender);
const request = (user, startDate = day(2), endDate = day(3)) =>
  run("loans:request", { listingId, startDate, endDate }, user);
const transition = (fn, loanId, user = lender) => run("loans:" + fn, { loanId }, user);
const history = async (role, user) => (await run("loans:history", {
  role, paginationOpts: { cursor: null, numItems: 20 },
}, user)).page;
let archived = false;
try {
  await Promise.all([
    assert.rejects(request(undefined), /Sign in required/),
    assert.rejects(request(lender), /own tool/),
    ...[["2099-02-29", "2099-03-01"], [day(-1), day(2)], [day(3), day(2)]].map(
      ([start, end]) => assert.rejects(request(borrowers[0], start, end), /Choose valid dates/)),
  ]);
  const ids = await Promise.all([request(borrowers[0]), request(borrowers[1], day(3), day(4))]);
  await Promise.all([
    assert.rejects(transition("confirmReturn", ids[0]), /must be approved/),
    ...["approve", "decline", "confirmReturn"].map(fn =>
      assert.rejects(transition(fn, ids[0], borrowers[0]), /unavailable for this action/)),
  ]);
  const race = await Promise.all(ids.map(id => transition("approve", id)));
  assert.equal(race.filter(result => result === null).length, 1);
  const loser = race.findIndex(result => result?.code === "BOOKING_CONFLICT");
  assert.ok(loser >= 0);
  assert.equal((await request(borrowers[0], day(3), day(3))).code, "BOOKING_CONFLICT");
  const winner = 1 - loser;
  const adjacent = await request(borrowers[0], day(5), day(5));
  await transition("approve", adjacent);
  await run("listings:remove", { id: listingId }, lender);
  archived = true;
  await assert.rejects(request(borrowers[1]), /Tool is unavailable/);
  await assert.rejects(transition("approve", ids[loser]), /Tool is unavailable/);
  await transition("decline", ids[loser]);
  await transition("confirmReturn", ids[winner]);
  await Promise.all([
    assert.rejects(transition("confirmReturn", ids[winner]), /must be approved/),
    assert.rejects(transition("approve", ids[loser]), /must be pending/),
  ]);
  const records = await history("lender", lender);
  assert.equal(records.length, 3);
  assert.equal(records.find(r => r._id === ids[winner]).status, "returned");
  assert.equal(records.find(r => r._id === ids[loser]).status, "declined");
  assert.equal(records.find(r => r._id === adjacent).status, "approved");
  assert.ok(records.every(r => r.listingId === listingId && r.toolName === "Loan rules test"));
  const own = await history("borrower", borrowers[1]);
  assert.deepEqual(own.map(r => r._id), [ids[1]]);
  assert.deepEqual(await history("lender", borrowers[1]), []);
  await transition("confirmReturn", adjacent);
  console.log("Loan permissions, dates, concurrent approvals, transitions and archived history passed.");
} finally {
  if (!archived) await run("listings:remove", { id: listingId }, lender);
}


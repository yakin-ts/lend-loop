import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promisify } from "node:util";
import { setTimeout as wait } from "node:timers/promises";

const exec = promisify(execFile);
const suffix = randomUUID();
const lender = "lender-" + suffix;
const borrower = "borrower-" + suffix;
async function run(fn, args, subject) {
  const command = ["node_modules/convex/bin/main.js", "run", fn, JSON.stringify(args)];
  if (subject) command.push("--identity", JSON.stringify({ subject }));
  const { stdout } = await exec(process.execPath, command);
  return stdout.trim() && JSON.parse(stdout);
}
const listingId = await run("listings:create", {
  name: "Notification check", category: "Test", condition: "Good", description: "Temporary test", available: true,
}, lender);
try {
  const date = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const request = () => run("loans:request", { listingId, startDate: date, endDate: date }, borrower);
  const first = await request();
  const second = await request();
  await run("loans:approve", { loanId: first }, lender);
  await run("loans:decline", { loanId: second }, lender);
  await run("loans:confirmReturn", { loanId: first }, lender);
  async function check(subject, types) {
    const deadline = Date.now() + 120000;
    let rows;
    do {
      rows = await run("notifications:recent", {}, subject);
      if (rows.length >= types.length) break;
      await wait(2000);
    } while (Date.now() < deadline);
    assert.deepEqual(rows.map(row => row.type).sort(), types.sort());
    assert.equal(new Set(rows.map(row => row.eventId)).size, types.length);
    return rows;
  }
  const [arrivals] = await Promise.all([
    check(lender, ["loan.requested", "loan.requested"]),
    check(borrower, ["loan.approved", "loan.declined"]),
  ]);
  await run("events:confirm", { eventId: arrivals[0].eventId });
  await check(lender, ["loan.requested", "loan.requested"]);
  assert.deepEqual(await run("notifications:recent", {}, "other-" + suffix), []);
  console.log("All three transitions reached their recipients; duplicate acknowledgment left one receipt per event.");
} finally {
  await run("listings:remove", { id: listingId }, lender);
}

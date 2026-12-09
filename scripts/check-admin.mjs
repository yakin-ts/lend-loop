import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promisify } from "node:util";

const exec = promisify(execFile);
const runId = randomUUID();
const admin = "user_admin_check_" + runId;
const lender = "lender-" + runId;
const borrower = "borrower-" + runId;
const name = "Moderation check " + runId;
async function run(fn, args, subject) {
  const command = ["node_modules/convex/bin/main.js", "run", fn, JSON.stringify(args)];
  if (subject) command.push("--identity", JSON.stringify({ subject }));
  const { stdout } = await exec(process.execPath, command);
  return stdout.trim() ? JSON.parse(stdout) : null;
}

const listingId = await run("listings:create", {
  name, category: "Test", condition: "Good", description: "Temporary moderation listing", available: true,
}, lender);
const page = { paginationOpts: { cursor: null, numItems: 25 } };
const grant = enabled => run("admin:setAccess", { clerkUserId: admin, enabled });
let removed = false;
try {
  const date = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const loanId = await run("loans:request", { listingId, startDate: date, endDate: date }, borrower);
  await grant(true);
  for (const subject of [undefined, borrower, lender]) {
    assert.equal(await run("admin:canModerate", {}, subject), false);
    await Promise.all([
      ["admin:activeListings", page], ["admin:trustedLenders", page], ["admin:revokeTrust", { owner: lender }], ["admin:allLoans", page], ["admin:trustLender", { listingId }], ["admin:removeListing", { listingId }],
    ].map(([fn, args]) => assert.rejects(run(fn, args, subject), /Admin access required/)));
  }
  assert.equal(await run("admin:canModerate", {}, admin), true);
  await run("admin:trustLender", { listingId }, admin);
  const board = await run("listings:board", {}, borrower);
  assert.equal(board.find(row => row._id === listingId)?.trustedLender, true);
  assert.equal(await run("admin:canModerate", {}, lender), false);
  const publicTools = await run("listings:publicBoard", {});
  assert.deepEqual(publicTools.find(row => row.name === name), { name, category: "Test" });
  await run("admin:removeListing", { listingId }, admin);
  removed = true;
  assert.equal((await run("listings:board", {}, lender)).some(row => row._id === listingId), false);
  assert.ok((await run("admin:allLoans", page, admin)).page.some(row => row._id === loanId));
  const owner = (await run("admin:allLoans", page, admin)).page.find(row => row._id === loanId).lender;
  assert.ok((await run("admin:trustedLenders", page, admin)).page.some(row => row.owner === owner));
  await run("admin:revokeTrust", { owner }, admin);
  assert.ok(!(await run("admin:trustedLenders", page, admin)).page.some(row => row.owner === owner));
  await grant(false);
  await assert.rejects(run("admin:allLoans", page, admin), /Admin access required/);
  console.log("Admin moderation, direct access denials, public projection, archived history and revocation passed.");
} finally {
  try { await grant(false); }
  finally { if (!removed) await run("listings:remove", { id: listingId }, lender); }
}


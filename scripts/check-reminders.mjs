import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const exec = promisify(execFile);
if (!process.env.CONVEX_DEPLOYMENT?.startsWith("dev:")) throw new Error("Use a development deployment.");
const endpoint = new URL("/webhooks/reminders", process.env.NEXT_PUBLIC_CONVEX_SITE_URL);
const suffix = randomUUID();
const identity = name => ({ subject: name + suffix, issuer: "https://test.invalid" });
const lender = identity("lender");
const borrower = identity("borrower");
const tokenId = identity => identity.issuer + "|" + identity.subject;
async function cli(...args) {
  const { stdout } = await exec(process.execPath, ["node_modules/convex/bin/main.js", ...args]);
  return stdout.trim();
}
async function run(fn, args, identity) {
  const out = await cli("run", fn, JSON.stringify(args), "--identity", JSON.stringify(identity));
  return out && JSON.parse(out);
}
const day = new Date().toISOString().slice(0, 10);
async function post(fields, valid = true) {
  const payload = JSON.stringify({ ...fields, day, issuedAt: Date.now() });
  const signature = createHmac("sha256", process.env.CALLBACK_SIGNING_SECRET).update(payload).digest("hex");
  return fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json", "X-LendLoop-Signature": valid ? signature : "0".repeat(64) }, body: JSON.stringify({payload}) });
}
async function workflow() {
  await exec("docker", ["compose", "--env-file", ".env.local", "exec", "-T", "-e", "N8N_RUNNERS_BROKER_PORT=5681", "n8n", "n8n", "execute", "--id=lendLoopRemind01"]);
}
const dir = await mkdtemp(join(tmpdir(), "lendloop-reminders-"));
const listingId = await run("listings:create", {name:"Reminder check", category:"Test", condition:"Good", description:"Overdue fixture", available:true}, lender);
const history = () => run("loans:history", {role:"lender", paginationOpts:{cursor:null,numItems:10}}, lender);
try {
  const fixture = {listingId, toolName:"Reminder check", borrower:tokenId(borrower), lender:tokenId(lender), startDate:"2020-01-01", endDate:"2020-01-02", status:"approved"};
  const file = join(dir, "loans.jsonl");
  await writeFile(file, [fixture, {...fixture,startDate:"2020-01-03",endDate:"2020-01-04"}, {...fixture,startDate:"2020-01-05",endDate:"2020-01-06"}].map(x=>JSON.stringify(x)).join("\n"));
  await cli("import","--table","loans","--append","--yes",file);
  const [first, second, race] = (await history()).page;
  assert.equal((await post({type:"reminder.list",cursor:null},false)).status,401);
  assert.equal((await post({type:"reminder.record",loanId:first._id},false)).status,401);
  let cursor=null;
  const candidates=[];
  do {
    const response=await post({type:"reminder.list",cursor});
    assert.equal(response.status,200);
    const page=await response.json();
    candidates.push(...page.loanIds);
    cursor=page.cursor;
  } while(cursor);
  assert.ok(candidates.includes(race._id));
  await run("loans:confirmReturn",{loanId:race._id},lender);
  assert.deepEqual(await (await post({type:"reminder.record",loanId:race._id})).json(),{status:"skipped"});
  const write=()=>post({type:"reminder.record",loanId:first._id});
  const lost=await write();
  assert.equal(lost.status,200);
  await lost.body.cancel();
  const [a,b]=await Promise.all([write(),write()]);
  assert.deepEqual(await a.json(),await b.json());
  await workflow();
  await workflow();
  const notices=await run("notifications:recent",{},borrower);
  assert.equal(notices.filter(n=>n.type==="loan.overdue").length,2);
  const result=await (await post({type:"reminder.record",loanId:second._id})).json();
  assert.ok(notices.some(n=>n.eventId===result.eventId));
  console.log("Two n8n runs, discarded acknowledgment, concurrent writes, invalid signatures and return race passed.");
} finally {
  try {
    for(const loan of (await history()).page) if(loan.status==="approved") await run("loans:confirmReturn",{loanId:loan._id},lender);
    await run("listings:remove",{id:listingId},lender);
  } finally { await rm(dir,{recursive:true}); }
}

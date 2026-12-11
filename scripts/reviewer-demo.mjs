import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { promisify } from "node:util";
import { chromium } from "playwright-core";

const exec = promisify(execFile);
const mode = process.argv[2] ?? "seed";
const deployment = process.env.CONVEX_DEPLOYMENT;
const secret = process.env.CLERK_SECRET_KEY;
if (!["seed", "open", "verify"].includes(mode) || !deployment?.startsWith("dev:") || !secret?.startsWith("sk_test_")) {
  throw new Error("Use seed, open or verify with a Convex development deployment and Clerk development key.");
}
const origin = new URL(process.env.APP_ORIGIN || "http://localhost:3000");
if (!["localhost", "127.0.0.1"].includes(origin.hostname)) throw new Error("Use a local app URL.");
const key = createHash("sha256").update(deployment).digest("hex").slice(0, 12);
async function clerk(path, body) {
  const response = await fetch("https://api.clerk.com/v1/" + path, {
    method: body ? "POST" : "GET", headers: { Authorization: "Bearer " + secret, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`Clerk returned HTTP ${response.status} for ${path.split("?")[0]}: ${(await response.json()).errors?.map(e => e.message).join(", ")}`);
  return response.json();
}
async function user(role) {
  const email = `lendloop-${role}-${key}@example.com`;
  const marker = deployment + "/" + role;
  const matches = await clerk("users?email_address=" + encodeURIComponent(email));
  if (matches.length) {
    if (matches.length !== 1 || matches[0].private_metadata?.lendLoopDemo !== marker) throw new Error("Demo identity collision.");
    return matches[0].id;
  }
  return (await clerk("users", { email_address: [email], skip_password_requirement: true,
    private_metadata: { lendLoopDemo: marker } })).id;
}

const [lenderId, borrowerId, adminId] = await Promise.all(["lender", "borrower", "admin"].map(user));
async function seed() {
  const { stdout } = await exec(process.execPath, ["node_modules/convex/bin/main.js", "run", "reviewer:seed", JSON.stringify({ lenderId, borrowerId, adminId })]);
  return JSON.parse(stdout);
}
const fixtures = mode === "open" ? null : await seed();
if (fixtures) console.log("Reviewer fixtures ready", fixtures);
if (mode !== "seed") {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "msedge", headless: mode !== "open" });
  try {
    async function session(id, path) {
      const page = await browser.newPage();
      await page.goto(origin.href, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => window.Clerk?.loaded, undefined, {timeout:90000});
      const { token } = await clerk("sign_in_tokens", { user_id: id, expires_in_seconds: 120 });
      await page.evaluate(async ticket => {
        const signIn = await window.Clerk.client.signIn.create({ strategy: "ticket", ticket });
        await window.Clerk.setActive({ session: signIn.createdSessionId });
      }, token);
      await page.goto(new URL(path, origin).href, { waitUntil: "domcontentloaded" });
      await page.getByRole("link", { name: "My listings", exact:true }).waitFor();
      return page;
    }
    const lender = await session(lenderId, "/incoming-requests");
    const borrower = await session(borrowerId, "/");
    const admin = await session(adminId, "/admin");
    await admin.getByRole("heading", { name: "Active listings" }).waitFor();
    if (mode === "open") {
      console.log("Three isolated browser sessions are open. Press Enter here to close them.");
      await new Promise(resolve => process.stdin.once("data", resolve));
      process.stdin.pause();
    } else {
      const visitor = await browser.newPage();
      await visitor.goto(origin.href, { waitUntil: "domcontentloaded" });
      const drill = "Reviewer cordless drill";
      const publicDrill = visitor.getByRole("cell", { name: drill, exact: true });
      await publicDrill.waitFor();
      const card = page => page.getByRole("listitem").filter({has: page.getByRole("heading", {name:drill,exact:true})});
      const item = card(borrower);
      await item.getByRole("button", {name:"Request tool"}).click();
      const day = new Date(Date.now() + 86400000).toISOString().slice(0,10);
      await item.getByLabel("Start date").fill(day);
      await item.getByLabel("End date").fill(day);
      await item.getByRole("button", {name:"Send request"}).click();
      await borrower.getByRole("heading", {name:"My requests"}).waitFor();
      await card(lender).filter({hasText:"pending"}).first().getByRole("button", {name:"Approve",exact:true}).click();
      const approved = card(borrower).filter({hasText:"approved"}).first();
      await approved.waitFor();
      await publicDrill.waitFor({state:"detached"});
      await approved.getByText("Recent automation activity").click();
      await approved.getByText(/Approval notification.*delivered/).waitFor({timeout:100000});
      const ladder = "Reviewer folding ladder";
      const late = lender.getByRole("listitem").filter({has:lender.getByRole("heading",{name:ladder,exact:true})}).filter({has:lender.getByRole("button",{name:"Confirm return"})});
      async function reminders() {
        await exec("docker", ["compose","--env-file",".env.local","exec","-T","-e","N8N_RUNNERS_BROKER_PORT=5681","n8n","n8n","execute","--id=lendLoopRemind01"]);
      }
      await reminders();
      await reminders();
      await late.getByText("Recent automation activity").click();
      await late.getByText(/Overdue reminder.*delivered/).first().waitFor();
      const count = async () => {
        const {stdout} = await exec(process.execPath, ["node_modules/convex/bin/main.js","run","--inline-query",
          `(await ctx.db.query("workflowEvents").withIndex("by_loan_reminder_day", q => q.eq("loanId", ${JSON.stringify(fixtures.overdue)}).eq("reminderDay", ${JSON.stringify(new Date().toISOString().slice(0,10))})).take(2)).length`]);
        return Number(stdout.trim());
      };
      assert.equal(await count(),1);
      await late.getByRole("button",{name:"Confirm return"}).click();
      await late.waitFor({state:"detached"});
      await reminders();
      assert.equal(await count(),1);
      await card(lender).getByRole("button",{name:"Confirm return"}).click();
      await publicDrill.waitFor();
      await seed();
      console.log("Public board, three reviewer sessions, approval, delivered activity, daily reminder deduplication and both returns passed. Fixtures refreshed.");
    }
  } finally {await browser.close();}
}




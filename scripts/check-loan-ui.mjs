import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright-core";

const origin = process.env.APP_ORIGIN || "http://localhost:3107";
const secret = process.env.CLERK_SECRET_KEY;
if (!secret?.startsWith("sk_test_")) throw new Error("A Clerk development instance is required.");
const run = randomUUID().slice(0, 12);
const tool = "Drill " + run.slice(0, 8);
const users = [];
async function clerk(path, method, body) {
  const response = await fetch("https://api.clerk.com/v1/" + path, {
    method, headers: { Authorization: "Bearer " + secret, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`Clerk ${path.split("/")[0]} failed: ${response.status} ${(await response.json()).errors?.map(e => e.message)}`);
  return response.json();
}

const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "msedge" });
async function session(role) {
  const { id } = await clerk("users", "POST", {
    email_address: [`lendloop-${role}-${run}+clerk_test@example.com`],
    skip_password_requirement: true,
  });
  users.push(id);
  const { token } = await clerk("sign_in_tokens", "POST", { user_id: id, expires_in_seconds: 180 });
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(origin, { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForFunction(() => window.Clerk?.loaded, undefined, { timeout: 90000 });
  await page.evaluate(async ticket => {
    const clerk = window.Clerk;
    const result = await clerk.client.signIn.create({ strategy: "ticket", ticket });
    await clerk.setActive({ session: result.createdSessionId });
  }, token);
  await page.getByRole("link", { name: "My listings", exact: true }).waitFor();
  return page;
}

const date = offset => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
let lender;
let created = false;
try {
  lender = await session("lender");
  const borrower = await session("borrower");
  await lender.goto(origin + "/my-listings", { waitUntil: "domcontentloaded" });
  await lender.getByRole("button", { name: "Add listing" }).click();
  const form = lender.locator("form");
  for (const [label, value] of Object.entries({ name: tool, category: "Workshop", condition: "Good", Description: "Two-session UI check" })) {
    await form.getByLabel(label, { exact: true }).fill(value);
  }
  await form.getByRole("button", { name: "Save listing" }).click();
  await lender.getByRole("heading", { name: tool }).waitFor();
  created = true;
  const bookingErrors = [];
  borrower.on("console", msg => {
    if (msg.type() === "error" && msg.text().includes("loans:request")) bookingErrors.push(msg.text());
  });
  const card = borrower.getByRole("listitem").filter({ has: borrower.getByRole("heading", { name: tool }) });
  const visitor = await browser.newPage();
  await visitor.goto(origin, { waitUntil: "domcontentloaded", timeout: 90000 });
  const publicTool = visitor.getByRole("cell", { name: tool, exact: true });
  await publicTool.waitFor();
  async function submit(label = "Request tool") {
    await card.getByRole("button", { name: label }).click();
    await card.getByLabel("Start date").fill(date(1));
    await card.getByLabel("End date").fill(date(3));
    await card.getByRole("button", { name: "Send request" }).click();
  }
  await submit();
  await borrower.getByRole("heading", { name: "My requests" }).waitFor();
  await borrower.getByText("pending", { exact: true }).waitFor();
  await lender.getByRole("link", { name: "Incoming requests" }).click();
  await lender.getByRole("button", { name: "Approve", exact: true }).click();
  await borrower.getByText("approved", { exact: true }).waitFor();
  await borrower.getByRole("link", { name: "Tool board" }).click();
  await publicTool.waitFor({ state: "detached" });
  await card.getByText(/Reserved/).waitFor();
  await submit("Request other dates");
  await card.getByRole("alert").waitFor();
  assert.match(await card.getByRole("alert").innerText(), /already booked/);
  assert.deepEqual(bookingErrors, []);
  await card.getByLabel("End date").fill(date(4));
  await card.getByRole("alert").waitFor({ state: "detached" });
  await lender.getByRole("button", { name: "Confirm return" }).click();
  await borrower.getByRole("link", { name: "My requests" }).click();
  await publicTool.waitFor();
  for (const page of [borrower, lender]) {
    await page.getByText("returned", { exact: true }).waitFor();
    await page.getByText(date(3), { exact: true }).waitFor();
  }
  console.log("Two independent Clerk sessions verified request, approval, booking conflict, and return for " + tool);
} finally {
  try {
    if (created) {
      await lender.goto(origin + "/my-listings", { waitUntil: "domcontentloaded" });
      lender.once("dialog", dialog => dialog.accept());
      await lender.getByRole("button", { name: "Remove" }).click();
      await lender.getByRole("heading", { name: tool }).waitFor({ state: "detached" });
    }
  } finally {
    await browser.close();
    await Promise.all(users.map(id => clerk("users/" + id, "DELETE")));
  }
}





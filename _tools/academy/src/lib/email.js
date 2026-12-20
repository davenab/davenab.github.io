// Outgoing email. Every message is recorded in email_outbox. Real delivery happens only when a provider is
// configured (EMAIL_PROVIDER=resend + RESEND_API_KEY secret). Without one, messages stay in the outbox,
// which an administrator can read on development and staging.
import { newId, now } from "./core.js";

export async function sendEmail(env, to, subject, body) {
  const id = newId("eml");
  let status = "dev_only";
  if (env.EMAIL_PROVIDER === "resend" && env.RESEND_API_KEY && env.EMAIL_FROM) {
    try {
      const r = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: env.EMAIL_FROM, to: [to], subject, text: body }),
      });
      status = r.ok ? "sent" : "failed";
    } catch { status = "failed"; }
  }
  // In production the body (which holds one-time links) is not kept once it has been sent.
  const keepBody = env.ENVIRONMENT !== "production" || status !== "sent";
  await env.DB.prepare("INSERT INTO email_outbox (id, to_email, subject, body, created_at, status) VALUES (?,?,?,?,?,?)")
    .bind(id, to, subject, keepBody ? body : "[sent]", now(), status).run();
  return status;
}

export const templates = {
  security: (what) => [`DaveNab Academy: ${what}`,
    `${what} on your DaveNab Academy account.\n\nIf this was you, there is nothing to do. If it wasn't, reset your password straight away with "Forgot password" on the sign-in page and contact academy support.`],
  verify: (link) => ["Confirm your DaveNab Academy email",
    `Welcome to DaveNab Academy.\n\nConfirm your email address with this link (valid for 24 hours):\n${link}\n\nIf you didn't create an account, you can ignore this email.`],
  existing: (link) => ["Someone tried to sign up with your email",
    `Someone tried to create a DaveNab Academy account with this email address, but you already have one.\n\nIf it was you, sign in here: ${link}\nIf you've forgotten your password, use "Forgot password" on that page.`],
  reset: (link) => ["Reset your DaveNab Academy password",
    `Use this link to choose a new password (valid for 1 hour):\n${link}\n\nIf you didn't ask for this, you can ignore this email. Your password stays the same.`],
  changeEmail: (link) => ["Confirm your new email address",
    `Confirm that you want to use this address for DaveNab Academy (valid for 24 hours):\n${link}`],
  emailChanged: (newEmail) => ["Your DaveNab Academy email was changed",
    `The email for your DaveNab Academy account was changed to ${newEmail}. If this wasn't you, reply to this email straight away.`],
};

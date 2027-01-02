import { createHmac } from "node:crypto";
import { base32Encode } from "@/lib/totp";

// What opens the app tried, made again at each run (playwright.config.ts):
// good for its own database, which goes with it.

const from = (name: string) => {
  const secret = process.env.UI_SECRET;
  if (!secret) {
    throw new Error("UI_SECRET is not set.");
  }
  return createHmac("sha256", secret).update(name).digest();
};

export const PASSWORD = from("password").toString("base64url");
export const TOTP_SECRET = base32Encode(from("code").subarray(0, 20));
export const NOTES_KEY = from("notes").toString("base64");
export const SESSION_SECRET = from("session").toString("base64");

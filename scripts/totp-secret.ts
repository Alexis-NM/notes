// Prints a new secret for the login code, to put in SITE_TOTP_SECRET, and
// the address to give the authenticator (1Password, Bitwarden, Apple's
// Passwords, Google Authenticator… accept either the secret or the address):
//   bun run --silent totp-secret
// Then enter it in the authenticator, check that a code logs in locally, and
// only then set it in Vercel (sensitive) and redeploy.
import { newSecret, otpauthUri } from "../lib/totp";

const secret = newSecret();
console.log(`SITE_TOTP_SECRET=${secret}`);
console.log(otpauthUri(secret, "alexis", "notes.ondes.dev"));

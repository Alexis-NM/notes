// Prints the hash to put in SITE_PASSWORD_HASH, for the password read from
// stdin, so that it is neither typed nor shown:
//   pbpaste | bun run --silent hash-password
import { hashPassword } from "../lib/auth";

const password = (await Bun.stdin.text()).replace(/\r?\n$/, "");
if (password.length < 16) {
  console.error(
    "Give a password of at least 16 characters, made by a password manager.",
  );
  process.exit(1);
}
console.log(await hashPassword(password));

import { base32Decode, hotp } from "@/lib/totp";
import { expect, test } from "./app";
import { SESSION_FILE } from "./places";
import { PASSWORD, TOTP_SECRET } from "./secrets";

// Once for all the tests: a code opens only one session.
test("logs in with the password and the code", async ({ app, page }) => {
  await page.goto("/notes");
  await expect(page).toHaveURL(/\/login/);
  await page.getByLabel("Mot de passe").fill(PASSWORD);
  await page
    .getByLabel("Code")
    .fill(hotp(base32Decode(TOTP_SECRET), Math.floor(Date.now() / 30_000)));
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page).toHaveURL(/\/notes\/[\da-f-]{36}/);
  await page.context().storageState({ path: SESSION_FILE });
  // One to find, and to link.
  await app.open("# Une autre note\n\nAvec un peu de texte.");
  await app.expectSaved("# Une autre note\n\nAvec un peu de texte.");
});

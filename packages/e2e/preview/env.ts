/**
 * Settings for the preview tests, all from the environment (the PR's
 * Preview job sets them from GitHub secrets). Locally, run
 * `node packages/web/scripts/preview-db.ts up <pr>` and export the same names.
 */
function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name} to run the preview tests.`);
  return value;
}

export const env = {
  /** e.g. https://pr-12.christmas-cards.drewdecarme.com */
  get baseURL() {
    return required("E2E_BASE_URL");
  },
  /** The CI Gmail account; mail goes to <name>+<tag>@gmail.com. */
  get gmailAddress() {
    return required("E2E_GMAIL_ADDRESS");
  },
  /** A Google app password for that account (IMAP). */
  get gmailAppPassword() {
    return required("E2E_GMAIL_APP_PASSWORD");
  },
  /** Something unique to this run, for the email's +tag. */
  get runTag() {
    const run = process.env.GITHUB_RUN_ID ?? `local${Date.now()}`;
    const attempt = process.env.GITHUB_RUN_ATTEMPT ?? "1";
    return `${run}-${attempt}`;
  }
};

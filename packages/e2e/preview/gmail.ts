import { ImapFlow } from "imapflow";
import { simpleParser, type ParsedMail } from "mailparser";

import { env } from "./env.ts";

const folders = { INBOX: "Inbox", "[Gmail]/Spam": "Spam" } as const;
export type Folder = (typeof folders)[keyof typeof folders];

/** <name>+<tag>@gmail.com: delivered to the CI inbox, unique to this run. */
export function tagged(tag: string) {
  const [name, domain] = env.gmailAddress.split("@");
  return `${name}+${tag}@${domain}`;
}

function connect() {
  return new ImapFlow({
    host: "imap.gmail.com",
    port: 993,
    secure: true,
    auth: { user: env.gmailAddress, pass: env.gmailAppPassword },
    logger: false
  });
}

/**
 * Waits for the email sent to `to`, checking the inbox and spam, then moves
 * it to the trash (emptied by Gmail after 30 days).
 */
export async function receive(
  to: string,
  { timeoutMs = 180_000 } = {}
): Promise<{ folder: Folder; mail: ParsedMail }> {
  const client = connect();
  await client.connect();
  try {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      for (const [path, folder] of Object.entries(folders)) {
        const lock = await client.getMailboxLock(path);
        try {
          // Gmail's search may treat +tags loosely, so check the header too.
          const uids = (await client.search({ to }, { uid: true })) || [];
          for (const uid of uids) {
            const msg = await client.fetchOne(
              String(uid),
              { source: true },
              { uid: true }
            );
            if (!msg || !msg.source) continue;
            const mail = await simpleParser(msg.source);
            const recipients = [mail.to ?? []]
              .flat()
              .flatMap((a) => a.value.map((v) => v.address?.toLowerCase()));
            if (!recipients.includes(to.toLowerCase())) continue;
            await client.messageMove(String(uid), "[Gmail]/Trash", {
              uid: true
            });
            return { folder: folder as Folder, mail };
          }
        } finally {
          lock.release();
        }
      }
      await new Promise((r) => setTimeout(r, 5_000));
    }
    throw new Error(
      `No email to ${to} in the inbox or spam after ${timeoutMs / 1000}s.`
    );
  } finally {
    await client.logout();
  }
}

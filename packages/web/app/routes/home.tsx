import { Form, useNavigation } from "react-router";

import type { Route } from "./+types/home";

import { Festive } from "~/components/Festive";
import { cloudflareContext, dbContext } from "~/lib/context";
import { normalizeEmail, type Season } from "~/lib/resend";
import { currentSeason, resendLinks } from "~/lib/resend.server";

export async function loader({ context }: Route.LoaderArgs) {
  const { env } = context.get(cloudflareContext);
  return {
    fromName: env.EMAIL_FROM_NAME,
    season: await currentSeason(context.get(dbContext))
  };
}

type ActionResult = { step: "sent"; email: string } | { step: "invalid" };

/**
 * "Can't find your email?" Answers the same whether or not the address is
 * on file, and sends after the response (waitUntil), so neither the words
 * nor the timing say who's on our list.
 */
export async function action({
  request,
  context
}: Route.ActionArgs): Promise<ActionResult> {
  const { env, ctx } = context.get(cloudflareContext);
  const form = await request.formData();
  const email = normalizeEmail(form.get("email"));
  if (!email) return { step: "invalid" };

  ctx.waitUntil(
    resendLinks(
      env,
      context.get(dbContext),
      new URL(request.url).origin,
      email
    ).catch((error) => console.error("resend failed", error))
  );
  return { step: "sent", email };
}

const SEASON_LINE: Record<Season, string> = {
  soon: "🎄 This year's cards are coming soon.",
  asking:
    "✉️ We're checking addresses now. Use the link in our email to confirm yours.",
  mailed: "🎁 This year's cards are in the mail. Merry Christmas!"
};

export default function Home({ loaderData, actionData }: Route.ComponentProps) {
  const { fromName, season } = loaderData;
  const busy = useNavigation().state !== "idle";

  return (
    <Festive fromName={fromName} below={<a href="/admin">Family sign-in →</a>}>
      <h1>Christmas Cards</h1>
      <p>
        We send holiday cards every year, and we want to make sure ours finds
        you. If you got an email from us, the link in it takes you straight to
        your address.
      </p>
      <p className="note season">{SEASON_LINE[season]}</p>

      <section className="resend" aria-labelledby="resend-heading">
        <h2 id="resend-heading">Can't find your email?</h2>
        {actionData?.step === "sent" ? (
          <p className="note" role="status">
            If <strong>{actionData.email}</strong> is on our list, a fresh link
            is on its way. It can take a few minutes, so check your spam folder
            too.
          </p>
        ) : (
          <>
            <p>
              Enter the address we'd have written to and we'll send your link
              again.
            </p>
            <Form method="post" className="resend-form">
              <label>
                Email
                <input
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  aria-invalid={actionData?.step === "invalid" || undefined}
                />
              </label>
              {actionData?.step === "invalid" && (
                <span className="error small" role="alert">
                  That doesn't look like an email address.
                </span>
              )}
              <div className="actions">
                <button disabled={busy}>
                  {busy ? "Sending…" : "Send me a new link"}
                </button>
              </div>
            </Form>
          </>
        )}
      </section>
    </Festive>
  );
}

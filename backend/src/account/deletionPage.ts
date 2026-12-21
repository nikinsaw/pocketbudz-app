import type { FastifyInstance } from 'fastify';

// Where people write to ask for their account to be deleted without the app.
export const DELETION_CONTACT_EMAIL = 'nikitanarendrasawant@gmail.com';

const subject = encodeURIComponent('Delete my PocketBudz account');
const mailto = `mailto:${DELETION_CONTACT_EMAIL}?subject=${subject}`;

// Google Play requires a public web page, reachable without the app, that explains how to
// delete an account and what happens to the data. Its URL goes in the Play Console's Data
// safety form. Plain static HTML: no scripts, nothing to sign in to.
export const deletionPageHtml = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Delete your PocketBudz account</title>
<style>
  body { font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; line-height: 1.6;
         color: #1f2933; background: #f7f8fa; margin: 0; padding: 24px 16px; }
  main { max-width: 680px; margin: 0 auto; background: #fff; border-radius: 16px; padding: 28px 24px; }
  h1 { font-size: 1.6rem; margin: 0 0 8px; }
  h2 { font-size: 1.15rem; margin: 28px 0 8px; }
  p, li { margin: 6px 0; }
  .lead { color: #52606d; }
  a { color: #2f6fde; }
  .button { display: inline-block; background: #2f6fde; color: #fff; text-decoration: none;
            padding: 10px 18px; border-radius: 10px; margin-top: 4px; }
</style>
</head>
<body>
<main>
  <h1>Delete your PocketBudz account</h1>
  <p class="lead">PocketBudz works without an account: your budget is saved on your phone. You only
  have an account if you signed in with Google to use Household mode or AI features. This page
  explains how to delete that account and what happens to your data.</p>

  <h2>Delete it in the app</h2>
  <ol>
    <li>Open PocketBudz and go to <strong>Settings</strong>.</li>
    <li>Tap <strong>Account &amp; data</strong>.</li>
    <li>Optionally tap <strong>Download my data</strong> to keep a copy.</li>
    <li>Type <strong>DELETE</strong>, tap <strong>Delete my account</strong> and confirm.</li>
  </ol>
  <p>Your account is deleted straight away and you are signed out on every device.</p>

  <h2>Ask us to delete it</h2>
  <p>If you no longer have the app, email us from the Google account you signed in with. We
  delete the account within 30 days and reply to confirm.</p>
  <p><a class="button" href="${mailto}">Email ${DELETION_CONTACT_EMAIL}</a></p>

  <h2>What is deleted</h2>
  <ul>
    <li>Your profile: name, email address and Google account link.</li>
    <li>Your sign-in sessions, the household agreements you accepted, and your AI usage counts.</li>
    <li>In a household: your personal envelopes, income entries, allowances and sharing settings.</li>
    <li>A household you are the only member of, with everything in it.</li>
  </ul>

  <h2>What is kept</h2>
  <ul>
    <li>In a household that has other members, your past spending stays only as anonymous amounts,
    dates and categories, so everyone else's totals stay correct. It is no longer linked to you,
    and the text you typed for your private spending is erased. Spending you recorded in a shared
    household envelope stays as part of that household's shared record.</li>
    <li>Copies in our automatic database backups are overwritten within 7 days.</li>
  </ul>

  <h2>Owners of a shared household</h2>
  <p>If you are the only owner of a household that other people are still in, the app asks you
  to hand ownership to someone else first. If you can't do that, email us and we will arrange it.</p>

  <h2>Data on your phone</h2>
  <p>The budget saved on your phone is not stored by us, so deleting your account doesn't touch
  it. To remove it, uninstall the app or clear its storage in your phone's settings.</p>
</main>
</body>
</html>
`;

export function registerDeletionPage(app: FastifyInstance) {
  app.get('/delete-account', async (_req, reply) =>
    reply.type('text/html; charset=utf-8').send(deletionPageHtml),
  );
}

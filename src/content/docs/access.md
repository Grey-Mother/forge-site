---
title: "Sign-in and roles"
description: "Who gets in, what each role can do, and who pays for a run."
source: "https://github.com/Grey-Mother/forge/blob/v1.17.0/README.md"
---

## Signing in and roles

People sign in with their work account through an OpenID Connect provider (Google by default), and
only those who were invited get in. Forge keeps the session in Postgres for 24 hours and the browser
holds only its token, in an `HttpOnly` cookie. `src/middlewares/identity.ts` puts the person on the
request; every router mounted after it in `src/app.ts` needs one, else the answer is `401`.

| Role       | Can do                                                                                                                                                                                                                                         |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `viewer`   | Read everything.                                                                                                                                                                                                                               |
| `member`   | Also create, edit, reorder, start and cancel tickets; add and edit artifacts, attach and detach them.                                                                                                                                          |
| `approver` | Also decide gates, set a risk that opens no gate (`R0`; a ticket without a risk counts as `R3`) or its reason, and change the work or the artifacts of a ticket that has one, or such an artifact's content, since it merges without a person. |
| `admin`    | Also delete tickets and artifacts, invite people, change their role, remove and restore them, save the model and effort of each agent, and manage the MCP servers of the agents.                                                               |

A `code_review` gate can also be decided by a review on GitHub, by anyone who can push to the
repository (see [Reviewed on GitHub](https://github.com/Grey-Mother/forge/blob/v1.17.0/README.md#merging-and-the-github-hook)).

`ROLE_PERMISSIONS` in `src/servers/users/users.types.ts` is the one list of what a role can do, and
`allow(permission)` on a route checks it (`403`).

- **First admins:** the emails in `ADMIN_EMAILS` become active admins when they next sign in, and nobody
  can change them on the People page while they are listed. They invite the others. Taking an email off
  the list does not lower the role: change or remove the person on the People page afterwards. If no
  admin is left, add the email of someone whose account did not change: they become one.
- **Names:** the provider's `name` is saved at every sign-in. `nickname` is what a person picks for
  themselves; it is only for display, need not be unique, and is forgotten when they are removed.
  Tickets, gates and artifacts keep the email.
- **Invites:** `POST /v1/users` saves the email with a role. Forge sends no email: tell the person to
  open `PUBLIC_URL`. Their first sign-in ties the invite to their account at the provider, so another
  account that later gets the same email is refused, also for an email in `ADMIN_EMAILS`. The log then
  says `not the account this person first signed in with`, with the person's ID.
- **Removing a person** ends their sessions, tokens and connected apps at once. Restoring them is a fresh invite, tied to the account
  they next sign in with. A role change counts from their next request.
- **An account created again** at the provider is refused until an admin removes and restores the person.
  For someone in `ADMIN_EMAILS`, first take the email off the list and restart forge; another admin
  then removes and restores them, and you can list the email again. With no other admin, add a
  second email to the list first and let that person sign in: they are the other admin.
- **Another provider** (`OIDC_ISSUER_URL`) gives everyone a new account, so every stored one is void and
  everyone who signed in before is refused, admins included. Clear them all once, after forge restarted
  with the new provider:

  ```sql
  UPDATE users SET subject = NULL;
  ```

- **Personal tokens** are for clients that are not the UI and cannot [sign in themselves](/docs/mcp/#how-it-works), sent as `Authorization: Bearer forge_...`. They
  last 7, 30, 60 or 90 days (`expires_in_days`, 90 when left out), only their hash is stored, and they end when revoked or when their owner is removed. A
  token acts as its owner with today's role, up to its `access`: `read` as a `viewer`, `write` as a
  `member`, `approve` as an `approver`. Only people who can decide gates can create an `approve` token:
  whatever holds it, such as an AI agent with a shell, can approve too, and that can merge code. No token
  acts as an admin, and only a signed-in person can manage tokens.
- **Who did it:** `user_id`, `decided_by` and the like are the email of the signed-in person. Forge
  overwrites the `X-User-Id` a caller sends with it.
- **Changes from other sites:** a signed-in person's change, except signing out, must have
  `PUBLIC_URL` as its `Origin`, else it is `403`.
- **Without a session:** the agent pods' run routes (`GET .../instructions`, `PATCH` and `POST .../events` of a run), and
  `GET /v1/tickets/:id`, `POST /v1/artifacts` and `GET /v1/artifacts/:id` with `X-User-Id: *`, which
  forge-controller and the agents send; an artifact created so has `*` as its `user_id`. Also
  `GET /v1/budget`, which the runner controller reads, and the token of a run's AI plan and its MCP servers, which each also
  take a code of the run (see [AI plans](#ai-plans) and [MCP servers of the agents](/docs/mcp/#mcp-servers-of-the-agents)). Only the network limits who reaches these, so forge-ui's proxy does not pass them on. Turn the
  [NetworkPolicy](https://github.com/Grey-Mother/forge/blob/v1.17.0/README.md#networkpolicy) on. `GET /v1/controller/runs`, which is there only with `RUN_QUEUE=poll`, takes
  no session either, but the `CONTROLLER_TOKEN` forge-controller shares with forge.
- **Setting up Google:** in the Google Cloud console of your Workspace, set the OAuth consent screen
  to **Internal**, create an OAuth client of type **Web application** and give it the redirect URI
  `<PUBLIC_URL>/api/v1/auth/callback`. Its ID and secret are `OIDC_CLIENT_ID` and `OIDC_CLIENT_SECRET`.
- **Locally:** `AUTH_DISABLED=true` (what `loadEnv.sh` writes) turns sign-in off: every request acts
  as an admin, named by `X-User-Id` (`anonymous` without it), and the two sign-in routes answer `404`.
  One Claude plan then pays for every ticket (see [AI plans](#ai-plans)). It is refused unless
  `CLUSTER` is `local`.

## AI plans

A person can save the token of their own Claude plan (`claude setup-token` prints it) in forge-ui's
Settings. The runs of the tickets they create then use that plan instead of LiteLLM. Without
`AI_CREDENTIALS_KEY` the feature is off: saving answers `409`, and LiteLLM pays for every run.

- **With sign-in off** (`AUTH_DISABLED=true`) there is one plan. Whoever saves it in Settings, it pays for the
  runs of every ticket, also of one created under another `X-User-Id`. It belongs to a person forge adds, `Local user`,
  whom nobody can sign in as. After sign-in is turned on that plan pays for nothing, and people save their own.
- **The token** is stored encrypted (AES-256-GCM, bound to its person and provider) and is in no
  answer but the agent pod's, and in no log. Removing the person deletes it.
- **Who pays** is chosen when a run is requested and shown as its `paid_by`. It is `plan` when the
  model the station's worker runs on (see [Models and effort](/docs/pipeline/#models-and-effort)) is one a Claude plan covers (`claude-*`), the ticket's creator still
  has access and a token forge can read, and the station's last run did not just fail because the plan
  could not pay. Otherwise it is `gateway` (LiteLLM), with a `fallback_reason` when a plan
  could have paid: `no_token`, `refused` or `limit`. Runs requested while plans are off have neither.
- **The run code.** The `station.requested` message of a `plan` run has a `run_code`, an HMAC of the
  run's ID. The pod sends it as `X-Run-Code` to `GET .../runs/:run_id/ai-credentials/:provider` and
  gets the token, until its run reports `running`. Whoever can read the topic can do the same, so
  limit who reads it, and turn the [NetworkPolicy](https://github.com/Grey-Mother/forge/blob/v1.17.0/README.md#networkpolicy) on.
- **When the plan cannot pay**, the run fails and its report says why in `fallback_reason`: `no_token`,
  `refused` or `limit`. Forge requests the station again on LiteLLM, which does not count as one of its
  `max_attempts`. After `refused` or `limit` the plan shows the `problem` and `last_failed` in Settings
  until a run on it succeeds or a new token is saved. A token saved after the run started is not blamed.
- **Without a gateway** (`LLM_BASE_URL` set but empty) every run is a `plan` run, also one whose model no plan
  covers or whose creator has no token. When the plan cannot pay, forge does not try again by itself, as the next
  run would hit the same problem: a plan run fails the ticket, and at any other station the ticket waits for a
  person. After a new token, or once the limit resets, Retry starts a new run on the plan. A run that fails for
  another reason is retried as always.
- **Cost.** A run on a plan stores its tokens but no cost, so no budget counts it. A run that reports a
  cost although its pod never took the token used LiteLLM: it becomes `gateway`, and its cost counts.
- **Turning it on.** Deploy the forge-controller and agent versions that know `run_code` first, then
  set the key: `openssl rand -hex 32` in a Secret, named in `aiCredentials.keySecret`. It also turns on the
  [MCP servers of the agents](/docs/mcp/#mcp-servers-of-the-agents). Forge cannot
  read tokens saved under another key: their runs use LiteLLM until each person saves theirs again.

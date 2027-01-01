---
title: "MCP server"
description: "Work with the board from Claude Code, Cursor or another AI client."
source: "https://github.com/Grey-Mother/forge/blob/v1.17.0/README.md"
---

The address is the one you open Forge at, followed by `/mcp`. With Mini Forge on your own machine that is `http://localhost:8080/mcp`.

## Claude Code

```bash
claude mcp add --transport http --scope user forge https://forge.example.com/mcp
```

Start a new session, type `/mcp` and sign in to forge. Your browser asks what it may do. The `forge` skill comes with the server: ask about a ticket, or type `/mcp__forge__status`.

## Cursor

Create a personal token on Forge's Settings page, then add this to `~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "forge": {
      "url": "https://forge.example.com/mcp",
      "headers": {
        "Authorization": "Bearer <your token>"
      }
    }
  }
}
```

## VS Code

Add this to `~/.copilot/mcp-config.json`:

```json
{
  "mcpServers": {
    "forge": {
      "type": "http",
      "url": "https://forge.example.com/mcp",
      "headers": {
        "Authorization": "Bearer <your token>"
      },
      "tools": [
        "*"
      ]
    }
  }
}
```

## Other clients

Any client that speaks Streamable HTTP works. Give it the address, and the header `Authorization: Bearer <your token>` when it cannot sign in by itself.

## How it works

`/mcp` lets an AI client such as Claude Code or Cursor work with forge: Streamable HTTP, without
sessions. It takes the token of a signed-in client or a personal token, never the UI's session cookie;
with `AUTH_DISABLED=true` it takes requests without one. forge-ui's Settings page shows the setup.

**Signing in.** A client that gets a `401` from `/mcp` reads there where to sign in, and opens forge in
the browser. The person signs in as always and picks what the app may do on forge-ui's `/connect` page.
[`oidc-provider`](https://github.com/panva/node-oidc-provider) speaks the protocol (`src/integrations/oauth`);
its version is pinned, as the part that reads client documents is still experimental.

- **Any app may connect.** It names itself by the https address of a document that its maker publishes.
  Forge reads that document, so it needs egress to it; addresses inside the network are refused. The page
  warns about every maker but those in `Oauth.KNOWN_HOSTS`.
- **What it may do:** as with a personal token, up to the person's role of today. `approve` is offered only
  to people who can decide gates, and never picked for them.
- **How long:** a token works for an hour. The client renews it by itself, for 90 days or until 30 days
  without use; then the person allows it again. A renewal token works once: a second use later than 10
  seconds after the first ends the connection, since someone may have stolen it.
- **Ending it:** revoke it in Settings, or remove the person. Both count from the next request.
- **The public address:** forge-ui's proxy must pass `/oauth/` and the two `/.well-known/` pages to forge.

| Tool                                         | Does                                                                                                                                                                                                                            |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `show_board`, `show_ticket`                  | Draw the board, or where a ticket is in its pipeline, as Markdown and as a card                                                                                                                                                 |
| `list_organizations`                         | The GitHub organizations a ticket can belong to, and the default one                                                                                                                                                            |
| `list_tickets`, `get_ticket`, `get_run`      | Read. A ticket is named by its key or its ID.                                                                                                                                                                                   |
| `get_plan`, `get_artifact`, `list_artifacts` | Read a ticket's latest plan, with `lines` numbered and with its comments beside them, and any artifact                                                                                                                          |
| `list_plan_comments`                         | Reads the comments on a ticket's plans, or only the unsent ones                                                                                                                                                                 |
| `add_plan_comment`                           | Comments on lines of the latest plan, as the token's owner. Needs a `write` token                                                                                                                                               |
| `edit_plan_comment`, `delete_plan_comment`   | Change or delete the caller's own unsent comment. Need a `write` token                                                                                                                                                          |
| `create_ticket`                              | Saves to the backlog, with `origin` `mcp`; starts no agent. Takes an `organization` when forge works with several, and `waits_for`                                                                                              |
| `update_ticket`                              | Changes fields, `waits_for` included, never the status                                                                                                                                                                          |
| `start_ticket`                               | Starts a backlog ticket, or tries a stopped one again. Refused while it waits for others, unless sent `start_anyway`                                                                                                            |
| `add_artifact`                               | Creates an artifact and attaches it to a ticket                                                                                                                                                                                 |
| `decide_gate`                                | Approves, rejects or asks for changes (not at a `budget` gate, and with a comment at `ui_check`); `pull_requests` approves only some at `code_review`. Needs an `approve` token, and Claude Code asks the person on every call. |

A tool (`src/servers/mcp/mcp.server.ts`) calls forge's own REST API over loopback with the caller's
token, so validation, roles and logs are the same as for any request, and forge's reason for a refusal
is what the client reads.

A drawing is made once, as data (`mcp.drawing.ts`), and shown twice: as Markdown, which a terminal draws
itself, and as `src/servers/mcp/views/card.html`, which clients with
[MCP Apps](https://modelcontextprotocol.io/extensions/apps/overview) show in the chat. The card's buttons
only write a message into the chat, so a gate is still decided by `decide_gate`. Claude Code asks
the person before each `decide_gate` and `start_ticket`; whether another client asks is up to its settings.

The `forge` skill (`src/servers/mcp/skills/forge/SKILL.md`) comes with the server, through MCP's skills
extension: Claude Code reads it from 2.1.331 on. For every other client the `status` prompt carries the
same text, in Claude Code as `/mcp__forge__status [ticket]`.

## MCP servers of the agents

An admin can give the agents remote MCP servers, such as the docs or the search of your company: a
name, an `https` address and a token, through `/v1/mcp-servers`. This is not [forge's own MCP server](#how-it-works),
which people's AI clients use.

- **Which runs get one.** A run gets every server that is `enabled`, is for the organization of its ticket
  (`all_organizations`, or listed in `organizations`), and is for its station (`stations`: `plan`, `build`,
  `review`). It gets nothing of any other server, not even its name. With no organization listed, a server
  reaches no run; one that forge has no GitHub App for is taken as it is, so check the spelling against
  `GET /v1/organizations`. A change applies from the next run.
- **The token** goes in `Authorization: Bearer <token>` (`auth_type` `bearer`), or alone in the header named by
  `auth_header` (`header`). It is stored encrypted (AES-256-GCM, bound to its server) and is in no answer but
  the agent pod's, and in no log. An edit without a token keeps the saved one, also when it changes the address,
  which then gets it. Every admin sees the address, so do not put a key in it.
- **The key** is `AI_CREDENTIALS_KEY`, the same as for [AI plans](/docs/access/#ai-plans); setting it turns both on. Without it
  the admin routes answer `409`, runs get no code and work as before, and the saved servers stay. With another
  key forge cannot read the tokens saved before: `token_readable` is then `false`, and runs go on without those
  servers, named in `unavailable`, until an admin saves each token again.
- **The code.** While the key is set, the `station.requested` message of every run has an `mcp_code`, an HMAC of the
  run's ID that forge never stores. The pod sends it as `X-Mcp-Code` to `GET .../runs/:run_id/mcp-servers` and gets
  the servers of that run alone, as often as it asks, until its run reports `running` or its ticket ends. Whoever
  can read the topic can do the same, so limit who reads it, and turn the [NetworkPolicy](https://github.com/Grey-Mother/forge/blob/v1.17.0/README.md#networkpolicy) on.
- **The order of deployment.** Forge can go first: an older forge-controller ignores the code, and an older agent
  never asks. The servers reach the runs once the forge-controller and agent versions that know `mcp_code` run too.
- **Two of one name.** When the agent chart's `mcpServers` has a server of the same name, forge's wins.

Forge never calls these addresses itself, so a wrong address or token shows only in a run.

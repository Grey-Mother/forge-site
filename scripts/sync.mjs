// Writes the docs pages and the API reference's data from the newest release of Forge, so that the site
// says what the released parts say. Run `pnpm sync` after a release and commit what it changed.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { parse } from 'yaml';

const ORG = 'https://github.com/Grey-Mother';
const text = async (url) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.text();
};
const file = (repo, ref, path) => text(`https://raw.githubusercontent.com/Grey-Mother/${repo}/${ref}/${path}`);

const latest = await fetch(`${ORG}/grey-mother/releases/latest`);
const version = process.env.FORGE_RELEASE ?? latest.url.split('/v').at(-1);
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`No release version in ${latest.url}`);
const chart = parse(await file('grey-mother', `v${version}`, 'chart/grey-mother/Chart.yaml'));
const refs = Object.fromEntries(chart.dependencies.map(({ name, version: v }) => [name, `v${v}`]));
refs['grey-mother'] = `v${version}`;

const readme = {
  main: await file('grey-mother', refs['grey-mother'], 'README.md'),
  forge: await file('forge', refs.forge, 'README.md'),
};
const slug = (title) => title.toLowerCase().replaceAll(/[`*]/g, '').replaceAll(/[^\p{L}\p{N}\s_-]/gu, '').trim().replaceAll(/\s/g, '-');

/** One section of a document with its subsections, its heading at `level`. Code blocks may hold lines with #. */
function section(source, title, level) {
  let fenced = false;
  let depth = 0;
  const lines = [];
  for (const line of source.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    const [, hashes, name] = (!fenced && /^(#+) (.*)$/.exec(line)) || [];
    if (hashes) {
      if (depth && hashes.length <= depth) break;
      if (!depth && name.replace(/^[^\p{L}]+/u, '') === title) depth = hashes.length;
    }
    if (depth) lines.push(hashes ? `${'#'.repeat(hashes.length - depth + level)} ${name.replace(/^[^\p{L}`]+/u, '')}` : line);
  }
  if (!depth) throw new Error(`No section "${title}"`);
  return lines.join('\n').trim();
}
const sections = (source, titles, level = 2) => titles.map((title) => section(source, title, level)).join('\n\n');

const pages = {
  'mini-forge': {
    title: 'Mini Forge',
    description: 'The whole factory on one Linux machine, with Docker Compose.',
    repo: 'grey-mother',
    path: 'homelab/README.md',
    body: (await file('grey-mother', refs['grey-mother'], 'homelab/README.md'))
      .replaceAll('@VERSION@', version)
      .replace(/^# .*\n/, '')
      // The page has its own table of contents.
      .replace(/(^- \[.*\n(  .*\n)*)+/m, ''),
  },
  kubernetes: {
    title: 'Kubernetes',
    description: 'One Helm chart installs every part, connected to each other.',
    repo: 'grey-mother',
    path: 'README.md',
    body: sections(readme.main, ['What you need first', 'Install', 'Configure', 'Versions']),
  },
  pipeline: {
    title: 'Pipeline and agents',
    description: 'One YAML file says who does the work, what checks it and where a person decides.',
    repo: 'forge',
    path: 'README.md',
    body: sections(readme.forge, ['Pipeline config', 'Models and effort', 'Waiting for checks', 'Check the UI', 'Review rounds', 'Merge conflicts', 'Epics', 'Budget']),
  },
  mcp: {
    title: 'MCP server',
    description: 'Work with the board from Claude Code, Cursor or another AI client.',
    repo: 'forge',
    path: 'README.md',
    body: `${setup()}\n\n${section(readme.forge, 'MCP server', 2).replace('## MCP server', '## How it works')}\n\n${section(readme.forge, 'MCP servers of the agents', 2)}`,
  },
  access: {
    title: 'Sign-in and roles',
    description: 'Who gets in, what each role can do, and who pays for a run.',
    repo: 'forge',
    path: 'README.md',
    body: sections(readme.forge, ['Signing in and roles', 'AI plans']),
  },
  security: {
    title: 'Security',
    description: 'What limits an agent, and what does not.',
    repo: 'agent',
    path: 'docs/security.md',
    body: (await file('agent', refs.agent, 'docs/security.md')).replace(/^# .*\n/, ''),
  },
};

function setup() {
  const url = 'https://forge.example.com/mcp';
  const json = (value) => `\`\`\`json\n${JSON.stringify(value, null, 2)}\n\`\`\``;
  const headers = { Authorization: 'Bearer <your token>' };
  return `The address is the one you open Forge at, followed by \`/mcp\`. With Mini Forge on your own machine that is \`http://localhost:8080/mcp\`.

## Claude Code

\`\`\`bash
claude mcp add --transport http --scope user forge ${url}
\`\`\`

Start a new session, type \`/mcp\` and sign in to forge. Your browser asks what it may do. The \`forge\` skill comes with the server: ask about a ticket, or type \`/mcp__forge__status\`.

## Cursor

Create a personal token on Forge's Settings page, then add this to \`~/.cursor/mcp.json\`:

${json({ mcpServers: { forge: { url, headers } } })}

## VS Code

Add this to \`~/.copilot/mcp-config.json\`:

${json({ mcpServers: { forge: { type: 'http', url, headers, tools: ['*'] } } })}

## Other clients

Any client that speaks Streamable HTTP works. Give it the address, and the header \`Authorization: Bearer <your token>\` when it cannot sign in by itself.`;
}

// The product is called Forge. Only addresses keep the old name, since GitHub and the chart are still there.
const rename = (body) => body
  .replaceAll('| grey-mother |', '| Release |')
  .replaceAll('[chart/grey-mother/values.yaml]', '[values.yaml]')
  .replaceAll('grey-mother.example.com', 'forge.example.com')
  .replaceAll('grey-mother/forge#', 'acme/forge#')
  .replaceAll(/(?<![\w./-])grey-mother(?!\/)/g, 'forge');
for (const page of Object.values(pages)) {
  page.body = rename(page.body);
  const left = page.body.replaceAll(/\]\([^)]*\)|(https?|oci):\/\/\S+/g, '').match(/.*grey[- ]?mother.*/i);
  if (left) throw new Error(`${page.title} still says: ${left[0]}`);
}

// Where a heading of a source document is on this site, so that links between sections still work.
const home = {};
for (const [name, { repo, path, body }] of Object.entries(pages))
  for (const [, title] of body.matchAll(/^#+ (.*)$/gm)) home[`${repo}/${path}#${slug(title)}`] ??= [name, slug(title)];
home['forge/README.md#mcp-server'] = ['mcp', 'how-it-works'];

function link(target, page, name) {
  if (/^(https?:|mailto:)/.test(target)) {
    const own = new RegExp(`^${ORG}/([\\w-]+)(?:/blob/main/([^#]+))?#(.+)$`).exec(target);
    const found = own && home[`${own[1]}/${own[2] ?? 'README.md'}#${own[3].replace(/^-/, '')}`];
    return found ? `/docs/${found[0]}/#${found[1]}` : target;
  }
  const [path, hash = ''] = target.split('#');
  const full = path ? new URL(path, `http://x/${page.path}`).pathname.slice(1) : page.path;
  const found = home[`${page.repo}/${full}#${hash.replace(/^-/, '')}`];
  if (found) return found[0] === name ? `#${found[1]}` : `/docs/${found[0]}/#${found[1]}`;
  if (full === 'homelab/README.md') return '/docs/mini-forge/';
  return `${ORG}/${page.repo}/blob/${refs[page.repo]}/${full}${hash && `#${hash}`}`;
}

const out = 'src/content/docs';
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
mkdirSync('src/data', { recursive: true });
for (const [name, page] of Object.entries(pages)) {
  const body = page.body.replaceAll(/\]\(([^)\s]+)\)/g, (_, target) => `](${link(target, page, name)})`);
  const source = `${ORG}/${page.repo}/blob/${refs[page.repo]}/${page.path}`;
  const head = Object.entries({ title: page.title, description: page.description, source }).map(([k, v]) => `${k}: ${JSON.stringify(v)}`);
  writeFileSync(`${out}/${name}.md`, `---\n${head.join('\n')}\n---\n\n${body.trim()}\n`);
}

const api = parse((await file('forge', refs.forge, 'src/docs/swagger.yaml')).replaceAll('Grey-Mother', 'Acme').replaceAll('grey-mother', 'acme'));
writeFileSync('src/data/openapi.json', JSON.stringify(api));
writeFileSync('src/data/release.json', `${JSON.stringify({ version, parts: refs }, null, 2)}\n`);
console.log(`Forge ${version}:`, Object.entries(refs).map((part) => part.join(' ')).join(', '));

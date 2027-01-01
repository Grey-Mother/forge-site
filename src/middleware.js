// Pages and docs link from the root (/docs/); where the site lives in a folder, this puts it in front.
import { BASE } from './base.js';

export async function onRequest(_context, next) {
  const response = await next();
  if (!BASE || !response.headers.get('content-type')?.includes('text/html')) return response;
  const html = (await response.text()).replace(/(\s(?:href|src)=")\/(?!\/)([^"]*)/g, (all, start, path) => (`/${path}/`.startsWith(`${BASE}/`) ? all : `${start}${BASE}/${path}`));
  return new Response(html, { status: response.status, headers: response.headers });
}

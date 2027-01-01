/** The folder the site lives in, without its last slash: empty at the root of a domain. */
export const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');

/**
 * Preview-only hardening. The generated site is untrusted, so the iframe is
 * sandboxed (scripts only, no same-origin) and this CSP blocks every network
 * request from inside it. The downloadable file is the unmodified original.
 */
const PREVIEW_CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data:; form-action 'none'; base-uri 'none'";

export function buildPreviewDocument(html: string): string {
  const meta = `<meta http-equiv="Content-Security-Policy" content="${PREVIEW_CSP}">`;
  const head = html.match(/<head[^>]*>/i);
  if (head && head.index !== undefined) {
    const at = head.index + head[0].length;
    return html.slice(0, at) + meta + html.slice(at);
  }
  return `${meta}${html}`;
}

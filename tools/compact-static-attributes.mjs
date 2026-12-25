/** Generated static discovery HTML only. Omit optional attribute delimiters
 * for conservative simple values; leave whitespace, entities, query strings,
 * quoted content, inline text and styles unchanged. Never process score data. */
export function compactStaticAttributes(html) {
  return html.replace(/<[a-z](?:[^<>"']|"[^"]*"|'[^']*')*>/gi, tag =>
    tag.replace(/(\s)(lang|charset|name|property|content|rel|href|type|class|id|aria-labelledby|aria-current|aria-hidden|target)="([A-Za-z0-9_:\/#.+-]+)"(?=\s|>)|"[^"]*"|'[^']*'/g,
      (token, space, name, value) => space ? `${space}${name}=${value}` : token));
}

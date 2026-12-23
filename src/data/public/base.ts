/** Where this page is served, read from the address on show: everything before `legal/…`. Always ends in a slash. */
export function baseOf(pathname: string): string {
  const at = pathname.replace(/(^|\/)legal\/[^/]*\/?$/, "$1").replace(/index\.html$/, "");
  return at.endsWith("/") ? at : `${at}/`;
}

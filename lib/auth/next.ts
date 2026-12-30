/** Only same-site relative paths. Browsers read "//evil.com" and "/\evil.com" as another site. */
export function safeNext(value: unknown): string {
  return typeof value === "string" && /^\/(?![/\\])/.test(value) ? value : "/";
}

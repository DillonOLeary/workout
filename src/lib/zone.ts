/** The zone of the device the screen is on — what a screen passes the domain beside `Date.now()`. Rendered on the server it is the server's, until the browser takes over. */
export const deviceZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;

/**
 * Is the game being served at home (tools/heimnetz.ts, a test on this computer), or by a public page such as GitHub Pages?
 * Public pages send nothing back to anyone, and a visitor in a browser tab does not get half a gigabyte unasked.
 */
const PRIVAT = /^(localhost|\[::1\]|127(\.\d+){3}|10(\.\d+){3}|192\.168(\.\d+){2}|172\.(1[6-9]|2\d|3[01])(\.\d+){2}|.+\.(local|test|ts\.net))$/;

export const zuhause = (host: string = location.hostname): boolean => PRIVAT.test(host);

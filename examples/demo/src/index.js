import { readFileSync } from 'node:fs';

const apiUrl = process.env.ACME_API_URL;
const token = process.env.ACME_TOKEN;

export function loadNotes(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

export function headers() {
  return { Authorization: `Bearer ${token}` };
}

export function endpoint(pathname) {
  return new URL(pathname, apiUrl).toString();
}

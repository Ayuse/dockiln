import { seal, unseal } from "./webhooks.mjs";
export function encodeSource(input, sensitive) {
  const json = JSON.stringify(input);
  return sensitive ? JSON.stringify({ sealed: seal(json) }) : json;
}
export function decodeSource(json) {
  const value = JSON.parse(json);
  return value.sealed ? JSON.parse(unseal(value.sealed)) : value;
}

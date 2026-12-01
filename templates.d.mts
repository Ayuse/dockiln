export type Page = {
  format: "A4" | "Letter" | "Legal" | "Label";
  margin: number;
  landscape: boolean;
  header: string;
  footer: string;
};
export type Definition = {
  title: string;
  subtitle: string;
  person: string;
  accent: string;
  columns: string[];
  rows: string;
  fields: string[];
  footer: string;
  sample: Record<string, unknown>;
  page: Page;
};
export const presets: Definition[];
export function typst(
  definition: Definition,
  data: Record<string, unknown>,
  settings?: Page,
): string;
export function definitionValid(definition: unknown): boolean;

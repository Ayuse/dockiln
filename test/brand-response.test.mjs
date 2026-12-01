import { test } from "node:test";
import assert from "node:assert/strict";
import { brandPublicHtml } from "../brand-response.mjs";
const html='<!doctype html><html><head><link rel="icon" href="/favicon.svg"></head><body><header><a href="/" class="logo">DocKiln</a></header><form action="/public/html"><input name="html"></form><footer>Links</footer></body></html>';
test('public marketing pages receive brand assets without changing forms',()=>{
 for(const route of ['/tools/html','/templates/invoice','/guides/pagination','/compare/pdfshift','/playground','/pricing','/contact','/integrations']){
  const out=brandPublicHtml(route,html,'https://dockiln.vercel.app');
  assert.match(out,/https:\/\/dockiln.vercel.app\/brand\/social-card.png/);
  assert.equal((out.match(/class="dk-lockup"/g)||[]).length,2);
  assert.ok(out.includes('<form action="/public/html"><input name="html"></form>'));
  assert.ok(!out.includes('href="/favicon.svg"'));
  assert.equal(brandPublicHtml(route,out,'https://dockiln.vercel.app'),out);
 }
});
test('API, generated outputs and non-HTML content are untouched',()=>{
 for(const route of ['/v1/documents/123/download','/public/html','/health','/examples/client.mjs'])assert.equal(brandPublicHtml(route,html,'https://dockiln.vercel.app'),html);
 assert.equal(brandPublicHtml('/tools/html','%PDF-content','https://dockiln.vercel.app'),'%PDF-content');
});
test("already branded parity HTML is forwarded verbatim", () => {
  const source = '<!doctype html><html><head><link rel="icon" type="image/svg+xml" href="/brand/icon.svg"></head><body><footer>Original markup</footer></body></html>';
  assert.equal(brandPublicHtml("/privacy", source, "https://dockiln.vercel.app"), source);
});

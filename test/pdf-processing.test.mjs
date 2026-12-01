import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync, spawnSync } from "node:child_process";
import { PDFDocument } from "pdf-lib";
import { processPdf } from "../pdf-processing.mjs";
import { printOptions } from "../print-options.mjs";
import { presets } from "../templates.mjs";
const cli=(cmd,args,input)=>execFileSync(cmd,args,{input});
test("encryption, permissions, metadata, searchable watermark and conservative blank trimming",async()=>{
  const doc=await PDFDocument.create();
  doc.addPage().drawText("An original invoice");
  doc.addPage();
  const out=await processPdf(await doc.save(),{trimBlankEnd:true,metadata:{title:"Payable"},watermark:{text:"DRAFT",position:"top-left"},protection:{userPassword:"reader",ownerPassword:"owner",print:false,copy:false,modify:false}},true);
  assert.notEqual(spawnSync("pdfinfo",["-"],{input:out}).status,0);
  const info=cli("pdfinfo",["-upw","reader","-"],out).toString();
  assert.match(info,/Pages:\s+1/); assert.match(info,/Title:\s+Payable/);assert.match(info,/print:no copy:no/);
  const text=cli("pdftotext",["-upw","reader","-","-"],out).toString();
  assert.match(text,/DRAFT/);assert.match(text,/An original invoice/);
});
test("Chromium prints custom dimensions, independent margins, styled numbered band and selected page",()=>{
  const page={...presets[0].page,header:"",footer:""};
  const bytes=cli(process.execPath,["render-job.mjs"],JSON.stringify({page,html:'<h1>First</h1><h1 style="break-before:page">Second</h1>',print:{width:"4in",height:"6in",margins:{top:"15mm",left:"10pt"},ranges:"2",headerHtml:'<div style="font-size:10px">Sheet {page}/{pages}</div>'}}));
  assert.match(cli("pdfinfo",["-"],bytes).toString(),/288 x 432 pts/);
  const text=cli("pdftotext",["-","-"],bytes).toString();
  assert.match(text,/Second/);assert.match(text,/Sheet 2\/2/);assert.doesNotMatch(text,/First/);
  assert.throws(()=>printOptions({headerHtml:'<img src="https://example.org/photo">'}));
});

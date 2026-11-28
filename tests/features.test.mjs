import test from 'node:test';
import assert from 'node:assert/strict';
import {addTopic,createPresentation,validatePresentation} from '../public/studio/model.mjs';
import {exportPPTX} from '../public/studio/pptx-export.mjs';
import {importDOCX,importPDF,importPPTX} from '../public/studio/importers.mjs';
import {writeZip} from '../public/studio/zip.mjs';
import {qrSVG} from '../public/studio/qr.mjs';
import {renderChartSVG,renderMapSVG} from '../public/studio/charts.mjs';
import {renderActivityCard,renderWordCloud} from '../public/studio/activities.mjs';

test('pptx export and import round-trip preserves slides and speaker notes',async()=>{
  const p=createPresentation('Quarterly Strategy','Ocean','Q4 overview');
  addTopic(p,null,'Market Signals','Growth up 24% YoY','Mention APAC expansion');
  addTopic(p,null,'Next Steps','Ship v2 by Friday','Confirm owners');
  const blob=await exportPPTX(p);
  const {doc}=await importPPTX(await blob.arrayBuffer(),'Quarterly Strategy.pptx');
  assert.equal(doc.topics.length,3);
  assert.equal(doc.topics[1].title,'Market Signals');
  assert.match(doc.topics[1].details,/Growth up 24%/);
  assert.match(doc.topics[1].notes,/Mention APAC expansion/);
  validatePresentation(doc);
});

test('docx and pdf importers produce valid editable presentations',async()=>{
  const docxBytes=await writeZip([['word/document.xml','<w:document><w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Intro</w:t></w:r></w:p><w:p><w:r><w:t>First paragraph body.</w:t></w:r></w:p></w:body></w:document>']]);
  const {doc:docxDoc}=await importDOCX(docxBytes,'notes.docx');
  assert.equal(docxDoc.topics.length,1);
  assert.equal(docxDoc.topics[0].title,'Intro');
  assert.equal(docxDoc.topics[0].details,'First paragraph body.');
  validatePresentation(docxDoc);

  const pdfText='%PDF-1.4\n1 0 obj\n<< /Length 64 >>\nstream\nBT (Executive Summary) Tj ET\nBT (Key metric up 12%) Tj ET\nendstream\nendobj\n%%EOF';
  const {doc:pdfDoc}=await importPDF(new TextEncoder().encode(pdfText),'report.pdf');
  assert.equal(pdfDoc.topics.length,1);
  assert.equal(pdfDoc.topics[0].title,'Executive Summary');
  assert.equal(pdfDoc.topics[0].details,'Key metric up 12%');
  validatePresentation(pdfDoc);
});

test('qr, charts, maps, and live activities render valid markup',()=>{
  const svg=qrSVG('https://debdblr-afk.github.io/DashCanvas/?join=abc',180);
  assert.match(svg,/^<svg[^>]+width="180"/);
  assert.match(renderChartSVG({type:'bar',title:'Rev',labels:['A','B'],values:[10,20]}),/<rect/);
  assert.match(renderChartSVG({type:'line',title:'Trend',labels:['A','B'],values:[10,20]}),/<polyline/);
  assert.match(renderChartSVG({type:'pie',title:'Mix',labels:['A','B'],values:[30,70]}),/<path/);
  assert.match(renderMapSVG({title:'Global',markers:[{label:'US',x:25,y:40,value:'50%'}]}),/<circle/);
  assert.match(renderWordCloud([{text:'fast zoom'},{text:'zoom clear'}]),/word-cloud/);
  assert.match(renderActivityCard({id:'1',type:'poll',question:'Ready?',options:['Yes','No'],status:'live',responses:[{choice:0}]}),/100%/);
});

test('extended presentation fields pass validation',()=>{
  const p=createPresentation('Extended','Forest','Sub');
  p.brand={fontKey:'Modern Sans',palette:['#eff3e9','#183e32','#245c48','#d8eea3']};
  p.motion={style:'zoom',durationMs:400,paceSeconds:15};
  p.access={mode:'view',passcode:'1234',allowComments:true};
  p.comments=[];p.activities=[];p.analytics={views:[]};
  const t=addTopic(p,null,'Topic 1');
  t.visual={kind:'chart',chart:{type:'bar',title:'T',labels:['A'],values:[1]}};
  validatePresentation(p);
});

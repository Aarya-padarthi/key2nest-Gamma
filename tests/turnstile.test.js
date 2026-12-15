'use strict';
// Run the Apps Script entry points with synthetic data and in-memory Google services only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const fixtures = [
  ['contact-form', 'apps-script.gs', {source:'Website V3'}],
  ['midcap-form', 'apps-script.gs', {source:'Website V3 — Mid-page'}],
  ['careers-interest','careers-apps-script.gs',{submissionType:'interest',role:'Synthetic'}],
  ['careers-application','careers-apps-script.gs',{role:'Synthetic',location:'Synthetic',resumeName:'test.pdf',resumeType:'application/pdf',resumeData:'JVBERi0='}]
];
function exercise(file, fields, decision, options = {}) {
  const writes = {rows:0,files:0,emails:0};
  const input = {name:'Example',email:'test@example.invalid',phone:'5550100',turnstileToken:'synthetic-token', ...fields};
  const sheet = {getLastRow:()=>1,appendRow:row=>{
    assert.ok(!JSON.stringify(row).includes('synthetic-token')); writes.rows++;
  }};
  const context = {
    PropertiesService:{getScriptProperties:()=>({getProperty:key=>key==='TURNSTILE_SECRET_KEY'?
      (options.missingSecret?'':'synthetic-secret'):(options.noFolder?'':'fixture-folder')})},
    LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>{}})},
    ContentService:{createTextOutput:s=>({setMimeType:()=>JSON.parse(s)}), MimeType:{JSON:'json'}},
    UrlFetchApp:{fetch:(url, req)=>{
      assert.equal(url,'https://challenges.cloudflare.com/turnstile/v0/siteverify');
      assert.equal(req.payload.secret,'synthetic-secret');
      assert.equal(req.payload.response,'synthetic-token');
      if(options.networkError) throw Error('test offline');
      return {getResponseCode:()=>options.status||200,getContentText:()=>options.badJson?'invalid':JSON.stringify(decision)};
    }},
    SpreadsheetApp:{openById:()=>({getSheetByName:()=>sheet,getUrl:()=>'https://example.invalid'})},
    MailApp:{sendEmail:m=>{assert.ok(!JSON.stringify(m).includes('synthetic-token'));writes.emails++;}},
    Utilities:{base64Decode:()=>[37,80,68,70,45],newBlob:()=>({})},
    DriveApp:{getFolderById:()=>({isTrashed:()=>!!options.trash,createFile:()=>{writes.files++;return {getUrl:()=>'https://example.invalid/test.pdf'};}})}
  };
  vm.createContext(context);
  vm.runInContext(read(file),context,{timeout:1000});
  const response=context.doPost({postData:{contents:JSON.stringify(input)}});
  return {response,writes};
}
for(const [action,file,payload] of fixtures) {
  const valid = {success:true,hostname:'www.key2nesthomeloans.com',action};
  for(const hostname of ['www.key2nesthomeloans.com','key2nesthomeloans.com']) {
    test(action+' accepts correct action on '+hostname,()=>{
      const {response,writes}=exercise(file,payload,{...valid,hostname});
      assert.equal(response.ok,true);
      assert.deepEqual(writes,{rows:1,files:action==='careers-application'?1:0,emails:1});
    });
  }
  const negative = [
    ['missing token',{}, {},{turnstileToken:''}],
    ['missing secret',{}, {missingSecret:true}],
    ['wrong hostname',{hostname:'localhost'}],
    ['missing hostname',{hostname:undefined}],
    ['wrong action',{action:action==='contact-form'?'midcap-form':'contact-form'}],
    ['missing action',{action:undefined}],
    ['expired or duplicate',{success:false,'error-codes':['timeout-or-duplicate']}],
    ['invalid success flag',{success:'false'}],
    ['service failure',{}, {status:503}],
    ['malformed response',{}, {badJson:true}],
    ['offline',{}, {networkError:true}]
  ];
  for (const [name,change,opts,fields] of negative) {
    test(action+' rejects '+name+' without side effects',()=>{
      const {response,writes}=exercise(file,{...payload,...fields},{...valid,...change},opts);
      assert.equal(response.ok,false);
      assert.deepEqual(writes,{rows:0,files:0,emails:0});
      assert.ok(!JSON.stringify(response).includes('synthetic-secret'));
    });
  }
}
test('Each public widget supplies its server action',()=>{
  assert.match(read('careers.js'),/action: 'careers-application'/);
  assert.match(read('careers.html'),/action: 'careers-interest'/);
  const main=read('main.js');
  assert.ok(main.includes("'turnstile-contact', 'contact-form'"));
  assert.ok(main.includes("'turnstile-midcap', 'midcap-form'"));
  assert.match(main,/turnstile\.render\(slot, \{[^}]*\baction,/);
});

for (const option of ['noFolder','trash']) {
  test('No application saved if the pinned folder is unavailable: '+option,()=>{
    const [action,file,fields]=fixtures[3];
    const {response,writes}=exercise(file,fields,{hostname:'www.key2nesthomeloans.com',action,success:true},{[option]:true});
    assert.equal(response.ok,false);
    assert.deepEqual(writes,{rows:0,files:0,emails:0});
  });
}

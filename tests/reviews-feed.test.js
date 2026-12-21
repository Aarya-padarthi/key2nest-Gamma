'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function script(pages) {
  const entries = new Map();
  const cache = {
    get: k => entries.get(k) || null,
    put: (k,v) => entries.set(k,v),
    putAll: pairs => Object.entries(pairs).forEach(([k,v]) => entries.set(k,v)),
    getAll: keys => Object.fromEntries(keys.map(k => [k,entries.get(k)]))
  };
  const ctx = {
    CacheService: {getScriptCache: () => cache},
    ContentService: {MimeType:{JSON:'json'},createTextOutput: text => ({setMimeType:()=>JSON.parse(text)})},
    PropertiesService:{getScriptProperties:()=>({getProperty:key=>key==='GBP_ACCOUNT'?'accounts/1':'locations/2'})},
    Utilities:{getUuid:()=> 'snapshot'}
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../reviews-apps-script.gs'),'utf8'),ctx);
  ctx.api_ = url => {
    assert.match(url,/accounts\/1\/locations\/2\/reviews/);
    if (!pages.length) throw Error('Private API error');
    return pages.shift();
  };
  return ctx;
}

test('Google reviews pages are combined, sorted, and served from cache with public fields only',()=>{
  const api=script([{averageRating:4,totalReviewCount:2,nextPageToken:'next',
    reviews:[{createTime:'2026-12-01',reviewer:{displayName:'Taylor'},comment:'Old',starRating:'THREE'}]},
    {reviews:[{createTime:'2026-12-02',reviewer:{displayName:'Taylor'},comment:'New',starRating:'FIVE',privateField:'secret'}]}]);
  api.CHUNK=20;
  const feed=api.doGet();
  assert.equal(feed.totalReviewCount,2);
  assert.equal(feed.averageRating,4);
  assert.deepEqual(feed.reviews.map(r=>r.text),['New','Old']);
  assert.deepEqual(feed.reviews.map(r=>r.stars),[5,3]);
  assert.doesNotMatch(JSON.stringify(feed),/secret/);
  assert.deepEqual(api.doGet(),feed);
});
test('provider failures do not expose diagnostics',()=>{
  assert.deepEqual(script([]).doGet(),{error:'Reviews temporarily unavailable'});
});

import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const code = readFileSync('index.js','utf8');
const patch = Function('_dbgAdd',code.slice(code.indexOf('const _TOKEN_SRC ='),code.indexOf('function applyBulkReplacement('))+';return applySearchReplaceToField')(()=>{});
const query='The boy who || the sunlight.';
const a='The boy who walked into the sunlight.';
const b='The boy who waited.';
assert.equal(patch(a+' '+b,query,'new').result,'new '+b);
assert.equal(patch(a,query,'new').result,'new');
for (const src of [a+' '+a,b+' '+a,a+' the sunlight.']) {
 const r=patch(src,query,'new');
 assert.equal(r.reason,'ambiguous');
 assert.equal(r.result,src);
}
const src=a+' '+b;
assert.equal(patch(src,b,'ok').result,a+' ok');
assert.equal(patch('The boy who smiled.', 'The boy who || who smiled.', 'ok').result,'ok');
assert.equal(patch('The boy who smiled. The boy who smiled.', 'The boy who || who smiled.', 'ok').matched,false);
assert.equal(patch('He saw {{user}}.', 'He saw Alice.', 'ok').matched,false);
console.log('PASS');

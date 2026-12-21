const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');
test('Firebase linking is optional, local scripts and styles are precached',()=>{const html=fs.readFileSync('index.html','utf8'),sw=fs.readFileSync('sw.js','utf8');for(const file of ['firebase-link.js','firebase-field-config.js','firebase-link.css','vendor/firebase-modular.js']){assert.ok(html.includes('./'+file));assert.ok(sw.includes("'./"+file+"'"));assert.ok(fs.existsSync(file));}assert.ok(html.includes('connections-open'));assert.ok(!html.includes('https://www.gstatic.com/firebasejs/'));});
test('production configuration remains disabled',()=>{delete global.MiniFirebaseFieldConfig;require('../firebase-field-config.js');assert.equal(global.MiniFirebaseFieldConfig,null);});

test('account presentation preserves original Auth controls and never enables disabled configuration',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const source=fs.readFileSync(path.join(__dirname,'../src/connection-menu.ts'),'utf8');
 // Browser focus regressions exercise these structural protections with real DOM controls.
 assert.ok(source.includes("const summary=previous||node('section','connections-account-summary')"));
 assert.ok(!source.includes('previous?.remove()'));
 assert.ok(source.includes('if(account.parentElement!==identity)identity.append(account)'));
 assert.ok(source.includes('identity.append(account)'));
 assert.ok(source.includes("el('firebase-link-login')"));
 assert.ok(source.includes("el('firebase-link-logout')"));
 assert.ok(!source.includes('disabled.disabled=true'),'no inert Google button when disabled');
 assert.ok(!source.includes('login.hidden=false'));
 assert.ok(!source.includes('initializeApp'));
});

test('Firebase only loads the local modular bundle; no Compat paths in production',()=>{
 const html=fs.readFileSync('index.html','utf8'),sw=fs.readFileSync('sw.js','utf8');
 for(const source of [html,sw]) assert.doesNotMatch(source,/firebase-(app|auth)-compat\.js/);
 assert.match(html,/sdk:window\.MiniFirebaseSdk/);
 assert.match(html,/MiniFirebaseSdk\.getFieldAuth\(\)/);
 assert.equal(fs.existsSync('vendor/firebase-app-compat.js'),false);
 assert.equal(fs.existsSync('vendor/firebase-auth-compat.js'),false);
});

test('modular bundle matches the pinned generated artifact',()=>{
 const {createHash}=require('node:crypto');
 assert.equal(createHash('sha256').update(fs.readFileSync('vendor/firebase-modular.js')).digest('hex'),'96e7787109a2a5d663eac36f618556aa56a1e1c1aaa52301c0676d9e5afa78bb');
 assert.match(fs.readFileSync('THIRD_PARTY_NOTICES.md','utf8'),/firebase@13\.5\.1/);
 const lock=JSON.parse(fs.readFileSync('scripts/firebase-modular/package-lock.json','utf8'));
 assert.equal(lock.packages['node_modules/firebase'].version,'13.5.1');
 assert.equal(lock.packages['node_modules/@firebase/app'].version,'0.16.8');
 assert.equal(lock.packages['node_modules/@firebase/auth'].version,'1.13.13');
 const entry=fs.readFileSync('scripts/firebase-modular/entry.ts','utf8');
 assert.match(entry,/from 'firebase\/app'/);
 assert.match(entry,/from 'firebase\/auth'/);
 assert.doesNotMatch(entry,/firebase\/compat/);
});

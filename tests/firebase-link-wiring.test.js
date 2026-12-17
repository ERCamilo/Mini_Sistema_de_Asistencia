const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');
test('Firebase linking is optional, local scripts and styles are precached',()=>{const html=fs.readFileSync('index.html','utf8'),sw=fs.readFileSync('sw.js','utf8');for(const file of ['firebase-link.js','firebase-field-config.js','firebase-link.css','vendor/firebase-app-compat.js','vendor/firebase-auth-compat.js']){assert.ok(html.includes('./'+file));assert.ok(sw.includes("'./"+file+"'"));assert.ok(fs.existsSync(file));}assert.ok(html.includes('connections-open'));assert.ok(!html.includes('https://www.gstatic.com/firebasejs/'));});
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

test('both Firebase Compat files match the pinned official npm release 13.5.1',()=>{
 const {createHash}=require('node:crypto');
 const expected={
  'firebase-app-compat.js':'b25844a79541101c28cdff8c66d5e1c8ea238c2c479f3558508320d44cd272d5',
  'firebase-auth-compat.js':'0edbe63117ec2ee666146cad7080cf80d311785ca14ac83538cb23d2ced1ce99'
 };
 for(const [file,digest] of Object.entries(expected)){
  assert.equal(createHash('sha256').update(fs.readFileSync('vendor/'+file)).digest('hex'),digest,file);
 }
 assert.match(fs.readFileSync('THIRD_PARTY_NOTICES.md','utf8'),/firebase@13\.5\.1/);
});

from playwright.sync_api import sync_playwright
from pathlib import Path
import json
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=__import__('os').environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
 page=b.new_page(viewport={'width':360,'height':740})
 page.route('**/*',lambda r:r.fulfill(body='<body></body>',content_type='text/html'))
 page.goto('http://localhost/')
 page.on('console',lambda m:print(m.text[:180]))
 page.on('pageerror',lambda e: print('ERROR',e))
 code=Path('index.js').read_text().replace('setTimeout(init, 0);','')
 page.evaluate("""() => {
 window.ctx={extensionSettings:{},chatMetadata:{},characters:[{avatar:'a.png',name:'서현'}],characterId:0,chatId:'A',getRequestHeaders:()=>({}),saveMetadata:async()=>{},saveSettingsDebounced:()=>{}};
 window.SillyTavern={getContext:()=>ctx};window.toastr={warning:console.warn,info:console.info,error:console.error};
 window.disk={};window.writes=0;
 window.fetch=async(url,opt={})=>{
 if(url.includes('/edit-attribute')){window.sent=JSON.parse(opt.body);return new Response('OK')}
 if(url.includes('/upload')){const {name,data}=JSON.parse(opt.body);disk[name]=new TextDecoder().decode(Uint8Array.from(atob(data),c=>c.charCodeAt(0))); writes++;return Response.json({path:'user/files/'+name})}
 if(url.includes('/report'))return Response.json({report:Object.keys(disk)});
 if(url.includes('/recent'))return Response.json([{chat_metadata:ctx.chatMetadata}]);
 if(url.includes('/delete')){delete disk[JSON.parse(opt.body).path.split('/').pop()];return new Response('OK')}
 const id=url.split('/').pop();return id in disk?new Response(disk[id]):new Response('',{status:404})};
 }""")
 page.add_script_tag(type='module',content=code+'\nwindow.api={parseCharChangesFromText,initEditMode,editFormat,_buildCharProposalCardForCharacter,renderChatProposalCard,buildThemeEditor,getActiveSession,initChatBucket,commitBucketChanges,createSession,runOrphanCleanup,getSessionRecoveryStatus,copyRecoverySession};')
 page.wait_for_function('!!window.api',timeout=2000)
 def test(s):
  result=page.evaluate('async()=>{'+s+'}')
  print(s[:35],result)
  if not result:print(page.evaluate("()=>[writes,ctx.chatMetadata,api.getSessionRecoveryStatus(),Object.keys(disk)]"))
  assert result
 test("""document.body.insertAdjacentHTML('beforeend','<div id="scp-window" style="background:var(--scp-bg);opacity:.95"></div><div id="scp-theme-section"></div>');document.body.style.setProperty('--SmartThemeBlurTintColor','rgba(240,249,255,.4)');api.buildThemeEditor();return true""")
 page.locator('.scp-theme-advanced summary').first.click()
 page.locator('#scp-theme-profile-select').select_option('__preset__native')
 test("""const w=getComputedStyle(document.querySelector('#scp-window'));window.pixel=()=>{const c=document.createElement('canvas').getContext('2d');c.fillStyle=w.backgroundColor;c.fillRect(0,0,1,1);return c.getImageData(0,0,1,1).data.join(',')};return w.opacity==='1'&&pixel()==='240,249,255,255'""")
 test("""document.body.style.setProperty('--SmartThemeBlurTintColor','rgba(30,20,10,.5)');return pixel()==='30,20,10,255'""")
 test("""await api.initChatBucket();api.createSession('하나',false,false);window.s=api.createSession('둘',false,false);s.overrides={systemPrompt:'test'};await api.commitBucketChanges(true);return writes===0""")
 test("""s.messages.push({id:'1',role:'user',content:'하이'});await api.commitBucketChanges(true);window.id=Object.keys(disk)[0];return writes===1&&ctx.chatMetadata.st_copilot.file_id===id""")
 test("""await api.commitBucketChanges(true);return writes===1""")
 test("""s.messages.push({id:'2',role:'user',content:'bye'});await api.commitBucketChanges(true);return writes===2&&Object.keys(disk).length===1""")
 test("""window.orig=disk[id];return !!orig""")
 page.add_style_tag(content=Path('style.css').read_text())
 page.evaluate("""html=>{const w=document.querySelector('#scp-window');w.className='scp-window';w.style.cssText='width:335px;left:0;top:0;position:relative;height:auto';w.innerHTML=html+'<textarea id="scp-input"></textarea>';api.initEditMode();ctx.chat=[{mes:'The boy who stayed in the sunlight. The boy who stayed in the sunlight.'}];ctx.characters[0].data={first_mes:ctx.chat[0].mes};window.m=document.createElement('div');m.dataset.id='2';m.innerHTML='<div class="scp-msg-body"></div>';w.append(m);s.messages[1].content='```character-changes\\n<replace char="서현" field="first_mes">\\n<<<<<<< ANCHOR\\nThe boy who || the sunlight.\\n=======\\nNew text\\n>>>>>>> REPLACE\\n</replace>\\n```';m.prepend(api._buildCharProposalCardForCharacter(api.parseCharChangesFromText(s.messages[1].content),m,ctx.characters[0]));}""",next(x for x in Path('window.html').read_text().splitlines() if 'scp-ko-mode' in x))
 page.locator('#scp-ko-mode button').last.click()
 test("return api.editFormat('x').includes('MANDATORY')")
 print(page.locator('#scp-window').inner_text()[:550])
 test("return document.querySelectorAll('.scp-ko-review').length===1 && [...document.querySelectorAll('.scp-ko-review')].every(e=>e.scrollWidth<=e.clientWidth+1)")
 page.locator('.scp-ko-retry').first.click()
 test("return document.querySelector('#scp-input').value.includes('overwrite')")
 for scope in ['.scp-char-proposal-card']:
  card=page.locator(scope)
  print(card.locator('.scp-ko-match').inner_text()[:180])
  assert card.locator('.scp-ko-candidate').count()==2
  card.locator('.scp-ko-candidate button').last.click(timeout=2000)
  assert card.locator('.scp-lb-proposal-item-apply').is_enabled()
  assert card.locator('.scp-ko-candidate').count()==0
 card.locator('.scp-lb-proposal-item-apply').click(timeout=2000)
 test("return !window.sent")
 page.locator("#scp-ko-mode button").first.click()
 card.locator(".scp-lb-proposal-item-apply").click(timeout=2000)
 page.wait_for_function("window.sent?.value==='The boy who stayed in the sunlight. New text'",timeout=2500)
 print('PASS')
 b.close()

from playwright.sync_api import sync_playwright
from pathlib import Path
import json
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=__import__('os').environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
 page=b.new_page(viewport={'width':360,'height':740})
 page.route('**/*',lambda r:r.fulfill(body='<body></body>',content_type='text/html'))
 page.goto('http://localhost/')
 page.on('pageerror',lambda e: print('ERROR',e))
 code=Path('index.js').read_text().replace('setTimeout(init, 0);','')
 page.evaluate("""() => {
 window.ctx={extensionSettings:{},chatMetadata:{},characters:[{avatar:'a.png',name:'서현'}],characterId:0,chatId:'A',getRequestHeaders:()=>({}),saveMetadata:async()=>{},saveSettingsDebounced:()=>{}};
 window.SillyTavern={getContext:()=>ctx};window.toastr={warning:console.warn,info:console.info,error:console.error};
 window.disk={};window.writes=0;
 window.fetch=async(url,opt={})=>{
 if(url.includes('/upload')){const {name,data}=JSON.parse(opt.body);disk[name]=new TextDecoder().decode(Uint8Array.from(atob(data),c=>c.charCodeAt(0))); writes++;return Response.json({path:'user/files/'+name})}
 if(url.includes('/report'))return Response.json({report:Object.keys(disk)});
 if(url.includes('/recent'))return Response.json([{chat_metadata:ctx.chatMetadata}]);
 if(url.includes('/delete')){delete disk[JSON.parse(opt.body).path.split('/').pop()];return new Response('OK')}
 const id=url.split('/').pop();return id in disk?new Response(disk[id]):new Response('',{status:404})};
 }""")
 page.add_script_tag(type='module',content=code+'\nwindow.api={buildThemeEditor,getActiveSession,initChatBucket,commitBucketChanges,createSession,runOrphanCleanup,getSessionRecoveryStatus,copyRecoverySession};')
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
 test("""disk[id]=orig;ctx.chatMetadata=structuredClone(ctx.chatMetadata);ctx.chatId='B';await api.initChatBucket();return writes===2&&api.getSessionRecoveryStatus()?.status==='load-copy'""")
 test("""const r=await api.copyRecoverySession();return r.bodyInstalled&&writes===3&&disk[id]===orig""")
 test("""window.loose='copilot_sess_test.json';disk[loose]=JSON.stringify({...JSON.parse(orig),file_id:loose});await api.runOrphanCleanup();return document.querySelectorAll('dialog input:enabled').length===1""")
 test("""const d=document.querySelector('dialog');return d.scrollWidth<=d.clientWidth""")
 page.locator('dialog input:enabled').check()
 with page.expect_download(timeout=2500) as dl:page.get_by_text('선택 백업',exact=True).click()
 file=dl.value.path()
 assert len(json.loads(file.read_text())['files'])==1
 page.on('dialog',lambda d:d.accept())
 page.evaluate("window.oldLoose=disk[loose];disk[loose]+=' '")
 with page.expect_file_chooser() as fc:page.get_by_text('백업 확인 후 삭제',exact=True).click()
 fc.value.set_files(str(file))
 page.wait_for_function("!document.querySelector('dialog button:last-child[disabled]')",timeout=2000)
 test("return loose in disk")
 page.evaluate('disk[loose]=oldLoose')
 with page.expect_file_chooser() as fc:page.get_by_text('백업 확인 후 삭제',exact=True).click()
 fc.value.set_files(str(file))
 page.wait_for_function('!(loose in disk)&&disk[id]===orig',timeout=2000)
 test("""const branch=ctx.chatMetadata.st_copilot.file_id;disk[branch]='{';api.getActiveSession(false).messages[0].content='변경';await api.commitBucketChanges(true);return disk[branch]==='{'&&writes===3""")
 print('PASS')
 b.close()

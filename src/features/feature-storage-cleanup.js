import { EXT_DISPLAY } from '../constants.js';
import { koBusy, deleteSessionFile, getCurrentSessionFileId, SESSION_FILE_RE } from '../session.js';
import { _dbgAdd } from '../utils/util-debug.js';
import { showCustomDialog } from '../utils/util-dom.js';

const MAX_LIST_ROWS = 30;

function _collectSessionFileNames(node, out = new Set(), depth = 0) {
    if (depth > 8 || node == null) return out;
    if (typeof node === 'string') {
        const base = node.split(/[\\/]/).pop();
        if (SESSION_FILE_RE.test(base)) out.add(base);
    } else if (Array.isArray(node)) {
        for (const value of node) _collectSessionFileNames(value, out, depth + 1);
    } else if (typeof node === 'object') {
        for (const value of Object.values(node)) _collectSessionFileNames(value, out, depth + 1);
    }
    return out;
}

async function _listSessionFilesOnDisk(ctx) {
    const headers = { ...ctx.getRequestHeaders(), 'Content-Type': 'application/json' };
    const res = await fetch('/api/data-maid/report', { method: 'POST', headers, body: JSON.stringify({}) });
    if (!res.ok || res.redirected) throw new Error(`Data Maid report failed: HTTP ${res.status}`);
    const data = await res.json();
    const names = _collectSessionFileNames(data.report ?? data);
    if (data.token) { try { await fetch('/api/data-maid/finalize', { method: 'POST', headers, body: JSON.stringify({ token: data.token }) }); } catch (_) {} }
    return names;
}

export async function discoverSessionFileCandidates() {
    return [...await _listSessionFilesOnDisk(SillyTavern.getContext())].slice(0, MAX_LIST_ROWS);
}

async function _collectReferencedIds(ctx, linked = new Set()) {
    const referenced = new Set();
    const addMeta = meta => { const id = meta?.st_copilot?.file_id; if (id) { referenced.add(id); linked.add(id); } };
    const res = await fetch('/api/chats/recent', {
        method: 'POST', headers: { ...ctx.getRequestHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ metadata: true }),
    });
    if (!res.ok) throw new Error(`Chat list failed: HTTP ${res.status}`);
    const chats = await res.json();
    if (!Array.isArray(chats)) throw new Error('Chat list was invalid');
    for (const chat of chats) {
        addMeta(chat.chat_metadata);
        const chatId = String(chat.file_name ?? chat.chat_id ?? '').replace(/\.jsonl$/i, '');
        if (chatId) referenced.add(`copilot_sess_${chatId.replace(/[^a-zA-Z0-9_-]/g, '_')}.json`);
    }
    addMeta(ctx.chatMetadata);
    const current = getCurrentSessionFileId();
    if (current) referenced.add(current);
    return referenced;
}

const validName = id => /^copilot_sess_[\w-]+\.json$/.test(id);
async function rawFile(id) {
    if (!validName(id)) throw Error('파일명 오류');
    const r = await fetch('/user/files/' + encodeURIComponent(id), {cache:'no-store'});
    if (!r.ok || r.redirected) throw Error('읽기 실패');
    return await r.text();
}
export async function runOrphanCleanup() {
    if (document.querySelector('#scp-ko-store')) return;
    const ctx = SillyTavern.getContext();
    const d = document.createElement('dialog');
    d.id = 'scp-ko-store';
    d.style.cssText = 'width:min(680px,94vw);max-height:85dvh;background:var(--SmartThemeBlurTintColor,#24252a);color:var(--SmartThemeBodyColor,#eee);backdrop-filter:blur(28px);border:1px solid #8887;border-radius:16px;padding:16px;overflow:auto;text-align:left';
    d.innerHTML = '<div style="display:flex;align-items:center;justify-content:space-between"><b>Copilot 저장소 관리</b><button>닫기</button></div><p>서버가 반환한 파일만 표시해요. 검색에서 누락된 채팅이 있을 수 있어요. 연결 미확인 파일도 사용 중일 수 있으니 삭제 전에 확인하세요.</p><strong>파일 검색 중…</strong><div style="display:flex;flex-wrap:wrap;gap:6px;margin:10px 0"><button disabled>미확인 항목 선택</button><button disabled>선택 백업</button><button disabled>백업 확인 후 삭제</button></div><small>삭제하려면 선택 백업으로 받은 JSON을 다시 선택하세요. 백업에는 대화 원문이 포함돼요.</small><section></section>';
    const [close,all,backup,del] = d.querySelectorAll('button');
    for (const b of [close,all,backup,del]) b.className = 'menu_button interactable';
    const status = d.querySelector('strong'), list = d.querySelector('section');
    document.body.append(d); d.showModal();
    close.onclick = () => d.close();
    d.onclose = () => d.remove();
    const rows = [];
    let bytes = 0, failed = 0, busy = false;
    const selected = () => rows.filter(x => x.box.checked && !x.box.disabled);
    const summary = () => {
        status.textContent = '검색 ' + rows.length + '개 · 읽은 용량 ' + (bytes/1024).toFixed(1) + ' KB · 읽기 실패 ' + failed + '개 · 선택 ' + selected().length + '개';
        backup.disabled = del.disabled = busy || !selected().length;
    };
    try {
        const linked = new Set();
        const [disk, refs] = await Promise.all([_listSessionFilesOnDisk(ctx),_collectReferencedIds(ctx, linked)]);
        for (const id of new Set([...disk,...linked])) {
            if (!d.open) return;
            if (!validName(id)) continue;
            const label = document.createElement('label'), box = document.createElement('input');
            box.type = 'checkbox'; box.disabled = true; box.onchange = summary;
            label.style.cssText = 'display:block;padding:12px 0;border-top:1px solid #8885;overflow-wrap:anywhere;white-space:pre-line';
            label.append(box);
            let raw;
            try {
                raw = await rawFile(id);
                const p = JSON.parse(raw);
                if (!Array.isArray(p?.bucket?.sessions)) throw Error();
                const size = new TextEncoder().encode(raw).length;
                bytes += size;
                const owner = p.owner?.id, name = (p.owner?.type === 'group' ? ctx.groups?.find(g=>String(g.id)===owner) : ctx.characters?.find(c=>c?.avatar===owner))?.name || owner || '소유자 미상';
                box.disabled = refs.has(id) || koBusy(id) || !disk.has(id) || p.file_id !== id || p._version !== 4 || !owner;
                label.append(' '+(box.disabled?'보호됨':'연결 미확인')+' · '+name+' / '+(p.chat_id_reference||'채팅 미상')+'\n'+id+'\n'+(size/1024).toFixed(1)+' KB · 마지막 저장 '+(p.updated_at?new Date(p.updated_at).toLocaleString('ko-KR'):'미상'));
            } catch {
                if (!disk.has(id)) continue;
                failed++; label.append(' 읽기 실패 · '+id);
            }
            list.append(label); rows.push({box,id,raw:box.disabled?null:raw,label}); summary();
        }
        summary(); all.disabled = false;
    } catch { status.textContent = '서버에서 파일 또는 채팅 목록을 가져오지 못했어요.'; return; }
    all.onclick = () => {
        const value = rows.some(r=>!r.box.disabled&&!r.box.checked);
        for (const r of rows) if (!r.box.disabled) r.box.checked = value;
        summary();
    };
    backup.onclick = () => {
        const a = document.createElement('a');
        const files = Object.fromEntries(selected().map(r=>[r.id,r.raw]));
        a.href = URL.createObjectURL(new Blob([JSON.stringify({files})],{type:'application/json'}));
        a.download = 'Copilot-backup-'+Date.now()+'.json'; d.append(a); a.click(); a.remove();
        setTimeout(()=>URL.revokeObjectURL(a.href),60000);
    };
    del.onclick = () => {
        const input = document.createElement('input'); input.type = 'file'; input.accept = '.json';
        input.onchange = async () => {
            if (!input.files.length || busy || !d.open) return;
            const targets = selected();
            busy = true; summary(); all.disabled = true;
            let count = 0;
            try {
                const {files} = JSON.parse(await input.files[0].text());
                if (!targets.every(r=>files?.[r.id]===r.raw)) throw Error('백업이 일치하지 않아요.');
                if (!d.open || !confirm('연결 미확인 파일 '+targets.length+'개를 서버에서 삭제할까요? 사용 중인 채팅도 영향을 받을 수 있어요.')) return;
                const refs = await _collectReferencedIds(SillyTavern.getContext());
                for (const r of targets) {
                    const remove = async () => {
                        if (refs.has(r.id) || await rawFile(r.id)!==r.raw || koBusy(r.id) || !d.open ||
                            SillyTavern.getContext().chatMetadata?.st_copilot?.file_id===r.id) return;
                        if (await deleteSessionFile(r.id)) { count++; r.box.checked=false; r.box.disabled=true; r.label.textContent='삭제됨 · '+r.id; }
                    };
                    if (navigator.locks) await navigator.locks.request('st-copilot-ko:'+r.id,remove);
                    else await remove();
                }
                alert(count+'개 삭제 완료. 목록을 다시 열면 용량이 갱신돼요.');
            } catch(e) { alert(count+'개 삭제 후 중단 · '+e.message); }
            finally {busy=false; all.disabled=false; summary();}
        };
        input.click();
    };
}

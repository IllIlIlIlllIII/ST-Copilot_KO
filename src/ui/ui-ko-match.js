import { locateAnchor, _findLiteral } from '../utils/util-text.js';

import { similarAnchors } from './ui-proposal-review.js';

// Check each patch against the intermediate draft, never a rendered translation.
function conflict(text, patches) {
    const original=text;
    for (const [index,p] of patches.entries()) {
        const q=(p.search||p.anchor||'').trim();
        const {hit,reason}=locateAnchor(text,q);
        const previous=index>0 && original!==text && (!hit || (original.includes(q) && !text.includes(q))) && locateAnchor(original,q).hit;
        // A changed earlier anchor must not silently jump to a fuzzy substitute.
        if (!hit || (previous && text.indexOf(q)<0 && original.includes(q))) {
            return {index,q,text,reason:previous?'conflict':reason};
        }
        text=text.slice(0,hit.start)+(p.replace||'')+text.slice(hit.end);
    }
}
export function validateSequence(text,patches) {
    if (!patches?.length) return {valid:false,reason:'수정 구간이 비어 있어요.'};
    const state=conflict(text||'',patches);
    if (!state) return {valid:true};
    const why={ambiguous:'여러 곳과 일치해요.',conflict:'앞선 수정으로 원문이 달라졌어요.',not_found:'저장된 원문과 검색 문구가 달라요.'};
    return {valid:false,reason:'수정 '+(state.index+1)+' · '+why[state.reason]+' 아래에서 위치를 확인하거나 직접 수정하세요.'};
}
function suggestions(text,q,name) {
    if (!q || !text) return [];
    const ctx=globalThis.SillyTavern?.getContext?.()||{};
    const queries=new Set([q]);
    for (const [key,value] of [['user',ctx.name1],['char',name||ctx.name2]]) {
        if (!value?.trim()) continue;
        for(const query of [...queries]){
            queries.add(query.split(value).join('{{'+key+'}}'));
            queries.add(query.replace(new RegExp('\\{\\{\\s*'+key+'\\s*\\}\\}','gi'),()=>value));
        }
    }
    const candidates=new Map();
    const put=span=>candidates.set(span.start+':'+span.end,span);
    for(const query of queries){
        const exact=_findLiteral(text,query);
        if (exact.length) exact.forEach(put);
        else if(query.includes('||')) ranges(text,query).forEach(put);
    }
    if (!candidates.size && text.length<100000 && q.length<2000){
        for(const match of similarAnchors(text,q.replace(/\s*\|\|\s*/g,' '))){
            const start=text.indexOf(match);
            if(start>=0) put({start,end:start+match.length});
        }
    }
    return [...candidates.values()];
}
function ranges(text,q) {
    const literal = _findLiteral(text,q);
    if (literal.length > 1) return literal;
    const parts=q.split(/\s*\|\|\s*/);
    if (parts.length !== 2 || !parts.every(Boolean)) return [];
    const starts=_findLiteral(text,parts[0]), ends=_findLiteral(text,parts[1]);
    const result=[];
    let j=0;
    for (const left of starts) {
        while (j<ends.length && (ends[j].start<left.start || ends[j].end<left.end)) j++;
        if (j===ends.length) break;
        // Offer the closest closing boundary for each opening, never an automatic write.
        result.push({start:left.start,end:ends[j].end});
    }
    if (starts.length===1) for (const right of ends.slice(j+1)) result.push({start:starts[0].start,end:right.end});
    return result;
}
// Preserve neighbouring words in both halves so even identical sentences can be selected.
export function disambiguate(text,span,replacement) {
    for (const n of [0,8,24,56,120,256,512,1024,text.length]) {
        let a=Math.max(0,span.start-n), b=Math.min(text.length,span.end+n);
        if (a && /[\uDC00-\uDFFF]/.test(text[a])) a--;
        if (b<text.length && /[\uDC00-\uDFFF]/.test(text[b])) b++;
        if (span.start<span.end && /\s/.test(text[span.start]) && a===span.start) continue;
        if (span.end>span.start && /\s/.test(text[span.end-1]) && b===span.end) continue;
        while (a<span.start && /\s/.test(text[a])) a++;
        while (b>span.end && /\s/.test(text[b-1])) b--;
        const search=text.slice(a,b);
        if (!search || search.trim()!==search || text.indexOf(search)!==a || text.lastIndexOf(search)!==a) continue;
        const replace=text.slice(a,span.start)+replacement+text.slice(span.end,b);
        if (/\r|<{5,}\s*(SEARCH|ANCHOR)|^\s*={5,}\s*$|>{5,}\s*REPLACE/m.test(search+replace)) return;
        return {search,replace};
    }
}
export function matchPicker(item,change,read,name) {
    if (change.action!=='replace'||!change.patches?.length) return;
    const box=document.createElement('div');
    box.className='scp-ko-match';
    item.append(box);
    const render=()=>{
        box.replaceChildren();
        const raw=read()||'';
        const state=conflict(raw,change.patches);
        if (!state) return;
        const {index,q,text}=state;
        const options=state.reason==='ambiguous'?ranges(text,q):suggestions(text,q,name);
        const patch=change.patches[index], before=JSON.stringify(change.patches);
        const add=(tag,value,parent=box)=>{
            const el=document.createElement(tag);el.textContent=value;parent.append(el);return el;
        };
        add('strong','수정 '+(index+1)+' · 어느 부분을 바꿀까요?');
        add('div','AI가 찾은 문구 · '+q.slice(0,180));
        add('div',options.length?'노란색 범위 전체를 아래 내용으로 바꿔요. 범위가 다르면 직접 선택하세요.':'아래 내용으로 바꿀 구간을 직접 선택하세요.');
        add('pre',patch.replace || '(선택 구간 삭제)');
        function choose(span){
            if (read()!==raw || JSON.stringify(change.patches)!==before) {render();return toastr.warning('원문이나 수정안이 변경됐어요. 다시 확인해 주세요.');}
            const fixed=disambiguate(text,span,patch.replace||'');
            if (!fixed) return toastr.warning('이 구간을 구별하기 어려워요. 직접 수정에서 원문을 지정해 주세요.');
            const panel=item.querySelector('.scp-lb-proposal-edit-panel');
            const inputs=panel.querySelectorAll('textarea.scp-lb-pe-textarea');
            const search=inputs[2*index], replace=inputs[2*index+1];
            if (!search || !replace || search.disabled || replace.disabled || search.value.trim()!==q) return toastr.warning('직접 수정에서 해당 구간을 확인하세요.');
            search.value=fixed.search;replace.value=fixed.replace;
            Object.assign(patch,fixed);
            for(const el of [search,replace]) el.dispatchEvent(new Event('input',{bubbles:true}));
            toastr.info('위치를 선택했어요. 변경 비교 후 적용을 눌러 주세요.');
        }
        let cursor=0;
        function more(){
            for (const span of options.slice(cursor,cursor+4)){
                const row=add('div','');row.className='scp-ko-candidate';
                add('span',text.slice(Math.max(0,span.start-55),span.start),row);
                add('mark',text.slice(span.start,span.end),row);
                add('span',text.slice(span.end,span.end+55),row);
                const btn=add('button',(++cursor)+'번 구간 선택',row);btn.type='button';
                btn.onclick=e=>{e.stopPropagation(); choose(span);};
            }
            if(cursor<options.length){
                const btn=add('button','다른 구간 더 보기');btn.type='button';
                btn.onclick=()=>{btn.remove();more();};
            }
        }
        more();
        const manual=add('details','');
        add('summary','원문에서 직접 선택',manual);
        add('div','바꿀 부분만 길게 눌러 선택하세요. 앞선 수정까지 반영한 원문입니다.',manual);
        const area=add('textarea','',manual);
        area.readOnly=true; area.rows=7; area.value=text;
        area.setAttribute('aria-label','수정할 원문 범위 선택');
        const chosen=add('pre','선택한 문장이 여기에 표시돼요.',manual);
        const pick=add('button','선택한 부분만 바꾸기',manual);pick.type='button';
        let marked;
        function remember(){
            const a=area.selectionStart,b=area.selectionEnd;
            if(a===b) return;
            const offset=n=>text.includes('\r') ? (text.match(/\r\n|[\s\S]/g)||[]).slice(0,n).join('').length : n;
            marked={start:offset(a),end:offset(b)};
            chosen.textContent=text.slice(marked.start,marked.end);
        }
        for (const event of ['select','keyup','mouseup','touchend','selectionchange']) area.addEventListener(event,remember);
        pick.onclick=e=>{
            e.stopPropagation();
            if(!marked) return toastr.info('바꿀 부분을 먼저 선택하세요.');
            choose(marked);
        };
    };
    item.addEventListener('input',render);
    item.querySelector('.scp-lb-proposal-edit-panel')?.addEventListener('input',e=>{if(!e.bubbles)render();});
    render();
}

import { locateAnchor, _findLiteral } from '../utils/util-text.js';

// Resolve against the same intermediate text as the sequential patch engine.
function conflict(text, patches) {
    if (!text) return;
    for (const [index, p] of patches.entries()) {
        const q = (p.search || p.anchor || '').trim();
        const {hit, reason} = locateAnchor(text, q);
        if (!hit) return reason === 'ambiguous' ? {index, q, text} : null;
        text = text.slice(0,hit.start) + (p.replace || '') + text.slice(hit.end);
    }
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
        while (j<ends.length && ends[j].start<left.end) j++;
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
        while (a<span.start && /\s/.test(text[a])) a++;
        while (b>span.end && /\s/.test(text[b-1])) b--;
        const search=text.slice(a,b);
        if (!search || text.indexOf(search)!==a || text.lastIndexOf(search)!==a) continue;
        const replace=text.slice(a,span.start)+replacement+text.slice(span.end,b);
        if (/\r|<{5,}\s*(SEARCH|ANCHOR)|^\s*={5,}\s*$|>{5,}\s*REPLACE/m.test(search+replace)) return;
        return {search,replace};
    }
}
export function matchPicker(item,change,read) {
    if (change.action!=='replace'||!change.patches?.length) return;
    const box=document.createElement('div');
    box.className='scp-ko-match';
    item.append(box);
    const render=()=>{
        box.replaceChildren();
        const raw=read();
        const state=conflict(raw,change.patches);
        if (!state) return;
        const {index,q,text}=state;
        const options=ranges(text,q);
        if (!options.length) return;
        const patch=change.patches[index], before=JSON.stringify(change.patches);
        const add=(tag,value,parent=box)=>{
            const el=document.createElement(tag);el.textContent=value;parent.append(el);return el;
        };
        add('strong','수정 '+(index+1)+' · 어느 부분을 바꿀까요?');
        add('div','강조된 원문 전체가 아래 내용으로 바뀌어요. 선택 후 변경 비교를 확인하세요.');
        add('pre',patch.replace || '(선택 구간 삭제)');
        let cursor=0;
        function more(){
            for (const span of options.slice(cursor,cursor+4)){
                const row=add('div','');row.className='scp-ko-candidate';
                add('span',text.slice(Math.max(0,span.start-55),span.start),row);
                add('mark',text.slice(span.start,span.end),row);
                add('span',text.slice(span.end,span.end+55),row);
                const btn=add('button',(++cursor)+'번 구간 선택',row);btn.type='button';
                btn.onclick=e=>{
                    e.stopPropagation();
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
                };
            }
            if(cursor<options.length){
                const btn=add('button','다른 구간 더 보기');btn.type='button';
                btn.onclick=()=>{btn.remove();more();};
            }
        }
        more();
    };
    item.addEventListener('input',render);
    item.querySelector('.scp-lb-proposal-edit-panel')?.addEventListener('input',e=>{if(!e.bubbles)render();});
    render();
}

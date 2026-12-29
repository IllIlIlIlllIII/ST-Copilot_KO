const modes = ['auto','replace','overwrite'];
export function initEditMode(){
    const bar = document.getElementById('scp-ko-mode');
    if (!bar) return;
    let mode;
    try { mode = localStorage.getItem('scp-ko-mode'); } catch {}
    const select = value => {
        bar.dataset.mode = modes.includes(value) ? value : 'auto';
        for (const b of bar.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.value===bar.dataset.mode));
    };
    select(mode);
    for (const b of bar.querySelectorAll('button')) b.onclick = () => {
        select(b.value);
        try { localStorage.setItem('scp-ko-mode', b.value); } catch {}
    };
}
export function editFormat(format){
    const mode = document.getElementById('scp-ko-mode')?.dataset.mode;
    if (!modes.includes(mode) || mode === 'auto') return format;
    if (mode==='overwrite') {
        // Do not include contradictory few-shot examples for partial patches.
        const example = format.includes('character-changes')
            ? '```character-changes\n<overwrite char="ExactName" field="first_mes">Complete new message</overwrite>\n```\nFor an existing alternate_greetings include its 1-based index attribute.'
            : '```chat-changes\n{"changes":[{"action":"overwrite","msg_index":0,"content":"Complete new message"}]}\n```';
        return 'MANDATORY for revisions: use overwrite with the COMPLETE revised field or message only. Never output replace, bulk_replace, regex, prepend or append_text. If the original is incomplete ask for it. Keep macros and unaffected passages verbatim. Use the actual requested field or message index.\n'+example;
    }
    return 'When revising existing text prefer '+mode+'. Explicit user instructions take priority. Never overwrite without the complete original. Preserve all unrelated text and macros.\n'+format;
}
export function reviewGuide(card,header,fields){
    card.classList.add('scp-ko-review');
    const tip=document.createElement('div');
    tip.className='scp-ko-tip';
    if (!Array.isArray(fields)) tip.textContent='지금 열린 채팅만 수정해요. 캐릭터 카드는 그대로예요.';
    else if (fields.every(field=>field==='user_persona')) tip.textContent='지금 선택한 내 페르소나에 저장해요. 기존 채팅은 그대로예요.';
    else if (fields.some(field=>['first_mes','alternate_greetings'].includes(field))) tip.textContent='캐릭터 카드의 첫 메시지에 저장해요. 새 채팅부터 보이고, 지금 열린 채팅의 첫 메시지는 그대로예요.';
    else tip.textContent='캐릭터 설정에 저장해요. 기존 채팅은 그대로예요.';
    header.after(tip);
}
export function retryButton(item,target){
    const b=document.createElement('button');
    b.type='button'; b.className='scp-ko-retry'; b.textContent='전체 교체로 다시 요청';
    b.onclick=e=>{
        e.stopPropagation();
        const input=document.getElementById('scp-input');
        if (!input || input.disabled) return toastr.info('답변이 끝난 뒤 다시 눌러 주세요.');
        const draft='앞서 요청한 수정 사항을 '+target+'에만 반영해 줘. 부분 교체 대신 전체 교체(overwrite) 수정안을 보여 줘. 원문에서 요청한 부분만 바꾸고 나머지는 그대로 유지해 줘. 원문 전체를 확인할 수 없으면 먼저 알려 줘.';
        if (!input.value.includes(draft)) input.value += (input.value.trim()?'\n':'')+draft;
        input.dispatchEvent(new Event('input',{bubbles:true})); input.focus();
        toastr.info('입력창에 요청문을 넣었어요. 확인한 뒤 전송하세요.');
    };
    item.append(b);
}
export function reviewReason(s){
    if (/character write could not be confirmed|live target no longer matches/i.test(s)) return '저장 여부를 확인하지 못했어요. 원문을 확인하고 변경이 없으면 다시 요청하세요.';
    const known=[
        [/intent could not be confirmed|pending journal entry could not be confirmed/i,'변경 이력을 저장하지 못해 적용을 멈췄어요. 원문은 그대로예요. 잠시 후 다시 눌러 주세요.'],
        [/target changed (?:before|during) confirmation/i,'적용하는 사이 원문이 바뀌었어요. 내용을 확인한 뒤 다시 적용해 주세요.'],
        [/acknowledged after its local target changed/i,'저장 요청은 보냈지만 그사이 캐릭터가 다시 불러와졌어요. 카드를 확인해 주세요.'],
        [/save was rejected by SillyTavern/i,'실리태번이 저장을 거절했어요. 원문은 그대로예요.'],
        [/active session changed|source swipe changed|could not be confirmed for the original session/i,'적용하는 사이 다른 대화로 바뀌었어요. 변경 이력에서 결과를 확인해 주세요.'],
        [/source could not be durably preserved/i,'직접 수정한 내용을 저장하지 못해 적용을 멈췄어요. 잠시 후 다시 눌러 주세요.'],
        [/journal outcome is unconfirmed/i,'변경 이력의 저장 결과를 확인하지 못했어요. 원문을 확인해 주세요.'],
    ].find(([pattern])=>pattern.test(s));
    return known?known[1]:s;
}

export function blockedPartial(changes) {
    if (document.getElementById('scp-ko-mode')?.dataset.mode !== 'overwrite') return false;
    if (!changes.some(c=>['replace','bulk_replace','regex','prepend','append_text'].includes(c.action) ||
        (c.action==='append' && c.field!=='alternate_greetings'))) return false;
    toastr.warning('전체 교체 모드라 부분 수정은 저장하지 않았어요. 전체 교체로 다시 요청하거나 자동 모드로 바꿔 주세요.');
    return true;
}

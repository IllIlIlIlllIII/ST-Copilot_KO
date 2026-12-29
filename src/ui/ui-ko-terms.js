// 저장값은 영어로 두고 화면에 보일 때만 한국어로 바꿉니다.
const STATUS = {
    pending: '대기 중', applied: '적용됨', undone: '되돌림', reapplied: '다시 적용됨', conflict: '충돌', failed: '실패',
    rejected: '거절됨', dismissed: '닫음', superseded: '새 수정안으로 바뀜', expired: '기간 지남', accepted: '적용됨', approved: '승인됨',
    'undo-pending': '되돌리는 중', 'redo-pending': '다시 적용하는 중', 'manual apply requested': '적용 요청함', edited: '수정됨',
    requested: '요청함', interrupted: '중단됨', recovered: '복구됨', unknown: '알 수 없음', 'non-revertible': '되돌릴 수 없음', uncertain: '확인 안 됨', unconfirmed: '확인 안 됨',
};
export const koStatus = value => Object.hasOwn(STATUS, value) ? STATUS[value] : value;

const KIND = {
    character: '캐릭터', persona: '페르소나', lorebook: '로어북', chat: '채팅', roleplay: '롤플레이 채팅', prompt: '프롬프트', preset: '프리셋',
    memory: '기억', message: '메시지', copilot: 'Copilot 메시지', text: '직접 적은 글', global: '전체', session: 'Copilot 대화', change: '수정안', 'chat-edit': '채팅', 'native-prompt': '프리셋 프롬프트', 'copilot-message': 'Copilot 메시지', 'message-edit': 'Copilot 메시지', manual: '직접 수정',
};
export const koKind = value => Object.hasOwn(KIND, value) ? KIND[value] : value;

const TERM = {
    normal: '일반 전송', continue: '이어 쓰기', impersonate: '대신 쓰기', swipe: '스와이프', regenerate: '다시 생성', quiet: '보이지 않는 생성',
    user: '사용자', assistant: 'AI', system: '시스템', Default: '기본', cover: '꽉 채우기', contain: '전체 보이기', fill: '늘려서 채우기', center: '원래 크기',
    Compact: '촘촘하게', Balanced: '기본', Expanded: '넓게',
};
export const koTerm = value => Object.hasOwn(TERM, value) ? TERM[value] : value;

const PALETTE = {
    Commands: '명령', Characters: '캐릭터', Lorebooks: '로어북', 'Lorebook entries': '로어북 항목', Memory: '기억', Memories: '기억',
    'Quick Prompts': '빠른 프롬프트', Prompts: '프롬프트', Sessions: '대화', 'Copilot messages': 'Copilot 메시지',
    'Roleplay history': '롤플레이 채팅', Journal: '변경 이력', 'Context Pins': '고정한 내용', All: '전체', 'Recent commands': '최근 명령',
};
export const koPaletteType = value => Object.hasOwn(PALETTE, value) ? PALETTE[value] : value;

const PIN_STATE = [
    [/^Current$/, '원문과 같음'],
    [/^Source changed; saved pin retained$/, '원문이 바뀌었지만 고정한 내용은 그대로예요'],
    [/^Source unavailable; saved pin retained$/, '원문을 찾을 수 없지만 고정한 내용은 그대로예요'],
];
const LABEL = [
    [/^Roleplay message #(\d+)$/, '롤플레이 메시지 #$1'], [/^Scan message #(\d+)$/, '확인한 메시지 #$1'], [/^Test text$/, '시험 문장'],
    [/^Extension prompt:\s*/, '확장 프롬프트: '], [/^Roleplay #(\d+) · User$/, '롤플레이 #$1 · 사용자'],
    [/^Roleplay #(\d+) · Character$/, '롤플레이 #$1 · 캐릭터'], [/^Roleplay #(\d+)/, '롤플레이 #$1'],
    [/^(?:User )?Persona(?: description)?$/i, '페르소나 설명'], [/^Character description$/i, '캐릭터 설명'],
    [/^Character personality$/i, '캐릭터 성격'], [/^Scenario$/i, '시나리오'], [/^Creator'?s? notes$/i, '제작자 노트'],
    [/^Character depth prompt$/i, '캐릭터 노트'],
];
const swap = (rules, value) => {
    const rule = typeof value === 'string' && rules.find(([pattern]) => pattern.test(value));
    return rule ? value.replace(rule[0], rule[1]) : value;
};
export const koPinState = value => swap(PIN_STATE, value);
export const koLabel = value => swap(LABEL, value);

const REASON = [
    [/^disabled$/i, '꺼 둔 항목이에요.'],
    [/skipped by generation type trigger/i, '이 생성 방식에서는 작동하지 않는 항목이에요.'],
    [/filtered out by (?:character|tag)/i, '캐릭터·태그 조건에 맞지 않아요.'],
    [/suppressed by delay until recursion/i, '다른 항목이 먼저 켜져야 작동해요.'],
    [/suppressed by delay/i, '아직 시작 전 대기 중이에요.'],
    [/suppressed by cooldown/i, '다시 켜지기까지 쉬는 중이에요.'],
    [/dont_activate/i, '켜지 않도록 표시된 항목이에요.'],
    [/Auto-keywords setting/i, 'Copilot의 ‘키워드 자동 감지’가 꺼져 있어요.'],
    [/Excluded from Copilot context/i, '사용자가 Copilot에서 제외했어요.'],
    [/Manually included/i, '사용자가 Copilot에서 직접 포함했어요. 실리태번 설정은 그대로예요.'],
    [/externally activated/i, '다른 기능이 켰어요.'],
    [/because of constant/i, '항상 켜지는 항목이에요.'],
    [/because active sticky/i, '이전에 켜진 뒤 유지되고 있어요.'],
    [/no keys defined/i, '키워드가 없어서 켜지지 않아요.'],
    [/No primary keyword matches/i, '확인한 글에 일치하는 키워드가 없어요.'],
    [/Secondary keywords not satisfied/i, '보조 키워드 조건에 맞지 않아요.'],
    [/\((?:AND ANY|NOT ALL|NOT ANY|AND ALL)\)/, '키워드와 보조 키워드 조건이 모두 맞아요.'],
    [/primary key match/i, '키워드가 일치했어요.'],
    [/budget was exhausted|budget reached/i, '로어북 토큰 한도를 넘어서 빠졌어요.'],
    [/probability roll/i, '확률에서 떨어졌어요.'],
    [/match score/i, '같은 그룹의 다른 항목이 키워드에 더 많이 일치했어요.'],
    [/active sticky entry/i, '같은 그룹에서 유지 중인 항목이 있어요.'],
    [/inclusion-group cooldown/i, '그룹에서 쉬는 중이라 빠졌어요.'],
    [/inclusion-group delay/i, '그룹에서 대기 중이라 빠졌어요.'],
    [/higher-priority override/i, '같은 그룹에서 우선순위가 높은 항목이 켜졌어요.'],
    [/inclusion[- ]group/i, '같은 그룹의 다른 항목이 선택됐어요.'],
    [/Not reached before/i, '이 항목을 확인하기 전에 검사가 끝났어요.'],
    [/during recursive scan/i, '다른 항목의 내용 때문에 켜졌어요.'],
    [/Activated by native rules|^activated/i, '실리태번 규칙에 따라 켜졌어요.'],
    [/Not admitted/i, '그룹, 확률, 토큰 한도 중 하나에 걸렸어요. 자세한 판정 기록을 확인하세요.'],
];
export const koReason = value => REASON.find(([pattern]) => pattern.test(value || ''))?.[1] || value;

const HISTORY_REASON = [
    [/^Undo was off/, '되돌리기를 끈 상태에서 적용한 수정이에요.'],
    [/^Snapshot expired/, '보관 기간이나 용량 제한에 따라 되돌리기 기록이 삭제됐어요.'],
    [/^Dismissed by owner/, '직접 닫았어요.'], [/^Rejected by/, '직접 거절했어요.'],
    [/^Duplicate proposal ID/, '가져온 기록과 번호가 겹쳐 볼 수만 있어요.'],
    [/^Imported preset history/, '가져온 프리셋 기록이라 볼 수만 있어요.'],
    [/^Imported character undo/, '지원하지 않는 기록이라 볼 수만 있어요.'],
    [/^Lorebook journal apply is unavailable/, '이 실리태번에서는 로어북이 저장됐는지 확인할 수 없어요.'],
    [/^Historical call/, '갈라 만들기 전의 기록이라 실행되지 않아요.'],
];
export const koHistoryReason = value => HISTORY_REASON.find(([pattern]) => pattern.test(value || ''))?.[1] || value;

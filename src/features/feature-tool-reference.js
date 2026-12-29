import { toolLabel, toolDescription } from '../ui/ui-ko-tools.js';
import { TOOL_DEFINITIONS } from '../constants.js';
import { getActiveSession } from '../session.js';
import { modal, el } from '../ui/ui-expansion.js';

export const TOOL_RESPONSE_FIELDS = {
    get_extension_readme: { extension: '확장 이름', source: '설치된 설명서인지 GitHub인지', source_url: '설명서 위치', installed_version: '확인된 설치 버전', sections: '관련 설명 부분', available_documents: '이어서 읽을 수 있는 문서', next_page: '다음 쪽 번호', version_note: '버전 확인 안내', error: '찾지 못했을 때의 이유' },
    get_extension_settings: { extensions: '확장 이름을 지정하지 않았을 때의 설치 목록', controls: '설정 이름과 현재 값. 비밀번호 등은 가림', text: '화면에 있는 도움말', settings_available: '설정 화면을 읽을 수 있는지', truncated: '일부만 읽었는지', error: '실패한 이유' },
    search_chat: { found: '가져온 결과 수', total_matches: '일치한 전체 메시지 수', truncated: '일부만 가져왔는지', results: '일치한 메시지의 번호, 이름, 앞뒤 내용' },
    get_chat_messages: { messages: '메시지 번호, 이름, 전체 내용', not_found: '찾지 못했거나 숨긴 번호', truncated: '일부만 가져왔는지', total_chat_messages: '채팅의 전체 메시지 수' },
    search_lorebook_entry: { found: '가져온 결과 수', total_matches: '일치한 전체 항목 수', truncated: '일부만 가져왔는지', results: '로어북 이름, 항목 번호, 이름, 키워드, 내용 미리보기, 설정' },
    get_lorebook_entry: { entries: '항목의 전체 내용과 설정', not_found: '찾지 못했거나 숨긴 항목', truncated: '일부만 가져왔는지' },
    get_lorebooks: { lorebooks: '활성 로어북 이름 또는 항목 목록', total: '로어북 수', next_offset: '이어서 볼 위치' },
    ask_user: { answer: '내가 입력한 답변', note: '답할 때까지 기다려요. 이야기 데이터는 바꾸지 않아요.' },
    get_char_info: { name: '캐릭터 이름', requested_fields: '요청한 카드 항목의 저장된 원문', alternate_greetings: '대체 첫 메시지의 번호와 내용', user_persona: '내 페르소나 원문', error: '찾지 못한 이유' },
    get_chat_stats: { total_messages: '보이는 메시지 수', total_raw_messages: '숨긴 메시지까지 포함한 수', hidden_messages: '숨긴 메시지 수', user_messages: '내 메시지 수', assistant_messages: 'AI 메시지 수', approx_tokens: '대략적인 토큰 수', first_message_index: '첫 메시지 번호', last_message_index: '마지막 메시지 번호', char_name: '캐릭터 이름', user_name: '내 이름', group_members: '그룹 채팅 참가자' },
    get_recent_messages: { messages: '메시지 번호, 이름, 내용. 긴 글은 줄임', note: '메시지 번호 사용 안내' },
};

export function getToolReference(name, session = getActiveSession(false)) {
    const tool = TOOL_DEFINITIONS.find(item => item.name === name);
    if (!tool) return null;
    const calls = (session?.messages || []).flatMap(message => message.swipes?.[message.swipeIndex || 0]?.toolCalls || message.toolCalls || []);
    return { tool, response: TOOL_RESPONSE_FIELDS[name], latest: calls.filter(call => call.name === name).at(-1) || null };
}

export function openToolReference(name) {
    const reference = getToolReference(name);
    if (!reference) return;
    const { tool, response, latest } = reference;
    const view = modal('scp-tool-reference', toolLabel(tool) + ' · 자세히', { wide: true });
    const code = value => el('pre', JSON.stringify(value, null, 2).slice(0, 24000), 'scp-tool-reference-code');
    view.body.append(el('p', toolDescription(tool), 'scp-x-intro'), el('h3', 'AI가 보내는 요청 형식'), el('p', 'AI에게 전달하는 영어 원문이에요. 평소에는 볼 필요가 없고, 문제가 생겼을 때 확인하는 용도예요.', 'scp-sp-hint'), code({ name: tool.name, input_schema: tool.schema }), el('h3', '도구가 돌려주는 정보'), code(response));
    if (latest) {
        const history = el('details'); history.append(el('summary', '이 대화에서 마지막으로 쓴 기록'), el('h4', '보낸 요청'), code(latest.input || {}), el('h4', '받은 결과'), code(latest.result ?? { status: latest.status }));
        view.body.append(history);
    } else view.body.append(el('p', '이 대화에서는 아직 이 도구를 쓰지 않았어요.', 'scp-sp-hint'));
}

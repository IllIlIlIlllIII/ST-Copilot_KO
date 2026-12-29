// 화면에 보이는 도구 설명입니다. AI에게 보내는 영어 원문은 constants.js의 TOOL_DEFINITIONS에 있습니다.
const TOOLS = {
    get_extension_readme: ['확장 설명서 읽기', '확장 사용법을 물으면 설치된 설명서를 찾아 읽어요. 없으면 공개된 GitHub 설명서를 확인해요.'],
    get_extension_settings: ['확장 설정 살펴보기', '확장의 현재 설정값과 도움말을 읽고 알려 줘요. 설정을 바꾸지는 않고, 비밀번호 같은 값은 가려요.'],
    search_chat: ['채팅에서 찾기', '오래된 메시지까지 포함해 채팅 전체에서 필요한 대목을 검색해요.'],
    get_chat_messages: ['메시지 원문 읽기', '특정 메시지를 잘리지 않은 전체 글로 읽어요. 메시지를 정확히 고칠 때 필요해요.'],
    search_lorebook_entry: ['로어북에서 찾기', '활성화된 로어북에서 이름, 키워드, 내용으로 항목을 검색해요.'],
    get_lorebook_entry: ['로어북 항목 읽기', '로어북 항목의 전체 내용과 설정을 읽어요. 항목을 정확히 고칠 때 필요해요.'],
    get_lorebooks: ['로어북 목록 보기', '지금 활성화된 로어북에 무엇이 있는지 이름을 확인해요.'],
    ask_user: ['나에게 되묻기', '정보가 부족하면 답변을 잠시 멈추고 나에게 먼저 질문해요. 답변을 작성하는 중에도 보여 주는 설정이 필요해요.'],
    get_char_info: ['캐릭터·페르소나 읽기', '캐릭터 카드와 내 페르소나를 저장된 원문 그대로 읽어요. 카드를 정확히 고칠 때 필요해요.'],
    get_chat_stats: ['채팅 정보 확인', '메시지 수, 숨긴 메시지 수, 대략적인 토큰 수를 확인해요.'],
    get_recent_messages: ['최근 메시지 읽기', '최근 메시지를 번호와 함께 읽어요. “방금 메시지 고쳐 줘” 같은 요청에 쓰여요.'],
};
export const toolLabel = tool => TOOLS[tool?.name]?.[0] || tool?.label || tool?.name || '';
export const toolDescription = tool => TOOLS[tool?.name]?.[1] || tool?.description || '';

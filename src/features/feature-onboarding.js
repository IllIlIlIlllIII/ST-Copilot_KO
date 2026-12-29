import { getSettings, saveSettings } from '../session.js';
import { el, action, modal } from '../ui/ui-expansion.js';

export const TUTORIAL_STEPS = [
    { title: '이야기를 의논하는 곳이에요', target: '#scp-input', text: '여기에 장면 아이디어를 묻거나, 줄거리를 의논하거나, 글을 고쳐 달라고 부탁하세요. Copilot과 나눈 대화는 롤플레이 채팅과 따로 저장돼요. 이 안내를 보는 동안에는 AI에게 아무것도 보내지 않아요.' },
    { title: '어떤 AI를 쓸지 골라요', target: '#scp-sp-conn-source', settings: true, text: '처음에는 지금 실리태번에서 쓰는 AI를 그대로 사용해요. Copilot만 다른 AI를 쓰게 하려면 ‘특정 프로필 사용’을 고르세요. ‘API 주소 직접 입력’에는 주소와 모델명이 필요해요. 언제든 여기서 바꿀 수 있어요.' },
    { title: 'AI에게 보여 줄 채팅을 정해요', target: '#scp-pick-btn', text: '위쪽 ‘문맥’ 막대로 최근 롤플레이 메시지를 몇 개까지 보낼지 정해요. 특정 메시지만 보여 주고 싶다면 이 버튼으로 직접 고르세요. 꼭 기억해야 할 메시지는 고정해 두면 계속 함께 보내요.' },
    { title: '자료를 관리하고 고쳐요', target: '#scp-menu-panel', menu: true, text: '로어북, 캐릭터, 프롬프트를 여기서 열어요. AI에게 수정을 부탁하면 바로 바뀌지 않고 수정안이 먼저 나와요. 내용을 보고 ‘적용’을 눌러야 저장돼요. ‘변경 이력’에서 지난 수정을 확인하고, 되돌릴 수 있는 항목은 되돌릴 수 있어요.' },
    { title: '보내기 전에 확인해요', target: '#scp-inspect-btn', text: '‘컨텍스트’를 누르면 다음 요청에 담길 지침, 로어북, 기억, 메시지를 모두 볼 수 있어요. AI가 엉뚱한 답을 하면 무엇을 읽고 있는지 여기서 확인해 보세요.' },
    { title: '이제 시작해 볼까요?', target: '#scp-input', text: '“다음 장면을 같이 짜 줘”라고 적거나 캐릭터에 대해 물어보세요. 번개 버튼을 누르면 자주 쓰는 질문을 골라 넣을 수 있어요. 이 안내는 설정 → 기본 설정 → 튜토리얼 시작에서 다시 볼 수 있어요.' },
];

export function shouldOfferTutorial(settings) {
    return settings.enabled !== false && !settings.tutorialStatus && !settings.lastSeenVersion;
}

let activeTour = null;
let tourRequest = 0;

function copyTheme(node) {
    const source = document.getElementById('scp-window');
    if (!source) return;
    const style = getComputedStyle(source);
    for (let i = 0; i < style.length; i++) {
        const key = style[i];
        if (key.startsWith('--scp-')) node.style.setProperty(key, style.getPropertyValue(key));
    }
}

export async function startTutorial() {
    if (getSettings().enabled === false) {
        globalThis.toastr?.info('설정에서 ‘Copilot 사용’을 먼저 체크해 주세요.', 'ST-Copilot');
        return;
    }
    activeTour?.stop(false);
    const request = ++tourRequest;
    const [{ showWindow }, settingsUI] = await Promise.all([
        import('../ui/ui-window.js'), import('../ui/ui-settings.js'),
    ]);
    if (request !== tourRequest) return;
    showWindow();
    settingsUI.closeSettingsPanel();
    const previousFocus = document.activeElement;
    const root = el('div', null, 'scp-tutorial scp-x-overlay');
    root.id = 'scp-tutorial';
    copyTheme(root);
    const masks = Array.from({ length: 4 }, () => el('div', null, 'scp-tutorial-mask'));
    const spotlight = el('div', null, 'scp-tutorial-spotlight');
    spotlight.setAttribute('aria-hidden', 'true');
    const card = el('section', null, 'scp-tutorial-card');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-labelledby', 'scp-tutorial-title');
    card.setAttribute('aria-describedby', 'scp-tutorial-text');
    card.tabIndex = -1;
    const header = el('div', null, 'scp-tutorial-header');
    const progress = el('span', '', 'scp-tutorial-count');
    const skip = action('건너뛰기', () => stop(false), 'scp-tutorial-skip');
    header.append(progress, skip);
    const title = el('h2'); title.id = 'scp-tutorial-title';
    const text = el('p'); text.id = 'scp-tutorial-text';
    const copy = el('div', null, 'scp-tutorial-copy'); copy.setAttribute('aria-live', 'polite');
    copy.append(title, text);
    const speech = el('div', null, 'scp-tutorial-speech'); speech.append(copy);
    const dots = el('div', null, 'scp-tutorial-dots'); dots.setAttribute('aria-hidden', 'true');
    TUTORIAL_STEPS.forEach(() => dots.append(el('span')));
    const footer = el('div', null, 'scp-tutorial-footer');
    const back = action('이전', () => showStep(index - 1));
    const next = action('다음', () => index === TUTORIAL_STEPS.length - 1 ? stop(true) : showStep(index + 1), 'scp-action-btn scp-tutorial-next');
    footer.append(back, dots, next);
    card.append(header, speech, footer);
    root.append(...masks, spotlight, card);
    document.body.append(root);
    root.addEventListener('click', event => event.stopPropagation());
    let index = 0, target = null, frame = 0, stopped = false;
    const listeners = new AbortController();
    const observer = new ResizeObserver(() => schedulePosition());
    observer.observe(card);
    const position = () => {
        frame = 0;
        if (stopped) return;
        const viewport = window.visualViewport;
        const left = viewport?.offsetLeft || 0, top = viewport?.offsetTop || 0;
        const width = viewport?.width || window.innerWidth, height = viewport?.height || window.innerHeight;
        const right = left + width, bottom = top + height;
        const rect = target?.getClientRects().length ? target.getBoundingClientRect() : { left, top, right: left, bottom: top };
        const x = Math.max(left, Math.min(right, rect.left - 7)), y = Math.max(top, Math.min(bottom, rect.top - 7));
        const r = Math.max(x, Math.min(right, rect.right + 7)), b = Math.max(y, Math.min(bottom, rect.bottom + 7));
        const areas = [[left, top, width, y - top], [left, y, x - left, b - y], [r, y, right - r, b - y], [left, b, width, bottom - b]];
        masks.forEach((mask, i) => { const [mx, my, mw, mh] = areas[i]; Object.assign(mask.style, { left: mx + 'px', top: my + 'px', width: Math.max(0, mw) + 'px', height: Math.max(0, mh) + 'px' }); });
        Object.assign(spotlight.style, { left: x + 'px', top: y + 'px', width: Math.max(0, r - x) + 'px', height: Math.max(0, b - y) + 'px' });
        card.style.maxHeight = Math.max(120, height - 24) + 'px';
        card.style.width = Math.min(390, width - 24) + 'px';
        const cw = card.offsetWidth, ch = card.offsetHeight;
        let cx, cy;
        if (right - r > cw + 28) { cx = r + 16; cy = y; }
        else if (x - left > cw + 28) { cx = x - cw - 16; cy = y; }
        else { cx = left + (width - cw) / 2; cy = y - top > ch + 28 ? y - ch - 16 : b + 16; }
        card.style.left = Math.max(left + 12, Math.min(right - cw - 12, cx)) + 'px';
        card.style.top = Math.max(top + 12, Math.min(bottom - ch - 12, cy)) + 'px';
    };
    function schedulePosition() { if (!frame && !stopped) frame = requestAnimationFrame(position); }
    function closeTourMenus() {
        document.getElementById('scp-menu-panel')?.classList.remove('open');
        document.getElementById('scp-menu-trigger')?.classList.remove('active');
    }
    function stop(complete) {
        if (stopped) return;
        stopped = true;
        listeners.abort(); observer.disconnect(); cancelAnimationFrame(frame);
        root.remove(); closeTourMenus();
        if (TUTORIAL_STEPS[index].settings) settingsUI.closeSettingsPanel();
        getSettings().tutorialStatus = complete ? 'completed' : 'skipped';
        saveSettings(); activeTour = null;
        if (complete) document.getElementById('scp-input')?.focus();
        else if (previousFocus?.isConnected) previousFocus.focus();
    }
    async function showStep(value) {
        if (stopped || value < 0 || value >= TUTORIAL_STEPS.length) return;
        if (target) observer.unobserve(target);
        index = value;
        const step = TUTORIAL_STEPS[index];
        closeTourMenus();
        if (step.settings) settingsUI.openSettingsPanel('global');
        else settingsUI.closeSettingsPanel();
        if (step.menu) {
            document.getElementById('scp-menu-panel')?.classList.add('open');
            document.getElementById('scp-menu-trigger')?.classList.add('active');
        }
        target = document.querySelector(step.target);
        if (step.settings) target = target?.closest('.scp-sp-group') || target;
        target?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
        if (target) observer.observe(target);
        title.textContent = step.title; text.textContent = step.text;
        progress.textContent = `둘러보기 · ${index + 1} / ${TUTORIAL_STEPS.length}`;
        back.disabled = index === 0;
        next.textContent = index === TUTORIAL_STEPS.length - 1 ? '시작하기' : '다음';
        [...dots.children].forEach((dot, i) => dot.classList.toggle('active', i === index));
        position();
        next.focus({ preventScroll: true });
    }
    window.addEventListener('resize', schedulePosition, { signal: listeners.signal });
    window.visualViewport?.addEventListener('resize', schedulePosition, { signal: listeners.signal });
    window.visualViewport?.addEventListener('scroll', schedulePosition, { signal: listeners.signal });
    document.addEventListener('scroll', schedulePosition, { capture: true, passive: true, signal: listeners.signal });
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); stop(false); }
    }, { capture: true, signal: listeners.signal });
    root.addEventListener('keydown', event => {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); stop(false); }
        if (event.key === 'Tab') {
            const controls = [skip, back, next].filter(node => !node.disabled);
            if (document.activeElement === (event.shiftKey ? controls[0] : controls.at(-1))) {
                event.preventDefault(); (event.shiftKey ? controls.at(-1) : controls[0]).focus();
            }
        }
    }, { signal: listeners.signal });
    getSettings().tutorialStatus = 'in-progress'; saveSettings();
    activeTour = { stop };
    await showStep(0);
}

export function setupOnboarding() {
    document.querySelectorAll('.scp-start-tutorial').forEach(button => button.addEventListener('click', startTutorial));
    const settings = getSettings(), offer = shouldOfferTutorial(settings);
    if (!settings.tutorialStatus && settings.enabled !== false) {
        settings.tutorialStatus = offer ? 'offered' : 'existing-user'; saveSettings();
    }
    if (!offer) return false;
    setTimeout(() => {
        const view = modal('scp-tutorial-welcome', 'Copilot에 오신 걸 환영해요', { animate: true, onClose: () => {
            if (settings.tutorialStatus === 'offered') { settings.tutorialStatus = 'skipped'; saveSettings(); }
        } });
        view.dialog.classList.add('scp-tutorial-welcome');
        view.body.append(el('h2', '잠깐 둘러볼까요?'), el('p', 'Copilot으로 무엇을 할 수 있는지 여섯 단계로 짧게 알려 드려요. 나중에 설정에서 다시 볼 수도 있어요.'));
        const actions = el('div', null, 'scp-tutorial-welcome-actions');
        actions.append(action('나중에', view.close), action('튜토리얼 시작', () => { view.close(); startTutorial(); }, 'scp-action-btn scp-tutorial-next'));
        view.body.append(actions);
    }, 650);
    return true;
}

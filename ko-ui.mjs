// 화면 문구를 파일별 사전(ko-ui.json)으로 옮깁니다. 원본 소스는 영어로 두어 원본 업데이트와 덜 충돌합니다.
// 사전에 적힌 파일의 문구만 바꾸므로 AI에게 보내는 프롬프트는 영어 그대로입니다.
import { readFileSync } from 'node:fs';
import { parseAst } from 'rollup/parseAst';

const dict = JSON.parse(readFileSync(new URL('./ko-ui.json', import.meta.url), 'utf8'));
// AI에게 전달되는 기록과 문자열 비교는 옮기지 않습니다.
const SKIP_CALL = /(?:^|\.)(?:log\w*History\w*|addHistoryToSwipe|_dbgAdd|includes|startsWith|endsWith|indexOf|querySelector(?:All)?|getElementById|addEventListener|closest|matches)$/;
const own = (map, key) => Object.hasOwn(map, key);

export function translateUI(code, file, used) {
    const map = dict[file];
    if (!map) return code;
    const find = raw => {
        if (own(map, raw)) { used?.add(raw); return map[raw]; }
        const key = raw.trim();
        if (!key || !own(map, key)) return null;
        used?.add(key);
        const start = /^(?:개|건)/.test(map[key]) ? 0 : raw.indexOf(key);
        return raw.slice(0, start) + map[key] + raw.slice(raw.indexOf(key) + key.length);
    };
    const tpl = s => s.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');
    // HTML 조각은 태그 사이의 글과 보이는 속성만 바꿉니다.
    const html = s => s
        .replace(/((?:title|placeholder|aria-label|alt|data-tooltip)=")([^"]+)(?=")/g, (all, a, t) => { const k = find(t); return k === null ? all : a + k; })
        .replace(/(^|>)([^<>]+)(?=<|$)/g, (all, a, t) => { const k = find(t); return k === null ? all : a + k; });
    const edits = (node, list) => {
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node)) { node.forEach(n => edits(n, list)); return; }
        // 수정 결과를 AI에게 알려 주는 기록 함수는 영어로 둡니다.
        if (node.type === 'FunctionDeclaration' && /^log\w*History/.test(node.id?.name || '')) return;
        if (node.type === 'ImportDeclaration' || node.type === 'ImportExpression') return;
        if (node.type === 'CallExpression' && SKIP_CALL.test(code.slice(node.callee.start, node.callee.end))) {
            edits(node.callee, list);
            node.arguments.filter(a => a.type !== 'Literal' && a.type !== 'ConditionalExpression').forEach(a => edits(a, list));
            return;
        }
        if (node.type === 'Property' && !node.computed) { edits(node.value, list); return; }
        if (node.type === 'Literal' && typeof node.value === 'string') {
            const ko = find(node.value) ?? (/<\w/.test(node.value) ? html(node.value) : null);
            if (ko !== null && ko !== node.value) list.push([node.start, node.end, JSON.stringify(ko)]);
            return;
        }
        if (node.type === 'TemplateLiteral') {
            const cooked = node.quasis.map(q => q.value.cooked ?? '');
            const whole = find(cooked.reduce((s, q, i) => s + (i ? '${' + (i - 1) + '}' : '') + q, ''));
            if (whole !== null) {
                const parts = whole.split(/\$\{(\d+)\}/);
                list.push([node.start, node.end, '`' + parts.map((p, i) => i % 2 ? '${' + render(node.expressions[+p]) + '}' : tpl(p)).join('') + '`']);
                return;
            }
            const markup = /<\w/.test(cooked.join(''));
            node.quasis.forEach((q, i) => {
                const ko = markup ? html(cooked[i]) : find(cooked[i]);
                if (ko !== null && ko !== cooked[i]) list.push([q.start, q.end, tpl(ko)]);
            });
            node.expressions.forEach(e => edits(e, list));
            return;
        }
        for (const key in node) if (key !== 'type' && node[key] && typeof node[key] === 'object') edits(node[key], list);
    };
    const splice = (start, end, list) => {
        let out = '', at = start;
        for (const [a, b, text] of list.sort((x, y) => x[0] - y[0])) { out += code.slice(at, a) + text; at = b; }
        return out + code.slice(at, end);
    };
    const render = node => { const list = []; edits(node, list); return splice(node.start, node.end, list); };
    const list = [];
    edits(parseAst(code), list);
    return splice(0, code.length, list);
}

export const dictionary = dict;

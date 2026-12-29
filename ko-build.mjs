import {readFileSync} from 'node:fs';
import {translateUI, dictionary} from './ko-ui.mjs';
const dict = JSON.parse(readFileSync(new URL('./ko.json',import.meta.url)));
function tr(s) {
    const k=s.trim();
    return Object.hasOwn(dict,k) ? s.replace(k,dict[k]) : s;
}
export function markup(html) {
    return html.replace(/(title|placeholder|aria-label)="([^"\n]*)"/g,(_,key,s)=>key+'="'+tr(s)+'"')
        .replace(/(>|\$\{I\.\w+\})([^<>$\x60{}]*)(?=<)/g,(_,start,s)=>start+tr(s))
        .replace(/— macros(?=:|\s)/g,'— 매크로');
}
export default {
    name:'copilot-ko',
    transform(code,id) {
        if (!id.includes('/src/') || !id.endsWith('.js')) return null;
        if (/\/src\/(ui|features)\//.test(id)) code=markup(code);
        const labels=/(\b(?:title|label|message|placeholder|confirmText|cancelText)\s*:\s*|\.(?:textContent|title|placeholder|innerText)\s*=\s*|(?:toastr\.\w+|button|new Error)\(\s*|element\('[a-z0-9]+',\s*)(['"])([^'"\n]+)\2/g;
        code=code.replace(labels,(_,prefix,q,s)=>prefix+q+tr(s)+q);
        if (id.endsWith('ui-prompt-manager.js') || id.endsWith('ui-command-palette.js') || id.endsWith('/src/index.js')) code=code.replace(/'([^'\n]+)'/g,(m,s)=>/^(Make permanent|Make temporary|No Sessions|Copilot: |Session: |AI: |Retry |Create new branch|Detach link|Start fresh after)/.test(s)?"'"+tr(s)+"'":m);
        if (id.endsWith('/src/session.js')) code=code.replace(/'(Session storage [^'\n]+|This branch still [^'\n]+)'/g,(m,s)=>"'"+tr(s)+"'");
        const file=id.replaceAll('\\','/').split('/src/').pop(), used=new Set();
        code=translateUI(code,file,used);
        // 원본이 문구를 바꾸면 사전에서 빠지므로 빌드 기록에 알립니다.
        const missing=Object.keys(dictionary[file]||{}).filter(key=>!used.has(key));
        if (missing.length && this?.warn) this.warn('번역할 문구를 찾지 못함 ('+file+'): '+missing.map(s=>s.slice(0,60)).join(' | '));
        return code;
    }
};

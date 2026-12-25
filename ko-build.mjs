import {readFileSync} from 'node:fs';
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
        return code;
    }
};

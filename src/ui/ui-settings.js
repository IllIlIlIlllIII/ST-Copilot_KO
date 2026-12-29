import { koTerm } from './ui-ko-terms.js';
import { CHANGELOG, THEME_PRESETS, THEME_VAR_DEFS, THEME_CSS_MAP, EXT_DISPLAY, DEFAULT_SYSTEM_PROMPT, DEFAULT_CHAR_EDIT_DIRECTIVE, DEFAULT_LB_MANAGE_PROMPT, DEFAULT_CHAT_EDIT_DIRECTIVE, TOOL_DEFINITIONS, DEFAULT_TOOLS_PROMPT, DEFAULT_MEMORY_PROMPT, I, DEFAULT_QP_ICON, getQPIconLabel, renderQPIcon } from '../constants.js';
import { mountSupporters } from '../features/feature-supporters.js';
import { companionExpressionIcon } from './ui-companion-controls.js';
import { companionArtwork, aboutArtwork } from './ui-artwork.js';
import { state } from '../state.js';
import { DEFAULT_CONTEXT_ACKNOWLEDGEMENT, getSettings, saveSettings, getEffectiveSettings, setSessionOverride, clearAllSessionOverrides, getBindingKey, hasSessionOverrides, saveSessionsToMetadata, getCurrentSession, getSessionOverrides, getChatBucket, initChatBucket, captureChatStorageBinding, isChatStorageBindingCurrent, getSessionActivationToken, isActiveSessionReady } from '../session.js';
import { showCustomDialog, escHtml } from '../utils/util-dom.js';
import { applyCustomTheme, bringWindowToFront } from './ui-window.js';
import { showColorPicker } from '../utils/util-colorpicker.js';
import { _dbgAdd } from '../utils/util-debug.js';
import { DEFAULT_PROMPT_EDITING_INSTRUCTIONS } from '../features/feature-prompt-defaults.js';
import { modal, el, action } from './ui-expansion.js';
import { copyText } from '../utils/util-dom.js';
import { renderDiffSplit } from '../utils/util-diff.js';
import { defaultPromptRevision, markDefaultPromptSeen } from '../features/feature-default-prompt-versions.js';

function _applyDefaultPromptBySuffix(suffix) {
    const map = {
        'reset-prompt': { key: 'systemPrompt', val: DEFAULT_SYSTEM_PROMPT, ids: ['scp-sysprompt', 'scp-sp-sysprompt'], label: 'System prompt', dirty: true, updCtx: true },
        'reset-char-edit-prompt': { key: 'charEditPrompt', val: DEFAULT_CHAR_EDIT_DIRECTIVE.trim(), ids: ['scp-char-edit-prompt', 'scp-sp-char-edit-prompt'], label: 'Char edit prompt', dirty: true, updCtx: true },
        'reset-lb-prompt': { key: 'lorebookManagePrompt', val: DEFAULT_LB_MANAGE_PROMPT, ids: ['scp-lb-manage-prompt', 'scp-sp-lb-manage-prompt'], label: 'Lorebook prompt', dirty: true, updCtx: false },
        'reset-chat-edit-prompt': { key: 'chatEditPrompt', val: DEFAULT_CHAT_EDIT_DIRECTIVE.trim(), ids: ['scp-sp-chat-edit-prompt', 'scp-chat-edit-prompt-st'], label: 'Chat edit prompt', dirty: true, updCtx: true },
        'reset-memory-prompt': { key: 'memoryManagePrompt', val: DEFAULT_MEMORY_PROMPT, ids: ['scp-memory-prompt', 'scp-sp-memory-prompt'], label: 'Memory prompt', dirty: false, updCtx: true },
        'reset-prompt-editing': { key: 'promptProposalGuidance', val: DEFAULT_PROMPT_EDITING_INSTRUCTIONS, ids: ['scp-proposal-guidance', 'scp-sp-proposal-guidance'], label: 'Prompt editing instructions', dirty: true, updCtx: true },
        'tools-reset': { key: 'toolsSystemPrompt', val: DEFAULT_TOOLS_PROMPT, ids: ['scp-sp-tools-prompt'], label: 'Tools prompt', dirty: false, updCtx: false },
    };
    if (suffix === 'reset-context-ack') {
        const text = document.getElementById('scp-sp-context-ack-text');
        if (text) {
            text.value = DEFAULT_CONTEXT_ACKNOWLEDGEMENT;
            text.dispatchEvent(new Event('input', { bubbles: true }));
        } else {
            getSettings().contextAcknowledgementText = DEFAULT_CONTEXT_ACKNOWLEDGEMENT;
            saveSettings();
        }
        toastr.success('Default acknowledgement restored.', EXT_DISPLAY);
        return;
    }
    const cfg = map[suffix];
    if (!cfg) return;
    getSettings()[cfg.key] = '';
    saveSettings();
    if (cfg.dirty) _markDirty('config');
    cfg.ids.forEach(id => { const node = document.getElementById(id); if (node) node.value = cfg.val; });
    if (cfg.updCtx) import('./ui-chat.js').then(m => m.updateMsgCount(getCurrentSession()));
    toastr.success(`${cfg.label} reset to default.`, EXT_DISPLAY);
}

function setupDefaultPromptPreviews() {
    const prompts = [
        ['reset-prompt','System prompt',DEFAULT_SYSTEM_PROMPT],
        ['reset-char-edit-prompt','Character editing',DEFAULT_CHAR_EDIT_DIRECTIVE],
        ['reset-lb-prompt','Lorebook editing',DEFAULT_LB_MANAGE_PROMPT],
        ['reset-chat-edit-prompt','Chat editing',DEFAULT_CHAT_EDIT_DIRECTIVE],
        ['reset-memory-prompt','Memory instructions',DEFAULT_MEMORY_PROMPT],
        ['reset-prompt-editing','Prompt editing instructions',DEFAULT_PROMPT_EDITING_INSTRUCTIONS],
        ['tools-reset','Tool instructions',DEFAULT_TOOLS_PROMPT],
        ['reset-context-ack','Context acknowledgement',DEFAULT_CONTEXT_ACKNOWLEDGEMENT],
    ];
    const settings = getSettings();
    let changed = false;
    for (const [suffix, title, text] of prompts) {
        const result = defaultPromptRevision(settings, suffix, text);
        changed ||= result.changed;
        const { revision } = result;
        const targets = [['scp-' + suffix, 'scp-'], ['scp-sp-' + suffix, 'scp-sp-']];
        if (suffix === 'reset-chat-edit-prompt') targets.push(['scp-reset-chat-edit-prompt-st', 'scp-st-']);
        for (const [resetId] of targets) {
            const reset = document.getElementById(resetId);
            if (!reset || reset.parentElement.querySelector(`[data-preview-for="${resetId}"]`)) continue;
            const preview = action('Preview default', () => {
                const view = modal('scp-default-prompt-preview', 'Default · ' + title, { wide: true, animate: true });
                view.body.append(el('p', 'Compare the previous built-in default with the current one. Your saved prompt is kept until you click Apply default or Reset to Default.', 'scp-x-intro'));
                const diff = el('div', null, 'scp-default-prompt-diff');
                diff.innerHTML = renderDiffSplit(revision.previous, revision.current);
                const headings = diff.querySelectorAll('th');
                if (headings[0]) headings[0].textContent = 'Previous default';
                if (headings[1]) headings[1].textContent = 'Current default';
                const toolbar = el('div', null, 'scp-x-toolbar scp-default-prompt-actions');
                const applyBtn = action('Apply default', async () => {
                    const ok = await showCustomDialog({
                        type: 'confirm',
                        title: 'Apply Default · ' + title,
                        message: 'Replace your current prompt with the current built-in default?',
                    });
                    if (!ok) return;
                    _applyDefaultPromptBySuffix(suffix);
                    view.close();
                });
                toolbar.append(applyBtn, action('Copy default', () => copyText(text)));
                view.body.append(diff, toolbar);
                markDefaultPromptSeen(settings, suffix);
                saveSettings();
                document.querySelectorAll('[data-default-prompt]').forEach(button => {
                    if (button.dataset.defaultPrompt !== suffix) return;
                    button.querySelector('.scp-default-update')?.remove();
                    button.setAttribute('aria-label', 'Preview default · ' + title);
                });
            }, 'scp-action-btn scp-default-prompt-preview');
            preview.prepend(Object.assign(document.createElement('i'), { className: 'fa-regular fa-eye' }));
            preview.dataset.previewFor = resetId;
            preview.dataset.defaultPrompt = suffix;
            preview.setAttribute('aria-label', 'Preview default · ' + title + (!revision.seen ? ' · Updated default available' : ''));
            if (!revision.seen) {
                const badge = el('span', 'Updated', 'scp-default-update');
                badge.title = 'The built-in default changed. View the diff to see what is new.';
                preview.append(badge);
            }
            reset.before(preview);
        }
    }
    if (changed) saveSettings();
}

// ─── Settings Registry ────────────────────────────────────────────────────────
//
// FIELDS:
//   key             — key in the settings object
//   stId            — element id in the ST-drawer (null if none)
//   spId            — element id in the overlay (null if none)
//   type            — 'checkbox' | 'input' | 'textarea' | 'select' | 'slider'
//   toVal           — transforms el.value before saving (optional)
//   fromSetting     — s => val, how to read from settings for display (optional)
//   stValId/spValId — ID of the display span for sliders
//   valFmt          — v => string, formatting for slider values
//   onChange        — (val) => void, side effect after saving
//   updCtx          — update token counter
//   profileKey      — include in configuration profiles

const _SETTINGS_DEF = [
    // ── General ──────────────────────────────────────────────────────────────
    { key: 'enabled', stId: 'scp-enabled', spId: 'scp-sp-enabled', type: 'checkbox',
      onChange: val => {
          const btn = document.getElementById('scp-wand-btn');
          if (btn) btn.style.display = val ? '' : 'none';
          if (!val) import('./ui-window.js').then(m => m.hideWindow());
          import('./ui-window.js').then(m => {
              m.updateIconVisibility(document.getElementById('scp-dock-icon'));
              m.setupHotkey();
          });
      }
    },
    { key: 'hotkeyEnabled',        stId: 'scp-hotkey-enabled',        spId: 'scp-sp-hotkey-enabled',        type: 'checkbox' },
    { key: 'hotkey',               stId: 'scp-hotkey',                spId: 'scp-sp-hotkey',                type: 'input',
      onChange: () => import('./ui-window.js').then(m => m.setupHotkey()) },
    { key: 'commandPaletteHotkeyEnabled', stId: 'scp-palette-hotkey-enabled', spId: 'scp-sp-palette-hotkey-enabled', type: 'checkbox' },
    { key: 'commandPaletteHotkey', stId: 'scp-palette-hotkey', spId: 'scp-sp-palette-hotkey', type: 'input' },
    { key: 'searchHotkeyEnabled',  stId: 'scp-search-hotkey-enabled', spId: 'scp-sp-search-hotkey-enabled', type: 'checkbox',
      onChange: () => import('./ui-chat.js').then(m => m.setupSearchHotkey()) },
    { key: 'searchHotkey',         stId: 'scp-search-hotkey',         spId: 'scp-sp-search-hotkey',         type: 'input',
      onChange: () => import('./ui-chat.js').then(m => m.setupSearchHotkey()) },
    { key: 'floatingIconPersistent', stId: 'scp-icon-persistent', spId: 'scp-sp-icon-persistent', type: 'checkbox',
      onChange: () => import('./ui-window.js').then(m => m.updateIconVisibility(document.getElementById('scp-dock-icon'))) },
    { key: 'wobbleWindow',   stId: 'scp-wobble-window',  spId: 'scp-sp-wobble-window', type: 'checkbox', fromSetting: s => s.wobbleWindow !== false },
    { key: 'performanceMode', stId: 'scp-perf-mode', spId: 'scp-sp-perf-mode', type: 'checkbox',
      onChange: () => import('./ui-window.js').then(m => m.applyCustomTheme(getSettings().customTheme || THEME_PRESETS.default)) },
    { key: 'ghostModeHotkeyEnabled', stId: 'scp-ghost-hotkey-enabled', spId: 'scp-sp-ghost-hotkey-enabled', type: 'checkbox',
      onChange: () => import('./ui-window.js').then(m => m.setupGhostHotkey()) },
    { key: 'ghostModeHotkey', stId: 'scp-ghost-hotkey', spId: 'scp-sp-ghost-hotkey', type: 'input',
      onChange: () => import('./ui-window.js').then(m => m.setupGhostHotkey()) },
    { key: 'changelogAutoShow',    stId: null, spId: 'scp-sp-changelog-auto', type: 'checkbox' },
    { key: 'includeSummaryception', stId: 'scp-include-summaryception', spId: 'scp-sp-include-summaryception', type: 'checkbox', fromSetting: s => s.includeSummaryception !== false },
    { key: 'useAspectEvolutia',    stId: 'scp-use-aspect-evolutia',    spId: 'scp-sp-use-aspect-evolutia',    type: 'checkbox', fromSetting: s => s.useAspectEvolutia !== false },
    { key: 'autoExpandMacros',     stId: 'scp-auto-expand-macros',     spId: 'scp-sp-auto-expand-macros',     type: 'checkbox' },
    { key: 'includeHiddenMessages', stId: 'scp-include-hidden-msgs',   spId: 'scp-sp-include-hidden-msgs',    type: 'checkbox', updCtx: true },
    { key: 'hideRoleplayMessagePins', stId: 'scp-hide-roleplay-pins', spId: 'scp-sp-hide-roleplay-pins', type: 'checkbox' },
    { key: 'stripCreatorNotesHtml', stId: 'scp-strip-creator-notes-html', spId: 'scp-sp-strip-creator-notes-html', type: 'checkbox', updCtx: true },
    { key: 'completionSoundOnlyWhenUnfocused', stId: 'scp-sound-unfocused', spId: 'scp-sp-sound-unfocused',  type: 'checkbox' },

    // ── Sliders ───────────────────────────────────────────────────────────────
    { key: 'opacity', stId: 'scp-opacity-slider', spId: 'scp-sp-opacity-slider', type: 'slider', toVal: Number,
      stValId: 'scp-opacity-val', spValId: 'scp-sp-opacity-val', valFmt: v => `${v}%`,
      onChange: val => { const w = document.getElementById('scp-window'); if (w && !state.ghostModeActive) w.style.opacity = (val / 100).toString(); } },
    { key: 'ghostModeOpacity', stId: 'scp-ghost-opacity', spId: 'scp-sp-ghost-opacity', type: 'slider', toVal: Number,
      stValId: 'scp-ghost-opacity-val', spValId: 'scp-sp-ghost-opacity-val', valFmt: v => `${v}%`,
      onChange: val => { const w = document.getElementById('scp-window'); if (w && state.ghostModeActive) w.style.opacity = (val / 100).toString(); } },

    // ── Connection ────────────────────────────────────────────────────────────
    { key: 'connectionSource',  stId: 'scp-conn-source',  spId: 'scp-sp-conn-source',  type: 'select', profileKey: true, onChange: _applyConnectionSourceVisibility },
    { key: 'connectionProfileId', stId: 'scp-conn-profile', spId: 'scp-sp-conn-profile', type: 'select', profileKey: true },
    { key: 'customUrl',   stId: 'scp-custom-url',   spId: 'scp-sp-custom-url',   type: 'input', profileKey: true },
    { key: 'customKey',   stId: 'scp-custom-key',   spId: 'scp-sp-custom-key',   type: 'input', profileKey: true },
    { key: 'customModel', stId: 'scp-custom-model', spId: 'scp-sp-custom-model', type: 'input', profileKey: true },
    { key: 'thinkingEffort', stId: 'scp-thinking-effort', spId: 'scp-sp-thinking-effort', type: 'select', profileKey: true },
    { key: 'maxTokens',   stId: 'scp-max-tokens',   spId: 'scp-sp-max-tokens',   type: 'input', toVal: Number, profileKey: true },

    // ── Context ───────────────────────────────────────────────────────────────
    { key: 'contextDepth', stId: 'scp-depth-slider', spId: 'scp-sp-depth-slider', type: 'slider', toVal: Number,
      stValId: 'scp-depth-val', spValId: 'scp-sp-depth-val', updCtx: true, profileKey: true },
    { key: 'contextAcknowledgementEnabled', stId: null, spId: 'scp-sp-context-ack-enabled', type: 'checkbox', updCtx: true, profileKey: true,
    },
    { key: 'contextAcknowledgementText', stId: null, spId: 'scp-sp-context-ack-text', type: 'textarea', updCtx: true, profileKey: true,
    },
    { key: 'localHistoryLimit',   stId: 'scp-history-limit',    spId: 'scp-sp-history-limit',    type: 'input',    toVal: Number, updCtx: true, profileKey: true },
    { key: 'includeCharacterCard', stId: 'scp-include-char-card', spId: 'scp-sp-include-char-card', type: 'checkbox',
      fromSetting: s => s.includeCharacterCard !== false, updCtx: true, profileKey: true,
      onChange: () => { _syncCharFieldsMasterUI(); } },
    { key: 'includeUserPersonality', stId: 'scp-include-persona', spId: 'scp-sp-include-persona', type: 'checkbox', updCtx: true, profileKey: true },
    { key: 'includeAlternateSwipes', stId: 'scp-include-alt-swipes', spId: 'scp-sp-include-alt-swipes', type: 'checkbox', updCtx: true, profileKey: true },
    { key: 'applyRegexToContext', stId: 'scp-apply-regex', spId: 'scp-sp-apply-regex', type: 'checkbox', updCtx: true, profileKey: true },
    { key: 'reasoningTrimStrings', stId: 'scp-reasoning-trim', spId: 'scp-sp-reasoning-trim', type: 'textarea', profileKey: true },

    { key: 'includeSystemPrompt', stId: 'scp-import-default', spId: 'scp-sp-import-default', type: 'checkbox', profileKey: true, updCtx: true },
    { key: 'nativePromptProposals', stId: 'scp-native-proposals', spId: 'scp-sp-native-proposals', type: 'checkbox', profileKey: true, updCtx: true },
    { key: 'promptProposalGuidance', stId: 'scp-proposal-guidance', spId: 'scp-sp-proposal-guidance', type: 'textarea', profileKey: true, updCtx: true,
      fromSetting: s => s.promptProposalGuidance || DEFAULT_PROMPT_EDITING_INSTRUCTIONS,
      toVal: v => v.trim() === DEFAULT_PROMPT_EDITING_INSTRUCTIONS.trim() ? '' : v },
    { key: 'requireMemoryApproval', stId: 'scp-memory-approval', spId: 'scp-sp-memory-approval', type: 'checkbox', updCtx: true },

    // ── Prompts ───────────────────────────────────────────────────────────────
    { key: 'systemPrompt', stId: 'scp-sysprompt', spId: 'scp-sp-sysprompt', type: 'textarea', updCtx: true, profileKey: true,
      fromSetting: s => s.systemPrompt || DEFAULT_SYSTEM_PROMPT,
      toVal: v => v.trim() === DEFAULT_SYSTEM_PROMPT.trim() ? '' : v },

    // ── Character Edit ────────────────────────────────────────────────────────
    { key: 'charEditAIEnabled', stId: 'scp-char-edit-enabled', spId: 'scp-sp-char-edit-enabled', type: 'checkbox', updCtx: true, profileKey: true },
    { key: 'charEditPrompt', stId: 'scp-char-edit-prompt', spId: 'scp-sp-char-edit-prompt', type: 'textarea', updCtx: true, profileKey: true,
      fromSetting: s => s.charEditPrompt || DEFAULT_CHAR_EDIT_DIRECTIVE.trim(),
      toVal: v => v.trim() === DEFAULT_CHAR_EDIT_DIRECTIVE.trim() ? '' : v },

    // ── Lorebook ──────────────────────────────────────────────────────────────
    { key: 'lorebookAIManageEnabled', stId: 'scp-lb-ai-enabled-st', spId: 'scp-sp-lb-ai-enabled', type: 'checkbox', profileKey: true },
    { key: 'lorebookAutoKeyword', stId: 'scp-lb-auto-kw-st', spId: 'scp-sp-lb-auto-kw', type: 'checkbox', profileKey: true,
      onChange: () => {
          const s = getSettings();
          import('../features/feature-lorebook-engine.js').then(async m => {
              await m.buildLorebookContextBlock(s);
              import('../features/feature-lorebook-ui.js').then(ui => {
                  ui.updateLBFooterInfo();
                  if (state.lbActiveBook) ui.renderEntryList(state.lbActiveBook, state.lbSearchQuery);
              });
          });
      }
    },
    { key: 'lorebookManagePrompt', stId: 'scp-lb-manage-prompt', spId: 'scp-sp-lb-manage-prompt', type: 'textarea', profileKey: true,
      fromSetting: s => s.lorebookManagePrompt || DEFAULT_LB_MANAGE_PROMPT,
      toVal: v => v.trim() === DEFAULT_LB_MANAGE_PROMPT.trim() ? '' : v },
    { key: 'lorebookSTScanDepth',     stId: 'scp-lb-st-scan-depth',      spId: 'scp-sp-lb-st-scan-depth',      type: 'input', toVal: Number, profileKey: true },
    { key: 'lorebookCopilotScanDepth', stId: 'scp-lb-copilot-scan-depth', spId: 'scp-sp-lb-copilot-scan-depth', type: 'input', toVal: Number, profileKey: true },

    // ── Chat Edit ─────────────────────────────────────────────────────────────
    { key: 'chatEditAIEnabled', stId: 'scp-chat-edit-enabled-st', spId: 'scp-sp-chat-edit-enabled', type: 'checkbox', updCtx: true, profileKey: true },
    { key: 'chatEditPrompt', stId: 'scp-chat-edit-prompt-st', spId: 'scp-sp-chat-edit-prompt', type: 'textarea', updCtx: true, profileKey: true,
      fromSetting: s => s.chatEditPrompt || DEFAULT_CHAT_EDIT_DIRECTIVE.trim(),
      toVal: v => v.trim() === DEFAULT_CHAT_EDIT_DIRECTIVE.trim() ? '' : v },

    // ── Memory ────────────────────────────────────────────────────────────────
    { key: 'memoryEnabled',      stId: 'scp-memory-enabled', spId: 'scp-sp-memory-enabled', type: 'checkbox', updCtx: true },
    { key: 'memoryInject',       stId: 'scp-memory-inject',  spId: 'scp-sp-memory-inject',  type: 'checkbox', updCtx: true },
    { key: 'memoryNotify',       stId: null,                 spId: 'scp-sp-memory-notify',  type: 'checkbox' },
    { key: 'memoryManagePrompt', stId: 'scp-memory-prompt',  spId: 'scp-sp-memory-prompt',  type: 'textarea', updCtx: true,
      fromSetting: s => s.memoryManagePrompt || DEFAULT_MEMORY_PROMPT,
      toVal: v => v.trim() === DEFAULT_MEMORY_PROMPT.trim() ? '' : v },

    // ── Tools ─────────────────────────────────────────────────────────────────
    { key: 'toolsEnabled', stId: 'scp-tools-enabled', spId: 'scp-sp-tools-enabled', type: 'checkbox', updCtx: true },

    // ── Misc ──────────────────────────────────────────────────────────────────
    { key: 'pickerPreviewLines',     stId: 'scp-picker-lines',      spId: 'scp-sp-picker-lines',      type: 'input', toVal: v => parseInt(v) || 1 },
    { key: 'pickerPreviewLastLines', stId: 'scp-picker-last-lines', spId: 'scp-sp-picker-last-lines', type: 'input', toVal: v => parseInt(v) || 0 },
    { key: 'imageAnalysisMode',      stId: 'scp-image-mode',        spId: 'scp-sp-image-mode',        type: 'select' },
];

// charEditFields
const _CE_FIELDS_DEF = [
    { fk: 'creator_notes', stId: 'scp-ce-creator-notes', spId: 'scp-sp-ce-creator-notes' },
    { fk: 'tags',                      stId: 'scp-ce-tags',           spId: 'scp-sp-ce-tags' },
    { fk: 'description',               stId: 'scp-ce-description',    spId: 'scp-sp-ce-description' },
    { fk: 'personality',               stId: 'scp-ce-personality',    spId: 'scp-sp-ce-personality' },
    { fk: 'scenario',                  stId: 'scp-ce-scenario',       spId: 'scp-sp-ce-scenario' },
    { fk: 'first_mes',                 stId: 'scp-ce-first-mes',      spId: 'scp-sp-ce-first-mes' },
    { fk: 'mes_example',               stId: 'scp-ce-mes-example',    spId: 'scp-sp-ce-mes-example' },
    { fk: 'authors_note',              stId: 'scp-ce-authors-note',   spId: 'scp-sp-ce-authors-note' },
    { fk: 'system_prompt',             stId: 'scp-ce-system-prompt',  spId: 'scp-sp-ce-system-prompt' },
    { fk: 'post_history_instructions', stId: 'scp-ce-post-history',   spId: 'scp-sp-ce-post-history' },
    { fk: 'alternate_greetings',       stId: 'scp-ce-alt-greetings',  spId: 'scp-sp-ce-alt-greetings', altGreetingPicker: true },
];

// Acknowledgement overrides stay explicit until the user clears them, even when they match global settings.
const _EXPLICIT_OVERRIDE_KEYS = new Set([
    'contextAcknowledgementEnabled', 'contextAcknowledgementText',
    'systemPrompt', 'charEditPrompt', 'lorebookManagePrompt', 'chatEditPrompt', 'promptProposalGuidance',
]);

// Profile keys
const _PROFILE_KEYS = [
    ..._SETTINGS_DEF.filter(d => d.profileKey).map(d => d.key),
    'includeAuthorsNote', 'stPromptControls'
];

// ─── Configuration Profiles ───────────────────────────────────────────────────

let _profileSnapshot = null;

export function _takeProfileSnapshot() {
    const s = getSettings();
    _profileSnapshot = {};
    for (const k of _PROFILE_KEYS) _profileSnapshot[k] = JSON.stringify(s[k]);
    _profileSnapshot._charEditFields = JSON.stringify(s.charEditFields || {});
}

export function isConfigProfileDirty() {
    if (!_profileSnapshot) return false;
    const s = getSettings();
    for (const k of _PROFILE_KEYS) { if (JSON.stringify(s[k]) !== _profileSnapshot[k]) return true; }
    if (JSON.stringify(s.charEditFields || {}) !== _profileSnapshot._charEditFields) return true;
    return false;
}

export function _markDirty(type) {
    if (type === 'config') state.configDirty = isConfigProfileDirty();
    if (type === 'theme') state.themeDirty = isThemeDirty();
    _updateDirtyDots();
}

export function _clearDirty(type) {
    if (type === 'config') { state.configDirty = false; _takeProfileSnapshot(); }
    if (type === 'theme') state.themeDirty = false;
    _updateDirtyDots();
}

export function _updateDirtyDots() {
    const dot = '<span class="scp-save-dirty-dot"></span>';
    ['scp-profile-save', 'scp-sp-profile-save'].forEach(id => {
        const btn = document.getElementById(id); if (!btn) return;
        btn.querySelectorAll('.scp-save-dirty-dot').forEach(d => d.remove());
        if (state.configDirty) btn.insertAdjacentHTML('beforeend', dot);
    });
    document.querySelectorAll('#scp-theme-save').forEach(btn => {
        btn.querySelectorAll('.scp-save-dirty-dot').forEach(d => d.remove());
        if (state.themeDirty) btn.insertAdjacentHTML('beforeend', dot);
    });
}

export function saveProfile(name) {
    const s = getSettings(); const p = {};
    for (const k of _PROFILE_KEYS) p[k] = k === 'stPromptControls' ? structuredClone(s[k]) : s[k];
    p.charEditFields = JSON.parse(JSON.stringify(s.charEditFields || {}));
    s.profiles[name] = p; s.activeProfile = name; saveSettings();
}

export function loadProfile(name) {
    const s = getSettings(); const p = s.profiles[name]; if (!p) return;
    for (const k of _PROFILE_KEYS) {
        if (k === 'stPromptControls') s[k] = structuredClone(p[k] || {});
        else if (p[k] !== undefined) s[k] = p[k];
    }
    if (p.charEditFields) s.charEditFields = JSON.parse(JSON.stringify(p.charEditFields));
    s.activeProfile = name; saveSettings();
    if (typeof updateSettingsUI === 'function') updateSettingsUI();
    _takeProfileSnapshot(); state.configDirty = false; _updateDirtyDots();
    _pruneMatchingOverrides();
}

export function deleteProfile(name) {
    const s = getSettings(); delete s.profiles[name];
    if (s.activeProfile === name) s.activeProfile = '';
    for (const k in s.profileBindings) { if (s.profileBindings[k] === name) delete s.profileBindings[k]; }
    saveSettings();
}

export function refreshProfilesDropdown() {
    const sel = document.getElementById('scp-profile-select'); if (!sel) return;
    const s = getSettings();
    if (!Object.keys(s.profiles).length) {
        s.profiles['Default'] = { systemPrompt: '', includeSystemPrompt: true, includeAuthorsNote: true, includeCharacterCard: true, includeUserPersonality: true, contextDepth: 15, localHistoryLimit: 50, connectionSource: 'default', connectionProfileId: '', thinkingEffort: 'inherit', maxTokens: 8200, applyRegexToContext: true };
        s.activeProfile = 'Default'; saveSettings();
    }
    sel.innerHTML = ''; let hasActive = false;
    for (const name of Object.keys(s.profiles)) {
        const opt = document.createElement('option'); opt.value = name; opt.textContent = koTerm(name);
        if (name === s.activeProfile) { opt.selected = true; hasActive = true; }
        sel.appendChild(opt);
    }
    if (!hasActive && Object.keys(s.profiles).length > 0) { loadProfile(Object.keys(s.profiles)[0]); sel.value = Object.keys(s.profiles)[0]; }
    updateBindingSection();
}

export function updateBindingSection() {
    const sel = document.getElementById('scp-profile-select');
    const section = document.getElementById('scp-binding-section');
    if (!section) return;
    section.style.display = sel?.value ? '' : 'none'; if (!sel?.value) return;
    const s = getSettings(); const { charId, chatId } = getBindingKey();
    document.getElementById('scp-bind-char')?.classList.toggle('active', s.profileBindings[`char_${charId}`] === sel.value);
    document.getElementById('scp-bind-chat')?.classList.toggle('active', s.profileBindings[`chat_${charId}_${chatId}`] === sel.value);
}

export function autoLoadBoundProfile() {
    const s = getSettings(); const { charId, chatId } = getBindingKey();
    const name = s.profileBindings[`chat_${charId}_${chatId}`] || s.profileBindings[`char_${charId}`];
    if (name && s.profiles[name]) { loadProfile(name); const sel = document.getElementById('scp-profile-select'); if (sel) sel.value = name; }
    else if (name && !s.profiles[name]) _dbgAdd('PROFILE_LOAD_BINDING_MISSING', { name });
}

const _boundProfileDropdowns = new WeakSet();

export async function updateProfilesList() {
    const profSel = document.getElementById('scp-conn-profile'); if (!profSel) return;
    const ctx = SillyTavern.getContext(); const s = getSettings(); let currentVal = s.connectionProfileId || '';
    let service = ctx.ConnectionManagerRequestService, profiles = [];
    try { profiles = service?.getSupportedProfiles?.() ?? ctx.extensionSettings?.connectionManager?.profiles ?? []; }
    catch { service = null; }
    if (service?.handleDropdown && (!currentVal || profiles.some(p => p.id === currentVal))) {
        if (!_boundProfileDropdowns.has(profSel)) {
            service.handleDropdown(profSel);
            _boundProfileDropdowns.add(profSel);
        }
        if (currentVal && Array.from(profSel.options).some(o => o.value === currentVal)) profSel.value = currentVal;
        return;
    }
    profSel.innerHTML = '<option value="">-- Select Profile --</option>';
    if (currentVal && !profiles.some(p => p.id === currentVal)) { const o = document.createElement('option'); o.value = currentVal; o.textContent = 'Unavailable profile · select another'; profSel.append(o); }
    profiles.forEach(p => { const o = document.createElement('option'); o.value = p.id; o.textContent = p.name; profSel.appendChild(o); });
    if (Array.from(profSel.options).some(o => o.value === currentVal)) profSel.value = currentVal;
}

export async function updateSPConnProfileList() {
    const selIds = ['scp-sp-conn-profile'];
    const s = getSettings();
    const ctx = SillyTavern.getContext(); const service = ctx.ConnectionManagerRequestService;
    let profiles = [];
    try { profiles = service?.getSupportedProfiles?.() ?? ctx.extensionSettings?.connectionManager?.profiles ?? []; } catch {}
    selIds.forEach(sid => {
        const sel = document.getElementById(sid); if (!sel) return;
        let targetVal = s.connectionProfileId || '';
        sel.innerHTML = '<option value="">-- Select Profile --</option>';
        if (targetVal && !profiles.some(p => p.id === targetVal)) { const o = document.createElement('option'); o.value = targetVal; o.textContent = 'Unavailable profile · select another'; sel.append(o); }
        profiles.forEach(p => { const o = document.createElement('option'); o.value = p.id; o.textContent = p.name; sel.appendChild(o); });
        if (Array.from(sel.options).some(o => o.value === targetVal)) sel.value = targetVal;
    });
}

export function refreshSPProfilesDropdown() {
    const sel = document.getElementById('scp-sp-profile-select'); if (!sel) return;
    const s = getSettings();
    if (!Object.keys(s.profiles).length) {
        s.profiles['Default'] = { systemPrompt: '', includeSystemPrompt: true, includeAuthorsNote: true, includeCharacterCard: true, includeUserPersonality: true, contextDepth: 15, localHistoryLimit: 50, connectionSource: 'default', connectionProfileId: '', thinkingEffort: 'inherit', maxTokens: 8200, applyRegexToContext: true };
        s.activeProfile = 'Default'; saveSettings();
    }
    sel.innerHTML = '';
    for (const name of Object.keys(s.profiles)) {
        const opt = document.createElement('option'); opt.value = name; opt.textContent = koTerm(name);
        if (name === s.activeProfile) opt.selected = true;
        sel.appendChild(opt);
    }
    updateSPBindingSection();
}

export function updateSPBindingSection() {
    const sel = document.getElementById('scp-sp-profile-select');
    const section = document.getElementById('scp-sp-binding-section');
    if (!section) return;
    section.style.display = sel?.value ? '' : 'none'; if (!sel?.value) return;
    const s = getSettings(); const { charId, chatId } = getBindingKey();
    document.getElementById('scp-sp-bind-char')?.classList.toggle('active', s.profileBindings[`char_${charId}`] === sel.value);
    document.getElementById('scp-sp-bind-chat')?.classList.toggle('active', s.profileBindings[`chat_${charId}_${chatId}`] === sel.value);
}

// ─── Theme Editor ─────────────────────────────────────────────────────────────

const _COLOR_KEYS = new Set(['bg','text','textMuted','accent','accentDim','accentBg','headerBg','toolbarBg','msgUserBg','msgAiBg','inputBg','codeBg','danger','success']);

export function isThemeDirty() {
    const s = getSettings(); const current = s.customTheme || {};
    if (s.activeThemeProfile && s.savedThemes[s.activeThemeProfile]) {
        const saved = s.savedThemes[s.activeThemeProfile];
        return THEME_VAR_DEFS.some(def => (current[def.key] || '') !== (saved[def.key] || ''));
    }
    for (const preset of Object.values(THEME_PRESETS)) {
        if (THEME_VAR_DEFS.every(def => (current[def.key] || '') === (preset[def.key] || ''))) return false;
    }
    return true;
}

let _themeAdvancedOpen = false;

function applyThemePreset(key) {
    const s = getSettings();
    s.customTheme = { ...THEME_PRESETS[key] }; s.activeThemeProfile = '';
    // A see-through window mixes SillyTavern's background into the theme and hurts contrast.
    if (key === 'light' || key === 'native') {
        s.opacity = 100;
        if (!state.ghostModeActive) document.getElementById('scp-window')?.style.setProperty('opacity', '1');
        for (const id of ['scp-opacity-slider', 'scp-sp-opacity-slider']) { const input = document.getElementById(id); if (input) input.value = '100'; }
        for (const id of ['scp-opacity-val', 'scp-sp-opacity-val']) { const label = document.getElementById(id); if (label) label.textContent = '100%'; }
    }
    saveSettings(); _clearDirty('theme'); applyCustomTheme(s.customTheme);
    ['scp-theme-section', 'scp-sp-theme-section'].forEach(id => { const container = document.getElementById(id); if (container) buildThemeEditor(container); });
}

export function buildThemeEditor(containerOverride) {
    const container = containerOverride || document.getElementById('scp-theme-section'); if (!container) return;
    container.innerHTML = '';
    const s = getSettings();
    if (!s.savedThemes || !Object.keys(s.savedThemes).length) {
        s.savedThemes = { 'Default': { ...THEME_PRESETS.default } }; s.activeThemeProfile = 'Default';
        s.customTheme = { ...s.savedThemes['Default'] }; saveSettings();
    }
    // Three everyday choices. Saved themes and single colours stay available under the fold.
    const matches = key => THEME_VAR_DEFS.every(d => (s.customTheme?.[d.key] || '') === (THEME_PRESETS[key][d.key] || ''));
    const modes = [['light', '라이트', '흰색 · 파랑', 'sun'], ['default', '다크', '검정 · 회색', 'moon'], ['native', '실리태번 테마', '지금 테마 따라가기', 'palette']];
    const active = modes.find(([key]) => matches(key))?.[0];
    const picker = document.createElement('div'); picker.className = 'scp-theme-modes'; picker.setAttribute('role', 'radiogroup'); picker.setAttribute('aria-label', '화면 테마');
    for (const [key, name, hint, icon] of modes) {
        const button = document.createElement('button'); button.type = 'button'; button.className = 'scp-theme-mode'; button.dataset.theme = key;
        button.setAttribute('role', 'radio'); button.setAttribute('aria-checked', String(key === active));
        button.innerHTML = `<i class="fa-solid fa-${icon}" aria-hidden="true"></i><b>${name}</b><small>${hint}</small>`;
        button.addEventListener('click', async () => {
            if (key === active) return;
            if (isThemeDirty() && !await showCustomDialog({ type: 'confirm', title: '테마 바꾸기', message: '직접 바꾼 색을 아직 저장하지 않았어요. 저장하지 않고 테마를 바꿀까요?' })) return;
            applyThemePreset(key);
        });
        picker.append(button);
    }
    container.append(picker);
    if (!active) { const note = document.createElement('p'); note.className = 'scp-theme-note'; note.textContent = '지금은 직접 꾸민 테마를 쓰고 있어요. 위에서 고르면 바로 바뀌어요.'; container.append(note); }
    const advanced = document.createElement('details'); advanced.className = 'scp-theme-advanced'; advanced.open = _themeAdvancedOpen;
    advanced.addEventListener('toggle', () => { if (advanced.isConnected) _themeAdvancedOpen = advanced.open; });
    advanced.innerHTML = '<summary>직접 꾸미기 · 다른 색상 테마와 세부 색상</summary>';
    container.append(advanced);
    const profileRow = document.createElement('div'); profileRow.className = 'scp-profile-bar'; profileRow.style.marginBottom = '12px';
    profileRow.innerHTML = `
        <select id="scp-theme-profile-select"></select>
        <button class="scp-profile-icon-btn" id="scp-theme-save" title="지금 색 저장"><i class="fa-solid fa-floppy-disk"></i></button>
        <button class="scp-profile-icon-btn" id="scp-theme-create" title="새 테마 만들기"><i class="fa-solid fa-plus"></i></button>
        <button class="scp-profile-icon-btn" id="scp-theme-duplicate" title="복제"><i class="fa-solid fa-copy"></i></button>
        <button class="scp-profile-icon-btn" id="scp-theme-rename" title="이름 바꾸기"><i class="fa-solid fa-pen"></i></button>
        <button class="scp-profile-icon-btn danger" id="scp-theme-delete" title="삭제"><i class="fa-solid fa-trash"></i></button>
        <button class="scp-profile-icon-btn" id="scp-theme-export" title="파일로 내보내기"><i class="fa-solid fa-file-export"></i></button>
        <button class="scp-profile-icon-btn" id="scp-theme-import" title="파일에서 불러오기"><i class="fa-solid fa-file-import"></i></button>`;
    advanced.appendChild(profileRow);
    const sel = profileRow.querySelector('#scp-theme-profile-select');
    const optGrpDefault = document.createElement('optgroup'); optGrpDefault.label = '기본 테마';
    for (const [key, preset] of Object.entries(THEME_PRESETS)) {
        const opt = document.createElement('option'); opt.value = `__preset__${key}`; opt.textContent = preset.label; optGrpDefault.appendChild(opt);
    }
    sel.appendChild(optGrpDefault);
    const userKeys = Object.keys(s.savedThemes);
    if (userKeys.length) {
        const optGrpCustom = document.createElement('optgroup'); optGrpCustom.label = '내가 저장한 테마';
        for (const name of userKeys) {
            const opt = document.createElement('option'); opt.value = name; opt.textContent = koTerm(name);
            if (name === s.activeThemeProfile) opt.selected = true;
            optGrpCustom.appendChild(opt);
        }
        sel.appendChild(optGrpCustom);
    }
    if (!s.activeThemeProfile || !s.savedThemes[s.activeThemeProfile]) {
        const matchKey = Object.keys(THEME_PRESETS).find(k => THEME_VAR_DEFS.every(d => (s.customTheme?.[d.key] || '') === (THEME_PRESETS[k][d.key] || '')));
        if (matchKey) sel.value = `__preset__${matchKey}`;
    }
    sel.addEventListener('change', async () => {
        const name = sel.value;
        if (isThemeDirty()) {
            const ok = await showCustomDialog({ type: 'confirm', title: '테마 바꾸기', message: '직접 바꾼 색을 아직 저장하지 않았어요. 저장하지 않고 테마를 바꿀까요?' });
            if (!ok) { sel.value = s.activeThemeProfile ? s.activeThemeProfile : sel.value; return; }
        }
        const s2 = getSettings();
        if (name.startsWith('__preset__')) return applyThemePreset(name.replace('__preset__', ''));
        if (s2.savedThemes[name]) {
            s2.customTheme = { ...s2.savedThemes[name] }; s2.activeThemeProfile = name;
        }
        saveSettings(); applyCustomTheme(s2.customTheme); buildThemeEditor(containerOverride);
    });
    profileRow.querySelector('#scp-theme-save').addEventListener('click', async () => {
        const val = sel.value;
        if (val.startsWith('__preset__')) {
            const name = await showCustomDialog({ type: 'prompt', title: '내 테마로 저장', message: '테마 이름을 적어 주세요.', placeholder: '내 테마' });
            if (!name?.trim()) return;
            const s2 = getSettings(); s2.savedThemes[name.trim()] = { ...s2.customTheme }; s2.activeThemeProfile = name.trim(); saveSettings(); buildThemeEditor(containerOverride); toastr.success(`‘${name.trim()}’ 테마를 저장했어요.`, EXT_DISPLAY); _clearDirty('theme');
        } else if (val) {
            const s2 = getSettings(); s2.savedThemes[val] = { ...s2.customTheme }; saveSettings(); toastr.success(`‘${val}’ 테마를 저장했어요.`, EXT_DISPLAY); _clearDirty('theme');
        }
    });
    profileRow.querySelector('#scp-theme-create').addEventListener('click', async () => {
        const name = await showCustomDialog({ type: 'prompt', title: '새 테마', message: '테마 이름을 적어 주세요.', placeholder: '내 테마' });
        if (!name?.trim()) return;
        const s2 = getSettings(); s2.savedThemes[name.trim()] = { ...s2.customTheme }; s2.activeThemeProfile = name.trim(); saveSettings(); buildThemeEditor(containerOverride); toastr.success(`‘${name.trim()}’ 테마를 만들었어요.`, EXT_DISPLAY);
    });
    profileRow.querySelector('#scp-theme-duplicate').addEventListener('click', async () => {
        const val = sel.value; if (!val) return;
        const baseTheme = val.startsWith('__preset__') ? THEME_PRESETS[val.replace('__preset__', '')] : s.savedThemes[val]; if (!baseTheme) return;
        const defaultName = (val.startsWith('__preset__') ? THEME_PRESETS[val.replace('__preset__', '')].label : val) + ' (복사본)';
        const name = await showCustomDialog({ type: 'prompt', title: '테마 복제', message: '복제한 테마의 이름을 적어 주세요.', defaultValue: defaultName });
        if (!name?.trim()) return;
        const s2 = getSettings(); s2.savedThemes[name.trim()] = JSON.parse(JSON.stringify(baseTheme)); s2.activeThemeProfile = name.trim(); s2.customTheme = { ...s2.savedThemes[name.trim()] };
        saveSettings(); applyCustomTheme(s2.customTheme); buildThemeEditor(containerOverride); toastr.success(`‘${name.trim()}’ 테마로 복제했어요.`, EXT_DISPLAY);
    });
    profileRow.querySelector('#scp-theme-rename').addEventListener('click', async () => {
        const val = sel.value; if (!val || val.startsWith('__preset__')) { toastr.info('직접 저장한 테마를 골라 주세요.', EXT_DISPLAY); return; }
        const newName = await showCustomDialog({ type: 'prompt', title: '테마 이름 바꾸기', message: '새 이름을 적어 주세요.', defaultValue: val });
        if (!newName?.trim() || newName.trim() === val) return;
        const s2 = getSettings(); s2.savedThemes[newName.trim()] = s2.savedThemes[val]; delete s2.savedThemes[val]; s2.activeThemeProfile = newName.trim(); saveSettings(); buildThemeEditor(containerOverride); toastr.success('이름을 바꿨어요.', EXT_DISPLAY);
    });
    profileRow.querySelector('#scp-theme-delete').addEventListener('click', async () => {
        const val = sel.value; if (!val || val.startsWith('__preset__')) { toastr.info('직접 저장한 테마를 골라 주세요.', EXT_DISPLAY); return; }
        const ok = await showCustomDialog({ type: 'confirm', title: '테마 삭제', message: `‘${val}’ 테마를 삭제할까요?` }); if (!ok) return;
        const s2 = getSettings(); delete s2.savedThemes[val]; s2.activeThemeProfile = Object.keys(s2.savedThemes)[0] || '';
        s2.customTheme = s2.activeThemeProfile ? { ...s2.savedThemes[s2.activeThemeProfile] } : { ...THEME_PRESETS.default };
        saveSettings(); applyCustomTheme(s2.customTheme); buildThemeEditor(containerOverride); toastr.success('Deleted.', EXT_DISPLAY);
    });
    profileRow.querySelector('#scp-theme-export').addEventListener('click', () => {
        const s2 = getSettings(); const val = sel.value;
        const rawName = val.startsWith('__preset__') ? val.replace('__preset__', '') : (val || 'custom');
        const blob = new Blob([JSON.stringify({ name: rawName, version: 1, theme: s2.customTheme }, null, 2)], { type: 'application/json' });
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `st-copilot-theme-${rawName.replace(/[^a-z0-9]/gi, '_')}.json`; a.click(); URL.revokeObjectURL(a.href);
    });
    profileRow.querySelector('#scp-theme-import').addEventListener('click', () => {
        const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json';
        inp.onchange = async () => {
            const file = inp.files?.[0]; if (!file) return;
            try {
                const data = JSON.parse(await file.text()); const imported = data.theme || data;
                if (typeof imported !== 'object' || Array.isArray(imported)) throw new Error('Invalid format');
                const themeName = (data.name && typeof data.name === 'string') ? data.name : file.name.replace(/\.json$/i, '');
                const s2 = getSettings(); s2.savedThemes[themeName] = { ...THEME_PRESETS.default, ...imported }; s2.activeThemeProfile = themeName; s2.customTheme = { ...s2.savedThemes[themeName] };
                saveSettings(); applyCustomTheme(s2.customTheme); buildThemeEditor(containerOverride); toastr.success(`‘${escHtml(themeName)}’ 테마를 불러왔어요.`, EXT_DISPLAY);
            } catch (e) { toastr.error('테마 파일을 읽을 수 없어요.', EXT_DISPLAY); }
        };
        inp.click();
    });
    const grid = document.createElement('div'); grid.className = 'scp-theme-var-grid';
    const windowEl = document.getElementById('scp-window');
    for (const def of THEME_VAR_DEFS) {
        const item = document.createElement('div'); item.className = 'scp-theme-var-item';
        const label = document.createElement('div'); label.className = 'scp-theme-var-label'; label.textContent = def.label;
        const wrap = document.createElement('div'); wrap.className = 'scp-theme-var-wrap';
        const isColorKey = _COLOR_KEYS.has(def.key); const isFontKey = def.key === 'font' || def.key === 'fontSize';
        const preview = document.createElement('div'); preview.className = 'scp-theme-var-preview';
        let curVal = s.customTheme?.[def.key] ?? '';
        if (def.key === 'fontSize' && /^\d+$/.test(curVal)) curVal += 'px';
        if (isColorKey) { preview.style.background = curVal; preview.style.display = curVal ? '' : 'none'; preview.classList.add('scp-color-clickable'); }
        else { preview.style.display = 'none'; }
        const input = document.createElement('input'); input.type = 'text'; input.className = 'scp-theme-var-input'; input.value = curVal; input.placeholder = def.hint; input.dataset.key = def.key;
        const cssVar = THEME_CSS_MAP[def.key];
        const getDefaultVal = () => {
            const ss = getSettings();
            if (ss.activeThemeProfile && ss.savedThemes?.[ss.activeThemeProfile]) return ss.savedThemes[ss.activeThemeProfile][def.key] ?? '';
            const selEl = container.querySelector('#scp-theme-profile-select'); const selVal = selEl?.value || '';
            if (selVal.startsWith('__preset__')) return (THEME_PRESETS[selVal.replace('__preset__', '')] || THEME_PRESETS.default)[def.key] ?? '';
            return THEME_PRESETS.default[def.key] ?? '';
        };
        const resetBtn = document.createElement('button'); resetBtn.className = 'scp-theme-var-reset'; resetBtn.title = '처음 색으로'; resetBtn.textContent = '↺';
        const updateResetState = val => { resetBtn.disabled = !val || val === getDefaultVal(); };
        updateResetState(curVal);
        let _fontDebounce = null;
        const applyVal = val => {
            const s2 = getSettings(); if (!s2.customTheme) s2.customTheme = {};
            s2.customTheme[def.key] = val; saveSettings(); _markDirty('theme');
            document.querySelectorAll(`input.scp-theme-var-input[data-key="${def.key}"]`).forEach(inp => { if (inp.value !== val) inp.value = val; });
            if (isColorKey) {
                if (cssVar) [windowEl, document.getElementById('scp-lb-overlay'), document.getElementById('scp-diff-modal')].filter(Boolean).forEach(t => t.style.setProperty(cssVar, val));
                preview.style.background = val; preview.style.display = val ? '' : 'none';
            } else if (isFontKey) {
                clearTimeout(_fontDebounce);
                _fontDebounce = setTimeout(() => {
                    let fVal = val.trim(); if (def.key === 'fontSize' && /^\d+$/.test(fVal)) fVal += 'px';
                    const targets = [windowEl, document.getElementById('scp-lb-overlay'), document.getElementById('scp-diff-modal'), document.getElementById('scp-settings-overlay'), document.getElementById('scp-picker-overlay')].filter(Boolean);
                    targets.forEach(t => { if (fVal) { t.style.setProperty(cssVar, fVal); if (def.key === 'fontSize') t.style.fontSize = fVal; } else { t.style.removeProperty(cssVar); if (def.key === 'fontSize') t.style.fontSize = ''; } });
                }, 600);
            } else {
                if (cssVar) [windowEl, document.getElementById('scp-lb-overlay'), document.getElementById('scp-diff-modal')].filter(Boolean).forEach(t => t.style.setProperty(cssVar, val));
            }
            updateResetState(val);
        };
        input.addEventListener('input', () => applyVal(input.value));
        resetBtn.addEventListener('click', () => applyVal(getDefaultVal() || ''));
        if (isColorKey) preview.addEventListener('click', () => showColorPicker(preview, input.value || '#7c6dfa', val => applyVal(val)));
        wrap.appendChild(preview); wrap.appendChild(input); wrap.appendChild(resetBtn);
        item.appendChild(label); item.appendChild(wrap); grid.appendChild(item);
    }
    advanced.appendChild(grid);
}

// ─── Settings Engine ──────────────────────────────────────────────────────────

function _applyConnectionSourceVisibility(val) {
    [['scp-profile-group', 'scp-custom-profile-group'],
     ['scp-sp-global-profile-group', 'scp-sp-custom-profile-group']].forEach(([pId, cId]) => {
        const pEl = document.getElementById(pId); const cEl = document.getElementById(cId);
        if (pEl) pEl.style.display = val === 'profile' ? '' : 'none';
        if (cEl) cEl.style.display = val === 'custom' ? '' : 'none';
    });
    if (val === 'profile') updateSPConnProfileList();
}

function _pruneMatchingOverrides() {
    const s = getSettings(); const bucket = getChatBucket(); let changed = false;

    if (bucket && bucket.sessions) {
        bucket.sessions.forEach(sess => {
            if (!sess.overrides) return;
            for (const key of Object.keys(sess.overrides)) {
                if (_EXPLICIT_OVERRIDE_KEYS.has(key) || key === 'stPromptControls' || key === 'includeSystemPrompt') continue;
                const globalVal = key.startsWith('charField_') ? (s.charEditFields || {})[key.replace('charField_', '')] !== false : s[key];
                const isEqual = typeof globalVal === 'boolean' ? sess.overrides[key] === globalVal : String(sess.overrides[key]) === String(globalVal);
                if (isEqual) { delete sess.overrides[key]; changed = true; }
            }
        });
        if (changed) { saveSessionsToMetadata(); updateSessionOverrideIndicator(); }
    }

    let charChanged = false;
    if (s.charMgrFieldOverrides) {
        for (const charId of Object.keys(s.charMgrFieldOverrides)) {
            const ovs = s.charMgrFieldOverrides[charId];
            for (const key of Object.keys(ovs)) {
                const globalVal = (s.charEditFields || {})[key] !== false;
                if (ovs[key] === globalVal) {
                    delete ovs[key];
                    charChanged = true;
                }
            }
            if (Object.keys(ovs).length === 0) {
                delete s.charMgrFieldOverrides[charId];
            }
        }
    }
    if (charChanged) saveSettings();

    document.querySelectorAll('.scp-char-ov-row').forEach(row => {
        if (typeof row._refreshOverride === 'function') row._refreshOverride();
    });
}

function _readFromSettings(def) {
    const s = getSettings();
    return def.fromSetting ? def.fromSetting(s) : s[def.key];
}

function _writeToEl(el, def, val) {
    if (!el) return;
    if (def.type === 'checkbox') el.checked = !!val;
    else el.value = val ?? '';
}

const _inputSaveTimers = new Map();

function _bindSetting(def) {
    const stEl = def.stId ? document.getElementById(def.stId) : null;
    const spEl = def.spId ? document.getElementById(def.spId) : null;
    if (!stEl && !spEl) return;

    const commitSave = () => saveSettings();
    const scheduleSave = () => {
        clearTimeout(_inputSaveTimers.get(def.key));
        _inputSaveTimers.set(def.key, setTimeout(() => {
            _inputSaveTimers.delete(def.key);
            saveSettings();
        }, 250));
    };

    const apply = (raw, { debounceSave = false } = {}) => {
        const val = def.toVal ? def.toVal(raw) : raw;
        getSettings()[def.key] = val;
        if (debounceSave) scheduleSave(); else commitSave();
        _markDirty('config'); _pruneMatchingOverrides();
        if (def.onChange) def.onChange(val, getSettings());
        if (def.updCtx) import('./ui-chat.js').then(m => m.updateMsgCount(getCurrentSession()));
        if (['includeSystemPrompt','nativePromptProposals','promptProposalGuidance'].includes(def.key)) import('./ui-prompt-manager.js').then(m => m.refreshPromptManager());
    };

    if (def.type === 'slider') {
        const setDisplayVal = (valId, v) => { const el = document.getElementById(valId); if (el) el.textContent = def.valFmt ? def.valFmt(v) : String(v); };
        stEl?.addEventListener('input', () => setDisplayVal(def.stValId, stEl.value));
        spEl?.addEventListener('input', () => setDisplayVal(def.spValId, spEl.value));
        stEl?.addEventListener('change', () => {
            const v = def.toVal ? def.toVal(stEl.value) : stEl.value;
            _writeToEl(spEl, def, v); setDisplayVal(def.stValId, v); setDisplayVal(def.spValId, v); apply(stEl.value);
        });
        spEl?.addEventListener('change', () => {
            const v = def.toVal ? def.toVal(spEl.value) : spEl.value;
            _writeToEl(stEl, def, v); setDisplayVal(def.stValId, v); setDisplayVal(def.spValId, v); apply(spEl.value);
        });
    } else {
        const isText = def.type === 'input' || def.type === 'textarea';
        const ev = isText ? 'input' : 'change';
        stEl?.addEventListener(ev, () => { const raw = def.type === 'checkbox' ? stEl.checked : stEl.value; _writeToEl(spEl, def, raw); apply(raw, { debounceSave: def.type === 'input' }); });
        spEl?.addEventListener(ev, () => { const raw = def.type === 'checkbox' ? spEl.checked : spEl.value; _writeToEl(stEl, def, raw); apply(raw, { debounceSave: def.type === 'input' }); });
    }
}

function _bindCeField(ceDef) {
    const stEl = document.getElementById(ceDef.stId);
    const spEl = document.getElementById(ceDef.spId);
    const apply = val => {
        const s = getSettings(); if (!s.charEditFields) s.charEditFields = {};
        s.charEditFields[ceDef.fk] = val; saveSettings(); _markDirty('config'); _pruneMatchingOverrides();
        import('./ui-chat.js').then(m => m.updateMsgCount(getCurrentSession()));
        if (ceDef.altGreetingPicker) {
            ['scp-ce-alt-greetings-picker', 'scp-sp-ce-alt-greetings-picker'].forEach(id => { const el = document.getElementById(id); if (el) el.style.display = val ? '' : 'none'; });
            import('../features/feature-character-ui.js').then(m => m.refreshAltGreetingsPickers());
        }
    };
    stEl?.addEventListener('change', () => { if (spEl) spEl.checked = stEl.checked; apply(stEl.checked); });
    spEl?.addEventListener('change', () => { if (stEl) stEl.checked = spEl.checked; apply(spEl.checked); });
}

function _syncCharFieldsMasterUI() {
    const globalEnabled = getSettings().includeCharacterCard !== false;
    for (const id of ['scp-ce-fields-list', 'scp-sp-ce-fields-list']) {
        const container = document.getElementById(id);
        if (!container) continue;
        container.classList.toggle('scp-ce-fields-disabled', !globalEnabled);
        container.querySelectorAll('input, button, select').forEach(node => { node.disabled = !globalEnabled; });
    }
}

function _bindAllSettings() {
    _SETTINGS_DEF.forEach(_bindSetting);
    _CE_FIELDS_DEF.forEach(_bindCeField);
}

// ─── UI Sync ──────────────────────────────────────────────────────────────────

export function syncOverlayUI(key, val) {
    const def = _SETTINGS_DEF.find(d => d.key === key);
    if (def?.spId) {
        _writeToEl(document.getElementById(def.spId), def, val);
        if (def.type === 'slider' && def.spValId) { const el = document.getElementById(def.spValId); if (el) el.textContent = def.valFmt ? def.valFmt(val) : String(val ?? ''); }
    }
    if (key === 'forceStreaming') {
        const sv = val === true ? 'on' : (val === false ? 'auto' : (val || 'auto'));
        document.querySelectorAll('.scp-stream-btn').forEach(b => b.classList.toggle('active', b.dataset.stream === sv));
        return;
    }
    if (key === 'connectionSource') { _applyConnectionSourceVisibility(val); return; }
    if (key === 'contextDepth') { const dv = document.getElementById('scp-sp-depth-val'); if (dv) dv.textContent = val ?? 15; }
}

export function updateSettingsUI() {
    const s = getSettings();
    for (const def of _SETTINGS_DEF) {
        const val = _readFromSettings(def);
        if (def.stId) _writeToEl(document.getElementById(def.stId), def, val);
        if (def.spId) _writeToEl(document.getElementById(def.spId), def, val);
        if (def.type === 'slider') {
            const fmt = def.valFmt ? def.valFmt(val) : String(val ?? '');
            [def.stValId, def.spValId].forEach(id => { if (!id) return; const el = document.getElementById(id); if (el) el.textContent = fmt; });
        }
    }
    for (const ceDef of _CE_FIELDS_DEF) {
        const val = (s.charEditFields || {})[ceDef.fk] !== false;
        if (ceDef.stId) { const el = document.getElementById(ceDef.stId); if (el) el.checked = val; }
        if (ceDef.spId) { const el = document.getElementById(ceDef.spId); if (el) el.checked = val; }
    }
    const fsVal = s.forceStreaming === true ? 'on' : (s.forceStreaming === false ? 'auto' : (s.forceStreaming || 'auto'));
    document.querySelectorAll('#scp-st-stream-auto, #scp-st-stream-on, #scp-st-stream-off').forEach(b => {
        const active = b.dataset.stream === fsVal; b.classList.toggle('active', active);
        b.style.color = active ? 'var(--SmartThemeQuoteColor,#a99bfb)' : ''; b.style.borderColor = active ? 'rgba(124,109,250,0.5)' : ''; b.style.background = active ? 'rgba(124,109,250,0.12)' : '';
    });
    _applyConnectionSourceVisibility(s.connectionSource ?? 'default');
    const agPicker = document.getElementById('scp-ce-alt-greetings-picker');
    if (agPicker) agPicker.style.display = s.charEditFields?.alternate_greetings ? '' : 'none';
    _syncCharFieldsMasterUI();
    refreshProfilesDropdown(); buildThemeEditor();
    import('./ui-window.js').then(m => m._setupBgUpload('scp-bg-upload-btn', 'scp-bg-url', () => _syncBgToOverlay()));
    import('./ui-widgets.js').then(m => m.buildSoundSettingsUI(document.getElementById('scp-sound-settings')));
    import('../features/feature-character-ui.js').then(m => m.refreshAltGreetingsPickers());
}

export function syncSPFromSettings() {
    const s = getSettings();
    import('./ui-chat.js').then(m => { if (m.updateDepthSlidersMax) m.updateDepthSlidersMax(); });

    for (const def of _SETTINGS_DEF) {
        if (!def.spId) continue;
        const val = _readFromSettings(def);
        _writeToEl(document.getElementById(def.spId), def, val);
        if (def.type === 'slider' && def.spValId) { const el = document.getElementById(def.spValId); if (el) el.textContent = def.valFmt ? def.valFmt(val) : String(val ?? ''); }
    }
    for (const ceDef of _CE_FIELDS_DEF) {
        const val = (s.charEditFields || {})[ceDef.fk] !== false;
        const el = document.getElementById(ceDef.spId); if (el) el.checked = val;
    }

    const streamVal = s.forceStreaming === true ? 'on' : (s.forceStreaming === false ? 'auto' : (s.forceStreaming || 'auto'));
    document.querySelectorAll('.scp-stream-btn').forEach(b => { b.classList.toggle('active', b.dataset.stream === streamVal); b.style.color = ''; b.style.borderColor = ''; b.style.background = ''; });
    _applyConnectionSourceVisibility(s.connectionSource ?? 'default');
    refreshSPProfilesDropdown(); updateSPConnProfileList();

    buildThemeEditor(document.getElementById('scp-sp-theme-section'));
    buildBackgroundSettingsUI(document.getElementById('scp-sp-bg-settings'));
    import('./ui-window.js').then(m => m._setupBgUpload('scp-sp-bg-upload-btn', 'scp-sp-bg-url', () => _syncBgToOverlay()));
    import('../features/feature-memory.js').then(m => m.updateMemoryDot());
}

// The per-chat settings tab is gone. Overrides saved by older versions still win over the defaults,
// so they are listed on the settings page until the user clears them.
const _OVERRIDE_LABELS = {
    connectionSource: '연결 방식', connectionProfileId: '연결 프로필', customUrl: 'API 주소', customKey: 'API 키', customModel: '모델명',
    thinkingEffort: 'AI가 고민하는 정도', maxTokens: '답변 최대 길이', forceStreaming: '작성 중 보여 주기', contextDepth: '보낼 최근 채팅 수',
    localHistoryLimit: '대화 기록 제한', reasoningTrimStrings: '추론 문구 제거', includeCharacterCard: '캐릭터 정보 보내기',
    includeUserPersonality: '페르소나 보내기', includeAlternateSwipes: '다른 답변 후보 포함', applyRegexToContext: '정규식 적용',
    contextAcknowledgementEnabled: '컨텍스트 확인 문구 전송', contextAcknowledgementText: '컨텍스트 확인 문구',
    systemPrompt: 'AI의 기본 말투와 역할', charEditAIEnabled: '캐릭터 편집 허용', charEditPrompt: '캐릭터 편집 규칙',
    lorebookAIManageEnabled: '로어북 편집 허용', lorebookManagePrompt: '로어북 편집 규칙', lorebookAutoKeyword: '키워드 자동 감지',
    chatEditAIEnabled: '채팅 편집 허용', chatEditPrompt: '채팅 편집 규칙', includeSystemPrompt: '프리셋 프롬프트 포함',
    nativePromptProposals: '프리셋 수정 허용', promptProposalGuidance: '프리셋 편집 규칙', altGreetingIndices: '보낼 대체 첫 메시지',
};

/** Prompt Manager owns stPromptControls and has its own switches, so it is not a leftover. */
function _leftoverOverrideKeys() {
    return Object.keys(getSessionOverrides()).filter(key => key !== 'stPromptControls');
}

export function updateSessionOverrideIndicator() {
    const keys = _leftoverOverrideKeys(), has = keys.length > 0;
    const gearDot = document.getElementById('scp-gear-ov-dot'); if (gearDot) gearDot.style.display = has ? '' : 'none';
    document.getElementById('scp-ext-settings-btn')?.classList.toggle('scp-has-overrides', has);
    const notice = document.getElementById('scp-sp-override-notice'); if (notice) notice.hidden = !has;
    const list = document.getElementById('scp-sp-override-list');
    if (list) list.textContent = [...new Set(keys.map(key => key.startsWith('charField_') ? '보낼 캐릭터 항목' : _OVERRIDE_LABELS[key] || key))].join(', ');
    const hasDepthOv = keys.includes('contextDepth');
    document.getElementById('scp-depth-slider')?.classList.toggle('scp-slider-overridden', hasDepthOv);
    document.getElementById('scp-depth-val')?.classList.toggle('scp-depth-val-overridden', hasDepthOv);
}

// ─── Panel Open/Close ─────────────────────────────────────────────────────────

export function openSettingsPanel(tab = 'global') {
    const overlay = document.getElementById('scp-settings-overlay'); if (!overlay) return;
    import('./ui-window.js').then(m => m.applyCustomTheme(getSettings().customTheme || THEME_PRESETS.default));
    syncSPFromSettings(); buildThemeEditor(document.getElementById('scp-sp-theme-section')); _updateDirtyDots();
    import('./ui-widgets.js').then(mod => {
        mod.buildSoundSettingsUI(document.getElementById('scp-sp-sound-settings'));
        buildQPSettingsUI(document.getElementById('scp-sp-qp-container'));
        mod.buildQPSetManager(document.getElementById('scp-sp-qp-set-manager'), () => buildQPSettingsUI(document.getElementById('scp-sp-qp-container')));
        const mkPresetMgr = (containerId, getTextId, dictKey) => mod.buildPromptPresetManager(
            document.getElementById(containerId),
            () => document.getElementById(getTextId)?.value || '',
            text => { const ta = document.getElementById(getTextId); if (ta) { ta.value = text; ta.dispatchEvent(new Event('input', { bubbles: true })); } },
            dictKey
        );
        mkPresetMgr('scp-sp-prompt-preset-manager',      'scp-sp-sysprompt', undefined);
        mkPresetMgr('scp-sp-char-preset-manager', 'scp-sp-char-edit-prompt', 'charEditPromptPresets');
        mkPresetMgr('scp-sp-lb-preset-manager', 'scp-sp-lb-manage-prompt', 'lbEditPromptPresets');
        mkPresetMgr('scp-sp-chat-preset-manager', 'scp-sp-chat-edit-prompt', 'chatEditPromptPresets');
        mkPresetMgr('scp-sp-prompt-edit-preset-manager', 'scp-sp-proposal-guidance', 'promptEditPromptPresets');
    }).catch(() => {});
    import('../features/feature-character-ui.js').then(m => m.refreshAltGreetingsPickers());
    overlay.style.display = 'flex'; updateSessionOverrideIndicator();
    bringWindowToFront(overlay);
    import('../features/feature-memory.js').then(m => m.updateMemoryDot());
    selectSettingsTab(tab);
}

let _activeSettingsTab = 'global';
let _searchLazyInitPromise = null;

const _TAB_LABELS = {
    global: '기본 설정', prompts: '빠른 프롬프트', memory: '기억', tools: 'AI 도구', stats: '사용 통계', about: '정보',
};

const _ABOUT_WAIFU_POSES = [
    { file: 'waifu_present.png', label: 'Presenting' },
    { file: 'waifu_wave.png', label: 'Greeting' },
    { file: 'waifu_confident.png', label: 'Confident' },
    { file: 'waifu_think.png', label: 'Thoughtful' },
    { file: 'waifu_thumbs.png', label: 'Encouraging' },
    { file: 'waifu_excited.png', label: 'Delighted' },
];
let _aboutPoseIndex = _ABOUT_WAIFU_POSES.findIndex(pose => pose.file === 'waifu_excited.png');
let _aboutHydrated = false;

function _hydrateAboutTab() {
    const pane = document.getElementById('scp-sp-pane-about');
    if (!pane) return;
    mountSupporters(document.getElementById('scp-about-supporters'));
    const extVersion = CHANGELOG[0]?.version;
    const verEl = document.getElementById('scp-about-version');
    if (verEl && extVersion && extVersion !== '?') {
        verEl.textContent = extVersion.startsWith('v') ? extVersion : `v${extVersion}`;
    }
    const artBg = document.getElementById('scp-about-art-bg');
    if (artBg && !artBg.dataset.loaded) {
        artBg.style.backgroundImage = `url("${aboutArtwork.backdrop}")`;
        artBg.dataset.loaded = '1';
    }
    const supportWaifu = document.getElementById('scp-about-support-waifu');
    if (supportWaifu && !supportWaifu.dataset.loaded) {
        supportWaifu.src = companionArtwork.wave;
        supportWaifu.dataset.loaded = '1';
    }
    const applyPose = (idx, animate = false) => {
        const pose = _ABOUT_WAIFU_POSES[idx % _ABOUT_WAIFU_POSES.length];
        const img = document.getElementById('scp-about-waifu-img');
        const lbl = document.getElementById('scp-about-pose-label');
        if (lbl) lbl.textContent = pose.label;
        const poseButton = document.getElementById('scp-about-pose-btn');
        if (poseButton) { poseButton.title = 'Change expression · ' + pose.label; poseButton.setAttribute('aria-label', poseButton.title); }
        const poseIcon = document.getElementById('scp-about-pose-icon');
        if (poseIcon) poseIcon.innerHTML = companionExpressionIcon(pose.file.replace('waifu_', '').replace('.png', ''));
        if (!img) return;
        const nextSrc = companionArtwork[pose.file.replace('waifu_', '').replace('.png', '')];
        if (!animate || !img.getAttribute('src')) {
            img.src = nextSrc;
            return;
        }
        img.classList.add('is-switching');
        setTimeout(() => {
            img.src = nextSrc;
            const done = () => img.classList.remove('is-switching');
            if (img.complete) requestAnimationFrame(done);
            else img.addEventListener('load', done, { once: true });
        }, 180);
    };
    applyPose(_aboutPoseIndex, false);
    if (!_aboutHydrated) {
        _aboutHydrated = true;
        document.getElementById('scp-about-pose-btn')?.addEventListener('click', () => {
            _aboutPoseIndex = (_aboutPoseIndex + 1) % _ABOUT_WAIFU_POSES.length;
            applyPose(_aboutPoseIndex, true);
        });
        document.getElementById('scp-about-changelog-btn')?.addEventListener('click', () => {
            closeSettingsPanel();
            import('./ui-widgets.js').then(m => m.openChangelog?.());
        });
    }
}

function _clearSearchHighlights(root) {
    for (const mark of root.querySelectorAll('mark.scp-sp-hl')) {
        const parent = mark.parentNode;
        if (!parent) continue;
        parent.replaceChild(document.createTextNode(mark.textContent || ''), mark);
        parent.normalize();
    }
}

function _highlightMatches(el, tokens) {
    if (!el || !tokens.length) return;
    const escaped = tokens.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).filter(Boolean);
    if (!escaped.length) return;
    const re = new RegExp('(' + escaped.join('|') + ')', 'gi');
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
    const textNodes = [];
    let node;
    while ((node = walker.nextNode())) {
        if (!node.nodeValue || !node.nodeValue.trim()) continue;
        const tag = node.parentElement?.tagName;
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEXTAREA' || tag === 'OPTION' || tag === 'MARK') continue;
        if (node.parentElement?.classList?.contains('scp-sp-search-tab-badge')) continue;
        if (re.test(node.nodeValue)) {
            re.lastIndex = 0;
            textNodes.push(node);
        }
    }
    for (const textNode of textNodes) {
        const text = textNode.nodeValue;
        const frag = document.createDocumentFragment();
        let last = 0;
        re.lastIndex = 0;
        let m;
        while ((m = re.exec(text)) !== null) {
            if (m.index > last) frag.appendChild(document.createTextNode(text.slice(last, m.index)));
            const mark = document.createElement('mark');
            mark.className = 'scp-sp-hl';
            mark.textContent = m[0];
            frag.appendChild(mark);
            last = m.index + m[0].length;
        }
        if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
        textNode.parentNode?.replaceChild(frag, textNode);
    }
}

function _itemSearchHaystack(el) {
    let text = el.textContent || '';
    if (el.title) text += ' ' + el.title;
    for (const ctrl of el.querySelectorAll('input, textarea, select, button')) {
        if (ctrl.placeholder) text += ' ' + ctrl.placeholder;
        if (ctrl.title) text += ' ' + ctrl.title;
        if (ctrl.getAttribute('aria-label')) text += ' ' + ctrl.getAttribute('aria-label');
    }
    return text.toLocaleLowerCase();
}

function _applySettingsSearch(query) {
    const overlay = document.getElementById('scp-settings-overlay');
    if (!overlay) return;
    const body = overlay.querySelector('.scp-sp-body');
    const clearBtn = document.getElementById('scp-sp-search-clear');
    const rawQ = (query || '').trim();
    const tokens = rawQ.toLocaleLowerCase().split(/\s+/).filter(Boolean);
    if (clearBtn) clearBtn.hidden = !rawQ;

    body?.querySelector('.scp-sp-search-banner')?.remove();
    body?.querySelector('.scp-sp-search-empty')?.remove();
    overlay.querySelectorAll('.scp-sp-search-tab-badge').forEach(b => b.remove());
    overlay.querySelectorAll('.scp-sp-search-hidden').forEach(el => el.classList.remove('scp-sp-search-hidden'));
    if (body) _clearSearchHighlights(body);
    overlay.classList.toggle('scp-sp-searching', tokens.length > 0);

    const panes = [...overlay.querySelectorAll('.scp-sp-tab-pane')];
    if (!tokens.length) {
        for (const pane of panes) {
            pane.style.display = pane.id === `scp-sp-pane-${_activeSettingsTab}` ? '' : 'none';
        }
        return;
    }

    if (!_searchLazyInitPromise) {
        _searchLazyInitPromise = Promise.all([
            import('../features/feature-memory.js').then(m => m.setupMemorySettingsUI?.()).catch(() => {}),
            import('../features/feature-tools-ui.js').then(m => m.setupToolsSettingsUI?.()).catch(() => {}),
        ]).then(() => {
            const currentVal = document.getElementById('scp-sp-search')?.value || '';
            if (currentVal.trim()) _applySettingsSearch(currentVal);
        });
    }

    const matchesAll = (hay) => tokens.every(t => hay.includes(t));
    let matchedItems = 0;
    let matchedTabs = 0;

    for (const pane of panes) {
        const tabKey = pane.id.replace('scp-sp-pane-', '');
        const tabLabel = _TAB_LABELS[tabKey] || tabKey;
        const tabLabelLower = tabLabel.toLocaleLowerCase();
        const groups = [...pane.querySelectorAll(':scope > .scp-sp-group')];
        if (!groups.length) {
            const hit = matchesAll((pane.textContent || '').toLocaleLowerCase() + ' ' + tabLabelLower);
            pane.style.display = hit ? '' : 'none';
            if (hit) {
                matchedTabs++;
                matchedItems++;
                _highlightMatches(pane, tokens);
            }
            continue;
        }

        let paneHasMatch = false;
        for (const group of groups) {
            const titleEl = group.querySelector(':scope > .scp-sp-group-title');
            const titleText = (titleEl?.textContent || '').toLocaleLowerCase();
            const groupHay = tabLabelLower + ' ' + titleText;
            const titleMatched = matchesAll(groupHay);

            const children = [...group.children].filter(ch => ch !== titleEl);
            let groupHasItemMatch = false;

            if (titleMatched) {
                groupHasItemMatch = true;
                matchedItems += Math.max(1, children.length);
            } else {
                for (const child of children) {
                    const childHay = groupHay + ' ' + _itemSearchHaystack(child);
                    if (matchesAll(childHay)) {
                        groupHasItemMatch = true;
                        matchedItems++;
                        const subChecks = [...child.querySelectorAll(':scope > .scp-sp-check')];
                        if (subChecks.length > 2) {
                            const childLabel = (child.querySelector(':scope > .scp-sp-label')?.textContent || '').toLocaleLowerCase();
                            if (!matchesAll(groupHay + ' ' + childLabel)) {
                                for (const sub of subChecks) {
                                    if (!matchesAll(groupHay + ' ' + childLabel + ' ' + _itemSearchHaystack(sub))) {
                                        sub.classList.add('scp-sp-search-hidden');
                                    }
                                }
                            }
                        }
                    } else {
                        child.classList.add('scp-sp-search-hidden');
                    }
                }
            }

            if (groupHasItemMatch) {
                paneHasMatch = true;
                if (titleEl) {
                    const badge = document.createElement('span');
                    badge.className = 'scp-sp-search-tab-badge';
                    badge.textContent = tabLabel;
                    titleEl.appendChild(badge);
                }
                _highlightMatches(group, tokens);
            } else {
                group.classList.add('scp-sp-search-hidden');
            }
        }

        pane.style.display = paneHasMatch ? '' : 'none';
        if (paneHasMatch) matchedTabs++;
    }

    if (body) {
        if (matchedTabs > 0) {
            const banner = document.createElement('div');
            banner.className = 'scp-sp-search-banner';
            banner.innerHTML = `<span>설정 <strong>${matchedItems}</strong>개를 찾았어요</span>`;
            const resetBtn = document.createElement('button');
            resetBtn.type = 'button';
            resetBtn.className = 'scp-sp-search-banner-clear';
            resetBtn.textContent = '검색 지우기';
            resetBtn.addEventListener('click', () => {
                const inp = document.getElementById('scp-sp-search');
                if (inp) { inp.value = ''; inp.focus(); }
                _applySettingsSearch('');
            });
            banner.appendChild(resetBtn);
            body.prepend(banner);
            body.scrollTop = 0;
        } else {
            const empty = document.createElement('div');
            empty.className = 'scp-sp-search-empty';
            empty.textContent = `‘${rawQ}’에 맞는 설정이 없어요. 테마, 로어북, 단축키, 기억처럼 짧은 낱말로 찾아보세요.`;
            body.prepend(empty);
        }
    }
}

export function selectSettingsTab(pane) {
    const overlay = document.getElementById('scp-settings-overlay');
    if (!overlay) return;
    if (!document.getElementById(`scp-sp-pane-${pane}`)) pane = 'global';
    _activeSettingsTab = pane;
    const searchInput = document.getElementById('scp-sp-search');
    if (searchInput && searchInput.value) {
        searchInput.value = '';
        _applySettingsSearch('');
    }
    overlay.querySelectorAll('.scp-sp-tab').forEach(t => {
        const isActive = t.dataset.sptab === pane;
        t.classList.toggle('active', isActive);
        t.setAttribute('aria-selected', String(isActive));
        if (isActive && typeof t.scrollIntoView === 'function') {
            t.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' });
        }
    });
    overlay.querySelectorAll('.scp-sp-tab-pane').forEach(p => { p.style.display = p.id === `scp-sp-pane-${pane}` ? '' : 'none'; });
    if (pane === 'stats') import('../features/feature-stats.js').then(m => { const c = document.getElementById('scp-sp-stats-container'); if (c) m.renderStatsPane(c); });
    if (pane === 'memory') return import('../features/feature-memory.js').then(m => m.setupMemorySettingsUI());
    if (pane === 'tools') return import('../features/feature-tools-ui.js').then(m => m.setupToolsSettingsUI());
    if (pane === 'about') _hydrateAboutTab();

}

export function closeSettingsPanel() {
    const overlay = document.getElementById('scp-settings-overlay'); if (overlay) overlay.style.display = 'none';
    import('./ui-widgets.js').then(m => m.closeQPIconPicker());
}

// ─── Background Sync Helper ───────────────────────────────────────────────────

export function _syncBgToOverlay() {
    const s = getSettings(); const bgId = s.windowBg || 'none';
    ['scp-sp-bg-type', 'scp-bg-type'].forEach(id => { const el = document.getElementById(id); if (el) el.value = bgId; });
    const dim = s.windowBgDim ?? 50;
    ['scp-sp-bg-dim', 'scp-bg-dim'].forEach(id => { const el = document.getElementById(id); if (el) el.value = dim; });
    ['scp-sp-bg-dim-val', 'scp-bg-dim-val'].forEach(id => { const el = document.getElementById(id); if (el) el.textContent = `${dim}%`; });
}

// ─── Main Setup Functions ─────────────────────────────────────────────────────

export async function clearCurrentChatSessions(source, confirm = showCustomDialog) {
    const binding = captureChatStorageBinding();
    const ok = await confirm({ type: 'confirm', title: 'Clear All Sessions', message: 'Delete all Copilot sessions in this chat? This cannot be undone.', delayConfirm: 3 });
    if (!ok) return { status: 'cancelled' };
    const { charId, chatId } = binding;
    if (!isChatStorageBindingCurrent(binding)) {
        toastr.warning('The chat changed before confirmation. No sessions were cleared.', EXT_DISPLAY);
        return { status: 'stale' };
    }
    _dbgAdd('SESSION_CLEAR_REQUESTED', { source, charId, chatId });
    try {
        const result = await initChatBucket({ forceReset: true, expectedStorage: binding });
        if (result?.status === 'stale') {
            toastr.warning('The chat changed before confirmation. No sessions were cleared.', EXT_DISPLAY);
            return result;
        }
        if (result?.status !== 'cleared' && result?.status !== 'cleared-unconfirmed') {
            _dbgAdd('SESSION_CLEAR_UNCONFIRMED', { source, charId, chatId });
            toastr.warning('Session deletion could not be confirmed. The current chat was preserved.', EXT_DISPLAY);
            return { status: 'unconfirmed' };
        }
        _dbgAdd('SESSION_CLEAR_DONE', { source, charId, chatId });
        const activation = getSessionActivationToken();
        Promise.all([import('./ui-chat.js'), import('../index.js')]).then(([chat, app]) => {
            if (activation !== getSessionActivationToken() || !isActiveSessionReady()) return;
            chat.renderSession?.(getCurrentSession()); app.refreshSessionDropdown?.();
        });
        if (result.status === 'cleared-unconfirmed') toastr.warning('Sessions were cleared locally, but the chat link save was not confirmed. A missing-link recovery may be needed after reload.', EXT_DISPLAY);
        else toastr.success('Sessions cleared.', EXT_DISPLAY);
        return result;
    } catch (e) {
        _dbgAdd('SESSION_CLEAR_FAILED', { source, charId, chatId, error: e?.message || String(e), stack: e?.stack });
        toastr.error(`Failed to clear sessions: ${e.message}`, EXT_DISPLAY);
        return { status: 'failed' };
    }
}

export function setupSettingsHandlers() {
    setupDefaultPromptPreviews();
    for (const id of ['scp-reset-prompt-editing', 'scp-sp-reset-prompt-editing']) document.getElementById(id)?.addEventListener('click', () =>
        _resetPrompt('promptProposalGuidance', DEFAULT_PROMPT_EDITING_INSTRUCTIONS, 'scp-proposal-guidance', 'scp-sp-proposal-guidance', 'Prompt Editing Instructions'));
    _bindAllSettings();

    // ── forceStreaming button group ──
    document.querySelectorAll('#scp-st-stream-auto, #scp-st-stream-on, #scp-st-stream-off').forEach(btn => {
        btn.addEventListener('click', () => {
            const val = btn.dataset.stream; getSettings().forceStreaming = val; saveSettings();
            syncOverlayUI('forceStreaming', val); _markDirty('config');
        });
    });

    // ── Reset buttons ──
    const _resetPrompt = async (key, defaultVal, stId, spId, label) => {
        const ok = await showCustomDialog({ type: 'confirm', title: `Reset ${label}`, message: `Reset to default?` }); if (!ok) return;
        getSettings()[key] = '';   // '' = use the built-in default
        saveSettings(); _markDirty('config');
        const displayVal = defaultVal || (key === 'charEditPrompt' ? DEFAULT_CHAR_EDIT_DIRECTIVE.trim() : key === 'chatEditPrompt' ? DEFAULT_CHAT_EDIT_DIRECTIVE.trim() : key === 'lorebookManagePrompt' ? DEFAULT_LB_MANAGE_PROMPT : key === 'memoryManagePrompt' ? DEFAULT_MEMORY_PROMPT : DEFAULT_SYSTEM_PROMPT);
        [stId, spId].forEach(id => { const el = document.getElementById(id); if (el) el.value = displayVal; });
        import('./ui-chat.js').then(m => m.updateMsgCount(getCurrentSession()));
        toastr.success(`${label} reset.`, EXT_DISPLAY);
    };
    document.getElementById('scp-reset-prompt')?.addEventListener('click', () => _resetPrompt('systemPrompt', DEFAULT_SYSTEM_PROMPT, 'scp-sysprompt', 'scp-sp-sysprompt', 'System Prompt'));
    document.getElementById('scp-reset-char-edit-prompt')?.addEventListener('click', async () => {
        const ok = await showCustomDialog({ type: 'confirm', title: 'Reset Char Edit Prompt', message: 'Reset to built-in default?' }); if (!ok) return;
        getSettings().charEditPrompt = ''; saveSettings(); _markDirty('config');
        ['scp-char-edit-prompt', 'scp-sp-char-edit-prompt'].forEach(id => { const el = document.getElementById(id); if (el) el.value = DEFAULT_CHAR_EDIT_DIRECTIVE.trim(); });
        import('./ui-chat.js').then(m => m.updateMsgCount(getCurrentSession())); toastr.success('Char edit prompt reset.', EXT_DISPLAY);
    });
    document.getElementById('scp-reset-lb-prompt')?.addEventListener('click', async () => {
        const ok = await showCustomDialog({ type: 'confirm', title: 'Reset Lorebook Prompt', message: 'Reset to default?' }); if (!ok) return;
        getSettings().lorebookManagePrompt = ''; saveSettings();
        ['scp-lb-manage-prompt', 'scp-sp-lb-manage-prompt'].forEach(id => { const el = document.getElementById(id); if (el) el.value = DEFAULT_LB_MANAGE_PROMPT; });
        toastr.success('Lorebook prompt reset.', EXT_DISPLAY);
    });
    document.getElementById('scp-reset-chat-edit-prompt-st')?.addEventListener('click', () => _resetPrompt('chatEditPrompt', DEFAULT_CHAT_EDIT_DIRECTIVE.trim(), 'scp-chat-edit-prompt-st', 'scp-sp-chat-edit-prompt', 'Chat Edit Prompt'));
    document.getElementById('scp-reset-memory-prompt')?.addEventListener('click', async () => {
        const ok = await showCustomDialog({ type: 'confirm', title: 'Reset Prompt', message: 'Reset memory prompt to default?' }); if (!ok) return;
        getSettings().memoryManagePrompt = ''; saveSettings();
        ['scp-memory-prompt', 'scp-sp-memory-prompt'].forEach(id => { const el = document.getElementById(id); if (el) el.value = DEFAULT_MEMORY_PROMPT; });
        import('./ui-chat.js').then(m => m.updateMsgCount(getCurrentSession())); toastr.success('Prompt reset.', EXT_DISPLAY);
    });

    // ── Profile management (ST drawer) ──
    document.getElementById('scp-profile-select')?.addEventListener('change', async () => {
        const sel = document.getElementById('scp-profile-select'); const name = sel.value;
        if (isConfigProfileDirty()) {
            const ok = await showCustomDialog({ type: 'confirm', title: 'Unsaved Configuration', message: 'You have unsaved changes. Switch anyway?' });
            if (!ok) { sel.value = getSettings().activeProfile || ''; return; }
        }
        if (name) loadProfile(name); updateBindingSection();
    });
    document.getElementById('scp-profile-save')?.addEventListener('click', async () => {
        const sel = document.getElementById('scp-profile-select'); let name = sel?.value;
        if (!name) { name = await showCustomDialog({ type: 'prompt', title: 'Save Configuration', message: 'Enter a name for this configuration:', placeholder: 'My Config' }); if (!name?.trim()) return; name = name.trim(); }
        saveProfile(name); refreshProfilesDropdown(); if (sel) sel.value = name;
        updateBindingSection(); toastr.success(`Saved "${name}"`, EXT_DISPLAY); _clearDirty('config');
    });
    document.getElementById('scp-profile-create-new')?.addEventListener('click', async () => {
        const name = await showCustomDialog({ type: 'prompt', title: 'New Configuration', message: 'Enter a name for the new default profile:', placeholder: 'New Config' }); if (!name?.trim()) return;
        const n = name.trim(); const s = getSettings();
        s.profiles[n] = { systemPrompt: '', includeSystemPrompt: true, includeAuthorsNote: true, includeCharacterCard: true, includeUserPersonality: true, contextDepth: 15, localHistoryLimit: 50, connectionSource: 'default', connectionProfileId: '', thinkingEffort: 'inherit', maxTokens: 8200 };
        saveSettings(); refreshProfilesDropdown(); loadProfile(n);
        const sel = document.getElementById('scp-profile-select'); if (sel) sel.value = n;
        updateBindingSection(); toastr.success(`Created "${n}"`, EXT_DISPLAY);
    });
    document.getElementById('scp-profile-duplicate')?.addEventListener('click', async () => {
        const sel = document.getElementById('scp-profile-select'); if (!sel?.value) return toastr.info('No configuration selected.', EXT_DISPLAY);
        const newName = await showCustomDialog({ type: 'prompt', title: 'Duplicate Configuration', message: 'Name for the new profile:', defaultValue: sel.value + ' (Copy)' }); if (!newName?.trim()) return;
        const n = newName.trim(); const s = getSettings(); const p = s.profiles[sel.value]; if (!p) return;
        s.profiles[n] = JSON.parse(JSON.stringify(p)); saveSettings(); refreshProfilesDropdown(); refreshSPProfilesDropdown(); loadProfile(n);
        const newSel = document.getElementById('scp-profile-select'); if (newSel) newSel.value = n;
        updateBindingSection(); toastr.success(`Duplicated as "${n}"`, EXT_DISPLAY);
    });
    document.getElementById('scp-profile-rename')?.addEventListener('click', async () => {
        const sel = document.getElementById('scp-profile-select'); if (!sel?.value) return toastr.info('No configuration selected.', EXT_DISPLAY);
        const newName = await showCustomDialog({ type: 'prompt', title: 'Rename Configuration', message: 'New name:', defaultValue: sel.value }); if (!newName?.trim() || newName.trim() === sel.value) return;
        const s = getSettings(); const p = s.profiles[sel.value]; if (!p) return;
        s.profiles[newName.trim()] = p; delete s.profiles[sel.value];
        if (s.activeProfile === sel.value) s.activeProfile = newName.trim();
        for (const k in s.profileBindings) { if (s.profileBindings[k] === sel.value) s.profileBindings[k] = newName.trim(); }
        saveSettings(); refreshProfilesDropdown();
        const newSel = document.getElementById('scp-profile-select'); if (newSel) newSel.value = newName.trim();
        updateBindingSection(); toastr.success('Renamed.', EXT_DISPLAY);
    });
    document.getElementById('scp-profile-delete')?.addEventListener('click', async () => {
        const sel = document.getElementById('scp-profile-select'); if (!sel?.value) return;
        const s = getSettings(); if (Object.keys(s.profiles).length <= 1) { toastr.warning('Cannot delete the last remaining configuration profile.', EXT_DISPLAY); return; }
        const ok = await showCustomDialog({ type: 'confirm', title: 'Delete Configuration', message: `Delete "${sel.value}"?` }); if (!ok) return;
        deleteProfile(sel.value); refreshProfilesDropdown(); updateBindingSection(); toastr.success('Deleted.', EXT_DISPLAY);
    });
    document.getElementById('scp-bind-char')?.addEventListener('click', () => {
        const sel = document.getElementById('scp-profile-select'); if (!sel?.value) return;
        const s = getSettings(); const { charId } = getBindingKey(); const key = `char_${charId}`;
        if (s.profileBindings[key] === sel.value) delete s.profileBindings[key]; else s.profileBindings[key] = sel.value;
        _dbgAdd(s.profileBindings[key] ? 'PROFILE_BIND' : 'PROFILE_UNBIND', { target: 'char', profile: sel.value }); saveSettings(); updateBindingSection();
    });
    document.getElementById('scp-bind-chat')?.addEventListener('click', () => {
        const sel = document.getElementById('scp-profile-select'); if (!sel?.value) return;
        const s = getSettings(); const { charId, chatId } = getBindingKey(); const key = `chat_${charId}_${chatId}`;
        if (s.profileBindings[key] === sel.value) delete s.profileBindings[key]; else s.profileBindings[key] = sel.value;
        _dbgAdd(s.profileBindings[key] ? 'PROFILE_BIND' : 'PROFILE_UNBIND', { target: 'chat', profile: sel.value }); saveSettings(); updateBindingSection();
    });

    // ── Misc buttons ──
    document.getElementById('scp-cleanup-files')?.addEventListener('click', () => import('../features/feature-storage-cleanup.js').then(m => m.runOrphanCleanup()));
    document.getElementById('scp-open-window')?.addEventListener('click', () => import('./ui-window.js').then(m => m.showWindow()));
    document.getElementById('scp-download-debug')?.addEventListener('click', () => import('../utils/util-debug.js').then(m => m.dbgDownload()));
    document.getElementById('scp-open-memory-settings')?.addEventListener('click', () => { openSettingsPanel(); setTimeout(() => document.querySelector('[data-sptab="memory"]')?.click(), 80); });
    document.getElementById('scp-open-tools-settings')?.addEventListener('click', () => { openSettingsPanel(); setTimeout(() => document.querySelector('[data-sptab="tools"]')?.click(), 80); });
    document.getElementById('scp-clear-sessions')?.addEventListener('click', () => clearCurrentChatSessions('st-drawer'));

    buildBackgroundSettingsUI(document.getElementById('scp-bg-settings'));
    import('./ui-window.js').then(m => m._setupBgUpload('scp-bg-upload-btn', 'scp-bg-url', () => _syncBgToOverlay()));

    refreshProfilesDropdown();
}

export function setupSettingsPanelListeners() {
    setupDefaultPromptPreviews();
    const overlay = document.getElementById('scp-settings-overlay'); if (!overlay) return;

    document.getElementById('scp-sp-close')?.addEventListener('click', () => closeSettingsPanel());
    let _spMD = null;
    overlay.addEventListener('mousedown', e => { _spMD = e.target; });
    overlay.addEventListener('click', e => { if (e.target === overlay && _spMD === overlay) closeSettingsPanel(); });

    overlay.querySelectorAll('.scp-sp-tab').forEach(tab => {
        tab.addEventListener('click', () => selectSettingsTab(tab.dataset.sptab));
    });
    const searchInput = document.getElementById('scp-sp-search');
    const searchClear = document.getElementById('scp-sp-search-clear');
    searchInput?.addEventListener('input', () => _applySettingsSearch(searchInput.value));
    searchClear?.addEventListener('click', () => {
        if (!searchInput) return;
        searchInput.value = '';
        _applySettingsSearch('');
        searchInput.focus();
    });
    searchInput?.addEventListener('keydown', e => {
        if (e.key === 'Escape' && searchInput.value) {
            e.stopPropagation();
            searchInput.value = '';
            _applySettingsSearch('');
        }
    });

    // ── SP forceStreaming ──
    document.querySelectorAll('.scp-stream-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const val = btn.dataset.stream; getSettings().forceStreaming = val; saveSettings();
            syncOverlayUI('forceStreaming', val); _markDirty('config');
        });
    });

    // ── SP Profile management ──
    document.getElementById('scp-sp-profile-select')?.addEventListener('change', async () => {
        const sel = document.getElementById('scp-sp-profile-select'); if (!sel?.value) return;
        if (isConfigProfileDirty()) {
            const ok = await showCustomDialog({ type: 'confirm', title: 'Unsaved Configuration', message: 'Unsaved changes. Switch anyway?' });
            if (!ok) { sel.value = getSettings().activeProfile || ''; return; }
        }
        loadProfile(sel.value); syncSPFromSettings(); updateSettingsUI(); updateSPBindingSection();
    });
    document.getElementById('scp-sp-profile-save')?.addEventListener('click', async () => {
        const sel = document.getElementById('scp-sp-profile-select'); let name = sel?.value;
        if (!name) { name = await showCustomDialog({ type: 'prompt', title: 'Save Configuration', message: 'Profile name:', placeholder: 'My Config' }); if (!name?.trim()) return; name = name.trim(); }
        saveProfile(name); refreshSPProfilesDropdown(); refreshProfilesDropdown(); if (sel) sel.value = name;
        updateSPBindingSection(); toastr.success(`Saved "${name}"`, EXT_DISPLAY); _clearDirty('config');
    });
    document.getElementById('scp-sp-profile-create')?.addEventListener('click', async () => {
        const name = await showCustomDialog({ type: 'prompt', title: 'New Configuration', message: 'Name:', placeholder: 'New Config' }); if (!name?.trim()) return;
        const n = name.trim(); const s = getSettings();
        s.profiles[n] = { systemPrompt: '', includeSystemPrompt: true, includeAuthorsNote: true, includeCharacterCard: true, includeUserPersonality: true, contextDepth: 15, localHistoryLimit: 50, connectionSource: 'default', connectionProfileId: '', thinkingEffort: 'inherit', maxTokens: 8200, applyRegexToContext: true };
        saveSettings(); refreshSPProfilesDropdown(); refreshProfilesDropdown(); loadProfile(n); syncSPFromSettings(); updateSettingsUI();
        const sel = document.getElementById('scp-sp-profile-select'); if (sel) sel.value = n;
        updateSPBindingSection(); toastr.success(`Created "${n}"`, EXT_DISPLAY);
    });
    document.getElementById('scp-sp-profile-duplicate')?.addEventListener('click', async () => {
        const sel = document.getElementById('scp-sp-profile-select'); if (!sel?.value) return toastr.info('No configuration selected.', EXT_DISPLAY);
        const newName = await showCustomDialog({ type: 'prompt', title: 'Duplicate Configuration', message: 'Name for the new profile:', defaultValue: sel.value + ' (Copy)' }); if (!newName?.trim()) return;
        const n = newName.trim(); const s = getSettings(); const p = s.profiles[sel.value]; if (!p) return;
        s.profiles[n] = JSON.parse(JSON.stringify(p)); saveSettings(); refreshSPProfilesDropdown(); refreshProfilesDropdown(); loadProfile(n); syncSPFromSettings(); updateSettingsUI();
        const newSel = document.getElementById('scp-sp-profile-select'); if (newSel) newSel.value = n;
        updateSPBindingSection(); toastr.success(`Duplicated as "${n}"`, EXT_DISPLAY);
    });
    document.getElementById('scp-sp-profile-rename')?.addEventListener('click', async () => {
        const sel = document.getElementById('scp-sp-profile-select'); if (!sel?.value) return;
        const newName = await showCustomDialog({ type: 'prompt', title: 'Rename', message: 'New name:', defaultValue: sel.value }); if (!newName?.trim() || newName.trim() === sel.value) return;
        const s = getSettings(); const p = s.profiles[sel.value]; if (!p) return;
        s.profiles[newName.trim()] = p; delete s.profiles[sel.value];
        if (s.activeProfile === sel.value) s.activeProfile = newName.trim();
        for (const k in s.profileBindings) { if (s.profileBindings[k] === sel.value) s.profileBindings[k] = newName.trim(); }
        saveSettings(); refreshSPProfilesDropdown(); refreshProfilesDropdown();
        const newSel = document.getElementById('scp-sp-profile-select'); if (newSel) newSel.value = newName.trim();
        updateSPBindingSection(); toastr.success('Renamed.', EXT_DISPLAY);
    });
    document.getElementById('scp-sp-profile-delete')?.addEventListener('click', async () => {
        const sel = document.getElementById('scp-sp-profile-select'); if (!sel?.value) return;
        const s = getSettings(); if (Object.keys(s.profiles).length <= 1) { toastr.warning('Cannot delete the last profile.', EXT_DISPLAY); return; }
        const ok = await showCustomDialog({ type: 'confirm', title: 'Delete Profile', message: `Delete "${sel.value}"?` }); if (!ok) return;
        deleteProfile(sel.value); refreshSPProfilesDropdown(); refreshProfilesDropdown(); updateSPBindingSection(); toastr.success('Deleted.', EXT_DISPLAY);
    });
    document.getElementById('scp-sp-bind-char')?.addEventListener('click', () => {
        const sel = document.getElementById('scp-sp-profile-select'); if (!sel?.value) return;
        const s = getSettings(); const { charId } = getBindingKey(); const key = `char_${charId}`;
        if (s.profileBindings[key] === sel.value) delete s.profileBindings[key]; else s.profileBindings[key] = sel.value;
        saveSettings(); updateSPBindingSection(); document.getElementById('scp-sp-bind-char')?.classList.toggle('active', s.profileBindings[key] === sel.value);
    });
    document.getElementById('scp-sp-bind-chat')?.addEventListener('click', () => {
        const sel = document.getElementById('scp-sp-profile-select'); if (!sel?.value) return;
        const s = getSettings(); const { charId, chatId } = getBindingKey(); const key = `chat_${charId}_${chatId}`;
        if (s.profileBindings[key] === sel.value) delete s.profileBindings[key]; else s.profileBindings[key] = sel.value;
        saveSettings(); updateSPBindingSection(); document.getElementById('scp-sp-bind-chat')?.classList.toggle('active', s.profileBindings[key] === sel.value);
    });

    // ── SP Reset buttons ──
    document.getElementById('scp-sp-reset-context-ack')?.addEventListener('click', async () => {
        const text = document.getElementById('scp-sp-context-ack-text');
        if (!text || text.value === DEFAULT_CONTEXT_ACKNOWLEDGEMENT) return;
        const ok = await showCustomDialog({ type: 'confirm', title: 'Restore Default Acknowledgement', message: 'Replace the current global acknowledgement text?' });
        if (!ok) return;
        text.value = DEFAULT_CONTEXT_ACKNOWLEDGEMENT;
        text.dispatchEvent(new Event('input', { bubbles: true }));
    });
    document.getElementById('scp-sp-reset-prompt')?.addEventListener('click', async () => {
        const ok = await showCustomDialog({ type: 'confirm', title: 'Reset System Prompt', message: 'Reset to default?' }); if (!ok) return;
        getSettings().systemPrompt = ''; saveSettings(); _markDirty('config');
        ['scp-sp-sysprompt', 'scp-sysprompt'].forEach(id => { const el = document.getElementById(id); if (el) el.value = DEFAULT_SYSTEM_PROMPT; });
        import('./ui-chat.js').then(m => m.updateMsgCount(getCurrentSession())); toastr.success('System prompt reset.', EXT_DISPLAY);
    });
    document.getElementById('scp-sp-reset-lb-prompt')?.addEventListener('click', async () => {
        const ok = await showCustomDialog({ type: 'confirm', title: 'Reset LB Prompt', message: 'Reset to default?' }); if (!ok) return;
        getSettings().lorebookManagePrompt = ''; saveSettings(); _markDirty('config');
        ['scp-sp-lb-manage-prompt', 'scp-lb-manage-prompt'].forEach(id => { const el = document.getElementById(id); if (el) el.value = DEFAULT_LB_MANAGE_PROMPT; });
        toastr.success('Lorebook prompt reset.', EXT_DISPLAY);
    });
    document.getElementById('scp-sp-reset-char-edit-prompt')?.addEventListener('click', async () => {
        const ok = await showCustomDialog({ type: 'confirm', title: 'Reset Char Edit Prompt', message: 'Reset to built-in default?' }); if (!ok) return;
        getSettings().charEditPrompt = ''; saveSettings(); _markDirty('config');
        ['scp-sp-char-edit-prompt', 'scp-char-edit-prompt'].forEach(id => { const el = document.getElementById(id); if (el) el.value = DEFAULT_CHAR_EDIT_DIRECTIVE.trim(); });
        import('./ui-chat.js').then(m => m.updateMsgCount(getCurrentSession())); toastr.success('Char edit prompt reset.', EXT_DISPLAY);
    });
    document.getElementById('scp-sp-reset-chat-edit-prompt')?.addEventListener('click', async () => {
        const ok = await showCustomDialog({ type: 'confirm', title: 'Reset Chat Edit Prompt', message: 'Reset to default?' }); if (!ok) return;
        getSettings().chatEditPrompt = ''; saveSettings(); _markDirty('config');
        ['scp-sp-chat-edit-prompt', 'scp-chat-edit-prompt-st'].forEach(id => { const el = document.getElementById(id); if (el) el.value = DEFAULT_CHAT_EDIT_DIRECTIVE.trim(); });
        import('./ui-chat.js').then(m => m.updateMsgCount(getCurrentSession())); toastr.success('Chat edit prompt reset.', EXT_DISPLAY);
    });
    document.getElementById('scp-sp-reset-memory-prompt')?.addEventListener('click', async () => {
        const ok = await showCustomDialog({ type: 'confirm', title: 'Reset Prompt', message: 'Reset memory prompt to default?' }); if (!ok) return;
        getSettings().memoryManagePrompt = ''; saveSettings();
        ['scp-sp-memory-prompt', 'scp-memory-prompt'].forEach(id => { const el = document.getElementById(id); if (el) el.value = DEFAULT_MEMORY_PROMPT; });
        toastr.success('Prompt reset.', EXT_DISPLAY);
    });
    document.getElementById('scp-sp-tools-reset')?.addEventListener('click', async () => {
        const ok = await showCustomDialog({ type: 'confirm', title: 'Reset Prompt', message: 'Reset tools prompt to default?' }); if (!ok) return;
        getSettings().toolsSystemPrompt = ''; saveSettings();
        const ta = document.getElementById('scp-sp-tools-prompt'); if (ta) ta.value = DEFAULT_TOOLS_PROMPT;
        toastr.success('Tools prompt reset.', EXT_DISPLAY);
    });

    // ── Misc SP ──
    document.getElementById('scp-sp-cleanup-files')?.addEventListener('click', () => import('../features/feature-storage-cleanup.js').then(m => m.runOrphanCleanup()));
    document.getElementById('scp-sp-open-changelog')?.addEventListener('click', () => { closeSettingsPanel(); import('./ui-widgets.js').then(m => m.openChangelog()); });
    document.getElementById('scp-sp-download-debug')?.addEventListener('click', () => import('../utils/util-debug.js').then(m => m.dbgDownload()));
    document.getElementById('scp-sp-clear-sessions')?.addEventListener('click', () => clearCurrentChatSessions('settings-overlay'));
    document.getElementById('scp-sp-reset-all-overrides')?.addEventListener('click', async () => {
        const ok = await showCustomDialog({ type: 'confirm', title: '기본 설정으로 통일', message: '이 대화에만 따로 저장된 설정을 지우고 기본 설정을 사용할까요?' }); if (!ok) return;
        for (const key of _leftoverOverrideKeys()) setSessionOverride(key, undefined);
        updateSessionOverrideIndicator(); syncSPFromSettings();
        import('./ui-chat.js').then(m => m.updateMsgCount(getCurrentSession())); toastr.success('이제 이 대화도 기본 설정을 사용해요.', EXT_DISPLAY);
    });

    // ── SP background ──
    import('./ui-window.js').then(m => m._setupBgUpload('scp-sp-bg-upload-btn', 'scp-sp-bg-url', () => _syncBgToOverlay()));
}

// ─── Background Settings UI ───────────────────────────────────────────────────

export function buildBackgroundSettingsUI(container) {
    if (!container) return;
    container.innerHTML = '';
    const s = getSettings(); if (!s.customBackgrounds) s.customBackgrounds = {};
    const isSP = container.id === 'scp-sp-bg-settings';

    const mkRow = () => { const d = document.createElement('div'); d.className = isSP ? 'scp-sp-field' : ''; return d; };
    const mkLbl = text => { const l = document.createElement(isSP ? 'label' : 'b'); l.className = isSP ? 'scp-sp-label' : ''; if (!isSP) l.style.cssText = 'font-size:11px;color:#888;display:block;margin-bottom:4px'; l.textContent = text; return l; };
    const mkBtn = (icon, label, cls, cb) => { const b = document.createElement('button'); b.className = isSP ? `scp-action-btn${cls ? ' '+cls : ''}` : 'menu_button interactable'; b.innerHTML = `<i class="fa-solid fa-${icon}"></i><span>${label}</span>`; if (!isSP) b.style.flex = '1'; b.addEventListener('click', cb); return b; };

    const typeRow = mkRow(); const typeLbl = mkLbl('Background Type');
    const typeWrap = document.createElement('div'); typeWrap.style.cssText = 'display:flex;gap:6px;align-items:center';
    const typeSel = document.createElement('select'); typeSel.className = isSP ? 'scp-sp-select text_pole' : 'text_pole'; typeSel.style.flex = '1';

    const renderDropdown = () => {
        typeSel.innerHTML = '<option value="none">None</option>';
        if (Object.keys(s.customBackgrounds).length) {
            const grp = document.createElement('optgroup'); grp.label = 'Custom Backgrounds';
            for (const [key, bg] of Object.entries(s.customBackgrounds)) { const o = document.createElement('option'); o.value = key; o.textContent = bg.name; grp.appendChild(o); }
            typeSel.appendChild(grp);
        }
        typeSel.value = s.windowBg || 'none';
    };
    renderDropdown();
    typeWrap.appendChild(typeSel); typeRow.appendChild(typeLbl); typeRow.appendChild(typeWrap); container.appendChild(typeRow);

    const actWrap = document.createElement('div'); actWrap.style.cssText = isSP ? 'display:flex;gap:6px;margin-top:6px' : 'display:flex;gap:6px;margin-top:6px;align-items:center';
    const rebuildAll = () => { [document.getElementById('scp-bg-settings'), document.getElementById('scp-sp-bg-settings')].filter(Boolean).forEach(c => buildBackgroundSettingsUI(c)); import('./ui-window.js').then(m => m.applyWindowBackground()); };

    actWrap.appendChild(mkBtn('upload', 'Upload', '', () => {
        const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*,video/mp4,video/webm';
        inp.onchange = async () => {
            const file = inp.files?.[0]; if (!file) return;
            if (file.size > 25 * 1024 * 1024) { toastr.warning('File too large (>25MB).', EXT_DISPLAY); return; }
            const dataUrl = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(null); r.readAsDataURL(file); });
            if (!dataUrl) return;
            const s2 = getSettings(); const id = 'bg_' + Date.now();
            s2.customBackgrounds[id] = { name: file.name, dataUrl, isVideo: file.type.startsWith('video/'), fit: 'cover' }; s2.windowBg = id; saveSettings(); rebuildAll();
        };
        inp.click();
    }));
    actWrap.appendChild(mkBtn('link', 'URL', '', async () => {
        const url = await showCustomDialog({ type: 'prompt', title: 'Add Background', message: 'Enter direct URL to image or video:', placeholder: 'https://...' });
        if (url?.trim()) {
            const s2 = getSettings(); const id = 'bg_' + Date.now();
            s2.customBackgrounds[id] = { name: 'URL Background', dataUrl: url.trim(), isVideo: url.endsWith('.mp4') || url.endsWith('.webm'), fit: 'cover' }; s2.windowBg = id; saveSettings(); rebuildAll();
        }
    }));
    actWrap.appendChild(mkBtn('pen', 'Rename', '', async () => {
        const val = typeSel.value; if (val === 'none') return;
        const newName = await showCustomDialog({ type: 'prompt', title: 'Rename Background', message: 'New name:', defaultValue: s.customBackgrounds[val]?.name });
        if (newName?.trim()) { s.customBackgrounds[val].name = newName.trim(); saveSettings(); rebuildAll(); }
    }));
    actWrap.appendChild(mkBtn('trash', 'Delete', isSP ? 'scp-sp-danger-btn' : '', async () => {
        const val = typeSel.value; if (val === 'none') return;
        const ok = await showCustomDialog({ type: 'confirm', title: 'Delete Background', message: 'Delete this background?' }); if (!ok) return;
        const s2 = getSettings(); delete s2.customBackgrounds[val]; s2.windowBg = 'none'; saveSettings(); rebuildAll();
    }));
    container.appendChild(actWrap);

    const extraWrap = document.createElement('div'); extraWrap.style.marginTop = '12px';
    const fitRow = mkRow(); const fitLbl = mkLbl('Image/Video Fit');
    const fitSel = document.createElement('select'); fitSel.className = isSP ? 'scp-sp-select text_pole' : 'text_pole'; fitSel.id = isSP ? 'scp-sp-fit-sel' : 'scp-fit-sel';
    ['cover','contain','fill','center'].forEach(f => { const o = document.createElement('option'); o.value = f; o.textContent = koTerm(f); fitSel.appendChild(o); });
    fitSel.value = s.customBackgrounds[s.windowBg]?.fit || 'cover';
    fitSel.addEventListener('change', () => { if (s.windowBg !== 'none' && s.customBackgrounds[s.windowBg]) { s.customBackgrounds[s.windowBg].fit = fitSel.value; saveSettings(); import('./ui-window.js').then(m => m.applyWindowBackground()); } });
    fitRow.appendChild(fitLbl); fitRow.appendChild(fitSel); extraWrap.appendChild(fitRow);

    const dimRow = mkRow(); dimRow.style.marginTop = '8px'; const dimLbl = mkLbl('Darkness Overlay');
    const dimFlex = document.createElement('div'); dimFlex.className = isSP ? 'scp-sp-row' : ''; if (!isSP) dimFlex.style.cssText = 'display:flex;align-items:center;gap:10px';
    const dimSlider = document.createElement('input'); dimSlider.type = 'range'; dimSlider.min = '0'; dimSlider.max = '100'; dimSlider.className = isSP ? 'scp-slider' : 'neo-range-slider'; dimSlider.style.flex = '1'; dimSlider.value = s.windowBgDim ?? 50;
    const dimVal = document.createElement('span'); dimVal.style.cssText = isSP ? 'min-width:32px;text-align:right;font-size:11px;color:var(--scp-accent)' : 'font-size:12px;min-width:34px;text-align:right;color:var(--SmartThemeQuoteColor,#a99bfb)'; dimVal.textContent = `${dimSlider.value}%`;
    dimSlider.addEventListener('input', () => { dimVal.textContent = `${dimSlider.value}%`; });
    dimSlider.addEventListener('change', () => { getSettings().windowBgDim = parseInt(dimSlider.value); saveSettings(); import('./ui-window.js').then(m => m.applyWindowBackground()); _syncBgToOverlay(); });
    dimFlex.appendChild(dimSlider); dimFlex.appendChild(dimVal); dimRow.appendChild(dimLbl); dimRow.appendChild(dimFlex); extraWrap.appendChild(dimRow);
    container.appendChild(extraWrap);

    const updateVis = () => { const isNone = typeSel.value === 'none'; extraWrap.style.display = isNone ? 'none' : 'block'; };
    updateVis();
    typeSel.addEventListener('change', () => { getSettings().windowBg = typeSel.value; saveSettings(); updateVis(); rebuildAll(); });
}

// ─── Quick Prompts Settings UI ────────────────────────────────────────────────

export function buildQPSettingsUI(container) {
    if (!container) return;
    container.innerHTML = '';
    const list = document.createElement('div'); list.className = 'scp-qp-settings-list';

    const renderList = () => {
        list.innerHTML = '';
        const prompts = getSettings().quickPrompts || [];
        if (!prompts.length) { list.innerHTML = `<div style="font-size:11px;color:var(--scp-text-muted);text-align:center;padding:10px 0">아직 만든 버튼이 없어요. 아래에서 추가해 보세요.</div>`; }
        prompts.forEach((qp, idx) => {
            const row = document.createElement('div'); row.className = 'scp-qp-settings-row';
            const iconBtn = document.createElement('button');
            iconBtn.type = 'button';
            iconBtn.className = 'scp-qp-settings-icon-btn';
            iconBtn.setAttribute('aria-expanded', 'false');
            const updateIcon = () => {
                const label = `아이콘 바꾸기 · 현재 ${getQPIconLabel(qp.icon)}`;
                iconBtn.innerHTML = renderQPIcon(qp.icon);
                iconBtn.title = label;
                iconBtn.setAttribute('aria-label', label);
            };
            updateIcon();
            iconBtn.addEventListener('click', async e => {
                e.stopPropagation();
                const mod = await import('./ui-widgets.js');
                if (!iconBtn.isConnected) return;
                mod.showQPIconPicker(iconBtn, qp.icon, icon => {
                    if (!getSettings().quickPrompts.includes(qp)) return;
                    qp.icon = icon;
                    saveSettings();
                    updateIcon();
                    mod.renderQuickPromptsBar();
                });
            });
            const labelInput = document.createElement('input'); labelInput.type = 'text'; labelInput.className = 'scp-qp-settings-label-input scp-sp-input'; labelInput.placeholder = '버튼 이름'; labelInput.value = qp.label || '';
            labelInput.addEventListener('input', () => { getSettings().quickPrompts[idx].label = labelInput.value; saveSettings(); import('./ui-widgets.js').then(m => m.renderQuickPromptsBar()); });
            const moveUpBtn = document.createElement('button'); moveUpBtn.className = 'scp-qp-settings-move'; moveUpBtn.textContent = '↑'; moveUpBtn.title = '위로'; moveUpBtn.disabled = idx === 0;
            moveUpBtn.addEventListener('click', () => { if (idx === 0) return; const arr = getSettings().quickPrompts; [arr[idx-1], arr[idx]] = [arr[idx], arr[idx-1]]; saveSettings(); renderList(); import('./ui-widgets.js').then(m => m.renderQuickPromptsBar()); });
            const moveDnBtn = document.createElement('button'); moveDnBtn.className = 'scp-qp-settings-move'; moveDnBtn.textContent = '↓'; moveDnBtn.title = '아래로'; moveDnBtn.disabled = idx === prompts.length - 1;
            moveDnBtn.addEventListener('click', () => { const arr = getSettings().quickPrompts; if (idx >= arr.length - 1) return; [arr[idx], arr[idx+1]] = [arr[idx+1], arr[idx]]; saveSettings(); renderList(); import('./ui-widgets.js').then(m => m.renderQuickPromptsBar()); });
            const delBtn = document.createElement('button'); delBtn.className = 'scp-qp-settings-del'; delBtn.innerHTML = I.trash; delBtn.title = '삭제';
            delBtn.addEventListener('click', async () => { const ok = await showCustomDialog({ type: 'confirm', title: '버튼 삭제', message: `‘${qp.label || '이름 없는 버튼'}’ 버튼을 삭제할까요?` }); if (!ok) return; getSettings().quickPrompts.splice(idx, 1); saveSettings(); renderList(); import('./ui-widgets.js').then(m => m.renderQuickPromptsBar()); });
            const textArea = document.createElement('textarea'); textArea.className = 'scp-qp-settings-text scp-sp-textarea'; textArea.placeholder = '누르면 입력창에 들어갈 문장 ({{user}}, {{char}} 사용 가능)'; textArea.rows = 2; textArea.value = qp.text || '';
            textArea.addEventListener('input', () => { getSettings().quickPrompts[idx].text = textArea.value; saveSettings(); });
            const controls = document.createElement('div'); controls.className = 'scp-qp-settings-controls'; controls.appendChild(moveUpBtn); controls.appendChild(moveDnBtn); controls.appendChild(delBtn);
            const top = document.createElement('div'); top.className = 'scp-qp-settings-row-top'; top.appendChild(iconBtn); top.appendChild(labelInput); top.appendChild(controls);
            row.appendChild(top); row.appendChild(textArea); list.appendChild(row);
        });
    };
    renderList();

    const addBtn = document.createElement('button'); addBtn.className = 'scp-action-btn'; addBtn.style.marginTop = '8px'; addBtn.innerHTML = `${I.plus}<span>버튼 추가</span>`;
    addBtn.addEventListener('click', async () => {
        const label = await showCustomDialog({ type: 'prompt', title: '새 버튼 만들기', message: '버튼에 보일 이름을 적어 주세요.', placeholder: '예: 말투 점검' }); if (label === null) return;
        getSettings().quickPrompts.push({ id: 'qp_'+Date.now(), label: label.trim() || '새 버튼', icon: DEFAULT_QP_ICON, text: '' }); saveSettings(); renderList(); import('./ui-widgets.js').then(m => m.renderQuickPromptsBar());
    });
    container.appendChild(list); container.appendChild(addBtn);
}

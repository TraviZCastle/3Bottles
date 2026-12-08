'use strict';

const byId = id => document.getElementById(id);
const editor = byId('editor');
const preview = byId('preview');
const form = byId('editor-form');
const customName = byId('custom-name');
const customDesc = byId('custom-desc');
const search = byId('search');
const choices = [...document.querySelectorAll('[data-choice]')];
const filters = [...document.querySelectorAll('.filters button')];
let records = [];
let faction = '全部';
let original;
let draft;
let saving = false;
let toastTimer;
let loadFailed = false;

function renderList() {
  const text = search.value.trim().toLocaleLowerCase();
  const visible = records.filter(card => {
    if (faction !== '全部' && faction !== card.faction) return false;
    const names = [card.name, ...card.options.map(skill => skill.name), card.custom.name];
    return names.some(name => name.toLocaleLowerCase().includes(text));
  });
  const tiles = visible.map(card => {
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = 'tile';
    tile.dataset.id = card.id;
    tile.setAttribute('aria-label', '配置' + card.name + '的技能');
    const seal = document.createElement('span');
    seal.className = 'seal';
    seal.dataset.faction = card.faction;
    seal.textContent = card.faction;
    const label = document.createElement('span');
    label.className = 'tile-text';
    const name = document.createElement('span');
    name.className = 'tile-name';
    name.textContent = card.name;
    const skill = document.createElement('span');
    skill.className = 'tile-skill';
    skill.textContent = card.published?.name || '待配置';
    label.append(name, skill);
    const pencil = document.createElement('i');
    pencil.className = 'edit-icon';
    pencil.setAttribute('aria-hidden', 'true');
    tile.append(seal, label, pencil);
    return tile;
  });
  byId('tiles').replaceChildren(...tiles);
  byId('empty').hidden = visible.length > 0;
  byId('empty-text').textContent = loadFailed ? '牌组载入失败' : '没有匹配的武将';
  byId('recover').hidden = false;
  byId('recover').textContent = loadFailed ? '重试' : '清除筛选';
}

function updateFilters() {
  for (const button of filters) button.setAttribute('aria-pressed', String(button.textContent === faction));
  renderList();
}

const OVERRIDE_KEY = 'sanguo-skill-overrides-v1';

function readOverrides() {
  try {
    const parsed = JSON.parse(localStorage.getItem(OVERRIDE_KEY) || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveLocalOverride(id, modePatch) {
  const all = readOverrides();
  all[id] = modePatch;
  localStorage.setItem(OVERRIDE_KEY, JSON.stringify(all));
}

function clearLocalOverride(id) {
  const all = readOverrides();
  if (!(id in all)) return;
  delete all[id];
  localStorage.setItem(OVERRIDE_KEY, JSON.stringify(all));
}

async function loadList() {
  try {
    const res = await fetch('/api/cards', { cache: 'no-store' });
    if (!res.ok) throw new Error();
    const overrides = readOverrides();
    records = (await res.json())
      .filter(card => card?.deep && card.id && card.name)
      .map(card => {
        const patch = overrides[card.id];
        return CardFace.fromRecord(patch ? { ...card, deep: { ...card.deep, ...patch } } : card);
      });
    loadFailed = false;
  } catch {
    loadFailed = true;
  }
  renderList();
}

function message(text = '') {
  byId('edit-status').textContent = text;
  byId('edit-status').hidden = !text;
}

function renderChoice() {
  const custom = draft.selected === 'custom';
  for (const button of choices) button.setAttribute('aria-pressed', String(button.dataset.choice === String(draft.selected)));
  byId('custom-area').hidden = !custom;
  customName.disabled = !custom;
  customDesc.disabled = !custom;
  byId('preset').hidden = custom;
  if (!custom) {
    const skill = CardFace.skill(draft);
    byId('preset-name').textContent = skill.name;
    byId('preset-desc').textContent = skill.desc;
  }
}

function openEditor(id) {
  original = records.find(card => card.id === id);
  draft = { ...original, custom: { ...original.custom } };
  byId('role-name').textContent = draft.name;
  byId('role-faction').textContent = draft.faction;
  byId('role-faction').dataset.faction = draft.faction;
  customName.value = draft.custom.name;
  customDesc.value = draft.custom.desc;
  customName.setCustomValidity('');
  customDesc.setCustomValidity('');
  byId('copies').replaceChildren(...draft.options.map((skill, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.index = i;
    button.textContent = '套用' + 'ABC'[i] + '【' + skill.name + '】';
    return button;
  }));
  message();
  renderChoice();
  editor.showModal();
  document.querySelector('.edit-body').scrollTop = 0;
  byId('close-editor').focus({ preventScroll: true });
}

function showToast(text) {
  clearTimeout(toastTimer);
  byId('toast').textContent = text;
  toastTimer = setTimeout(() => { byId('toast').textContent = ''; }, 2200);
}

search.addEventListener('input', renderList);
document.querySelector('.filters').addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  faction = button.textContent;
  updateFilters();
  window.scrollTo(0, 0);
});
byId('recover').addEventListener('click', () => {
  if (loadFailed) return loadList();
  search.value = '';
  faction = '全部';
  updateFilters();
});
byId('tiles').addEventListener('click', event => {
  const button = event.target.closest('[data-id]');
  if (button) openEditor(button.dataset.id);
});
for (const button of choices) button.addEventListener('click', () => {
  draft.selected = button.dataset.choice === 'custom' ? 'custom' : Number(button.dataset.choice);
  message();
  renderChoice();
});
byId('copies').addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  draft.custom = { ...draft.options[Number(button.dataset.index)] };
  customName.value = draft.custom.name;
  customDesc.value = draft.custom.desc;
  customName.setCustomValidity('');
  customDesc.setCustomValidity('');
  message();
});
for (const [field, key] of [[customName, 'name'], [customDesc, 'desc']]) {
  field.addEventListener('input', () => {
    draft.custom[key] = field.value;
    field.setCustomValidity('');
    message();
  });
}

byId('cancel').addEventListener('click', () => editor.close());
byId('close-editor').addEventListener('click', () => editor.close());
editor.addEventListener('cancel', event => { if (saving) event.preventDefault(); });
byId('open-preview').addEventListener('click', () => {
  const skill = CardFace.skill(draft);
  const face = byId('preview-card');
  CardFace.paint(face, draft, { name: skill.name || '自定义技能', desc: skill.desc });
  byId('art-only').checked = false;
  face.classList.remove('art-only');
  preview.showModal();
  byId('close-preview').focus({ preventScroll: true });
});
byId('art-only').addEventListener('change', event => {
  byId('preview-card').classList.toggle('art-only', event.target.checked);
});
byId('close-preview').addEventListener('click', () => preview.close());

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (saving) return;
  if (draft.selected === 'custom') {
    for (const field of [customName, customDesc]) {
      if (!field.value.trim()) {
        field.setCustomValidity('请填写此项');
        field.reportValidity();
        return;
      }
    }
  }
  const skill = CardFace.skill(draft);
  if (!skill.name.trim() || !skill.desc.trim()) {
    message('当前备选缺少名称或说明，请选择其他备选或填写自定义技能。');
    return;
  }
  saving = true;
  form.inert = true;
  byId('save').textContent = '保存中…';
  try {
    const res = await fetch('/api/cards', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Admin-Passcode': ADMIN_PASSCODE,
      },
      body: JSON.stringify({ id: draft.id, selected: draft.selected, custom: draft.custom,
        expected: original.originalMode }),
      signal: AbortSignal.timeout(8000),
    });
    if (res.status === 404 || res.status === 405) {
      const cleanCustom = { name: draft.custom.name.trim(), desc: draft.custom.desc.trim() };
      const modePatch = {
        selected: draft.selected,
        custom: cleanCustom,
        confirmed: true,
        publishedSkill: { name: skill.name.trim(), desc: skill.desc.trim() },
      };
      saveLocalOverride(draft.id, modePatch);
      const updated = { ...original, selected: draft.selected, custom: cleanCustom, published: modePatch.publishedSkill,
        originalMode: { ...original.originalMode, ...modePatch } };
      records[records.findIndex(item => item.id === updated.id)] = updated;
      original = updated;
      renderList();
      editor.close();
      const tile = [...byId('tiles').children].find(item => item.dataset.id === updated.id);
      (tile || search).focus({ preventScroll: true });
      showToast('已保存' + updated.name + '的技能（本机生效）');
      return;
    }
    if (res.status === 403) {
      const err = await res.json().catch(() => null);
      message(err?.error || '后台密码验证失败，请刷新重试。');
      return;
    }
    if (!res.ok && res.status !== 409) throw new Error();
    const result = await res.json();
    const card = CardFace.fromRecord(result.card);
    clearLocalOverride(card.id);
    records[records.findIndex(item => item.id === card.id)] = card;
    original = card;
    renderList();
    if (res.status === 409) {
      draft.options = card.options;
      byId('copies').querySelectorAll('button').forEach((button, i) => {
        button.textContent = '套用' + 'ABC'[i] + '【' + card.options[i].name + '】';
      });
      renderChoice();
      message('这张牌刚在其他页面修改过。请核对当前设置，再次保存。');
      return;
    }
    editor.close();
    const tile = [...byId('tiles').children].find(item => item.dataset.id === card.id);
    (tile || search).focus({ preventScroll: true });
    showToast('已保存' + card.name + '的技能');
  } catch {
    message('保存失败，请重试。');
  } finally {
    saving = false;
    form.inert = false;
    byId('save').textContent = '保存技能';
  }
});

const ADMIN_PASSCODE = '131070';
const authGate = byId('auth-gate');
const authForm = byId('auth-form');
const authInput = byId('auth-password');
const authError = byId('auth-error');
const catalog = byId('catalog');
let unlocked = false;

function unlockAdmin() {
  unlocked = true;
  authGate.hidden = true;
  catalog.hidden = false;
  loadList();
}

authInput.addEventListener('input', () => {
  authError.hidden = true;
  authError.textContent = '';
});

authForm.addEventListener('submit', event => {
  event.preventDefault();
  if (authInput.value.trim() === ADMIN_PASSCODE) {
    authInput.value = '';
    unlockAdmin();
    return;
  }
  authError.textContent = '密码错误，请重试';
  authError.hidden = false;
  authForm.classList.remove('shake');
  void authForm.offsetWidth;
  authForm.classList.add('shake');
  authInput.focus();
  authInput.select();
});

window.addEventListener('pageshow', event => {
  if (event.persisted && unlocked && !editor.open) loadList();
});

authInput.focus();

'use strict';

const factionMembers = {
  蜀: 'liubei guanyu zhangfei zhugeliang zhaoyun machao huangzhong pangtong jiangwei liushan',
  魏: 'caocao simayi xiahoudun guojia zhenji caiwenji zhangliao yangxiu xunyu caozhi',
  吴: 'sunquan zhouyu huanggai xiaoqiao lusu daqiao zhangzhao luxun zhoutai lvmeng',
};
const factions = new Map(Object.entries(factionMembers).flatMap(([name, ids]) => ids.split(' ').map((id) => [id, name])));

function portraitUrl(card) {
  if (card.avatar && (card.portraitEdition === 'uploaded' || !card.portraitEdition)) return card.avatar;
  if (card.isUserAdded || !/^[a-z][a-z0-9-]*$/.test(card.id)) return '';

  const edition = card.portraitEdition || ({ zhoutai: 'redraw', menghuo: 'hall', guanyu: 'antigravity', zhugeliang: 'antigravity', pangtong: 'antigravity' })[card.id] || 'original';
  if (!/^[a-z][a-z-]*$/.test(edition)) return '';
  const suffixes = { original: '', redraw: 'v2', revised: 'v3' };
  const overrides = { zhoutai: { 'redraw-original': 'v2', redraw: '-sober' }, diaochan: { 'original-draft': '', original: '-light' } };
  const suffix = overrides[card.id]?.[edition] ?? suffixes[edition] ?? `-${edition}`;
  const extension = edition === 'antigravity' ? 'jpg' : 'webp';
  return `/sanguo-portraits/${card.id}${suffix}.${extension}`;
}


const CardFace = {
  fromRecord(record) {
    const mode = record.deep;
    const options = Array.from({ length: 3 }, (_, i) => mode.options?.[i] || { name: '', desc: '' });
    const custom = mode.custom || { name: '', desc: '' };
    const selected = [0, 1, 2, 'custom'].includes(mode.selected) ? mode.selected : 0;
    const skill = mode.selected === 'custom' ? custom : mode.options?.[mode.selected];
    const published = mode.confirmed ? skill : mode.publishedSkill;
    return {
      id: record.id, name: record.name, faction: record.faction || factions.get(record.id) || '群',
      image: portraitUrl(record), enabled: record.enabled !== false, options, selected, custom,
      published, originalMode: mode,
    };
  },
  skill(card) {
    return card.selected === 'custom' ? card.custom : card.options[card.selected];
  },
  paint(face, card, skill = this.skill(card)) {
    const photo = face.querySelector('.card-art');
    photo.hidden = !card.image;
    if (card.image && photo.getAttribute('src') !== card.image) photo.src = card.image;
    face.querySelector('.card-pennant').dataset.faction = card.faction;
    face.querySelector('.faction').textContent = card.faction;
    const name = face.querySelector('.character');
    name.classList.toggle('long-name', Array.from(card.name).length > 2);
    name.setAttribute('aria-label', card.name);
    name.replaceChildren(...Array.from(card.name, letter => {
      const span = document.createElement('span');
      span.textContent = letter;
      return span;
    }));
    face.querySelector('.rule-title').textContent = skill.name;
    face.querySelector('.rule-text').textContent = skill.desc;
  },
};

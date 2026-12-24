import { chineseUi as baseChineseUi } from './workbench-translations.js';

const chineseUi = { ...baseChineseUi,
  'Balance equation': '配平反应方程',
  'Standard reaction thermochemistry': '标准反应热力学数据',
  'Reaction data': '反应数据',
  'Reaction library': '反应资料库',
  'Use reaction data': '使用反应数据',
  'Import reaction data JSON': '导入反应数据 JSON',
  'Mixture data': '混合物数据',
  'Parameter completeness': '参数完整性',
  'Fill missing native pairs': '填入缺失的原生交互参数',
  'Complete': '完整',
  'Missing data': '缺少数据',
  'No eligible native record': '没有符合条件的原生记录',
  'Native record available after Apply': '应用后可使用原生记录',
  'Choose a source record explicitly': '请明确选择来源记录',
  'Missing parameters': '缺少参数',
  'Only empty correlations are filled. Partial user fits and conflicting records require explicit source selection. Apply saves this draft.': '仅填入空白交互参数。部分用户拟合及冲突记录需要明确选择来源。点击应用保存草稿。',
  'Conflicting native records': '原生记录存在冲突',
  'Reaction type or phase unavailable in this editor.': '该编辑器尚未支持这种反应类型或相态。',
  'Import aura-reaction-data-v1 records with a complete reaction and source reference. Data stays in this draft until Apply. Imported references are user-supplied, not independently verified.': '导入 aura-reaction-data-v1 格式的完整反应及来源资料。点击应用前仅保存为草稿。导入来源由用户提供，平台尚未独立验证。',
  'Select an operating temperature interval before Apply. This is not a measured kinetic model or a validated industrial route.': '应用前请选择操作温度范围。这条记录提供反应方程，尚未包含实测动力学或经验证的工业路线。',
  'All seven directed coefficients are required. Conflicting records need explicit selection; missing temperature validity is not inferred.': '需要全部七项定向交互系数。存在冲突时应明确选择来源，不推断缺失的适用温度范围。',
  'Complete group and directed interaction data does not establish experimental mixture accuracy or temperature validity.': '基团及定向交互参数齐全，并不代表已验证混合物的实验准确性或适用温度范围。',
  'Native model parameters are reported after calculation. This check adds no fitted coefficients.': '计算后报告原生模型参数。这项检查不会添加拟合系数。',
  'Enter finite coefficients indicating the reactant and product sides.': '请填写有限数值系数，负值为反应物，正值为产物。',
  'Select a participating base reactant.': '请选择参与反应的基准反应物。',
  'Native element data is required for every participant.': '每个参与组分都需要原生元素数据。',
  'These participants cannot form an element-balanced reaction.': '这些参与组分无法组成元素守恒的反应。',
  'Multiple independent reactions are possible. Specify fewer participants or enter the coefficients.': '存在多个独立反应。请减少参与组分，或自行填写系数。',
  'The chosen reactant and product sides cannot be balanced.': '所选反应物和产物无法配平。',
};

export function translateUiText(text) {
  const value = text.trim();
  let translated = chineseUi[value];
  if (!translated) {
    const rules = [
      [/^298\.15 K · Native ideal-gas standard state · (.+)\. Operating reaction heat uses the engine\.$/, (_, values) => `298.15 K · 原生理想气体标准态 · ${values.replaceAll('Unavailable', '不可用').replaceAll('kJ/mol reaction', 'kJ/mol 反应')}。操作条件下的反应热由引擎计算。`],
      [/^(.+): (Complete|Native record available after Apply|Choose a source record explicitly|Missing parameters)\. (.*)$/, (_, ids, status, source) => `${ids}：${chineseUi[status]}。${source}`],
      [/^(.+) · Computed in your browser$/, (_, status) => `${chineseUi[status] || status} · 已在浏览器计算`],
      [/^Use source record (\d+)$/, (_, id) => `使用来源记录 ${id}`],
      [/^(\d+) units \/ (\d+) streams$/, (_, units, streams) => `${units} 台设备 / ${streams} 条物流`],
      [/^Selected (\d+) units$/, (_, count) => `已选择 ${count} 台设备`],
      [/^(\d+) units · (\d+) streams · (.+)$/, (_, units, streams, date) => `${units} 台设备 · ${streams} 条物流 · ${date}`],
      [/^Rotate 90° · Current (\d+)°$/, (_, angle) => `旋转 90° · 当前 ${angle}°`],
      [/^Saved “(.+)”$/, (_, name) => `已保存“${name}”`],
      [/^(Unit|Stream) · (.+)$/, (_, type, tag) => `${chineseUi[type]} · ${tag}`],
      [/^(Mass|Mole) fractions sum: ([\d.eE+-]+)(.*)$/, (_, basis, sum, tail) => `${basis === 'Mass' ? '质量' : '摩尔'}分数总和：${sum}${tail.replace('Sum is 1', chineseUi['Sum is 1']).replace('Adjust the sum to 1; values are not normalized', chineseUi['Adjust the sum to 1; values are not normalized'])}`],
      [/^Point values \/ (.+) \(comma or newline separated; up to 20 points\)$/, (_, unit) => `各计算点数值 / ${unit}（以逗号或换行分隔，最多 20 个点）`],
      [/^(Temperature|Pressure|Mass flow|Power \/ Heat duty) (display )?units$/, (_, label, display) => `${chineseUi[label]}${display ? '显示' : ''}单位`],
      [/^(.+?) · (Temperature|Pressure|Outlet temperature|Outlet pressure|Heat duty|Mass flow|Molar flow|Shaft power|Vapor mole fraction) \/ (.+)$/, (_, tag, label, unit) => `${tag} · ${chineseUi[label]} / ${unit}`],
      [/^(.+) · (\d+) compounds( · Validated reference cases)?$/, (_, profile, count, validated) => `${chineseUi[profile] || profile} · ${count} 个组分${validated ? ' · 已验证参考案例' : ''}`],
      [/^(.+) · Browser migration pending$/, (_, type) => `${chineseUi[type] || type} · 浏览器迁移待完成`],
      [/^Click to add (.+?), or drag onto the canvas(.*)$/, (_, type, tail) => `点击添加${chineseUi[type] || type}，或拖入画布${tail.replace('Fixed conversion', chineseUi['Fixed conversion']).replace('Validated reference cases', chineseUi['Validated reference cases']).replace('Validated reference conditions', chineseUi['Validated reference conditions'])}`],
      [/^(Running|Queued|Cancelling)…$/, (_, status) => `${chineseUi[status]}…`],
      [/^(.+) · Running for (\d+) s$/, (_, status, seconds) => `${chineseUi[status] || status} · 已运行 ${seconds} s`],
      [/^(.+) · (\d+) tasks ahead$/, (_, status, count) => `${chineseUi[status] || status} · 前方 ${count} 个任务`],
      [/^Loop located · (\d+) units \/ (\d+) streams$/, (_, units, streams) => `已定位循环 · ${units} 台设备 / ${streams} 条物流`],
      [/^Enter your (.+) key$/, (_, provider) => `输入你的 ${provider} 密钥`],
      [/^(.+) API docs ↗$/, (_, provider) => `${provider} API 文档 ↗`],
      [/^(?:▶ |☷ |◌ )(.+)$/, (_, label) => `${value.slice(0, value.length - label.length)}${translateUiText(label)}`],
      [/^Resize (library|inspector|results) panel$/, (_, panel) => `调整${({ library: '设备库', inspector: '属性', results: '结果' })[panel]}面板大小`],
      [/^(\d+) items need review before calculation\.$/, (_, count) => `计算前需要检查 ${count} 项问题。`],
      [/^(\d+) process blocks · (.+) · Not calculated$/, (_, count, method) => `${count} 个工艺单元 · ${method} · 尚未计算`],
      [/^Account request failed \((\d+)\)\. Please try again\.$/, (_, code) => `账户请求失败（${code}），请重试。`],
      [/^(.+?) \/ (.+)$/, (_, label, unit) => chineseUi[label] ? `${chineseUi[label]} / ${unit}` : value],
    ];
    for (const [pattern, replace] of rules) if (pattern.test(value)) { translated = value.replace(pattern, replace); break; }
  }
  if (!translated) return text;
  return text.slice(0, text.indexOf(value)) + translated + text.slice(text.indexOf(value) + value.length);
}

const attributes = ['placeholder', 'title', 'aria-label'];
const ignored = 'script,style,[contenteditable],[data-no-translate],[translate="no"],.equipment-tag,.stream-label,.stream-values,.table-tag,.tree-object-label>strong,#project-title,#signed-in-email,#saved-projects strong,#history-runs strong,#history-summary h3,#history-entity option,#history-a option,#history-b option,.proposal h3,.message.user,.message.assistant,.reaction-equation';

export function setupLanguageToggle(container, {
  document = container.ownerDocument, storage = globalThis.localStorage,
  MutationObserver = globalThis.MutationObserver,
} = {}) {
  let language = storage.getItem('aura-language') === 'zh' ? 'zh' : 'en';
  const originals = new WeakMap();
  const button = document.createElement('button'); button.type = 'button';
  button.className = 'language-toggle'; button.setAttribute('data-no-translate', ''); container.append(button);
  function replace(node, key, current, write) {
    let saved = originals.get(node);
    if (!saved) { saved = new Map(); originals.set(node, saved); }
    let record = saved.get(key);
    // Re-rendered English replaces the old source rather than restoring stale UI.
    if (!record || current !== record.output) { record = { source: current, output: current }; saved.set(key, record); }
    const output = language === 'zh' ? translateUiText(record.source) : record.source;
    record.output = output;
    if (current !== output) write(output);
  }
  function refresh(root = document.body) {
    function visit(node) {
      const parent = node.nodeType === 3 ? node.parentElement : node;
      if (parent?.closest(ignored)) return;
      if (node.nodeType === 3 && parent?.localName === 'textarea') return;
      if (node.nodeType === 3) replace(node, 'text', node.nodeValue, value => { node.nodeValue = value; });
      if (node.nodeType === 1) {
        for (const name of attributes) if (node.hasAttribute(name)) replace(node, name, node.getAttribute(name), value => node.setAttribute(name, value));
      }
      for (const child of node.childNodes) visit(child);
    }
    visit(root);
  }
  function setLanguage(next) {
    language = next === 'zh' ? 'zh' : 'en'; storage.setItem('aura-language', language);
    document.documentElement.lang = language === 'zh' ? 'zh-CN' : 'en';
    button.textContent = language === 'zh' ? 'English' : '中文';
    button.setAttribute('aria-label', language === 'zh' ? 'Switch interface to English' : '切换界面为中文');
    button.setAttribute('aria-pressed', String(language === 'zh')); refresh();
  }
  const observer = new MutationObserver(records => {
    for (const record of records) {
      if (record.type === 'childList') for (const node of record.addedNodes) refresh(node);
      else refresh(record.target);
    }
  });
  button.addEventListener('click', () => setLanguage(language === 'zh' ? 'en' : 'zh'));
  setLanguage(language);
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: attributes });
  return { button, setLanguage, getLanguage: () => language, refresh, dispose: () => observer.disconnect() };
}

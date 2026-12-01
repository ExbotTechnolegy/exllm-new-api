(() => {
  const tools = {
    'Codex CLI': 'codex/', 'Claude Code': 'claude/', 'Gemini CLI': 'gemini/',
    OpenCode: 'clients/#opencode', Cursor: 'clients/#cursor', TRAE: 'clients/#trae',
    OpenClaw: 'clients/#openclaw', 'Hermes Agent': 'clients/#hermes-agent'
  };
  const get = id => document.getElementById(id);
  const agent = get('agent-choice'), os = get('os-choice'), result = get('guide-result');
  for (const name of Object.keys(tools)) agent.add(new Option(name));
  let version = 0;
  function clear() { version++; result.replaceChildren(); }
  function systems() {
    clear();
    os.replaceChildren();
    for (const system of ['Windows', 'macOS', 'Linux']) {
      if (agent.value !== 'TRAE' || system !== 'Linux') os.add(new Option(system));
    }
  }
  agent.onchange = systems;
  os.onchange = clear;
  systems();
  get('show-guide').onclick = async () => {
    clear();
    const ticket = version, name = agent.value, system = os.value;
    const url = new URL(tools[name], location.href);
    const windows = system === 'Windows';
    let terminal = windows ? '打开 PowerShell' : system === 'macOS' ? '打开「终端」应用' : '打开 Linux 终端';
    if (windows && ['OpenClaw','Hermes Agent'].includes(name)) terminal = '打开 WSL2 的 Linux 终端，在 WSL 内安装和配置工具';
    let intro = terminal + '，在同一个环境中完成以下操作。';
    if (['Cursor','TRAE'].includes(name)) intro = '从' + ({Windows:'开始菜单',macOS:'「应用程序」',Linux:'应用菜单'})[system] + '打开 ' + name + '，进入设置。';
    if (['OpenCode','OpenClaw'].includes(name)) {
      intro += ' 设置个人 Key：' + (windows && name === 'OpenCode' ? '$env:EXBOT_API_KEY="<个人Key>"' : 'export EXBOT_API_KEY="<个人Key>"') + '。';
    }
    result.textContent = '正在打开教程…';
    try {
      const response = await fetch(url);
      if (!response.ok) throw Error();
      const doc = new DOMParser().parseFromString(await response.text(),'text/html');
      if (ticket !== version) return;
      const article = doc.querySelector('article');
      const section = url.hash && doc.getElementById(url.hash.slice(1));
      if (!article || (url.hash && !section)) throw Error();
      const steps = document.createElement('div');
      let skip = false;
      for (let el = section ? section.nextElementSibling : article.firstElementChild; el; el = el.nextElementSibling) {
        if (section && el.tagName === 'H2') break;
        if (/^H[123]$/.test(el.tagName)) skip = el.tagName === 'H3' && (windows ? el.id.startsWith('macoslinux') : el.id === 'windows-powershell');
        if (!skip && el.tagName !== 'H1') steps.append(el.cloneNode(true));
      }
      steps.querySelectorAll('.headerlink,script').forEach(el => el.remove());
      steps.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
      steps.querySelectorAll('a[href]').forEach(el => el.href = new URL(el.getAttribute('href'),url));
      if (name === 'OpenCode' && windows) steps.querySelectorAll('pre').forEach(el => {
        el.textContent = el.textContent.replace('export EXBOT_API_KEY=', '$env:EXBOT_API_KEY=');
      });
      const heading = document.createElement('h3'), preface = document.createElement('p');
      heading.textContent = name + ' · ' + system;
      preface.textContent = intro + (section ? ' 到 EXAI 模型广场核对 gpt 分组和支持聊天的模型（示例 gpt-5.6-sol），在控制台「API 密钥」创建同组个人 Key。' : '');
      result.replaceChildren(heading,preface,steps);
      for (const label of ['复制教程','复制给 AI 的配置指引']) {
        const button = document.createElement('button');
        button.type = 'button'; button.textContent = label;
        button.style.cssText = 'border:1px solid currentColor;border-radius:5px;padding:.3rem .6rem;margin:.3rem';
        button.onclick = async () => {
          const guide = [heading.innerText,preface.innerText,steps.innerText].join('\n\n');
          const text = label === '复制教程' ? guide : '请按下面的 EXAI 教程协助我配置。先问我做到哪一步，每次说明一个操作。密钥用占位符，我会在本机填写。\n\n' + guide;
          try { await navigator.clipboard.writeText(text); button.textContent = '已复制'; }
          catch { const field = document.createElement('textarea'); field.value = text; result.append(field); field.select(); }
        };
        result.append(button);
      }
    } catch {
      if (ticket !== version) return;
      const link = document.createElement('a'); link.href = url; link.textContent = '直接打开详细教程'; result.replaceChildren(link);
    }
  };
})();

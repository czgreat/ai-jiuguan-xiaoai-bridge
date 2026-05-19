function stripWakeWords(text, wakeWords) {
  let output = text.trim();
  for (const wakeWord of wakeWords) {
    output = output.replace(new RegExp(`^${wakeWord}[，,、:\\s]*`, 'u'), '');
  }
  return output.trim();
}

function normalizeText(text) {
  return text
    .replace(/[？?！!。]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseSelection(text) {
  const chineseMap = new Map([
    ['一', 1],
    ['二', 2],
    ['三', 3],
    ['四', 4],
    ['五', 5],
    ['六', 6],
    ['七', 7],
    ['八', 8],
    ['九', 9],
    ['十', 10],
  ]);

  if (/^(左|向左|选左|选择左)$/u.test(text)) return 1;
  if (/^(上|向上|选上|选择上)$/u.test(text)) return 2;
  if (/^(右|向右|选右|选择右)$/u.test(text)) return 3;

  const numeric = text.match(/(?:选|选择)(?:第)?\s*(\d+)/u);
  if (numeric) return Number(numeric[1]);

  const chinese = text.match(/(?:选|选择)(?:第)?\s*([一二三四五六七八九十])/u);
  if (chinese) return chineseMap.get(chinese[1]) || null;

  return null;
}

function parseDice(text) {
  if (/^(d20|下|向下|投掷)$/iu.test(text)) return '1d20';

  const explicit = text.match(/(?:扔|投|掷)\s*(\d*d\d+(?:[+-]\d+)?)/iu);
  if (explicit) return explicit[1].toLowerCase();

  const chinese = text.match(/(?:扔|投|掷)\s*(\d+)\s*个?\s*d\s*(\d+)/iu);
  if (chinese) return `${chinese[1]}d${chinese[2]}`.toLowerCase();

  if (/扔骰子|投骰子|掷骰子/u.test(text)) return '1d20';
  return null;
}

function parseTheme(text) {
  if (/^(深色|深色模式|黑夜|黑夜模式|夜间|夜间模式|切深色|切到深色|切黑夜|切到黑夜|改成深色|改成黑夜)$/u.test(text)) {
    return 'dark';
  }

  if (/^(浅色|浅色模式|白天|白天模式|日间|日间模式|亮色|切浅色|切到浅色|切白天|切到白天|改成浅色|改成白天)$/u.test(text)) {
    return 'light';
  }

  if (/^(默认|默认模式|自动|自动模式|白天黑夜默认|深浅默认|跟随时间|按时间切换|恢复默认)$/u.test(text)) {
    return 'auto';
  }

  return null;
}

export function parseCommand(rawText, triggerConfig) {
  const original = String(rawText || '').trim();
  if (!original) return { type: 'empty', raw: original };

  const strippedWakeWord = stripWakeWords(original, triggerConfig.wakeWords);
  const normalized = normalizeText(strippedWakeWord);

  if (!normalized.startsWith(triggerConfig.prefix)) {
    return {
      type: 'ignored',
      raw: original,
      normalized,
    };
  }

  const commandText = normalized
    .replace(new RegExp(`^${triggerConfig.prefix}[，,、:\\s]*`, 'u'), '')
    .trim();

  if (!commandText) {
    return { type: 'prefix_only', raw: original, normalized, commandText };
  }

  if (/^(开始跑团|开始冒险|开团)$/u.test(commandText)) {
    return { type: 'start', raw: original, normalized, commandText };
  }

  if (/^(结束跑团|结束冒险|散团)$/u.test(commandText)) {
    return { type: 'end', raw: original, normalized, commandText };
  }

  if (/^(推进|推进剧情|继续|继续剧情)$/u.test(commandText)) {
    return { type: 'advance', raw: original, normalized, commandText };
  }

  if (/^(状态|当前状态|当前进度|总结)$/u.test(commandText)) {
    return { type: 'status', raw: original, normalized, commandText };
  }

  if (/^(撤回|撤回上一条|语音撤回|回退一步)$/u.test(commandText)) {
    return { type: 'undo', raw: original, normalized, commandText };
  }

  if (/^(重说|重复刚才|重说刚才结果|再说一遍)$/u.test(commandText)) {
    return { type: 'repeat', raw: original, normalized, commandText };
  }

  if (/^(确认|就这样|是这个)$/u.test(commandText)) {
    return { type: 'confirm', raw: original, normalized, commandText };
  }

  const theme = parseTheme(commandText);
  if (theme) {
    return { type: 'theme', raw: original, normalized, commandText, themeMode: theme };
  }

  const dice = parseDice(commandText);
  if (dice) {
    return { type: 'dice', raw: original, normalized, commandText, formula: dice };
  }

  const selection = parseSelection(commandText);
  if (selection != null) {
    return {
      type: 'select',
      raw: original,
      normalized,
      commandText,
      index: selection,
    };
  }

  return {
    type: 'freeform',
    raw: original,
    normalized,
    commandText,
  };
}

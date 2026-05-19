export function normalizeModelName(model) {
  const value = String(model || '').trim();
  const aliases = {
    'gpt5.5': 'gpt-5.5',
    'gpt5.4': 'gpt-5.4',
    'gpt5.3': 'gpt-5.3',
    'gpt5.2': 'gpt-5.2',
  };
  return aliases[value.toLowerCase()] || value;
}

export function normalizeOpenAiBaseUrl(baseUrl) {
  const value = String(baseUrl || '').trim().replace(/\/+$/u, '');
  if (!value) return '';
  return value.endsWith('/v1') ? value : `${value}/v1`;
}

function timeout(ms) {
  return AbortSignal.timeout(Number(ms || 15000));
}

function authHeaders(profile) {
  const headers = {
    'Content-Type': 'application/json',
  };
  if (profile.token) {
    headers.Authorization = `Bearer ${profile.token}`;
  }
  return headers;
}

function parseStreamDelta(data) {
  const choice = data?.choices?.[0];
  return (
    choice?.delta?.content ||
    choice?.message?.content ||
    choice?.text ||
    ''
  );
}

export class ModelClient {
  async listModels(profile) {
    const baseUrl = normalizeOpenAiBaseUrl(profile.baseUrl);
    if (!baseUrl) {
      throw new Error('模型 API URL 不能为空');
    }

    const response = await fetch(`${baseUrl}/models`, {
      method: 'GET',
      headers: authHeaders(profile),
      signal: timeout(profile.timeoutMs || 12000),
    });

    const text = await response.text();
    if (!response.ok) {
      throw new Error(`模型列表请求失败：${response.status} ${text.slice(0, 300)}`);
    }

    const data = JSON.parse(text);
    return Array.isArray(data.data)
      ? data.data.map((item) => item.id).filter(Boolean).sort()
      : [];
  }

  async chat(profile, messages, overrides = {}) {
    const baseUrl = normalizeOpenAiBaseUrl(profile.baseUrl);
    const model = normalizeModelName(overrides.model || profile.model);
    if (!baseUrl) {
      throw new Error('模型 API URL 不能为空');
    }
    if (!model) {
      throw new Error('模型名不能为空');
    }

    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: authHeaders(profile),
      body: JSON.stringify({
        model,
        messages,
        stream: false,
        temperature: Number(overrides.temperature ?? profile.temperature ?? 0.9),
        max_tokens: Number(overrides.maxTokens ?? profile.maxTokens ?? 500),
      }),
      signal: timeout(profile.timeoutMs || 20000),
    });

    const text = await response.text();
    if (!response.ok) {
      throw new Error(`模型请求失败：${response.status} ${text.slice(0, 400)}`);
    }

    const data = JSON.parse(text);
    const content = data?.choices?.[0]?.message?.content?.trim();
    if (!content) {
      throw new Error('模型返回为空');
    }
    return content;
  }

  async chatStream(profile, messages, callbacks = {}, overrides = {}) {
    const baseUrl = normalizeOpenAiBaseUrl(profile.baseUrl);
    const model = normalizeModelName(overrides.model || profile.model);
    if (!baseUrl) {
      throw new Error('模型 API URL 不能为空');
    }
    if (!model) {
      throw new Error('模型名不能为空');
    }

    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: authHeaders(profile),
      body: JSON.stringify({
        model,
        messages,
        stream: true,
        temperature: Number(overrides.temperature ?? profile.temperature ?? 0.9),
        max_tokens: Number(overrides.maxTokens ?? profile.maxTokens ?? 500),
      }),
      signal: timeout(profile.timeoutMs || 20000),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`模型流式请求失败：${response.status} ${text.slice(0, 400)}`);
    }
    if (!response.body) {
      throw new Error('模型流式响应为空');
    }

    callbacks.onStart?.();
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let fullText = '';

    const consumeEvent = (eventText) => {
      const dataLines = eventText
        .split(/\r?\n/u)
        .map((line) => line.trim())
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trim());

      for (const raw of dataLines) {
        if (!raw || raw === '[DONE]') continue;
        let data;
        try {
          data = JSON.parse(raw);
        } catch {
          continue;
        }
        const delta = parseStreamDelta(data);
        if (!delta) continue;
        fullText += delta;
        callbacks.onToken?.(delta, fullText);
      }
    };

    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value || new Uint8Array(), { stream: !done });

      let boundary = buffer.indexOf('\n\n');
      while (boundary !== -1) {
        const eventText = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        consumeEvent(eventText);
        boundary = buffer.indexOf('\n\n');
      }

      if (done) break;
    }

    if (buffer.trim()) {
      consumeEvent(buffer);
    }

    const content = fullText.trim();
    if (!content) {
      throw new Error('模型流式返回为空');
    }
    callbacks.onDone?.(content);
    return content;
  }

  async test(profile) {
    const normalizedProfile = {
      ...profile,
      baseUrl: normalizeOpenAiBaseUrl(profile.baseUrl),
      model: normalizeModelName(profile.model),
    };
    const models = await this.listModels(normalizedProfile);
    const modelFound = models.includes(normalizedProfile.model);
    const sample = await this.chat(
      normalizedProfile,
      [
        {
          role: 'system',
          content: '你只需要用简体中文回答连通性测试结果。',
        },
        {
          role: 'user',
          content: '回复“测试正常”。',
        },
      ],
      {
        temperature: 0.2,
        maxTokens: 80,
      }
    );

    return {
      ok: true,
      modelFound,
      model: normalizedProfile.model,
      modelCount: models.length,
      models,
      sample,
    };
  }
}

// src/services/zenmux-stream.ts

export const ZENMUX_BASE = "https://zenmux.ai/api/v1";

export interface StreamParams {
  model: string;
  messages: { role: string; content: string | Array<{ type: string; [key: string]: unknown }> }[];
  apiKey: string;
  onChunk: (text: string) => void;
  onDone: () => void;
  onError?: (err: Error) => void;
}

export async function streamCompletion(params: StreamParams): Promise<void> {
  const { model, messages, apiKey, onChunk, onDone, onError } = params;

  let resp: Response;
  try {
    resp = await fetch(`${ZENMUX_BASE}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({ model, stream: true, messages }),
    });
  } catch (e) {
    onError?.(e as Error);
    return;
  }

  if (!resp.ok) {
    onError?.(new Error(`ZenMux ${resp.status}: ${await resp.text()}`));
    return;
  }

  await consumeSSE(resp, onChunk, onDone, onError);
}

async function consumeSSE(
  resp: Response,
  onChunk: (text: string) => void,
  onDone: () => void,
  onError?: (err: Error) => void
) {
  const reader = resp.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finished = false;

  const finish = () => {
    if (!finished) {
      finished = true;
      onDone();
    }
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.startsWith("data: ")) continue;
        const data = line.slice(6).trim();
        if (data === "[DONE]") {
          finish();
          return;
        }
        try {
          const delta = JSON.parse(data).choices?.[0]?.delta?.content;
          if (delta) onChunk(delta);
        } catch {
          // skip malformed chunk
        }
      }
    }
  } catch (e) {
    if (!finished) {
      finished = true;
      onError?.(e as Error);
    }
    return;
  }
  finish();
}

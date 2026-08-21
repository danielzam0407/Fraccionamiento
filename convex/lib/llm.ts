/**
 * El pedacito de la API de Gemini que habla este proyecto.
 *
 * Es un solo cliente por `fetch`, sin SDK, y lo usan los dos lados:
 *
 *   · el clasificador (`convex/classify.ts`), que corre DENTRO de Convex y no
 *     tiene `node:crypto` ni las dependencias de un SDK pensado para Node;
 *   · el agente de la app (`app/api/agente/route.ts`), que corre en Next y
 *     necesita streaming token por token.
 *
 * taller-hailo usaba el SDK oficial de Anthropic del lado de Next porque ahí sí
 * convenía: streaming, tipos de bloques y reintentos ya resueltos. Con Gemini no
 * hay esa ventaja clara —leer Server-Sent Events a mano es sencillo— así que en
 * vez de mantener dos implementaciones (una con SDK, otra sin él) hay una sola.
 * Es más "una herramienta, un lugar" todavía que el original.
 *
 * Por qué Gemini y no Anthropic: la guía de stack de HAILO (agosto 2026) no
 * tiene un proveedor que evite por completo un modelo de facturación, pero
 * Gemini es el que resuelve el problema real —tiene un tier gratuito de verdad,
 * sin tarjeta, que no se queda en ceros como un saldo prepago: se limita por
 * cupo y el cupo se resetea—. Ver OPERACION.md para cómo se ve ese límite en
 * pantalla.
 */
const API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";

/** Una parte de un turno: texto, una llamada a función, o su resultado. */
export type GeminiPart = {
  text?: string;
  functionCall?: { name: string; args: unknown };
  functionResponse?: { name: string; response: unknown };
};

export type GeminiContent = { role: "user" | "model"; parts: GeminiPart[] };

export type GeminiToolSchema = {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
};

export type GeminiUsage = {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  cachedContentTokenCount?: number;
};

export class GeminiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "GeminiError";
  }

  /** Un 429 (cupo) o un 5xx se vuelve a intentar; un 400 no se arregla reintentando. */
  get retryable(): boolean {
    return this.status === 429 || this.status >= 500;
  }
}

type GenerateParams = {
  apiKey: string;
  model: string;
  system: string;
  contents: GeminiContent[];
  maxOutputTokens: number;
  tools?: GeminiToolSchema[];
  /** Fuerza que conteste llamando a esta función. La usa el clasificador. */
  forceFunction?: string;
  /** Cuántas veces reintentar un error temporal. */
  retries?: number;
  signal?: AbortSignal;
};

export type GenerateResult = {
  parts: GeminiPart[];
  finishReason: string | null;
  usage: GeminiUsage;
  functionCalls: { name: string; args: unknown }[];
};

type RawPart = { text?: string; functionCall?: { name: string; args: unknown } };
type RawCandidate = { content?: { parts?: RawPart[] }; finishReason?: string };
type RawResponse = { candidates?: RawCandidate[]; usageMetadata?: GeminiUsage };

function buildBody(params: GenerateParams): Record<string, unknown> {
  return {
    systemInstruction: { parts: [{ text: params.system }] },
    contents: params.contents,
    ...(params.tools && params.tools.length > 0
      ? {
          tools: [{ functionDeclarations: params.tools }],
          toolConfig: params.forceFunction
            ? {
                functionCallingConfig: {
                  mode: "ANY",
                  allowedFunctionNames: [params.forceFunction],
                },
              }
            : { functionCallingConfig: { mode: "AUTO" } },
        }
      : {}),
    generationConfig: { maxOutputTokens: params.maxOutputTokens },
  };
}

function partsOf(body: RawResponse): RawPart[] {
  return body.candidates?.[0]?.content?.parts ?? [];
}

function functionCallsOf(parts: RawPart[]): { name: string; args: unknown }[] {
  return parts
    .filter((part): part is RawPart & { functionCall: { name: string; args: unknown } } =>
      part.functionCall !== undefined,
    )
    .map((part) => part.functionCall);
}

function isNetworkError(error: unknown): boolean {
  return error instanceof TypeError || (error as Error)?.name === "FetchError";
}

export async function generateContent(
  params: GenerateParams,
): Promise<GenerateResult> {
  const retries = params.retries ?? 2;

  for (let attempt = 0; ; attempt++) {
    try {
      return await once(params);
    } catch (error) {
      const retryable =
        error instanceof GeminiError ? error.retryable : isNetworkError(error);
      if (!retryable || attempt >= retries) throw error;

      // Espera creciente con ruido. Sin el ruido, cien peticiones que fallaron
      // juntas vuelven juntas y tiran el mismo muro otra vez.
      const backoffMs = 500 * 2 ** attempt + Math.random() * 250;
      await new Promise((resolve) => setTimeout(resolve, backoffMs));
    }
  }
}

async function once(params: GenerateParams): Promise<GenerateResult> {
  const url = `${API_BASE}/${params.model}:generateContent?key=${params.apiKey}`;
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    signal: params.signal,
    body: JSON.stringify(buildBody(params)),
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new GeminiError(
      response.status,
      `Gemini respondió ${response.status}: ${detail.slice(0, 400)}`,
    );
  }

  const body = (await response.json()) as RawResponse;
  const parts = partsOf(body);

  return {
    parts,
    finishReason: body.candidates?.[0]?.finishReason ?? null,
    usage: body.usageMetadata ?? {},
    functionCalls: functionCallsOf(parts),
  };
}

/** Todo el texto de la respuesta, pegado. */
export function textOf(result: { parts: GeminiPart[] | RawPart[] }): string {
  return result.parts.map((part) => part.text ?? "").join("");
}

/** Los argumentos de la primera función que pidió el modelo. */
export function firstFunctionCall(
  result: GenerateResult,
): { name: string; args: unknown } | undefined {
  return result.functionCalls[0];
}

// --- Streaming: lo usa el agente de la app ---------------------------------

export type StreamEvent =
  | { type: "text"; delta: string }
  | {
      type: "done";
      finishReason: string | null;
      usage: GeminiUsage;
      functionCalls: { name: string; args: unknown }[];
    };

/**
 * Igual que `generateContent`, pero por Server-Sent Events: cada trozo de texto
 * se entrega en cuanto llega, para que el chat lo pinte palabra por palabra.
 *
 * Las llamadas a función no llegan partidas —tienen que ser JSON válido en un
 * solo trozo— así que se acumulan calladas y se entregan enteras en el evento
 * final `done`.
 */
export async function* streamGenerateContent(
  params: GenerateParams,
): AsyncGenerator<StreamEvent> {
  const url = `${API_BASE}/${params.model}:streamGenerateContent?alt=sse&key=${params.apiKey}`;
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    signal: params.signal,
    body: JSON.stringify(buildBody(params)),
  });

  if (!response.ok || !response.body) {
    const detail = await response.text().catch(() => "");
    throw new GeminiError(
      response.status,
      `Gemini respondió ${response.status}: ${detail.slice(0, 400)}`,
    );
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finishReason: string | null = null;
  let usage: GeminiUsage = {};
  const functionCalls: { name: string; args: unknown }[] = [];

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const chunks = buffer.split("\n\n");
    buffer = chunks.pop() ?? "";

    for (const chunk of chunks) {
      const line = chunk.trim();
      if (!line.startsWith("data:")) continue;
      const json = line.slice(5).trim();
      if (json.length === 0) continue;

      const body = JSON.parse(json) as RawResponse;
      const parts = partsOf(body);
      const text = textOf({ parts });
      if (text.length > 0) yield { type: "text", delta: text };

      functionCalls.push(...functionCallsOf(parts));
      if (body.candidates?.[0]?.finishReason) {
        finishReason = body.candidates[0].finishReason;
      }
      if (body.usageMetadata) usage = body.usageMetadata;
    }
  }

  yield { type: "done", finishReason, usage, functionCalls };
}

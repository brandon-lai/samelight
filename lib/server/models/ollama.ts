import { z } from "zod"

import {
  EMBED_INSTRUCTION,
  GATE_PROMPT,
  LABEL_PROMPT,
  MODERATION_POLICY,
} from "@/lib/server/models/prompts"
import {
  GateReplySchema,
  GateSchema,
  LabelSchema,
  ModerationSchema,
  normalizeVec,
  type ModelCall,
  type Models,
} from "@/lib/server/models/types"

type OllamaOptions = { baseUrl: string; gateModel: string; moderationModel: string; embedModel: string }

const gateFormat = z.toJSONSchema(GateSchema)
const moderationFormat = z.toJSONSchema(ModerationSchema)
const labelFormat = z.toJSONSchema(LabelSchema)

export function ollamaModels(opts: OllamaOptions): Models {
  const base = opts.baseUrl.replace(/\/$/, "")

  async function chat<T>(
    model: string,
    system: string,
    user: string,
    format: unknown,
    schema: z.ZodType<T>,
    signal?: AbortSignal,
  ): Promise<ModelCall<T>> {
    const t0 = performance.now()
    const res = await fetch(`${base}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model,
        stream: false,
        think: "low",
        format,
        keep_alive: "30m",
        options: { temperature: 0, seed: 7 },
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      }),
      signal,
    })
    if (!res.ok) throw new Error(`ollama ${model} ${res.status}: ${(await res.text()).slice(0, 200)}`)
    const data = (await res.json()) as {
      message?: { content?: string }
      prompt_eval_count?: number
      eval_count?: number
    }
    const value = schema.parse(JSON.parse(data.message?.content ?? ""))
    return {
      value,
      usage: { input: data.prompt_eval_count ?? 0, output: data.eval_count ?? 0 },
      ms: performance.now() - t0,
      model,
    }
  }

  return {
    provider: "ollama",
    moderate: (text, signal) =>
      chat(opts.moderationModel, MODERATION_POLICY, `Entry: ${text}`, moderationFormat, ModerationSchema, signal),
    gate: (text, signal) =>
      chat(opts.gateModel, GATE_PROMPT, `Entry: ${text}`, gateFormat, GateReplySchema, signal),
    async label(canonicals, signal) {
      const list = canonicals.map((c) => `- ${c}`).join("\n")
      const r = await chat(opts.gateModel, LABEL_PROMPT, `Statements:\n${list}`, labelFormat, LabelSchema, signal)
      return { ...r, value: r.value.label }
    },
    async embed(texts, signal) {
      const t0 = performance.now()
      const res = await fetch(`${base}/api/embed`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          model: opts.embedModel,
          input: texts.map((t) => EMBED_INSTRUCTION + t),
          truncate: true,
          keep_alive: "30m",
        }),
        signal,
      })
      if (!res.ok) throw new Error(`ollama embed ${res.status}: ${(await res.text()).slice(0, 200)}`)
      const data = (await res.json()) as { embeddings: number[][]; prompt_eval_count?: number }
      return {
        value: data.embeddings.map(normalizeVec),
        usage: { input: data.prompt_eval_count ?? 0, output: 0 },
        ms: performance.now() - t0,
        model: opts.embedModel,
      }
    },
  }
}

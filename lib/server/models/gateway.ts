import { embedMany, gateway, generateText, jsonSchema, Output } from "ai"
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

// Vercel AI Gateway, authenticated by the project's OIDC token on Vercel. Written against the same prompts
// and schemas as the Ollama provider, which runs the same open-weight models locally. Not exercised live:
// the gateway asks for a card on file before the first call, and adding one is Brandon's decision.
type GatewayOptions = { gateModel: string; moderationModel: string; embedModel: string }

export function gatewayModels(opts: GatewayOptions): Models {
  /** Sends `schema` to the provider and reads the reply with `parse`, which may be more tolerant. */
  async function call<T>(
    model: string,
    system: string,
    prompt: string,
    schema: z.ZodType,
    signal: AbortSignal | undefined,
    parse: z.ZodType<T>,
  ): Promise<ModelCall<T>> {
    const t0 = performance.now()
    const result = await generateText({
      model: gateway.languageModel(model),
      system,
      prompt,
      temperature: 0,
      maxRetries: 1,
      abortSignal: signal,
      output: Output.object({
        schema: jsonSchema<T>(z.toJSONSchema(schema) as Parameters<typeof jsonSchema>[0], {
          validate: (value) => {
            const r = parse.safeParse(value)
            return r.success ? { success: true, value: r.data } : { success: false, error: r.error }
          },
        }),
      }),
      providerOptions: { openai: { reasoningEffort: "low" } },
    })
    return {
      value: result.output as T,
      usage: { input: result.usage.inputTokens ?? 0, output: result.usage.outputTokens ?? 0 },
      ms: performance.now() - t0,
      model,
    }
  }

  return {
    provider: "gateway",
    moderate: (text, signal) =>
      call(opts.moderationModel, MODERATION_POLICY, `Entry: ${text}`, ModerationSchema, signal, ModerationSchema),
    gate: (text, signal) => call(opts.gateModel, GATE_PROMPT, `Entry: ${text}`, GateSchema, signal, GateReplySchema),
    async label(canonicals, signal) {
      const list = canonicals.map((c) => `- ${c}`).join("\n")
      const r = await call(opts.gateModel, LABEL_PROMPT, `Statements:\n${list}`, LabelSchema, signal, LabelSchema)
      return { ...r, value: r.value.label }
    },
    async embed(texts, signal) {
      const t0 = performance.now()
      const result = await embedMany({
        model: gateway.embeddingModel(opts.embedModel),
        values: texts.map((t) => EMBED_INSTRUCTION + t),
        maxRetries: 1,
        abortSignal: signal,
      })
      return {
        value: result.embeddings.map(normalizeVec),
        usage: { input: result.usage?.tokens ?? 0, output: 0 },
        ms: performance.now() - t0,
        model: opts.embedModel,
      }
    },
  }
}

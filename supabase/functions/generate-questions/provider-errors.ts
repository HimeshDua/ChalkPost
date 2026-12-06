import { boundedJson, PublicError } from '../_shared/bounded-json.ts'

export class RequestSizeError extends PublicError {}

// Provider bodies can echo prompts, file contents and credentials. Only return fixed copy.
export async function generationFailure(response: Response, model: string) {
  const { status } = response
  const raw = await boundedJson(response, 32_768).catch(() => null)
  const envelope = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}
  const error = envelope.error && typeof envelope.error === 'object'
    ? envelope.error as Record<string, unknown> : envelope
  const detail = [error.code, error.type, error.status, error.message, error.error]
    .filter(value => typeof value === 'string').join(' ').toLowerCase()
  if (status === 401)
    return new PublicError('The provider rejected your key. Reconnect it in AI settings.', 422)
  if (status === 402 || /insufficient_quota|insufficient (?:credits|balance)|out of credits|no credits|billing hard limit|spending limit/.test(detail))
    return new PublicError('The provider reports a billing or credit limit. Check your balance or choose another provider.', 422)
  if (status === 404 || /model_not_found|model_decommissioned|model_deprecated/.test(detail))
    return new PublicError(`${model} is unavailable. Refresh the model list in AI settings and save another model.`, 422)
  if (status === 403)
    return new PublicError(`Access to ${model} was denied. Check the key’s model permissions in your provider account.`, 422)
  if (status === 413 || (status === 400 && /context_length|context (?:window|length)|too many tokens|request too large|token count exceeds|maximum number of tokens|max(?:imum)?[_ ](?:completion|output)[_ ]tokens/.test(detail)))
    return new RequestSizeError(`This request exceeds a token limit for ${model}. Generate fewer questions, select less material or choose a larger model.`, 422)
  if (status === 429) {
    const seconds = Number(response.headers.get('retry-after'))
    const retry = Number.isFinite(seconds) && seconds > 0 && seconds <= 86400
      ? `Try again in ${Math.ceil(seconds)} seconds.`
      : 'Check your quota or try again later.'
    return new PublicError(`The provider reached a usage limit. ${retry}`, 429)
  }
  if (status >= 500 || status === 408)
    return new PublicError('The provider could not process the request right now. Try again shortly.', 502)
  if (/json_validate_failed|failed to generate json/.test(detail))
    return new PublicError('The model returned invalid question data. Try fewer questions or choose a recommended model.', 502)
  if (/content_filter|safety|blocked_reason/.test(detail))
    return new PublicError('The provider blocked this request. Review the topic and selected material.', 422)
  return new PublicError(`${model} rejected the question request. Try a recommended model in AI settings.`, 422)
}

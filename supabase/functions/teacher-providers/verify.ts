import { getCatalog } from '../_shared/model-catalog.ts'
import type { Provider } from '../_shared/provider-config.ts'

export async function listModels(provider: Provider, key: string): Promise<string[]> {
  return (await getCatalog(provider, key)).map(model => model.id)
}

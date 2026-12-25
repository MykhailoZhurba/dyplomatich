import { getLang, powerName, t, tr } from './i18n'
import type { Key } from './i18n'
import type { MapIssue } from '../shared/mapCheck'
import type { MapView } from '../shared/maps'

/** Текст проблеми карти в мові інтерфейсу (`map.err.<code>`) */
export function issueText(issue: MapIssue, powers?: MapView['powers']): string {
  const params: Record<string, string | number> = { ...issue.params }
  if (typeof params['nameEn'] === 'string') params['name'] = (getLang() === 'en' && params['nameEn']) || String(params['name'])
  // державу називаємо так, як її назвав автор карти, а не кодом P2
  const power = powers?.[String(params['power'])]
  if (power?.name.trim()) params['power'] = powerName(power, String(params['power']))
  if (params['unit'] === 'army' || params['unit'] === 'fleet') params['unit'] = t(params['unit'] === 'army' ? 'unit.armyLower' : 'unit.fleetLower')
  if (issue.code === 'engine') return tr(String(params['text']))
  return t(`map.err.${issue.code}` as Key, params)
}

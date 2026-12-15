import { getLang, t, tr } from './i18n'
import type { Key } from './i18n'
import type { MapIssue } from '../shared/mapCheck'

/** Текст проблеми карти в мові інтерфейсу (`map.err.<code>`) */
export function issueText(issue: MapIssue): string {
  const params: Record<string, string | number> = { ...issue.params }
  if (typeof params['nameEn'] === 'string') params['name'] = (getLang() === 'en' && params['nameEn']) || String(params['name'])
  if (params['unit'] === 'army' || params['unit'] === 'fleet') params['unit'] = t(params['unit'] === 'army' ? 'unit.armyLower' : 'unit.fleetLower')
  if (issue.code === 'engine') return tr(String(params['text']))
  return t(`map.err.${issue.code}` as Key, params)
}

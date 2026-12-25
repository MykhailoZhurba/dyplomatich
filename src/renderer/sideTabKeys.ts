/** Стрілки, Home і End на закладках: id сусідньої закладки (по колу) або null, якщо клавіша не наша */
export function stepTab<T extends string>(ids: readonly T[], active: T, key: string): T | null {
  const at = ids.indexOf(active)
  if (at < 0) return null
  const to = { ArrowRight: at + 1, ArrowLeft: at - 1 + ids.length, Home: 0, End: ids.length - 1 }[key]
  return to === undefined ? null : ids[to % ids.length]!
}

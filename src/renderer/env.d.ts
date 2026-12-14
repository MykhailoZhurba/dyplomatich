// Vite підключає CSS-файли як побічний імпорт
declare module '*.css'
declare module '*.png?inline' {
  const src: string
  export default src
}

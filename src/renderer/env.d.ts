// Vite підключає CSS-файли як побічний імпорт
/// <reference types="vite/client" />
declare module '*.css'
declare module '*.png?inline' {
  const src: string
  export default src
}

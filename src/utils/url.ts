/** k968: допустимая ссылка на картинку продукта (http/https). */
export function isHttpUrl(value: string): boolean {
  return /^https?:\/\/\S+$/i.test(value.trim());
}

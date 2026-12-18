const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })
const timeFormat = new Intl.DateTimeFormat(undefined, { timeStyle: 'short' })
const readingFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 6 })

export const formatDate = (date) => dateFormat.format(new Date(date))
export const formatTime = (date) => timeFormat.format(new Date(date))
export const formatReading = (value) => readingFormat.format(value)

export function textElement(tag, content, className) {
  const element = document.createElement(tag)
  element.textContent = content
  if (className) element.className = className
  return element
}

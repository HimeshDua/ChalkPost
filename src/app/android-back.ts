/** Let Android Back use the same dismissal rules as the close button or Escape. */
export function dismissAndroidOverlay(doc: Document): boolean {
  const candidates = doc.querySelectorAll<HTMLElement>(
    'dialog[open], [role="alertdialog"], [role="dialog"], [role="menu"], [data-slot="select-content"]',
  )
  const overlay = Array.from(candidates).reverse().find(el =>
    el.getClientRects().length > 0 && !el.closest('[hidden], [inert], [aria-hidden="true"]'),
  )
  if (!overlay) return false
  if (overlay instanceof HTMLDialogElement) {
    if (typeof overlay.requestClose === 'function') overlay.requestClose()
    else if (overlay.dispatchEvent(new Event('cancel', { cancelable: true }))) overlay.close()
  } else {
    const target = overlay.contains(doc.activeElement) && doc.activeElement ? doc.activeElement : overlay
    target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }))
  }
  return true
}

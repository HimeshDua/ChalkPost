import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Button } from '../../components/ui/button'

// Mounted only for Create Test. Keep this control outside the editor's containment
// boundary so its fixed position follows the phone viewport, not the form.
export function MobileDraftAction({ label, disabled }: { label: string; disabled: boolean }) {
  const [field, setField] = useState<HTMLElement | null>(null)
  const bar = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const narrow = window.matchMedia('(max-width: 40rem)')
    const update = () => {
      const active = document.activeElement
      if (narrow.matches && active && bar.current?.contains(active)) return
      setField(narrow.matches && active instanceof HTMLElement &&
        active.matches('#test-editor .tc-editor-main :is(input:not([type=checkbox]), textarea)')
        ? active : null)
    }
    const onBlur = (event: FocusEvent) => {
      if (!event.relatedTarget) setField(null)
    }
    update()
    narrow.addEventListener('change', update)
    document.addEventListener('focusin', update)
    document.addEventListener('focusout', onBlur)
    return () => {
      narrow.removeEventListener('change', update)
      document.removeEventListener('focusin', update)
      document.removeEventListener('focusout', onBlur)
    }
  }, [])

  useLayoutEffect(() => {
    if (!field || !bar.current) return
    const viewport = window.visualViewport
    const element = bar.current
    const place = () => {
      const bottom = viewport ? viewport.height + viewport.offsetTop : window.innerHeight
      element.style.bottom = Math.max(0, window.innerHeight - bottom) + 'px'
    }
    const reveal = () => {
      place()
      const overlap = field.getBoundingClientRect().bottom - element.getBoundingClientRect().top + 8
      if (overlap > 0 && document.activeElement === field) {
        field.scrollIntoView({ block: 'nearest', behavior: 'instant' })
        const remaining = field.getBoundingClientRect().bottom - element.getBoundingClientRect().top + 8
        if (remaining > 0) window.scrollBy({ top: remaining, behavior: 'instant' })
      }
    }
    reveal()
    viewport?.addEventListener('scroll', place)
    viewport?.addEventListener('resize', reveal)
    window.addEventListener('resize', reveal)
    return () => {
      viewport?.removeEventListener('scroll', place)
      viewport?.removeEventListener('resize', reveal)
      window.removeEventListener('resize', reveal)
    }
  }, [field])

  if (!field) return null
  const heading = field.closest('.tc-question-editor')?.querySelector('.tc-question-title')?.textContent
  return createPortal(
    <div className="tc-mobile-draft" ref={bar}>
      <span>{heading || 'Test details'}</span>
      <Button form="test-editor" type="submit" value="draft" disabled={disabled}
        onPointerDown={event => { if (event.button === 0) event.preventDefault() }}>
        {label}
      </Button>
    </div>, document.body,
  )
}
